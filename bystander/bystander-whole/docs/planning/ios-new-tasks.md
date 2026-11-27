# iOS New Tasks — Gaps Not Covered by Existing Tech Plan

**Date:** 2026-02-18
**Status:** Draft — awaiting the team's review
**Branch:** phase3/ios-app
**Context:** These tasks fill gaps identified during the vault key persistence walkthrough. They cover plumbing between the Rust vault, iOS Keychain, backend recovery endpoints, and the auth/onboarding flow that the existing tech plan didn't specify for iOS.

**Implementation order (per the team):** Persistence → Sharing → Recovery

### Backend dependency

The backend recovery endpoints (task 5.4) exist on branch `phase4-5/backend-core` (PR #28, 863 tests passing, awaiting the team's review). The code is on `main` but **not deployed** — recovery endpoints return 404 in production. Migration 016 may not be applied to production D1.

**What this means for task ordering:**
- **iOS-P1, iOS-P2, iOS-P3** (Keychain storage, VaultManager, app lifecycle wiring) — **no backend dependency.** These are purely local persistence. Can implement now.
- **iOS-P4** (wire key setup into onboarding) — needs `PUT /recovery/blobs/library`. Requires either:
  - (a) Deploy backend (apply migration 016 + `wrangler deploy`), or
  - (b) Implement the API call in iOS but skip the blob upload for now (key setup works locally, blob upload becomes a follow-up once backend is deployed)
- **iOS-P5** (recovery blob API client) — needs backend endpoints available. Same options as above.
- **iOS-R1, iOS-R2** (recovery code entry, device key registration) — need `GET /recovery/blobs` and `POST /recovery/blobs/auth`. Requires backend deploy.

**Recommendation:** Implement iOS-P1 → P2 → P3 now (pure local persistence — videos survive app restart). Then deploy backend and do P4 → P5 → R1 → R2.

---

## Persistence Tasks (P0 — ship-blocking)

### iOS-P1: User-scoped Keychain storage for vault keys

**Depends on:** 3.1 (done), 3.2 (done)
**Files:** `Witness/Services/KeychainManager.swift`, `Witness/Services/TokenManager.swift`

`KeychainManager` currently uses flat keys (`witness_access_token`). Vault CacheBundle (cache_key + encrypted_cache_blob) must be scoped by userId so multiple accounts on one device don't collide (Scenario 4, E-5 from vault-key-persistence.md).

Changes:
1. Add `setData(_ value: Data, forKey key: String)` and `getData(forKey key: String) -> Data?` methods to `KeychainManager` — CacheBundle fields are binary, not strings
2. Add helper methods to `KeychainManager` (or a new `VaultKeyStorage` protocol) that scope keys by userId:
   - `saveCacheBundle(cacheKey: Data, encryptedBlob: Data, forUserId: String)`
   - `loadCacheBundle(forUserId: String) -> (cacheKey: Data, encryptedBlob: Data)?`
   - `deleteCacheBundle(forUserId: String)`
3. Keychain items use `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly` (already the default)
4. Keychain items use `kSecAttrSynchronizable: false` (prevent iCloud sync — E-7)
5. All Keychain items are `ThisDeviceOnly` (already the case — no migration to other devices)

#### Success criteria

All tests below are **integration tests on simulator** hitting the real iOS Keychain (not mocked):

1. Write 32 random bytes as `cache_key` for userA → read back → **exact byte-for-byte match**
2. Write 32 different bytes as `cache_key` for userB → read back → matches B, not A
3. Read `cache_key` for userA → still returns A's original bytes (B didn't overwrite)
4. Delete CacheBundle for userA → read A returns nil. Read B → still returns B's bytes.
5. Read CacheBundle for userC (never written) → returns nil, no crash, no error
6. `kSecAttrSynchronizable` is explicitly `false` in every Keychain query (grep-verifiable)

#### the team's verification workflow

```
1. Open Xcode → run WitnessTests target on iPhone 16 simulator
2. Look for test class: KeychainDataTests (or similar — the P1 integration tests)
3. All tests green? → continue
4. Grep check: run in terminal:
   grep -n "kSecAttrSynchronizable" witness-validation/ios/Witness/Services/KeychainManager.swift
   → Must show "kSecAttrSynchronizable.*false" in every query dictionary
5. Grep check: run in terminal:
   grep -rn "setData\|getData" witness-validation/ios/WitnessTests/
   → Must show tests calling real setData/getData (not mocked)
```

