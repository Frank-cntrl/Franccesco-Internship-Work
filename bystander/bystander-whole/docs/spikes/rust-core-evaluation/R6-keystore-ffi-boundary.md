# R6: Hardware Keystore / Secure Enclave → Rust FFI Boundary

**Researched:** 2026-02-10
**Status:** COMPLETE
**Informs:** DQ1 (what goes in Rust vs native), DQ5 (key material lifecycle), SQ6 (hardware Ed25519 → Rust pipeline)

---

## Executive Summary

X25519 key agreement is NOT available in Android Keystore on API 31 (requires API 33 / KeyMint HAL v2), and iOS Secure Enclave only supports P-256 (not X25519 at all). This means X25519 key agreement happens in **software Rust on both platforms**, not hardware. The FFI boundary is dramatically simpler than originally assumed: only Ed25519 signatures (non-secret, 64 bytes) cross the FFI boundary on the hot path. The library key at login is the one sensitive FFI crossing, and it is one-time with brief exposure. Signal sidesteps this same problem entirely by using software keys in Rust and relegating hardware Keystore to database key encryption only.

The recommended pattern is "native drives, Rust processes" -- native code handles hardware operations (Keystore signing, Secure Enclave ops) and passes non-secret results to Rust. HKDF and all key derivation happen in Rust for consistency (one implementation, one audit). Memory implications at the FFI boundary are manageable: a minimum of 2 copies when bytes cross (one native, one Rust), with the Rust copy zeroable via `Zeroizing` and the Android GC copy not reliably zeroable.

**Assessment: Workable with care. Simpler than originally assumed because secrets don't cross FFI on the hot path.**

---

## 1. X25519 Hardware Availability

### Android Keystore: NOT Available on API 31

X25519 key agreement is not supported in Android Keystore at API 31 (our minimum target). The `KeyProperties.KEY_ALGORITHM_X25519` constant was added in **API 33** (Android 13), tied to the KeyMint HAL v2 specification.

- **API 31 (Android 12):** Keystore supports `EC` (P-256, P-384, P-521), `RSA`, `AES`, `HMAC`. No Curve25519 variants.
- **API 33 (Android 13):** Adds `X25519` (key agreement) and `Ed25519` (signing) via KeyMint HAL v2.
- Even on API 33+, hardware support depends on the device's KeyMint implementation version. Not all API 33 devices ship KeyMint v2.

