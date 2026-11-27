# Rust Shared Crypto Core — Decision & Spike Questions

**Created:** 2026-02-10
**Updated:** 2026-02-10 (post-research — Phase 1 complete, spike design revised)

**Context:** Evaluating Rust shared crypto core (Signal/1Password pattern) vs KMP (Kotlin Multiplatform) for cross-platform strategy. KMP spike already passed but existing code was built in ~1-1.5 weeks with AI, eroding KMP's "extraction is faster" advantage. the team's background is C/Go, making Rust more natural than Kotlin/JVM.

**Key argument for shared core (any language):** the team is one person. Verifying crypto and PII protections across two independent implementations is a huge headache. One shared crypto core = verify once, audit once, fix once. This eliminates "two independent native implementations" as an option. The question is Rust vs Kotlin for the shared core.

**Goal of this research:** Make the platform decision well enough to LOCK it and never revisit. After research + spike, the decision is committed to the decisions log and we move forward.

---

## Research Findings Summary (Phase 1 — COMPLETE)

All 9 research items completed 2026-02-10. Full reports in this directory (`R1-*.md` through `R9-*.md`). **No red flags found. All 9 items favor Rust.**

### Critical Findings That Changed Spike Design

| # | Finding | Impact on Spike |
|---|---------|----------------|
| R3 | **Signal uses RustCrypto, not ring.** `signal-crypto` uses `aes`, `ghash`, `hkdf`, `hmac`, `sha2` — all pure Rust, no C dependency. | Spike tests RustCrypto as primary. Eliminates BoringSSL cross-compilation concern. |
| R6 | **X25519 not in Android Keystore on API 31** (needs API 33). iOS Secure Enclave only supports P-256, not X25519. | Key agreement happens in software Rust on both platforms. Only Ed25519 signatures (non-secret) cross FFI. Dramatically simplifies boundary. |
| R8 | **Vault pattern** (opaque handles via UniFFI `Arc<T>`) keeps key material in Rust. Signal does this. | Spike demonstrates opaque key objects, not raw byte passing for secrets. |
| R2 | **ring maintainer on indefinite hiatus** (Feb 2025). aws-lc-rs is API-compatible drop-in. RustCrypto is Signal-proven alternative. | ring is fallback, not primary. RustCrypto eliminates single-maintainer risk. |
| R9 | **ring/BoringSSL and RustCrypto both use ARM hardware AES** (`aese`/`aesmc`). Same instructions as JCA/CommonCrypto. | Performance is not a differentiator. Spike confirms but low risk. |
| R4 | **UniFFI copy overhead < 1ms for 1MB buffers.** Element/Matrix ships identical pattern (Rust crypto → UniFFI → mobile E2E). | Spike measures but research strongly suggests non-issue. |
| R7 | **Argon2id: stay at m=19MB.** Current config (t=3) already exceeds OWASP. Concurrent requests share 128MB isolate — higher m risks OOM. | Non-blocking for platform decision. No change needed. |

### Resolved Decision Questions

| Question | Resolution | Source |
|----------|-----------|--------|
| DQ1: What goes in Rust vs native? | Hardware Ed25519 signing = native. Everything else (X25519, HKDF, AES-GCM, packaging) = Rust. | R6 |
| DQ2: UniFFI viability? | Viable. Element/Matrix, Mozilla, LINE ship it. Fallback to manual JNI for hot paths if needed. | R4 |
| DQ3: Build system friction? | Manageable. cargo-ndk + Gobley for Android, shell script + XCFramework for iOS. Not a deciding factor. | R1 |
| DQ4: ring on mobile? | Works, but moot — RustCrypto (pure Rust, no C) is primary choice per Signal precedent. | R2, R3 |
| DQ5: Key zeroing? | Vault pattern. Opaque handles keep keys in Rust (zeroable). Only non-secret data crosses FFI on hot path. | R8 |
| DQ6: Signal's architecture? | Validates pattern completely. Custom bindings (pre-UniFFI), RustCrypto, hardware ops native. | R3 |

### Architecture Emerging from Research

