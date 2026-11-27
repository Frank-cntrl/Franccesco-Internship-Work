# Task 4.5: iOS Sharing Flows — Technical Plan

**Date:** 2026-02-26
**Status:** Planning
**Branch:** `phase4/sharing`
**Depends on:** 4.1a (done), 4.1b (done), Rust sharing module (done), Phase 3 iOS app (done)

## Overview

Build the iOS sharing system: trusted contacts management, before-the-fact key wrapping in the upload pipeline, invite link generation/claiming, and contact-side video viewing. This connects the existing Rust crypto (`wrap_current_video_key`, `unwrap_contact_video_key`, `derive_inbox_x25519_keypair`) and backend inbox endpoints to the iOS app.

All crypto flows through Rust UniFFI — no native Swift crypto for key wrapping. Contacts use the Witness iOS app to view shared videos (no web viewer for M2). The M2 test case: the team (sharer) shares with family members (contacts), all on iOS.

### Auth Model

Three independent credential types govern sharing. Each has a single purpose:

| Token | Holder | Created | Purpose | HTTP header |
|-------|--------|---------|---------|-------------|
| **JWT** | Sharer (registered user) | Login | User identity for inbox creation (`POST /inboxes`) | `Authorization: Bearer <jwt>` |
| **revoke_token** (32 bytes) | Sharer | Sharer generates at invite time | Inbox ownership proof — check status, revoke | `X-Revoke-Token: <base64url(raw)>` |
| **access_secret** (32 bytes) | Contact | Sharer generates, given to contact via invite link | Read capability — list videos, fetch chunks | `Authorization: Bearer <base64url(raw)>` |

Server stores SHA-256 hashes of `revoke_token` and `access_secret` — never the raw tokens. All comparisons use constant-time `timingSafeEqual`. PIN session: the `requirePinSession` middleware is on `POST /inboxes` and `DELETE /inboxes/:inbox_id`, but it auto-bypasses when the user has no PIN configured (D20 deferral check in `pin.ts`). No backend changes needed — prototype users have no PIN, so the middleware passes through.

### X25519 Keypair Lifecycle

**Sharer:** Generates one X25519 keypair during vault initialization (after `cacheBundle` setup) via `generateX25519Keypair(vault:)`. The 32-byte public key is stored in Keychain under `witness_x25519_pubkey_<userId>`. Called exactly once; subsequent reads come from Keychain. Always available after vault init — no conditional generation.

**Contact:** Does NOT generate a standalone keypair. Per-inbox keys are derived deterministically via `deriveInboxX25519Keypair(vault:, inboxId:)`. Different inbox → different keypair (D25 unlinkability). The private key is derived from the vault root secret + inbox_id, so it's reproducible from recovery.

## Architecture

### Data Flow: Sharer Creates Contact

```
Sharer's App                          Backend                     Contact's App
───────────────────────────────────────────────────────────────────────────────

1. Tap "Add Contact"
   Generate revoke_token (32 bytes)
   SHA-256(revoke_token) ──────────→ POST /inboxes
                                     ← { inbox_id, locator }

2. Build claim_bundle:
   { access_secret, inbox_id,
     sharer_x25519_pubkey,
     sharer_display_name }

3. Construct URL:
   witness.app/invite/<locator>
     #<base64url(claim_bundle)>

4. Share sheet (SMS/iMessage) ─────────────────────────────────→ Receives link

5. Store locally:                                                 Parse claim_bundle
   { inbox_id, revoke_token,                                     derive_inbox_x25519_keypair
     display_name,                                                  (vault, inbox_id)
     status: PENDING }                                              → per-inbox pubkey

                                     POST /inboxes/<locator>/claim ←
                                     { access_secret_hash,
                                       x25519_pubkey }

6. Poll GET /inboxes/:id                                         Store locally:
   (revoke_token auth)                                            { inbox_id,
   → claimed, x25519_pubkey                                        access_secret,
   Cache pubkey locally,                                            sharer_display_name }
   status → ACTIVE
```

### Data Flow: Before-the-Fact Wrapping (Recording)