Source: [Android Keystore Key Properties documentation](https://developer.android.com/reference/android/security/keystore/KeyProperties)

### iOS Secure Enclave: P-256 Only

The Secure Enclave exclusively supports P-256 (secp256r1) for key agreement and signing. There is no X25519 or Ed25519 support in hardware.

- `SecureEnclave.P256.KeyAgreement.PrivateKey` is the only key agreement type available.
- Apple's CryptoKit provides `Curve25519.KeyAgreement` in software, but it runs **outside** the Secure Enclave.
- `SharedSecret` from CryptoKit key agreement is an opaque type that can be used with HKDF but cannot be directly inspected or exported as raw bytes without going through `withUnsafeBytes` or `SymmetricKey` derivation.

Source: [Apple CryptoKit SharedSecret documentation](https://developer.apple.com/documentation/cryptokit/sharedsecret), [Secure Enclave documentation](https://developer.apple.com/documentation/security/certificate_key_and_trust_services/keys/protecting_keys_with_the_secure_enclave)

### Implication for Witness

X25519 key agreement must happen in **software Rust** on both platforms. This is not a limitation -- it is actually a simplification. Key agreement secrets never need to cross the FFI boundary at all. The Rust vault generates X25519 key pairs, performs key agreement, and derives AES keys via HKDF, all without any secret material leaving Rust memory.

---

## 2. What Actually Crosses the FFI Boundary

### Hot Path (Every Video Chunk)

On the recording hot path, the FFI boundary carries **only non-secret data**:

| Direction | Data | Size | Secret? |
|-----------|------|------|---------|
| Native → Rust | Raw video chunk bytes | ~500KB-2MB | No |
| Native → Rust | Ed25519 signature (from hardware Keystore) | 64 bytes | No |
| Native → Rust | Provenance metadata (GPS, timestamp, device ID) | ~200 bytes | No |
| Rust → Native | Encrypted chunk | ~500KB-2MB + overhead | No |

Ed25519 signatures are public-verifiable artifacts. They are not secret material. The signature is produced by the hardware Keystore natively, then passed to Rust for packaging into the encrypted evidence chunk.

### One-Time Path (Login / Session Setup)

The library key at login is the **one sensitive FFI crossing**:

1. User enters password on native side
2. Native sends password to server for Argon2id verification
3. Server returns encrypted library key blob
4. Native decrypts the blob (using password-derived key or recovery code)
5. Native passes the decrypted library key bytes to the Rust vault via UniFFI
6. Rust vault stores it in `Zeroizing<Vec<u8>>` and immediately derives session keys
7. Native side best-effort zeros its copy (`Arrays.fill(0)` on Android, `resetBytes` on iOS)

**Exposure window:** The library key exists in GC-managed (Android) or ARC-managed (iOS) memory for the duration of one function call -- typically milliseconds. The Rust copy is zeroable. The native copy is subject to GC behavior on Android (see R8 findings for details).

This is the same exposure window that Signal accepts for key material crossing their JNI bridge.

### Never Crosses

| Material | Why It Stays in Rust |
|----------|---------------------|
| X25519 private keys | Generated and used entirely in Rust |
| X25519 shared secrets | Key agreement happens in Rust |
| HKDF-derived AES keys | Derived in Rust from shared secrets |
| Session encryption keys | Derived in Rust, used in Rust |
| Per-contact wrapping keys | Derived in Rust via X25519 + HKDF |

---

## 3. Signal's Approach

### Signal Sidesteps Hardware Keystore for Crypto Keys Entirely

Signal's libsignal-client uses **software keys in Rust** for all Signal Protocol cryptographic operations (identity keys, pre-keys, signed pre-keys, sender keys). Hardware Keystore is used only for a narrow purpose: encrypting the local SQLite database key.

From Signal-Android's `KeyStoreHelper.java`:
- A hardware-backed AES key is generated in Android Keystore
- This key encrypts/decrypts the SQLite database encryption key
- All Signal Protocol keys (X25519, Ed25519) are software keys managed in Rust

This means Signal never faces the "hardware key agreement result crossing FFI" problem. Their architecture avoids it entirely by keeping all crypto operations in software Rust.

Source: [Signal-Android KeyStoreHelper.java](https://github.com/signalapp/Signal-Android/blob/main/app/src/main/java/org/thoughtcrime/securesms/crypto/KeyStoreHelper.java), [libsignal repository](https://github.com/signalapp/libsignal)

### Relevance to Witness

Witness uses hardware Ed25519 for evidence signing (D3), which Signal does not need. But the principle holds: hardware ops stay native, results (non-secret signatures) pass to Rust. Software crypto (X25519, HKDF, AES-GCM) stays entirely in Rust.

---

## 4. Recommended FFI Pattern: "Native Drives, Rust Processes"

### Pattern Description

Native code is the orchestrator. It handles camera, sensors, hardware Keystore, and UI. When it has data ready for crypto processing, it calls into Rust with a single FFI call. Rust does all the crypto work and returns the result.

```
Native (orchestrator):
  1. Capture video chunk
  2. Get GPS fix + timestamp
  3. Sign chunk hash with hardware Ed25519 → signature bytes
  4. Call: vault.process_chunk(chunk_bytes, signature, provenance)
       ↓ (one FFI call, non-secret data only)
  5. Receive: encrypted_chunk bytes
  6. Queue for upload

Rust vault (processor):
  - Receives plaintext bytes + signature + metadata
  - Packages into evidence format
  - Encrypts with AES-256-GCM using session key (already in vault)
  - Returns encrypted bytes
  - Key material never leaves
```

### HKDF in Rust

HKDF should happen in Rust, not native, for two reasons:

1. **One implementation, one audit.** If HKDF runs natively, there are two implementations (Android JCA + iOS CryptoKit) that must produce identical output. With Rust, there is one implementation that is verified once.
2. **Key material stays in Rust.** HKDF input (shared secret) and output (derived key) are both secret. If HKDF runs in Rust, neither ever leaves Rust memory.

---

## 5. Memory Implications at the FFI Boundary

### Minimum 2 Copies Per FFI Crossing

When bytes cross the UniFFI boundary, at minimum two copies exist:

1. **Native-side copy:** The Kotlin `ByteArray` or Swift `Data` that holds the bytes before/after the call.
2. **Rust-side copy:** The `Vec<u8>` that UniFFI materializes from the RustBuffer.

These are independent memory allocations. The Rust copy is fully zeroable via `Zeroizing<Vec<u8>>`. The Android GC copy is **not reliably zeroable** -- `Arrays.fill(byteArray, 0)` zeros the current location but cannot zero previous GC-relocated copies (see R8 findings for full analysis).

### Vault Pattern Eliminates Most Secret Crossings

The vault pattern (opaque handles via UniFFI `Arc<T>`) eliminates most secret material from crossing the FFI boundary entirely. Native code holds a `u64` handle to the Rust-side vault object. Method calls on the handle pass through UniFFI without exposing the vault's internal key material.

The only secret that must cross is the library key at login (Section 2). For the hot path, all data crossing the boundary is non-secret (video chunks, signatures, encrypted output).

### Impact Assessment

For non-secret data (video chunks, signatures): the 2-copy overhead is irrelevant. No zeroing needed.

For the library key (one-time): millisecond exposure window. Rust copy zeroed immediately after HKDF derivation. Native copy best-effort zeroed. Same model Signal uses. Acceptable.

---

## 6. Assessment

**Workable with care. Simpler than originally assumed.**

The original concern was that hardware Keystore shared secrets would need to cross the FFI boundary on every key agreement operation. Research shows this is not the case:

- X25519 is not available in hardware on our target platforms (API 31 + iOS Secure Enclave)
- X25519 key agreement happens entirely in software Rust
- Only Ed25519 signatures (non-secret) cross FFI on the hot path
- The library key at login is the sole sensitive crossing, and it is one-time with brief exposure

This dramatically simplifies the FFI boundary design and reduces the security surface area at the Rust/native interface.

---

## 7. Sources

### Android Keystore
- [Android Keystore KeyProperties](https://developer.android.com/reference/android/security/keystore/KeyProperties) -- X25519 requires API 33
- [Android Keystore features by API level](https://developer.android.com/privacy-and-security/keystore#SupportedKeyPairGenerators) -- comprehensive feature matrix

### iOS Secure Enclave
- [Apple CryptoKit SharedSecret](https://developer.apple.com/documentation/cryptokit/sharedsecret) -- opaque type, P-256 only in Secure Enclave
- [Apple Secure Enclave documentation](https://developer.apple.com/documentation/security/certificate_key_and_trust_services/keys/protecting_keys_with_the_secure_enclave) -- P-256 exclusively

### Signal Architecture
- [Signal-Android KeyStoreHelper.java](https://github.com/signalapp/Signal-Android/blob/main/app/src/main/java/org/thoughtcrime/securesms/crypto/KeyStoreHelper.java) -- hardware Keystore for DB key only
- [libsignal repository](https://github.com/signalapp/libsignal) -- all protocol crypto in software Rust

### FFI and Memory
- [UniFFI documentation](https://mozilla.github.io/uniffi-rs/) -- opaque handle pattern, RustBuffer lifecycle
- [zeroize crate](https://docs.rs/zeroize/latest/zeroize/) -- `Zeroizing<T>` wrapper for Drop-based zeroing
- [secrecy crate](https://docs.rs/secrecy/latest/secrecy/) -- `SecretVec<u8>` for secret-typed wrappers
- [Secure Enclave + rustls presentation (2025)](https://jbp.io/2025/01/15/rustls-secure-enclave.html) -- Rust FFI patterns with hardware security modules

### Background
- ["Rewrite it in Rust" Considered Harmful (paper)](https://arxiv.org/abs/2204.09095) -- FFI boundary memory safety considerations
