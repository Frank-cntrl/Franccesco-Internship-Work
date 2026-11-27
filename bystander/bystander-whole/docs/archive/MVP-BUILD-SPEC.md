# Witness MVP Build Specification

**Status**: Ready for implementation
**Last updated**: 2026-01-30
**Target**: Agentic LLM builder (Claude Code or similar)

---

## READ THIS FIRST

This document specifies what to build for the Witness MVP. It is the result of extensive discussion between the product owner (the team) and a CTO advisor.

**Key decisions have been made. Do not re-litigate them.** If something seems wrong, ask before changing the approach.

### Project Values

Read `CLAUDE.md` in this directory for project values. The critical points:

1. **Recording police is a constitutional right.** Don't hedge on this.
2. **Side with the less powerful.** This app protects civilians documenting encounters with authorities.
3. **Plan before building.** Enter plan mode for non-trivial work. Get approval before implementing.

---

## What We're Building

### One-Sentence Summary

A mobile app that uploads encrypted video to the cloud **during recording** (not after), so evidence survives even if the phone is seized mid-recording.

### Core Value Proposition

> "Your video uploads while you record. Not after."

This is the ONLY thing that differentiates us from iCloud/Google Photos. They upload after recording stops. We upload during. If the phone is seized mid-recording, their video is lost. Ours survives.

**The real-time upload is the entire product thesis. Everything else is supporting infrastructure.**

### Target User (First)

Mother-in-law of the product owner. Concerned about ICE encounters. Wants to record interactions and ensure family can access footage if something happens to her.

### How Contacts Work

Contacts are added via **single-use invite links**. This design ensures the contact's password is never transmitted through insecure channels.

```
SETUP (before any incident):
1. User creates invite in app → gets link
2. User texts/emails link to contact (single-use, expires 48h)
3. Contact clicks link → creates account with their OWN password
4. Contact's password never goes through text/email
5. Contact now appears in user's contact list

RECORDING (user may be detained):
1. User records → video uploads encrypted in real-time
2. Video key auto-wrapped with each contact's public key
3. Contacts notified (email/push)

ACCESS (contact acts independently):
1. Contact logs into witness.app
2. Sees videos shared with them
3. Decrypts with their private key and watches
```

**Why invite links?** Users will share credentials via text — that's reality. So we make the invite link the only thing in the insecure channel, and it's single-use. The contact's actual password is created by them, never transmitted.

### Limits & Abuse Prevention

| Limit | Value | Rationale |
|-------|-------|-----------|
| Storage cap | **5 GB** | ~1.5 hours HEVC video; ~10 encounters of 10 min each |
| Daily upload | **5 GB** | Can't exceed storage cap in one day |
| Email verification | **Required** | Blocks throwaway/bot signups |
| Retention | **None** | User controls evidence; no auto-delete |

**Cost at scale:**
- 1,000 users at 5 GB cap = $75/month
- 10,000 users at 5 GB cap = $750/month

### Permissions

| Action | Owner | Contact |
|--------|-------|---------|
| Record video | ✓ | — |
| View video | ✓ | ✓ |
| Delete video | ✓ (PIN required) | ✗ |
| Add contacts | ✓ | — |
| Revoke contact access | ✓ | — |

**Only account owners can delete videos.** Contacts can view, not delete.

---

## What We're NOT Building (MVP Scope)

Explicitly out of scope for MVP. Do not build these:

| Feature | Why Not |
|---------|---------|
| Anonymous recorder architecture | Adds complexity; not needed for validation |
| Device attestation | Solving abuse we don't have yet |
| Anonymous storage tokens | Same as above |
| Multiple pricing tiers | Free only for MVP |
| Payment integration | No payments in MVP |
| Metadata index / discoverability | Not needed for family sharing use case |
| Web recorder | Mobile only |
| Android app | iOS first (unless dev environment forces Android) |
| Fancy sharing UI | Basic "share to contact" is enough |
| Dead man's switch | Post-MVP feature |
| Adaptive bitrate | Fixed quality for MVP |

**When in doubt, leave it out.**

---

## Architecture Overview