**Gate to P2:** All 6 criteria pass. Grep confirms no sync and real Keychain calls in tests.

---

### iOS-P2: VaultManager — vault lifecycle singleton

**Depends on:** iOS-P1
**Files:** `Witness/Services/VaultManager.swift` (NEW), `Witness/ContentView.swift`

Replace the scaffold vault init in `AppDependencies.init()` with a `VaultManager` that owns the `CryptoVault` instance and manages its lifecycle. This is the iOS equivalent of tech plan tasks 2.3a/2.3b/2.3c adapted for Swift/Keychain.

`VaultManager` responsibilities:
1. Hold the single `CryptoVault` instance
2. Expose vault state: `.uninitialized`, `.ready`, `.needsRecoveryCode`, `.error(String)`
3. `initializeFromKeychain(userId: String)` — reads CacheBundle from Keychain, calls `initializeFromCache()`. Returns `.ready` or `.needsRecoveryCode` if not found/corrupted.
4. `initializeFromRecovery(blob: Data, recoveryCode: String, userId: String)` — calls Rust `initializeFromRecovery()`, persists returned CacheBundle to Keychain scoped by userId, returns `.ready`.
5. `clear()` — calls `vault.clear()` to zero all keys in memory. Does NOT delete Keychain entries (OQ-2 decision: keep keys on logout).
6. `destroy(userId: String)` — calls `vault.clear()` AND deletes CacheBundle from Keychain. Used for account deletion or recovery code change.

**Security constraints:**
- Library key NEVER in Swift memory (only inside Rust vault)
- Cache key briefly touches Swift memory during Keychain → FFI handoff (industry standard pattern)
- Zero cache_key Data after passing to Rust (if possible — Data may be copied by Swift runtime, but best-effort)

#### Success criteria

The core proof is a **round-trip crypto test**: encrypt data, destroy vault, restore from CacheBundle, decrypt — same bytes back.

1. Create VaultManager → state is `.uninitialized`
2. Call `initializeFromRecovery(blob, recoveryCode, userId)` → state is `.ready`
3. Call `vault.generateVideoKey()` → get WrappedVideoKey
4. Call `vault.processChunk()` with 1KB known plaintext → save ciphertext bytes + wrappedVideoKey
5. Call `vaultManager.clear()` → state `.uninitialized`, vault operations throw
6. Call `vaultManager.initializeFromKeychain(userId)` → state `.ready`
7. Call `vault.loadVideoKey(wrappedVideoKey)` from step 3
8. Call `vault.decryptChunk()` with ciphertext from step 4 → **byte-for-byte match with original plaintext**

Negative cases:
9. `initializeFromKeychain` with no stored data → returns `.needsRecoveryCode`
10. `initializeFromRecovery` with wrong code → state stays `.uninitialized`, Keychain unchanged
11. `destroy(userId)` then `initializeFromKeychain(userId)` → `.needsRecoveryCode`

#### the team's verification workflow

```
1. Open Xcode → run WitnessTests target on iPhone 16 simulator
2. Look for test class: VaultManagerTests
3. Find the round-trip test (encrypt → clear → restore → decrypt)
4. Confirm: the test creates known plaintext, encrypts, clears vault,
   restores from Keychain, decrypts, and asserts byte-for-byte equality.
   NOT just "decryption didn't throw" — actual data comparison.
5. Check test count: expect at least 8 tests (steps 1-8 above + negatives)
6. All green? → continue
7. Grep check: confirm no library key bytes in Swift:
   grep -rn "libraryKey\|library_key" witness-validation/ios/Witness/Services/VaultManager.swift
   → Should return zero hits (library key lives only in Rust)
```

**Gate to P3:** Round-trip decrypt succeeds after vault destroy + restore. Wrong-code rejects. Destroy clears Keychain. No library key in Swift code.

---

### iOS-P3: Wire VaultManager into app lifecycle

**Depends on:** iOS-P2
**Files:** `Witness/ContentView.swift`, `Witness/Auth/AuthViewModel.swift`

Replace the scaffold `AppDependencies` vault init with VaultManager. Wire the correct initialization path based on auth state.