```
RecordView.startRecording()
  │
  ├─ generateVideoKey(vault)           → video key in vault
  ├─ startVideo(clientVideoId, wrappedVideoKey)
  │
  └─ For each ACTIVE contact:
       wrapCurrentVideoKey(vault, contact.x25519Pubkey)
         → wrapped_key (92 bytes)
       Queue for batch upload

RecordingSession.onChunkReady
  │
  ├─ UploadManager.handleChunk()       → persists + uploads chunk
  └─ (After first chunk registered)
       POST /videos/:videoId/share-inboxes
       { shares: [{ inbox_id, wrapped_key }, ...] }
```

### Key Decisions

1. **Contact storage: Keychain (encrypted JSON blob)** — follows existing pattern (`KeychainManager.setData`/`getData`). Single blob for all contacts, keyed by userId. Simpler than one Keychain entry per contact. Matches Android's EncryptedSharedPreferences approach.

2. **Pubkey fetch: revoke_token-authenticated GET /inboxes/:inbox_id** — new backend endpoint. Sharer polls PENDING contacts on app launch and before recording. Avoids adding `creator_id` to inboxes table (preserves anonymity). The revoke_token already proves ownership.

3. **Wrapping timing: at recording start, not per-chunk** — video key is generated once per recording. Wrap to all ACTIVE contacts once, upload wrapped keys after video registration succeeds. This matches D22 (before-the-fact) and is simpler than per-chunk wrapping.

4. **Invite link: pasteboard/share sheet for prototype**
   - **Security:** The `claim_bundle` is carried in the URL fragment (`#`), which is never sent to any server. The `access_secret` stays client-side end-to-end.
   - **URL format:** `https://witness.app/invite/<locator>#<base64url(claim_bundle)>`
   - **Sharer UX:** Share via `UIActivityViewController` (share sheet — SMS, iMessage, etc.).
   - **Contact UX (prototype):** Paste URL into a text field in the Contacts tab.
   - **Deferred:** Universal Links (automatic app opening when tapping URL) require AASA file + domain verification; deferred to MVP.

5. **Contact viewing: same app, different code path** — contact uses existing `VideoListView`/`VideoPlayerView` but with bearer auth instead of JWT, and `unwrapContactVideoKey` instead of `loadVideoKey`. The VideoService gets a new `fetchSharedVideos(inboxId, accessSecret)` method.

6. **No push notifications (deferred)** — sharer polls for claim status. Contact polls for new videos. Both poll on app foreground.

---

## 1. Backend: Sharer Inbox Status Endpoint

### 1.1 Add bearer auth to chunk download endpoint (security fix)

**Depends on:** none
**Files:** `witness-validation/backend/src/routes/inbox.ts` (modify), `witness-validation/backend/src/routes/__tests__/inbox-data.test.ts` (modify)

The `GET /inboxes/:inbox_id/videos/:video_id/chunks/:chunk_index` endpoint currently uses `optionalAuthMiddleware` but does NOT validate `access_secret` for unauthenticated requests. This means any unauthenticated request can download chunks if they know the inbox_id, video_id, and chunk_index — a security gap.

Fix: add bearer auth validation to the chunk download endpoint, matching the pattern already used in `GET /inboxes/:inbox_id/videos` (the `validateBearerAccess` helper at ~line 347). Unauthenticated requests without a valid bearer token must return 401.

**Test scenarios:** (`witness-validation/backend/src/routes/__tests__/inbox-data.test.ts`)
- Chunk download with valid access_secret bearer → 200 + binary data
- Chunk download without bearer or JWT → 401
- Chunk download with wrong access_secret → 401
- Chunk download with valid JWT (inbox claimer) → 200 (existing auth path still works)

**Verify:** `cd witness-validation/backend && npm test -- inbox-data`

### 1.2 Add GET /inboxes/:inbox_id with revoke_token authentication

**Depends on:** none
**Files:** `witness-validation/backend/src/routes/inbox.ts`, `witness-validation/backend/src/routes/__tests__/inbox-status-sharer.test.ts`

New endpoint: sharer checks inbox claim status and retrieves the contact's X25519 pubkey. Authenticated via `X-Revoke-Token` header — server computes SHA-256 and compares (constant-time) against stored `revoke_token_hash`. No `creator_id` needed.

Response for claimed inbox: `{ claimed: true, x25519_pubkey: "<base64url>" }`.
Response for unclaimed: `{ claimed: false, x25519_pubkey: null }`.
Response for wrong token or nonexistent inbox: 404 (oracle-safe, same for both).

