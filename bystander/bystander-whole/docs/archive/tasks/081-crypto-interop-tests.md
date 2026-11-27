# Task #81: Crypto Interop Test Vectors (Android↔Web)

**Type:** Infra
**Priority:** P0
**Phase:** 1W (Watcher Loop)

## Problem

No tests verify that Android's key wrapping produces output that Web can unwrap. The static analysis confirmed the formats *should* match, but no automated test proves it.

**Found by:** Test coverage analysis (2026-02-04)
**Validation reference:** docs/research/validation-claim-view.md (Crypto Interop section)

## Risk

If Android changes wrapping format or Web changes unwrapping, the mismatch won't be caught until a user tries to view a shared video.

## Scope

Create shared test vectors that both Android and Web tests use to verify:
1. AES-256-GCM key wrapping format
2. Nonce || ciphertext || tag layout
3. Base64URL encoding
4. X25519 key exchange (if used)

## Success Criteria

- [ ] Test vectors file created (JSON format)
- [ ] Android test uses vectors to verify wrapping output
- [ ] Web test uses vectors to verify unwrapping works
- [ ] CI runs both and they pass
- [ ] Any format change breaks both tests (intentional coupling)

## Implementation

### 1. Create Shared Test Vectors

`witness-validation/test-vectors/crypto-interop.json`:
```json
{
  "version": 1,
  "description": "Cross-platform crypto interop test vectors",
  "vectors": [
    {
      "name": "basic_aes_gcm_wrap",
      "video_key_hex": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      "wrapping_key_hex": "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210",
      "nonce_hex": "000102030405060708090a0b",
      "wrapped_key_base64url": "<computed>",
      "notes": "Standard AES-256-GCM wrap"
    },
    {
      "name": "with_aad",
      "video_key_hex": "...",
      "aad_hex": "...",
      "wrapped_key_base64url": "<computed>",
      "notes": "With additional authenticated data"
    }
  ]
}
```

### 2. Android Test

`X25519VideoKeyWrapperInteropTest.kt`:
```kotlin
@Test
fun `wrapping produces expected output for interop vector`() {
    val vectors = loadTestVectors()
    for (vector in vectors) {
        val result = wrapper.wrapKey(vector.videoKey, vector.wrappingKey, vector.nonce)
        assertEquals(vector.expectedWrappedKey, result)
    }
}
```

### 3. Web Test

`crypto.interop.test.js`:
```javascript
test('unwrapping works with Android-wrapped key', async () => {
    const vectors = await loadTestVectors();
    for (const vector of vectors) {
        const unwrapped = await unwrapVideoKey(vector.wrappedKeyBase64url, vector.wrappingKey);
        expect(unwrapped).toEqual(vector.videoKeyHex);
    }
});
```

### 4. CI Integration

Both test suites read from same `test-vectors/crypto-interop.json`. If either fails, the build fails.

## Dependencies

- Blocked by: #80 (Web viewer test suite setup)
- Blocks: #82 (E2E tests)