Changes to `AppDependencies`:
1. Accept `VaultManager` (injected, not created internally)
2. Remove the random-key scaffold code (lines 84-89 of current ContentView.swift)
3. `UploadManager.resumePendingUploads()` only called AFTER vault is `.ready`

Changes to `ContentView` / auth flow:
1. After successful login: call `vaultManager.initializeFromKeychain(userId:)`
2. If `.ready` → proceed to main app
3. If `.needsRecoveryCode` → show recovery code entry screen (new, see iOS-R1)
4. If `.error` → show error with retry

Changes to `AuthViewModel.logout()`:
1. Call `vaultManager.clear()` (zeroes memory, keeps Keychain)
2. Clear auth tokens (existing behavior)
3. No `vault.destroy()` — keys preserved for re-login (OQ-2 decision)

Ordering guarantee: vault MUST be initialized before `UploadManager.resumePendingUploads()`. Since Keychain reads are synchronous and `AppDependencies.init()` is synchronous, this is naturally satisfied — but add a guard assertion.

#### Success criteria

1. **Scaffold code gone:** Zero references to the random-key scaffold pattern in production code
2. **Video survives restart:** Record video in session N → kill app → relaunch → video plays in session N+1
3. **Logout preserves keys:** Logout → re-login → video from before logout plays
4. **Upload ordering:** `resumePendingUploads()` never called before vault is `.ready` (assertion or log evidence)
5. **Vault state visible:** Console log shows "Vault initialized from cache" (not "scaffold keys") on app launch after first setup

#### the team's verification workflow

```
1. SCAFFOLD REMOVAL CHECK:
   grep -rn "UInt8.random\|scaffold" witness-validation/ios/Witness/ContentView.swift
   → Zero hits. The random-key code is gone.

2. RECORD + RESTART TEST (simulator):
   a. Build and run on iPhone 16 simulator
   b. Log in (if first time: complete onboarding — may use test harness
      if P4 not done yet. If P4 done: real onboarding)
   c. Go to Record tab → start recording → wait 5 seconds → stop
   d. Go to Videos tab → confirm video is listed
   e. In Xcode: Stop the app (Cmd+.)
   f. Run the app again (Cmd+R)
   g. Check console log: look for "initialized from cache" (NOT "scaffold")
   h. Go to Videos tab → tap the video from step (c)
   i. PASS: video plays. FAIL: video won't play or isn't listed.

3. LOGOUT + RE-LOGIN TEST (simulator):
   a. Continue from step 2
   b. Go to Settings tab → tap Log Out
   c. Log in again with same credentials
   d. Go to Videos tab → tap the video from step 2(c)
   e. PASS: video plays. FAIL: video won't play.

4. AUTOMATED TESTS:
   Run WitnessTests → all existing 312+ tests still pass
   (no regressions from VaultManager wiring)
```

**Gate to P4:** Video plays after restart. Video plays after logout + re-login. Scaffold code grep returns zero. All existing tests pass.

---

### iOS-P4: Wire key setup into registration/onboarding flow

**Depends on:** iOS-P2. iOS-P5 for blob upload (can defer blob upload if backend not deployed).
**Files:** `Witness/Onboarding/OnboardingViewModel.swift`, `Witness/Onboarding/OnboardingServices.swift`

The current onboarding generates a recovery code (via Rust `generateRecoveryCode()`) but doesn't wire it to vault initialization. The code is displayed and forgotten. This task makes key setup real.

Changes to onboarding flow (after user confirms PIN, before permissions):
1. Generate recovery code (already done — `generateRecoveryCode()`)
2. Wrap a new library key with recovery code → recovery blob (Rust `wrapWithRecoveryCode()`)
3. Initialize vault from recovery: `vaultManager.initializeFromRecovery(blob, recoveryCode, userId)` — this creates the CacheBundle and persists to Keychain
4. Show recovery code to user (already done — RecoveryCodeView)
5. User acknowledges saving it → proceed to permissions
6. (If backend deployed) Upload recovery blob to server: `PUT /recovery/blobs/library`
7. (If backend deployed) Derive + upload `reset_token_hash`, `blob_auth_token_hash`

**Error handling:**
- Steps 1-3 (vault init): effectively can't fail (random bytes + deterministic crypto)
- Step 6 (blob upload): network error → retry in-place. User blocked from recording until blob uploaded. No data at risk (nothing recorded yet — see vault-key-persistence.md E-10).
- Step 7 (token registration): can be retried on next app launch if it fails

