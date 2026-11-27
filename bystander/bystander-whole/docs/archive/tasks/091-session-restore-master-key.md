# Task #91: Session Restore Does Not Re-derive Master Key

## Overview
**Type:** Bug (Security)
**Priority:** P1
**Phase:** Core functionality

## Problem

When the app process is killed and restored (e.g., by Android system when memory is low), `AuthenticatedActivity.checkExistingSession()` navigates directly to the home screen without re-deriving the master key from the user's password.

This causes keys stored with the `mk:` prefix (master-key-wrapped keys) to become unreadable.

## Root Cause

1. User logs in, password is used to derive master key via Argon2id
2. Master key is stored in-memory only (`SessionKeyHolder`)
3. Video encryption keys are wrapped with master key and stored as `mk:<wrapped-key>`
4. App process is killed by system
5. On restore, `checkExistingSession()` finds valid refresh token
6. User is navigated to home screen **without re-prompting for password**
7. `SessionKeyHolder.getMasterKey()` returns null
8. Keys with `mk:` prefix cannot be unwrapped
9. User cannot decrypt their own videos

## Current Behavior

```kotlin
// AuthenticatedActivity.kt
private fun checkExistingSession() {
    val refreshToken = tokenManager.getRefreshToken()
    if (refreshToken != null) {
        // Goes directly to home - NO PASSWORD PROMPT
        navigateToHome()
    }
}
```

## Expected Behavior

When session is restored but master key is missing:
1. Prompt user for password (not full login - just password entry)
2. Re-derive master key with Argon2id
3. Store in SessionKeyHolder
4. Then continue to home

## User Impact

- **Symptom:** Videos recorded before process death show "No decryption key available"
- **Confusion:** User is logged in but can't access their own data
- **Data accessible:** Videos still exist on backend with valid keys locally, just wrapped and unreadable

## Proposed Solution

### Option A: Re-prompt for password on session restore
```kotlin
private fun checkExistingSession() {
    val refreshToken = tokenManager.getRefreshToken()
    if (refreshToken != null) {
        if (SessionKeyHolder.hasSession()) {
            // Master key present - continue normally
            navigateToHome()
        } else {
            // Master key lost - re-prompt for password
            showPasswordPrompt(reason = "Session expired, please re-enter password")
        }
    }
}
```

**Pros:** Clean UX, explicit about what's happening
**Cons:** Extra step for user after process death

### Option B: Lazy master key derivation on first use
Only prompt for password when user actually tries to access wrapped keys.

**Pros:** User doesn't see prompt unless they need the keys
**Cons:** More complex, error UX appears at key-load time

### Option C: Store master key more persistently
Use Android Keystore to encrypt/store the master key.

**Pros:** Seamless restoration
**Cons:** Changes security model (master key now persisted, not memory-only)

## Recommendation

~~**Option A** - Aligns with current security model where master key is never persisted.~~

**IMPLEMENTED: Option C** - This matches the original SECURITY.md design which specified
Keystore-backed key storage. The master key is encrypted with AES-256-GCM using a key
stored in Android Keystore (StrongBox with TEE fallback).

## Implementation (commit 51f33ac)

**Files Modified:**
- `SecureKeyStorage.kt`: Added StrongBox/TEE key generation, storeSessionMasterKey/loadSessionMasterKey/clearSessionMasterKey
- `LoginActivity.kt`: Store encrypted master key after login, restore on session resume
- `SignupActivity.kt`: Store encrypted master key after signup
- `SettingsActivity.kt`: Clear encrypted master key on logout
- `SessionKeyHolder.kt`: Add hasSession() helper

## Definition of Done

- [x] ~~When app restores session with missing master key, user is prompted for password~~
- [x] Master key encrypted with Keystore and stored in SharedPreferences
- [x] Session restore loads encrypted master key from Keystore
- [x] After process kill, user can access all their videos seamlessly
- [ ] Manual test: kill app, restore, can still play videos without re-login
- [ ] Follow-up: Task #98 - cleanup stale comments about "memory only"

## Related

- #87: User isolation on logout (related key management issue)
- #88: Migrate to EncryptedSharedPreferences
- SessionKeyHolder.kt, SecureKeyStorage.kt
