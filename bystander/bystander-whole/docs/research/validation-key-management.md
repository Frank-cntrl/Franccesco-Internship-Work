# Staff Engineer Validation: Key Management & Storage

**Validator:** Claude (Staff Engineer role)
**Date:** 2026-02-04
**Scope:** Master key generation, storage, per-video key generation, per-chunk key derivation, key retrieval for encryption/decryption

---

## Executive Summary

The key management implementation is **mostly sound** with a significant deviation from the documented design. The claimed "StrongBox/Secure Enclave" hardware-backed storage for keys is **NOT implemented** - instead, keys are protected by a password-derived master key using Argon2id, which is a valid alternative approach but does NOT match the documented security claims.

**Critical Finding:** The design documents claim keys are "non-extractable" and stored in "StrongBox/Secure Enclave," but the actual implementation uses software-based encryption with Android Keystore as a **fallback**, not as the primary protection mechanism. This is a documentation-vs-implementation mismatch that needs resolution.

The cryptographic primitives (AES-256-GCM, HKDF, Argon2id, Ed25519, X25519) are correctly implemented with proper parameters.

---

## Design to Implementation to Function Matrix

| Feature/Claim | Designed? | Implemented? | Functional? | Evidence |
|---------------|-----------|--------------|-------------|----------|
| Master key from Argon2id | Yes (tech-spec section 4.1) | Yes | Yes | `MasterKeyManager.kt:66-93` |
| Master key in StrongBox | Yes (SECURITY.md) | **NO** | N/A | Not in code - Keystore is fallback only |
| Non-extractable keys | Yes (SECURITY.md) | **Partial** | N/A | Keystore key is non-extractable, but master key is in-memory |
| Per-video random key | Yes (tech-spec section 4.1) | Yes | Yes | `KeyManager.kt:49-54` |
| Per-chunk HKDF derivation | Yes (tech-spec section 4.3) | Yes | Yes | `KeyManager.kt:120-128` |
| AES-256 key size | Yes (tech-spec section 4.2) | Yes | Yes | `KeyManager.kt:30` (KEY_SIZE_BYTES = 32) |
| Keys never in logs | Implied | **Partial** | Partial | Log statements exist but don't log key values |
| X25519 for key exchange | Yes (SECURITY.md) | Yes | Yes | `X25519KeyManager.kt:132-188` |
| Ed25519 for signatures | Yes (SECURITY.md) | Yes | Yes | `KeyManager.kt:60-85` |

**Legend:**
- Designed: Yes = explicitly in docs, Partial = implied
- Implemented: Yes = code exists, NO = missing, Partial = incomplete
- Functional: Yes = verified working, N/A = not applicable

---

## Key Storage Verification Results

### Expected (per SECURITY.md):
```kotlin
KeyGenParameterSpec.Builder(...)
    .setIsStrongBoxBacked(true)  // MUST be present
    .setUserAuthenticationRequired(...)
    .setKeySize(256)
```

### Actual Implementation (`SecureKeyStorage.kt:175-201`):
```kotlin
val spec = KeyGenParameterSpec.Builder(
    MASTER_KEY_ALIAS,
    KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
)
    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
    .setKeySize(256)
    .setUserAuthenticationRequired(false)
    .build()
```

**CRITICAL FINDING:** `setIsStrongBoxBacked(true)` is **NOT called**. The Android Keystore key is hardware-backed (TEE) but NOT StrongBox-backed.

### Key Storage Architecture (Actual):

```
User Password
      |
      v (Argon2id - 19MB, 3 iterations)
Master Key (32 bytes, IN-MEMORY ONLY)
      |
      +---> Wraps X25519 private key (stored wrapped in SharedPreferences)
      +---> Wraps Ed25519 private key (stored wrapped in SharedPreferences)
      +---> Wraps video keys (stored wrapped in SharedPreferences)

[FALLBACK MODE - when master key not available]
Android Keystore AES key (TEE-backed, not StrongBox)
      |
      +---> Wraps video keys (legacy mode)
```