**What this replaces:** The current `AppDependencies.init()` scaffold code that generates a random throwaway key.

#### Success criteria

1. **Recovery code is real:** The displayed recovery code can independently decrypt the library key blob that was persisted
2. **CacheBundle persisted:** After onboarding completes, CacheBundle exists in Keychain for this userId
3. **Survives full cycle:** Complete onboarding → record video → kill app → relaunch → video plays
4. **Interrupted onboarding recovers:** Kill app during onboarding → relaunch → onboarding restarts (no stuck state, no orphaned keys)
5. **No throwaway keys:** Zero references to the scaffold random-key pattern remain in production code

#### the team's verification workflow

```
1. FRESH START (simulator):
   a. Reset simulator (Device → Erase All Content and Settings)
   b. Build and run the app
   c. Sign up with a new account
   d. Onboarding starts → Welcome screen → tap Continue

2. RECOVERY CODE PROOF:
   a. Recovery code screen appears — COPY THE CODE (long-press → Copy,
      or screenshot, or write it down)
   b. Continue through PIN setup → permissions → onboarding complete
   c. The code you copied is the REAL recovery code (not a placeholder)

3. PERSISTENCE PROOF:
   a. Go to Record tab → record 5 seconds → stop
   b. Go to Videos tab → confirm video listed
   c. Stop app (Cmd+.)
   d. Run app again (Cmd+R)
   e. PASS: app goes straight to main screen (no onboarding, no recovery code prompt)
   f. Go to Videos tab → tap video
   g. PASS: video plays

4. RECOVERY CODE ROUND-TRIP PROOF (run after step 3):
   a. Open VaultManagerTests in Xcode
   b. Find test: testRecoveryCodeRoundTrip (or similar)
   c. This test should: generate a recovery code + blob via the same
      onboarding path, then create a FRESH vault, call
      initializeFromRecovery with that code + blob, encrypt known data,
      and verify it matches data encrypted by the original vault.
   d. PASS: test is green and uses byte-for-byte comparison

5. INTERRUPTED ONBOARDING:
   a. Reset simulator again
   b. Build and run → sign up → start onboarding
   c. Kill app during recovery code screen (Cmd+.)
   d. Run app again → PASS: onboarding restarts from beginning
      (not stuck, not skipped, no orphaned keys in Keychain)
```

**Gate to sharing:** Full onboarding → record → restart → play cycle passes. Recovery code round-trip test passes. Interrupted onboarding recovers cleanly.

---

### iOS-P5: Recovery blob API client methods

**Depends on:** 3.2 (done — APIClient exists). Backend must be deployed for integration testing.
**Files:** `Witness/Services/APIClient.swift`

Backend task 5.4 is complete — endpoints exist in code. iOS has no client code to call them. Add methods to `APIClient`:

1. `putLibraryKeyBlob(blob: Data, accessToken: String, deviceSignature: Data?) async throws`
   - `PUT /recovery/blobs/library`
   - Body: `{ "library_key_blob": "<base64>" }`
   - Auth: Bearer token + device key signature (G2). During initial registration (no device key yet), use temp token from blob auth flow.

2. `putContactBackupBlob(blob: Data, version: Int, accessToken: String, deviceSignature: Data?) async throws`
   - `PUT /recovery/blobs/contacts`
   - Body: `{ "contact_backup_blob": "<base64>", "version": <int> }`

3. `getRecoveryBlobs(accessToken: String) async throws -> RecoveryBlobsResponse`
   - `GET /recovery/blobs`
   - Response: `{ library_key_blob, contact_backup_blob?, contact_backup_version? }`

4. `exchangeBlobAuthToken(blobAuthToken: Data, accessToken: String) async throws -> TempTokenResponse`
   - `POST /recovery/blobs/auth`
   - Body: `{ "blob_auth_token": "<base64url>" }`
   - Response: `{ temp_token, expires_in }`

5. `registerDeviceKey(signingPublicKey: Data, x25519Pubkey: Data, accessToken: String, authorization: DeviceKeyAuth) async throws`
   - `PUT /users/signing_key`
   - Body: `{ "signing_public_key": "<base64url>", "x25519_pubkey": "<base64url>" }`
   - Auth: Bearer + either device signature or temp token (during recovery)

