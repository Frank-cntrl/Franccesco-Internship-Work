# Vault Persistence Audit — Staff Engineer Review

**Date:** 2026-02-20
**Reviewer:** Staff iOS Engineer (AI-assisted)
**Scope:** All vault persistence code, wiring, and tests

---

## Critical Bugs

### BUG-1: Cold Start Vault Restoration Never Happens (SHIP-BLOCKER)

**File:** `AuthViewModel.swift:44-46`
**Severity:** Critical — every user who force-quits and reopens is stuck

On app restart, `AuthViewModel.init` detects stored tokens and sets `isAuthenticated = true`, but never calls `vaultManager.initializeFromKeychain(userId:)`. ContentView routes to the "Vault not available" placeholder because `vaultState` is `.uninitialized`.

The `initializeFromKeychain` call only exists in `authenticate()` (login API path), not the restore-from-stored-tokens path.

**Fix:** In `AuthViewModel.init`, after setting `isAuthenticated = true`, call `vaultManager.initializeFromKeychain(userId:)` and sync `vaultState`.

### BUG-2: Vault State Corruption on Keychain Write Failure

**File:** `VaultManager.swift:86-100`
**Severity:** High — breaks retry on first-time setup

`initializeFromRecovery` calls Rust FFI (mutates vault) then calls `saveCacheBundle`. If Keychain write fails:
- Error propagates, state stays `.uninitialized`
- But Rust vault is already initialized internally
- Caller retries `advanceFromRecoveryCode` → calls `initializeFromRecovery` on already-initialized vault → undefined behavior

**Fix:** Either (a) create a fresh `CryptoVault()` before calling `initializeFromRecovery` so retry works, or (b) wrap the error path to reset the vault on failure.

### BUG-3: Library Key Not Zeroed After Use

**File:** `OnboardingViewModel.swift:146-160`
**Severity:** Medium — heap inspection on seized device

`libraryKeyBytes` array is zeroed via `memset_s` in defer. But `Data(libraryKeyBytes)` on line 160 creates a heap-allocated copy that is never zeroed. `Data` uses reference-counted storage — ARC deallocation does NOT zero memory.

**Fix:** Use `Data(bytesNoCopy:count:deallocator:)` or zero the Data's underlying bytes before it goes out of scope.

### BUG-4: vaultState Not Synced on Token Restore

**File:** `AuthViewModel.swift:44-46`
**Severity:** High — related to BUG-1

Even if BUG-1 is fixed, `vaultState` published property is never set from `vaultManager.state` on the token-restore path. UI routing depends on `vaultState`, not `vaultManager.state` directly.

---

## Logging Tasks

### LOG-1: VaultManager State Transitions

**File:** `VaultManager.swift`
**What:** Add `os.log` at every state transition point:
- `initializeFromKeychain` entry: log userId (hashed/truncated), whether CacheBundle was found
- `initializeFromKeychain` success: log `.ready` transition
- `initializeFromKeychain` failure: log `.error` transition (no key material in log)
- `initializeFromRecovery` entry: log userId (hashed/truncated)
- `initializeFromRecovery` success: log `.ready` transition, CacheBundle size
- `initializeFromRecovery` failure: log error type only (opaque per D15/D24)
- `clear()`: log `.uninitialized` transition

### LOG-2: KeychainManager Operations

**File:** `KeychainManager.swift`
**What:** Add `os.log` for:
- `setData` success/failure with key name (NOT value) and data size
- `getData` success/failure with key name and result size (or nil)
- `delete` success/failure with key name
- `deleteAll` invocation and result
- Log OSStatus codes on unexpected failures

### LOG-3: OnboardingViewModel Key Setup

**File:** `OnboardingViewModel.swift`
**What:** Add `os.log` for:
- `advanceFromRecoveryCode` entry
- `SecRandomCopyBytes` result (success/failure only)
- `wrapWithRecoveryCode` success/failure
- `initializeFromRecovery` success/failure
- Vault state after initialization
- Missing userId detection

### LOG-4: AuthViewModel Vault Lifecycle

**File:** `AuthViewModel.swift`
**What:** Add `os.log` for:
- Token restore path: whether tokens found, whether vault initialized
- `authenticate` → vault initialization result
- `logoutLocally` → vault clear + token clear
- `vaultState` transitions

### LOG-5: AppDependencies Init

**File:** `ContentView.swift` (AppDependencies)
**What:** Enhance existing logging:
- Log vault state on init (already exists, keep)
- Log whether `resumePendingUploads` was called or skipped (already exists, keep)
- Log `deps.vault` identity on tab creation (for detecting stale references)

### LOG-6: ContentView Routing Decision

**File:** `ContentView.swift` (ContentView.body)
**What:** Add logging to understand which view is being shown:
- Log the routing decision (onboarding / auth / main / vault-unavailable)
- Log `authViewModel.vaultState` and `authViewModel.isAuthenticated` values