### Red Flags Found:

| Red Flag | Found? | Location | Severity |
|----------|--------|----------|----------|
| Keys in SharedPreferences | YES | `SecureKeyStorage.kt:57-59` | Medium - but wrapped |
| Keys in SQLite | No | N/A | N/A |
| Keys as String instead of ByteArray | No | Properly uses ByteArray | OK |
| Missing setIsStrongBoxBacked | YES | `SecureKeyStorage.kt:182-191` | High - doc mismatch |
| Keys logged to Logcat | No | Log statements don't log key values | OK |
| Keys in crash reports | Unknown | Not verified | Needs manual test |

---

## Cryptographic Correctness Table

| Check | Expected | Actual | OK? |
|-------|----------|--------|-----|
| AES key size | 256 bits | 32 bytes (`KeyManager.kt:30`) | Yes |
| GCM nonce size | 96 bits (12 bytes) | 12 bytes (`ChunkEncryptor.kt:43`, `KeyManager.kt:31`) | Yes |
| GCM tag size | 128 bits (16 bytes) | 128 bits (`ChunkEncryptor.kt:42`, `MasterKeyManager.kt:45`) | Yes |
| Nonce generation | SecureRandom, never reused | SecureRandom per chunk (`KeyManager.kt:133-138`) | Yes |
| HKDF salt | Present and random | NULL salt used (`KeyManager.kt:127`) | Partial* |
| Argon2 memory | >=64MB recommended | 19MB (`MasterKeyManager.kt:38`) | Partial** |
| Argon2 iterations | >=3 recommended | 3 (`MasterKeyManager.kt:39`) | Yes |
| Argon2 parallelism | - | 1 (`MasterKeyManager.kt:40`) | Yes |
| Argon2 salt | 16 bytes | 16 bytes (`MasterKeyManager.kt:42`) | Yes |

*HKDF with NULL salt: RFC 5869 allows this, but a random salt would be stronger. The IKM (video key) is already random, so this is acceptable.

**Argon2 memory at 19MB: The code comments cite "OWASP 2024 recommendations" for mobile devices. This is a reasonable tradeoff for mobile battery/memory constraints, but lower than the 64MB often recommended for server-side.

---

## Detailed Findings

### 1. Master Key Generation & Storage

**Location:** `MasterKeyManager.kt`

**Implementation:**
- Password derived to 32-byte master key via Argon2id (lines 66-93)
- Parameters: 19MB memory, 3 iterations, parallelism 1, 16-byte salt
- Master key held **only in memory** (`masterKey: ByteArray?`, line 51)
- Master key cleared on logout via `clearMasterKey()` (lines 236-240)

**Good:**
- Argon2id is the correct algorithm (memory-hard, GPU-resistant)
- Master key is never persisted to disk
- Key zeroing implemented (`masterKey?.fill(0)`)
- CharArray password accepted to enable memory zeroing

**Gap:**
- The `masterKey` variable is stored in a class field, which could be swapped to disk under memory pressure. Consider using `SealedObject` or similar to protect from cold boot attacks.

### 2. Per-Video Key Generation

**Location:** `KeyManager.kt:49-54`

**Implementation:**
```kotlin
fun generateVideoKey(): ByteArray {
    videoKey = ByteArray(KEY_SIZE_BYTES).also {
        secureRandom.nextBytes(it)
    }
    return videoKey!!
}
```

**Good:**
- Uses `SecureRandom` for key generation
- 32-byte (256-bit) key size is correct for AES-256
- Key is random per recording (not derived)

**Storage:** Video keys are wrapped with master key and stored in SharedPreferences via `SecureKeyStorage.kt:73-107`. The wrapped format is `"mk:" + Base64(nonce || ciphertext || tag)` when master key is available.

### 3. Per-Chunk Key Derivation

**Location:** `KeyManager.kt:120-128`

