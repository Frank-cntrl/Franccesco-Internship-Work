# Flow Specs

Cross-platform flow specifications for Witness M1. Each flow defines the ideal behavior, observable events, and error states. Both Android and iOS must implement identically unless a delta is documented in [Platform Deltas](#platform-deltas).

**Three layers per flow:**
1. **Spec** — the ideal (written first, before implementation)
2. **Implementation map** — step → Android code → iOS code → match (filled during implementation)
3. **Platform deltas** — intentional differences with rationale (accumulated at bottom)

---

## Index

### Main Flows

| ID | Flow | Sub-flows used | Status |
|----|------|---------------|--------|
| [P1](#p1-record) | Record | S1, S2, S3 | Draft |
| [P2](#p2-upload--retry) | Upload + retry | S3, S7, S13 | Draft |
| [P3](#p3-download--view) | Download & view | S7, S12 | Draft |
| ~~P4~~ | ~~PIN session~~ | — | **Deferred to beta/MVP** (D20 deferral 2026-02-11) |
| [P5](#p5-recover-on-new-device) | Recover on new device | S7 | Draft |
| [P6](#p6-receive--share) | Receive & share | S5, S6, S7 | Draft |
| [P7](#p7-register--first-run) | Register + first run | S11 | Draft |
| [P8](#p8-delete-evidence) | Delete evidence | S7 | Draft |
| [P9](#p9-revoke-contact) | Revoke contact | S6, S7 | Draft |
| [P10](#p10-export-video) | Export video | — | Draft |

### Sub-flows

| ID | Flow | Used by | Status |
|----|------|---------|--------|
| [S1](#s1-provenance-construction) | Provenance construction | P1 | Draft |
| [S2](#s2-segment-boundary) | Segment boundary | P1 | Draft |
| [S3](#s3-background-lifecycle) | Background lifecycle | P1, P2 | Draft |
| ~~S4~~ | ~~PIN lockout + recovery reset~~ | ~~P4~~ | **Deferred to beta/MVP** |
| [S5](#s5-invite-link-construction--parsing) | Invite link construction + parsing | P6 | Draft |
| [S6](#s6-contact-backup-blob-sync) | Contact backup blob sync | P6, P7, P9 | Draft |
| [S7](#s7-auth-token-lifecycle) | Auth token lifecycle | P2, P3, P5, P6, P8, P9 | Draft |
| [S8](#s8-sign-in) | Sign in (existing device) | — | Draft |
| [S9](#s9-sign-out) | Sign out | — | Draft |
| ~~S10~~ | ~~Change PIN~~ | — | **Deferred to beta/MVP** |
| [S11](#s11-cold-start--vault-unlock) | Cold start / vault unlock | P7 | Draft |
| [S12](#s12-local-cache-management) | Local cache management | P3 | Draft |
| [S13](#s13-offline--online-transition) | Offline → online transition | P2 | Draft |

---

## Main Flows

### P1: Record

**PRD journey:** J1 (record portion)
**Sub-flows:** [S1](#s1-provenance-construction), [S2](#s2-segment-boundary), [S3](#s3-background-lifecycle)
**PIN required:** No
**Auth required:** Yes ([S7](#s7-auth-token-lifecycle))
**Decisions:** D2 (Ed25519 signing), D4 (timestamps), D13 (provenance), D24 (Rust core), D28 (random video keys)

#### Preconditions

- User authenticated, vault unlocked
- Camera + microphone permissions granted
- GPS fix acquired at session start (M1: best-effort, null if unavailable)

#### Steps

1. User taps record button
2. Generate `session_id` (UUID v4)
3. Generate video key: `vault.generate_video_key()` → random 32-byte key, wrapped with library key, stored in vault. Returns `WrappedVideoKey` for upload
4. For each trusted contact: `vault.wrap_current_video_key(contact_x25519_pubkey)` → per-contact wrapped key for D22 upload
5. Start camera + microphone capture
6. Acquire GPS fix → [S1: Construct provenance](#s1-provenance-construction) for chunk 0
7. On segment boundary → [S2: Seal segment](#s2-segment-boundary)
   - 7a. Construct provenance → [S1](#s1-provenance-construction)
   - 7b. **Software signing path** (API 28-30, all iOS): `vault.process_chunk(video_id, chunk_index, video_bytes, provenance, signature=None)` — Rust signs internally with software Ed25519 key. Single FFI call
   - 7c. **Hardware Keystore path** (Android API 31+ with KeyMint v2): `vault.prepare_signing_input(video_bytes, provenance)` → signing input bytes → native signs with Hardware Keystore → `vault.process_chunk(..., signature=Some(sig_bytes))`. Two FFI calls + one Keystore call
   - 7d. `process_chunk()` returns `EncryptedChunk`: `[nonce(12) || ciphertext || auth_tag(16)]`
   - 7e. Plaintext layout inside ciphertext: `[version(1, 0x01) | sig_len(4 LE) | signature | prov_len(4 LE) | provenance_json | video_bytes]`
   - 7f. Enqueue encrypted chunk for upload → [P2](#p2-upload--retry)
   - 7g. Increment `chunk_index`
8. On app background → [S3: Background lifecycle](#s3-background-lifecycle)
9. User long-press (1s) stop button → finalize last segment (step 7) → stop capture

#### Events

| seq | action | args |
|-----|--------|------|
| 1 | `app:start_recording` | `{session_id}` |
| 2 | `rust:generate_video_key` | `{video_id}` |
| 3 | `rust:wrap_video_key_for_contact` | `{contact_id}` (repeated per contact) |
| 4 | `app:start_capture` | `{camera: front\|back}` |
| 5 | `rust:construct_provenance` | `{chunk_index, has_gps}` |
| 6 | `rust:process_chunk` | `{chunk_index, plaintext_size, signing_path: software\|hardware}` |
| 7 | `queue:enqueue_chunk` | `{chunk_index, encrypted_size}` |
| … | repeat 5-7 per segment | |
| N-1 | `app:stop_recording` | `{total_chunks}` |
| N | `rust:process_chunk` | `{chunk_index: final}` (last segment) |

#### Error States

| Condition | Behavior | Both platforms? |
|-----------|----------|-----------------|
| GPS unavailable | Null in provenance, continue recording | Yes |
| Storage full | Finalize current chunk, stop recording, surface error | Yes |
| Camera error mid-recording | Finalize current chunk, stop recording, surface error | Yes |
| `process_chunk()` fails | Log error, skip chunk, continue recording. Do NOT crash | Yes |
| No trusted contacts | Skip step 4 (no wrapped keys). Recording proceeds normally | Yes |
| Camera toggle mid-recording | Finalize current chunk (step 7), restart capture with new camera, new segment | Yes |

#### Implementation Map

| Step | Spec | Android | iOS | Match |
|------|------|---------|-----|-------|
| 1 | Tap record | — | — | — |
| 2 | Generate session_id | — | — | — |
| 3 | generate_video_key() | — | — | — |
| 4 | wrap per contact | — | — | — |
| 5 | Start capture | — | — | — |
| 6 | GPS + provenance | — | — | — |
| 7b | Software signing path | — | — | — |
| 7c | Hardware Keystore path | — | N/A (no HW Keystore Ed25519 on iOS) | DELTA expected |
| 8 | Background | — | — | — |
| 9 | Long-press stop | — | — | — |

---

### P2: Upload + Retry

**PRD journey:** J1 (upload portion)
**Sub-flows:** [S3](#s3-background-lifecycle), [S7](#s7-auth-token-lifecycle), [S13](#s13-offline--online-transition)
**PIN required:** No (upload is automatic, PIN only gates library access)
**Auth required:** Yes
**Decisions:** D16 (device key signature on upload), D22 (before-the-fact sharing)

#### Preconditions

- Encrypted chunk in local queue (from [P1](#p1-record) step 7f)
- Network connectivity (or queue waits for [S13](#s13-offline--online-transition))

#### Steps

1. Dequeue next chunk (FIFO — oldest first)
2. `POST /videos` with `{session_id, chunk_index, wrapped_video_key}` → `video_id`. Device key signature required (D16). `wrapped_video_key` included on first chunk only
3. `POST /videos/:videoId/chunks/:index` with encrypted chunk bytes. Content-SHA256 header for transport integrity
4. On `200`: mark chunk uploaded locally. Server adds server timestamp (D4)
5. For each contact: `POST /video_inbox` with `{inbox_id, video_id, contact_wrapped_key}`. Auth required. UPSERT behavior (retry-safe)
6. `POST /videos/:videoId/complete` when all chunks for a session are uploaded
7. On upload failure → retry logic:
   - `4xx`: mark failed, do NOT retry (client error)
   - `5xx` / network error: exponential backoff (1s → 2s → 4s → 8s → 16s → 32s), jitter, max 3 retries per attempt cycle
   - After max retries: skip chunk, continue with next. Do NOT block pipeline
   - Corrupted chunk on server: do not mark uploaded, do not delete local, retry with backoff
8. On app background → [S3](#s3-background-lifecycle): continue uploading queued chunks
9. On network loss → [S13](#s13-offline--online-transition): pause queue, resume on reconnect

#### Events

| seq | action | args |
|-----|--------|------|
| 1 | `upload:dequeue` | `{chunk_index, session_id}` |
| 2 | `api:POST` | `{path: /videos, status}` |
| 3 | `api:POST` | `{path: /videos/:id/chunks/:index, status}` |
| 4 | `upload:mark_uploaded` | `{chunk_index}` |
| 5 | `api:POST` | `{path: /video_inbox, status, contact_id}` (per contact) |
| 6 | `api:POST` | `{path: /videos/:id/complete, status}` |
| 7 | `upload:retry` | `{chunk_index, attempt, backoff_ms}` (on failure) |
| 8 | `upload:skip` | `{chunk_index, reason}` (after max retries) |

#### Error States

| Condition | Behavior | Both platforms? |
|-----------|----------|-----------------|
| Network loss mid-upload | Pause queue, resume on reconnect ([S13](#s13-offline--online-transition)) | Yes |
| Server 5xx | Backoff + retry, max 3 | Yes |
| Server 4xx | Mark failed, skip, continue pipeline | Yes |
| Auth token expired | Refresh token ([S7](#s7-auth-token-lifecycle)), retry request | Yes |
| ~~PIN session expired (for step 5)~~ | ~~Re-acquire PIN session~~ | PIN deferred |
| App killed during upload | On next launch: scan local queue, resume from unuploaded chunks | Yes |
| Chunk upload succeeds but /complete fails | Retry /complete on next cycle. Chunks are already on server | Yes |

#### Implementation Map

| Step | Spec | Android | iOS | Match |
|------|------|---------|-----|-------|
| 1 | Dequeue FIFO | — | — | — |
| 2 | POST /videos | — | — | — |
| 3 | POST chunks | — | — | — |
| 5 | POST /video_inbox per contact | — | — | — |
| 7 | Retry: backoff 1-32s, max 3 | — | — | — |
| 8 | Background upload | — | — | DELTA expected (Service vs URLSession) |
| 9 | Network loss handling | — | — | — |

---

### P3: Download & View

**PRD journey:** J2
**Sub-flows:** [S7](#s7-auth-token-lifecycle), [S12](#s12-local-cache-management)
**PIN required:** No (PIN deferred to beta/MVP — D20 deferral 2026-02-11)
**Auth required:** Yes
**Decisions:** D28 (video key unwrap)

#### Preconditions

- User authenticated, vault unlocked

#### Steps

1. User opens video library
2. Fetch video list: `GET /videos` → list of `{video_id, session_id, chunk_count, created_at}`
3. User selects video
4. For each chunk (streaming playback):
   - 4a. Check local cache ([S12](#s12-local-cache-management)). If cached, use local
   - 4b. If not cached: `GET /videos/:videoId/chunks/:index` → encrypted chunk bytes
   - 4c. `vault.decrypt_chunk(video_id, chunk_index, encrypted_bytes)` → plaintext
   - 4d. Parse plaintext: `[version(1) | sig_len(4 LE) | signature | prov_len(4 LE) | provenance_json | video_bytes]`
   - 4e. Feed `video_bytes` to media player
5. Playback continues chunk-by-chunk (streaming decryption)
6. User seeks → calculate target chunk index, decrypt from that point

#### Events

| seq | action | args |
|-----|--------|------|
| 1 | `app:open_library` | — |
| 2 | `api:GET` | `{path: /videos, status, count}` |
| 3 | `app:select_video` | `{video_id}` |
| 4 | `cache:check` | `{chunk_index, hit: bool}` |
| 5 | `api:GET` | `{path: /videos/:id/chunks/:index, status}` (on cache miss) |
| 6 | `rust:decrypt_chunk` | `{chunk_index, plaintext_size}` |
| 7 | `app:playback_start` | `{video_id}` |

#### Error States

| Condition | Behavior | Both platforms? |
|-----------|----------|-----------------|
| ~~PIN session expired during playback~~ | ~~Pause playback, prompt PIN re-entry~~ | PIN deferred |
| Chunk download fails | Retry with backoff. If persistent, show error, continue playing cached chunks | Yes |
| Decryption fails (tampered chunk) | Show error for that chunk, skip to next, log | Yes |
| Seek to chunk not yet downloaded | Download target chunk, show loading indicator | Yes |

#### Implementation Map

| Step | Spec | Android | iOS | Match |
|------|------|---------|-----|-------|
| 1 | Open library (no gate for prototype) | — | — | — |
| 4a | Cache check | — | — | — |
| 4c | decrypt_chunk() | — | — | — |
| 4e | Feed to player | — | — | DELTA expected (ExoPlayer vs AVPlayer) |
| 6 | Seek | — | — | — |

---

### P4: PIN Session — DEFERRED TO BETA/MVP

> **Deferred 2026-02-11.** PIN area-gate model (D20) deferred from prototype. Core flows (record, upload, download, share, recover) take priority. Backend middleware is implemented (`src/middleware/pin.ts`) — unwire `requirePinSession` and `requireFreshPin` from routes for prototype, re-wire at beta. See D20 in decisions-log.md for full deferral rationale.
>
> **For prototype:** Library access is open. Delete requires auth + device signature (no PIN). Sign-out has confirmation dialog only. No PIN setup in onboarding.
>
> **For beta/MVP:** PIN optional with persistent nudge. Mandatory for destructive actions (delete). Full spec preserved below for when this ships.

<details>
<summary>Full P4 spec (collapsed — for beta/MVP implementation)</summary>

**PRD journey:** Sub-flow (gates J2, J4, J7, J8, sign-out, change PIN)
**Sub-flows:** None
**Decisions:** D20 (area-gate model, server-verified, no biometric)

#### PIN gates these areas (D20 doors)

1. Video library access (P3)
2. Trusted contacts / sharing operations (P6 step 5)
3. Sign out ([S9](#s9-sign-out)) — one-shot, even with active session
4. Change PIN ([S10](#s10-change-pin)) — one-shot, even with active session

#### Steps

1. User triggers PIN-gated action
2. If door 3 or 4: always prompt PIN (one-shot, active session ignored)
3. If door 1 or 2: check for active PIN session token
   - 3a. If valid token exists AND `last_activity + 5min >= now` (server-enforced): proceed, refresh `last_activity`
   - 3b. If no token or expired: prompt PIN entry
4. User enters PIN
5. `POST /pin/verify` with `{pin}` → server checks against stored `pin_hash`
   - 5a. Success: server generates 256-bit random token, stores `SHA-256(token)` in `pin_sessions`, returns token
   - 5b. Failure: increment `failed_attempts`. Return remaining attempts
6. Client stores session token in memory (NOT persisted to disk)
7. Subsequent PIN-gated actions use token: server validates `SHA-256(token)` match + `last_activity + 5min >= now`
8. Token invalidation triggers (client discards token):
   - App backgrounds
   - Screen lock
   - 5-minute idle (client-side timer, server enforces independently)

</details>

---

### P5: Recover on New Device

**PRD journey:** J6
**Sub-flows:** [S7](#s7-auth-token-lifecycle)
**PIN required:** No
**Auth required:** Email + password, then recovery code
**Decisions:** D5 (password protects zero key material), D6 (library key recovery), D27 (HKDF commitment)

#### Preconditions

- User has account (email + password)
- User has recovery code (52 Crockford Base32 characters, 13 groups of 4)
- New/wiped device

#### Steps

1. User installs app, taps "Sign In"
2. Enter email + password → `POST /auth/login` → session token
3. User taps "Recover Account" (or prompted if no local vault)
4. Enter recovery code (52 chars)
5. Client-side HKDF derivations (Rust vault, NEVER sent to server):
   - 5a. `derive_blob_auth_token(recovery_code)` → 32-byte token
   - 5b. `derive_reset_token(recovery_code)` → 32-byte token (for PIN reset)
6. `POST /recovery/blobs/auth` with `SHA-256(blob_auth_token)` → server validates against stored hash → returns temp token (256-bit, 5min expiry, scoped to blob read + write + device key registration)
7. `GET /recovery/blobs/library` with temp token → `library_key_blob` (recovery-code-encrypted)
8. Client decrypts library key blob using recovery code: `vault.initialize_from_recovery(recovery_code, library_key_blob)` → vault operational
9. `GET /recovery/blobs/contacts` with temp token → encrypted contact blob
10. Decrypt contact blob → restore contact list (if blob missing or corrupted: empty contact list, log warning, continue)
11. Generate new device Ed25519 keypair (Rust vault for API 28-30, Hardware Keystore for API 31+)
12. `POST /device-keys` with temp token → register new device public key
13. Temp token invalidated after device key registration
14. New CacheBundle generated, stored in platform secure storage
15. Vault fully operational — user can access library

#### Events

| seq | action | args |
|-----|--------|------|
| 1 | `app:recovery_start` | — |
| 2 | `api:POST` | `{path: /auth/login, status}` |
| 3 | `rust:derive_blob_auth_token` | — |
| 4 | `rust:derive_reset_token` | — |
| 5 | `api:POST` | `{path: /recovery/blobs/auth, status}` |
| 6 | `api:GET` | `{path: /recovery/blobs/library, status}` |
| 7 | `rust:initialize_from_recovery` | `{success: bool}` |
| 8 | `api:GET` | `{path: /recovery/blobs/contacts, status}` |
| 9 | `rust:decrypt_contact_blob` | `{contact_count}` |
| 10 | `rust:generate_device_keypair` | `{path: software\|hardware}` |
| 11 | `api:POST` | `{path: /device-keys, status}` |
| 12 | `app:recovery_complete` | — |

#### Error States

| Condition | Behavior | Both platforms? |
|-----------|----------|-----------------|
| Wrong recovery code | Step 6 returns 401. Show error. Do NOT reveal which derivation failed | Yes |
| Blob auth rate limited | 5 attempts/hour/user. Show "try again later" | Yes |
| Library blob decryption fails | Recovery code correct but blob corrupted. Show error, suggest contacting support | Yes |
| Contact blob missing | Continue with empty contact list. User re-invites contacts | Yes |
| Contact blob corrupted | Continue with empty contact list. Log warning | Yes |
| Network failure at step 12 | Vault operational but device key not registered. Retry on next app launch | Yes |
| Temp token expired (5min) | Restart from step 6 | Yes |

#### Implementation Map

| Step | Spec | Android | iOS | Match |
|------|------|---------|-----|-------|
| 5 | HKDF derivations | — | — | — (same Rust) |
| 8 | initialize_from_recovery() | — | — | — (same Rust) |
| 11 | Generate device keypair | — | — | DELTA expected (Keystore vs Secure Enclave vs software) |
| 14 | CacheBundle to secure storage | — | — | DELTA expected (ESP vs Keychain) |

---

### P6: Receive & Share

**PRD journey:** J4 (add contact) + J5 (receive shared video)
**Sub-flows:** [S5](#s5-invite-link-construction--parsing), [S6](#s6-contact-backup-blob-sync), [S7](#s7-auth-token-lifecycle)
**PIN required:** No (PIN deferred to beta/MVP — D20 deferral 2026-02-11)
**Auth required:** Yes (both sharer and contact)
**Decisions:** D8 (per-contact X25519), D22 (before-the-fact sharing), D24 (Rust core)

#### Part A: Sharer adds contact

1. Sharer taps "Add Contact"
2. `POST /share-inboxes` → server creates inbox, returns `{inbox_id, locator}`
3. Construct invite link → [S5](#s5-invite-link-construction--parsing)
   - URL: `https://witness.app/invite/<locator>#<base64url(claim_bundle)>`
   - `claim_bundle` JSON: `{inbox_id, access_secret, sharer_x25519_pubkey, sharer_display_name}`
   - Crypto material in fragment (never sent to server)
4. Share link via platform share sheet
5. Store `revoke_token` locally + in contact backup blob
6. Update contact backup blob → [S6](#s6-contact-backup-blob-sync)

#### Part B: Contact claims invite

7. Contact receives link, opens in Witness app (deep link)
8. Parse invite URL fragment → [S5](#s5-invite-link-construction--parsing)
9. Extract `inbox_id`, `access_secret`, `sharer_x25519_pubkey`, `sharer_display_name`
10. `vault.derive_inbox_x25519_keypair(inbox_id)` → deterministic X25519 keypair for this inbox
11. `POST /share-inboxes/:locator/claim` with `{access_secret, contact_x25519_pubkey}` → bearer token for inbox access
    - Single-use claim. 72hr expiry. Generic error on expired or already-claimed (oracle protection)
12. Store inbox credentials locally

#### Part C: Contact views shared video

13. Contact opens shared library
14. `GET /share-inboxes/:inbox_id/videos` → list of shared video IDs
15. For each video to view:
    - 15a. `GET /video_inbox/:inbox_id/:video_id` → `contact_wrapped_key` (X25519-wrapped video key)
    - 15b. `vault.unwrap_contact_video_key(inbox_id, contact_wrapped_key)` → video key
    - 15c. Download + decrypt chunks (same as [P3](#p3-download--view) steps 4a-4e)
    - 15d. Playback

#### Events

| seq | action | args |
|-----|--------|------|
| 1 | `share:add_contact_start` | — |
| 2 | `api:POST` | `{path: /share-inboxes, status}` |
| 3 | `share:construct_invite` | `{inbox_id}` |
| 4 | `app:share_sheet` | `{platform}` |
| 5 | `share:update_blob` | — |
| — | *Contact side:* | |
| 6 | `share:parse_invite` | `{inbox_id}` |
| 7 | `rust:derive_inbox_keypair` | `{inbox_id}` |
| 8 | `api:POST` | `{path: /share-inboxes/:locator/claim, status}` |
| 9 | `share:claim_complete` | — |
| — | *Viewing:* | |
| 10 | `api:GET` | `{path: /video_inbox/:inbox_id/:video_id, status}` |
| 11 | `rust:unwrap_contact_video_key` | `{video_id}` |
| 12 | `rust:decrypt_chunk` | `{chunk_index}` |

#### Error States

| Condition | Behavior | Both platforms? |
|-----------|----------|-----------------|
| Invite expired (72hr) | Generic error — do NOT distinguish from already-claimed | Yes |
| Invite already claimed | Generic error — same message as expired | Yes |
| Wrong access_secret | Generic error — same message | Yes |
| Contact unwrap fails | Video key corrupted or wrong inbox keypair. Show error | Yes |
| Deep link not installed | Redirect to app store (platform-specific) | DELTA expected |

#### Implementation Map

| Step | Spec | Android | iOS | Match |
|------|------|---------|-----|-------|
| 3 | Construct invite URL | — | — | — |
| 4 | Share sheet | — | — | DELTA expected (Intent vs UIActivityViewController) |
| 7 | Deep link handling | — | — | DELTA expected (App Links vs Universal Links) |
| 10 | derive_inbox_keypair() | — | — | — (same Rust) |
| 11 | unwrap_contact_video_key() | — | — | — (same Rust) |

---

### P7: Register + First Run

**PRD journey:** J0
**Sub-flows:** [S11](#s11-cold-start--vault-unlock)
**PIN required:** No (PIN deferred to beta/MVP — D20 deferral 2026-02-11)
**Auth required:** No (account created during this flow)
**Decisions:** D2 (Ed25519), D5 (password protects zero key material), D6 (recovery code), D24 (Rust), D27 (HKDF tokens), R36 (invite code gating)

#### Steps

1. User installs app, opens first time
2. Onboarding screens: what the app does, permissions explanation
3. Request permissions: camera, microphone, location
4. Create account: enter email + password + invite code (R36) → `POST /auth/signup` (account created, session token returned). **Contact exemption:** contacts arriving via J4/J5 invite link register without invite code — the invite link IS authorization to create an account
5. Vault initialization (Rust core):
   - 5a. Generate library key (random 256-bit)
   - 5b. Generate Ed25519 signing keypair (software, in vault)
   - 5c. Generate X25519 keypair (in vault)
   - 5d. Generate recovery code (256-bit entropy → 52-char Crockford Base32, 13 groups of 4)
   - 5e. Encrypt library key with recovery code → `library_key_blob`
   - 5f. Derive HKDF tokens from recovery code:
     - `derive_blob_auth_token(recovery_code)` → `blob_auth_token`
     - `derive_reset_token(recovery_code)` → `reset_token`
   - 5g. Generate CacheBundle (cache key + encrypted cache blob)
6. Recovery code display: show all 13 groups, monospace, clear separators
7. Guided secure storage instructions
8. Chunk-loss warning: "Recovery restores only uploaded videos"
9. User confirms they have stored recovery code (confirmation step)
10. **One-time-only display** — recovery code is NEVER shown again
11. Upload registration payload: `POST /auth/signup` (update) or dedicated endpoint:
    - `signing_public_key`
    - `x25519_pubkey`
    - `library_key_blob`
    - `SHA-256(reset_token)` as `reset_token_hash`
    - `SHA-256(blob_auth_token)` as `blob_auth_token_hash`
12. Write empty contact backup blob (version 0) → [S6](#s6-contact-backup-blob-sync)
13. Store CacheBundle in platform secure storage
14. Store device Ed25519 keypair (Hardware Keystore on API 31+, Rust vault on API 28-30)
15. App ready — user can record

#### Events

| seq | action | args |
|-----|--------|------|
| 1 | `app:onboarding_start` | — |
| 2 | `app:permissions_granted` | `{camera, mic, location}` |
| 3 | `api:POST` | `{path: /auth/signup, status}` |
| 4 | `rust:initialize_vault` | — |
| 5 | `rust:generate_recovery_code` | `{length: 52}` |
| 6 | `rust:derive_blob_auth_token` | — |
| 7 | `rust:derive_reset_token` | — |
| 8 | `app:recovery_code_displayed` | — |
| 9 | `app:recovery_code_confirmed` | — |
| 10 | `api:POST` | `{path: /auth/signup (update), status, fields: [signing_pubkey, x25519_pubkey, library_key_blob, reset_token_hash, blob_auth_token_hash]}` |
| 11 | `app:registration_complete` | — |

#### Error States

| Condition | Behavior | Both platforms? |
|-----------|----------|-----------------|
| Invalid/missing/expired/exhausted invite code | Generic error: "Registration failed" — consistent with oracle protection pattern in J4/J6 (R36) | Yes |
| Email already registered | Show error, suggest sign-in | Yes |
| Network failure during step 11 | Vault initialized locally but not registered. Retry on next launch | Yes |
| User backs out during recovery code display | Must restart vault initialization — do NOT persist half-initialized vault | Yes |

#### Implementation Map

| Step | Spec | Android | iOS | Match |
|------|------|---------|-----|-------|
| 3 | Permissions | — | — | DELTA expected (Android manifest vs iOS Info.plist) |
| 5a-5g | Vault init | — | — | — (same Rust) |
| 6-10 | Recovery code display | — | — | — |
| 13 | CacheBundle storage | — | — | DELTA expected (ESP vs Keychain) |
| 14 | Device keypair storage | — | — | DELTA expected (Keystore vs Secure Enclave vs software) |

---

### P8: Delete Evidence

**PRD journey:** J8
**Sub-flows:** [S7](#s7-auth-token-lifecycle)
**PIN required:** No (PIN deferred to beta/MVP — D20 deferral 2026-02-11. For prototype: auth + device signature only)
**Auth required:** Yes
**Decisions:** D11 (forward-only), D16 (device key sig)

#### Steps

1. User selects video, taps delete
2. Confirmation dialog: "This will permanently delete this recording everywhere. Contacts who already downloaded keep their copies."
3. `DELETE /videos/:videoId` with device key signature (D16)
   - Server verifies: auth + device key signature
   - Server deletes: R2 chunks + wrapped keys + video record
4. On `200`: delete local chunks + metadata
5. Update UI — video removed from library

#### Events

| seq | action | args |
|-----|--------|------|
| 1 | `app:delete_start` | `{video_id}` |
| 2 | `app:delete_confirmed` | — |
| 3 | `api:DELETE` | `{path: /videos/:id, status}` |
| 4 | `app:delete_local` | `{video_id}` |
| 5 | `app:delete_complete` | — |

#### Error States

| Condition | Behavior | Both platforms? |
|-----------|----------|-----------------|
| Server delete fails | Show error. Do NOT delete local copy. Retry option | Yes |
| Network loss | Show error. Do NOT delete local copy | Yes |
| Device key sig invalid | Server rejects. Show generic error | Yes |

#### Implementation Map

| Step | Spec | Android | iOS | Match |
|------|------|---------|-----|-------|
| 2 | Confirmation dialog | — | — | — |
| 3 | DELETE with device sig | — | — | — |
| 4 | Delete local | — | — | — |

---

### P9: Revoke Contact

**PRD journey:** J7
**Sub-flows:** [S6](#s6-contact-backup-blob-sync), [S7](#s7-auth-token-lifecycle)
**PIN required:** No (PIN deferred to beta/MVP — D20 deferral 2026-02-11)
**Auth required:** Yes
**Decisions:** D11 (forward-only — contact keeps already-downloaded content)

#### Steps

1. User opens trusted contacts
2. Select contact, tap revoke
3. Confirmation dialog: "This contact will lose access to future recordings. They keep anything already downloaded."
4. `DELETE /share-inboxes/:inbox_id` with auth + device signature
   - Server: delete all wrapped keys for this inbox, invalidate inbox
5. Remove contact from local contact list
6. Update contact backup blob → [S6](#s6-contact-backup-blob-sync)

#### Events

| seq | action | args |
|-----|--------|------|
| 1 | `share:revoke_start` | `{inbox_id}` |
| 2 | `app:revoke_confirmed` | — |
| 3 | `api:DELETE` | `{path: /share-inboxes/:inbox_id, status}` |
| 4 | `share:remove_local` | `{inbox_id}` |
| 5 | `share:update_blob` | — |

#### Error States

| Condition | Behavior | Both platforms? |
|-----------|----------|-----------------|
| Server delete fails | Show error. Do NOT remove local contact yet — retry | Yes |
| Blob sync fails after revoke | Contact removed server-side but blob not updated. Recovery would restore stale contact list. Retry blob sync | Yes |

#### Implementation Map

| Step | Spec | Android | iOS | Match |
|------|------|---------|-----|-------|
| 4 | DELETE inbox | — | — | — |
| 6 | Blob sync | — | — | — |

---

### P10: Export Video

**PRD journey:** J3
**Sub-flows:** None (or [P3](#p3-download--view) if chunks not cached locally)
**PIN required:** No (PIN deferred to beta/MVP — D20 deferral 2026-02-11)
**Auth required:** Yes (if download needed)
**Decisions:** None specific

#### Steps

1. User viewing video ([P3](#p3-download--view)), taps export
2. Decrypt all chunks (if not already decrypted for playback)
3. Reassemble into standard MP4 file
4. Present platform save/share dialog
   - Android: share sheet or save to Downloads
   - iOS: share sheet or save to Photos

#### Events

| seq | action | args |
|-----|--------|------|
| 1 | `app:export_start` | `{video_id, chunk_count}` |
| 2 | `rust:decrypt_chunk` | `{chunk_index}` (repeated per chunk) |
| 3 | `app:reassemble_mp4` | `{total_size}` |
| 4 | `app:export_complete` | `{destination}` |

#### Error States

| Condition | Behavior | Both platforms? |
|-----------|----------|-----------------|
| Insufficient storage for reassembled MP4 | Show error before starting | Yes |
| Decryption fails on one chunk | Abort export, show error | Yes |

#### Implementation Map

| Step | Spec | Android | iOS | Match |
|------|------|---------|-----|-------|
| 3 | Reassemble MP4 | — | — | DELTA expected (MediaMuxer vs AVAssetWriter) |
| 4 | Save/share dialog | — | — | DELTA expected (Intent vs UIActivityViewController) |

---

## Sub-flows

### S1: Provenance Construction

**Used by:** [P1](#p1-record) steps 6, 7a
**Decisions:** D4 (three timestamps), D13 (signed provenance)

#### Input

- `session_id`: UUID v4 (from P1 step 2)
- `chunk_index`: u32
- GPS fix (from session start): `{lat, lon, altitude, accuracy, gps_timestamp}` — nullable
- OS timestamp: milliseconds since epoch (at chunk seal time)
- Device info: `{make, model}` — from platform API

#### Output

- `ProvenanceData` struct (Rust-typed, serialized as JSON)

#### Steps

1. Build `ProvenanceData`:
   ```json
   {
     "session_id": "uuid",
     "chunk_index": 0,
     "gps": {
       "lat": 40.7128,
       "lon": -74.0060,
       "altitude": 10.0,
       "accuracy": 5.0,
       "timestamp": 1707500000000
     },
     "os_timestamp": 1707500000123,
     "device": {
       "make": "Samsung",
       "model": "Galaxy S9"
     }
   }
   ```
2. Null fields included (not omitted) — `"gps": null` when unavailable
3. JSON serialization in Rust (serde_json) — canonical field order guaranteed by struct definition
4. Encoding: UTF-8, no BOM, no trailing newline

#### Invariants

- Identical JSON bytes for identical input on both platforms (serialization is in Rust — guaranteed)
- `chunk_index` monotonically increasing within session
- `session_id` constant within session
- GPS fix from session start reused for all chunks (not re-acquired per chunk)

#### Platform notes

Provenance serialization happens in Rust. Both platforms pass the same typed `ProvenanceData` fields over FFI. Drift risk is in the **input** (GPS values, timestamp precision), not the serialization.

---

### S2: Segment Boundary

**Used by:** [P1](#p1-record) step 7
**Decisions:** None specific — driven by camera/codec configuration

#### When to seal a segment

- **Time-based:** every N seconds of recorded video (N = TBD, current Android is 2s chunks)
- Camera toggle → immediate seal + new segment
- App background → immediate seal
- Stop recording → immediate seal (final chunk)

#### What happens at boundary

1. MediaCodec/AVAssetWriter flushes current segment → raw video bytes
2. Provenance constructed ([S1](#s1-provenance-construction))
3. Chunk encrypted ([P1](#p1-record) step 7b/7c)
4. Chunk enqueued for upload ([P2](#p2-upload--retry))
5. `chunk_index` incremented

#### Invariants

- Both platforms use the same segment duration
- Segment duration is a constant, not adaptive
- A segment boundary never splits a GOP (group of pictures) — align to keyframes

#### Implementation Map

| Item | Android | iOS | Match |
|------|---------|-----|-------|
| Segment duration | — | — | — (must be identical) |
| Keyframe alignment | — | — | — |
| Camera toggle handling | — | — | — |

---

### S3: Background Lifecycle

**Used by:** [P1](#p1-record) step 8, [P2](#p2-upload--retry) step 8
**Decisions:** PRD: "Recording stops on background/interruption"

#### Recording behavior on background

1. Recording STOPS (not pauses)
2. Current segment finalized immediately (seal + encrypt + enqueue)
3. User must manually restart recording on foreground return
4. Clear indication to user that recording has stopped

#### Upload behavior on background

1. Upload queue CONTINUES (does not pause)
2. Platform-specific mechanism:
   - Android: Foreground Service (`UploadCompletionService`)
   - iOS: URLSession background transfer
3. Queued chunks drain in background

#### Foreground return

1. If recording was active: show "Recording stopped" indicator
2. Upload queue continues/resumes automatically
3. No automatic recording restart

#### Implementation Map

| Item | Android | iOS | Match |
|------|---------|-----|-------|
| Recording stops on background | — | — | — |
| Upload continues in background | — | — | DELTA expected (Service vs URLSession) |
| User notification of stopped recording | — | — | — |

---

### S4: PIN Lockout + Recovery Reset — DEFERRED TO BETA/MVP

> **Deferred 2026-02-11.** Part of PIN area-gate model (D20). Backend implementation exists (`pin.ts`). See [P4](#p4-pin-session) for full deferred spec.

---

### S5: Invite Link Construction + Parsing

**Used by:** [P6](#p6-receive--share) steps 3, 8
**Decisions:** Tech plan Q2 decision

#### Construction (sharer side)

1. Server returns `{inbox_id, locator}` from inbox creation
2. Build `claim_bundle` JSON: `{inbox_id, access_secret, sharer_x25519_pubkey, sharer_display_name}`
3. Base64url-encode `claim_bundle` (RFC 4648 §5, no padding)
4. URL: `https://witness.app/invite/<locator>#<base64url(claim_bundle)>`
5. Locator in path (server routes to inbox). Crypto material in fragment (never sent to server)

#### Parsing (contact side)

1. Receive URL via deep link handler
2. Extract fragment (everything after `#`)
3. Base64url-decode fragment → `claim_bundle` JSON
4. Parse: `inbox_id`, `access_secret`, `sharer_x25519_pubkey`, `sharer_display_name`

#### Invariants

- Fragment is NEVER sent to server (browser/HTTP spec guarantees this)
- Base64url encoding: no padding, RFC 4648 §5
- `claim_bundle` JSON field order: alphabetical (canonical)

---

### S6: Contact Backup Blob Sync

**Used by:** [P6](#p6-receive--share) step 6, [P7](#p7-register--first-run) step 13, [P9](#p9-revoke-contact) step 6
**Decisions:** D6 (recovery), tech plan 5.8

#### Triggers

- J0 (register): write empty blob (version 0)
- J4 (add contact): encrypt updated contact list, upload, increment version
- J7 (revoke contact): encrypt updated contact list, upload, increment version
- Sign-out: flush blob to server before vault wipe

#### Steps

1. Serialize current contact list to JSON
2. Encrypt with recovery code via Rust vault
3. `PUT /recovery/blobs/contacts` with `{encrypted_blob, version}` + auth token
4. On failure: retry with backoff. If persistent: log error, continue (non-blocking). Recovery will get stale contact list

#### Invariants

- Version monotonically increasing
- Blob always written AFTER the contact change succeeds (not before)
- Sign-out MUST flush blob before vault wipe

---

### S7: Auth Token Lifecycle

**Used by:** P2, P3, P5, P6, P8, P9
**Decisions:** PRD acceptance criteria

#### Token types

- **Session token**: issued at login/signup, long-lived, refreshable
- ~~**PIN session token**: issued at PIN verify, 5min idle expiry, memory-only~~ (PIN deferred to beta/MVP)
- **Recovery temp token**: issued at recovery blob auth, 5min expiry, scoped (see [P5](#p5-recover-on-new-device))

#### Session token lifecycle

1. Issued at `POST /auth/login` or `POST /auth/signup`
2. Included in `Authorization` header on all API calls
3. Refresh mechanism: TBD (JWT expiry-only for prototype, per PRD)
4. Invalidated on sign-out

#### Implementation Map

| Item | Android | iOS | Match |
|------|---------|-----|-------|
| Token storage | — | — | — |
| Token refresh | — | — | — |
| Header injection | — | — | — |

---

### S8: Sign In

**Used by:** Daily app use on existing device
**Decisions:** D5 (password protects zero key material)

#### Steps

1. User opens app (vault exists locally)
2. Enter email + password → `POST /auth/login` → session token
3. Vault unlock: retrieve CacheBundle from platform secure storage → decrypt vault
4. App ready

#### Events

| seq | action | args |
|-----|--------|------|
| 1 | `app:sign_in_start` | — |
| 2 | `api:POST` | `{path: /auth/login, status}` |
| 3 | `app:vault_unlock` | `{source: cache}` |
| 4 | `app:ready` | — |

---

### S9: Sign Out

**Used by:** Standalone action
**Decisions:** D20 deferred — prototype uses confirmation dialog only

#### Steps

1. User taps sign out → confirmation dialog
2. If un-uploaded chunks: warning dialog — "You have [N] recordings that haven't finished uploading. Signing out will stop uploads."
3. Flush contact backup blob → [S6](#s6-contact-backup-blob-sync)
4. Wipe vault from memory
5. Preserve CacheBundle in platform secure storage (for re-sign-in)
6. Clear session token
7. Navigate to sign-in screen

#### Events

| seq | action | args |
|-----|--------|------|
| 1 | `app:sign_out_confirm` | — |
| 2 | `app:sign_out_warning` | `{pending_chunks: N}` (if N > 0) |
| 3 | `share:flush_blob` | — |
| 4 | `app:vault_wipe` | — |
| 5 | `app:sign_out_complete` | — |

---

### S10: Change PIN — DEFERRED TO BETA/MVP

> **Deferred 2026-02-11.** Part of PIN area-gate model (D20). See [P4](#p4-pin-session) for full deferred spec.

---

### S11: Cold Start / Vault Unlock

**Used by:** [P7](#p7-register--first-run), [S8](#s8-sign-in), every app launch
**Decisions:** D5, D24

#### Steps

1. App launched
2. Check for existing CacheBundle in platform secure storage
   - 2a. Found: decrypt vault using cache key → vault operational → [S8](#s8-sign-in) for auth
   - 2b. Not found: show sign-in / register screen → [P7](#p7-register--first-run) or [S8](#s8-sign-in)
3. If vault operational: check session token validity
   - 3a. Valid: app ready
   - 3b. Expired: prompt re-authentication (email + password)

---

### S12: Local Cache Management

**Used by:** [P3](#p3-download--view)
**Decisions:** None specific (U6 backlog — offline replay broken)

#### Behavior

- Chunks cached locally after download
- Eviction policy: TBD (LRU? size-based? time-based?)
- Known issue: U6 — cache cleaned on playback end, breaks offline replay
- M1: basic caching. M2: proper offline support

---

### S13: Offline → Online Transition

**Used by:** [P2](#p2-upload--retry)
**Decisions:** PRD: chunks queue on network loss, drain on reconnect

#### Steps

1. Network lost → upload queue paused
2. Chunks continue to accumulate locally from recording
3. Network restored → queue resumes
4. Drain order: FIFO (oldest first)
5. No chunk disappears without user-visible indication (PRD requirement)

#### Implementation Map

| Item | Android | iOS | Match |
|------|---------|-----|-------|
| Network state detection | — | — | DELTA expected (ConnectivityManager vs NWPathMonitor) |
| Queue resume trigger | — | — | — |
| Drain order | — | — | — (must be identical: FIFO) |

---

## Platform Deltas

All intentional cross-platform differences. If a behavior is not listed here, it MUST be identical.

| ID | Flow | Step | Android | iOS | Decision | Rationale |
|----|------|------|---------|-----|----------|-----------|
| D-P1-1 | P1 Record | 7c | Hardware Keystore Ed25519 on API 31+ | No HW Keystore Ed25519 (Secure Enclave = P-256 only) | **ACCEPTED** | Software signing via Rust on all iOS. Architecture supports both paths. D2 decided |
| D-P2-1 | P2 Upload | 8 | Foreground Service (UploadCompletionService) | URLSession background transfer | **ACCEPTED** | Platform-mandated. Same outcome: uploads continue in background |
| D-S3-1 | S3 Background | Upload mechanism | Foreground Service | URLSession background transfer | **ACCEPTED** | Same as D-P2-1 |
| D-P3-1 | P3 View | 4e | ExoPlayer (DecryptingDataSource) | AVPlayer (custom AVAssetResourceLoader) | **ACCEPTED** | Platform media players. Decryption is in Rust — identical. Only the player wrapper differs |
| D-P7-1 | P7 Register | 14 | EncryptedSharedPreferences | iOS Keychain | **ACCEPTED** | Platform secure storage. Same security guarantees (hardware-backed at rest) |
| D-P7-2 | P7 Register | 15 | Android Keystore (API 31+) / Rust (API 28-30) | Rust software key (Secure Enclave additive at beta) | **ACCEPTED** | D2. Hardware signing is additive hardening, not architectural |
| D-P10-1 | P10 Export | 3 | MediaMuxer | AVAssetWriter | **ACCEPTED** | Platform MP4 assembly. Input is identical decrypted bytes |
| D-P10-2 | P10 Export | 4 | Intent share sheet / Downloads | UIActivityViewController / Photos | **ACCEPTED** | Platform UI |
| D-S13-1 | S13 Network | Detection | ConnectivityManager | NWPathMonitor | **ACCEPTED** | Platform API. Same observable behavior |
| D-P6-1 | P6 Share | 7 | App Links (AndroidManifest) | Universal Links (apple-app-site-association) | **ACCEPTED** | Platform deep link mechanism |
