# Task #80: Signing Key Not Persisted on Server

**Type:** Bug
**Priority:** P0
**Phase:** 1C (Recording)
**Status:** Pending

---

## Description

Video chunk uploads fail with HTTP 403 because the user's Ed25519 signing key cannot be loaded after login. The wrapped signing private key (`encrypted_signing_private_key`) is never stored on the server.

---

## Reproduction

1. Create new account (signup)
2. Login
3. Record a video
4. Observe: Chunks fail to upload with 403

**Logcat evidence:**
```
W RecordingSession: No user signing key available, using session-level signing (may cause 403 errors)
E ChunkUploader: Upload failed: HTTP 403
```

---

## Root Cause

**Schema gap:** The `users` table has `signing_public_key` but NOT `encrypted_signing_private_key`.

| Field | Purpose | In Schema | In Signup INSERT | In Login SELECT |
|-------|---------|-----------|------------------|-----------------|
| `signing_public_key` | Verify chunk signatures | ✓ | ✓ | ? |
| `encrypted_signing_private_key` | Client signs chunks | ✗ | ✗ | ✗ |

**Flow breakdown:**
1. Signup: Client sends `encrypted_signing_private_key` → Server ignores it
2. Login: Server returns `null` for signing key → Client can't load it
3. Recording: Client falls back to session-level signing → Server rejects (key mismatch)

---

## Fix Required

1. **Migration:** Add `encrypted_signing_private_key TEXT` column to `users` table
2. **Signup route:** Save `encrypted_signing_private_key` in INSERT
3. **Login route:** Return `encrypted_signing_private_key` in response
4. **Tests:** Verify signup stores key, login returns key, upload succeeds

---

## Success Criteria

- [ ] Schema includes `encrypted_signing_private_key` column
- [ ] Signup stores wrapped signing private key
- [ ] Login returns wrapped signing private key
- [ ] Client loads signing key after login (`hasSigningKeys() == true`)
- [ ] Chunk uploads succeed (no 403)
- [ ] Unit tests cover signup/login key flow
- [ ] Integration test: signup → login → record → upload succeeds

---

## Verification Evidence

| Phase | Evidence | Date |
|-------|----------|------|
| **Code Complete** | _Pending_ | - |
| **Deployed** | _Pending_ | - |
| **Verified** | _Pending_ | - |
| **Accepted** | _Pending_ | - |

---

## Dependencies

- **Blocked by:** None
- **Blocks:** All video recording functionality

---

## Related

- Task #77 (Domain migration) - unrelated but surfaced this during testing
- `docs/research/validation-login-flow.md` - validation report (pending)