Follow the existing `DELETE /inboxes/:inbox_id` pattern in `inbox.ts` for revoke_token validation (fetch inbox, SHA-256 hash, `timingSafeEqual` comparison). Reuse `sha256HexBytes` and `base64urlDecode` already defined in the file.

**Test scenarios:** (`witness-validation/backend/src/routes/__tests__/inbox-status-sharer.test.ts`)
- Valid revoke_token + unclaimed inbox → `{ claimed: false, x25519_pubkey: null }`
- Valid revoke_token + claimed inbox → `{ claimed: true, x25519_pubkey: "<value>" }`
- Wrong revoke_token → 404 (oracle-safe)
- Nonexistent inbox_id → 404 (same as wrong token)
- Revoked inbox + valid revoke_token → 404
- Missing X-Revoke-Token header → 404
- No JWT required (revoke_token is sufficient proof of ownership)

**Verify:** `cd witness-validation/backend && npm test -- inbox-status-sharer`

---

## 2. iOS: Contact Data Model and Persistence

### 2.1 Create TrustedContact model and ContactStore

**Depends on:** none
**Files:** `witness-validation/ios/Witness/Contacts/TrustedContact.swift`, `witness-validation/ios/Witness/Contacts/ContactStore.swift`, `witness-validation/ios/WitnessTests/ContactStoreTests.swift`

Define the `TrustedContact` struct and `ContactStore` class.

`TrustedContact` fields: `id` (UUID string), `displayName`, `inboxId`, `x25519Pubkey` (Data, 32 bytes, nil while PENDING), `revokeToken` (Data, 32 bytes), `status` (enum: `.pending`, `.active`, `.revoked`), `createdAt` (Date).

`ContactStore` manages persistence via `KeychainManager`. Stores contacts as a JSON-encoded array under key `witness_contacts_<userId>`. Follow the `saveCacheBundle`/`loadCacheBundle` pattern in `VaultManager.swift` — use `KeychainManagerProtocol` for testability.

Methods: `addContact(...)`, `getActiveContacts() -> [TrustedContact]` (filters out revoked), `updateStatus(contactId, status)`, `updatePubkey(contactId, pubkey: Data)`, `allContacts() -> [TrustedContact]`.

Contact limit: 3 for prototype (enforced in `addContact`, not server-side).

**Test scenarios:** (`witness-validation/ios/WitnessTests/ContactStoreTests.swift`)
- Add contact → persists to Keychain, retrievable
- Add 3 contacts → all retrievable
- Add 4th contact → error (limit exceeded)
- `getActiveContacts` → excludes revoked contacts
- `updateStatus` to `.revoked` → contact excluded from active list
- `updatePubkey` → pubkey persisted and retrievable
- Load contacts for different userId → empty (isolated per user)
- Round-trip: add, save, reload from Keychain → identical data

**Verify:** Run ContactStoreTests on simulator

### 2.2 Generate X25519 keypair during vault initialization

**Depends on:** none
**Files:** `witness-validation/ios/Witness/Services/VaultManager.swift` (modify), `witness-validation/ios/WitnessTests/VaultManagerTests.swift` (modify)

After `VaultManager` successfully creates or loads the cache bundle, call `generateX25519Keypair(vault:)` and store the 32-byte public key in Keychain under `witness_x25519_pubkey_<userId>`. This is a one-time operation — skip if the key already exists in Keychain.

Add a method `getX25519Pubkey() -> Data?` to `VaultManager` that reads from Keychain. This is the only accessor — no re-generation.

**Test scenarios:** (`witness-validation/ios/WitnessTests/VaultManagerTests.swift`)
- Vault init → X25519 pubkey written to Keychain (32 bytes)
- Second vault init → Keychain value unchanged (idempotent)
- `getX25519Pubkey()` returns stored value
- `getX25519Pubkey()` before vault init → nil

**Verify:** Run VaultManagerTests

### 2.3 Wire ContactStore into AppDependencies

**Depends on:** 2.1, 2.2
**Files:** `witness-validation/ios/Witness/ContentView.swift` (AppDependencies class)

