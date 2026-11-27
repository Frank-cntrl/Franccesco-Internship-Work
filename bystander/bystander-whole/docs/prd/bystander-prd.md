# Bystander — Product Requirements Document

**Date:** 2026-03-24
**Status:** Draft
**Companion documents:**
- [Technical Specification](../specs/technical-specification.md) — architecture, crypto, API, data model (TR-* requirements)
- [Threat Model & Privacy Spec](../specs/threat-model.md) — privacy boundaries, compellability, logging (SR-* requirements)
- [Decisions Log](../specs/decisions-log.md) — D1-D28+ architecture decisions with rationale
- [Flow Specs](../specs/flow-specs.md) — detailed per-step technical flows (P1-P10, S1-S13)

**Requirement ID convention:** `FR-{journey}-{number}` for journey-scoped, `FR-NF-{number}` for non-functional, `FR-SC-{number}` for success criteria. Each FR references implementing technical requirements (TR-*), security requirements (SR-*), and governing decisions (D*).

---

## 1. Vision

Bystander is a mobile app that records, encrypts, signs, and uploads video evidence in real time — surviving device seizure — and shares it with trusted contacts via end-to-end encryption.

**Core thesis:** Recording police is a constitutional right in all 50 states. The people most likely to need that right — activists, immigrants, DV survivors — are also the people most likely to have their device seized, searched, or destroyed. Evidence that exists only on a seized device is evidence that doesn't exist.

**What makes this different from a camera app:**
- Video chunks encrypt and upload as they're recorded — not after
- If the device is seized mid-recording, everything already uploaded is safe
- Trusted contacts get automatic access to all recordings without per-video user action
- The server cannot read video content, see GPS data, or identify who shares with whom
- Recovery doesn't depend on the server operator cooperating

---

## 2. Target Users

| Persona                         | Context                                                  | Primary need                                                             |
| ------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------ |
| **Activist**                    | Recording police encounters, protests, immigration raids | Evidence survives seizure. Contacts get access without user action.      |
| **Immigration advocate**        | Recording ICE interactions, documenting conditions       | Evidence reaches lawyer even if user is detained.                        |
| **Journalist**                  | Source protection, documenting events                    | Verifiable provenance chain. Server operator cannot reveal sources.      |
| **Trusted contact** (secondary) | Lawyer, partner, advocate receiving shared evidence      | View shared videos. Verify authenticity. No special technical knowledge. |

**Design constraint:** The primary user may be shaking, running, or under extreme stress. One-handed operation, minimal interaction to start recording, and clear visual/haptic feedback are non-negotiable.

---

## 3. User Journeys & Functional Requirements

### J0: Register & First Run

**User experience:** Install → onboarding → grant permissions (camera, mic, location) → create account (email + password) → save recovery code → app ready.

**Key UX moments:**
- Recovery code displayed as 13 groups of 4 characters, monospace, clear separators
- Guided secure storage instructions (password manager recommended)
- Chunk-loss warning: "Recovery restores only uploaded videos. Anything not yet uploaded when you lose your device is gone."
- User confirms they've saved the code. It is never shown again.

| ID | Requirement | Implements | Governed by |
|----|-------------|------------|-------------|
| FR-J0-1 | User creates account with email + password | TR-API-AUTH-1 | — |
| FR-J0-2 | App generates a 256-bit recovery code and displays it exactly once | TR-CRYPTO-REC-1, TR-CRYPTO-REC-2 | D6 |
| FR-J0-3 | Recovery code is never persisted by the app after initial display | TR-CRYPTO-REC-3 | D6 |
| FR-J0-4 | Password protects zero key material — API authentication only | TR-CRYPTO-VAULT-1 | D5 |
| FR-J0-5 | Invite code required for registration during beta | TR-API-AUTH-2 | — |
| FR-J0-6 | App generates cryptographic keys (signing, sharing, encryption) without user interaction | TR-CRYPTO-VAULT-2, TR-CRYPTO-VAULT-3, TR-CRYPTO-VAULT-4 | D2, D8, D24 |
| FR-J0-7 | Permissions requested: camera, microphone, location | — | — |
| FR-J0-8 | Onboarding includes chunk-loss warning and recovery confirmation step | — | D7 |

---

### J1: Record

**User experience:** Tap record → video captures with GPS and device data → long-press to stop. Works immediately regardless of network.

