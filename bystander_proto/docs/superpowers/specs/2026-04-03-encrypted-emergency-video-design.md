# Encrypted Emergency Video System — Design Spec

**Date:** 2026-04-03
**Project:** Jotto Encryption App
**Status:** Draft

## Overview

An encrypted emergency video feature integrated into the Jotto app (Next.js + Tailwind + Capacitor). Users record video in dangerous situations (e.g., encounters with police or ICE), and the video is encrypted on-device and streamed in real-time to a server. Emergency contacts can download and decrypt the video. The phone can be panic-wiped so no local evidence remains, while contacts retain access to the video through server-stored encrypted blobs.

## Goals

- Video reaches emergency contacts even if the phone is seized mid-recording
- True end-to-end encryption — the server never sees plaintext video
- Multiple panic wipe methods (in-app, hardware shortcut, remote)
- Server deletes encrypted blobs after all contacts receive them
- Works for both Jotto app users and non-app users as contacts

## Tech Stack

- **Frontend/App:** Next.js + Tailwind CSS, wrapped with Capacitor for iOS/Android
- **Backend:** Node.js API server
- **Storage:** Cloudflare R2 (no egress fees, lifecycle rules for auto-deletion)
- **Database:** PostgreSQL
- **Encryption:** AES-256-GCM (client-side, Web Crypto API)
- **Real-time:** WebSocket for chunk streaming

## Architecture

### Components

1. **Jotto App (Capacitor)** — Captures video via MediaRecorder, encrypts each chunk with AES-256-GCM on the device, streams encrypted chunks over WebSocket to the server. Keys stored in Capacitor Secure Storage. Handles all three panic wipe methods.

2. **API Server (Node.js)** — Receives encrypted chunks via WebSocket, stores them in R2 (never decrypts anything). Notifies contacts via push/SMS/email. Tracks which contacts have downloaded. Deletes from R2 once all contacts have received. Relays remote wipe commands.

3. **Cloudflare R2** — Stores encrypted blobs. No egress fees. Presigned URLs for contact downloads. Lifecycle rules as a safety net for auto-deletion (30 days).

4. **Emergency Contacts** — App users get in-app notifications and decrypt locally. Non-app users get an SMS/email link to a secure web page that decrypts in-browser using the key they received at setup.

5. **PostgreSQL** — User accounts, contact relationships, video session metadata (chunk manifests), delivery tracking.

### Data Flow

```
Phone → [encrypt chunk] → WSS → API Server → R2 (opaque blobs)
                                    ↓
                          Push/SMS/Email notification
                                    ↓
Contact → [download chunks via presigned URL] → [decrypt locally] → playable video
```

## Encryption Design

### Contact Pairing

When a user adds an emergency contact, the app generates a unique AES-256 key for that relationship. This key is shared once at setup time:

- **Jotto app users:** Key is transferred via the app. Contact accepts an invite, key is stored in their Secure Storage.
- **Non-app users:** They receive a one-time link with the key embedded in the URL fragment (after the `#`, so it's never sent to the server). The key display page also shows a QR code they can screenshot. They're instructed to save it somewhere safe.

The key never touches the server.

### Key Strategy

One key per contact (not per session). This is simpler — contacts don't need a new key every time there's a video. The tradeoff is that if a contact's key is compromised, all videos sent to that contact are exposed. For this use case, simplicity and reliability during emergencies outweigh this risk.

### Chunk Encryption

Each video chunk is encrypted with AES-256-GCM:

- Each chunk gets a unique 12-byte IV (never reuse IVs with GCM)
- If there are multiple contacts, each chunk is encrypted once per contact (each with their own key)

### Chunk Format

```
[4-byte chunk index][12-byte IV][encrypted data][16-byte GCM auth tag]
```

- Chunk index: allows contacts to reassemble in order
- IV: unique per chunk, required for decryption
- Auth tag: proves the chunk wasn't tampered with

### Server Storage

Server receives opaque blobs over WebSocket, assigns them to a video session ID, and stores in R2. Server knows the session ID and chunk ordering but cannot read the content.

R2 key structure: `sessions/{sessionId}/contacts/{contactId}/chunk_{index}`

## Recording & Streaming Flow

1. **Camera Access** — App requests camera + mic via Capacitor Camera/MediaRecorder API.

2. **Chunking** — MediaRecorder's `ondataavailable` fires every ~5 seconds, producing a video blob (WebM or MP4 segment depending on platform).

3. **Encrypt & Send** — Each blob is immediately encrypted per-contact and pushed over WebSocket. Fire-and-forget with a local in-memory queue for retries.

4. **Connection Resilience** — If the WebSocket drops, the app queues encrypted chunks in memory and retries connection. Chunks are small (~500KB-1MB per 5 sec) so they can burst-send when connection returns. No plaintext ever hits disk.

5. **Recording Ends** — User stops recording or panic wipe triggers. Final chunk is flushed, encrypted, and sent. Server is notified the session is complete and triggers contact notifications.

6. **No Local Storage** — Encrypted chunks live in memory only. Whatever chunks already made it to the server are safe. Whatever was still in memory when the app is killed is lost — this is the intended tradeoff for zero local evidence.

## Panic Wipe System

### What Gets Wiped

- All encryption keys from Capacitor Secure Storage
- In-memory chunk queue
- Any app-local metadata (session history, cached contact list)

### What Does NOT Get Wiped

- Server-side encrypted blobs (contacts still need those)
- Contact relationship data on the server

Without keys, even forensic recovery of app data yields nothing usable.

### Method 1: In-App Button

- Prominent button on the app's main screen, one tap to wipe
- No confirmation dialog (speed matters)
- Optionally shows a decoy screen after wipe (e.g., calculator or notes app)

### Method 2: Hardware Shortcut

- Capacitor plugin listens for a hardware gesture (e.g., volume down pressed 5 times rapidly)
- Works when app is in background via a background service
- **Platform note:** Android allows background key listeners more easily. On iOS, may need to rely on app being in foreground or use iOS Shortcuts integration as a workaround.

### Method 3: Remote Wipe

- Any emergency contact or the user from another device can send a wipe command through the server
- Server pushes wipe command via push notification
- App receives the push and executes the wipe
- **Dead-man's switch:** If the user doesn't check in within a configurable time window (default: 24 hours), auto-wipe triggers. User sets this interval in app settings.

## Contact Experience & Delivery

### Jotto App Users

1. Push notification: "Emergency video from [Name]"
2. Open app → Emergency Inbox
3. App downloads encrypted chunks from R2 via presigned URLs
4. Decrypts locally with stored key, reassembles into playable video
5. Option to save decrypted video to camera roll
6. Server marks delivery as complete upon confirmed download

### Non-App Users

1. Receive SMS or email with a secure link
2. Link opens a secure web page on the Jotto domain
3. Page prompts for decryption key (received at contact setup)
4. Web Crypto API decrypts chunks in-browser — key and plaintext never touch the server
5. Option to download decrypted video locally
6. Server marks delivery as complete

### Delivery Tracking & Cleanup

- Server tracks per-contact download status
- Once ALL contacts have downloaded, R2 blobs are deleted
- R2 lifecycle rules auto-delete after 30 days if some contacts never download
- User can see delivery status in the app (sent, delivered to 2/3 contacts, etc.)

## Security Considerations

- **Zero-knowledge server:** Server stores and forwards encrypted blobs. It never has access to encryption keys or plaintext video.
- **Key compromise scope:** One key per contact means a compromised key exposes all videos sent to that contact, but not videos sent to other contacts.
- **URL fragment for key sharing:** The `#` fragment is never sent to the server in HTTP requests, keeping the key client-side only.
- **GCM auth tags:** Each chunk is authenticated, preventing tampering.
- **No local persistence:** Encrypted chunks exist only in memory during recording, leaving no forensic trace after wipe.
- **Decoy screen:** Post-wipe decoy reduces suspicion that a wipe occurred.

## No Artificial Limits

- No maximum video length
- No maximum file size
- No limit on number of emergency contacts
