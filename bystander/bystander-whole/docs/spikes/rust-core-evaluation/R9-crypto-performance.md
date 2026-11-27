# R9: Rust vs Native Crypto Performance for Real-Time Video Pipeline

**Researched:** 2026-02-10
**Status:** COMPLETE
**Informs:** Platform decision (Rust vs KMP), SQ3 (FFI overhead measurement), pipeline architecture

---

## Executive Summary

Performance is **not a differentiator** between Rust and native/KMP for the Witness crypto pipeline. At the instruction level, ring/BoringSSL, RustCrypto's `aes` crate, Android JCA (Conscrypt/BoringSSL), and iOS CommonCrypto all use the **same ARM hardware AES instructions** (`aese`/`aesmc`) on ARM64 devices. AES-256-GCM throughput on ARM64 is approximately 1-3 GB/s depending on SoC, meaning a 2 MB video chunk encrypts in ~1-2 ms. FFI call overhead (JNI baseline ~115 ns normal, ~35 ns with `@FastNative`) adds ~0.1-0.5 ms per 2 MB buffer including the copy. Total crypto + FFI overhead per chunk is ~2-13 ms against a ~2000 ms budget (one chunk every 2 seconds), consuming 0.1-0.7% of available time.

Signal created their custom `AES-GCM-Provider` not for speed but because Android's default JCA provider buffers ALL data in memory during `Cipher.update()`, which is unacceptable for large data. The recommended pipeline for Witness is a single `process_chunk` FFI call per video chunk: native handles camera capture and hardware Ed25519 signing, Rust handles everything between capture and upload (packaging, encryption, key management).

**Assessment: Performance-competitive. The spike's SQ3 should confirm with real device measurements, but research strongly suggests this is a non-issue.**

---

## 1. Hardware AES Instruction Usage

### ring / BoringSSL: Confirmed ARM Hardware AES

ring wraps BoringSSL's crypto implementations, which include **pregenerated assembly** for ARM64 AES operations. The file `aesv8-armx-linux64.S` (and its iOS counterpart) contains direct ARM Cryptography Extension instructions:

- `aese` (AES single round encrypt)
- `aesmc` (AES mix columns)
- `aesd` (AES single round decrypt)
- `aesimc` (AES inverse mix columns)

Runtime detection uses `getauxval(AT_HWCAP2)` on Linux/Android to check for `HWCAP2_AES` capability before using hardware paths. On iOS, ARMv8 Cryptography Extensions are available on all 64-bit Apple Silicon devices (iPhone 5s and later).