```
┌─────────────────┐         ┌─────────────────┐
│   iOS App       │         │   Web App       │
│   (Recorder)    │         │   (Contact)     │
└────────┬────────┘         └────────┬────────┘
         │                           │
         │         HTTPS             │
         ▼                           ▼
┌─────────────────────────────────────────────┐
│           Cloudflare Workers                │
│                                             │
│  • Auth (signup, login, sessions)           │
│  • Upload encrypted chunks                  │
│  • Store wrapped keys                       │
│  • List videos for contact                  │
└─────────────────────────────────────────────┘
         │                    │
         ▼                    ▼
┌──────────────────┐  ┌──────────────────┐
│  D1 (SQLite)     │  │       R2         │
│                  │  │                  │
│  • Users         │  │  • Encrypted     │
│  • Contacts      │  │    video blobs   │
│  • Videos        │  │                  │
│  • Shares        │  │                  │
└──────────────────┘  └──────────────────┘
```

### Key Architectural Decisions

| Decision | Rationale |
|----------|-----------|
| Everyone has accounts | Simpler than anonymous architecture; acceptable for MVP validation |
| Parallel local + real-time upload | Real-time upload is the core value; local save runs simultaneously as safety net for prototype bugs |
| E2E encryption | We cannot decrypt video content; contacts decrypt with their keys |
| Cloudflare stack | R2 has free egress (critical for video); Workers + D1 are cheap and simple |
| iOS first | Higher concentration of target users; can pivot to Android if needed |

---

## Data Model

### Database Schema (D1/SQLite)

```sql
-- Users table
CREATE TABLE users (
    id TEXT PRIMARY KEY,           -- UUID
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,   -- Argon2id hash
    public_key TEXT NOT NULL,      -- Base64 encoded
    encrypted_private_key TEXT NOT NULL,  -- Encrypted with password-derived key
    encrypted_pin TEXT,            -- iOS only; encrypted with password-derived key (different salt)
    created_at INTEGER NOT NULL    -- Unix timestamp
);

-- Invites (pending contact invitations)
CREATE TABLE invites (
    id TEXT PRIMARY KEY,           -- UUID
    user_id TEXT NOT NULL,         -- Who created the invite
    invite_code TEXT UNIQUE NOT NULL,  -- Short code for URL
    name TEXT NOT NULL,            -- Display name for contact
    status TEXT NOT NULL,          -- 'pending', 'accepted', 'expired', 'cancelled'
    expires_at INTEGER NOT NULL,   -- Unix timestamp
    accepted_by_user_id TEXT,      -- Filled when accepted
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (accepted_by_user_id) REFERENCES users(id)
);

-- Contacts relationship (created when invite accepted)
CREATE TABLE contacts (
    id TEXT PRIMARY KEY,           -- UUID
    user_id TEXT NOT NULL,         -- Who added this contact
    contact_user_id TEXT NOT NULL, -- The contact's user account
    name TEXT NOT NULL,            -- Display name chosen by user
    invite_id TEXT,                -- Which invite created this (nullable for future direct-add)
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (contact_user_id) REFERENCES users(id),
    FOREIGN KEY (invite_id) REFERENCES invites(id),
    UNIQUE(user_id, contact_user_id)
);

-- Videos metadata
CREATE TABLE videos (
    id TEXT PRIMARY KEY,           -- UUID
    user_id TEXT NOT NULL,         -- Who recorded
    blob_id TEXT NOT NULL,         -- R2 object key
    status TEXT NOT NULL,          -- 'recording', 'uploading', 'complete', 'failed'
    total_chunks INTEGER,          -- Total chunk count (set when complete)
    created_at INTEGER NOT NULL,
    completed_at INTEGER,
    FOREIGN KEY (user_id) REFERENCES users(id)
);

-- Shares (wrapped keys for contacts)
CREATE TABLE shares (
    id TEXT PRIMARY KEY,           -- UUID
    video_id TEXT NOT NULL,
    contact_user_id TEXT NOT NULL, -- Who can access
    wrapped_key TEXT NOT NULL,     -- Video key wrapped with contact's public key
    created_at INTEGER NOT NULL,
    FOREIGN KEY (video_id) REFERENCES videos(id),
    FOREIGN KEY (contact_user_id) REFERENCES users(id),
    UNIQUE(video_id, contact_user_id)
);

-- Chunks tracking (for resume capability)
CREATE TABLE chunks (
    id TEXT PRIMARY KEY,           -- UUID
    video_id TEXT NOT NULL,
    chunk_index INTEGER NOT NULL,
    blob_key TEXT NOT NULL,        -- R2 object key for this chunk
    size_bytes INTEGER NOT NULL,
    uploaded_at INTEGER NOT NULL,
    FOREIGN KEY (video_id) REFERENCES videos(id),
    UNIQUE(video_id, chunk_index)
);
```