**Note on G2:** During initial key setup (registration), the user has no device key yet. The architecture allows this first blob upload to use the registration auth context. Subsequent blob writes require device key signature. This mirrors the backend's `requireDeviceSignatureOrTempToken()` middleware.

#### Success criteria

1. **PUT blob round-trips:** `putLibraryKeyBlob` → `getRecoveryBlobs` → returned blob matches what was uploaded (byte comparison)
2. **Auth enforced:** Calling any endpoint without valid Bearer token → throws APIError
3. **Blob auth exchange works:** `exchangeBlobAuthToken` with valid token → returns temp_token string
4. **Invalid blob auth rejected:** `exchangeBlobAuthToken` with wrong token → throws unauthorized error
5. **Response types decode correctly:** All response structs (`RecoveryBlobsResponse`, `TempTokenResponse`) decode from real backend JSON

#### the team's verification workflow

```
PREREQUISITE: Backend deployed with migration 016 applied.
Verify: curl https://api.witness.video/recovery/blobs -H "Authorization: Bearer test"
→ Should return 401 (not 404). If 404, deploy backend first.

1. Run WitnessTests → find API client tests (RecoveryAPITests or similar)
2. Tests should use either:
   - Mock URLProtocol with real JSON responses copied from backend, OR
   - Local wrangler dev server (if available)
3. All 5 criteria above have corresponding test cases → all green

4. LIVE ROUND-TRIP (after backend deployed):
   a. Sign up a test account via the app
   b. In Xcode console or via test: call putLibraryKeyBlob with 64 random bytes
   c. Call getRecoveryBlobs → returned library_key_blob matches what was uploaded
   d. PASS: byte-for-byte match
```

**Gate to R1:** PUT + GET round-trip works against real backend. Auth rejection works. Response decoding works.

---

## Recovery Tasks (P2 — needed before real user testing)

### iOS-R1: Recovery code entry UI (returning user, no local keys)

**Depends on:** iOS-P2, iOS-P5
**Files:** `Witness/Auth/RecoveryCodeEntryView.swift` (NEW), `Witness/Auth/RecoveryCodeEntryViewModel.swift` (NEW)

When a user logs in and no CacheBundle exists in Keychain for their userId (new device, factory reset, reinstall with Keychain wipe), the app must prompt for their recovery code.

Flow:
1. Login succeeds → VaultManager returns `.needsRecoveryCode`
2. App calls `GET /recovery/blobs` to check if server has a recovery blob
3. **If blob exists** → show recovery code entry screen
4. User enters 52-character Crockford Base32 code (13 groups × 4 chars + check char)
5. Validate check character locally (Rust `validateRecoveryCode()`) — catches typos before network round-trip
6. Call `vaultManager.initializeFromRecovery(serverBlob, recoveryCode, userId)`
7. If success → vault `.ready` → proceed to main app
8. If failure (wrong code) → show error, let user retry
9. **If no blob on server** → key setup never completed (E-10) → re-run key setup flow (redirect to onboarding key setup steps)

UI:
- Single text field with auto-formatting (simpler for M1)
- Paste support (user pasting from password manager)
- Check character validation on submit
- "This is the code you saved during setup" helper text

#### Success criteria

1. **Correct code restores vault:** Enter the correct recovery code → vault becomes `.ready` → main app shown → previously recorded videos play
2. **Wrong code rejected:** Enter an incorrect code → error message shown, user can retry, vault stays `.uninitialized`
3. **Typo caught locally:** Enter code with bad check character → immediate feedback before any network call
4. **Paste works:** Copy full recovery code from Notes/clipboard → paste into field → auto-formatted and accepted
5. **No blob on server → key setup:** If server has no recovery blob for this user → redirected to key setup (not stuck on recovery screen)

#### the team's verification workflow

```
PREREQUISITE: Backend deployed. A test account exists with a recovery blob
(created via P4 onboarding). You have the recovery code saved.

1. SIMULATE KEY LOSS:
   a. On simulator: app is working, videos exist
   b. Delete CacheBundle from Keychain (via test utility or reset Keychain)
      — OR use a different simulator that has never had this account
   c. Launch app → log in with existing credentials

2. RECOVERY FLOW:
   a. App should show recovery code entry screen (NOT main app, NOT onboarding)
   b. Paste the recovery code you saved during onboarding
   c. Tap Submit (or auto-submit)
   d. PASS: app navigates to main screen
   e. Go to Videos tab → tap a previously recorded video
   f. PASS: video plays (vault restored with correct library key)

3. WRONG CODE TEST:
   a. Repeat step 1 (clear Keychain again)
   b. Log in → recovery code screen
   c. Enter a wrong recovery code (change one character)
   d. PASS: error message shown ("Invalid recovery code" or similar)
   e. PASS: you can try again (not locked out)
   f. Enter the correct code → PASS: app proceeds to main screen

4. PASTE TEST:
   a. Copy recovery code to clipboard
   b. Clear Keychain, log in, arrive at recovery screen
   c. Paste into the input field
   d. PASS: code is accepted and formatted correctly
```