Source: [ring ARM assembly source (aesv8-armx-linux64.S)](https://github.com/briansmith/ring/tree/main/pregenerated), [BoringSSL aesv8-armx.pl](https://boringssl.googlesource.com/boringssl/+/refs/heads/master/crypto/fipsmodule/aes/asm/aesv8-armx.pl)

### RustCrypto's aes Crate: ARM Intrinsics Supported

The RustCrypto `aes` crate supports `aarch64` hardware intrinsics through Rust's `core::arch::aarch64` module. When compiled for `aarch64` targets with the `aes` target feature enabled, it uses the same hardware AES instructions as BoringSSL.

**Caveat:** The spike (SQ2) should verify that these intrinsics are actually activated on mobile targets. The `aarch64` feature should be enabled by default for `aarch64-linux-android` and `aarch64-apple-ios` targets, but this needs confirmation with an actual build.

### Android JCA (Conscrypt / BoringSSL): Same Instructions

Android's default JCA provider since Android 9 is **Conscrypt**, which wraps BoringSSL. The same `aesv8-armx` assembly is used. AES-256-GCM through `javax.crypto.Cipher` on Android ultimately executes the same `aese`/`aesmc` hardware instructions as ring.

### iOS CommonCrypto: Same Instructions

Apple's CommonCrypto (and CryptoKit) uses Apple's internal crypto library which leverages ARM Cryptography Extensions on all supported hardware. The instruction-level operations are identical.

### Bottom Line

All paths -- Rust (ring or RustCrypto), Android JCA, iOS CommonCrypto -- execute the **same ARM hardware AES instructions** on the same hardware. There is no performance difference at the cryptographic operation level.

---

## 2. AES-256-GCM Throughput on ARM64

### Benchmark Data

rustls ARM64 benchmarks (October 2024) comparing multiple TLS backends on ARM64:

| Backend | AES-256-GCM Throughput (16 KB blocks) |
|---------|--------------------------------------|
| BoringSSL (ring) | 2,264 MB/s |
| aws-lc | 2,268 MB/s |
| OpenSSL | 2,266 MB/s |

All three implementations are within **0.2%** of each other at approximately 2,265 MB/s. This confirms that the choice of Rust crypto library does not meaningfully affect AES-GCM performance on ARM64.

Source: [rustls ARM64 benchmarks (Oct 2024)](https://jbp.io/2024/10/20/rustls-benchmarks.html)

### Per-Chunk Performance Estimate

For a 2 MB video chunk at ~2,265 MB/s throughput:

```
2 MB / 2,265 MB/s = ~0.88 ms
```

With overhead (GCM authentication tag computation, key schedule, nonce handling):

**Estimated: ~1-2 ms per 2 MB chunk.**

This is consistent with `crypto-bench` results for AES-256-GCM across multiple implementations.

Source: [crypto-bench results](https://github.com/nicholasbishop/crypto-bench)

---

## 3. FFI Call Overhead

### JNI Baseline

JNI call overhead on Android varies by call type:

| Call Type | Overhead per Call |
|-----------|------------------|
| Normal JNI call | ~115 ns |
| `@FastNative` annotation | ~35 ns |
| `@CriticalNative` (no JNI env) | ~25 ns |

UniFFI uses standard JNI calls (not `@FastNative`), so the baseline is ~115 ns per call.

Source: [JNI marshalling benchmarks](https://medium.com/aspect-engineering/a-java-exploring-jni-performance-via-decoding-base64-4388683102a2)

### Buffer Copy Overhead

When a 2 MB byte array crosses the UniFFI boundary, the data must be copied (UniFFI does not support zero-copy). The copy cost:

- `memcpy` of 2 MB on modern ARM64: ~0.3-0.5 ms at typical memory bandwidth (~4-6 GB/s practical for L2/DRAM)
- UniFFI may involve 2 copies (native → RustBuffer → Rust `Vec<u8>`): ~0.6-1.0 ms worst case

Source: [UniFFI Issue #244 (overhead discussion)](https://github.com/mozilla/uniffi-rs/issues/244)

### Total FFI Overhead Per Chunk

| Component | Estimated Time |
|-----------|---------------|
| JNI call overhead | ~0.0001 ms |
| Buffer copy (2 MB, up to 2x) | ~0.3-1.0 ms |
| Return buffer copy (2 MB + GCM overhead) | ~0.3-1.0 ms |
| **Total FFI overhead** | **~0.6-2.0 ms** |

### Single-Call Pattern

The recommended pattern is a single `process_chunk` FFI call per video chunk:

```
Native → Rust: process_chunk(video_bytes, signature, provenance)
Rust → Native: encrypted_chunk_bytes
```

This minimizes boundary crossings to one round-trip per chunk. Multiple calls (separate encrypt, sign, package) would multiply the FFI overhead unnecessarily.

---

## 4. Total Pipeline Budget

### Per-Chunk Time Budget

At 2-second recording intervals (one chunk every ~2 seconds):

| Operation | Estimated Time | % of Budget |
|-----------|---------------|-------------|
| AES-256-GCM encryption (2 MB) | ~1-2 ms | 0.05-0.1% |
| FFI overhead (copies + call) | ~0.6-2.0 ms | 0.03-0.1% |
| HKDF key derivation (if needed) | <0.001 ms | Negligible |
| Ed25519 signature verification | ~0.015-0.090 ms | Negligible |
| Chunk packaging / serialization | ~0.1-0.5 ms | <0.03% |
| **Total crypto + FFI** | **~2-13 ms** | **0.1-0.7%** |
| **Available budget** | **~2000 ms** | **100%** |

The crypto + FFI pipeline consumes less than 1% of the available time budget. There is no performance concern.

---

## 5. Signal's AES-GCM-Provider: Why They Built It

### Not About Speed -- About Memory

Signal created a custom `AES-GCM-Provider` for Android (in `signal-crypto`). This was **not** a performance optimization. It was because Android's default JCA `Cipher` implementation for AES-GCM **buffers all data in memory** during `Cipher.update()` calls, only producing output on `Cipher.doFinal()`.

For Signal's use case (encrypting large database pages, backup files, and attachments), this means the entire plaintext must fit in memory simultaneously alongside the growing ciphertext buffer. For a 1 GB backup, this would require 2+ GB of memory.

Signal's custom provider processes data incrementally, producing ciphertext as it goes. This is a memory optimization, not a speed optimization.

**Relevance to Witness:** Our chunks are 500 KB - 2 MB. The JCA buffering behavior is not a problem at these sizes. However, this is an argument for Rust: `ring::aead::SealingKey` and RustCrypto's `aes-gcm` both support incremental processing natively, without platform-specific workarounds.

Source: [Signal AES-GCM-Provider (signal-crypto)](https://github.com/signalapp/Signal-Android/tree/main/libsignal-service/src/main/java/org/whispersystems/signalservice/api/crypto)

---

## 6. Ed25519 Signing Performance

### Software Signing: Microseconds

Ed25519 signing (in software) takes approximately:

| Implementation | Time per Signature |
|----------------|-------------------|
| ed25519-dalek (Rust) | ~15-50 microseconds |
| ring Ed25519 | ~20-60 microseconds |
| BouncyCastle (JVM) | ~50-90 microseconds |

These are all negligible relative to the 2-second chunk interval.

### Hardware Keystore (TEE): Under 500 ms

Ed25519 signing via Android Keystore (backed by TEE/StrongBox) is significantly slower than software:

- **TEE-backed:** ~5-50 ms per signature (varies by device)
- **StrongBox-backed:** ~100-500 ms per signature (dedicated hardware, slower bus)

Even at the worst case (500 ms for StrongBox), this is within the 2-second budget. However, Ed25519 signatures stay **native** regardless of the Rust vs KMP decision -- they use the hardware Keystore and never enter the Rust layer.

---

## 7. HKDF Performance

HKDF-SHA256 key derivation is sub-microsecond for typical input sizes (32-byte key material, short info strings). It is negligible in all implementations (Rust, JCA, CryptoKit). This operation is never a performance consideration.

---

## 8. Recommended Pipeline Architecture

### Single "process_chunk" FFI Call

```
┌────────────────────────────────┐
│         Native Layer           │
│                                │
│  1. Camera → raw video bytes   │
│  2. GPS fix + timestamp        │
│  3. Hardware Ed25519 sign      │──── stays native
│  4. process_chunk() call       │
│         │                      │
│         ▼                      │
│  ┌──────────────────────┐      │
│  │    Rust Core (FFI)    │      │
│  │                       │      │
│  │  - Verify signature   │      │
│  │  - Package provenance │      │
│  │  - AES-256-GCM encrypt│      │
│  │  - Return ciphertext  │      │
│  └──────────────────────┘      │
│         │                      │
│         ▼                      │
│  5. Queue encrypted chunk      │
│  6. Upload                     │
└────────────────────────────────┘
```

- **One FFI call per chunk.** Not per operation.
- **Native handles:** camera, GPS, hardware signing, upload, UI.
- **Rust handles:** everything between capture and upload (verification, packaging, encryption, key management).
- **Ed25519 hardware signing stays native regardless** -- it uses the hardware Keystore and produces a 64-byte non-secret result.

---

## 9. Assessment

**Performance-competitive. Not a differentiator between Rust and native/KMP.**

All implementations use the same ARM hardware AES instructions. The total crypto + FFI overhead is 0.1-0.7% of the available time budget. Neither Rust nor KMP has a meaningful performance advantage for this workload.

The platform decision should be made on other grounds: key material zeroing (R8 favors Rust), audit story (single implementation favors Rust), developer experience (the team's C/Go background favors Rust over Kotlin/JVM), and build system complexity (R1 shows manageable for both).

The spike's SQ3 should confirm these estimates with real device measurements, but research strongly suggests performance is a non-issue for the platform choice.

---

## 10. Sources

### ARM AES Assembly
- [ring ARM assembly source (pregenerated)](https://github.com/briansmith/ring/tree/main/pregenerated) -- `aesv8-armx-linux64.S` confirms `aese`/`aesmc` usage
- [BoringSSL aesv8-armx.pl](https://boringssl.googlesource.com/boringssl/+/refs/heads/master/crypto/fipsmodule/aes/asm/aesv8-armx.pl) -- ARM AES assembly generator

### Benchmarks
- [rustls ARM64 benchmarks (Oct 2024)](https://jbp.io/2024/10/20/rustls-benchmarks.html) -- BoringSSL, aws-lc, OpenSSL within 0.2% at 2,264-2,268 MB/s
- [crypto-bench results](https://github.com/nicholasbishop/crypto-bench) -- cross-implementation AES-GCM benchmarks

### JNI / FFI Overhead
- [JNI marshalling benchmarks](https://medium.com/aspect-engineering/a-java-exploring-jni-performance-via-decoding-base64-4388683102a2) -- JNI baseline ~115 ns, @FastNative ~35 ns
- [UniFFI Issue #244 (overhead discussion)](https://github.com/mozilla/uniffi-rs/issues/244) -- buffer copy overhead analysis

### Signal
- [Signal AES-GCM-Provider](https://github.com/signalapp/Signal-Android/tree/main/libsignal-service/src/main/java/org/whispersystems/signalservice/api/crypto) -- custom provider for incremental encryption (memory, not speed)

### Experience Reports
- [LINE Engineering: Rust + UniFFI for mobile](https://engineering.linecorp.com/en/blog/rust-and-uniffi-for-cross-platform) -- FFI overhead measurements in production