```
Native (Kotlin/Swift):
  - Camera capture → raw video chunks
  - Hardware Keystore Ed25519 sign → signature bytes (non-secret)
  - GPS fix, timestamp, device metadata
  - Upload encrypted chunks
  - UI, lifecycle, permissions

Rust core (via UniFFI):
  - X25519 key agreement (software, via RustCrypto)
  - HKDF-SHA256 key derivation
  - AES-256-GCM encryption
  - Chunk packaging (plaintext + signature + provenance → encrypted chunk)
  - All key material storage (vault pattern, opaque handles)
  - Key lifecycle (generation, derivation, zeroing)

FFI boundary (what crosses):
  → Native to Rust: raw video bytes, signature bytes, provenance metadata, public keys
  ← Rust to Native: encrypted chunk bytes, public keys
  NEVER crosses: private keys, shared secrets, derived keys (stay in Rust vault)
  ONE-TIME crosses: library key at login (native decrypts recovery code → passes to Rust vault)
```

---

## Phase 1: Web Research — COMPLETE

<details>
<summary>Click to expand original research questions (R1-R9)</summary>

### R1: Build System Integration → COMPLETE
**Finding:** Manageable friction. cargo-ndk (v4.1.2) for Android, shell script + XCFramework for iOS. Proven by Signal, 1Password, Mozilla, Ferrostar. iOS has gotchas (modulemap naming) but they're documented. Build system should not be the deciding factor.
**Report:** `R1-build-system-findings.md`

### R2: ring/BoringSSL on Mobile → COMPLETE
**Finding:** ring works on mobile (Signal ships it on arm64-v8a, armeabi-v7a, x86, x86_64). ARM hardware AES confirmed. But maintainer on indefinite hiatus (Feb 2025). aws-lc-rs is drop-in replacement. RustCrypto is Signal's actual choice. ring's vanilla C fallback (0.17.0) reduces build failure risk.
**Report:** `R2-ring-mobile-findings.md`

### R3: Signal's libsignal-client Architecture → COMPLETE
**Finding:** Signal uses RustCrypto (not ring), custom bridge macros (not UniFFI — predates it), opaque handle pattern for key objects. Hardware Keystore is entirely native Java/Swift. Binary size ~1-2MB for crypto-only. All crypto in Rust, all hardware ops native.
**Report:** `R3-signal-libsignal-findings.md`