| ID       | Requirement                                                                                                                     | Implements                                              | Governed by |
| -------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ----------- |
| FR-J1-1  | Recording starts immediately regardless of network state                                                                        | —                                                       | —           |
| FR-J1-2  | Video is segmented into chunks (~2 seconds each) and each chunk encrypted independently                                         | TR-CRYPTO-CHUNK-1, TR-CRYPTO-CHUNK-2, TR-CRYPTO-CHUNK-3 | D28         |
| FR-J1-3  | Each chunk includes a signed provenance payload (session ID, chunk index, timestamps, GPS, device info)                         | TR-CRYPTO-PROV-1, TR-CRYPTO-PROV-2                      | D4, D13     |
| FR-J1-4  | Signature is computed over plaintext content before encryption                                                                  | TR-CRYPTO-SIGN-1                                        | D2          |
| FR-J1-5  | Three independent timestamps per chunk: GPS (satellite), OS (device clock), server time (synced at app open or recording start) | TR-CRYPTO-PROV-3                                        | D4          |
| FR-J1-6  | GPS fix acquired once at session start, reused for all chunks in that session                                                   | TR-CRYPTO-PROV-4                                        | —           |
| FR-J1-7  | If trusted contacts exist, video key auto-wraps to all contacts on recording start (before-the-fact sharing)                    | TR-CRYPTO-SHARE-1                                       | D22         |
| FR-J1-8  | Recording works with zero trusted contacts (key wrapping skipped)                                                               | —                                                       | —           |
| FR-J1-9  | On app background: current segment finalizes immediately, recording stops, uploads continue                                     | TR-PLAT-BG-1                                            | —           |
| FR-J1-10 | Camera toggle (front/back) finalizes current segment and starts new one                                                         | —                                                       | —           |

---

### J2: Upload (Automatic)

**User experience:** Nothing — fully automatic background process. No user interaction required.

| ID | Requirement | Implements | Governed by |
|----|-------------|------------|-------------|
| FR-J2-1 | Chunks upload automatically in FIFO order (oldest first) | TR-API-VID-1 | — |
| FR-J2-2 | Upload continues in background after app is backgrounded | TR-PLAT-BG-1, TR-PLAT-BG-2 | — |
| FR-J2-3 | Device key signature required on video creation | TR-API-VID-2 | D16 |
| FR-J2-4 | Failed uploads retry with exponential backoff (1s→2s→4s→8s→16s→32s), max 3 retries | TR-API-VID-3 | — |
| FR-J2-5 | 4xx errors are terminal (no retry); 5xx/network errors retry | TR-API-VID-3 | — |
| FR-J2-6 | No chunk disappears without user-visible indication | — | — |
| FR-J2-7 | Corrupted chunks are not deleted locally | — | — |
| FR-J2-8 | On network loss: pause queue, resume on reconnect | TR-PLAT-NET-1 | — |
| FR-J2-9 | Per-contact wrapped keys uploaded for each video (UPSERT, retry-safe) | TR-API-INBOX-4 | D22 |

---

### J3: View Own Videos

**User experience:** Open library → select video → streaming chunk-by-chunk playback.

| ID      | Requirement                                                                 | Implements                      | Governed by |
| ------- | --------------------------------------------------------------------------- | ------------------------------- | ----------- |
| FR-J3-1 | Playback is download-then-decrypt, not server-side streaming                | TR-API-VID-5, TR-CRYPTO-CHUNK-4 | —           |
| FR-J3-2 | Chunks cached locally after download for subsequent playback                | TR-PLAT-CACHE-1                 | —           |
| FR-J3-3 | Location displayed as tappable map link (Google Maps / Apple Maps)          | —                               | —           |
| FR-J3-4 | Seek calculates target chunk index and decrypts from that point             | TR-CRYPTO-CHUNK-4               | —           |
| FR-J3-5 | PIN session required for library access (deferred to beta; prototype: open) | TR-API-PIN-1                    | D20         |

---

### J4: Share with Trusted Contact

**User experience:** Tap "Add Contact" → generate invite link → share via platform share sheet (Messages, Signal, etc.).