Add `ContactStore` as a property of `AppDependencies`, initialized with the same `KeychainManager` instance. Add `ContactsAPIClient` as a property (same pattern as `APIClient`). Also add a `userId` property to AppDependencies (from `tokenManager.getUserId()`), needed for contact storage keying.

Follow the existing pattern: `AppDependencies` creates and owns the store, passes it to views that need it.

**Test scenarios:** (no separate test file — covered by existing AppDependenciesTests)
- AppDependencies initializes ContactStore without crash
- ContactStore uses the shared KeychainManager

**Verify:** App builds and launches on simulator

---

## 3. iOS: Sharer — Create Contact and Invite Link

### 3.1 Add inbox API methods to a new ContactsAPIClient

**Depends on:** none
**Files:** `witness-validation/ios/Witness/Contacts/ContactsAPIClient.swift`, `witness-validation/ios/WitnessTests/ContactsAPIClientTests.swift`

New API client for inbox endpoints. Follows the `APIClient` pattern (URLSession, `makeRequest` with JSON serialization, device signing via `signRequest`). Takes `baseURL`, `session`, `deviceSigner`, and `tokenProvider` in init. Owned by `AppDependencies` (like `APIClient` and `VideoService`), injected into ViewModels that need it.

Methods:
- `createInbox(revokeTokenHash: String) async throws -> (inboxId: String, locator: String)` — `POST /inboxes` with JWT auth + device signature. PIN session middleware auto-bypasses (D20 deferral — user has no PIN).
- `checkInboxStatus(inboxId: String, revokeToken: Data) async throws -> (claimed: Bool, x25519Pubkey: Data?)` — `GET /inboxes/:inbox_id` with `X-Revoke-Token` header (base64url-encoded raw token).
- `uploadWrappedKeys(videoId: String, shares: [(inboxId: String, wrappedKey: Data)]) async throws` — `POST /videos/:videoId/share-inboxes`.

Note: `revokeInbox` (DELETE endpoint) deferred to task 4.6 — not needed for sharing prototype.

Use `RequestCapturingProtocol` (existing test pattern in `VideoServiceTests.swift`) for testing HTTP contract without hitting a server.

**Test scenarios:** (`witness-validation/ios/WitnessTests/ContactsAPIClientTests.swift`)
- `createInbox` sends correct body shape (`revoke_token_hash`) and headers (JWT, device signature)
- `checkInboxStatus` sends `X-Revoke-Token` header with base64url(revokeToken)
- `checkInboxStatus` parses `{ claimed: true, x25519_pubkey: "..." }` correctly
- `checkInboxStatus` parses `{ claimed: false, x25519_pubkey: null }` correctly
- `uploadWrappedKeys` sends correct `shares` array format
- 404 response → appropriate error (not crash)

**Verify:** Run ContactsAPIClientTests

### 3.2 Build AddContactViewModel and invite link generation

**Depends on:** 2.1, 3.1
**Files:** `witness-validation/ios/Witness/Contacts/AddContactViewModel.swift`, `witness-validation/ios/WitnessTests/AddContactViewModelTests.swift`

ViewModel for the "Add Contact" flow. Three-phase state machine: `.enterName` → `.creatingInbox` → `.shareLinkReady(url)`.

Flow on `createContact(displayName)`:
1. Generate `revoke_token` (32 random bytes via `SecRandomCopyBytes`)
2. Generate `access_secret` (32 random bytes)
3. Compute `SHA-256(raw 32 bytes of revoke_token)` → lowercase hex string (64 chars). The iOS client computes this hash and sends it as `revoke_token_hash` in the POST body. The backend stores this string directly. The new `GET /inboxes/:inbox_id` endpoint (1.2) must hash the raw decoded bytes from the `X-Revoke-Token` header using the same `sha256HexBytes(Uint8Array)` function used by the bearer auth path — NOT the `TextEncoder().encode()` path used by DELETE (which hashes the base64url string representation instead of raw bytes). This is a known inconsistency in the existing DELETE endpoint.
4. Call `contactsAPI.createInbox(revokeTokenHash:)` → `(inbox_id, locator)`
5. Read sharer's X25519 public key from Keychain (`witness_x25519_pubkey_<userId>`). This was generated during vault initialization (see "X25519 Keypair Lifecycle" above). If missing, error — vault initialization is a prerequisite.
6. Build `claim_bundle` JSON: `{ "access_secret": "<base64url>", "inbox_id": "<uuid>", "sharer_x25519_pubkey": "<base64url>", "sharer_display_name": "<string>" }`
7. Base64url-encode claim_bundle → fragment
8. Construct URL: `https://witness.app/invite/<locator>#<fragment>`
9. Save contact to `ContactStore` with status `.pending`, `x25519Pubkey: nil`, `revokeToken`, `inboxId`
10. Transition to `.shareLinkReady(url)` — UI shows share sheet