### R4: UniFFI Limitations → COMPLETE
**Finding:** `Vec<u8>` handled as pointer+length (fast path). Copy overhead <1ms for 1MB. Element/Matrix ships identical pattern. v0.31.0 (Jan 2026), actively maintained by Mozilla. Yellow flag: Android JNA stability issues being addressed (Issue #2752, #2672). Fallback: UniFFI + manual JNI can coexist.
**Report:** `R4-uniffi-limitations.md`

### R5: Experience Reports → COMPLETE
**Finding:** 10 teams documented. Solo developers have succeeded (typester: 1 day Android, 2-3 hours iOS). FullStory: zero crasher bugs in Rust code. Pain is front-loaded (build setup). Viable for 1-person + AI with conditions: start Android-only, automate build, pin deps.
**Report:** `R5-experience-reports.md`

### R6: Hardware Keystore → Rust FFI Boundary → COMPLETE
**Finding:** X25519 not in Android Keystore on API 31 (needs API 33). iOS Secure Enclave only supports P-256. Key agreement = software Rust on both platforms. Only Ed25519 signatures (non-secret, 64 bytes) cross FFI. Library key at login is the only sensitive crossing (one-time, brief exposure window).
**Report:** `R6-keystore-ffi-boundary.md`

### R7: Cloudflare Workers Argon2id Memory → COMPLETE
**Finding:** 128MB per isolate, shared across concurrent requests. WASM memory can't shrink. At m=46MB, 2 concurrent hashes would likely OOM. Current config (m=19456, t=3, p=1) already exceeds OWASP recommendations (they specify t=2). Every known production deployment uses m≤19MB. Stay put.
**Report:** `R7-argon2id-workers.md`

### R8: Key Material Zeroing Across FFI → COMPLETE
**Finding:** ring does NOT zero on drop (maintainer declined, Issue #566). `zeroize` crate works for wrapping output. UniFFI copies into GC-managed memory (not zeroable on JVM). Vault pattern (opaque handles via `Arc<T>`) is the answer — keys stay in Rust, never cross FFI as bytes. Signal does exactly this.
**Report:** `R8-key-material-zeroing-findings.md`

### R9: Rust vs Native Crypto Performance → COMPLETE
**Finding:** ring/BoringSSL and RustCrypto both use ARM hardware AES instructions. AES-256-GCM for 2MB chunk: ~1-2ms. FFI overhead: ~0.5ms per 2MB buffer. Total crypto+FFI: ~2-13ms vs 2000ms budget (0.1-0.7%). Single FFI call per chunk recommended. Performance is not a differentiator.
**Report:** `R9-crypto-performance.md`

</details>

---

## Phase 2: Spike (run AFTER research — READY TO RUN)

### Updated Spike Design

**Key changes from research:**
1. **RustCrypto is primary crypto library** (Signal's choice, pure Rust, no C cross-compilation)
2. **SQ6 reframed** — boundary is simpler than assumed (only non-secret signatures cross FFI)
3. **Vault pattern** demonstrated for key material (opaque handles, not raw bytes)
4. **Spike order updated** — SQ1 first (get compiling), then SQ2 (crypto works), then the rest

**Revised spike order:**
1. **SQ1** — Compile Rust → Android with UniFFI bindings (foundation)
2. **SQ2** — RustCrypto primitives work on mobile (the crypto core)
3. **SQ6** — Hardware Ed25519 sign → pass signature to Rust → Rust packages + encrypts (the pipeline)
4. **SQ4** — Vault pattern: opaque key handles, key material zeroing (the security model)
5. **SQ3** — FFI overhead for 2MB buffer (performance validation)
6. **SQ5** — Build system automation (developer experience)

**Rationale for reordering:** Research de-risked the boundary (R6) — it's no longer the "architectural crux" because secrets don't cross FFI on the hot path. The new crux is: can we get RustCrypto + UniFFI compiling and producing correct output on Android? That's SQ1 + SQ2.

### Spike Questions (Revised)

#### SQ1: Can we compile Rust → Android + iOS with UniFFI bindings?

End-to-end: Rust library → UniFFI generates Kotlin + Swift → callable from Android app and iOS app.

**Acceptance criteria:**
- Rust library compiles for: aarch64-linux-android, x86_64-linux-android (emulator), aarch64-apple-ios, aarch64-apple-ios-sim
- UniFFI generates Kotlin bindings loadable in Android project
- UniFFI generates Swift bindings loadable in Xcode project
- A trivial function call works end-to-end on both platforms

**No changes from original.** This is still the foundation.

#### SQ2: Do all RustCrypto primitives work on mobile targets?

**Changed from original:** Tests RustCrypto crates (Signal's choice), not ring. Also tests ring as fallback.

**Acceptance criteria:**
- **Primary (RustCrypto):**
  - `aes-gcm` (AES-256-GCM encrypt/decrypt) works on Android + iOS
  - `hkdf` + `sha2` (HKDF-SHA256) works on Android + iOS
  - `ed25519-dalek` (Ed25519 sign/verify) works on Android + iOS
  - `x25519-dalek` (X25519 key agreement) works on Android + iOS
  - All operations produce correct output (test vectors from RFC test cases)
- **Verify ARM hardware AES:** Confirm RustCrypto's `aes` crate uses ARMv8 Cryptography Extensions on mobile (the `aarch64` feature). This is the one open question from research.
- **Fallback (ring):** Same operations via ring, to confirm it works if we need it later
- **Bonus (aws-lc-rs):** If time permits, test as ring drop-in replacement

#### SQ3: What's the FFI overhead for video chunk encryption?

**Acceptance criteria (unchanged, but research predicts <1% overhead):**
- Benchmark: encrypt a 500KB, 1MB, and 2MB buffer with AES-256-GCM via UniFFI call from Kotlin/Swift
- Compare to: same operation via native platform crypto (JCA on Android, CommonCrypto on iOS)
- Acceptable if overhead < 10% for the chunk sizes we use (2-second video chunks)
- **Added:** Test single FFI call pattern (raw_video + signature + provenance → encrypted_chunk) vs multi-call pattern. Confirm single-call is better.

#### SQ4: Vault pattern — opaque key handles and zeroing

**Changed significantly from original.** Research (R8) showed that raw byte passing breaks zeroing guarantees. The vault pattern is the correct approach.

**Acceptance criteria:**
- **Vault object:** Create a Rust struct (`CryptoVault` or similar) exposed via UniFFI as an opaque object. Kotlin/Swift hold a handle, never raw key bytes.
- **Key operations inside vault:** Demonstrate: vault generates X25519 key pair → performs key agreement → derives AES key via HKDF → encrypts data → returns ciphertext. Key material never leaves Rust.
- **Zeroing:** Show that `Zeroizing<Vec<u8>>` works for derived keys. Show that vault's `Drop` impl zeros all key fields.
- **The one exception:** Demonstrate library key injection at "login" — native passes a byte array to Rust vault, vault stores it in `Zeroizing` field, native-side copy is best-effort zeroed (`Arrays.fill` on Android, `resetBytes` on iOS). Document the GC limitation honestly.
- **Document:** What CAN be zeroed (Rust-side: everything), what CANNOT (native-side: GC-managed copies on Android).

#### SQ5: Build system integration works

**Acceptance criteria (unchanged):**
- Android: Gradle project can build and link the Rust library via cargo-ndk
- iOS: Xcode project can build and link the Rust library
- Clean build from scratch works on a fresh machine (document all prerequisites)
- Incremental builds are acceptably fast (< 30 seconds for a Rust code change)
- **Added:** Document exact NDK version, Rust toolchain version, and Xcode version that work together.

#### SQ6: Hardware Ed25519 sign → Rust pipeline (revised)

**Changed significantly from original.** Research (R6) showed X25519 is not available in Android Keystore on API 31. The boundary is now about Ed25519 signatures (non-secret), not shared secrets.

**Acceptance criteria:**
- **Android:** Generate Ed25519 key pair in hardware Keystore → sign a test payload natively → pass signature (64 bytes) + payload to Rust via UniFFI → Rust verifies signature (using `ed25519-dalek`) → Rust encrypts payload with AES-256-GCM → returns encrypted chunk
- **Demonstrate the full chunk pipeline:** native captures "video" (test data) → native signs with hardware key → calls `vault.process_chunk(payload, signature, provenance)` → Rust packages + encrypts → returns ciphertext to native
- **X25519 entirely in Rust:** Demonstrate X25519 key agreement called from Kotlin via UniFFI, with key material never leaving Rust (vault pattern)
- **iOS (if time):** Same flow with Secure Enclave. Defer to M2 if Android-only is sufficient for go/no-go.

**Note:** The original SQ6 assumed shared secrets would cross FFI. Research showed this doesn't happen — key agreement is software-in-Rust. The boundary is dramatically simpler: only signatures and plaintext data cross, neither of which is secret.

**Boundary comparison (add ~2 hours):** During SQ6, implement `process_chunk` two ways to compare where provenance assembly belongs:

- **Option A (provenance native):** Kotlin serializes provenance to bytes using a defined format. Rust receives `provenance: Vec<u8>` — opaque bytes it packs into the chunk without interpreting. Identical output enforced by shared test vectors.
- **Option B (provenance in Rust):** Kotlin passes individual typed fields (timestamp, lat, lon, device_id, app_version) across FFI. Rust assembles the provenance struct internally.

Compare on: number of FFI crossings, UniFFI type-mapping friction, what happens when you add a new field, lines of code, and whether test vectors (Option A) or single implementation (Option B) gives a stronger correctness guarantee. Document findings in spike report — the tech plan uses this evidence to set the boundary.

---

## Proposed Spike (Revised)

### Spike: Rust Crypto Core Feasibility

**Scope:** Validate that a Rust shared crypto library (RustCrypto + UniFFI) can serve as the cross-platform crypto core for Witness on Android (primary) and iOS (secondary).

**Duration estimate:** 1-2 days (comparable to KMP spike, adjusted for AI development speed)

**Prerequisites:**
- JDK 21 installed (for Android/Gradle)
- Rust toolchain installed (`rustup`)
- Android NDK (via Android Studio or standalone)
- Xcode (for iOS targets — can defer iOS to day 2 if Android goes smoothly)

**Deliverables:**
- Working Rust library with: AES-256-GCM, HKDF-SHA256, Ed25519 verify, X25519 agreement (all via RustCrypto)
- UniFFI-generated Kotlin bindings (Swift bindings if time permits)
- Android demo project calling the Rust library
- iOS demo project calling the Rust library (stretch goal — Android is sufficient for go/no-go)
- Vault pattern demonstration (opaque key handles, key material stays in Rust)
- Benchmark: FFI overhead for 2MB buffer encryption
- Hardware Keystore Ed25519 → Rust pipeline demonstration
- Build system documentation (all steps to reproduce, exact versions)
- Go/no-go recommendation

**Blocks:** Platform decision (Rust vs KMP). Tech planning cannot finalize cross-platform strategy until this spike completes.

---

## Decision Criteria (after spike completes)

| Criterion | Go with Rust if... | Stay with KMP if... |
|-----------|-------------------|---------------------|
| Compilation | Compiles cleanly for all Android targets (iOS is stretch) | Build system is fragile or requires extensive workarounds |
| FFI overhead | < 10% overhead for 2MB chunk encryption | Significant overhead that impacts real-time encrypt+upload |
| RustCrypto primitives | All work correctly, ARM hardware AES confirmed | Any primitive fails or behaves differently per platform |
| Vault pattern | Key material stays in Rust, zeroing works, opaque handles work via UniFFI | UniFFI can't support opaque object pattern, or zeroing is unreliable |
| Build integration | Gradle + cargo-ndk integration is manageable | Build system complexity is significantly worse than KMP/Gradle |
| Ed25519 → Rust pipeline | Signature passes correctly, full chunk pipeline works | Data corruption or pattern is awkward |
| AI development | AI agents produce correct Rust + UniFFI + RustCrypto code | AI struggles significantly with Rust/UniFFI patterns |
| Total spike time | Completes in ≤ 2 days | Takes significantly longer, suggesting ongoing friction |

**Research-informed expectation:** Based on R1-R9 findings, all "Go with Rust" criteria are likely to be met. The spike is confirmatory, not exploratory. The most likely failure mode is unexpected build system friction (R1 flagged solo-developer risk) or RustCrypto's ARM hardware AES not activating automatically (R3/R9 gap).

---

## Argon2id Resolution (from R7 — non-blocking)

**Decision: Stay at m=19,456 KB, t=3, p=1.** No change needed.

- Current config already exceeds OWASP recommendations (t=3 vs OWASP's t=2)
- 128MB isolate is shared across concurrent requests; WASM memory can't shrink
- At m=46MB, 2 concurrent logins would likely OOM
- Every known production Argon2id-on-Workers deployment uses m≤19MB
- Password protects zero key material (D5=B) — defense in depth, not primary barrier
- The PBKDF2 silent fallback in the codebase is a bigger security concern than the memory parameter

---

## Session Context for Next Pickup

**Where this conversation ended (2026-02-10):**
- Phase 1 research: COMPLETE. All 9 items favor Rust. No red flags.
- Spike design: UPDATED per research findings (RustCrypto primary, vault pattern, reframed SQ6).
- Spike: READY TO RUN. Blocked on JDK 21 + Rust toolchain installation.
- D20 (PIN) and D21 (App Integrity) are written in decisions-log.md but NOT committed to git.
- JDK 21 and Rust toolchain are NOT installed.
- After spike: make platform decision, lock it in decisions log, update PRD, proceed to tech planning.
