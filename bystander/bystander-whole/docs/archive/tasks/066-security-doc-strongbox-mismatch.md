# Task #66: Security Doc StrongBox Mismatch

**Type:** Security
**Priority:** P0
**Phase:** 1D (Upload & Storage) / 3 (Security Hardening)
**Source:** Staff Engineer Validation - Key Management (2026-02-04)

---

## Description

SECURITY.md and other design docs claim keys are stored in "StrongBox/Secure Enclave" with "non-extractable" properties. The actual implementation does NOT use `setIsStrongBoxBacked(true)` - it uses password-derived master key with Argon2id and standard Android Keystore as fallback.

The current implementation is cryptographically sound, but the documentation is misleading about the security properties.

**Options:**
1. **Update docs** to accurately describe password-derived master key model
2. **Implement StrongBox** with fallback for older devices

Either is acceptable, but docs and code must match.

---

## Current State

**What docs claim (`SECURITY.md`):**
```
Device private key: Secure Enclave / StrongBox (non-extractable)
```

**What code does (`SecureKeyStorage.kt:175-201`):**
```kotlin
val spec = KeyGenParameterSpec.Builder(...)
    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
    .setKeySize(256)
    .setUserAuthenticationRequired(false)
    .build()
// NOTE: setIsStrongBoxBacked(true) is NOT called
```

---

## Success Criteria

- [ ] Documentation accurately describes actual key storage mechanism
- [ ] OR StrongBox implemented with proper fallback for devices without it
- [ ] Unit tests verify key storage behavior
- [ ] Integration test confirms keys survive app restart
- [ ] Runtime verification: install on device, verify Keystore usage via logs

---

## Definition of Done

### If updating docs:
- [ ] SECURITY.md updated to describe password-derived master key model
- [ ] ARCHITECTURE.md updated if it references StrongBox
- [ ] Any marketing/user-facing copy updated
- [ ] PR includes clear explanation of security trade-offs

### If implementing StrongBox:
- [ ] `setIsStrongBoxBacked(true)` called with try/catch fallback
- [ ] Fallback to TEE Keystore when StrongBox unavailable
- [ ] Unit test for StrongBox path
- [ ] Unit test for fallback path
- [ ] Integration test on device with StrongBox
- [ ] Integration test on device without StrongBox
- [ ] Runtime test: verify StrongBox used when available (check logcat)

---

## Dependencies

- **Blocked by:** None
- **Blocks:** None (but affects security claims)

---

## Files to Modify

**Option 1 (docs):**
- `docs/security/SECURITY.md`
- `docs/architecture/ARCHITECTURE.md` (if applicable)

**Option 2 (code):**
- `witness-validation/app/src/main/java/com/witness/validation/crypto/SecureKeyStorage.kt`
- Add tests in `witness-validation/app/src/test/` and `androidTest/`

---

## References

- Validation report: `docs/research/validation-key-management.md`
- Android StrongBox docs: https://developer.android.com/training/articles/keystore#HardwareSecurityModule