The `access_secret` is given to the contact (in the link). The sharer does NOT retain it — it's the contact's read capability.

Display name validation: max 50 characters, trimmed of whitespace. Enforced in the UI text field and in `addContact`. This keeps the claim_bundle URL under ~300 characters total (well within SMS/URL limits).

Error handling: if `createInbox` fails, transition to `.error(message)`. Contact is NOT saved on failure (atomic — only save after server confirms).

**Test scenarios:** (`witness-validation/ios/WitnessTests/AddContactViewModelTests.swift`)
- `createContact("Mom")` → calls createInbox with SHA-256 hash of revoke_token
- Success → contact saved to store with `.pending` status and correct inboxId
- Success → URL contains locator in path, claim_bundle in fragment
- claim_bundle contains access_secret, inbox_id, sharer_x25519_pubkey, sharer_display_name
- Server failure → contact NOT saved, state transitions to error
- Fragment is valid base64url-encoded JSON
- X25519 pubkey not in Keychain → error (vault init prerequisite not met)

**Verify:** Run AddContactViewModelTests

### 3.3 Build AddContactView (SwiftUI)

**Depends on:** 3.2
**Files:** `witness-validation/ios/Witness/Contacts/AddContactView.swift`

SwiftUI view for adding a contact. Three states matching the ViewModel:
- `.enterName`: text field for display name, "Create Invite" button (disabled until name non-empty)
- `.creatingInbox`: progress spinner with "Creating invite..."
- `.shareLinkReady(url)`: success message, "Send Invite" button that opens `UIActivityViewController` (share sheet)

Follow the existing SwiftUI patterns in the app — `@ObservedObject` for ViewModel, `os.log` for logging, no emoji.

After share sheet dismisses, navigate back to contact list (or show "Done" button).

No test file for pure UI — tested via ViewModel tests.

**Verify:** Build and visually verify on simulator

---

## 4. iOS: Contact Status Polling and Sync

### 4.1 Add contact sync to ContactStore

**Depends on:** 2.1, 3.1, 1.2 (status endpoint)
**Files:** `witness-validation/ios/Witness/Contacts/ContactStore.swift` (modify), `witness-validation/ios/WitnessTests/ContactStoreTests.swift` (modify)

Add `syncPendingContacts(api: ContactsAPIClient, vault: CryptoVault)` method. For each contact with status `.pending`:
1. Call `api.checkInboxStatus(inboxId:, revokeToken:)`
2. If `claimed == true` and `x25519Pubkey` is non-nil:
   - Update contact's `x25519Pubkey`
   - Update status to `.active`
   - Persist to Keychain

This runs on:
- App foreground (`willEnterForegroundNotification`) — follow existing pattern in `MainAppView.body.onReceive`
- Before recording start (in `RecordView.setupPipeline`)

Errors during sync are logged but don't propagate — sync is best-effort. A contact that fails to sync stays `.pending` and is retried next time.

**Test scenarios:** (`witness-validation/ios/WitnessTests/ContactStoreTests.swift`)
- Sync with 1 PENDING contact, API returns claimed → status becomes `.active`, pubkey stored
- Sync with 1 PENDING contact, API returns unclaimed → status stays `.pending`
- Sync with ACTIVE contact → skipped (not re-fetched)
- Sync with REVOKED contact → skipped
- API error for one contact → other contacts still synced, error logged
- Synced pubkey is exactly 32 bytes (validated)

**Verify:** Run ContactStoreTests

---

## 5. iOS: Before-the-Fact Key Wrapping in Upload Pipeline

### 5.1 Add wrapped key generation at recording start

