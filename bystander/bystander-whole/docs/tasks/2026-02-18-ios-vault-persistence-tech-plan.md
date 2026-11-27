# iOS Vault Key Persistence — Technical Plan

**Date:** 2026-02-18
**Status:** Planning
**PRD:** `docs/prd/2026-02-09-prototype-prd.md` (US-1 through US-5 in `docs/planning/vault-key-persistence.md`)

## Overview

Every app launch generates a new random library key and discards it. Videos encrypted in session N are permanently undecryptable in session N+1. This is the single most critical defect in the iOS app — it defeats the entire purpose of preserving evidence.

The Rust crypto core already has the full solution: `initializeFromRecovery()` returns a `CacheBundle` (cache_key + encrypted library key) for the platform to persist, and `initializeFromCache()` restores the vault from that persisted bundle. The iOS app just doesn't use either path. This plan wires the Rust vault lifecycle into iOS Keychain persistence, the auth/onboarding flow, and the logout path.

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    iOS App Layer                         │
│                                                         │
│  OnboardingVM ──→ VaultManager ──→ KeychainManager      │
│       │                │               │                │
│       │           .ready/.needs...     │                │
│       │                │          save/load CacheBundle  │
│       ▼                ▼          (scoped by userId)    │
│  AuthViewModel    AppDependencies                       │
│       │                │                                │
│       │           UploadManager                         │
│       │          (waits for vault)                       │
└───────┼─────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────┐
│   Rust (UniFFI)     │
│                     │
│  CryptoVault        │
│   ├ initFromRecovery() → CacheBundle    │
│   ├ initFromCache(bundle)               │
│   ├ generateVideoKey()                  │
│   ├ processChunk() / decryptChunk()     │
│   └ clear()                             │
└─────────────────────┘
```

**SwiftUI dependency wiring:** `VaultManager` is created as a plain `let` in `ContentView.init()` and passed to both `AuthViewModel` and `MainAppView` via `StateObject(wrappedValue:)`. This avoids the SwiftUI constraint where two `@StateObject` declarations cannot reference each other during init. `KeychainManager` is created inside `VaultManager` (not injected from ContentView — only VaultManager needs it).

**Key decisions:**

1. **CacheBundle = two fields in Keychain** — `encryptedCacheBlob` (Data) and `cacheKey` (Data), stored as separate Keychain items scoped by userId. Not a single serialized blob — keeps it simple, avoids custom serialization.

2. **User-scoped Keychain keys** — Format: `witness_cache_key_{userId}`, `witness_cache_blob_{userId}`. Multiple accounts on one device don't collide (E-5, E-8 from vault-key-persistence.md). Follows existing `TokenManager` pattern of `witness_` prefix.

3. **VaultManager owns lifecycle** — Single class that holds the `CryptoVault` instance and manages state transitions. Injected into `AppDependencies` instead of the bare `CryptoVault`. Replaces the scaffold code in `AppDependencies.init()`.

4. **Keep keys on logout** (OQ-2 decision) — `vault.clear()` zeros memory, but CacheBundle stays in Keychain. Re-login restores without recovery code. Keys only deleted on explicit account deletion (future).

5. **AfterFirstUnlock** (OQ-3 decision) — `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly` (already the KeychainManager default). Enables background uploads after reboot.

6. **Key setup at registration, not at app launch** — Library key generation moves from `AppDependencies.init()` to the onboarding flow (after signup, before permissions). This means key setup happens once and is tied to the real recovery code.

7. **No backend dependency for P1-P3** — Local Keychain persistence is fully self-contained. Backend blob upload (P4 step 6) can be deferred until backend is deployed.

8. **Library key touches Swift memory during onboarding (one-time)** — `wrapWithRecoveryCode(plaintext:code:)` requires the 32-byte library key as a `Data` parameter. This means the raw library key briefly exists in Swift heap memory during initial key setup. This is acceptable for prototype: it's a one-time event during onboarding, not a persistent exposure. The `cacheKey` also briefly touches Swift during every Keychain→FFI handoff (same pattern as Signal, 1Password). Memory zeroization deferred to beta hardening — tracked in BACKLOG.md.

## Existing Patterns

- **KeychainManager** (`Witness/Services/KeychainManager.swift`): Thin wrapper around Security framework. Uses `kSecClassGenericPassword`, `kSecAttrService: "org.witness.app"`. Currently only stores Strings — needs Data methods.
- **KeychainManagerProtocol** (`Witness/Services/Protocols.swift`): Protocol with `set/get/delete/deleteAll`. Tests use `MockKeychainManager` (`WitnessTests/AuthFlowTests.swift`).
- **TokenManager** (`Witness/Services/TokenManager.swift`): Uses flat keys (`witness_access_token`, `witness_user_id`). Pattern to follow for key naming. Stores `userId` — retrievable via `getUserId()`.
- **CryptoVault integration tests** (`WitnessTests/CryptoVaultIntegrationTests.swift`): `makeInitializedVault()` helper shows the scaffold pattern. Our tests follow this style but use `initializeFromCache`.
- **OnboardingViewModel** (`Witness/Onboarding/OnboardingViewModel.swift`): Protocol-injected dependencies, `@MainActor`, step-based flow. New vault wiring follows this pattern.
- **UniFFI types**: `CacheBundle { encryptedCacheBlob: Data, cacheKey: Data }`, `CryptoVault`, `EncryptedChunk`, `DecryptedChunk`.
- **UploadManager** (`Witness/Upload/UploadManager.swift`): Has `@Published var pendingCount: Int`. Use this for logout warning check.

## Scaffold Video Migration

Videos recorded with the current scaffold keys (random throwaway per launch) are already unrecoverable — this is a known, accepted limitation (`vault-key-persistence.md` line 285). When the scaffold code is removed:

- **UploadManager:** Pending uploads from scaffold sessions will fail to re-encrypt on retry (vault has different key). `UploadManager` should skip chunks whose video key cannot be loaded (log error, mark chunk as failed, continue). This is existing error handling — no new code needed if `loadVideoKey` throws are caught.
- **Video list:** Old videos will appear in the list but fail on playback (decryption fails). Show "Unable to play — recorded with previous version" instead of crashing. This is a one-time issue affecting only prototype testers.
- **Cleanup:** No automatic deletion of orphaned data. Testers can reset the simulator. A future "clear local data" option in Settings could address this for beta.

---

## 1. Keychain Data Storage

### 1.1 Add binary Data methods to KeychainManager

**Depends on:** none
**Files:** `Witness/Services/KeychainManager.swift`, `Witness/Services/Protocols.swift`, `WitnessTests/KeychainDataTests.swift`

Add `setData(_ value: Data, forKey key: String)` and `getData(forKey key: String) -> Data?` methods to `KeychainManager` and `KeychainManagerProtocol`. The existing `set/get` methods handle Strings via UTF-8 encoding. Data methods store raw bytes directly — no encoding step. Follow the same Keychain query pattern as `set()`: delete-then-add, same `kSecAttrAccessible`, same `kSecAttrService`.

Add `kSecAttrSynchronizable: false` explicitly to every query dictionary in both existing and new methods (currently implicit — making it explicit prevents accidental iCloud sync, per E-7 from `docs/planning/vault-key-persistence.md`).

**Test scenarios:** (`WitnessTests/KeychainDataTests.swift`)
- Write 32 random bytes → read back → exact byte-for-byte match
- Write Data, then overwrite with different Data → read returns the new Data
- Delete a Data key → read returns nil
- Read a key that was never written → returns nil, no error
- `kSecAttrSynchronizable` is `false` in every query dict (grep-verifiable)

**Verify:** Run `KeychainDataTests` on simulator. Grep `KeychainManager.swift` for `kSecAttrSynchronizable` — every query dictionary includes it.

---

### 1.2 Add user-scoped CacheBundle storage

**Depends on:** 1.1
**Files:** `Witness/Services/KeychainManager.swift`, `WitnessTests/KeychainDataTests.swift`

Add convenience methods for CacheBundle persistence scoped by userId:
- `saveCacheBundle(cacheKey: Data, encryptedBlob: Data, forUserId: String)` — stores two Keychain items: `witness_cache_key_{userId}` and `witness_cache_blob_{userId}`
- `loadCacheBundle(forUserId: String) -> (cacheKey: Data, encryptedBlob: Data)?` — returns both or nil if either is missing
- `deleteCacheBundle(forUserId: String)` — deletes both items

These are thin wrappers around `setData`/`getData`/`delete` from 1.1. The userId scoping is done via the Keychain `kSecAttrAccount` key (the same mechanism `set/get` already use — account = key name).

**Test scenarios:** (`WitnessTests/KeychainDataTests.swift`)
- Save CacheBundle for userA → load for userA → exact byte match on both fields
- Save CacheBundle for userA and userB → load each → returns their own data, not the other's
- Load for userA → still returns A's data after B was saved (no overwrite)
- Delete for userA → load A returns nil. Load B → still returns B's data
- Load for userC (never written) → returns nil, no crash

**Verify:** Run `KeychainDataTests` on simulator. All scoping tests pass with real Keychain. Confirm two separate Keychain items are created per user (not one serialized blob).

---

## 2. VaultManager

### 2.1 Create VaultManager with state machine

**Depends on:** 1.2
**Files:** `Witness/Services/VaultManager.swift` (NEW), `WitnessTests/VaultManagerTests.swift` (NEW)

Create `VaultManager` — a class that owns a `CryptoVault` instance and manages its lifecycle through states: `.uninitialized`, `.ready`, `.needsRecoveryCode`, `.error(String)`.

Methods:
- `initializeFromKeychain(userId: String)` — reads CacheBundle from Keychain via `KeychainManager.loadCacheBundle(forUserId:)`. If no CacheBundle found → `.needsRecoveryCode`. If found, calls `initializeFromCache(vault:cacheBlob:cacheKey:)`. If Rust init succeeds → `.ready`. If Rust init fails (corrupt data, E-3) → `.error("Cache data corrupted")` (distinct from `.needsRecoveryCode` — E-3 is corruption, not missing keys). On `.error`, log the corruption event for diagnostics but do NOT delete the corrupt entries (let recovery flow or manual intervention handle it).
- `initializeFromRecovery(blob: Data, recoveryCode: String, userId: String)` — calls Rust `initializeFromRecovery(vault:blob:recoveryCode:)`, gets `CacheBundle` back, decomposes it: `keychain.saveCacheBundle(cacheKey: bundle.cacheKey, encryptedBlob: bundle.encryptedCacheBlob, forUserId: userId)`. Returns `.ready` on success, stays `.uninitialized` on failure.
- `clear()` — zeros vault keys in memory (Rust `clear()`), sets state to `.uninitialized`. Does NOT delete Keychain entries (OQ-2 decision).
- `vault` property — returns the `CryptoVault` (for callers that need to call `generateVideoKey`, `processChunk`, etc.)

Note: `destroy(userId:)` (clear + delete Keychain) deferred — add when account deletion or recovery code change is implemented.

Inject `KeychainManager` via protocol for testability. In tests, use real `KeychainManager` on simulator (not mocked) so tests exercise the full Keychain→Rust round-trip.

**Test scenarios:** (`WitnessTests/VaultManagerTests.swift`)
- Create VaultManager → state is `.uninitialized`
- `initializeFromRecovery(blob, code, userId)` → state `.ready`
- `generateVideoKey()` succeeds when `.ready`
- `processChunk()` with 1KB known plaintext → save ciphertext
- `clear()` → state `.uninitialized`, vault operations throw
- `initializeFromKeychain(userId)` → state `.ready` (restores from Keychain)
- `decryptChunk()` with saved ciphertext → **byte-for-byte match with original plaintext** (THE critical test)
- `initializeFromKeychain` with no stored data → `.needsRecoveryCode`
- `initializeFromKeychain` with corrupt data in Keychain → `.error` (distinct from `.needsRecoveryCode`)
- `initializeFromRecovery` with wrong code → state stays `.uninitialized`, Keychain unchanged
- Multi-user cycle: init userA → encrypt → clear → init userB → clear → init userA → decrypt → byte match (E-5 coverage)

**Verify:** Run `VaultManagerTests` on simulator. The round-trip test (encrypt → clear → restore → decrypt = same bytes) is the single most important test. The multi-user cycle test covers E-5 (rapid login/logout cycling).

---

## 3. App Lifecycle Wiring

### 3.1 Replace scaffold vault init and wire through ContentView

**Depends on:** 2.1
**Files:** `Witness/ContentView.swift`, `Witness/Auth/AuthViewModel.swift`, `WitnessTests/AppDependenciesTests.swift` (NEW)

This task does three things: removes the scaffold, threads VaultManager through the view hierarchy, and wires vault init into the login flow.

**Scope:** Modifies `AppDependencies`, `ContentView`, `MainAppView`, and `AuthViewModel`. Does NOT modify onboarding (that's task 4.1).

**SwiftUI wiring pattern:**
```
ContentView.init():
  let keychain = KeychainManager()
  let vaultManager = VaultManager(keychainManager: keychain)
  _authViewModel = StateObject(wrappedValue: AuthViewModel(vaultManager: vaultManager))
  _vaultManager = StateObject(wrappedValue: vaultManager)
