# Task #65: Add User-Level Ed25519 Signing Key

**Type:** Bug Fix (Critical)
**Priority:** P0 (blocks uploads)
**Phase:** 1B
**Status:** Complete

---

## Description

Uploads fail with 403 because the backend requires a user-level `signing_public_key` to verify chunk signatures, but the Android client never registers one during signup.

Currently:
- `UserKeyManager` generates X25519 keypair (encryption) - registered at signup ✓
- `KeyManager` generates Ed25519 keypair per-video (signing) - NOT registered ✗
- Backend looks up `users.signing_public_key` to verify chunk signatures
- Field is NULL for all users → all chunk uploads fail with 403 "Missing signing key"

---

## Root Cause

Design mismatch between client and server:
- Client generates per-video signing keys (ephemeral, not registered)
- Server expects user-level signing key (persistent, registered at signup)

---

## Solution

Add user-level Ed25519 signing keypair to the auth flow:

### 1. Update UserKeyManager
- Add Ed25519 keypair generation alongside X25519
- Store wrapped signing private key (same pattern as X25519)
- Add methods: `getSigningPublicKeyBase64()`, `sign()`, etc.

### 2. Update AuthService.signup()
- Add `signing_public_key` parameter
- Add `encrypted_signing_private_key` parameter (for recovery)
- Send both in signup request body

### 3. Update SignupActivity
- Generate Ed25519 keypair during signup flow
- Pass signing key material to AuthService.signup()

### 4. Update RecordingSession
- Get signing key from UserKeyManager (user-level)
- Remove usage of per-video KeyManager.generateSigningKeyPair()
- Sign chunks with user-level key

### 5. Update LoginActivity (for key recovery)
- Load signing key from server response
- Unwrap and store in UserKeyManager

---

## Files to Modify

| File | Change |
|------|--------|
| `crypto/UserKeyManager.kt` | Add Ed25519 keypair generation, storage, signing |
| `auth/AuthService.kt` | Add signing_public_key and encrypted_signing_private_key params |
| `auth/SignupActivity.kt` | Generate and pass signing key during signup |
| `auth/LoginActivity.kt` | Load signing key from server on login |
| `recording/RecordingSession.kt` | Use user-level signing key for chunks |

---

## Backend Already Supports

The backend already accepts these fields (auth.ts lines 47, 61, 103-113):
- `signing_public_key` - stored in users table
- Server uses it to verify chunk signatures (index.ts lines 166-199)

No backend changes needed.

---

## Database Note

Existing users have NULL signing_public_key. Per user direction: wipe database and start fresh. No migration needed.

---

## Success Criteria

- [ ] UserKeyManager generates and stores Ed25519 keypair
- [ ] Signing key sent during signup
- [ ] Signing key loaded during login
- [ ] Chunks signed with user-level key
- [ ] Chunk uploads succeed (no more 403)
- [ ] Build passes
- [ ] Tests pass

---

## Dependencies

- **Blocked by:** None
- **Blocks:** All recording/upload functionality
