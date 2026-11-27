# Platform Comparison Summary — Native vs Flutter vs React Native vs KMP vs Rust

**Date:** 2026-02-10
**Status:** Research complete. Rust emerging as strongest option. Pending spike validation.
**Caveat:** Initial comparison agent lacked web search. Analysis based on training data through May 2025. R1-R9 web research (not yet run) will supplement.

---

## Core Finding

**Flutter and React Native share the wrong things for this app.** They share UI (the easy part) but require native bridges/channels for everything security-critical. For an app whose hard parts are crypto, camera, and background services, you end up maintaining three codebases: Dart/TS + Kotlin bridges + Swift bridges.

**KMP shares the right things** — crypto, networking, data models — but Rust shares the same things with better crypto properties.

---

## Comparison Matrix

### Code Sharing Reality (for THIS app)

| Component | Fully Native | Flutter | React Native | KMP | Rust Core |
|-----------|-------------|---------|--------------|-----|-----------|
| **Crypto** (Ed25519, X25519, AES-GCM, HKDF) | 0% shared | ~20-40% (hot-path needs native bridges) | ~10-30% (JS too slow for video crypto) | ~80-90% (commonMain) | ~80-90% (Rust core) |
| **Camera/Recording** (chunked encode-sign-encrypt) | 0% shared | ~0-10% (plugins insufficient for chunked pipeline) | ~0-10% (same) | 0% (native by design) | 0% (native by design) |
| **Networking** (upload queue, retry) | 0% shared | ~60-70% | ~50-60% | ~70-80% (Ktor) | ~60-70% (reqwest or native networking) |
| **UI** | 0% shared | ~80-90% (biggest Flutter win) | ~80-90% (biggest RN win) | 0% (native by design) | 0% (native by design) |
| **Data models** | 0% shared | ~80-90% | ~80-90% | ~90-100% | ~90-100% |
| **Overall realistic sharing** | 0% | ~40-50% (shared code is mostly UI, not the hard parts) | ~35-45% (same) | ~50-60% (shared code IS the hard parts) | ~50-60% (shared code IS the hard parts + better crypto properties) |

### Key Criteria for Security-Critical Apps

| Criterion | Fully Native | Flutter | React Native | KMP | Rust Core |
|-----------|-------------|---------|--------------|-----|-----------|
| **Hardware Keystore access** | Direct | Via platform channel | Via native module | Direct (androidMain) + Swift wrapper (iosMain) | Native (Keystore stays native, results passed to Rust via FFI) |
| **Crypto performance (video chunks)** | Optimal (hardware-accelerated) | Pure Dart too slow; must bridge to native | Pure JS too slow; must bridge to native | Near-native (JVM on Android, Kotlin/Native on iOS) | Near-native (ring/BoringSSL, uses hardware AES on ARM — needs verification) |
| **Memory safety for key material** | GC-managed (both platforms) | GC-managed (Dart) | GC-managed (JS) | GC-managed (JVM + K/N GC) | **Deterministic (ownership, drop, zeroize)** |
| **Cert pinning** | Platform-native | Platform-native (Android), needs plugin (iOS) | Platform-native (Android), needs plugin (iOS) | Platform-native | Platform-native (stays in native layer) |
| **Security audit cost** | 2x (audit both implementations + verify equivalence) | ~1.5x (audit shared Dart + both bridge layers) | ~1.5x (audit shared TS + both bridge layers) | ~1.2x (audit shared Kotlin + platform-specific wrappers) | ~1.2x (audit shared Rust + FFI boundary) |
| **Precedent for security apps** | Signal (native + shared Rust), WhatsApp (native + shared C++) | No major E2E encrypted app | No major E2E encrypted app | Cash App (business logic, not security-focused) | **Signal (libsignal-client), 1Password, Mozilla** |

### Team/Maintenance for 1-2 Person Team

| Criterion | Fully Native | Flutter | React Native | KMP | Rust Core |
|-----------|-------------|---------|--------------|-----|-----------|
| **Languages needed** | Kotlin + Swift | Dart + Kotlin + Swift (3 languages) | TypeScript + Kotlin + Swift (3 languages) | Kotlin + minimal Swift | Rust + Kotlin + Swift |
| **the team's familiarity** | Neither Kotlin nor Swift known | Dart, Kotlin, Swift all new | TS familiar-ish, Kotlin + Swift new | Kotlin new | **Rust closer to C/Go background** |
| **Maintenance burden** | Every change implemented + tested twice | Platform channels are second maintenance surface | Same + faster-moving ecosystem with more breaking changes | Crypto changes write-once, test-per-platform | Same as KMP for shared core |
| **AI tooling** | Excellent for both | Good for Flutter, platform channels need native knowledge | Good for RN, native modules same | Good for Kotlin, KMP-specific patterns smaller corpus | Good for Rust, UniFFI patterns smaller corpus |

---

## Why Rust Emerged Over KMP

The initial analysis recommended KMP. Then three factors shifted the recommendation:

1. **AI development speed:** Entire existing system (backend + Android + crypto + research + testing) built in ~1-1.5 weeks with AI. KMP's "extraction is faster than rewrite" advantage (7-10 day estimate) is nearly the same as building from scratch. Time-to-M1 difference between KMP and Rust shrinks from "weeks" to "days."

2. **the team's background:** Very familiar with C and Go (been years). Not Kotlin/Java. Must learn a new language either way. Rust's mental model (ownership, explicit memory management, no GC, explicit error handling) is closer to C/Go than Kotlin/JVM (GC, OOP class hierarchies, exceptions).

3. **Auditability:** the team is one person verifying crypto and PII protections. One shared implementation = verify once, audit once, fix once. Two independent native implementations = verify each + verify equivalence. On the auditability axis, Rust wins: ring is professionally audited, type system catches errors at compile time, key material lifecycle is visible in code.

4. **Portability:** Rust core could also target: CLI verification tool (D14), server-side crypto, web viewer (WASM), future platforms. KMP's non-mobile targets (JS, WASM) are less mature.

5. **Precedent:** Signal, 1Password, Mozilla all chose Rust for shared crypto cores. None chose KMP for crypto.

---

## Remaining Risk: Build/FFI Practical Experience

The KMP spike PASSED — it was validated hands-on. The Rust option is currently theoretical. The R1-R9 research and Rust feasibility spike must close this gap before the platform decision is locked.

Key risks that research + spike must address:
- ring/BoringSSL cross-compilation for mobile (R2)
- UniFFI byte array performance for video chunks (R4)
- Hardware Keystore → Rust boundary design (R6)
- Crypto pipeline performance: Rust via FFI vs native (R9)
- Build system complexity: cargo + Gradle + Xcode (R1)