| ID      | Requirement                                                                           | Implements                      | Governed by |
| ------- | ------------------------------------------------------------------------------------- | ------------------------------- | ----------- |
| FR-J4-1 | Invite link generated with crypto material in URL fragment (never sent to server)     | TR-CRYPTO-SHARE-2, SR-PRIV-3    | D8          |
| FR-J4-2 | Each contact gets an independent cryptographic keypair (per-contact isolation)        | TR-CRYPTO-SHARE-3               | D8          |
| FR-J4-3 | Before-the-fact sharing: all future recordings auto-wrap keys to all trusted contacts | TR-CRYPTO-SHARE-1               | D22         |
| FR-J4-4 | Maximum 3 trusted contacts (provisional, server-side configurable)                    | TR-API-INBOX-1                  | —           |
| FR-J4-5 | Invite link expires after 72 hours                                                    | TR-API-INBOX-2                  | —           |
| FR-J4-6 | Sharer holds revoke token locally and in encrypted contact backup blob                | TR-CRYPTO-SHARE-5, TR-API-REC-3 | D11         |

---

### J5: Contact Claims Invite & Views Shared Videos

**User experience:** Receive link → tap → open in Bystander → access sharer's videos.

| ID      | Requirement                                                                                 | Implements                        | Governed by |
| ------- | ------------------------------------------------------------------------------------------- | --------------------------------- | ----------- |
| FR-J5-1 | Deep link opens app, parses crypto material from URL fragment                               | TR-CRYPTO-SHARE-4, TR-PLAT-DEEP-1 | D8          |
| FR-J5-2 | Contact claims inbox with access_secret (single-use, 72hr expiry)                           | TR-API-INBOX-3                    | D25         |
| FR-J5-3 | Per-inbox keypair derived deterministically (prevents cross-inbox correlation by server)    | TR-CRYPTO-SHARE-6                 | D22         |
| FR-J5-4 | Already-claimed, expired, and nonexistent inboxes return identical errors                   | TR-API-INBOX-5, SR-PRIV-6         | —           |
| FR-J5-5 | Contact views shared videos via inbox capability (no identity-based access)                 | TR-API-INBOX-6                    | D25         |
| FR-J5-6 | Contact must create a Bystander account to claim inbox (prototype; capability-only at beta) | TR-API-AUTH-1                     | D25         |

---

### J6: Recover on New Device

**User experience:** Install on new device → sign in → enter recovery code → account restored.

**What's preserved:** Video access (library key), API access (password), contact metadata.
**What's rebuilt:** Signing key (new attestation chain), X25519 keypair (contacts re-wrap to new pubkey).
**What's lost:** Signing continuity (new key ≠ old key), un-uploaded chunks (permanent).

| ID      | Requirement                                                                     | Implements                           | Governed by |
| ------- | ------------------------------------------------------------------------------- | ------------------------------------ | ----------- |
| FR-J6-1 | Recovery code NEVER sent to server — all derivations happen client-side in Rust | TR-CRYPTO-REC-4, SR-PRIV-1           | D6          |
| FR-J6-2 | Recovery restores library key (video access) and contact metadata               | TR-CRYPTO-REC-5, TR-API-REC-1        | D6, D7      |
| FR-J6-3 | New device generates new signing and sharing keypairs                           | TR-CRYPTO-VAULT-2, TR-CRYPTO-VAULT-3 | D3          |
| FR-J6-4 | Wrong recovery code returns generic error (no oracle)                           | TR-API-REC-2, SR-PRIV-6              | —           |
| FR-J6-5 | Blob auth rate-limited: 5 attempts/hour                                         | TR-API-REC-2                         | —           |
| FR-J6-6 | Single recovery path for prototype (lose code + device = permanent loss)        | —                                    | D7, D10     |
| FR-J6-7 | Contact re-wrapping required on new device (requires sharer online)             | TR-CRYPTO-SHARE-3                    | D8          |

---

### J7: Revoke Contact

**User experience:** Open contacts → select → tap "Stop sharing" → confirm → contact loses future access.

| ID | Requirement | Implements | Governed by |
|----|-------------|------------|-------------|
| FR-J7-1 | Revocation is forward-only — contact keeps anything already downloaded | TR-API-INBOX-7 | D11 |
| FR-J7-2 | UX uses "Stop sharing" (not "Revoke") — honestly communicates the limitation | — | D11 |
| FR-J7-3 | Confirmation dialog: "Contact loses future access. They keep anything already downloaded." | — | — |
| FR-J7-4 | Device key signature required for revocation | TR-API-INBOX-7 | D16 |
| FR-J7-5 | Contact backup blob updated after revocation | TR-API-REC-3 | D6 |

---

### J8: Delete Evidence