**Depends on:** 2.3, 4.1
**Files:** `witness-validation/ios/Witness/Camera/RecordView.swift` (modify), `witness-validation/ios/WitnessTests/WrappedKeyTests.swift`

In `RecordView.startRecording()`, after `let wrappedVideoKey = try generateVideoKey(vault: vault)` and before `uploadManager.startVideo(...)`: iterate ACTIVE contacts from `contactStore.getActiveContacts()` and call `wrapCurrentVideoKey(vault: vault, contactPubkey: contact.x25519Pubkey!)` for each. Collect results as `[(inboxId: String, wrappedKey: Data)]`.

Pass the wrapped keys to `uploadManager.startVideo(clientVideoId:, wrappedVideoKey:, contactWrappedKeys:)` — add a new optional parameter. These are uploaded after video registration succeeds (subtask 5.2).

If wrapping fails for one contact (e.g., invalid pubkey), log the error and skip that contact — don't block recording. Recording must never fail because of a contact wrapping error.

**Test scenarios:** (`witness-validation/ios/WitnessTests/WrappedKeyTests.swift`)
- 0 active contacts → no wrapping calls, recording proceeds normally
- 2 active contacts → 2 wrapped keys produced, each 92 bytes
- Wrapped key for different contacts → different ciphertext (ephemeral keys)
- PENDING contact (no pubkey) → skipped, no error
- REVOKED contact → skipped
- Wrapping failure for 1 contact → other contacts still wrapped, recording proceeds
- `wrapCurrentVideoKey` called with correct vault and contact pubkey

**Verify:** Run WrappedKeyTests; verify on simulator that recording starts with contacts configured

### 5.2 Upload wrapped keys after video registration

**Depends on:** 5.1, 3.1
**Files:** `witness-validation/ios/Witness/Upload/UploadManager.swift` (modify), `witness-validation/ios/WitnessTests/UploadPipelineTests.swift` (modify)

After `registerVideoAsync` succeeds (server returns `video_id`), if there are wrapped keys pending for this video, call `contactsAPI.uploadWrappedKeys(videoId:, shares:)` via `POST /videos/:videoId/share-inboxes`.

Add a `pendingWrappedKeys` dictionary to UploadManager: `[String: [(inboxId: String, wrappedKey: Data)]]` keyed by clientVideoId. Protected by `stateLock` (NSLock), same pattern as `ChunkStateStore`. Persisted to disk alongside ChunkStateStore's JSON state file (add a `wrapped_keys` field to the per-video state). This ensures wrapped keys survive app termination — critical for high-stress recording scenarios. `startVideo` accepts an optional `contactWrappedKeys` parameter. After registration, upload and clear from disk.

If the wrapped key upload fails, log and retry on next upload cycle — don't block chunk uploads. Wrapped key upload is non-critical path (video data takes priority). Retry uses cached wrapped keys from `pendingWrappedKeys` — no re-fetch of contact pubkeys needed (keys were already wrapped at recording start).

Follow existing UploadManager patterns: `stateLock` for thread safety, `chunkProcessingQueue` for I/O, structured logging.

**Test scenarios:** (`witness-validation/ios/WitnessTests/UploadPipelineTests.swift`)
- `startVideo` with wrappedKeys → stored in pendingWrappedKeys
- After registration succeeds → `uploadWrappedKeys` called with correct videoId and shares
- After registration fails → wrapped keys retained for retry
- `startVideo` with no wrappedKeys → no upload attempted
- Wrapped key upload failure → logged, doesn't block chunk uploads

**Verify:** Run UploadPipelineTests; verify on simulator with mock API

---

## 6. iOS: Contact — Claim Invite and View Shared Videos

### 6.1 Add invite link parsing and claim flow

**Depends on:** 2.1, 3.1
**Files:** `witness-validation/ios/Witness/Contacts/ClaimInviteViewModel.swift`, `witness-validation/ios/Witness/Contacts/ClaimInviteView.swift`, `witness-validation/ios/WitnessTests/ClaimInviteTests.swift`

Handle incoming invite links. Parse URL: extract `locator` from path, decode `claim_bundle` from fragment (base64url → JSON).