### R2 Object Structure

```
witness-videos/
├── {video_id}/
│   ├── chunk_000.enc
│   ├── chunk_001.enc
│   ├── chunk_002.enc
│   └── ...
```

Each chunk is independently encrypted and can be downloaded/decrypted separately.

---

## API Specification

Base URL: `https://api.witness.app` (or Workers dev URL during development)

### Authentication

All endpoints except `/signup` and `/login` require `Authorization: Bearer {session_token}` header.

#### POST /signup

Create new account.

**Request:**
```json
{
    "email": "user@example.com",
    "password": "correct-horse-battery-staple",
    "public_key": "base64-encoded-public-key",
    "encrypted_private_key": "base64-encoded-encrypted-private-key",
    "encrypted_pin": "base64-encoded-encrypted-pin"  // iOS only, null for Android
}
```

**Response (201):**
```json
{
    "user_id": "uuid",
    "session_token": "jwt-or-random-token"
}
```

**Errors:**
- 400: Invalid input
- 409: Email already exists

#### POST /login

**Request:**
```json
{
    "email": "user@example.com",
    "password": "correct-horse-battery-staple"
}
```

**Response (200):**
```json
{
    "user_id": "uuid",
    "session_token": "token",
    "encrypted_private_key": "base64-encoded",
    "encrypted_pin": "base64-encoded"  // iOS only, null for Android
}
```

**Errors:**
- 401: Invalid credentials

### Deletion Authentication

**Intent**: Prevent coerced or unauthorized deletion of videos. Even with unlocked phone and app open, deleting requires *typing* a secret manually. Biometrics not accepted (can be compelled).

**What we're protecting against:**
- Cop grabs phone, tries to delete evidence
- Cop forces biometric unlock (Face ID / fingerprint), tries to delete
- Someone with brief physical access to unlocked phone

**What we require:**
- Manually typed PIN/passcode
- No biometrics (can be compelled by holding phone to face)
- No autofill (password managers use biometrics to unlock)

---

#### Android: Native Device Credential

Android natively supports "require PIN/pattern/password, block biometrics."

**Implementation:**
```kotlin
val promptInfo = BiometricPrompt.PromptInfo.Builder()
    .setTitle("Confirm deletion")
    .setDescription("Enter your device PIN to delete this video")
    .setAllowedAuthenticators(BiometricManager.Authenticators.DEVICE_CREDENTIAL)
    // DEVICE_CREDENTIAL = PIN/pattern/password ONLY
    // Biometrics explicitly excluded
    .build()
```

**UX:**
- User taps delete
- System shows native "Enter PIN" screen
- Biometrics not offered
- User types their existing device PIN
- On success, delete proceeds

**Benefits:**
- Reuses device PIN (nothing new to remember)
- Native OS UI (familiar, trusted)
- Biometrics blocked by OS, not by us

**No custom PIN needed on Android.** Remove `encrypted_pin` from signup flow for Android clients.

---

#### iOS: Custom PIN (Apple doesn't support passcode-only)

iOS `LocalAuthentication` framework does NOT allow "passcode only, no Face ID." The `.deviceOwnerAuthentication` policy accepts biometrics OR passcode — you can't block biometrics.

**Therefore, iOS requires our own custom PIN.**

**Setup (during signup flow):**
1. After account created, app prompts: "Create a PIN for destructive actions"
2. User types 4-6 digit PIN on custom numeric keypad
3. Client derives: `pin_key = Argon2id(password, "witness-pin-salt")`
4. Client encrypts: `encrypted_pin = AES-256-GCM(pin_key, PIN)`
5. `encrypted_pin` sent to server and stored (we cannot decrypt it)
6. PIN hash also cached locally in Keychain for quick verification

**Delete flow (same device):**
1. User taps delete on a video
2. App shows custom numeric keypad (NOT a text field — prevents autofill)
3. User manually types PIN
4. Verify against local hash
5. If correct, delete from cloud

**Delete flow (new device after recovery):**
1. User logs in with password (typed manually at login)
2. Server returns `encrypted_pin`
3. Client derives `pin_key` from password, decrypts and caches PIN hash
4. Delete flow same as above