**Gate to R2:** Correct code restores vault and videos play. Wrong code rejects. Paste works.

---

### iOS-R2: Device key registration during recovery

**Depends on:** iOS-R1, iOS-P5
**Files:** `Witness/Services/DeviceSigner.swift` (exists), `Witness/Auth/RecoveryCodeEntryViewModel.swift`

After vault is restored via recovery code on a new device, register the new device's signing key with the server. This is J6 steps 8-10 from the tech plan (5.6b).

Flow (continues from iOS-R1 step 7):
1. Derive `blob_auth_token` from recovery code (Rust `deriveBlobAuthToken()`)
2. Exchange for temp token: `POST /recovery/blobs/auth`
3. Generate new P-256 keypair in Secure Enclave (existing `DeviceSigner`)
4. Generate new X25519 keypair in Rust vault (`generateX25519Keypair()`)
5. Register both keys: `PUT /users/signing_key` with temp token auth
6. Update recovery blobs (re-encrypt with current state): `PUT /recovery/blobs/library` + `PUT /recovery/blobs/contacts` with temp token auth
7. Temp token invalidated server-side after step 6

**Error handling:**
- Steps 1-2 fail → vault is operational (step 7 of iOS-R1 succeeded), device key not registered. Retry on next app launch. User can record but not delete (delete requires device sig).
- Steps 3-5 fail → same as above.
- Step 6 fails → device key registered but blobs not updated. Retry on next launch. Not critical for immediate use.

#### Success criteria

1. **Device key registered:** After recovery, server has the new device's signing public key (verifiable via backend query or by attempting a device-signed operation)
2. **Vault operational:** User can record new videos after recovery (not just play old ones)
3. **Network failure graceful:** If device key registration fails, vault still works — user can record. Registration retries on next launch.
4. **Temp token invalidated:** After successful registration, the same temp token cannot be reused (server rejects)

#### the team's verification workflow

```
PREREQUISITE: Backend deployed. Recovery flow (R1) works.

1. FULL RECOVERY + DEVICE KEY TEST:
   a. Complete recovery (R1 workflow above)
   b. Record a new video → stop → chunks upload
   c. PASS: recording works (vault is operational with new keys)

2. DEVICE KEY PROOF:
   a. After recovery: check Xcode console for log line confirming
      device key registration ("Device key registered" or similar)
   b. (Advanced) Query backend: the user's signing_public_key should
      be different from the original device's key
      curl -H "Authorization: Bearer <token>" https://api.witness.video/users/me
      → signing_public_key is a new value

3. NETWORK FAILURE TEST:
   a. Enable airplane mode on simulator (or disconnect Mac from network)
   b. Clear Keychain → log in → enter recovery code → vault restores
   c. Device key registration fails (no network) → app still works
   d. PASS: user can navigate to Record tab (vault is operational)
   e. Disable airplane mode → relaunch app
   f. PASS: device key registration retries and succeeds (check console log)
```

**Gate:** Recovery produces a working vault + registered device key. Network failure doesn't break vault.

---

## Lifecycle Tasks (P1 — needed for correctness)

### iOS-L1: Logout vault cleanup + pending upload warning

**Depends on:** iOS-P3
**Files:** `Witness/Auth/AuthViewModel.swift`, `Witness/ContentView.swift`

Current logout only clears auth tokens. Must also handle vault and pending uploads.

Changes to `AuthViewModel.logout()`:
1. Check `UploadManager` for pending (un-uploaded) chunks
2. If pending chunks exist → show warning dialog: "You have recordings that haven't finished uploading. Signing out will stop uploads. Your recordings are still encrypted on this device and will resume uploading when you sign back in."
3. User confirms → proceed. User cancels → cancel logout.
4. Stop upload pipeline (cancel active URLSession tasks)
5. Call `vaultManager.clear()` → zeroes all key material in memory
6. Clear auth tokens (existing)
7. CacheBundle stays in Keychain (OQ-2 decision)
8. Navigate to sign-in screen