**Implementation:**
```kotlin
fun deriveChunkKey(chunkIndex: Int): ByteArray {
    val masterKey = videoKey ?: throw IllegalStateException("Video key not set")
    val info = "$HKDF_INFO_PREFIX$chunkIndex".toByteArray(Charsets.UTF_8)
    return hkdf(masterKey, null, info, KEY_SIZE_BYTES)
}
```

**HKDF Implementation:** Full RFC 5869 compliant (lines 214-257):
- Extract step: HMAC-SHA256(salt, IKM) -> PRK
- Expand step: HMAC-SHA256(PRK, T || info || counter)
- Salt is NULL (allowed by RFC 5869, uses zero-filled array)
- Info = "witness-chunk-{index}" for domain separation

**Good:**
- Deterministic: same video key + chunk index = same chunk key
- Each chunk gets a unique key (different info string)
- RFC 5869 compliant implementation

**Matches Design:** Yes - tech-spec section 4.3 specifies "Chunk Key = HKDF(Video Key, chunk_index)"

### 4. Key Retrieval for Encryption

**Flow traced in `RecordingSession.kt:714-803`:**

1. `processCompletedSegment()` called when segment complete (line 715)
2. `chunkEncryptor.encryptChunkWithProvenance()` called (line 734)
3. Inside `ChunkEncryptor.kt:67-170`:
   - `keyManager.deriveChunkKey(chunkIndex)` derives the chunk key (line 79)
   - Key stored in `chunkKey` variable (line 79)
   - Used to create `SecretKeySpec` for AES encryption (line 80)
   - Key **cleared after use** with `chunkKey.fill(0)` (line 158)

**Good:**
- Key lifetime is minimized - derived when needed, zeroed after use
- No logging of key values (only timing: line 152-155)

### 5. Key Retrieval for Decryption

**Flow traced in `ChunkEncryptor.kt:191-339`:**

1. `decryptChunkWithProvenance()` receives chunkIndex
2. `keyManager.deriveChunkKey(chunkIndex)` derives the chunk key (line 194)
3. Used to create `SecretKeySpec` for decryption (line 195)
4. Key **cleared after use** with `chunkKey.fill(0)` (line 322)

**Same security properties as encryption flow.**

### 6. Key Backup & Recovery

**Implementation:** `RecoveryKeyManager.kt`

**Flow:**
1. On signup: Generate 256-bit random recovery key (line 47-48)
2. Display to user as Base58 string (~44 chars) (line 51)
3. Hash with SHA-256, send hash to server (line 54)
4. Master key can be wrapped with recovery key (lines 202-223)
5. On recovery: unwrap master key using recovery key (lines 234-264)

**What's Backed Up:**
- Recovery key (32 bytes) -> user responsibility (not our server)
- Wrapped master key (nonce + ciphertext) -> can be stored on server
- Wrapped private keys (X25519, Ed25519) -> stored on server per `UserKeyManager.kt`

**If Device Lost:** Keys CAN be recovered if:
1. User has their recovery key
2. Wrapped master key was uploaded to server (or stored elsewhere)
3. Wrapped private keys were uploaded to server

---

## Security Edge Cases

| Edge Case | Handled? | Evidence |
|-----------|----------|----------|
| StrongBox unavailable | Yes (fallback to TEE Keystore) | `SecureKeyStorage.kt:175-201` - no StrongBox requested |
| User clears app data | Partial | Keystore keys orphaned, SharedPrefs cleared, but wrapped keys on server still work |
| Device is rooted | No detection | No root detection code found |
| Key retrieval fails | Yes | Graceful null/false returns throughout |
| Multiple videos simultaneously | Yes | Each `RecordingSession` has its own `KeyManager` instance |

### StrongBox Fallback Analysis

The code does NOT request StrongBox, so it's always using software Keystore or TEE Keystore (depending on device). There's no fallback logic because StrongBox was never requested.

**Recommendation:** Either:
1. Add `setIsStrongBoxBacked(true)` with try/catch fallback for older devices
2. Update documentation to accurately describe the current implementation