**iOS implementation notes:**
- Do NOT use `UITextField` with `isSecureTextEntry` — these can autofill
- Use custom `UIButtons` arranged as numeric keypad
- Each button appends digit to PIN string
- No paste, no autofill, no external keyboard support for this input

---

#### Summary

| Platform | Method | Biometrics Blocked | Extra PIN to Remember |
|----------|--------|-------------------|----------------------|
| Android | Native `DEVICE_CREDENTIAL` | Yes (by OS) | No (reuses device PIN) |
| iOS | Custom PIN | Yes (custom UI) | Yes |

Same protection, platform-appropriate implementation.

### Contacts & Invites

Contacts are added via invite links. This flow ensures the contact's password is never transmitted through insecure channels (text/email).

**Flow:**
1. User creates invite with contact's name
2. User shares invite link via text/email (single-use, expires)
3. Contact clicks link → creates account with their own password
4. Contact's password never transmitted through insecure channel
5. Contact appears in user's contact list

#### POST /invites

Generate a single-use invite link.

**Request:**
```json
{
    "name": "Maria (wife)"
}
```

**Response (201):**
```json
{
    "invite_id": "uuid",
    "invite_code": "abc123xyz",
    "invite_url": "https://witness.app/invite/abc123xyz",
    "expires_at": 1706812800,
    "name": "Maria (wife)"
}
```

**Notes:**
- Invite expires in 48 hours
- Single-use (invalidated after signup)
- User texts/emails the `invite_url` to contact

#### GET /invites

List pending (unused) invites.

**Response (200):**
```json
{
    "invites": [
        {
            "invite_id": "uuid",
            "name": "Maria (wife)",
            "invite_url": "https://witness.app/invite/abc123xyz",
            "expires_at": 1706812800,
            "status": "pending"
        }
    ]
}
```

#### DELETE /invites/{invite_id}

Cancel a pending invite.

**Response (200):**
```json
{
    "deleted": true
}
```

#### POST /invites/{invite_code}/accept

Contact accepts invite and creates account. This is the signup flow for contacts.

**Request:**
```json
{
    "email": "maria@example.com",
    "password": "contact-chosen-password",
    "public_key": "base64-encoded-public-key",
    "encrypted_private_key": "base64-encoded-encrypted-private-key",
    "encrypted_pin": "base64-encoded-encrypted-pin"
}
```

**Response (201):**
```json
{
    "user_id": "uuid",
    "session_token": "token",
    "inviter_name": "Mom"
}
```

**Errors:**
- 404: Invite not found or expired
- 410: Invite already used

**What happens on accept:**
1. Contact account created
2. Invite marked as used
3. Contact automatically added to inviter's contact list
4. Inviter can now share videos with this contact

#### GET /contacts

List user's contacts (accepted invites).

**Response (200):**
```json
{
    "contacts": [
        {
            "id": "uuid",
            "name": "Maria (wife)",
            "email": "maria@example.com",
            "public_key": "base64-encoded",
            "added_at": 1706726400
        }
    ]
}
```

#### DELETE /contacts/{contact_id}

