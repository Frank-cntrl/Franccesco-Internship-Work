# R2: ring/BoringSSL on Mobile Targets — Research Findings

**Research date:** 2026-02-10
**Question:** Does the `ring` crate compile and work correctly on Android and iOS mobile targets?
**Verdict:** Manageable friction, not a red flag -- but with a critical caveat about maintenance status.

---

## 1. Which Targets Are Confirmed Working

### Android

| Target | CI Status | Notes |
|--------|-----------|-------|
| `aarch64-linux-android` | Built in CI, SDK 26, API level 21 | Primary target. Works with NDK 25+. |
| `armv7-linux-androideabi` | Built and tested in CI via emulator, API level 18 | Tested in emulator. |
| `x86_64-linux-android` | Not explicitly mentioned in ring's CI | Likely works (x86_64 assembly is well-tested). Untested in ring's own CI. |
| `i686-linux-android` | Not mentioned | Lower priority for Witness (no 32-bit x86 Android devices in scope). |

**Source:** [ring README](https://github.com/briansmith/ring/blob/master/README.md) — "ARMv7 Android is built in CI using SDK version 26 targeting API level 18 (Android 4.3+)" and "AArch64 Android is built in CI using SDK version 26 targeting API level 21 (Android 5.0)."

### iOS

| Target | CI Status | Notes |
|--------|-----------|-------|
| `aarch64-apple-ios` | Built in CI but tests NOT run | Tests blocked on having M1 Mac CI runners. Build passes. |
| `aarch64-apple-ios-sim` | Not explicitly mentioned | Simulator target; should work since it shares Apple ABI. Needs spike verification. |
| `x86_64-apple-ios` | Mentioned as needing CI addition | For Intel Mac simulators. Lower priority (Apple Silicon is the norm now). |

**Source:** [ring issue #184](https://github.com/briansmith/ring/issues/184) — "aarch64-apple-ios is now built in CI/CD but the tests are not run."

### Summary

The two targets most critical for Witness (`aarch64-linux-android` and `aarch64-apple-ios`) both build in ring's CI. Android ARM64 is tested in emulator. iOS ARM64 builds but tests are not run in CI. Both need spike verification on real devices.

---

## 2. Known Issues and Their Severity

### Android NDK Compatibility (RESOLVED)

**The big historical issue:** NDK 23+ removed GNU binutils (specifically `aarch64-linux-android-ar`), which broke ring's build process. This was a genuine show-stopper at the time.

**Resolution:** Fixed in [ring PR #1522](https://github.com/briansmith/ring/issues/1206) (October 2022). Ring updated to work with NDK 25 and use `llvm-ar` instead of the removed GNU `ar`. The fix shipped in ring 0.16.x and is present in all 0.17.x versions.

**Workaround (if needed):** Set environment variables:
```
AR_aarch64_linux_android=${ANDROID_NDK_HOME}/toolchains/llvm/prebuilt/{SYSTEM}/bin/llvm-ar
```

**Current status:** Non-issue with ring 0.17.x and NDK 25+. Resolved.

**Sources:**
- [NDK 23 missing aarch64-linux-android-ar (issue #1206)](https://github.com/briansmith/ring/issues/1206)
- [Fails to cross-compile for aarch64-linux-android (issue #1050)](https://github.com/briansmith/ring/issues/1050)
- [ring-0.16.20 build error for Android (issue #1193)](https://github.com/briansmith/ring/issues/1193)

### Tauri/Ring 0.17.8 Android Build Failure (UNCLEAR)

A [Tauri issue from November 2024](https://github.com/tauri-apps/tauri/issues/11780) reports `could not find native static library 'ring_core_0_17_8_'` when building for `aarch64-linux-android`. This was filed as "needs triage" and may be a Tauri-specific build configuration issue rather than a ring issue. Ring has since released 0.17.9 through 0.17.14.

**Severity:** Low. Likely environment/toolchain configuration issue, not a fundamental ring bug.

### `__ANDROID_API__` Macro Redefinition (RESOLVED)

When using `cargo-ndk`, the `__ANDROID_API__` macro could be defined twice (once by NDK headers, once by the build flags), causing `-Werror` failures. This was [resolved in cargo-ndk](https://github.com/bbqsrc/cargo-ndk/issues/76).

**Severity:** Non-issue with current cargo-ndk versions.

### iOS Build — No Known Current Issues

For ring 0.17.x on `aarch64-apple-ios`, I found no open issues specific to iOS device builds. Historical issues (Clang version incompatibility, assembly format problems) were from ring 0.16.x and appear resolved in 0.17.x. The `aarch64-apple-ios` target builds in ring's CI.

**Caveat:** iOS tests are not run in ring's CI (no M1 Mac runner). The spike MUST verify actual runtime behavior on iOS.

### Overall Issue Severity

All the major Android NDK issues are historical (resolved in ring 0.17.x + NDK 25+). No current open issues suggest fundamental mobile compilation problems. The historical pattern was: NDK makes breaking change -> ring catches up within a few months -> issue is closed. This is normal for any library that compiles C/assembly for Android.

---

## 3. C Compiler / Cross-Compilation Complexity

### How ring's Build Works

Ring uses the `cc` Rust crate in its `build.rs` to compile BoringSSL's C and assembly code. The process:

1. `build.rs` detects the target architecture via `CARGO_CFG_TARGET_OS` and `CARGO_CFG_TARGET_ARCH`
2. For Android targets, ring treats them as "Linux ABI" (same assembly format as Linux)
3. For iOS targets, ring treats them as "Apple ABI" (same assembly format as macOS)
4. The `cc` crate finds the appropriate cross-compiler from the environment
5. Pregenerated PerlAsm assembly files are compiled for the target architecture

**Source:** [ring build.rs on docs.rs](https://docs.rs/crate/ring/latest/source/build.rs)

### What You Need to Configure

**For Android (via cargo-ndk):**
- Install Android NDK (25 or later recommended)
- Set `ANDROID_NDK_HOME` environment variable
- Install Rust targets: `rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android`
- Use `cargo-ndk`: `cargo ndk --target aarch64-linux-android -- build`
- cargo-ndk auto-detects NDK location and sets up the cross-compiler

**For iOS:**
- Xcode with command line tools (provides the Apple Clang cross-compiler)
- Install Rust targets: `rustup target add aarch64-apple-ios aarch64-apple-ios-sim`
- Compile with: `cargo build --target aarch64-apple-ios`
- The `cc` crate should auto-detect Xcode's toolchain

**Source:** [ring BUILDING.md](https://github.com/briansmith/ring/blob/master/BUILDING.md) — "For Android, `__ANDROID_API__` must be defined with a minimum value of 21 on 64-bit targets or 18 on 32-bit targets."

### Ring 0.17 Improvement: Vanilla C Fallback

In ring 0.17.0, a **vanilla C implementation** was added for every architecture as a fallback. This was done to enable WASM and RISC-V targets, but it also means that if assembly compilation fails for any reason on a mobile target, there is a C-only fallback path. This significantly reduces the risk of build failures from assembly format issues.

**Source:** [ring on crates.io](https://crates.io/crates/ring) — "In 0.17.0, a vanilla C version of the code was made available for every architecture."

### Complexity Assessment

**Compared to native-only (no cross-compilation):** Yes, more complex. You need an NDK, cross-compilation targets, and environment setup.

**Compared to ANY C/C++ library on Android/iOS:** This is standard. Any library with C code (OpenSSL, SQLCipher, FFmpeg, etc.) faces the same cross-compilation requirements. ring's `build.rs` + `cc` crate automates most of this.

**Compared to KMP (pure Kotlin/Swift):** More setup required. KMP needs only the JDK and Gradle for Android, Xcode for iOS. Rust adds: Rust toolchain, NDK, cargo-ndk, target installation. This is a one-time setup cost, not ongoing friction.

**Verdict:** Standard cross-compilation complexity. cargo-ndk + ring 0.17.x handle it well. Not a nightmare, not zero-effort.

---

## 4. ARM Hardware Acceleration Status

### What ring/BoringSSL Supports on ARM64

Ring inherits BoringSSL's ARM64 hardware acceleration. The crate detects CPU capabilities at runtime and uses optimized code paths:

| Feature | Hardware Instruction | Status in ring |
|---------|---------------------|----------------|
| AES encryption | ARMv8 AES instructions (`HWCAP2_AES`) | Supported. Pregenerated assembly (`aesv8-armx-linux64.S`) uses hardware AES. |
| GCM multiplication | PMULL (Polynomial Multiply Long) | Supported. `HWCAP2_PMULL` detected. |
| SHA-256 | ARMv8 SHA2 instructions | Supported. `HWCAP2_SHA2` detected. |
| SHA-1 | ARMv8 SHA1 instructions | Supported. `HWCAP2_SHA1` detected. |
| NEON SIMD | ARM NEON vector instructions | Used for vperm-based AES fallback and other operations. |

**Source:** [ring include/openssl/arm_arch.h](https://docs.rs/crate/ring/latest/source/include/openssl/arm_arch.h) — defines `ARMV8_AES`, `ARMV8_PMULL`, `ARMV8_SHA1`, `ARMV8_SHA256` capability flags.

### What This Means for Witness

- **AES-256-GCM** (video chunk encryption): Hardware-accelerated on all modern Android/iOS ARM64 devices. BoringSSL's assembly uses the same ARM Cryptography Extensions that the OS-level crypto uses. Performance should be competitive with native JCA/CommonCrypto.
- **SHA-256** (used in HKDF): Hardware-accelerated.
- **Ed25519 / X25519**: These use Curve25519 operations. ring includes optimized assembly for ARM64 Curve25519 operations. Not "hardware instructions" per se (no dedicated CPU instructions for Curve25519), but highly optimized assembly that uses NEON.

**Key insight:** ring/BoringSSL uses the SAME hardware crypto instructions that Android's JCA and iOS's CommonCrypto use. The performance gap between "ring via FFI" and "native platform crypto" should be minimal for AES-GCM, because both ultimately execute the same ARM hardware instructions. The spike benchmark (SQ3) should confirm this.

---

## 5. RustCrypto as Fallback Assessment

If ring proves problematic on mobile, RustCrypto is the fallback. Here's the assessment:

### RustCrypto Crates We Would Need

| Algorithm | ring | RustCrypto equivalent | Status |
|-----------|------|----------------------|--------|
| AES-256-GCM | `ring::aead` | `aes-gcm` crate | Pure Rust. Production-ready. |
| HKDF-SHA256 | `ring::hkdf` | `hkdf` crate | Pure Rust. Production-ready. |
| Ed25519 | `ring::signature` | `ed25519-dalek` | Pure Rust. Widely used. Now under `curve25519-dalek` mono-repo. |
| X25519 | `ring::agreement` | `x25519-dalek` | Pure Rust. Production-ready. |
| ChaCha20-Poly1305 | `ring::aead` | `chacha20poly1305` | Pure Rust. RFC 8439 compliant. Supports XChaCha20. |
| Argon2id | Not in ring | `argon2` crate | Pure Rust. Already needed regardless. |

### RustCrypto Advantages

1. **No C compiler required.** Pure Rust compiles with just `rustc`. Zero cross-compilation complexity for the crypto layer.
2. **Broader platform support.** Works on any target Rust supports, including WASM, RISC-V, exotic architectures.
3. **`no_std` support.** Most crates support `no_std`, meaning they work in constrained environments.
4. **No assembly files.** No PerlAsm, no pregenerated `.S` files, no architecture-specific build paths to break.
5. **Signal uses RustCrypto.** libsignal uses "RustCrypto's where we can" for their crypto operations. This is strong precedent.

**Source:** [libsignal README](https://github.com/signalapp/libsignal) — "We use RustCrypto's where we can but sometimes have differing needs."

### RustCrypto Disadvantages

1. **No hardware AES acceleration on ARM64.** Pure Rust AES-GCM does NOT use ARM Cryptography Extensions. It uses a constant-time software implementation (bitsliced or vperm). This is significantly slower than hardware AES. For small operations (HKDF, key derivation), irrelevant. For encrypting 500KB-2MB video chunks continuously, this MATTERS.
   - **Mitigation:** The `aes` crate in RustCrypto DOES have an `aarch64` feature that uses ARM AES intrinsics via Rust's `core::arch::aarch64` module. This was added via [RustCrypto issue #10](https://github.com/RustCrypto/block-ciphers/issues/10). Need to verify this works on Android/iOS.
2. **Ed25519-dalek has had supply chain issues.** The `ed25519-dalek` crate had a [dependency confusion incident](https://blog.phylum.io/rust-crate-backdoor/) in 2023. The crate has since been reorganized under the `curve25519-dalek` monorepo with better governance. But this is a data point about ecosystem maturity.
3. **API instability.** RustCrypto has been criticized for complex trait hierarchies and occasional breaking API changes. The Lobsters discussion noted "API instability and complex trait hierarchies" as a concern.
4. **No single audit scope.** ring wraps a single, audited library (BoringSSL). RustCrypto is many independent crates — auditing coverage is fragmented.

### Fallback Verdict

RustCrypto is a viable fallback, especially given that Signal uses it. The main risk is AES-GCM performance for video chunks if hardware acceleration doesn't work on mobile. The spike should test both ring and RustCrypto's `aes-gcm` with hardware features enabled, to have a fallback plan ready.

---

## 6. Critical Caveat: ring Maintenance Status

### RUSTSEC-2025-0007: ring is Unmaintained

On **February 20, 2025**, ring's sole maintainer Brian Smith [announced an indefinite hiatus](https://github.com/briansmith/ring/discussions/2414). A [RustSec advisory (RUSTSEC-2025-0007)](https://rustsec.org/advisories/RUSTSEC-2025-0007.html) was published the next day.

**What happened next:**
1. Smith granted crates.io ownership to the **rustls team** (specifically `ctz`, the creator of rustls).
2. The rustls team committed to **security-only maintenance** for ring.
3. The advisory was subsequently **withdrawn** ("should be ignored, kept only for reference").
4. Ring 0.17.11 through 0.17.14 were released (March 2025), indicating active releases continued.
5. As of the advisory withdrawal, things were described as "more-or-less back to how they were before."

**Source:** [RUSTSEC-2025-0007](https://rustsec.org/advisories/RUSTSEC-2025-0007.html), [Taking a break discussion](https://github.com/briansmith/ring/discussions/2414), [Lobsters discussion](https://lobste.rs/s/yclvqy/ring_is_unmaintained)

### What This Means for Witness

**Short-term (prototype through MVP):** Low risk. Ring 0.17.x is stable, functional, and receiving security patches from the rustls team. For the algorithms Witness needs (AES-GCM, HKDF, Ed25519, X25519), ring's implementation is mature and unlikely to need feature changes.

**Medium-term (post-MVP):** Moderate risk. If a new NDK version or Xcode version breaks ring's build, who fixes it? The rustls team committed to "security maintenance," not "platform compatibility maintenance." However:
- The rustls team uses ring for rustls itself (a widely-used TLS library), so they have strong incentive to keep it building.
- AWS maintains `aws-lc-rs` as an API-compatible alternative to ring. It supports [aarch64-apple-ios and aarch64-linux-android](https://aws.github.io/aws-lc-rs/platform_support.html) as tested platforms. This is a drop-in escape hatch.

**Long-term:** The Rust crypto ecosystem is consolidating around three options:
1. **ring** (security-maintained by rustls team)
2. **aws-lc-rs** (API-compatible with ring, actively maintained by AWS, also wraps C/BoringSSL fork)
3. **RustCrypto** (pure Rust, many crates, used by Signal)
4. **graviola** (pure Rust, by rustls creator `ctz`, aarch64+x86_64 only, very new)

Witness can start with ring and migrate to aws-lc-rs (drop-in) or RustCrypto (API change) if needed. The algorithms are standardized — only the Rust API changes.

### Alternative: aws-lc-rs

[aws-lc-rs](https://github.com/aws/aws-lc-rs) is worth noting as a direct ring alternative:
- API-compatible with ring (designed as a drop-in replacement)
- Maintained by AWS Cryptography team
- Supports `aarch64-apple-ios` (builds and tests) and `aarch64-linux-android` (builds and tests)
- Requires CMake + bindgen for mobile targets (more build dependencies than ring)
- Backed by corporate resources (AWS), not a single maintainer

**Source:** [aws-lc-rs platform support](https://aws.github.io/aws-lc-rs/platform_support.html)

---

## 7. Overall Assessment

### Solved Problem, Manageable Friction, or Red Flag?

**Assessment: Manageable friction, trending toward solved.**

Here's the breakdown:

| Factor | Rating | Explanation |
|--------|--------|-------------|
| Android compilation | Solved | NDK issues resolved in ring 0.17.x + NDK 25+. cargo-ndk automates setup. |
| iOS compilation | Mostly solved | Builds in CI. Tests not run in ring's CI. Needs spike verification. |
| C cross-compilation complexity | Manageable | Standard for any C library. cargo-ndk + cc crate handle it. One-time setup. |
| ARM hardware acceleration | Solved | BoringSSL uses ARM AES/SHA/NEON instructions. Same hardware path as native crypto. |
| Maintenance risk | Manageable with escape hatch | rustls team maintaining. aws-lc-rs is drop-in alternative. RustCrypto as pure-Rust fallback. |
| RustCrypto fallback | Viable | Signal uses it. Pure Rust eliminates C compilation. AES-GCM performance needs verification. |

### What Should Change in the Spike Design

Based on these findings, the spike should:

1. **Test ring on both platforms first** (as planned in SQ2). This is the happy path.
2. **Also test RustCrypto's `aes-gcm` with `aarch64` feature** as a fallback benchmark. If ring works, great. If ring has issues, we need to know RustCrypto's AES-GCM performance on ARM64 mobile.
3. **Verify iOS runtime behavior** — ring builds for iOS but tests aren't run in ring's CI. The spike must run ring operations on an actual iOS device/simulator.
4. **Document the NDK version used** — the spike should record which NDK version works, so the build is reproducible.
5. **Note the aws-lc-rs escape hatch** — if ring causes pain during the spike, try swapping to aws-lc-rs (API-compatible) before concluding "Rust crypto on mobile doesn't work."

### Bottom Line

Ring on mobile is not a nightmare. It's not zero-effort either. The historical NDK breakage was real and painful, but it's been fixed for years. The maintenance situation is the biggest concern, but the ecosystem has responded with multiple alternatives. For Witness's use case (AES-GCM, HKDF, Ed25519, X25519 on ARM64 Android/iOS), ring 0.17.x should work. The spike will confirm.

The strongest signal: **Signal's libsignal ships Rust crypto to both Android and iOS**, builds for `armeabi-v7a, arm64-v8a, x86, and x86_64` Android targets, and uses RustCrypto where possible. If Signal can do it at scale, Witness can do it for a prototype.

---

## Sources

### ring GitHub Issues (Android)
- [NDK 23 missing aarch64-linux-android-ar (#1206)](https://github.com/briansmith/ring/issues/1206)
- [Fails to cross-compile for aarch64-linux-android (#1050)](https://github.com/briansmith/ring/issues/1050)
- [ring-0.16.20 build error for Android (#1193)](https://github.com/briansmith/ring/issues/1193)
- [cargo-ndk ring v0.16.20 build failure (#76)](https://github.com/bbqsrc/cargo-ndk/issues/76)
- [Tauri ring_core_0_17_8 not found (#11780)](https://github.com/tauri-apps/tauri/issues/11780)

### ring GitHub Issues (iOS)
- [Build and testing for iOS (#184)](https://github.com/briansmith/ring/issues/184)
- [Build fail on Apple Silicon (#1163)](https://github.com/briansmith/ring/issues/1163)

### ring Documentation
- [ring README](https://github.com/briansmith/ring/blob/master/README.md)
- [ring BUILDING.md](https://github.com/briansmith/ring/blob/master/BUILDING.md)
- [ring build.rs source](https://docs.rs/crate/ring/latest/source/build.rs)
- [ring RELEASES.md](https://github.com/briansmith/ring/blob/main/RELEASES.md)
- [ring on crates.io](https://crates.io/crates/ring)

### Maintenance Status
- [RUSTSEC-2025-0007 advisory](https://rustsec.org/advisories/RUSTSEC-2025-0007.html)
- [Brian Smith: Taking a break (discussion #2414)](https://github.com/briansmith/ring/discussions/2414)
- [Lobsters: Ring is unmaintained](https://lobste.rs/s/yclvqy/ring_is_unmaintained)
- [ring 0.16.20 unmaintained (discussion #2450)](https://github.com/briansmith/ring/discussions/2450)

### Alternatives
- [aws-lc-rs platform support](https://aws.github.io/aws-lc-rs/platform_support.html)
- [aws-lc-rs GitHub](https://github.com/aws/aws-lc-rs)
- [graviola GitHub](https://github.com/ctz/graviola)
- [RustCrypto GitHub](https://github.com/RustCrypto)
- [RustCrypto chacha20poly1305](https://github.com/RustCrypto/AEADs/tree/master/chacha20poly1305)
- [RustCrypto hardware AES for ARM (#10)](https://github.com/RustCrypto/block-ciphers/issues/10)

### Signal / libsignal
- [libsignal GitHub](https://github.com/signalapp/libsignal) — "We use RustCrypto's where we can"
- [libsignal-protocol on crates.io](https://crates.io/crates/libsignal-protocol/dependencies)

### Build Tooling
- [cargo-ndk GitHub](https://github.com/bbqsrc/cargo-ndk)
- [cargo-ndk on crates.io](https://crates.io/crates/cargo-ndk)

### Criticism of ring
- [Do Not Use ring (or rustls)](https://npmccallum.gitlab.io/post/do-not-use-ring-or-rustls/) — 2020 criticism of maintenance practices
- [ring is a bad dependency (libp2p #1396)](https://github.com/libp2p/rust-libp2p/issues/1396)
- [Why Not RustCrypto? (Brian Smith's response)](https://briansmith.org/why-not-rustcrypto)