---

## Edge Cases and Test Plan

### Test Category 1: Cold Start (BUG-1 related)

| ID | Test | Detail |
|----|------|--------|
| CS-1 | App restart with valid tokens + CacheBundle → vault .ready | AuthViewModel.init restores tokens, calls initializeFromKeychain, vaultState == .ready |
| CS-2 | App restart with valid tokens + NO CacheBundle → .needsRecoveryCode | User completed auth but never onboarded on this device |
| CS-3 | App restart with expired tokens → not authenticated | Token expiry check in init, no vault initialization attempt |
| CS-4 | App restart with valid tokens + corrupt CacheBundle → .error | Keychain has garbage data, vault init fails gracefully |
| CS-5 | App restart with no tokens → not authenticated | Fresh state, no vault initialization |

### Test Category 2: Vault Lifecycle State Machine

| ID | Test | Detail |
|----|------|--------|
| VL-1 | Double initializeFromKeychain on same vault | Call twice — should be idempotent or clearly fail |
| VL-2 | initializeFromKeychain after initializeFromRecovery | Already initialized, what happens? |
| VL-3 | initializeFromRecovery after clear() | Fresh vault after clear, should work |
| VL-4 | clear() called twice | Should be idempotent |
| VL-5 | Operations on uninitialized vault | generateVideoKey, processChunk must throw |
| VL-6 | initializeFromRecovery with Keychain failure | Vault initialized in Rust but not persisted — verify state |

### Test Category 3: Keychain Edge Cases

| ID | Test | Detail |
|----|------|--------|
| KC-1 | Empty Data written to Keychain | setData(Data(), forKey:) — does it store? Does it read back as empty or nil? |
| KC-2 | Very long key names | userId with special characters, unicode, very long strings |
| KC-3 | Concurrent Keychain operations | Two threads writing same key simultaneously |
| KC-4 | saveCacheBundle partial failure rollback | Force second setData to fail, verify first is rolled back |
| KC-5 | loadCacheBundle with orphaned cache_key | cache_key exists but cache_blob doesn't — returns nil? |
| KC-6 | saveCacheBundle overwrite existing | User re-onboards, new CacheBundle overwrites old |

### Test Category 4: Multi-User Isolation (E-5)

| ID | Test | Detail |
|----|------|--------|
| MU-1 | UserA onboards → logout → UserB onboards → logout → UserA login → decrypt UserA's video | Full multi-user cycle with actual encrypt/decrypt |
| MU-2 | UserA login → UserB login (without logout) | Should this be possible? What happens to UserA's vault state? |
| MU-3 | UserA and UserB have same recovery code (different library keys) | Isolation: same recovery code doesn't allow cross-user access |

### Test Category 5: Onboarding → Vault Integration

| ID | Test | Detail |
|----|------|--------|
| OV-1 | Full flow: onboard → record → kill → relaunch → playback | THE acceptance test — requires BUG-1 fix |
| OV-2 | Onboarding vault init failure → retry | advanceFromRecoveryCode fails, user retries — requires BUG-2 fix |
| OV-3 | Onboarding without authentication | No userId → vault init blocked, stays on recovery step |
| OV-4 | Onboarding with Keychain write failure | Vault initialized in Rust but not persisted |

### Test Category 6: Auth → Vault Integration

| ID | Test | Detail |
|----|------|--------|
| AV-1 | Login with CacheBundle → vault .ready → can encrypt | Login triggers vault restore, crypto operations work |
| AV-2 | Login without CacheBundle → .needsRecoveryCode | New device scenario |
| AV-3 | Logout → vault cleared → re-login → vault restored | Full logout/login cycle with CacheBundle preserved |
| AV-4 | Logout with pending uploads → warning → confirm → vault cleared | Upload warning doesn't interfere with vault cleanup |
| AV-5 | Token refresh doesn't affect vault state | Refreshing tokens leaves vault .ready |

### Test Category 7: AppDependencies Wiring

| ID | Test | Detail |
|----|------|--------|
| AD-1 | AppDependencies.vault after logout/clear | Returns new uninitialized vault, not stale reference |
| AD-2 | AppDependencies init with .ready vault → resumePendingUploads called | Existing test, verify |
| AD-3 | AppDependencies init with .uninitialized vault → resumePendingUploads NOT called | Existing test, verify |
| AD-4 | RecordView receives correct vault instance | Vault from AppDependencies matches VaultManager.vault |

---

## Summary

| Category | Count |
|----------|-------|
| Critical bugs | 4 (1 ship-blocker) |
| Logging tasks | 6 |
| Test cases identified | 28 |
| Existing tests | ~20 (VaultManagerTests, KeychainDataTests, OnboardingVaultTests, AuthFlowTests) |
| Missing tests | ~15-20 (cold start, double init, Keychain edge cases, end-to-end) |