Remove a contact. They can no longer access future videos. (Previously shared videos remain accessible — can't revoke already-shared keys.)

**Response (200):**
```json
{
    "deleted": true
}
```

### Videos

#### POST /videos

Start a new video recording session.

**Request:**
```json
{}
```

**Response (201):**
```json
{
    "video_id": "uuid",
    "upload_url_template": "https://api.witness.app/videos/{video_id}/chunks/{chunk_index}"
}
```

#### POST /videos/{video_id}/chunks/{chunk_index}

Upload an encrypted chunk.

**Request:** Binary body containing encrypted chunk data

**Headers:**
- `Content-Type: application/octet-stream`
- `Content-Length: {size}`

**Response (201):**
```json
{
    "chunk_index": 0,
    "size_bytes": 65432
}
```

#### POST /videos/{video_id}/complete

Mark video as complete.

**Request:**
```json
{
    "total_chunks": 15
}
```

**Response (200):**
```json
{
    "video_id": "uuid",
    "status": "complete"
}
```

#### POST /videos/{video_id}/share

Share video with a contact.

**Request:**
```json
{
    "contact_user_id": "uuid",
    "wrapped_key": "base64-encoded-wrapped-video-key"
}
```

**Response (201):**
```json
{
    "share_id": "uuid"
}
```

### Shared Videos (Contact Access)

#### GET /shared

Get all videos shared with the current user.

**Response (200):**
```json
{
    "videos": [
        {
            "video_id": "uuid",
            "wrapped_key": "base64-encoded",
            "shared_at": 1706640000,
            "total_chunks": 15,
            "shared_by_name": "Mom"  // Optional, if sharer allows
        }
    ]
}
```

#### GET /videos/{video_id}/chunks

List chunks for a video (for download).

**Response (200):**
```json
{
    "chunks": [
        {
            "chunk_index": 0,
            "download_url": "https://...",  // Presigned R2 URL
            "size_bytes": 65432
        }
    ]
}
```

---

## Encryption Specification

### Algorithms

| Purpose | Algorithm | Notes |
|---------|-----------|-------|
| Password hashing | Argon2id | Server-side, for auth |
| Key derivation | Argon2id | Client-side, password → key_encryption_key |
| Keypair | X25519 | For wrapping video keys |
| Video encryption | AES-256-GCM | Per-chunk encryption |
| Key wrapping | XChaCha20-Poly1305 | Wrap video_key with contact's public key |

### Key Generation (Signup)

```
1. User enters password
2. Client generates random salt (32 bytes)
3. key_encryption_key = Argon2id(password, salt, memory=64MB, iterations=3)
4. Client generates X25519 keypair (public_key, private_key)
5. encrypted_private_key = AES-256-GCM(key_encryption_key, private_key)
6. Send to server: email, password (for server-side hash), public_key, encrypted_private_key
```

### Login & Key Recovery

```
1. User enters password
2. Server verifies password, returns encrypted_private_key
3. Client derives key_encryption_key from password (same params as signup)
4. Client decrypts private_key
5. Private key now available for unwrapping video keys
```

### Recording & Upload

```
1. Generate random video_key (32 bytes) at start of recording
2. Store video_key in memory during recording
3. For each chunk:
   a. chunk_key = HKDF(video_key, chunk_index)
   b. nonce = random 12 bytes
   c. encrypted_chunk = AES-256-GCM(chunk_key, nonce, plaintext_chunk)
   d. Upload: nonce || encrypted_chunk
4. At end of recording, for each contact:
   a. wrapped_key = crypto_box_seal(contact_public_key, video_key)
   b. POST wrapped_key to /videos/{id}/share
```

### Contact Decryption

```
1. GET /shared → list of { video_id, wrapped_key }
2. video_key = crypto_box_seal_open(my_private_key, wrapped_key)
3. For each chunk:
   a. Download encrypted chunk
   b. chunk_key = HKDF(video_key, chunk_index)
   c. Parse: nonce || ciphertext
   d. plaintext = AES-256-GCM-decrypt(chunk_key, nonce, ciphertext)
4. Concatenate chunks → playable video
```

---

## iOS App Specification

### Tech Stack

- **Language**: Swift
- **UI**: SwiftUI
- **Camera**: AVFoundation (AVCaptureSession, AVCaptureMovieFileOutput)
- **Crypto**: CryptoKit + libsodium (via Swift-Sodium)
- **Keychain**: KeychainAccess or similar
- **Networking**: URLSession

### Screen Flow

```
iOS:
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   Signup    │────▶│  PIN Setup  │────▶│    Home     │
│             │     │ (iOS only)  │     │             │
└─────────────┘     └─────────────┘     └─────────────┘

Android:
┌─────────────┐     ┌─────────────┐
│   Signup    │────▶│    Home     │   (no PIN setup — uses device PIN)
│             │     │             │
└─────────────┘     └─────────────┘

From Home:
┌──────────────────────────────────────────────────────────────────┐
│                              Home                                 │
└──────────────────────────────┬───────────────────────────────────┘
                               │
         ┌─────────────────────┼─────────────────────┐
         │                     │                     │
         ▼                     ▼                     ▼
  ┌─────────────┐       ┌─────────────┐       ┌─────────────┐
  │   Record    │       │  Contacts   │       │   Videos    │
  │             │       │             │       │   (List)    │
  └─────────────┘       └─────────────┘       └──────┬──────┘
                                                     │
                                                     ▼
                                              ┌─────────────┐
                                              │   Delete    │
                                              │  (auth req) │
                                              └─────────────┘
                                                     │
                              ┌───────────────────────┴───────────────────────┐
                              │                                               │
                              ▼                                               ▼
                       ┌─────────────┐                                 ┌─────────────┐
                       │ iOS: Custom │                                 │ Android:    │
                       │ PIN keypad  │                                 │ Native PIN  │
                       └─────────────┘                                 └─────────────┘
```

**PIN Setup (iOS only)** happens once during signup. Android uses native device credential instead.

Deleting videos requires authentication:
- **iOS**: Custom PIN (biometrics blocked by our UI)
- **Android**: Native device PIN/pattern/password (biometrics blocked by OS)

### Home Screen

- Large "Record" button (primary action)
- Contacts count: "3 trusted contacts"
- Recent videos list (local)
- Upload status indicator

### Recording Screen

- Full-screen camera preview
- Record button (tap to start/stop)
- Timer: "Recording 2:34"
- Sync indicator: "Synced 2:20 ☁️" or "Local only ⚠️"
- Stop button

### Recording Implementation

**The goal is real-time upload during recording.** This is the entire value proposition. "Your video uploads while you record. Not after."

Engineering approach: Build in phases to reduce risk, but Phase 2 (real-time) is mandatory for MVP success.

**Phase 1 (Days 1-3): Prove the plumbing works**

Get auth, encryption, and upload working. Use post-recording upload temporarily to validate the pipeline.

```swift
// Temporary: Record to local file, upload after
let output = AVCaptureMovieFileOutput()
output.startRecording(to: localURL, recordingDelegate: self)

func fileOutput(_ output: AVCaptureFileOutput, didFinishRecordingTo outputFileURL: URL, ...) {
    uploadManager.uploadVideo(from: outputFileURL, contacts: selectedContacts)
}
```

**Phase 2 (Days 4-7): Real-time upload — THE ACTUAL GOAL**

This is not optional. Without this, we've just built iCloud.

```swift
// Real implementation: Parallel local save + real-time chunked upload
// 1. AVCaptureVideoDataOutput gives us frames
// 2. Write frames to local file (safety net)
// 3. Simultaneously: encode → chunk → encrypt → upload
// 4. Show "Synced 2:20" while recording at 2:34
```

Both local save and upload run in parallel. Local is the safety net. Real-time upload is why this product exists.

### Local Storage

All videos saved locally in app's Documents directory:

```
Documents/
├── videos/
│   ├── {uuid}/
│   │   ├── video.mov          # Original recording
│   │   ├── metadata.json      # { created_at, duration, upload_status }
│   │   └── upload_state.json  # { chunks_uploaded, video_key (encrypted) }
```

### Contacts Screen

- List of accepted contacts (name, email)
- List of pending invites (name, status, expiry)
- "Invite Contact" button

**Invite flow:**
1. User taps "Invite Contact"
2. User enters contact's name (e.g., "Maria (wife)")
3. App calls POST /invites → gets invite URL
4. App shows share sheet (text, email, copy link)
5. User shares link via their preferred method
6. Invite appears in "Pending" list
7. When contact accepts, they move to "Contacts" list

**What user sends (via text/email):**
> "I'm using Witness for safety. Click this link to set up access to my videos if anything happens: witness.app/invite/abc123xyz"

**The invite link is single-use and expires in 48 hours.** This is acceptable to share via text because:
- It's single-use (invalidated after signup)
- It expires quickly
- The contact creates their own password (never transmitted)

### Videos Screen

- List of videos (cloud status: uploading, complete, partial)
- Each shows: thumbnail, date, duration, upload status
- Tap to play (streams from cloud, decrypts locally)
- Delete requires **PIN entry** (no biometrics)
  - Biometrics can be compelled; PIN requires voluntary disclosure
  - Show confirmation: "This will permanently delete from cloud. Your contacts will lose access."
  - On PIN success: delete from R2, remove from local DB

---

## Web App Specification (Contact Viewer)

### Tech Stack

- **Framework**: Plain HTML/JS or lightweight (Preact, vanilla)
- **Crypto**: libsodium.js (for key operations), WebCrypto (for AES-GCM)
- **Hosting**: Cloudflare Pages (free, same account)

### Pages

#### /invite/{code}

Contact clicks invite link and creates account here.

- Shows: "Mom invited you to be a trusted contact"
- Form: email, password, confirm password
- On submit:
  1. Generate keypair client-side
  2. Encrypt private key with password
  3. POST /invites/{code}/accept
  4. Redirect to /videos

**This is the key security feature:** Contact creates their own password here. It's never transmitted through the insecure channel (text/email). Only the single-use invite link was.

#### /login

- Email + password form
- On success: decrypt private_key, store in memory (or sessionStorage encrypted)
- Redirect to /videos

#### /videos

- List of videos shared with user
- Each shows: date shared, sharer name (if available), duration
- Click to play

#### /videos/{id}

- Video player
- Downloads chunks, decrypts in browser, plays via MediaSource API
- Or: download all, decrypt, create blob URL, play in <video>

### Decryption in Browser

```javascript
// Using libsodium.js for key unwrapping
const videoKey = sodium.crypto_box_seal_open(wrappedKey, publicKey, privateKey);

// Using WebCrypto for chunk decryption
async function decryptChunk(encryptedChunk, videoKey, chunkIndex) {
    const chunkKey = await deriveChunkKey(videoKey, chunkIndex);
    const nonce = encryptedChunk.slice(0, 12);
    const ciphertext = encryptedChunk.slice(12);

    const cryptoKey = await crypto.subtle.importKey('raw', chunkKey, 'AES-GCM', false, ['decrypt']);
    const plaintext = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: nonce },
        cryptoKey,
        ciphertext
    );
    return plaintext;
}
```

---

## Build Phases

**Critical reminder**: Real-time upload during recording is the core value proposition. Without it, we've just built iCloud. Phase 2 is not optional.

### Phase 0: Technical Validation (Before Full Build)

**Why this phase exists:** We're doing sequential chunked uploads to R2 from a mobile app during active recording. The individual components are proven, but this specific combination on real mobile networks is less common. We need to validate before committing to the full build.

**Build a bare-bones prototype:**
1. iOS/Android app that records video
2. Chunks video every 1-2 seconds
3. Uploads chunks to R2 (no encryption, just raw upload)
4. Logs timing: chunk ready → upload complete

**Test on real networks:**
- WiFi (baseline)
- Strong LTE
- Weak LTE / moving vehicle
- Crowded network (coffee shop)

**Success criteria:**
- Chunks upload within 2 seconds of being recorded (on reasonable LTE)
- Graceful degradation on poor signal (queue, retry, don't crash)
- Can sustain 5+ minutes of recording without falling hopelessly behind

**Failure modes to understand:**
- What happens when upload is slower than recording?
- What happens on network interruption mid-chunk?
- How much memory/battery does continuous upload consume?

**If validation fails:** Revisit chunk size, upload strategy, or consider alternative approaches before building the full app.

---

### Phase 1: Backend + Auth (Days 1-3)

**Goal**: Cloudflare infrastructure working, auth flow complete.

**Backend:**
1. Set up Cloudflare account (Workers, D1, R2)
2. Create D1 database with schema
3. Implement auth endpoints (/signup, /login)
4. Implement contacts endpoints
5. Implement video/chunk upload endpoints
6. Implement share endpoints

**iOS App:**
1. Create Xcode project
2. Implement signup/login screens
3. Implement keypair generation and storage
4. Implement contacts management

**Milestone**: Can create account, log in, add contacts. Backend accepts chunk uploads.

### Phase 2: Real-Time Upload (Days 4-7) — THE CORE VALUE PROP

**Goal**: Video uploads DURING recording, not after. This is why the product exists.

**iOS App:**
1. Implement camera with AVCaptureVideoDataOutput (frame access)
2. Parallel write: frames → local file AND frames → encoder → chunks
3. Encrypt chunks with video key
4. Upload chunks during recording
5. Show sync progress: "Recording 2:34 | Synced 2:20 ☁️"
6. On recording stop: wrap video key for each contact, upload wrapped keys

**Milestone**: Start recording, watch "Synced" counter climb in real-time. Stop recording, video is already in cloud.

**After recording stops:**
1. Check which chunks uploaded successfully during recording
2. Upload any missing chunks from local file (fill gaps)
3. Mark video as complete when all chunks are in cloud
4. **Auto-delete local file** once cloud upload is confirmed complete

This means: if network was spotty during recording, we recover afterward. If phone is seized mid-recording, contacts get whatever made it to cloud. Once safely in cloud, local copy is removed to save space and reduce exposure if device is later seized.

**Deleting videos (from cloud) requires PIN entry. Biometrics not accepted.**

Rationale: Biometrics can be compelled (hold phone to face, press finger to sensor). PIN requires voluntary disclosure. A person under duress cannot be forced to reveal a PIN as easily as they can be forced to unlock with their face.

### Phase 3: Contact Access (Days 8-10)

**Goal**: Contacts can view shared videos.

**Web App:**
1. Set up Cloudflare Pages
2. Implement login page
3. Implement video list page
4. Implement video player with in-browser decryption

**Milestone**: Contact logs in, sees videos, plays them.

### Phase 4: Polish + Test (Days 11-14)

- Error handling and retry logic
- Resume interrupted uploads
- "I'm recording" SMS alert to contacts
- TestFlight deployment
- Test with 3-5 real users on real LTE

---

## Development Environment

### Known Constraints

- the team's MacBook Pro is 2016 model on macOS Monterey 12.7.6
- Limited to Xcode 14.2 (supports iOS 16 SDK)
- Samsung Galaxy S9 available for Android testing

### Recommendations

1. **Start with iOS on Xcode 14.2** - It should work for this project
2. **Use iOS Simulator initially** - Faster iteration
3. **TestFlight for real device testing** - Requires Apple Developer account ($99/year)
4. **If iOS is blocked, pivot to Android** - Samsung S9 can sideload

### Cloudflare Setup

```bash
# Install Wrangler CLI
npm install -g wrangler

# Login
wrangler login

# Create project
wrangler init witness-api

# Create D1 database
wrangler d1 create witness-db

# Create R2 bucket
wrangler r2 bucket create witness-videos
```

---

## Testing Strategy

### Unit Tests

- Encryption/decryption round-trip
- Key derivation determinism
- Chunk key derivation

### Integration Tests

- Signup → login → record → upload → share → contact view
- Offline recording → later upload
- Partial upload resume

### Manual Testing (MVP)

- Record 30-second video
- Verify local file exists
- Verify upload completes
- Log in as contact on web
- Verify video plays correctly
- Test on real LTE (not just WiFi)

---

## Success Criteria

MVP is successful if:

1. **Real-time upload works** - Video uploads DURING recording, not after. "Synced 2:20" while recording at 2:34. **This is the core value prop.**
2. **Local backup works** - Recording also saves locally as safety net
3. **Contacts can access** - Web viewer plays decrypted video when device is unavailable
4. **Encryption is correct** - We (server) cannot decrypt content
5. **Survives network interruption** - Partial upload on bad signal, resumes when signal returns
6. **5 real users test it** - On real LTE, without critical bugs

**If real-time upload doesn't work, MVP has failed.** Post-recording upload is just iCloud. The entire product thesis depends on uploading during recording.

---

## Reference Documents

| Document | Purpose | Location |
|----------|---------|----------|
| CLAUDE.md | Project values, working style | `../../CLAUDE.md` |
| ARCHITECTURE.md | Detailed architecture (future features) | `../architecture/ARCHITECTURE.md` |
| TECHNICAL-DECISIONS.md | Technical choices with rationale | `../architecture/TECHNICAL-DECISIONS.md` |
| technical-spec.md | Original full spec (more than MVP) | `./technical-spec.md` |

**Note**: ARCHITECTURE.md and technical-spec.md contain more features than MVP scope. Use them for context but do not implement features marked as out-of-scope above.

---

## Questions to Ask (Not Assume)

If you encounter these situations, ask the team before proceeding:

1. **Changing the encryption approach** - Security decisions need approval
2. **Adding features not in spec** - Resist scope creep
3. **Skipping local storage** - Non-negotiable; local backup is required
4. **Changing the data model significantly** - Discuss first
5. **Stuck on iOS/Xcode issues** - May need to pivot to Android

---

## Checklist for Builder

Before starting:

- [ ] Read CLAUDE.md for project values
- [ ] Confirm Cloudflare account access
- [ ] Confirm Xcode version and iOS development capability
- [ ] Confirm Apple Developer account (for TestFlight)

During build:

- [ ] Local recording works before adding upload
- [ ] Encryption tested with round-trip before integrating
- [ ] Each phase working before moving to next

Before handoff:

- [ ] Can demo full flow: record → upload → contact views
- [ ] Works on real device (not just simulator)
- [ ] No crashes during 1-minute recording
- [ ] Upload resumes after network interruption