**User experience:** Select video → tap delete → confirm → video deleted everywhere.

| ID | Requirement | Implements | Governed by |
|----|-------------|------------|-------------|
| FR-J8-1 | Three-factor gate: JWT + device key signature + PIN session | TR-API-VID-6 | D16, D20 |
| FR-J8-2 | PIN gate deferred to beta; prototype uses auth + device signature | TR-API-VID-6 | D20 |
| FR-J8-3 | Confirmation dialog: "Permanently delete everywhere. Contacts who already downloaded keep copies." | — | D11 |
| FR-J8-4 | Same error for all failure modes (no oracle — can't probe which videos exist) | TR-API-VID-7, SR-PRIV-6 | — |
| FR-J8-5 | If server delete fails, local copy preserved (user can retry) | — | — |

---

### J9: Export Video

**User experience:** Viewing video → tap export → save to Photos/Downloads or share via platform sheet.

| ID | Requirement | Implements | Governed by |
|----|-------------|------------|-------------|
| FR-J9-1 | Export reassembles decrypted chunks into standard MP4 | TR-PLAT-EXPORT-1 | — |
| FR-J9-2 | Export is plain MP4 for prototype (no signed packaging) | — | — |
| FR-J9-3 | Check available storage before starting export | — | — |

---

### J10: Sign Out

**User experience:** Tap sign out → confirmation → app returns to sign-in screen.

| ID | Requirement | Implements | Governed by |
|----|-------------|------------|-------------|
| FR-J10-1 | PIN-gated sign-out (deferred to beta; prototype: confirmation dialog only) | TR-API-PIN-2 | D20 |
| FR-J10-2 | Warning dialog if un-uploaded chunks exist (non-dismissible until acknowledged) | — | — |
| FR-J10-3 | Contact backup blob flushed to server before vault wipe | TR-API-REC-3 | D6 |
| FR-J10-4 | Vault wiped from memory on sign-out | TR-CRYPTO-VAULT-5 | D24 |
| FR-J10-5 | CacheBundle preserved in platform secure storage (re-sign-in without recovery code) | TR-CRYPTO-VAULT-6 | — |

---

## 4. Scope

### In Scope (Prototype / M1)

- All journeys J0-J10 end-to-end on iOS (Android on hold, resuming after iOS complete)
- Shared Rust crypto core via UniFFI (Kotlin + Swift bindings)
- Before-the-fact sharing with trusted contacts (D22)
- Recovery code (D6)
- Device key signatures on destructive operations (D16)
- Invite code gating for registration
- Three-timestamp provenance (GPS, OS, server)
- Data versioning (version byte in chunk format)

### In Scope (User Validation / M2)

Everything in M1, plus:
- Certificate pinning (Cloudflare root CA pins)
- Client-side API field encryption (sensitive fields → server pubkey)
- Informed consent disclosure on first run
- Both platforms fully working (cross-platform sharing)
- Full provenance (GPS, sensors, three timestamps)
- Performance: 15+ min recording without thermal throttling
- Accessibility: 48dp/44pt touch targets, one-handed operation, high-contrast
- 5-10 testers from target populations

### Deferred to Beta/MVP

| Feature | Reason | Dependency |
|---------|--------|-----------|
| PIN setup and entry (D20) | Backend middleware ready, app integration pending | — |
| App integrity (D21) | Play Integrity / App Attest. Controlled cohorts don't need it. | — |
| Push notification relay | Separate service (push tokens never in main DB) | Architecture committed |
| Anonymous upload | Remove creator_id scaffolding. 3-5 days. | Required before real users |
| Verification CLI | Open-source tool for journalists/lawyers | — |
| C2PA metadata | Ed25519 + attestation sufficient for prototype | D1 |
| Social recovery | Contacts hold library key shards | D10 |
| Multi-device sync | Single device for beta. Recovery code as manual sync. | D9 |
| Per-video sharing | Before-the-fact shares with ALL contacts for prototype | D22 |
| Report/block mechanism | Required by app stores, not for prototype | — |

### Out of Scope (Future)

- RFC 3161 timestamp authority
- Blockchain timestamp anchoring
- OPAQUE password auth (RFC 9807)
- Domain fronting / alternative access
- Web viewer for contacts
-
---

## 5. Non-Functional Requirements

| ID | Category | Requirement | Governed by |
|----|----------|-------------|-------------|
| FR-NF-1 | Performance | Crypto+sign+store pipeline non-blocking to recording loop | D24 |
| FR-NF-2 | Performance | 15+ min recording on mid-range hardware without thermal throttling (M2) | — |
| FR-NF-3 | Performance | Cold start latency and battery drain baselined from M1 for M2 targets | — |
| FR-NF-4 | Platform | iOS 15+ and Android API 28+ | D24, D29 |
| FR-NF-5 | Platform | Shared Rust crypto core via UniFFI — crypto written once | D24 |
| FR-NF-6 | Security | All security controls enabled. No secrets exposed to clients. | — |
| FR-NF-7 | Security | Pre-commit hooks: gitleaks, private key detection, whitespace, YAML/JSON | — |
| FR-NF-8 | Network | Chunks queue locally on loss, drain on reconnect. No chunk disappears without user visibility. | — |
| FR-NF-9 | Accessibility | 48dp/44pt touch targets. One-handed recording. High-contrast in sunlight. | — |
| FR-NF-10 | Accessibility | Stress-tested for shaking hands, running, extreme conditions | — |
| FR-NF-11 | Data | Version byte in chunk format for M1→M2 migration path | — |
| FR-NF-12 | Data | M1 data may be re-processed or discarded for M2 | — |

---

## 6. Success Criteria

### M1 — Architecture Proof

| ID | Criterion | Validates |
|----|-----------|-----------|
| FR-SC-1 | All journeys (J0-J10) complete end-to-end on iOS | All FRs |
| FR-SC-2 | Crypto pipeline: record → sign → encrypt → upload → download → decrypt → play | FR-J1-*, FR-J2-*, FR-J3-* |
| FR-SC-3 | Sharing: invite link → claim → view shared videos | FR-J4-*, FR-J5-* |
| FR-SC-4 | Recovery code display: 13 groups, guided storage, chunk-loss warning, confirmation | FR-J0-2, FR-J0-8 |
| FR-SC-5 | Delete: auth + device signature gate (PIN deferred) | FR-J8-1, FR-J8-2 |
| FR-SC-6 | Failure modes handled: network loss/retry, corrupted segments, quota, background interrupts | FR-J2-4 through FR-J2-8, FR-J1-9 |
| FR-SC-7 | Recovery restores server-held content; un-uploaded chunks permanently lost | FR-J6-2, FR-J6-6 |
| FR-SC-8 | Before-the-fact sharing: auto-wrap to all contacts on upload | FR-J1-7, FR-J4-3 |

### M2 — User Validation

| ID | Criterion | Validates |
|----|-----------|-----------|
| FR-SC-9 | Certificate pinning + API field encryption enabled | SR-TRANS-1, SR-TRANS-2 |
| FR-SC-10 | Both platforms fully working (cross-platform sharing) | FR-NF-5 |
| FR-SC-11 | All provenance fields operational (GPS, sensors, three timestamps) | FR-J1-3, FR-J1-5 |
| FR-SC-12 | Informed consent on first run: prototype status, data loss risks, recovery code criticality | — |
| FR-SC-13 | 15+ min recording without thermal throttling | FR-NF-2 |
| FR-SC-14 | Accessibility across all journeys | FR-NF-9, FR-NF-10 |
| FR-SC-15 | 5-10 testers from target populations per validated test plan | — |

---

## 7. Glossary

| Term | Definition |
|------|-----------|
| **Library key** | 32-byte AES-256 key that wraps all video keys. Lives only in Rust vault. |
| **Video key** | 32-byte random key per recording. Wrapped by library key for storage, per-contact for sharing. |
| **Chunk key** | 32-byte HKDF-derived key per chunk. Ephemeral — used once, zeroed immediately. |
| **Recovery code** | 256-bit entropy, Crockford Base32 encoded. User's only recovery path. Never sent to server. |
| **CacheBundle** | {encrypted_cache_blob, cache_key} for fast subsequent launches without re-entering recovery code. |
| **Inbox** | Anonymous mailbox for sharing. No creator identity stored. Capability-based access. |
| **Before-the-fact sharing** | Video keys auto-wrapped to all trusted contacts on each recording. No per-video user action. |
| **Area gate** | PIN unlocks an area (library, contacts) for a session. Actions within use the session token. |
| **Forward-only revocation** | Revoked contact loses future access. Already-downloaded content is theirs permanently. |
| **Zeroizing** | Rust wrapper that overwrites key material memory on Drop. Prevents residual key exposure. |
