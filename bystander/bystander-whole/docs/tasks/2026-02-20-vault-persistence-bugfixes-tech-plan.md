# Vault Persistence Bug Fixes - Technical Plan

**Date:** 2026-02-20
**Status:** Planning
**PRD:** N/A (bug fixes from staff engineer audit)
**Audit:** `docs/process/vault-persistence-audit.md`

## Overview

The vault persistence system (VaultManager, KeychainManager, CryptoVault wiring) has 4 bugs discovered during staff engineer audit. BUG-1 is a ship-blocker: on cold start (app kill + reopen), the vault is never initialized from Keychain, leaving the user stuck on a "Vault not available" screen. The remaining bugs affect error recovery (BUG-2), memory safety (BUG-3), and state synchronization (BUG-4, closely related to BUG-1).

All bugs have failing tests already written that document the expected behavior. The fixes should make those tests pass.

## Architecture

The persistence system has three layers:

```
ContentView (routing)
    └── AuthViewModel (auth state + vault lifecycle trigger)
            ├── VaultManager (vault state machine)
            │       ├── CryptoVault (Rust FFI — owns key material)
            │       └── KeychainManager (iOS Keychain I/O)
            └── TokenManager (auth token storage)
```

**Key data flow — cold start (BROKEN):**
1. `AuthViewModel.init` → detects stored tokens → sets `isAuthenticated = true`
2. (MISSING) → should call `vaultManager.initializeFromKeychain(userId:)`
3. ContentView routes on `vaultState` → stuck at `.uninitialized`

**Key data flow — login (WORKS):**
1. `AuthViewModel.authenticate()` → API call → save tokens
2. → calls `vaultManager.initializeFromKeychain(userId:)` → sets `vaultState`
3. ContentView routes to MainAppView

**Key decision: guard-before-init pattern.** The Rust `initializeFromCache` throws on an already-initialized vault (confirmed by VL-1/VL-2 test failures). All init calls must check `state == .uninitialized` first. This was not known before testing and affects the fix design.

---

## Section 1: Fix Cold Start Vault Restoration (BUG-1 + BUG-4)

#### 1.1 Add vault initialization to AuthViewModel cold start path

**Depends on:** none
**Files:** `witness-validation/ios/Witness/Auth/AuthViewModel.swift`, `witness-validation/ios/WitnessTests/AuthFlowTests.swift`

In `AuthViewModel.init`, after restoring auth from stored tokens (`isAuthenticated = true`), call `vaultManager.initializeFromKeychain(userId:)` and sync `vaultState = vaultManager.state`. This is the exact same pattern used in the `authenticate()` method. Both are `@MainActor` sync — no async bridge needed.