```
`ContentView` passes `vaultManager` to `MainAppView`. `MainAppView` passes it to `AppDependencies`. This avoids the SwiftUI constraint where two `@StateObject` properties cannot reference each other.

**Changes to AppDependencies:**
1. Accept `VaultManager` as init parameter (not internally created)
2. Remove the random-key scaffold code (`let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })` and the `wrapWithRecoveryCode`/`initializeFromRecovery` sequence)
3. Use `vaultManager.vault` instead of creating its own `CryptoVault`
4. `resumePendingUploads()` guarded: only called when vault state is `.ready`. Test: construct `AppDependencies` with vault in `.uninitialized` state → `resumePendingUploads()` is NOT called.
5. Log vault state on init

**Changes to AuthViewModel:**
1. Accept `VaultManager` in init (injected)
2. After `tokenManager.saveTokens()` in `authenticate()`, call `vaultManager.initializeFromKeychain(userId: tokenManager.getUserId()!)` (read userId back from TokenManager after save — consistent with task 4.1 which also reads from TokenManager)
3. Add `@Published var vaultState: VaultState = .uninitialized`
4. `logoutLocally()` calls `vaultManager.clear()` before clearing tokens

**Changes to ContentView routing:**
- authenticated + vault `.ready` → `MainAppView`
- authenticated + vault `.needsRecoveryCode` → placeholder error text ("Recovery code entry coming soon — please contact support"). This is temporary until R1 is implemented.
- authenticated + vault `.error` → error text with retry button
- not authenticated → `AuthRootView`

**Test scenarios:** (`WitnessTests/AppDependenciesTests.swift`, `WitnessTests/AuthFlowTests.swift`)
- `AppDependencies` created with initialized VaultManager → `resumePendingUploads()` called
- `AppDependencies` created with uninitialized VaultManager → `resumePendingUploads()` NOT called
- Grep: zero references to `UInt8.random` in `ContentView.swift`
- Login with existing CacheBundle → vault `.ready`
- Login with no CacheBundle → vault `.needsRecoveryCode`
- Login failure → vault state unchanged
- Logout → vault cleared, re-login → vault restores from Keychain
- Re-login after logout → vault `.ready`, previous video key operations work

**Verify:** Build succeeds. Grep `UInt8.random\|scaffold` in `ContentView.swift` → zero hits. Run all 312+ existing tests → no regressions. On simulator: login → console shows "Vault initialized from cache" (or "needs recovery code" on first run). Logout → re-login → video from before logout plays.

---

## 4. Onboarding Key Setup

### 4.1 Wire real key generation into onboarding flow

**Depends on:** 2.1, 3.1
**Files:** `Witness/Onboarding/OnboardingViewModel.swift`, `Witness/Onboarding/OnboardingServices.swift`, `WitnessTests/OnboardingTests.swift`

The onboarding currently generates a recovery code (Rust `generateRecoveryCode()`) but doesn't wire it to vault initialization. Make key setup real:

1. `OnboardingViewModel` gains a reference to `VaultManager` (injected, like other dependencies)
2. After recovery code display and user acknowledgment (in `advanceFromRecoveryCode()` or a new method):
   a. Generate recovery code (already done — `recoveryCodeGenerator.generate()`)
   b. Generate 32 random bytes for the library key: `let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })`
   c. Wrap: `let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)`
   d. Initialize vault: `vaultManager.initializeFromRecovery(blob: blob, recoveryCode: recoveryCode, userId: tokenManager.getUserId()!)` — this gets `CacheBundle` back from Rust, decomposes it, persists both fields to Keychain
   e. (The raw `libraryKey` Data goes out of scope here and is released by ARC)
3. The recovery code shown to the user IS the real recovery code (not a placeholder)
4. `persistence.markOnboardingComplete()` only called AFTER vault init succeeds
5. If vault init fails (extremely unlikely — random bytes + deterministic crypto), show error and retry in-place

**Note on library key in Swift:** Step 2b creates the library key as `Data` in Swift. This is a one-time event during onboarding — the key exists in Swift heap memory only until `wrapWithRecoveryCode` is called and the local variable goes out of scope. After onboarding, the key lives only inside the Rust vault (encrypted in the CacheBundle). This is the same pattern as the current scaffold code and is acceptable for prototype. See Architecture decision #8.

**Error handling:** `wrapWithRecoveryCode` and `initializeFromRecovery` effectively can't fail with valid inputs (random bytes + valid code). The only realistic failure is Keychain write failure (E-1 from vault-key-persistence.md) — retry in-place, user blocked from recording but has no content at risk.

**Test scenarios:** (`WitnessTests/OnboardingTests.swift`)
- Complete onboarding → VaultManager state is `.ready`
- CacheBundle exists in Keychain for this userId after onboarding
- Recovery code from onboarding can independently decrypt the library key blob:
  - Create fresh vault → `initializeFromRecovery(blob, displayedCode)` → encrypts known data → matches data encrypted by the original vault (**byte-for-byte comparison**)
- Kill app during onboarding (before `markOnboardingComplete`) → relaunch → onboarding restarts. If CacheBundle was already written to Keychain, `initializeFromKeychain` succeeds on next launch — vault is ready, onboarding may re-show but that's benign.
- Onboarding without userId available → error (shouldn't happen — user must be authenticated)

**Verify:** Reset simulator → sign up → complete onboarding → record 5s → kill app → relaunch → video plays. Run `OnboardingTests` → recovery code round-trip test passes with byte comparison.

---

## 5. Logout Cleanup

### 5.1 Add vault cleanup and upload warning to logout

**Depends on:** 3.1
**Files:** `Witness/Auth/AuthViewModel.swift`, `Witness/ContentView.swift`, `WitnessTests/AuthFlowTests.swift`

Current logout (`AuthViewModel.logout()`) only clears auth tokens. Add:

1. Before logout: check pending uploads via injected closure `hasPendingUploads: () -> Bool`. Wire as `{ [weak uploadManager] in (uploadManager?.pendingCount ?? 0) > 0 }` at the `AuthViewModel` construction site in `ContentView`. This avoids injecting `UploadManager` directly into `AuthViewModel`.
2. If pending: set `@Published var showLogoutWarning = false` to `true`, which triggers a confirmation dialog in `ContentView`:
   - Title: "Pending Uploads"
   - Message: "You have recordings that haven't finished uploading. They'll resume when you sign back in."
   - Actions: "Sign Out" (proceed) / "Cancel" (abort logout)
3. User confirms → call `confirmLogout()`. User cancels → set `showLogoutWarning = false`.
4. `confirmLogout()`: call `vaultManager.clear()` → zeros all key material in memory
5. Then clear auth tokens (existing `tokenManager.clearTokens()`)
6. CacheBundle stays in Keychain (OQ-2 decision)
7. Navigate to sign-in screen (existing behavior via `isAuthenticated = false`)

This is a simplified version of tech plan 5.7. Full 5.7 requires PIN gate (D20, deferred to beta). Prototype only needs vault cleanup + upload warning.

**Test scenarios:** (`WitnessTests/AuthFlowTests.swift`)
- Logout with `hasPendingUploads` returning true → `showLogoutWarning` is true
- Cancel logout → `showLogoutWarning` false, `isAuthenticated` still true
- Confirm logout → vault cleared (operations fail), tokens cleared, `isAuthenticated` false
- Logout with `hasPendingUploads` returning false → no warning, straight to sign-out
- After logout: CacheBundle still in Keychain (read directly from test)
- Re-login after logout → vault restores from Keychain → state `.ready`

**Verify:** Build and run on simulator. Disconnect network → record → logout → warning appears. Cancel → still logged in. Confirm → sign-in screen. Re-enable network → log in → previous video plays. Run `AuthFlowTests` → all pass.

---

## Testing Strategy

**Unit tests** (XCTest, run on simulator):
- `KeychainDataTests` — real Keychain integration (not mocked). Binary data round-trips, user scoping, deletion isolation.
- `VaultManagerTests` — real Keychain + real Rust vault. The round-trip crypto test (encrypt → clear → restore → decrypt = same bytes) is the keystone. Multi-user cycle test covers E-5.
- `AppDependenciesTests` — scaffold removal verification, upload resume ordering (vault uninitialized → resume NOT called).
- `OnboardingTests` (extended) — recovery code wired to real vault init, round-trip proof.
- `AuthFlowTests` (extended) — vault state transitions on login/logout, CacheBundle preservation.

**Integration tests** (manual on simulator):
- Record → kill → relaunch → play (P3 gate)
- Full onboarding → record → kill → relaunch → play (P4 gate)
- Logout with pending uploads → warning → cancel / confirm → re-login → play (L1 gate)

**What we're NOT testing** (deferred):
- Recovery code entry UI (iOS-R1, requires backend)
- Backend blob upload (iOS-P5, requires deployment)
- Multi-device recovery (iOS-R2, requires backend)

## Risks and Mitigations

| Risk | Mitigation |
|------|------------|
| Keychain write fails on simulator but works on device (or vice versa) | Test on both simulator and physical device during manual verification |
| `initializeFromCache` signature changes in future Rust releases | UniFFI generates Swift bindings — any signature change breaks the build immediately |
| App killed during key setup (after Keychain write, before `markOnboardingComplete`) | On next launch, `initializeFromKeychain` succeeds → vault ready. Onboarding may re-show but that's benign. |
| Library key in Swift heap during onboarding (one-time) | Accepted for prototype. ARC releases the Data when local goes out of scope. True zeroization deferred to beta hardening (BACKLOG.md). |
| `cacheKey` in Swift heap during every Keychain→FFI handoff | Industry-standard pattern (Signal, 1Password). Deferred to beta hardening (BACKLOG.md). |
| `resumePendingUploads()` called before vault ready | Behavioral test in `AppDependenciesTests`: vault uninitialized → resume NOT called. Guard assertion in release. |
| Scaffold-era videos fail to play after update | Graceful degradation: `loadVideoKey` throws → show "Unable to play" message. No crash. See Scaffold Video Migration section. |
| Corrupt CacheBundle in Keychain (E-3) | `initializeFromKeychain` returns `.error` (distinct from `.needsRecoveryCode`). Log corruption event. Do not auto-delete — let user attempt recovery. |

## Open Questions

None — all decisions resolved:
- OQ-2: Keep keys on logout (decided 2026-02-18)
- OQ-3: AfterFirstUnlock (decided 2026-02-18)
- Backend deployment timing: deferred — P1-P3 have no backend dependency
