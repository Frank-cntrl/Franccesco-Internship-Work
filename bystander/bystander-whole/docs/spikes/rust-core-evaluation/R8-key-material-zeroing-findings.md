# R8: Key Material Zeroing Across FFI — Research Findings

**Researched:** 2026-02-10
**Status:** COMPLETE
**Informs:** DQ5 (key material lifecycle), DQ1 (Rust/native boundary design), SQ4 (spike validation)

---

## Executive Summary

Rust's key material zeroing advantage over KMP/JVM is **real but partial**. The zeroing guarantee is strong *inside* the Rust layer but **breaks at the UniFFI boundary** because data must be copied into GC-managed memory on the Kotlin/Swift side. The correct design pattern is to **keep key material inside Rust as opaque handles** and never return raw key bytes to the native layer. This is exactly what Signal does with libsignal-client. When designed correctly, the Rust layer provides a **strong advantage** — not because it zeros everything everywhere, but because it creates a clear, auditable boundary where key material lives and dies.

**Assessment: STRONG ADVANTAGE over KMP, with architectural discipline required.**

---

## 1. ring's Built-In Zeroing Behavior

### Finding: ring does NOT zero key material on Drop at the Rust level

**Evidence:**

- **GitHub Issue #566** (briansmith/ring): A community member requested custom `Drop` trait implementations for all private keys to zero memory. The maintainer Brian Smith **closed the issue**, stating: *"solutions based on Drop don't work in general because of mem::forget() and other ways of leaking objects."* [Source](https://github.com/briansmith/ring/issues/566)

- **Source code inspection** of ring's `pkcs8.rs` shows the `Document` struct (which holds PKCS#8-encoded private keys) is defined as:
  ```rust
  pub struct Document {
      bytes: [u8; ec::PKCS8_DOCUMENT_MAX_LEN],
      len: usize,
  }
  ```
  There is **no custom Drop implementation** and **no zeroize annotation**. The struct relies on Rust's default drop behavior, which simply deallocates memory without zeroing. [Source: ring source, `src/pkcs8.rs`]

- **Ed25519KeyPair** stores private key material as Rust types (`Scalar` and `Prefix` which is `[u8; PREFIX_LEN]`) in **Rust-allocated memory** — not in BoringSSL-allocated memory. There is **no Drop implementation** visible. [Source: ring source, `ec/curve25519/ed25519/signing.rs`]

- **EcdsaKeyPair** similarly has private fields with no documented or visible zeroing on drop.

### The BoringSSL Layer (Important Nuance)

ring delegates crypto operations to C/assembly code derived from BoringSSL. BoringSSL **does** zero all memory on free:

