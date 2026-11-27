# Task #75: Key Zeroing Verification Tests

**Type:** Security
**Priority:** P2
**Phase:** 3 (Security Hardening)
**Source:** Staff Engineer Validation - Key Management (2026-02-04)

---

## Description

The code has `ByteArray.fill(0)` calls to zero out keys after use, but there are no tests verifying this actually happens. Need instrumented tests to confirm key hygiene.

---

## Current State

**Key zeroing locations:**
- `KeyManager.kt:198-203` - `clearKeys()` zeros videoKey
- `ChunkEncryptor.kt:158` - zeros chunkKey after encrypt
- `ChunkEncryptor.kt:322` - zeros chunkKey after decrypt
- `MasterKeyManager.kt:236-240` - `clearMasterKey()` zeros masterKey

**Missing:** Tests that verify zeroing actually occurs.

---

## Proposed Tests

```kotlin
@Test
fun `chunk key is zeroed after encryption`() {
    val encryptor = ChunkEncryptor(keyManager)

    // Capture key before zeroing (need test hook)
    var capturedKey: ByteArray? = null
    encryptor.onKeyDerived = { key -> capturedKey = key.copyOf() }

    encryptor.encryptChunkWithProvenance(...)

    // Verify original was zeroed
    assertThat(capturedKey).isNotNull()
    assertThat(capturedKey!!.all { it == 0.toByte() }).isTrue()
}

@Test
fun `video key is zeroed on clearKeys`() {
    val keyManager = KeyManager()
    keyManager.generateVideoKey()

    // Get reference to internal array
    val keyRef = keyManager.getVideoKeyForTest()
    assertThat(keyRef.any { it != 0.toByte() }).isTrue()

    keyManager.clearKeys()

    // Same array should now be zeroed
    assertThat(keyRef.all { it == 0.toByte() }).isTrue()
}
```

---

## Implementation Notes

May need to add test hooks or `@VisibleForTesting` methods to capture key state. This is acceptable for security verification.

---

## Success Criteria

- [ ] Test verifies chunk key zeroed after encrypt
- [ ] Test verifies chunk key zeroed after decrypt
- [ ] Test verifies video key zeroed on clearKeys()
- [ ] Test verifies master key zeroed on clearMasterKey()
- [ ] Tests fail if zeroing code is removed

---

## Definition of Done

- [ ] Add test hooks (if needed) with @VisibleForTesting
- [ ] Write unit tests for each zeroing location
- [ ] Verify tests fail when zeroing code commented out
- [ ] Run tests in CI
- [ ] No test hooks leak to production (ProGuard/R8 strip)

---

## Dependencies

- **Blocked by:** None
- **Blocks:** None

---

## Files to Modify

- `witness-validation/app/src/main/java/com/witness/validation/crypto/KeyManager.kt` (test hooks)
- `witness-validation/app/src/main/java/com/witness/validation/crypto/ChunkEncryptor.kt` (test hooks)
- Add tests in `witness-validation/app/src/test/`

---

## References

- Validation report: `docs/research/validation-key-management.md`
- Section: "Missing Verification Steps"