The userId comes from `tokenManager.getUserId()`. If nil (shouldn't happen when `hasTokens()` is true, but defensive), leave vault uninitialized — the user will see the vault-unavailable screen and can log out.

Follow the existing pattern in `authenticate()`:
```
if let userId = tokenManager.getUserId() {
    vaultManager.initializeFromKeychain(userId: userId)
    vaultState = vaultManager.state
}
```

This fixes both BUG-1 (cold start path) and BUG-4 (vaultState not synced).

**Test scenarios:** (`witness-validation/ios/WitnessTests/AuthFlowTests.swift`)
- Stored tokens + CacheBundle in Keychain → `isAuthenticated == true`, `vaultState == .ready` (existing test `testColdStart_withTokensAndCacheBundle_vaultReady` — currently failing, should pass after fix)
- Stored tokens + no CacheBundle → `isAuthenticated == true`, `vaultState == .needsRecoveryCode` (existing test `testColdStart_withTokensNoCacheBundle_needsRecoveryCode` — currently failing, should pass after fix)
- Expired tokens → `isAuthenticated == false`, `vaultState == .uninitialized` (existing test `testColdStart_withExpiredTokens_notAuthenticated` — already passing)
- No tokens → `isAuthenticated == false`, vault not touched (existing test `testAuthViewModelInitialState`)

**Verify:** Run `xcodebuild test -only-testing:WitnessTests/AuthFlowTests` — the two BUG-1 tests should now pass.

---

## Section 2: Fix Vault Re-initialization Safety (BUG-2 + VL-1/VL-2)

#### 2.1 Add state guard to VaultManager initialization methods

**Depends on:** none
**Files:** `witness-validation/ios/Witness/Services/VaultManager.swift`, `witness-validation/ios/WitnessTests/VaultManagerTests.swift`

The Rust `initializeFromCache` and `initializeFromRecovery` throw when called on an already-initialized vault. Add a guard to both `initializeFromKeychain` and `initializeFromRecovery`:

**For `initializeFromKeychain`:** If `state == .ready`, return early (idempotent — vault already initialized, nothing to do). Other states (`.error`, `.needsRecoveryCode`) should proceed normally — they represent uninitialized-equivalent states where re-initialization is valid. Log the early return.

**For `initializeFromRecovery`:** If Rust FFI succeeds but `saveCacheBundle` throws, reset `self.vault` to a fresh `CryptoVault()` in the `catch` block before re-throwing. This ensures retry is possible — the caller gets the error, and on retry the vault is in a clean state. Log the rollback.

Rationale for `initializeFromKeychain` being idempotent: defense-in-depth — the cold start fix (1.1) may call it when the vault is already initialized. Both paths are `@MainActor` sync so no actual race is possible, but the guard makes it safe regardless.

Rationale for `initializeFromRecovery` rollback: if Keychain write fails, the vault is initialized in Rust but keys aren't persisted. On next app launch those keys are gone. Rolling back to a fresh vault lets the caller retry the full flow.

**Test scenarios:** (`witness-validation/ios/WitnessTests/VaultManagerTests.swift`)
- `initializeFromKeychain` on already-ready vault → stays `.ready`, no crash (existing test `testDoubleInitializeFromKeychain_isIdempotent` — currently failing, should pass)
- `initializeFromKeychain` after `initializeFromRecovery` → stays `.ready`, can still decrypt (existing test `testInitializeFromKeychain_afterInitializeFromRecovery` — currently failing, should pass)
- `initializeFromRecovery` with Keychain failure → state NOT `.ready`, vault reset to fresh (existing test `testInitializeFromRecovery_keychainWriteFails_stateNotReady` — already passing)
- Multi-user isolation: user A onboards (`initializeFromRecovery` for A) → `clear()` → user B logs in (`initializeFromKeychain(userId: "B")` returns `.needsRecoveryCode`) → user B onboards (`initializeFromRecovery` for B) → `clear()` → user A logs back in (`initializeFromKeychain(userId: "A")`) → state `.ready`, A can still encrypt/decrypt with their original keys. Verifies that user B's vault lifecycle never corrupts user A's persisted CacheBundle. (**new test** `testMultiUserIsolation_userBDoesNotCorruptUserA`)

**Verify:** Run `xcodebuild test -only-testing:WitnessTests/VaultManagerTests` — VL-1, VL-2, and multi-user isolation tests should all pass.

---

## Section 3: Fix Library Key Memory Safety (BUG-3)

#### 3.1 Zero the Data copy of library key bytes

**Depends on:** none
**Files:** `witness-validation/ios/Witness/Onboarding/OnboardingViewModel.swift`

In `advanceFromRecoveryCode()`, `Data(libraryKeyBytes)` on line 168 creates a heap copy that is never zeroed. The `defer` block only zeros `libraryKeyBytes` (the array), not the `Data` object.

Fix: after `libraryKey` is no longer needed (it's passed to `wrapWithRecoveryCode`), zero the Data's bytes using `withUnsafeMutableBytes`. Add the zeroing to the existing defer block alongside the array zeroing. Both are `@MainActor` sync — no async bridge needed.

Pattern:
```swift
var libraryKey = Data(libraryKeyBytes)
defer {
    libraryKey.withUnsafeMutableBytes { ptr in
        if let base = ptr.baseAddress {
            memset_s(base, ptr.count, 0, ptr.count)
        }
    }
}
```

Also fix the misleading comment on line 176 (`// libraryKey goes out of scope here — released by ARC`) → `// libraryKey zeroed in defer block above`.

**Test scenarios:** No functional test — this is a memory safety fix not observable through the public API. The existing `testAdvanceFromRecoveryCodeInitializesVault` and `testRecoveryCodeRoundTripProof` tests verify the flow still works after the change.

**Verify:** Run `xcodebuild test -only-testing:WitnessTests/OnboardingVaultTests` — all existing tests must still pass. Manual code review confirms zeroing.

---

## Testing Strategy

- **Unit tests:** All 4 bugs have pre-written failing tests. The fixes should make them pass. 137 total tests, 4 currently failing → target: 0 failures.
- **Integration tests:** The existing round-trip test (`testRoundTrip_encryptClearRestoreDecrypt_byteMatch`) and recovery code round-trip proof (`testRecoveryCodeRoundTripProof`) exercise the full Keychain → Rust → encrypt → decrypt path.

## Risks and Mitigations

| Risk | Mitigation |
|------|------------|
| Rust `initializeFromCache` on already-init vault has undocumented behavior | Guard with state check before calling — never hit the Rust path on an initialized vault |
| `Data.withUnsafeMutableBytes` on COW-shared Data creates a unique copy | `libraryKey` is a local variable — definitionally unshared, no COW risk |
| Cold start init called on already-initialized vault | Guard is defense-in-depth. Both paths are `@MainActor` sync — no concurrent execution. Guard makes it safe regardless |

## Open Questions

None — all decisions resolved during audit and test analysis.
