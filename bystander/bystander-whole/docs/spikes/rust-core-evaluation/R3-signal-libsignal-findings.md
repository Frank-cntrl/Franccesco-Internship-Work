# R3: Signal's libsignal-client Architecture — Research Findings

**Researched:** 2026-02-10
**Research question:** How does Signal structure their shared Rust crypto core, and what can Witness learn from their architecture?
**Status:** COMPLETE

---

## Executive Summary

Signal's libsignal is the most mature, production-proven example of a shared Rust crypto core exposed to Android (via JNI), iOS (via C FFI), and desktop (via Node.js addon). The architecture validates the "Rust core + native shell" pattern that Witness is evaluating. Key findings:

1. **Signal does NOT use UniFFI.** They built custom bridge macros (`#[bridge_fn]`) that generate JNI, C FFI, and Node entry points from a single Rust function annotation. This was a deliberate choice for control, not a limitation of UniFFI (which didn't exist when they started).

2. **Hardware Keystore/Secure Enclave operations happen entirely in native code, NOT in Rust.** Signal's `KeyStoreHelper.java` (Android) and Keychain/SSKKeychainStorage (iOS) are pure Java/Swift with zero Rust involvement. The Rust core handles protocol crypto; platform key storage is native.

3. **Key material crosses the FFI boundary as raw bytes.** Keys are `&[u8]` going in and `Box<[u8]>` / `Vec<u8>` coming out. There is no special secure-memory handling at the FFI boundary itself.

4. **The binary is ~6.7 MB per architecture** (latest, arm64 Android). It has grown from ~1 MB (v0.1.5) to ~6.7 MB (v0.87.0) as Signal added more features (networking, backups, zero-knowledge proofs, key transparency).

5. **The architecture is a clean separation:** Rust owns all cryptographic logic and protocol state. Native code owns UI, storage, hardware crypto, and platform APIs. The bridge is a thin translation layer.

---

## 1. Repository Structure and Module Organization

**Repository:** https://github.com/signalapp/libsignal

### Top-Level Layout

```
libsignal/
  rust/           # All Rust code (17 crates)
  java/           # Java/Android bindings + build scripts
  swift/          # Swift bindings + build scripts
  node/           # Node.js/TypeScript bindings
  .github/        # CI workflows
  acknowledgments/
  bin/
  doc/
```

### Rust Crates (`rust/`)

| Crate | Purpose | Relevance to Witness |
|-------|---------|---------------------|
| `core` | Shared types (ServiceId, etc.) | Foundation types |
| `protocol` | Signal Protocol (Double Ratchet, X3DH) | N/A (different protocol) |
| `crypto` | AES-GCM, HKDF, HPKE, hashing | **Directly relevant** |
| `bridge/` | FFI/JNI/Node binding infrastructure | **Directly relevant** |
| `bridge/shared/` | Common bridge code, macros, types | **Directly relevant** |
| `bridge/jni/` | Android-specific JNI bridge | **Directly relevant** |
| `bridge/ffi/` | C FFI bridge (used by Swift) | **Directly relevant** |
| `bridge/node/` | Node.js bridge | Not relevant |
| `account-keys` | Account key management | Partially relevant |
| `attest` | SGX enclave attestation | Not relevant |
| `device-transfer` | Device-to-device transfer | Not relevant |
| `keytrans` | Key transparency | Not relevant |
| `media` | Media handling | Potentially relevant |
| `message-backup` | Message backup/restore | Not relevant |
| `net` | Networking (chat, websocket) | Not relevant |
| `poksho` | Zero-knowledge proof framework | Not relevant |
| `usernames` | Username hashing/handling | Not relevant |
| `zkcredential` | ZK credential abstraction | Not relevant |
| `zkgroup` | ZK group operations | Not relevant |

### Java/Android Bindings (`java/`)

```
java/
  client/         # Client-facing Java API (what apps import)
  android/        # Android-specific packaging
  server/         # Server-side Java API
  shared/         # Shared Java code
  build_jni.sh    # Script to compile Rust to .so via cargo
  check_code_size.py  # Binary size regression tracking
  code_size.json  # Historical binary sizes
```

### Swift Bindings (`swift/`)

```
swift/
  Sources/
    LibSignalClient/    # Swift wrapper API
    SignalFfi/          # Raw C FFI declarations
  Tests/
  build_ffi.sh         # Script to compile Rust to static lib
  Package.swift         # Swift Package Manager manifest
```

**Key observation:** The Swift binding is described as "a binding to the Signal client code in rust/, implemented on top of the C FFI produced by rust/bridge/ffi." This confirms the layering: Rust core -> C FFI -> Swift wrapper.

**Source:** [libsignal README](https://github.com/signalapp/libsignal/blob/main/README.md), [Swift README](https://github.com/signalapp/libsignal/blob/main/swift/README.md)

---

## 2. What's in Rust vs What's in Native Code

### In Rust (libsignal)

- **All cryptographic protocol logic:** Double Ratchet, X3DH key agreement, sealed sender
- **Symmetric encryption:** AES-256-GCM, AES-256-CTR, AES-256-GCM-SIV, AES-256-CBC
- **Key derivation:** HKDF-SHA256, HKDF-SHA512
- **Hashing/MAC:** SHA-1, SHA-256, HMAC-SHA256
- **Asymmetric crypto:** Curve25519 key agreement, Ed25519 signatures, HPKE (RFC 9180)
- **Post-quantum:** ML-KEM (Kyber) key encapsulation
- **Zero-knowledge proofs:** Group membership, profile key credentials
- **Message backup** encoding/decoding
- **Username** hashing and proof generation
- **Network protocol** handling (chat connections, websockets)
- **SGX/HSM attestation** verification

### In Native Code (Signal-Android / Signal-iOS)

- **Android Keystore operations** (`KeyStoreHelper.java`): Pure Java. AES-256-GCM with hardware-backed key, seal/unseal operations
- **Database encryption key management** (`DatabaseSecretProvider.java`): Generates random AES key, wraps it with Keystore, stores in SharedPreferences
- **iOS Keychain operations** (`SSKKeychainStorage.swift`): Pure Swift. Key storage and retrieval
- **UI layer:** Entirely native (Kotlin on Android, Swift on iOS)
- **Platform storage:** SQLCipher database management, file I/O
- **Push notifications, permissions, camera, microphone:** All native

### The Critical Insight for Witness

Signal's architecture draws the Rust/native boundary at a specific point:

```
NATIVE SIDE                          |  RUST SIDE
                                     |
Android Keystore (seal/unseal)  ---> | Signal Protocol operations
Database key generation         ---> | AES-GCM encrypt/decrypt
UI, storage, camera, audio           | HKDF key derivation
Platform APIs                        | Ed25519 sign/verify
                                     | Zero-knowledge proofs
                                     | All protocol state machines
```

**Hardware Keystore is native. All other crypto is Rust.** The Keystore is used to protect keys-at-rest (wrapping the database encryption key). The Rust layer handles all protocol-level cryptographic operations with software keys.

**Source:** [KeyStoreHelper.java](https://github.com/signalapp/Signal-Android/blob/main/app/src/main/java/org/thoughtcrime/securesms/crypto/KeyStoreHelper.java), [libsignal repository structure](https://github.com/signalapp/libsignal)

---

## 3. Binding Generation Approach: Custom, NOT UniFFI

### What Signal Uses

Signal built a **custom binding generation system** using Rust procedural macros. The core components are:

| Component | Location | Purpose |
|-----------|----------|---------|
| `libsignal-bridge` | `rust/bridge/shared/src/` | Bridge function definitions |
| `libsignal-bridge-macros` | `rust/bridge/shared/macros/` | Proc macros that generate per-language entry points |
| `libsignal-bridge-types` | `rust/bridge/shared/types/` | Type conversion traits |

### How `#[bridge_fn]` Works

A developer writes a single Rust function with the `#[bridge_fn]` attribute:

```rust
#[bridge_fn]
fn Aes256GcmEncryption_New(
    key: &[u8],
    nonce: &[u8],
    associated_data: &[u8],
) -> Result<Aes256GcmEncryption> { ... }
```

The proc macro generates **three separate entry points**, gated by `#[cfg]`:

1. **FFI (C):** `signal_aes256gcmencryption_new` -- Called from Swift via C interop
2. **JNI:** `Java_org_signal_client_internal_Native_Aes256GcmEncryption_1New` -- Called from Java/Kotlin
3. **Node:** `Aes256GcmEncryption_New` -- Called from TypeScript

Each entry point handles language-specific type marshaling, error handling, and memory management automatically.

### Three Macro Variants

- `#[bridge_fn]` -- Returns a value
- `#[bridge_fn_buffer]` -- Returns a byte buffer (optimized for copies)
- `#[bridge_fn_void]` -- Returns `Result<(), _>`

### Additional Code Generation

Beyond the proc macros, Signal uses Python scripts for declaration generation:

- `rust/bridge/jni/bin/gen_java_decl.py` -- Generates Java `Native` class declarations
- `rust/bridge/node/bin/gen_ts_decl.py` -- Generates TypeScript type declarations
- Swift declarations are generated via `cbindgen` (the Rust tool)

### Why Not UniFFI?

Signal started building libsignal-client in Rust in 2020-2021. UniFFI was still in its early stages (Mozilla announced it in October 2020). Signal's custom system predates UniFFI's maturity. The kerkour.com analysis speculates it may also relate to tokio runtime integration needs or legacy code migration patterns.

Signal's stated design goal: "It is explicitly **not** a goal for this layer to generate perfect C, Java, or TypeScript APIs. Rather, it should generate safe interfaces to Rust APIs, on top of which idiomatic Swift, Java, and TypeScript APIs can be built."

This means the bridge generates a **low-level, safe** interface. Then Java/Swift wrapper classes (like `Aes256GcmEncryption.java` or `PrivateKey.swift`) build idiomatic platform APIs on top.

**Implication for Witness:** UniFFI didn't exist when Signal made this choice. UniFFI now provides similar functionality with less custom code. Witness should use UniFFI unless the spike reveals a blocker -- there's no evidence Signal would choose custom macros today if starting fresh.

**Source:** [libsignal_bridge_macros docs](https://jrose-signal.github.io/rendered-docs/libsignal_bridge_macros/), [libsignal README](https://github.com/signalapp/libsignal/blob/main/README.md), [kerkour.com analysis](https://kerkour.com/signal-app-rust)

---

## 4. Hardware Keystore / Secure Enclave Integration Pattern

### Android: Pure Java, No Rust Involvement

Signal's `KeyStoreHelper.java` is entirely Java. It:

1. **Creates** an AES-256-GCM key in the Android Keystore (alias: "SignalSecret")
2. **Seals** data: Encrypts with the hardware-backed key, returns IV + ciphertext as `SealedData`
3. **Unseals** data: Decrypts with the hardware-backed key, returns plaintext

The sealed data is serialized as Base64 JSON and stored in SharedPreferences.

**How it's used:** `DatabaseSecretProvider.java` generates a random 32-byte database encryption key, then calls `KeyStoreHelper.seal()` to wrap it with the hardware-backed key. The wrapped key is stored in SharedPreferences. On app start, `KeyStoreHelper.unseal()` recovers the database key.

**Key material flow:**
```
App start:
  SharedPreferences -> encrypted DB key blob
  -> KeyStoreHelper.unseal() [Java, hardware Keystore]
  -> plaintext DB key (32 bytes, in Java heap memory)
  -> SQLCipher opens database with this key
  -> libsignal (Rust) handles protocol operations with keys stored IN the database
```

The Rust layer **never touches the Keystore directly**. It operates on keys that are already decrypted and loaded into memory by the Java layer.

### iOS: Pure Swift, No Rust Involvement

Signal's iOS app uses `SSKKeychainStorage.swift` for Keychain operations. The Keychain itself is backed by the Secure Enclave on supported devices. Like Android, this is entirely native Swift -- no Rust involvement.

### The Pattern

```
[Hardware Keystore / Secure Enclave]
        |
        | (native API: Java Keystore / Swift Keychain)
        v
[Native layer: unwrap keys-at-rest]
        |
        | (plaintext key bytes cross FFI boundary)
        v
[Rust layer: use keys for protocol operations]
```

**The hardware security boundary protects keys-at-rest. The Rust layer handles keys-in-use.** These are separate security concerns with separate solutions.

**Source:** [KeyStoreHelper.java](https://github.com/signalapp/Signal-Android/blob/main/app/src/main/java/org/thoughtcrime/securesms/crypto/KeyStoreHelper.java), [DatabaseSecretProvider.java source](https://github.com/signalapp/Signal-Android/blob/main/app/src/main/java/org/thoughtcrime/securesms/crypto/DatabaseSecretProvider.java)

---

## 5. Key Material Flow Across FFI Boundary

### How Keys Cross the Boundary

Based on examination of the bridge code and platform wrappers:

**Rust -> Native (returning key material):**
- Keys serialize as `Box<[u8]>` in Rust
- Swift receives them via `invokeFnReturningData` which returns `Data` (a Swift value type)
- Java receives them via JNI as `byte[]`
- The Rust allocation is freed after the copy

**Native -> Rust (passing key material):**
- Keys pass as `&[u8]` slices in the bridge function signatures
- The Rust side borrows -- no ownership transfer
- Swift passes via `withUnsafeBorrowedBuffer` (zero-copy borrow)
- Java passes via JNI `byte[]` (JNI copies the data)

### Concrete Example: AES-256-GCM Encryption

From `crypto.rs` in the bridge:

```rust
#[bridge_fn]
fn Aes256GcmEncryption_New(
    key: &[u8],       // Key material IN as borrowed bytes
    nonce: &[u8],     // Nonce IN as borrowed bytes
    associated_data: &[u8],
) -> Result<Aes256GcmEncryption> { ... }
```

From `Aes256GcmEncryption.java`:

```java
public Aes256GcmEncryption(byte[] key, byte[] nonce, byte[] associatedData) {
    super(Native.Aes256GcmEncryption_New(key, nonce, associatedData));
    // key bytes stay in Java heap -- GC will eventually collect them
}
```

**Key lifecycle implications:**
1. The key exists as `byte[]` in Java heap memory (GC-managed, NOT zeroable reliably)
2. It's copied into native memory during the JNI call
3. The Rust side uses it, and the Rust-side copy can be zeroed
4. The Java-side `byte[]` persists until GC collects it (unpredictable)

### Object Lifecycle Management

Signal uses an **opaque handle pattern** on both sides:

**Swift:** `NativeHandleOwner` wraps an `OpaquePointer` to a Rust-allocated object. The Swift wrapper owns the Rust object and calls `destroy` in its `deinit`. Includes `withNativeHandle` for safe borrowing and `isKnownUniquelyReferenced` optimization for clone-or-take.

**Java:** `NativeHandleGuard.SimpleOwner` wraps a `long` (pointer to Rust object). The Java wrapper calls `release(nativeHandle)` which invokes the Rust destructor via JNI.

This pattern means **Rust objects live on the Rust heap** and are only referenced by opaque handles on the native side. Key material inside these Rust objects can be zeroed on drop.

**Source:** [crypto.rs bridge](https://github.com/signalapp/libsignal/blob/4519eb48031d5cfe53da40d4621ace6692018ff9/rust/bridge/shared/src/crypto.rs), [Aes256GcmEncryption.java](https://github.com/signalapp/libsignal), [PrivateKey.swift and NativeHandleOwner.swift](https://github.com/signalapp/libsignal/tree/main/swift/Sources/LibSignalClient)

---

## 6. Crypto Library Choices

Signal does **NOT** use the `ring` crate. Their `signal-crypto` crate uses **RustCrypto** ecosystem crates:

| Operation | Crate | Notes |
|-----------|-------|-------|
| AES | `aes` (RustCrypto) | With `zeroize` feature enabled |
| AES-GCM | Custom impl using `aes` + `ghash` | Not the `aes-gcm` crate directly |
| AES-CBC | `cbc` (RustCrypto) | With `zeroize` feature |
| AES-CTR | `ctr` (RustCrypto) | With `zeroize` feature |
| HKDF | `hkdf` (RustCrypto) | |
| HMAC | `hmac` (RustCrypto) | |
| SHA-1/SHA-2 | `sha1`, `sha2` (RustCrypto) | |
| HPKE | `hpke-rs` | |
| Curve25519 | `curve25519-dalek` (dev dependency) | Signal maintains their own fork |
| ML-KEM (Kyber) | `libcrux-ml-kem` | Post-quantum |

**Notable:** Signal explicitly chose RustCrypto over ring. The `signal-crypto` Cargo.toml shows no ring dependency. They build their own AES-GCM implementation from the `aes` and `ghash` primitives, with zeroize enabled on all relevant crates.

**Implication for Witness:** This changes the R2 research question. If Signal chose RustCrypto over ring for their production crypto library, RustCrypto is a proven choice for mobile. The ring/BoringSSL cross-compilation concern (DQ4) may be avoidable by following Signal's path with RustCrypto instead.

**Source:** [signal-crypto Cargo.toml](https://github.com/signalapp/libsignal/blob/main/rust/crypto/Cargo.toml), [libsignal-protocol Cargo.toml](https://github.com/signalapp/libsignal/blob/main/rust/protocol/Cargo.toml)

---

## 7. Binary Size Data

Signal tracks their Android native library size in `java/code_size.json`. Historical data (bytes, single architecture):

| Version | Size | Notes |
|---------|------|-------|
| v0.1.5 (earliest) | 1.03 MB | Core protocol only |
| v0.20.0 | 2.46 MB | |
| v0.40.0 | 3.50 MB | |
| v0.60.0 | 4.52 MB | |
| v0.70.0 | 5.35 MB | |
| v0.80.0 | 6.21 MB | |
| v0.87.0 (latest) | 6.60 MB | Full feature set |

**Growth drivers:** Signal's library includes far more than just crypto: zero-knowledge proofs, network protocol handling, message backup, key transparency, SGX attestation, username handling, and ML-KEM post-quantum crypto.

**Implication for Witness:** A crypto-only Rust core (AES-GCM, HKDF, Ed25519 verify, chunk packaging) would be much smaller, likely in the 1-2 MB range per architecture. Signal's early versions (~1 MB) included the full Signal Protocol. Witness needs far less.

**Source:** [code_size.json](https://github.com/signalapp/libsignal/blob/main/java/code_size.json) fetched via GitHub API

---

## 8. Lessons Learned / Published Insights

### From the kerkour.com Analysis

- **Write once, run everywhere** is the core value proposition. Complex crypto implemented once in Rust, wrapped for each platform.
- **Correctness and interoperability:** A unified codebase prevents subtle encoding/decoding mismatches between Android and iOS. For encrypted messaging (and evidence recording), this is critical -- a bug in one platform's crypto that the other doesn't have means evidence encrypted on Android might not be verifiable elsewhere.
- **Memory safety:** Rust eliminates the memory corruption vulnerabilities common in legacy C crypto libraries.
- **Manual bindings create boilerplate.** The author notes Signal's custom bridge approach produces "a lot of boilerplate code to maintain" and speculates UniFFI's automatic approach would reduce complexity.

### From the Hacker News Discussion (2021)

- The community discussion focused on licensing (AGPL) and Signal's stance on third-party clients, not on architecture. No Signal engineers participated in the technical discussion.

### From the Repository Structure Itself

Several architectural lessons are implicit in the code:

1. **Bridge functions should be thin.** The bridge layer only does type conversion and error translation. No business logic lives in the bridge.

2. **Native wrappers should be idiomatic.** The Java `Aes256GcmEncryption` class looks like any Java crypto class. The Swift `PrivateKey` looks like any Swift crypto type. Users of the API don't know Rust exists underneath.

3. **Opaque handles beat serialization.** Instead of serializing Rust objects to bytes, passing them across FFI, and deserializing -- Signal keeps Rust objects alive on the Rust heap and passes opaque pointers. This avoids unnecessary copies and keeps key material in Rust-managed memory longer.

4. **Binary size matters enough to track.** Signal has automated binary size tracking (`check_code_size.py` + `code_size.json`). This suggests binary size has been a concern and they actively manage it.

5. **Rust nightly is acceptable for production.** Signal's build uses a specific Rust nightly compiler version. This is notable -- even the most security-critical messaging app accepts nightly Rust for its crypto library.

**Source:** [kerkour.com](https://kerkour.com/signal-app-rust), [Hacker News thread](https://news.ycombinator.com/item?id=25797056)

---

## 9. What Witness Can Directly Apply from Signal's Pattern

### Apply Directly

1. **Hardware Keystore stays native.** Do not try to access Android Keystore or iOS Secure Enclave from Rust. Let the native layer handle hardware crypto operations and pass results (key material as bytes) to Rust via FFI. Signal validates this pattern at scale.

2. **Crypto logic in Rust, UI/storage/platform APIs native.** The boundary is clear: anything that involves cryptographic computation goes in Rust. Anything that involves platform APIs stays native. This matches Witness's proposed architecture.

3. **RustCrypto over ring.** Signal chose pure-Rust crypto (RustCrypto ecosystem) over ring/BoringSSL. This eliminates the C cross-compilation concern entirely. Witness should seriously consider this path -- it simplifies the build system significantly.

4. **Opaque handle pattern for Rust objects.** Keep Rust crypto state on the Rust heap. Pass opaque handles to native code. This keeps key material in Rust-managed memory where `zeroize` can work, and reduces FFI copies.

5. **Key material as byte slices across FFI.** The `&[u8]` / `byte[]` / `Data` pattern is the standard way to pass keys across the boundary. Accept that the native-side copy is GC-managed and not reliably zeroable. Minimize the window by passing keys into Rust immediately and keeping them there.

6. **Binary size tracking from day one.** Even for a prototype, tracking the native library size prevents surprise bloat later.

### Adapt (different for Witness)

1. **UniFFI instead of custom macros.** Signal built custom binding generation because UniFFI didn't exist yet. Witness should use UniFFI -- it provides similar functionality with far less custom code, and it's now mature (backed by Mozilla, used in Firefox).

2. **Simpler scope.** Signal's Rust library includes protocol state machines, zero-knowledge proofs, and network handling. Witness needs: AES-256-GCM, HKDF, Ed25519 verify (hardware signs natively), X25519 (hardware agrees natively), chunk packaging. This is a fraction of Signal's scope.

3. **Ed25519 signing stays native (hardware-bound).** Signal generates software Ed25519 keys in Rust. Witness's signing key is hardware-bound (D3), so signing happens natively and the signature passes to Rust for packaging. Only Ed25519 verification needs to be in Rust (for the viewer/server).

4. **Key wrapping with device key.** Signal uses Android Keystore for at-rest encryption of the database key. Witness similarly uses the device key to protect the library key. The pattern is the same, but Witness's key hierarchy is more complex (device key -> library key -> per-evidence keys).

### Do NOT Apply

1. **Signal's custom bridge macro system.** It's powerful but requires significant investment to build and maintain. UniFFI is the right choice for a 1-person team.

2. **Rust nightly compiler.** For a security app with a 1-person team, stick with stable Rust. The nightly features Signal uses are not needed for Witness's scope.

3. **Signal's scale of Rust investment.** Signal has a team maintaining 17 Rust crates. Witness needs 1-2 crates at most (crypto core + maybe chunk format).

---

## 10. Impact on Spike Design

This research confirms and refines the spike design in `questions.md`:

### SQ6 Refinement (Hardware Keystore -> Rust boundary)

The boundary pattern is now clear from Signal's precedent:
- **Native side:** Hardware Keystore generates key, performs agreement/signing -> produces byte output
- **FFI boundary:** Bytes cross as `byte[]` / `Data`
- **Rust side:** Receives bytes, performs HKDF / encryption / packaging

The spike should test exactly this flow. Signal validates that it works.

### DQ4 Update (ring on mobile)

Signal does NOT use ring. They use RustCrypto. The spike should test **both** paths:
- Primary: RustCrypto (pure Rust, no C dependency, follows Signal's choice)
- Fallback: ring (if RustCrypto has performance issues on mobile)

This significantly de-risks the build system concern (DQ3) since RustCrypto has no C compilation step.

### Binding Generation Decision

The spike should use **UniFFI** (not Signal's custom macros). If UniFFI works for our use case, it saves enormous development effort. If it doesn't, we can fall back to manual JNI/FFI -- but Signal's architecture shows the manual approach is viable.

---

## Sources

- [libsignal GitHub repository (main)](https://github.com/signalapp/libsignal)
- [libsignal README](https://github.com/signalapp/libsignal/blob/main/README.md)
- [libsignal_bridge_macros documentation](https://jrose-signal.github.io/rendered-docs/libsignal_bridge_macros/)
- [Signal-Android KeyStoreHelper.java](https://github.com/signalapp/Signal-Android/blob/main/app/src/main/java/org/thoughtcrime/securesms/crypto/KeyStoreHelper.java)
- [How Signal uses Rust (kerkour.com)](https://kerkour.com/signal-app-rust)
- [Hacker News discussion on libsignal-client](https://news.ycombinator.com/item?id=25797056)
- [signal-crypto Cargo.toml](https://github.com/signalapp/libsignal/blob/main/rust/crypto/Cargo.toml)
- [libsignal-protocol Cargo.toml](https://github.com/signalapp/libsignal/blob/main/rust/protocol/Cargo.toml)
- [code_size.json (binary size tracking)](https://github.com/signalapp/libsignal/blob/main/java/code_size.json)
- [Molly encryption-at-rest documentation](https://github.com/mollyim/mollyim-android/wiki/Data-Encryption-At-Rest)
- [libsignal Swift README](https://github.com/signalapp/libsignal/blob/main/swift/README.md)
- [Mozilla UniFFI blog post](https://blog.mozilla.org/data/2020/10/21/this-week-in-glean-cross-platform-language-binding-generation-with-rust-and-uniffi/)
- [Mozilla UniFFI repository](https://github.com/mozilla/uniffi-rs)