---

## Cross-Flow Key Usage Map

| Key Type | Generated At | Stored Where | Used By (Encryption) | Used By (Decryption) |
|----------|--------------|--------------|---------------------|---------------------|
| Master Key | Login (derived from password) | Memory only | `SecureKeyStorage` wrapping, `SessionKeyHolder` | `SecureKeyStorage` unwrapping |
| Video Key | `RecordingSession.initialize()` | SharedPrefs (wrapped) via `SecureKeyStorage` | `ChunkEncryptor` (via HKDF) | `ChunkEncryptor` (via HKDF) |
| Chunk Key | Derived per chunk | Never stored (derived on demand) | `ChunkEncryptor.encryptChunkWithProvenance()` | `ChunkEncryptor.decryptChunkWithProvenance()` |
| X25519 Private | Signup | SharedPrefs (wrapped) + Server | `X25519KeyManager.wrapKey()` for contacts | `X25519KeyManager.unwrapKey()` |
| Ed25519 Private | Signup | SharedPrefs (wrapped) + Server | `UserKeyManager.sign()` for chunks | N/A (signing only) |

---

## Missing Verification Steps

| Gap Identified | Proposed Verification | Priority |
|----------------|----------------------|----------|
| No nonce reuse check | Add test verifying all nonces unique in a session | Medium |
| No key zeroing verification | Add test that ByteArray.fill(0) was called | High |
| No StrongBox implementation | Either implement or update docs | High |
| Memory protection | Verify keys not swapped to disk under pressure | Medium |
| Crash report exclusion | Verify ProGuard/R8 excludes key classes from stack traces | Medium |
| Key logging audit | Automated scan for Log.* with key/secret in message | Low |

---

## Log Statement Analysis

Reviewed all log statements in crypto package. **No key values are logged**, only:
- Timing information ("Master key derived in Xms")
- Success/failure status ("Generated new X25519 key pair")
- Error messages without key data ("Wrapped key too short")

Example safe log (MasterKeyManager.kt:90):
```kotlin
Log.i(TAG, "Master key derived in ${derivationTimeMs}ms")
```

---

## Recommendations

### Critical (Must Fix)

1. **Documentation Mismatch:** SECURITY.md claims "Device private key: Secure Enclave / StrongBox (non-extractable)". The actual implementation uses software encryption with Android Keystore as fallback. Either:
   - Implement `setIsStrongBoxBacked(true)` with proper fallback
   - OR update documentation to accurately describe the password-derived master key model

### High Priority

2. **Add StrongBox support for devices that have it:**
   ```kotlin
   try {
       KeyGenParameterSpec.Builder(...)
           .setIsStrongBoxBacked(true)
           .build()
   } catch (e: StrongBoxUnavailableException) {
       // Fall back to TEE Keystore
   }
   ```

3. **Key zeroing verification:** Add instrumented tests that verify `fill(0)` is called on sensitive ByteArrays.

### Medium Priority

4. **HKDF salt:** Consider adding a random salt stored with the video key, rather than using NULL salt.

5. **Memory protection:** Consider using `SealedObject` or JNI-based secure memory to protect master key from cold boot attacks.

6. **Argon2 parameters:** Consider increasing memory to 32MB+ when device has sufficient RAM (detect dynamically).

### Low Priority

7. **Root detection:** Add SafetyNet/Play Integrity attestation to detect compromised devices.

8. **Nonce tracking:** Add runtime assertion that nonces are never reused within a video.

---

## Conclusion

The cryptographic implementation is sound - correct algorithms, proper parameters, good key hygiene (zeroing, short lifetimes). The primary issue is a **documentation vs. implementation mismatch** regarding hardware-backed key storage. The current implementation provides good security through the password-derived master key model, but the security claims in documentation about StrongBox/Secure Enclave are not accurate.

**Verification Status:** Implementation is functional and cryptographically correct. Documentation needs update OR implementation needs StrongBox support.
