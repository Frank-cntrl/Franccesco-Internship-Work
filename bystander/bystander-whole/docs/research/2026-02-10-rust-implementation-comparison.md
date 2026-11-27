# Rust Crypto Core: Industry Comparison

**Date:** 2026-02-10
**Status:** Research complete
**Purpose:** Evaluate whether Witness's Rust crypto core implementation aligns with industry practice used by Signal, 1Password, Bitwarden, Mozilla (application-services), and other high-trust apps.

---

## Executive Summary

Witness's proposed architecture is **well-aligned with industry practice** across all eight comparison areas. The design follows patterns validated by Signal (libsignal), 1Password (Rust core), Bitwarden (sdk-internal), and Mozilla (application-services). There are no fundamental architectural gaps that would require a redesign.

There are three areas where targeted hardening would strengthen the implementation beyond the current plan:

1. **Zeroization** -- Adding `zeroizing-alloc` (1Password's custom allocator) or equivalent global allocator hardening would close the gap between Witness's per-field zeroization and 1Password's defense-in-depth approach.
2. **Testing** -- The plan should explicitly include fuzzing (`cargo-fuzz`) and cross-platform test vector generation as first-class testing requirements, not afterthoughts.
3. **HKDF salt usage** -- The current plan uses `salt=none` for chunk key derivation. Industry practice strongly favors explicit salt values.

None of these are blockers. All are addressable during Phase 1 implementation without design changes.

---

## 1. Key Derivation Strategy

### Our Approach

Witness uses HKDF-SHA256 to derive per-chunk keys from a video key (itself derived from the library key):

```
Chunk key = HKDF-SHA256(video_key, salt=none, info="witness-chunk-{index}")
```

The library key (32 bytes, 256-bit) is the root of the key hierarchy. Per-video keys are derived from it, and per-chunk keys are derived from video keys. X25519 ECDH is used for key exchange in sharing, with the shared secret fed through HKDF to derive wrapping keys.

### Industry Practice

**Signal (Double Ratchet):** Signal's key derivation is the most sophisticated in this comparison. The [Double Ratchet specification](https://signal.org/docs/specifications/doubleratchet/) uses two layers of KDF:
- `KDF_RK(rk, dh_out)`: Root key ratchet, implemented as HKDF-SHA256 with `rk` as salt, DH output as IKM, and application-specific info. Outputs 64 bytes (new root key + chain key).
- `KDF_CK(ck)`: Chain key ratchet, implemented as HMAC-SHA256 with `ck` as key and constants (0x01 for message key, 0x02 for next chain key).

Signal derives a unique key per message with forward secrecy -- compromising a message key does not reveal past or future keys. This is significantly more complex than Witness needs because Signal handles two-way asynchronous messaging with post-compromise security.

**1Password:** Uses a [multi-layer key hierarchy](https://1password.com/files/1password-white-paper.pdf):
- Master password + Secret Key (128-bit) combined via PBKDF2-HMAC-SHA256 (650,000 iterations) + HKDF
- HKDF stretches salt with email address
- Derives two independent keys: Account Unlock Key (AUK) for decryption and SRP-x for authentication
- Vault keys are AES-256-GCM encrypted, wrapped to user's public key (RSA-OAEP)
- Per-item keys are generated randomly and encrypted with the vault key

1Password uses HKDF extensively but for different purposes -- stretching and domain separation, not per-item derivation.

**Bitwarden:** Uses [PBKDF2 or Argon2id](https://bitwarden.com/help/kdf-algorithms/) for master key derivation:
- Master password + email salt -> PBKDF2-HMAC-SHA256 (600,000 iterations) or Argon2id -> Master Key (256-bit)
- Master Key -> HKDF-SHA256 -> Stretched Master Key (512-bit)
- Stretched Master Key decrypts a Protected Symmetric Key
- The Symmetric Key encrypts all vault data with AES-CBC-256 + HMAC-SHA256

Bitwarden's Rust SDK (`bitwarden_crypto`) implements both KDF paths and uses HKDF for key stretching.

### Assessment

**Aligned, with one minor concern.** Witness's use of HKDF-SHA256 for per-chunk key derivation follows the same primitive used by Signal, 1Password, and Bitwarden. The pattern of deriving unique per-chunk keys from a parent key via HKDF with distinct `info` strings is standard practice.

**Concern: `salt=none` in HKDF.** The tech plan specifies `HKDF(library_key, salt=none, info="witness-chunk-{index}")`. HKDF with `salt=none` uses a zero-filled salt internally. Signal's specification explicitly uses the root key as salt. 1Password's HKDF calls use email-derived salts. While `salt=none` is cryptographically valid when the IKM has sufficient entropy (Witness's library key is 256-bit random), using an explicit salt is a defense-in-depth measure that prevents confusion about key derivation inputs.

**Note on forward secrecy:** Witness does not provide forward secrecy for stored evidence -- this is the correct design choice. Evidence preservation apps need retroactive access to all recordings via the library key. Forward secrecy would mean losing access to earlier recordings if any key in the chain were lost. Signal's ratcheting is designed for ephemeral messaging, not persistent storage.

### Recommendation

**Keep the overall approach.** HKDF-SHA256 with per-chunk `info` strings is correct. Make two changes:

1. Use an explicit salt for chunk key derivation: `HKDF(video_key, salt=video_id_bytes, info="witness-chunk-{index}")`. The video ID is unique per recording and provides additional domain separation.
2. Document explicitly why forward secrecy is not used (evidence preservation requires retroactive access).

---

## 2. Zeroization / Memory Safety

### Our Approach

Witness uses the `zeroize` crate with `Zeroizing<Vec<u8>>` wrappers for all key material inside the `CryptoVault`. The vault implements `Drop` to zero all fields. The vault pattern ensures key material never crosses the FFI boundary (except library key at login, once). Native-side copies of the library key at injection are best-effort zeroed (`Arrays.fill` on Android).

### Industry Practice

**Signal (libsignal):** Uses the vault/opaque handle pattern. [Key material stays in Rust](https://github.com/signalapp/libsignal), with JNI/Swift bridges exposing only handles. Signal's `signal-crypto` crate uses RustCrypto's `zeroize` for internal key material. Signal does NOT use `ring` for this purpose -- their R8 research confirmed that [ring does not zero on drop](https://github.com/briansmith/ring/issues/566) (maintainer declined). Signal's architecture prevents key material from entering managed (GC'd) memory whenever possible.

**1Password:** Goes further than any other app in this space. 1Password uses:
- The `zeroize` crate for per-field zeroing (same as Witness)
- [`zeroizing-alloc`](https://github.com/1Password/zeroizing-alloc) -- a custom global allocator that zeros ALL heap allocations on free, regardless of whether the programmer remembered to use `Zeroizing<>`. This is defense-in-depth against developer mistakes.
- Their Rust core "destroys sensitive information in memory as soon as possible -- decrypted items are disposed whenever 1Password locks, and account passwords and decryption keys are disposed of as soon as unlocking is complete" ([Rust in Production podcast](https://corrode.dev/podcast/s04e06-1password/)).

**Bitwarden:** Uses the `zeroize` crate within `bitwarden_crypto`. Their `PasswordProtectedKeyEnvelope` and related types implement `Zeroize`. No evidence of a custom allocator like 1Password's.

**Additional hardening (industry-wide):**
- `mlock()`: Prevents key material pages from being swapped to disk. Used by some C/C++ crypto implementations (libsodium). Rust's `memsecurity` crate provides this. Not commonly used in the Rust mobile ecosystem because mobile OSes generally don't swap app memory.
- Guard pages: Memory pages that segfault on access, placed around sensitive allocations. Available via the `secrets` crate. Not used by Signal or 1Password in their Rust code -- overhead is too high for per-key granularity.
- Canary values: Sentinel values adjacent to sensitive data that detect overwrites. Not used by any of the reference implementations.

### Assessment

**Aligned with Signal and Bitwarden. Behind 1Password.** The `zeroize` crate with `Zeroizing<Vec<u8>>` is the standard approach used by Signal and Bitwarden. The vault pattern (opaque handles, key material stays in Rust) matches Signal's architecture exactly.

1Password's `zeroizing-alloc` represents a higher security bar -- it catches cases where a developer forgets to wrap a key in `Zeroizing<>`. For a solo developer + AI agent workflow, this kind of safety net is particularly valuable since neither agent-generated nor human-written code is guaranteed to use `Zeroizing<>` consistently.

The GC limitation on Android/JVM is a known, shared problem across all these apps. Signal, 1Password, and Bitwarden all face the same issue: bytes that cross into managed memory cannot be reliably zeroed. The vault pattern is the industry-standard mitigation.

### Recommendation

**Keep the current approach for M1.** `Zeroizing<Vec<u8>>` + vault pattern matches Signal's production implementation.

**Add `zeroizing-alloc` before beta.** This is a one-line change (replace the global allocator) that provides defense-in-depth against developer mistakes. 1Password built and open-sourced this crate specifically for this purpose. The performance impact is documented as minimal. This is especially important for a project where AI agents write crypto code -- catching missed `Zeroizing<>` wrappers automatically is worth the minimal overhead.

---

## 3. UniFFI Usage Patterns

### Our Approach

Witness exposes `CryptoVault` as an opaque UniFFI object. Kotlin/Swift hold only a handle. The interface is defined via a `.udl` file. A single `process_chunk()` call per video chunk minimizes FFI boundary crossings. Typed provenance structs cross the boundary as UniFFI records.

### Industry Practice

**Mozilla (application-services):** Mozilla created UniFFI and is its [primary user and maintainer](https://github.com/mozilla/uniffi-rs). Their application-services project uses UniFFI to expose browser storage and sync functionality from Rust to Kotlin and Swift. Patterns:
- Opaque objects via `Arc<T>` for stateful Rust types
- Records (structs) for data transfer objects
- Enums for error types
- Callback interfaces for async patterns
- Mozilla's pattern is the canonical UniFFI usage -- their documentation IS the reference implementation

**Bitwarden (sdk-internal):** Uses UniFFI for mobile bindings. [Architecture documentation](https://contributing.bitwarden.com/architecture/sdk/) confirms the SDK "owns everything up to the presentational layers" including "API calls, data models, encryption, and business logic." Their error handling uses `#[derive(uniffi::Error)]` with transparent error wrapping:
```rust
#[derive(uniffi::Error, thiserror::Error, Debug)]
pub enum BitwardenError {
    #[error(transparent)]
    Api(#[from] bitwarden_core::ApiError),
    // ... per-crate error variants
}
```

**Signal (libsignal):** Signal does NOT use UniFFI. They use [custom bridge macros](https://github.com/signalapp/libsignal) that predate UniFFI (libsignal's Rust FFI was built before UniFFI existed). Their bridge layer generates JNI (Java) and Swift bindings via proc macros (`libsignal_bridge_macros`). This is more complex to maintain but gives Signal complete control over the FFI layer. Signal's approach is not recommended for new projects -- UniFFI is the modern standard.

**Element/Matrix (matrix-rust-sdk):** Uses UniFFI with the same opaque handle pattern. Ships in production on both iOS and Android for E2E encrypted messaging.

**Known UniFFI pitfalls:**
- JNA on Android copies entire byte arrays across the boundary (no zero-copy). For 2MB video chunks, this means ~2MB of allocation + copy per FFI call. Witness's spike measured this at 0.2% of the pipeline budget -- negligible but worth documenting.
- Android JNA stability issues exist ([UniFFI #2752, #2672](https://github.com/mozilla/uniffi-rs)). These are being addressed. Fallback: UniFFI + manual JNI can coexist for hot paths.
- Swift generated bindings need proper module naming in xcframework setup. Documented gotcha.

### Assessment

**Aligned with Mozilla and Bitwarden. More modern than Signal.** The opaque vault pattern, `.udl` interface definition, and typed record crossing are standard UniFFI patterns. The single `process_chunk()` call for minimizing FFI crossings is a smart optimization that none of the reference implementations explicitly document (they tend to have more granular APIs).

Signal's custom bridge is more mature but also more maintenance-intensive. Using UniFFI is the correct choice for a new project -- it's what Mozilla, Bitwarden, and Element all use.

### Recommendation

**Keep as-is.** The design follows established UniFFI patterns. Two additions:

1. Monitor UniFFI JNA stability issues (#2752, #2672) and be prepared to use manual JNI for the `process_chunk()` hot path if JNA proves unreliable.
2. Consider proc-macro-based UniFFI bindings (`#[uniffi::export]`) alongside or instead of `.udl` files -- the proc-macro approach is newer but reduces the risk of the `.udl` file diverging from the Rust code.

---

## 4. Encryption Algorithm Choices

### Our Approach

| Operation | Algorithm | Library |
|-----------|-----------|---------|
| Content encryption | AES-256-GCM (96-bit nonce, 128-bit tag) | RustCrypto `aes-gcm` 0.10 |
| Key derivation | HKDF-SHA256 | RustCrypto `hkdf` 0.12 |
| Key exchange | X25519 | `x25519-dalek` 2.0 |
| Signing | Ed25519 | `ed25519-dalek` 2.2 |
| Password hashing | Argon2id (server) | `argon2-wasm-edge` |

### Industry Practice

**Signal:**
- Content encryption: AES-256-CBC + HMAC-SHA256 (historically), AES-256-GCM (in signal-crypto). Signal uses CBC+HMAC for the protocol layer and GCM for some storage/transport operations.
- Key agreement: Curve25519 (X25519)
- Signing: Ed25519
- KDF: HKDF-SHA256 + HMAC-SHA256
- Library: RustCrypto crates (`aes`, `ghash`, `hkdf`, `hmac`, `sha2`). Signal has a [commit explicitly titled "Use more RustCrypto"](https://github.com/signalapp/libsignal/commit/b00c2e3847e3e55bf2f8e65fc5aae1fc959561ab). They chose RustCrypto over `ring` because: (a) pure Rust with no C/ASM dependencies simplifies cross-compilation, (b) `ring`'s maintainer went on [indefinite hiatus in Feb 2025](https://github.com/briansmith/ring), (c) RustCrypto's modular crate structure allows fine-grained dependency management.

**1Password:**
- Content encryption: AES-256-GCM
- Key derivation: PBKDF2-HMAC-SHA256 (650K iterations) + HKDF for stretching
- Key exchange: RSA-OAEP (2048-bit) for vault key wrapping, SRP for authentication
- Library: Not publicly documented which Rust crypto crates. Uses WASM for browser clients.

**Bitwarden:**
- Content encryption: AES-CBC-256 + HMAC-SHA256 (Encrypt-then-MAC). Recently moving toward XChaCha20-Poly1305 for some operations.
- Key derivation: PBKDF2 or Argon2id -> HKDF-SHA256
- Library: RustCrypto crates in `bitwarden_crypto`

**RustCrypto `aes-gcm` audit status:** The crate has been [audited by NCC Group](https://lib.rs/crates/aes-gcm) (funded by MobileCoin) with no significant findings. All implementations execute in constant time on x86 (via AES-NI/CLMUL) and ARM (via Cryptography Extensions).

**`ring` vs RustCrypto:** The industry has largely moved to RustCrypto for new Rust projects. `ring`'s C/ASM dependencies create cross-compilation friction, and the maintainer hiatus creates supply chain risk. `aws-lc-rs` exists as a `ring`-API-compatible alternative backed by AWS, but introduces a C dependency (BoringSSL). RustCrypto is pure Rust end-to-end.

### Assessment

**Strongly aligned.** Witness's algorithm choices match Signal's almost exactly (AES-256-GCM, X25519, Ed25519, HKDF-SHA256, RustCrypto). The specific crate versions are current.

One notable difference: Bitwarden uses AES-CBC + HMAC (Encrypt-then-MAC) rather than AES-GCM. This is a legacy choice -- AES-GCM provides authenticated encryption in a single operation and is the modern standard. Witness's choice of AES-GCM is correct.

**No concerns about using RustCrypto.** Signal validates this choice in production at scale. The NCC Group audit of `aes-gcm` provides additional confidence. The `--cfg aes_armv8` requirement for ARM hardware AES is a known requirement that the spike already identified and documented.

### Recommendation

**Keep as-is.** Algorithm choices match Signal's production stack. RustCrypto is the right library choice -- audited, pure Rust, Signal-validated, actively maintained.

---

## 5. Build System / Cross-Compilation

### Our Approach

- Android: `cargo-ndk` for cross-compilation, custom Gradle task, copies `.so` + generated Kotlin bindings
- iOS: Compile for `aarch64-apple-ios` + `aarch64-apple-ios-sim`, package as xcframework, copy Swift bindings
- ARM hardware AES: `--cfg aes_armv8` in `.cargo/config.toml`

### Industry Practice

**Signal (libsignal):** Signal's [build system](https://github.com/signalapp/libsignal/blob/main/README.md) requires Rust nightly, Clang, libclang, CMake, Make, protoc, Python 3.9+, and git. For Android: NDK + `rustup target add` for four architectures (armeabi-v7a, arm64-v8a, x86, x86_64). Build via Gradle (`./gradlew build`). For Swift: separate README. Signal publishes pre-built `.aar` packages (`org.signal:libsignal-android`) containing native libraries for all four Android architectures. This is notably more complex than Witness needs because Signal supports 4 Android architectures and multiple server targets.

**Mozilla (application-services):** Uses a custom build system involving `cargo-ndk` for Android and shell scripts for iOS xcframework generation. This is the pattern Witness's spike validated.

**Bitwarden (sdk-internal):** Uses a [Cargo workspace](https://github.com/bitwarden/sdk-internal) with multiple crates. Produces platform bindings via UniFFI. Automated CI generates Android and iOS libraries, with [auto-generated PRs](https://contributing.bitwarden.com/getting-started/sdk/internal/) pushing updated bindings to the mobile app repositories.

**Firefox:** Mozilla's [Rust-on-Android guide](https://mozilla.github.io/firefox-browser-architecture/experiments/2017-09-21-rust-on-android.html) documents the `cargo-ndk` + Gradle pattern that Witness follows.

**`cargo xcframework` crate:** A newer tool that automates iOS xcframework creation from Rust libraries, supporting iOS, macOS, and simulators. Potentially simpler than manual shell scripts.

### Assessment

**Aligned.** The `cargo-ndk` + Gradle for Android and shell script + xcframework for iOS is the standard pattern used by Mozilla and most Rust-on-mobile projects. Signal's build is more complex because they support more targets and use a nightly Rust compiler.

Witness's approach of targeting only ARM64 (arm64-v8a for Android, aarch64 for iOS) is simpler than Signal (which includes x86/x86_64 for emulators). The spike already validated this works.

### Recommendation

**Keep as-is, with two additions:**

1. **Add x86_64 Android target** for emulator support during development. The tech plan mentions this but it should be explicit in the build configuration. Signal and Bitwarden both include emulator targets.
2. **Evaluate `cargo xcframework`** during Phase 0.2b (iOS spike) as a potential simplification over manual xcframework shell scripts. If it works, it reduces build maintenance.
3. **Automate binding distribution.** Bitwarden's pattern of auto-generating PRs when the Rust core changes is worth adopting early. It prevents the Rust bindings from drifting out of sync with the mobile apps.

---

## 6. Error Handling Across FFI

### Our Approach

The tech plan specifies an `error.rs` module with error types, but does not detail the specific error handling pattern across the UniFFI boundary. The `.udl` file will define error types exposed to Kotlin/Swift.

### Industry Practice

**Bitwarden:** Uses [`#[derive(uniffi::Error, thiserror::Error)]`](https://sdk-api-docs.bitwarden.com/src/bitwarden_uniffi/error.rs.html) with transparent error wrapping. Each internal crate's error type is mapped to a variant of a top-level `BitwardenError` enum. The `#[error(transparent)]` attribute delegates display to the wrapped error. This gives native code a structured enum to match on while preserving error messages.

```rust
#[derive(uniffi::Error, thiserror::Error, Debug)]
pub enum BitwardenError {
    #[error(transparent)]
    Crypto(#[from] bitwarden_crypto::CryptoError),
    #[error(transparent)]
    Api(#[from] bitwarden_core::ApiError),
    // ...
}
```

**Signal:** Uses custom bridge macros that convert Rust `Result` types into Java exceptions and Swift errors. Their [`libsignal_bridge_macros`](https://github.com/signalapp/libsignal) generate boilerplate for error conversion. Error types are mapped to specific exception classes on each platform (e.g., `SignalProtocolException` in Java). Signal exposes more specific error types than a generic "failed" -- callers can distinguish between decryption failures, invalid keys, expired sessions, etc.

**Mozilla/UniFFI standard:** The [UniFFI error handling guide](https://mozilla.github.io/uniffi-rs/0.27/udl/errors.html) recommends defining error enums in the `.udl` file. Errors become exceptions in Kotlin and conforming `Error` types in Swift. The `flat_error` attribute flattens nested enums for simpler foreign code.

**Key pattern across all implementations:**
- Expose specific, actionable error types (not just strings)
- Map internal Rust errors to a bounded set of FFI-visible errors
- Never expose internal implementation details (file paths, stack traces) across FFI
- Crypto errors should be generic enough to avoid oracle attacks (e.g., "decryption failed" not "padding invalid vs. tag mismatch")

### Assessment

**Gap: Not specified in detail.** The tech plan mentions `error.rs` but doesn't specify the error mapping strategy. This matters for two reasons:

1. **Security:** Crypto error messages must not leak information. A decryption function should return a single "decryption failed" error, not distinguish between "wrong key," "corrupted ciphertext," "tag mismatch," etc. Different error types for different failure modes can create a decryption oracle.
2. **Developer experience:** Native code needs enough error granularity to show appropriate UI (wrong recovery code vs. network error vs. corrupted data).

### Recommendation

**Adopt the Bitwarden pattern** with security hardening:

1. Define a top-level `WitnessError` enum with `#[derive(uniffi::Error, thiserror::Error)]`
2. Map internal errors to a bounded set of FFI-visible variants:
   - `CryptoError` -- single variant for all crypto failures (no oracle)
   - `VaultError` -- vault not initialized, vault already initialized
   - `RecoveryError` -- invalid recovery code (check digit), decryption failed
   - `InvalidInput` -- malformed arguments
   - `InternalError` -- unexpected Rust-side failure (log internally, expose generic message)
3. **Never expose different errors for different crypto failure modes** across FFI. Internally, log the specific failure for debugging. Externally, it's all `CryptoError`.

---

## 7. Audit and Testing Patterns

### Our Approach

The tech plan specifies:
- Unit tests per module (`vault_tests.rs`, `chunk_tests.rs`, `sharing_tests.rs`, `recovery_tests.rs`, `signing_tests.rs`)
- Cross-platform test vectors (`test-vectors/crypto-interop.json`)
- Round-trip tests (encrypt/decrypt, sign/verify, wrap/unwrap)
- Known test vector validation (RFC test cases, Ed25519)
- Performance benchmarks

### Industry Practice

**Signal:** Uses multiple testing layers:
- Rust unit tests (`cargo test`)
- Cross-platform integration tests (Rust, Java, Swift all run against the same test cases)
- [Fuzzing via `cargo-fuzz`](https://github.com/signalapp/libsignal) (installed as a CI tool)
- Protocol-level test vectors from the Signal specification
- Third-party security audits (multiple, though specific audit firms not always published)

**1Password:** Has undergone [multiple external audits](https://support.1password.com/security-assessments/) by firms including Cure53 and others, with annual pentest reports available through their Trust Center. Their Rust core has been in production since 1Password 8, meaning it has survived years of real-world use and continuous security scrutiny. Bug bounty program provides ongoing community testing.

**Bitwarden:** Undergoes [annual third-party audits](https://bitwarden.com/help/is-bitwarden-audited/) by Cure53 and Insight Risk Consulting. In 2024, Cure53 conducted a dedicated source code audit and penetration test of the mobile apps and SDK. Bitwarden publishes audit reports publicly.

**RustCrypto `aes-gcm`:** Audited by NCC Group (funded by MobileCoin). No significant findings. This provides transitive confidence for Witness since it depends on this crate.

**Guardian Project (ProofMode):** Uses [PGP signing of media + metadata](https://guardianproject.info/apps/org.witness.proofmode/). Not directly comparable in Rust testing, but relevant as the closest comparable app (secure camera for evidence). ProofMode's testing is less rigorous than what Witness plans.

**Common testing patterns across high-trust apps:**
1. **Known Answer Tests (KATs):** Fixed inputs -> expected outputs for every crypto operation. Ensures algorithm correctness.
2. **Cross-platform vectors:** Same test cases run on all platforms. Signal achieves this by having Rust as the single implementation -- all platforms call the same code.
3. **Fuzzing:** `cargo-fuzz` for parsing and deserialization code. Critical for anything that accepts untrusted input (chunk decryption, recovery code parsing).
4. **Property-based testing:** `proptest` crate for properties like "encrypt then decrypt always recovers original" across random inputs. Used by some crypto libraries but not consistently by app-level code.
5. **Negative testing:** Wrong keys fail, tampered data fails, expired/revoked credentials fail.

### Assessment

**Mostly aligned. Two gaps.**

1. **No fuzzing mentioned.** The tech plan doesn't mention fuzzing. Signal installs `cargo-fuzz` as standard tooling. Any code that parses untrusted input (encrypted chunks from the network, recovery code strings from user input, provenance deserialization) should be fuzzed. This is especially important because Witness processes data from potentially adversarial sources (a network attacker could send malformed encrypted chunks).

2. **Cross-platform vectors are passive.** The plan says "output matches existing test-vectors/crypto-interop.json." But since all platforms call the same Rust code, cross-platform vectors are less critical than they were when Kotlin and Rust had independent crypto implementations. The real value is regression testing after Rust library upgrades -- a version bump in `aes-gcm` should still produce identical output for fixed inputs. The vectors should be generated during Phase 1 and checked in CI.

### Recommendation

**Add three testing requirements:**

1. **Fuzzing (`cargo-fuzz`):** Add fuzz targets for `decrypt_chunk()`, `unwrap_with_recovery_code()`, and `validate_recovery_code()`. These accept untrusted input and must handle malformed data gracefully. Budget half a day during Phase 1.

2. **Property-based testing (`proptest`):** Add property tests for "encrypt then decrypt recovers original" and "different chunk indices produce different keys" across randomized inputs. Catches edge cases that fixed test vectors miss.

3. **Pre-audit preparation:** Before seeking an external audit (which should happen before beta), document all crypto parameters, key lifecycle, and data flow in a format auditors expect. The architecture spec is close but would benefit from a dedicated "audit package" document.

---

## 8. Provenance / Metadata Handling

### Our Approach

Witness serializes provenance as typed Rust structs (`ProvenanceData`) inside the encrypted payload:
```rust
struct ProvenanceData {
    session_id: String,
    chunk_index: u32,
    total: Option<u32>,
    os_timestamp: i64,
    gps_timestamp: Option<i64>,
    gps_lat: Option<f64>,
    gps_lon: Option<f64>,
    gps_accuracy: Option<f32>,
    gps_altitude: Option<f64>,
}
```

The provenance is combined with video bytes, Ed25519 signed (plaintext), then AES-256-GCM encrypted as a single blob. The signature proves the provenance was captured at recording time and has not been tampered with.

### Industry Practice

**Guardian Project (ProofMode):** The closest direct comparable. [ProofMode](https://guardianproject.info/apps/org.witness.proofmode/) signs media files with device-specific PGP keys and captures:
- GPS coordinates (lat, lon, altitude)
- Network location
- Accelerometer, magnetometer, barometric pressure, ambient light, temperature
- Timestamps
- Provenance saved as signed CSV alongside the media file

ProofMode signs the metadata separately from the media (both are PGP signed). The metadata is NOT encrypted -- it's designed for open verification. This is fundamentally different from Witness, which encrypts everything to protect the user.

**CameraV / InformaCam (Guardian Project, predecessor to ProofMode):** Captured even more sensor data, encrypted it with a user key, and bundled it alongside media. Discontinued due to complexity, but the architecture -- encrypted media + signed metadata inside a single encrypted envelope -- is directly comparable to Witness's approach.

**C2PA (Coalition for Content Provenance and Authenticity):** The [emerging industry standard](https://c2pa.org/faqs/) for content provenance. C2PA adds cryptographically signed metadata manifests to media files. Each manifest contains:
- Assertions (claims about the content -- who captured it, when, where, with what device)
- Cryptographic binding to the asset (hash of the media content)
- Certificate chain (X.509, proving signer identity)
- Timestamps

C2PA is designed for public verification, not privacy. Manifests are unencrypted and travel with the asset. C2PA does NOT address encryption -- it's orthogonal. A C2PA manifest can be signed over an encrypted blob.

**Signal:** Does not include metadata inside encrypted message payloads. Signal's threat model is different -- minimizing metadata is the goal, not preserving it. Sender identity, timestamps, and delivery receipts are handled at the protocol level with sealed sender and other privacy mechanisms. Not directly comparable.

**ProtonMail:** Encrypts email bodies but [leaves metadata (subject, sender, recipient, timestamps) unencrypted](https://proton.me/support/proton-mail-encryption-explained) due to SMTP protocol constraints. ProtonMail's approach demonstrates the tension between metadata protection and protocol compatibility -- Witness avoids this problem by controlling both ends of the pipeline.

### Assessment

**Ahead of industry practice for privacy-preserving evidence.** Witness's approach -- typed provenance structs inside a signed-then-encrypted envelope -- combines the evidence value of ProofMode/C2PA with the privacy protection of E2E encryption. No other app in this space does both.

The specific design choices are sound:
- **Sign plaintext before encryption:** Correct. ProofMode signs plaintext. C2PA signs plaintext manifests. Witness signs plaintext provenance + video, then encrypts. This means decryption reveals the signature for verification without a separate signing step.
- **Typed Rust structs (Option B from spike):** Single source of truth for provenance format. Eliminates serialization mismatches across platforms.
- **GPS at session start only:** Reasonable for stationary recording scenarios. ProofMode captures continuous GPS, but that's because it's designed for journalism, not real-time evidence preservation.

**One gap:** No sensor data in M1 provenance. ProofMode captures accelerometer, gyroscope, barometer, and ambient light. These are valuable for evidence verification (e.g., proving the phone was physically present and not a screen recording). The tech plan defers sensors to "M2 full provenance," which is acceptable for M1 but should not be forgotten.

### Recommendation

**Keep as-is for M1.** The signed-then-encrypted provenance envelope is the right architecture. No changes needed.

**For M2:**
1. Add sensor data (accelerometer, gyroscope, barometer, ambient light) to `ProvenanceData`. ProofMode's sensor set is a good reference.
2. Consider adding hardware attestation data (Android Key Attestation chain) to the provenance struct or as a session-level sidecar. This proves the signing key lived in genuine hardware.
3. Document the provenance format as a versioned schema (`v: 1` in the JSON/CBOR payload) to allow future fields without breaking old recordings.

---

## Summary Table

| Area | Our Approach | Industry Alignment | Action Needed |
|------|-------------|-------------------|---------------|
| 1. Key Derivation | HKDF-SHA256, per-chunk keys | **Aligned** (Signal, 1Password, Bitwarden all use HKDF) | Add explicit salt; document no-forward-secrecy rationale |
| 2. Zeroization | `zeroize` + vault pattern | **Aligned** with Signal/Bitwarden; **behind** 1Password | Add `zeroizing-alloc` before beta |
| 3. UniFFI Patterns | Opaque vault, `.udl`, single FFI call | **Aligned** (Mozilla, Bitwarden, Element) | Monitor JNA issues; consider proc-macro bindings |
| 4. Encryption Algorithms | AES-256-GCM, X25519, Ed25519, RustCrypto | **Strongly aligned** (Signal's exact stack) | Keep as-is |
| 5. Build System | cargo-ndk + Gradle, xcframework | **Aligned** (Mozilla, Firefox pattern) | Add x86_64 emulator target; evaluate `cargo xcframework` |
| 6. Error Handling | Not fully specified | **Gap** -- needs specification | Adopt Bitwarden's uniffi::Error pattern with crypto oracle prevention |
| 7. Testing | Unit tests + cross-platform vectors | **Mostly aligned; two gaps** | Add fuzzing (cargo-fuzz) + property-based testing (proptest) |
| 8. Provenance/Metadata | Signed-then-encrypted typed structs | **Ahead** of industry for privacy-preserving evidence | Keep as-is; add sensors in M2 |

---

## Priority Actions

**Before M1 implementation (Phase 1):**
1. Specify the error handling pattern (area 6) -- needed before coding `error.rs`
2. Add explicit HKDF salt (area 1) -- one-line change in `chunk.rs`
3. Set up `cargo-fuzz` infrastructure (area 7) -- half day during Phase 1

**Before beta:**
4. Integrate `zeroizing-alloc` (area 2) -- one-line global allocator change
5. Plan and budget for external security audit (area 7)
6. Add sensor provenance data (area 8)

**Monitoring (ongoing):**
7. UniFFI JNA stability issues (area 3)
8. `ring` vs RustCrypto ecosystem evolution (area 4)

---

## Sources

### Signal
- [libsignal GitHub repository](https://github.com/signalapp/libsignal)
- [Double Ratchet Algorithm specification](https://signal.org/docs/specifications/doubleratchet/)
- [Signal "Use more RustCrypto" commit](https://github.com/signalapp/libsignal/commit/b00c2e3847e3e55bf2f8e65fc5aae1fc959561ab)

### 1Password
- [1Password Security Design White Paper](https://1password.com/files/1password-white-paper.pdf)
- [Key hierarchy deep dive](https://agilebits.github.io/security-design/deepKeys.html)
- [zeroizing-alloc repository](https://github.com/1Password/zeroizing-alloc)
- [Rust in Production podcast -- 1Password](https://corrode.dev/podcast/s04e06-1password/)
- [Security assessments](https://support.1password.com/security-assessments/)

### Bitwarden
- [Bitwarden SDK architecture](https://contributing.bitwarden.com/architecture/sdk/)
- [bitwarden_crypto API docs](https://sdk-api-docs.bitwarden.com/bitwarden_crypto/index.html)
- [UniFFI error handling source](https://sdk-api-docs.bitwarden.com/src/bitwarden_uniffi/error.rs.html)
- [KDF algorithms documentation](https://bitwarden.com/help/kdf-algorithms/)
- [Security whitepaper](https://bitwarden.com/help/bitwarden-security-white-paper/)
- [Compliance and audits](https://bitwarden.com/help/is-bitwarden-audited/)

### Mozilla / UniFFI
- [UniFFI GitHub repository](https://github.com/mozilla/uniffi-rs)
- [UniFFI user guide](https://mozilla.github.io/uniffi-rs/latest/)
- [UniFFI for React Native announcement](https://hacks.mozilla.org/2024/12/introducing-uniffi-for-react-native-rust-powered-turbo-modules/)

### RustCrypto
- [aes-gcm crate (NCC Group audit noted)](https://lib.rs/crates/aes-gcm)
- [zeroize crate documentation](https://docs.rs/zeroize/latest/zeroize/)
- [Secure App Development with Rust -- Rust Foundation](https://rustfoundation.org/media/secure-app-development-with-rusts-memory-model/)

### Evidence / Provenance
- [Guardian Project ProofMode](https://guardianproject.info/apps/org.witness.proofmode/)
- [C2PA specification](https://spec.c2pa.org/specifications/specifications/2.2/specs/C2PA_Specification.html)
- [ProtonMail encryption explained](https://proton.me/support/proton-mail-encryption-explained)

### Build Systems
- [cargo-ndk](https://github.com/bbqsrc/cargo-ndk)
- [cargo xcframework](https://crates.io/crates/xcframework)
- [Signal build instructions](https://github.com/signalapp/libsignal/blob/main/README.md)