Flow on claim:
1. Extract `access_secret`, `inbox_id`, `sharer_x25519_pubkey`, `sharer_display_name` from claim_bundle
2. Call `deriveInboxX25519Keypair(vault: vault, inboxId: inbox_id)` → per-inbox public key (32 bytes)
3. Compute `SHA-256(access_secret)` → hex string
4. Call `POST /inboxes/<locator>/claim { access_secret_hash, x25519_pubkey: base64url(derived_pubkey) }`
5. On success: store contact info locally (for video access later): `{ inbox_id, access_secret, sharer_display_name }`
6. Navigate to shared videos view

URL handling for prototype: the contact pastes the invite URL into a text field ("Paste Invite Link" in the Contacts tab). The app parses the URL, extracts the fragment, and proceeds with the claim flow. No Universal Links or custom URL scheme needed for prototype.

Contact-side credential storage: after successful claim, store in Keychain under `witness_shared_inbox_<inbox_id>` as a JSON blob:
- `access_secret` (Data, 32 bytes, base64url-encoded in JSON) — bearer token for video access
- `inbox_id` (String) — inbox identifier
- `sharer_display_name` (String) — for UI display

Follow the same `KeychainManager.setData` pattern used by ContactStore.

States: `.idle` → `.confirmClaim(sharerName)` → `.claiming` → `.claimed` / `.error`

**Test scenarios:** (`witness-validation/ios/WitnessTests/ClaimInviteTests.swift`)
- Valid URL → claim_bundle parsed correctly (all 4 fields extracted)
- `deriveInboxX25519Keypair` called with correct inbox_id
- Claim request sends correct access_secret_hash and x25519_pubkey
- Successful claim → credentials stored locally
- URL with missing fragment → error
- URL with invalid base64url → error
- URL with incomplete claim_bundle (missing field) → error
- claim_bundle with invalid `inbox_id` (not UUID) → error
- claim_bundle with `access_secret` wrong length → error
- Claim returns 404 → user-friendly "Invite expired or already claimed" message
- Already-claimed inbox (user taps link twice) → detect stored credentials for this inbox_id, navigate to shared videos instead of re-claiming
- Vault not initialized → error (cannot derive keypair)

**Verify:** Run ClaimInviteTests; manually test with a link on simulator

### 6.2 Add shared video listing and playback for contact

**Depends on:** 6.1
**Files:** `witness-validation/ios/Witness/Contacts/SharedVideosViewModel.swift`, `witness-validation/ios/Witness/Contacts/SharedVideosView.swift`, `witness-validation/ios/Witness/Services/VideoService.swift` (modify), `witness-validation/ios/WitnessTests/SharedVideosTests.swift`

Contact-side: list and play videos shared via an inbox.

Add to `VideoService`:
- `fetchSharedVideos(inboxId: String, accessSecret: Data) async throws -> [SharedVideo]` — `GET /inboxes/:inbox_id/videos` with `Authorization: Bearer <base64url(access_secret)>`. Response schema: `{ videos: [{ video_id: String, wrapped_key: String (base64url, 92 bytes decoded), created_at: String (ISO8601), chunk_count: Int }] }`.
- `fetchSharedChunk(inboxId: String, videoId: String, chunkIndex: Int, accessSecret: Data) async throws -> Data` — `GET /inboxes/:inbox_id/videos/:video_id/chunks/:chunk_index` with `Authorization: Bearer <base64url(access_secret)>`. **Note:** The backend chunk download endpoint already requires bearer auth (implemented in 4.1b). The iOS client must include the header on every chunk fetch.

Playback flow:
1. Fetch video list → get `wrapped_key` per video (backend maps `contact_wrapped_key` column → `wrapped_key` in JSON)
2. For playback: `unwrapContactVideoKey(vault: vault, wrapped: wrappedKeyData, inboxId: inbox_id)` — loads video key into vault's single `video_key` slot (same slot used by sharer's `loadVideoKey`). The vault holds one video key at a time.
3. Fetch chunks → `decryptChunk(vault, videoId, chunkIndex, encryptedChunk)` — `videoId` here is the server UUID from the video list response, used as AAD for decryption. The vault uses its loaded `video_key` (no separate key index lookup needed).
4. Reassemble and play (reuse existing `VideoPlayerView`/`VideoPlayerViewModel` patterns)

`SharedVideosView` displays a list of shared videos from a specific inbox. Each row shows video date and sharer name (from stored `sharer_display_name`).