**Note:** This is a simplified version of tech plan 5.7 (sign-out flow). 5.7 also requires PIN gate (door 3), server-side signout endpoint, and contact backup flush. For prototype without PIN, we just need the vault cleanup and upload warning. The full 5.7 is deferred to beta with PIN.

#### Success criteria

1. **Warning shown:** Logout with pending uploads → warning dialog appears with upload count
2. **Cancel works:** Dismiss warning → logout cancelled, uploads continue, user stays on main screen
3. **Vault cleared:** After confirmed logout → vault operations fail (encrypt/decrypt throw)
4. **Keys preserved:** After logout → CacheBundle still in Keychain (re-login restores without recovery code)
5. **Re-login restores:** Log back in → vault restores from Keychain → previous videos play
6. **Clean logout:** Logout with zero pending uploads → no warning, straight to sign-in screen

#### the team's verification workflow

```
1. PENDING UPLOAD WARNING TEST (simulator):
   a. Log in → go to Record tab
   b. Disconnect Mac from network (or enable airplane mode on simulator)
   c. Record 5 seconds → stop. Chunks are queued but can't upload.
   d. Go to Settings → tap Log Out
   e. PASS: warning dialog appears mentioning pending uploads
   f. Tap Cancel → PASS: still on main screen, not logged out
   g. Tap Log Out again → tap Confirm
   h. PASS: sign-in screen shown

2. RE-LOGIN AFTER LOGOUT (simulator):
   a. Re-enable network
   b. Log in with same credentials
   c. Go to Videos tab → PASS: video from step 1 is listed
   d. Tap it → PASS: video plays (vault restored from Keychain)

3. CLEAN LOGOUT TEST (simulator):
   a. Ensure all uploads are complete (check upload status indicator)
   b. Tap Log Out
   c. PASS: no warning dialog — goes straight to sign-in screen

4. AUTOMATED TESTS:
   Run WitnessTests → find LogoutTests (or similar)
   → Tests cover: warning shown/not shown, cancel behavior, vault cleared,
     Keychain preserved, re-init after logout
   → All green
```

**Gate:** Warning shown for pending uploads. Cancel works. Re-login restores playback. Clean logout has no warning.

---

## Summary — Task Order

**Persistence (implement first):**
1. iOS-P1: User-scoped Keychain storage
2. iOS-P2: VaultManager singleton
3. iOS-P3: Wire VaultManager into app lifecycle
4. iOS-P4: Wire key setup into onboarding
5. iOS-L1: Logout vault cleanup + upload warning

**Sharing (implement second):**
- Existing tasks 4.5 (iOS mirror sharing) and 4.6 (revocation) — already in tech plan, need decomposition into iOS-specific subtasks when we get there.

**Recovery (implement third — requires backend deploy):**
6. iOS-P5: Recovery blob API client methods
7. iOS-R1: Recovery code entry UI
8. iOS-R2: Device key registration during recovery

---

## Relationship to Existing Tech Plan Tasks

| New task | Replaces / extends | Why new task needed |
|----------|-------------------|-------------------|
| iOS-P1 | — | No existing task covers user-scoped Keychain for vault keys |
| iOS-P2 | iOS equivalent of 2.3a/2.3b/2.3c | 2.3x are Android-specific (ESP, Kotlin). iOS needs Swift/Keychain version |
| iOS-P3 | — | No existing task covers wiring VaultManager into iOS app lifecycle |
| iOS-P4 | Extends 5.6a for iOS | 5.6a covers recovery code display + token hashes, but not the vault init + blob upload during onboarding |
| iOS-P5 | — | No existing task covers iOS API client for recovery endpoints |
| iOS-R1 | iOS portion of 5.6b | 5.6b covers the full J6 flow but doesn't specify iOS recovery code entry UI |
| iOS-R2 | iOS portion of 5.6b | 5.6b covers device key registration but not iOS-specific Secure Enclave P-256 flow |
| iOS-L1 | Simplified 5.7 for prototype | 5.7 requires PIN gate (deferred). Prototype needs vault cleanup + upload warning only |
