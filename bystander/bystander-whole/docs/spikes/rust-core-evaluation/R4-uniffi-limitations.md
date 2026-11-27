# R4: UniFFI Limitations and Dependency Risk — Research Findings

**Researched:** 2026-02-10
**Research question:** What are UniFFI's known limitations, especially for passing binary data across FFI? What's the fallback if UniFFI doesn't work?
**Confidence:** HIGH for documented facts, MEDIUM for performance estimates (no published benchmarks exist for our exact use case)

---

## 1. Binary Data / Byte Array Handling

### How UniFFI Handles bytes

UniFFI has a dedicated `bytes` built-in type that maps to `Vec<u8>` in Rust. In foreign languages it maps to:
- **Kotlin:** `ByteArray`
- **Swift:** `Data`
- **Python:** `bytes`

Source: [UniFFI Built-in Types](https://mozilla.github.io/uniffi-rs/0.27/udl/builtin_types.html)

### Copy Semantics and Serialization

**This is the critical finding.** UniFFI's documentation explicitly states:

> "UniFFI currently passes structured data over the FFI by serializing it to a byte buffer, favouring ease of implementation and understanding over performance."

Source: [UniFFI Design Principles](https://mozilla.github.io/uniffi-rs/latest/internals/design_principles.html)

The `bytes` type is handled identically to `sequence<u8>` internally. Both serialize into a `RustBuffer` containing:
1. A 32-bit signed integer for item count
2. Serialized byte values in sequence

Source: [UniFFI Lifting and Lowering](https://mozilla.github.io/uniffi-rs/latest/internals/lifting_and_lowering.html)

The `RustBuffer` struct decomposes a `Vec<u8>` into its raw parts (buffer pointer, length, capacity) and passes those as a C-compatible struct. This means:
- Data is **copied** when crossing the boundary (not zero-copy)
- A 1MB video chunk crossing the FFI boundary involves at least one full copy

Source: [RustBuffer documentation](https://docs.rs/uniffi/latest/uniffi/ffi/rustbuffer/struct.RustBuffer.html)

### Performance Estimate for Our Use Case

No published benchmarks exist for UniFFI byte transfer at our buffer sizes (500KB-2MB). However, we can estimate:

- `memcpy` of 1MB on modern ARM64 hardware: approximately **150-200 microseconds** at typical memory bandwidth (~6-7 GiB/s)
- Our pipeline: one chunk every ~2 seconds
- Even with 2-3 copies (serialize on one side, deserialize on other), total overhead: **< 1 millisecond** for a 1MB chunk
- Compared to AES-256-GCM encryption time for 1MB (several milliseconds on ARM64), the copy overhead is likely **< 10% of total operation time**

**Assessment:** The copy overhead is almost certainly acceptable for our 2-second chunk interval. This is NOT a bottleneck. The spike (SQ3) should confirm with actual measurements on device.

### Recent Optimizations

UniFFI has improved buffer handling over time:
- Kotlin and Python bindings now grow the target buffer on-demand rather than pre-calculating size (Issue [#251](https://github.com/mozilla/uniffi-rs/issues/251))
- Swift bindings still copy into a local byte array then copy into RustBuffer (as of late 2025)
- There is no zero-copy path for binary data in UniFFI

Source: [UniFFI Issue #251](https://github.com/mozilla/uniffi-rs/issues/251), [Issue #244](https://github.com/mozilla/uniffi-rs/issues/244)

---

## 2. Known Limitations and Unsupported Patterns

### What UniFFI Does NOT Support

| Limitation | Impact on Witness | Severity |
|-----------|------------------|----------|
| **No generics** in exposed interfaces | Low. Our crypto API is concrete types. | LOW |
| **No lifetimes/borrows** across FFI | Low. We pass owned data, not references. | LOW |
| **No returning borrowed data** from functions | Low. We return owned `Vec<u8>`, not `&[u8]`. | LOW |
| **No streaming/iterator patterns** natively | Medium. We process chunks atomically, not streaming. But if we ever wanted streaming encryption, we'd need a different pattern. | MEDIUM |
| **Records/enums copied by value** across FFI | Low. We primarily pass byte arrays and scalars, not large record hierarchies. | LOW |
| **No associated types on traits** | Low. Not needed for our API surface. | LOW |
| **Generic methods cannot be exposed** | Low. API will use concrete types. | LOW |
| **Remote interface types limited** | Low. All our types are defined in our crate. | LOW |

Sources: [UniFFI Traits docs](https://mozilla.github.io/uniffi-rs/latest/types/uniffi_traits.html), [Issue #2126](https://github.com/mozilla/uniffi-rs/issues/2126)

### Kotlin/JNA Stability Issues

There are known stability issues with UniFFI's JNA-based Kotlin bindings on Android. The UniFFI team has been actively working on:
1. A **pointer-only FFI experiment** ([Issue #2752](https://github.com/mozilla/uniffi-rs/issues/2752)) to address Android crashes by simplifying data exchange to pointer-based passing
2. A **JNI library replacement** ([Issue #2672](https://github.com/mozilla/uniffi-rs/issues/2672)) to replace JNA entirely with direct JNI calls, which would be faster and give more low-level control

**This is a yellow flag.** The current JNA-based Android path has known stability issues being actively addressed. The spike should specifically test for any crash patterns on Android.

### Version Matching Requirement

The version of `uniffi-bindgen` must exactly match the version of the `uniffi` runtime dependency. Mismatches produce unhelpful error messages. This is a build system annoyance, not a blocker.

---

## 3. Memory Lifecycle Across the Boundary

### Ownership Model

- **Rust allocates, Rust frees:** `RustBuffer` structs are allocated by Rust and must be returned to Rust for freeing. They do NOT implement `Drop` because they're intended to leave Rust's ownership system.
- **Foreign code can write into** a RustBuffer (within its capacity) but cannot deallocate it directly.
- **Explicit lifecycle:** Foreign code must either pass the buffer back to Rust via a function call, or call `uniffi_rustbuffer_free` to destroy it.
- **Generated bindings handle this:** The generated Kotlin/Swift code manages the lifecycle automatically. Users of the generated API don't need to manually free buffers.

Source: [RustBuffer docs](https://docs.rs/uniffi_core/latest/uniffi_core/ffi/rustbuffer/struct.RustBuffer.html)

### Key Material Implications

When a `Vec<u8>` containing key material crosses from Rust to Kotlin/Swift:
1. Rust serializes the data into a RustBuffer (copy #1)
2. Generated binding code reads the buffer and creates a native object (Kotlin `ByteArray` / Swift `Data`) (copy #2)
3. The RustBuffer is freed on the Rust side
4. The native-side copy is now managed by the GC (Kotlin) or ARC (Swift)

**The Rust side can be zeroed** (via `zeroize` crate before serialization, or by zeroing the RustBuffer). **The native side cannot be reliably zeroed** because:
- Kotlin: JVM GC may copy the `ByteArray` during collection
- Swift: ARC-managed `Data` is better (no copying GC), but still not guaranteed

This is a known limitation. R8 research (key material zeroing) should explore this further. The mitigation is: minimize key material crossing the boundary. Keep keys inside Rust as much as possible.

---

## 4. Comparison with Alternatives

### UniFFI vs cbindgen vs Diplomat vs Manual JNI

| Criterion | UniFFI | cbindgen | Diplomat | Manual JNI/Swift C |
|-----------|--------|----------|----------|-------------------|
| **Generated languages** | Kotlin, Swift, Python, Ruby (+ community C#, Go) | C/C++ headers (then manual wrappers) | C, C++, JS/TS, Dart, Kotlin, Python | Platform-specific only |
| **API definition** | Proc macros or UDL file | Parses `extern "C"` functions | Proc macros | Hand-written |
| **Binary data** | Serialized copy via RustBuffer | Raw pointers (zero-copy possible) | Raw pointers via C ABI | Direct buffer access |
| **Async support** | Yes (Kotlin suspend, Swift async) | No | No | Manual |
| **Learning curve** | Low-medium | Low (if you know C FFI) | Medium | High (JNI is notoriously error-prone) |
| **Boilerplate** | Minimal (generated) | Medium (C headers + manual wrappers) | Low-medium (generated) | Very high |
| **Maturity for mobile** | Production (Firefox, Element, Bitwarden) | Production (many projects) | Experimental (Kotlin support newer) | Production (Signal) |
| **Swift support quality** | Good (first-class) | Via C interop (manual wrapping) | Indirect (via C) | Good (Swift C interop is clean) |
| **Kotlin support quality** | Good but JNA stability issues being addressed | Via JNI (manual wrapping) | Newer, less proven | Direct (but manual) |
| **Error handling** | Rich (Result types, custom errors) | Manual | Limited (panic issues noted) | Manual |
| **Maintenance burden** | Low (bindings regenerated automatically) | Medium (manual wrappers need updating) | Low-medium | High |

Sources: [cbindgen GitHub](https://github.com/mozilla/cbindgen), [Diplomat GitHub](https://github.com/rust-diplomat/diplomat), [Tweede Golf blog on Diplomat](https://tweedegolf.nl/en/blog/131/mix-in-rust-delegating-ffi-definitions-to-diplomat), [Forgestream cross-platform blog](https://forgestream.idverse.com/blog/20251105-crossplatform-business-logic-in-rust/)

### Signal's Approach (Manual Custom Macros)

Signal's libsignal-client uses **neither UniFFI nor any off-the-shelf tool**. They built custom `bridge_fn` macros that generate JNI, FFI (C), and Node bindings simultaneously from annotated Rust functions. This gives them maximum control but is a significant engineering investment that only makes sense at Signal's scale.

Source: [libsignal GitHub](https://github.com/signalapp/libsignal), [libsignal bridge macros docs](https://jrose-signal.github.io/rendered-docs/libsignal_bridge_macros/)

### Recommendation

UniFFI is the right starting choice for a 1-person team. cbindgen requires writing platform-specific wrappers manually for both Kotlin and Swift, which doubles the maintenance surface. Diplomat's Kotlin support is newer and less proven. Manual JNI is the fallback, not the starting point.

---

## 5. Maturity Assessment

### Version History and Release Cadence

| Version | Date | Notes |
|---------|------|-------|
| v0.31.0 | 2026-01-14 | `uniffi::generate` function, expanded record/enum methods |
| v0.30.0 | 2025-10-08 | JNA direct mapping for Kotlin, overhauled trait handling |
| v0.29.4 | 2025-07-24 | Patch release |
| v0.29.3 | 2025-06-06 | Patch release |
| v0.29.2 | 2025-05-05 | Patch release |
| v0.29.1 | 2025-03-18 | Patch release |
| v0.29.0 | 2025-02-06 | Major release |

**Release cadence:** Quarterly major releases, with patch releases in between. 62 versions published total on crates.io. 4.5M+ downloads.

Source: [UniFFI CHANGELOG](https://github.com/mozilla/uniffi-rs/blob/main/CHANGELOG.md), [crates.io/crates/uniffi](https://crates.io/crates/uniffi)

### GitHub Health

- **Stars:** ~3.1k (growing)
- **Open issues:** ~255 (active engagement, not abandonment)
- **Recent commits:** Active through January 2026
- **MSRV:** Rust 1.87+, CI tests against 1.90

Source: [UniFFI GitHub](https://github.com/mozilla/uniffi-rs)

### Mozilla Investment

Mozilla continues to actively invest in UniFFI. Key evidence:
- Used in Firefox mobile and desktop browsers for hundreds of millions of users
- December 2024: Mozilla co-released UniFFI for React Native with Filament
- `mozilla/application-services` depends heavily on UniFFI
- v0.31.0 released January 2026 with new features, not just maintenance

Source: [Mozilla Hacks blog](https://hacks.mozilla.org/2024/12/introducing-uniffi-for-react-native-rust-powered-turbo-modules/), [application-services GitHub](https://github.com/mozilla/application-services)

### Production Users (Confirmed)

| Organization | Product | Use Case |
|-------------|---------|----------|
| **Mozilla** | Firefox (mobile + desktop) | Sync, application services |
| **Element/Matrix** | Element X (iOS + Android) | End-to-end encryption (matrix-sdk-crypto-ffi) |
| **Bitwarden** | Mobile apps | Password vault, encrypted data management |
| **Android AOSP** | System components | (Mentioned but not detailed) |

Sources: [Element blog](https://element.io/blog/meet-element-r-our-new-unified-crypto-implementation/), [matrix-sdk-crypto-ffi](https://lib.rs/crates/matrix-sdk-crypto-ffi), [Bitwarden SDK](https://github.com/bitwarden/sdk-internal)

**The Element/Matrix use case is particularly relevant to Witness** -- they use UniFFI to expose a Rust crypto library (end-to-end encryption) to both iOS and Android mobile apps. This is architecturally almost identical to our use case.

---

## 6. Fallback Plan Viability

### Can We Start with UniFFI and Drop to Manual for Hot Paths?

**Yes.** This is explicitly possible and has been confirmed:

1. **UniFFI and manual JNI can coexist in the same Rust library.** You can use `#[unsafe(export_name = "Java_com_xxx_xxx")]` to define manual JNI entry points alongside UniFFI's generated bindings.

2. **The Rust core is the same either way.** UniFFI generates the binding layer, not the core logic. Replacing UniFFI bindings with manual bindings for specific functions doesn't require changing the Rust crypto code.

3. **Custom `FfiConverter` trait.** UniFFI allows implementing custom `FfiConverter` for types that need special handling, potentially bypassing the default serialization for specific cases.

4. **Architecture supports incremental migration:** You can have 95% of the API through UniFFI and manually write the 5% that needs zero-copy or special handling.

Source: [UniFFI FfiConverter traits](https://mozilla.github.io/uniffi-rs/latest/internals/ffi_converter_traits.html), [Mixing JNI with UniFFI](https://github.com/mozilla/uniffi-rs/issues/2672)

### Migration Path if UniFFI Fails Entirely

If UniFFI proves unworkable (very unlikely given production users), the migration path is:

1. **Keep the Rust core unchanged**
2. **Replace UniFFI with cbindgen** to generate C headers
3. **Write Swift wrappers** using Swift's C interop (clean, well-documented)
4. **Write Kotlin wrappers** using JNI (more work, error-prone, but well-understood)
5. Estimated cost: 2-4 days to replace all bindings, depending on API surface size

This is painful but not catastrophic because the Rust core code is unaffected.

### What Would Actually Trigger a Fallback?

The most likely trigger is NOT binary data performance (our analysis shows copies are fast enough). The most likely triggers would be:
1. **JNA stability crashes on Android** in production (ongoing issue being addressed)
2. **Build system integration breakage** after an NDK or Xcode update
3. **A UniFFI bug** in generated code that's hard to work around

For (1), the JNI replacement effort ([Issue #2672](https://github.com/mozilla/uniffi-rs/issues/2672)) should resolve this over time.

---

## 7. Assessment: Safe Dependency, Manageable Risk, or Red Flag?

### Rating: MANAGEABLE RISK (leaning toward safe)

**Arguments for "safe dependency":**
- Production-proven at massive scale (Firefox, Element, Bitwarden)
- Actively maintained by Mozilla with quarterly releases
- Our use case (passing byte arrays for crypto) is a well-trodden path
- Element/Matrix is doing almost exactly what we need to do
- Fallback to manual bindings exists and is incremental

**Arguments against "safe dependency" (why not fully "safe"):**
- UniFFI's own documentation says "ready for production use, but a long way from a 1.0 release"
- Known JNA stability issues on Android are being actively worked on
- Binary data handling is copy-based with no zero-copy path (acceptable for our performance needs, but a design limitation)
- Key material zeroing guarantee breaks at the FFI boundary (inherent to any FFI approach, not UniFFI-specific)
- Version matching requirement between bindgen and runtime is a build system annoyance

**What would change this to "red flag":**
- If the JNA stability issues on Android turned out to be frequent crashes in production (monitor Issue #2752)
- If UniFFI's development stalled (no signs of this; v0.31.0 released January 2026)
- If the copy overhead turned out to be much worse than estimated for video chunks (spike SQ3 will test this)

### Specific Recommendations for the Spike

Based on these findings, the spike should specifically test:

1. **SQ3 (FFI overhead):** Pass 500KB, 1MB, 2MB byte arrays through UniFFI on a real Android device. Measure round-trip time. This will definitively answer the copy overhead question.
2. **Stability:** Run the encrypt-via-FFI call in a loop (1000+ iterations) on Android. Look for JNA-related crashes.
3. **Single-call pattern:** Design the Rust API to accept raw bytes + metadata and return encrypted chunk in ONE FFI call. Minimize boundary crossings.
4. **Key material test:** Pass a 32-byte key across the boundary, verify it arrives correctly, then verify the Rust side can zero its copy.

---

## 8. Sources

### Primary Sources (Official Documentation)
- [UniFFI User Guide](https://mozilla.github.io/uniffi-rs/)
- [UniFFI Design Principles](https://mozilla.github.io/uniffi-rs/latest/internals/design_principles.html)
- [UniFFI Lifting and Lowering](https://mozilla.github.io/uniffi-rs/latest/internals/lifting_and_lowering.html)
- [UniFFI Built-in Types](https://mozilla.github.io/uniffi-rs/0.27/udl/builtin_types.html)
- [RustBuffer API Docs](https://docs.rs/uniffi/latest/uniffi/ffi/rustbuffer/struct.RustBuffer.html)
- [FfiConverter Traits](https://mozilla.github.io/uniffi-rs/latest/internals/ffi_converter_traits.html)
- [UniFFI CHANGELOG](https://github.com/mozilla/uniffi-rs/blob/main/CHANGELOG.md)
- [UniFFI crates.io](https://crates.io/crates/uniffi)

### GitHub Issues and Discussions
- [Issue #244: Unnecessary sources of overhead](https://github.com/mozilla/uniffi-rs/issues/244)
- [Issue #251: Replace calculateWriteSize with growable buffer](https://github.com/mozilla/uniffi-rs/issues/251)
- [Issue #2672: JNI library for Kotlin/Java/KMP](https://github.com/mozilla/uniffi-rs/issues/2672)
- [Issue #2752: Kotlin pointer-only FFI experiment](https://github.com/mozilla/uniffi-rs/issues/2752)
- [Issue #2126: Remote interface types](https://github.com/mozilla/uniffi-rs/issues/2126)

### Production Use Evidence
- [Element: Meet Element R](https://element.io/blog/meet-element-r-our-new-unified-crypto-implementation/)
- [matrix-sdk-crypto-ffi on lib.rs](https://lib.rs/crates/matrix-sdk-crypto-ffi)
- [Bitwarden SDK Internal](https://github.com/bitwarden/sdk-internal)
- [Mozilla Application Services](https://github.com/mozilla/application-services)
- [Mozilla Hacks: UniFFI for React Native](https://hacks.mozilla.org/2024/12/introducing-uniffi-for-react-native-rust-powered-turbo-modules/)

### Alternative Tool Sources
- [cbindgen GitHub](https://github.com/mozilla/cbindgen)
- [Diplomat GitHub](https://github.com/rust-diplomat/diplomat)
- [Diplomat Blog Post (Tweede Golf)](https://tweedegolf.nl/en/blog/131/mix-in-rust-delegating-ffi-definitions-to-diplomat)
- [Cross-Platform Rust Blog (Forgestream)](https://forgestream.idverse.com/blog/20251105-crossplatform-business-logic-in-rust/)

### Signal's Approach
- [libsignal GitHub](https://github.com/signalapp/libsignal)
- [libsignal bridge macros](https://jrose-signal.github.io/rendered-docs/libsignal_bridge_macros/)

### Performance Reference
- [JNI Performance (Wix)](https://medium.com/wix-engineering/a-java-exploring-jni-performance-via-decoding-base64-4388683102a2)
- [JNI Tips (Android Developers)](https://developer.android.com/training/articles/perf-jni)
- [Rust KMP Migration Guide](https://yoo.be/rust-powered-kotlin-multiplatform-migration-guide/)