**Test scenarios:** (`witness-validation/ios/WitnessTests/SharedVideosTests.swift`)
- `fetchSharedVideos` sends correct bearer auth header
- `fetchSharedVideos` parses video list with wrapped_key
- `unwrapContactVideoKey` called with correct inbox_id (enables per-inbox key derivation)
- Chunk fetch uses bearer auth (not JWT)
- Wrong access_secret → 401 from server
- Empty video list → "No videos shared yet" message
- Decryption failure (wrong key) → error message, not crash

**Verify:** Run SharedVideosTests; end-to-end test with real backend (create inbox, share, claim, view)

---

## 7. iOS: Contact List UI and Navigation

### 7.1 Build ContactListView and integrate into tab bar

**Depends on:** 2.3, 4.1, 6.2
**Files:** `witness-validation/ios/Witness/Contacts/ContactListView.swift`, `witness-validation/ios/Witness/Contacts/ContactListViewModel.swift`, `witness-validation/ios/Witness/ContentView.swift` (modify MainAppView)

Contact list screen. Add as a new tab in `MainAppView`'s `TabView` (between Videos and Settings).

The screen has three areas:
1. **My Contacts** (sharer role): contacts the user has invited. Shows display name. "Add Contact" button (disabled at 3 contacts). Revocation deferred to task 4.6.
2. **Shared With Me** (contact role): inboxes the user has claimed. Shows sharer's display name. Tap → navigate to `SharedVideosView` for that inbox.
3. **Paste Invite Link** text field — for claiming invites (prototype flow, see §6.1).

A user can be both a sharer (has contacts) and a contact (has claimed inboxes) simultaneously. The UI makes both roles visible in a single screen.

`ContactListViewModel` wraps `ContactStore`, provides `@Published` contacts list, drives sync on appear.

**Test scenarios:** (primarily manual/UI — ViewModel logic tested in ContactStoreTests)
- Contact list shows all contacts with correct statuses
- Add contact button disabled at limit
- Revoke contact → confirmation, then status updates
- Incoming invite link → claim flow presented

**Verify:** Build and verify on simulator; navigate through all states

---

## Testing Strategy

**Unit tests:**
- `ContactStoreTests` — persistence, CRUD, status filtering, sync
- `ContactsAPIClientTests` — HTTP contract (headers, body shape, parsing)
- `AddContactViewModelTests` — invite creation flow, claim_bundle construction
- `ClaimInviteTests` — URL parsing, claim flow, error handling
- `WrappedKeyTests` — wrapping at recording start, contact filtering
- `SharedVideosTests` — bearer auth, video list, unwrap + decrypt
- Backend: `inbox-status-sharer.test.ts` — new endpoint

**Integration test (local Wrangler dev server):**
- End-to-end: create inbox (sharer) → claim (contact) → share video → view video. Exercises the full chain across iOS client, backend, and Rust crypto. Catches boundary mismatches (field names, encoding, auth headers) that mocked unit tests miss.

**Manual verification (M2 acceptance):**
1. Sharer: Add contact → invite link appears → send via share sheet
2. Contact: Paste link → claim succeeds → shared videos list appears
3. Sharer: Record video → wrapped keys uploaded → contact sees new video
4. Contact: Play shared video → decrypts and plays correctly

## Risks and Mitigations

| Risk | Mitigation |
|------|------------|
| Contact must have Witness account + initialized vault before claiming | Claim flow checks auth state, redirects to signup/login if needed. Vault init required before `deriveInboxX25519Keypair`. |
| Network dependency for wrapped key upload could delay recording UX | Wrapping is local (Rust, <1ms per contact). Upload is async and non-blocking — fires after video registration, never blocks chunk pipeline. |
| Sharer polling for claim status could miss the window | Poll on every app foreground + before recording. For M2 (family members), delay is acceptable. Push notifications deferred to MVP. |

## Open Questions

None — all decisions resolved:
- Pubkey fetch → Option A (revoke_token auth, cache locally)
- Contact viewing → Witness app only for M2
- Wrapping timing → at recording start
- Invite link → fragment-based claim_bundle
- Storage → Keychain via existing KeychainManager
- Pubkey in recovery blob → yes (per existing spec, task 5.8)