> *"OPENSSL_free does nothing if ptr is NULL. Otherwise it zeros out the memory allocated at ptr and frees it along with the private data."*
> *"BoringSSL has its own set of allocation functions, which keep track of allocation lengths and zero them out before freeing."*
> *"OPENSSL_clear_free calls OPENSSL_free. BoringSSL automatically clears all allocations on free."*
> — [BoringSSL mem.h documentation](https://commondatastorage.googleapis.com/chromium-boringssl-docs/mem.h.html)

**However:** ring's key pair types store the private key material in **Rust-allocated arrays**, not in BoringSSL-allocated buffers. The BoringSSL zeroing applies to intermediate C-side allocations during crypto operations (e.g., during key agreement or signing), but **not to the Rust struct fields that persist the key material**.

### Bottom Line on ring

ring provides **no Rust-level zeroing guarantees** for its key pair types. BoringSSL zeros its own intermediate allocations, but the Rust-side storage of key material (the actual `Ed25519KeyPair`, `EcdsaKeyPair` struct fields) is **not zeroed on drop**.

---

## 2. zeroize Crate Compatibility with ring

### Finding: zeroize works for wrapping ring's OUTPUT, not ring's internal types

The `zeroize` crate provides:

- **`Zeroizing<T>` wrapper**: Implements `Drop` handler that calls `zeroize()` on contents. Works with `Vec<u8>`, `String`, `[u8; N]`, and any type implementing `Zeroize`. [Source](https://docs.rs/zeroize/latest/zeroize/)

- **`Zeroize` trait for Vec<u8>**: Zeroizes the *entire capacity* of the backing buffer, not just the length. This is important — it zeros even previously-used-but-now-unused capacity.

**How it works with ring:**

You cannot make ring's `Ed25519KeyPair` or `EcdsaKeyPair` zeroize themselves — they don't implement `Zeroize` and their fields are private. But you **can** wrap derived key material:

```rust
use zeroize::Zeroizing;

// Wrap HKDF output
let derived_key = Zeroizing::new(vec![0u8; 32]);
hkdf.expand(&info, &mut derived_key)?;
// derived_key is zeroed when it goes out of scope

// Wrap X25519 shared secret output
let shared_secret = Zeroizing::new(agreement_result.to_vec());
// shared_secret is zeroed on drop
```

### Critical Limitation: Move Semantics

A well-documented pitfall ([benma's blog](https://benma.github.io/2020/10/16/rust-zeroize-move.html)): When Rust **moves** a value, it performs a memory copy. The source location is **not zeroed**. This means:

- Returning a `Zeroizing<[u8; 32]>` from a function copies the bytes to a new stack location. The original location is not zeroed.
- Each intermediate move creates a copy that persists until overwritten by other stack usage.
- `Drop` only fires at the **final** location.

**Mitigation:** Use **heap allocation** (`Box<[u8]>`, `Vec<u8>`, or `Zeroizing<Vec<u8>>`) for key material. With heap allocation, moves only copy the pointer metadata — the actual sensitive bytes remain at one fixed address and are zeroed by `Drop`.

### zeroize's Own Stated Limitation

> *"Zeroize implementations for Vec cannot guarantee copies of the data were not previously made by buffer reallocation."*

If a `Vec` reallocates (grows beyond capacity), the old buffer is freed but **not zeroed** by the standard allocator. Mitigation: initialize `Vec` to correct capacity and avoid operations that cause reallocation.

---

## 3. What Happens at the UniFFI Boundary

### Finding: UniFFI copies data into GC-managed memory. Zeroing on the native side is not guaranteed.

**The UniFFI data transfer mechanism:**

1. **Rust objects** can be passed as **opaque handles** (a `u64` pointer value). The actual object stays in Rust memory, wrapped in an `Arc<T>`. Foreign code only holds the handle. [Source](https://mozilla.github.io/uniffi-rs/latest/internals/object_references.html)

2. **Byte arrays** (`Vec<u8>` / `bytes` type) are passed via **RustBuffer** — the `Vec<u8>` is decomposed into raw parts (pointer, length, capacity) and transferred. The foreign side receives the buffer contents. [Source](https://docs.rs/uniffi/latest/uniffi/ffi/rustbuffer/struct.RustBuffer.html)

3. **RustBuffer does NOT implement Drop** because it's designed to leave Rust's ownership system. It must be explicitly destroyed via `RustBuffer::destroy()` or `destroy_into_vec()`.

4. **RustBuffer does NOT zero its contents** before or during destruction. There is no mention of secure clearing in the UniFFI documentation.

**What happens when key material crosses as bytes:**

```
Rust Vec<u8> with key material
  → decomposed into RustBuffer (pointer + length + capacity)
  → foreign side reads the bytes
  → on Kotlin: copied into a JVM ByteArray (GC-managed)
  → on Swift: copied into Data (ARC-managed)
  → RustBuffer is freed back to Rust (not zeroed)
```

At this point:
- The **Rust-side** buffer is freed (and if using `Zeroizing`, can be zeroed before free)
- The **Kotlin ByteArray** is managed by the JVM GC — zeroing is unreliable (see Section 4)
- The **Swift Data** is managed by ARC — zeroing is more reliable but not guaranteed (see Section 4)

### The Opaque Handle Alternative

UniFFI's **object/interface** pattern keeps the actual data in Rust:

```
Rust: struct CryptoCore { key_material: Zeroizing<Vec<u8>> }
  → UniFFI exposes CryptoCore as opaque handle (u64)
  → Kotlin/Swift hold only the handle number
  → Operations are methods on the handle: crypto_core.encrypt(plaintext)
  → Key material NEVER leaves Rust memory
  → When handle is freed, Rust Drop runs, Zeroizing zeroes the key material
```

This is the correct pattern. The key material stays in Rust, operations happen via method calls, and only non-sensitive results (ciphertext, signatures) cross the boundary.

---

## 4. What CAN vs CANNOT Be Zeroed

### CAN Be Zeroed (with appropriate design)

| What | How | Confidence |
|------|-----|------------|
| Rust heap-allocated key material (`Zeroizing<Vec<u8>>`) | `zeroize` crate, automatic on Drop | **High** — compiler cannot optimize away due to `write_volatile` |
| Rust heap-allocated key structs in opaque handles | Custom `Drop` + `zeroize` on struct fields | **High** |
| BoringSSL intermediate C allocations during crypto ops | Automatic — BoringSSL zeros all allocations on free | **High** |
| Derived keys held in Rust-side buffers | `Zeroizing` wrapper | **High** |
| ring output passed through `Zeroizing<Vec<u8>>` | Wrapping at point of capture | **High** |

### CANNOT Be Reliably Zeroed

| What | Why | Impact |
|------|-----|--------|
| ring's internal key pair struct fields | No `Drop` impl, private fields, ring maintainer refuses to add | **Medium** — long-lived key pairs remain in memory until process exit |
| Rust stack copies from move semantics | Compiler copies bytes during moves; source not zeroed | **Low** if using heap allocation; **Medium** if using stack arrays |
| `Vec<u8>` pre-reallocation copies | Old buffer freed but not zeroed by standard allocator | **Low** if capacity is pre-allocated correctly |
| Kotlin `ByteArray` after GC compaction | JVM compacting GC copies objects to new locations; old copy not zeroed | **Cannot control** |
| Kotlin `ByteArray` after GC collection | GC does not zero freed memory | **Cannot control** |
| Swift `Data` compiler-introduced copies | Swift's copy-on-write and compiler optimizations may create copies | **Partially controllable** via careful API design |
| UniFFI's RustBuffer during transfer | Buffer exists in an uncontrolled state during FFI crossing | **Brief exposure** — typically microseconds |

### JVM-Specific Problems (Kotlin/Android)

The JVM presents fundamental, unfixable zeroing problems for key material:

1. **Compacting GC** copies live objects to new memory locations during garbage collection. The old location (containing key bytes) is not zeroed — it's simply marked as free. [Source: SEI CERT MSC59-J](https://wiki.sei.cmu.edu/confluence/display/java/MSC59-J.+Limit+the+lifetime+of+sensitive+data)

2. **Generational GC** promotes objects between memory regions (young gen to old gen), creating copies at each promotion. Each previous copy lingers.

3. **`Arrays.fill(byteArray, 0)`** zeros the current location but **cannot zero previous GC-relocated copies**. It is the best you can do, but it is not a guarantee.

4. **`Destroyable` interface** exists in Java crypto but is rarely implemented and does not solve the GC copy problem.

> *"Complete mitigation (that is, foolproof protection of data in memory) requires support from the underlying operating system and Java Virtual Machine."* — SEI CERT

### Swift-Specific Situation

Swift is better than the JVM but not perfect:

1. **ARC (not GC)** means objects have deterministic deallocation — when the reference count hits zero, `deinit` runs immediately. No compacting collector.

2. **But:** Swift's compiler can introduce temporary copies of value types. For `Data` (a struct, value type), copy-on-write semantics mean copies may exist.

3. **CryptoKit** (Apple's crypto framework) *"provides a high-level Swift API that overwrites sensitive data during memory deallocation"* — but only for CryptoKit's own types, not arbitrary `Data`. [Source](https://forums.swift.org/t/proposal-add-secure-memory-management-api-for-sensitive-data-in-swift/80550)

4. **No built-in secure memory abstraction** in Swift for arbitrary sensitive data. A proposal exists but is not yet accepted.

---

## 5. Signal's Approach

### Finding: Signal uses opaque handles. Key material stays in Rust. Custom bridge macros (not UniFFI).

**Architecture:**

- Signal uses **libsignal-client**, written in Rust, with bridges to Java (JNI), Swift, and TypeScript.
- Signal does **NOT use UniFFI**. They built their own bridge macro system (`bridge_fn`, `bridge_handle`) that generates JNI, FFI, and Node bindings from a single Rust function definition. [Source](https://jrose-signal.github.io/rendered-docs/libsignal_bridge_macros/)

**Key material handling:**

- Private keys are passed across the FFI boundary as **opaque handles**, not byte arrays. The `bridge_handle` macro wraps Rust values in opaque boxes that foreign code references by handle (pointer). [Source: libsignal bridge macros documentation]

- The `PrivateKey` type is used as a `bridge_handle` — foreign code holds a handle (long in JNI) that points to the Rust-side object. The actual key bytes never leave Rust memory during normal operations.

- **When serialization IS needed** (e.g., for storage), `IdentityKeyPair.serialize()` returns a `Box<[u8]>` containing protobuf-encoded key data. This DOES cross the boundary as bytes. [Source: libsignal `identity_key.rs`]

**Zeroing approach:**

- Signal enables the `zeroize` feature on `aes` and `ctr` crate dependencies, ensuring round keys are zeroed after encryption/decryption. [Source: libsignal protocol `Cargo.toml`]

- The `IdentityKeyPair` struct derives `Copy` and `Clone` — meaning it does **not** implement custom `Drop` for zeroing. This is a pragmatic choice: the key pair is long-lived (the user's identity) and zeroing on every copy would be counterproductive.

- Signal appears to accept the same practical limits described in this report: zero what you can in Rust, keep keys as opaque handles, and accept that serialized bytes crossing to Java/Swift are subject to GC behavior.

**Key lesson from Signal:** The security benefit comes from **minimizing how often key material leaves Rust**, not from trying to zero every copy everywhere. The opaque handle pattern is the primary defense.

---

## 6. Recommended Design Pattern for Witness

### The "Vault" Pattern: Keys Never Leave Rust

```
┌─────────────────────────────────────────────┐
│                 Kotlin / Swift               │
│                                              │
│  Holds: opaque handle (u64) to CryptoVault   │
│  Can call: vault.encrypt(plaintext)          │
│            vault.sign(data)                  │
│            vault.derive_key(info)            │
│  Receives: ciphertext, signatures (not keys) │
│  NEVER receives: raw key material            │
└──────────────────────┬──────────────────────┘
                       │ UniFFI opaque handle
                       │ (only u64 crosses boundary)
┌──────────────────────┴──────────────────────┐
│                  Rust Layer                   │
│                                              │
│  CryptoVault {                               │
│    session_key: Zeroizing<Vec<u8>>,          │
│    derived_keys: HashMap<String,             │
│                    Zeroizing<Vec<u8>>>,       │
│  }                                           │
│                                              │
│  impl Drop for CryptoVault {                 │
│    fn drop(&mut self) {                      │
│      // All Zeroizing fields auto-zero       │
│    }                                         │
│  }                                           │
│                                              │
│  // Key material NEVER returned as bytes     │
│  // Only ciphertext/signatures return        │
└──────────────────────────────────────────────┘
```

### What Crosses the Boundary

| Direction | What Crosses | Contains Key Material? | Zeroing Status |
|-----------|-------------|----------------------|----------------|
| Native -> Rust | Plaintext video chunk (bytes) | No | Not needed |
| Native -> Rust | Hardware Keystore shared secret (bytes) | **YES** | Zeroed on Rust side after HKDF. Native side: best-effort `Arrays.fill(0)` / zeroing |
| Rust -> Native | Encrypted chunk (bytes) | No | Not needed |
| Rust -> Native | Signature (bytes) | No | Not needed |
| Rust -> Native | Opaque handle (u64) | No | Not needed |
| Native -> Rust | Handle + method call | No | Not needed |

### The One Exception: Hardware Keystore Shared Secret

The X25519 shared secret from hardware key agreement MUST cross from native to Rust (because the hardware operation happens natively). This is the **one unavoidable moment** where key material exists in GC-managed memory:

1. Native calls hardware Keystore for X25519 key agreement
2. Receives 32-byte shared secret in a Kotlin `ByteArray` / Swift `Data`
3. Passes it to Rust via UniFFI
4. Rust receives it, immediately runs HKDF, stores derived key in `Zeroizing<Vec<u8>>`
5. Native side zeros its copy with `Arrays.fill(byteArray, 0)` (best effort)

**Exposure window:** Milliseconds. The shared secret exists in GC-managed memory for the duration of one function call. This is acceptable because:
- The shared secret is ephemeral (per-session)
- HKDF is run immediately — the raw shared secret is not stored
- Physical memory extraction during this window requires an already-compromised device
- This is the same exposure window Signal accepts

---

## 7. Assessment: Rust vs KMP for Key Material Zeroing

### Strong Advantage for Rust — With Nuance

| Dimension | Rust + Opaque Handles | KMP (Kotlin only) |
|-----------|----------------------|-------------------|
| Long-lived key storage | In Rust `Zeroizing<Vec<u8>>`, zeroed on drop | In JVM `ByteArray`, subject to GC compaction copies, never reliably zeroed |
| Derived session keys | In Rust, zeroed after session | In JVM, best-effort `Arrays.fill(0)` — cannot zero GC copies |
| Intermediate crypto values | BoringSSL zeros its own C allocations + Rust `Zeroizing` for derived values | JCA/BouncyCastle — depends on implementation, often not zeroed |
| Encryption round keys | `aes` crate with `zeroize` feature zeros round keys | JCA implementation-dependent |
| Hardware Keystore output | Brief exposure during FFI crossing, then zeroed in Rust | Same exposure, but stays in GC-managed memory for entire lifetime |
| Auditability | Clear boundary: "key material stays in Rust" is a verifiable invariant | No clear boundary: key material flows through GC-managed objects everywhere |
| Memory forensics exposure window | Key material in memory only while needed, zeroed after | Key material in memory until GC collects AND overwrites the physical page |

### The Real Win: Architectural Clarity

The strongest argument for Rust is not "Rust zeros everything perfectly" (it does not). The strongest argument is:

**Rust creates a clear, enforceable, auditable boundary where key material lives.**

With KMP, key material flows through Kotlin objects, gets copied by the GC, and you have no way to reason about how many copies exist or where they are. You cannot audit this. You cannot make guarantees.

With Rust + opaque handles, you can state: *"All key material is stored in `Zeroizing` fields within Rust structs. Key material never crosses the UniFFI boundary as bytes, except for the hardware Keystore shared secret which has a millisecond exposure window."* This is auditable, testable, and verifiable.

### Caveat: ring's Lack of Zeroing

ring's key pair types (`Ed25519KeyPair`, `EcdsaKeyPair`) do NOT zero their private key fields on drop. If you store a ring key pair in your Rust vault, the key pair's internal memory is NOT zeroed when the vault drops.

**Mitigation options:**
1. Store raw key bytes in `Zeroizing<Vec<u8>>` and reconstruct ring key pairs for each operation (expensive)
2. Accept that long-lived signing keys (Ed25519, hardware-bound anyway per D3) are not zeroed (pragmatic — Signal does this)
3. Use the RustCrypto ecosystem (`ed25519-dalek`, `x25519-dalek`) which better supports `zeroize` integration, at the cost of losing BoringSSL's assembly optimizations and audit track record
4. Consider `aws-lc-rs` (ring-compatible API, backed by AWS-LC/BoringSSL) which may have better zeroing — needs verification

**Recommendation:** Option 2 for the prototype. Hardware-bound signing keys (D3) are never in software memory anyway. For the software keys that DO exist (session encryption keys, HKDF-derived keys), use `Zeroizing<Vec<u8>>` wrapping. Revisit for post-MVP security hardening.

---

## 8. Sources

### Primary Sources (documentation and source code)

1. [ring Issue #566: Custom Drop for private keys](https://github.com/briansmith/ring/issues/566) — Maintainer declined to implement zeroing on Drop
2. [ring Issue #14: OPENSSL_cleanse should use memset_s](https://github.com/briansmith/ring/issues/14) — Discussion of ring's C-level memory clearing
3. [ring source: pkcs8.rs](https://github.com/briansmith/ring/blob/main/src/pkcs8.rs) — Document struct with no Drop impl
4. [ring source: ed25519/signing.rs](https://rust.velas.com/src/ring/ec/curve25519/ed25519/signing.rs.html) — Ed25519KeyPair stores key material in Rust arrays
5. [zeroize crate documentation](https://docs.rs/zeroize/latest/zeroize/) — Capabilities and limitations
6. [BoringSSL mem.h documentation](https://commondatastorage.googleapis.com/chromium-boringssl-docs/mem.h.html) — Confirms automatic zeroing of all BoringSSL allocations on free
7. [UniFFI RustBuffer documentation](https://docs.rs/uniffi/latest/uniffi/ffi/rustbuffer/struct.RustBuffer.html) — No Drop impl, no zeroing
8. [UniFFI Object References internals](https://mozilla.github.io/uniffi-rs/latest/internals/object_references.html) — Arc-based opaque handle pattern
9. [libsignal protocol Cargo.toml](https://github.com/signalapp/libsignal/blob/main/rust/protocol/Cargo.toml) — zeroize feature on aes/ctr
10. [libsignal identity_key.rs](https://github.com/signalapp/libsignal/blob/87f205e80cc21ce0b1aa1a0e81f1a291d62fba49/rust/protocol/src/identity_key.rs) — IdentityKeyPair derives Copy, serializes to Box<[u8]>
11. [libsignal bridge_macros documentation](https://jrose-signal.github.io/rendered-docs/libsignal_bridge_macros/) — bridge_handle opaque pointer pattern
12. [OpenSSL ec_key.c source](https://github.com/openssl/openssl/blob/master/crypto/ec/ec_key.c) — EC_KEY_free uses BN_clear_free and OPENSSL_clear_free

### Secondary Sources (analysis, guides, standards)

13. [A pitfall of Rust's move/copy/drop semantics and zeroing data (benma's blog)](https://benma.github.io/2020/10/16/rust-zeroize-move.html) — Move creates unzeroed copies on stack
14. [SEI CERT MSC59-J: Limit the lifetime of sensitive data](https://wiki.sei.cmu.edu/confluence/display/java/MSC59-J.+Limit+the+lifetime+of+sensitive+data) — JVM GC cannot guarantee zeroing
15. [Swift Forums: Proposal for Secure Memory Management API](https://forums.swift.org/t/proposal-add-secure-memory-management-api-for-sensitive-data-in-swift/80550) — Swift currently lacks secure memory abstraction; ARC does not guarantee zeroing; compiler can introduce copies
16. [UniFFI Built-in Types](https://mozilla.github.io/uniffi-rs/latest/types/builtin_types.html) — bytes type mapping
17. [How to Zeroize a Java Object Containing Cryptographic Material](https://codingtechroom.com/question/how-to-zeroize-java-object-cryptographic-material) — JVM zeroing best practices and limitations

---

## Spike Implications (SQ4 Design)

Based on these findings, SQ4 (key material zeroing demonstration) in the spike should test:

1. **Demonstrate `Zeroizing<Vec<u8>>` zeroing in Rust** — Allocate key material, drop it, inspect memory (via unsafe pointer) to confirm zeroing
2. **Demonstrate opaque handle pattern via UniFFI** — Create a CryptoVault object in Rust, expose via UniFFI as an interface, call encrypt/decrypt from Kotlin, confirm key material never appears in Kotlin-side memory dumps
3. **Demonstrate the hardware Keystore crossing** — Pass a 32-byte test value from Kotlin to Rust via UniFFI, confirm Rust receives it correctly, confirm Rust can zero its copy
4. **Document the ring gap** — Show that ring's Ed25519KeyPair fields are NOT zeroed on drop (this is a known limitation to document, not a blocker)

### Decision Criteria Update for SQ4

The original criteria said: *"Key zeroing: Demonstrably works, including at FFI boundary"*

Revised interpretation based on research: Key zeroing demonstrably works **within Rust** using `Zeroizing`. At the FFI boundary, the opaque handle pattern **prevents key material from crossing**. The one exception (hardware Keystore shared secret) has a millisecond exposure window and is zeroed on the Rust side immediately after HKDF. This is the same model Signal uses and should be considered a "Go" for the Rust approach.
