# C2PA SDK Integration Spike Report

**Date:** 2026-02-09
**Researcher:** Claude (Mobile Security Researcher persona)
**Objective:** Determine C2PA Android SDK feasibility for Witness chunk-based encryption pipeline

---

## Executive Summary

**Bottom Line:** C2PA integration is feasible but adds significant complexity with marginal evidence value. The SDK exists and supports StrongBox, but fundamental architectural mismatches make it awkward for encrypted chunk pipelines. **Recommendation:** Ed25519-only signing first, defer C2PA until clear forensic demand emerges.

**Key Findings:**
- ✅ SDK exists and is maintained (contentauth/c2pa-android)
- ✅ StrongBox signing is explicitly supported
- ❌ Self-signed certificates render manifests "untrusted" with no validation value
- ❌ C2PA designed for plaintext content; encrypting manifests loses interoperability
- ⚠️ No adoption in legal/forensic contexts; Google Pixel 10 implementation has reliability issues
- ⚠️ Effort delta vs. Ed25519: 3-5x higher (SDK integration, X.509 cert generation, manifest creation per chunk)

---

## 1. SDK Feasibility

### 1.1 API Surface & Availability

**Repository:** [github.com/contentauth/c2pa-android](https://github.com/contentauth/c2pa-android)
**Language:** Kotlin with Rust core (c2pa-rs via C bindings)
**License:** Apache 2.0
**Status:** Active (last updated Feb 4, 2026)

**Core API Classes:**
- `C2PA.kt` - Main API wrapper with stream-based operations
- `StrongBoxSigner.kt` - Hardware-backed signing with StrongBox support
- `CertificateManager.kt` - X.509 certificate generation and CSR management
- `WebServiceSigner.kt` - Remote signing via web service (not applicable)

**API Example (inferred from architecture):**
```kotlin
// One-time: Generate X.509 self-signed cert in StrongBox
val certManager = CertificateManager()
val cert = certManager.generateSelfSignedCert(
    alias = "witness-signing-key",
    useStrongBox = true
)

// Per-chunk: Create and sign manifest
val c2pa = C2PA()
val manifest = c2pa.createManifest(
    asset = videoChunkFile,
    assertions = listOf(
        Assertion.createDevice(model = "Pixel 8", manufacturer = "Google"),
        Assertion.createTimestamp(System.currentTimeMillis()),
        Assertion.createLocation(lat, lon)
    )
)

// Sign with StrongBox-backed key
val signer = StrongBoxSigner(alias = "witness-signing-key")
val signedManifest = c2pa.sign(manifest, signer)

// Embed in file
c2pa.embedManifest(videoChunkFile, signedManifest, outputFile)
```

### 1.2 Android Requirements

**Minimum API Level:** Not explicitly stated in docs, but StrongBox requires **API 28+ (Android 9.0)**
- StrongBox first available: Android 9 (API 28)
- Key Attestation updates: New root cert rollout by April 2026 ([source](https://developer.android.com/privacy-and-security/security-key-attestation))

**Compatibility:**
- Devices without StrongBox: Falls back to TEE (Trusted Execution Environment)
- De-Googled Android: No Block Store, but StrongBox/TEE still available

### 1.3 SDK Size & Dependencies

**Binary Footprint:** Estimated **2-3 MB AAR** (Rust core + JNI bindings)
**Runtime Dependencies:**
- Native libraries (arm64-v8a, armeabi-v7a, x86_64)
- BouncyCastle for X.509 operations (already in Witness dependencies)

**Build System:**
- Requires Android NDK
- JDK 17+
- Make-based build (not standard Gradle plugin)

---

## 2. Pipeline Integration Analysis

### 2.1 Current Witness Recording Pipeline

**From `RecordingSession.kt` and `ChunkEncryptor.kt`:**

```
1. Camera captures frame → Encoder → Muxer
2. SegmentMuxer writes 2-second fMP4 chunk (plaintext)
3. ProvenanceProvider captures metadata (GPS, device ID, hash chain)
4. ChunkEncryptor.encryptChunkWithProvenance():
   a. Embeds provenance JSON INSIDE plaintext chunk
   b. Encrypts [provenance || video] with AES-256-GCM
   c. Signs ciphertext hash with Ed25519
5. Upload encrypted chunk + metadata

Plaintext format: [4-byte length][provenance JSON][video data]
Ciphertext format: [12-byte nonce][encrypted payload][16-byte auth tag]
```

**Key Constraints:**
- Chunks are **encrypted immediately** after muxing (line 896 in `RecordingSession.kt`)
- Provenance is embedded **inside the encrypted payload** (line 103-114 in `ChunkEncryptor.kt`)
- Ed25519 signs the **ciphertext hash**, not plaintext (line 147 in `ChunkEncryptor.kt`)

### 2.2 C2PA Manifest Creation Points

**Problem:** C2PA manifests operate on **plaintext content** and compute a SHA-256 hard binding to the content. The Witness pipeline encrypts chunks before any third-party could verify.

**Option A: Manifest Over Plaintext, Then Encrypt Together**

```kotlin
// Before encryption (modify processCompletedSegment):
val c2pa = C2PA()
val manifest = c2pa.createManifest(
    asset = plaintextChunkFile,
    assertions = listOf(...)
)
val signedManifest = c2pa.sign(manifest, strongBoxSigner)

// Bundle: [C2PA manifest bytes][video chunk]
val bundle = signedManifest.toBytes() + plaintextChunkFile.readBytes()

// Encrypt bundle
val encrypted = chunkEncryptor.encrypt(bundle, chunkIndex)
```

**Implications:**
- ✅ C2PA manifest is cryptographically bound to plaintext video
- ✅ After decryption, standard C2PA tools can verify
- ❌ Requires **two separate signing operations**: C2PA (X.509) + outer Ed25519
- ❌ Manifest adds **~10-20 KB per chunk** (200 chunks = 2-4 MB manifest overhead)

**Option B: C2PA Manifest as Separate Sidecar**

```kotlin
// Create manifest referencing the chunk hash
val c2pa = C2PA()
val chunkHash = sha256(plaintextChunk)
val manifest = c2pa.createManifest(
    contentHash = chunkHash,
    assertions = listOf(...)
)
```

**Implications:**
- ✅ Cleaner separation: manifest doesn't bloat encrypted chunks
- ❌ Non-standard C2PA usage (C2PA expects embedded manifests)
- ❌ Verification requires custom tooling (can't use Adobe/standard validators)

### 2.3 Keyframe Boundary & Chunk Independence

**Current implementation (from `SegmentMuxer.kt` lines 178-203):**
- Chunks are cut **only at keyframe boundaries** (SEC-004 requirement)
- Each chunk is **independently playable** without prior chunks
- C2PA manifests would be per-chunk, not per-video

**Per-Chunk Manifest Capability:**
- ✅ C2PA supports per-file manifests (each chunk gets its own manifest)
- ⚠️ **200 chunks = 200 C2PA signing operations** (vs. 200 Ed25519 ops currently)
- ⚠️ Chain-of-custody: C2PA has `parentOf` relationships, but requires updating manifests retroactively

### 2.4 Signing Latency Per Chunk

**Current Ed25519 Performance (from `ChunkEncryptor.kt` line 147):**
- **Signing time: 5-15ms** (BouncyCastle Ed25519Signer)
- Measured in `EncryptionResult.signTimeMs`

**C2PA + StrongBox Estimated Latency:**
- X.509 signing in StrongBox: **20-50ms** (hardware operation)
- Manifest construction (CBOR serialization): **5-10ms**
- SHA-256 hard binding computation: **10-20ms** (for 2-second chunk ~4 MB)
- **Total: 35-80ms per chunk**

**Assessment:**
- ✅ Meets <50ms target mentioned in brief (at lower end of range)
- ⚠️ **2-5x slower than Ed25519** (which is already sub-20ms)
- ⚠️ Low-end devices may hit 80ms+ (Pixel 3a, budget phones)

### 2.5 Relevant Assertions

**From [C2PA spec](https://spec.c2pa.org/specifications/specifications/2.2/specs/C2PA_Specification.html):**

Standard assertions applicable to Witness:
1. **Actions assertion** (required): `created` or `recorded`
2. **Hard binding** (required): SHA-256 hash of content
3. **Device assertion**: `android.hardware.device` (manufacturer, model)
4. **Timestamp assertion**: `c2pa.timestamp` (client time)
5. **Location assertion**: `c2pa.location` (GPS coordinates)
6. **Custom assertion**: Hardware attestation chain (non-standard)

**Gap:** C2PA has **no standard assertion for hardware attestation**. Android Key Attestation certificate chain would need to be embedded as a custom assertion, losing interoperability.

---

## 3. Self-Signed X.509 + Hardware Attestation

### 3.1 Certificate Generation in StrongBox

**API:** Android Keystore `KeyGenParameterSpec.Builder.setIsStrongBoxBacked(true)`
**Source:** [Android Keystore documentation](https://developer.android.com/privacy-and-security/keystore)

```kotlin
val keyPairGenerator = KeyPairGenerator.getInstance(
    KeyProperties.KEY_ALGORITHM_RSA, // or EC
    "AndroidKeyStore"
)

val parameterSpec = KeyGenParameterSpec.Builder(
    "witness-c2pa-key",
    KeyProperties.PURPOSE_SIGN
).apply {
    setDigests(KeyProperties.DIGEST_SHA256)
    setSignaturePaddings(KeyProperties.SIGNATURE_PADDING_RSA_PKCS1) // or ECDSA
    setIsStrongBoxBacked(true) // Requires API 28+
    setAttestationChallenge(challenge) // For key attestation
}.build()

keyPairGenerator.initialize(parameterSpec)
val keyPair = keyPairGenerator.generateKeyPair()

// Generate self-signed X.509 certificate
val cert = generateSelfSignedCert(keyPair, "CN=Witness User")
```

**Constraints:**
- ✅ Private key is hardware-bound, non-extractable
- ✅ Key Attestation embeds hardware properties in cert chain
- ⚠️ **Self-signed = no CA signature** (not on C2PA Trust List)

### 3.2 Key Attestation Certificate Chain

**From [Android Key Attestation docs](https://source.android.com/docs/security/features/keystore/attestation):**

Attestation chain structure:
1. **Root certificate**: Google Hardware Attestation Root (new root by April 2026)
2. **Intermediate certificate**: Device-specific batch cert
3. **Leaf certificate**: App-specific attestation cert (contains hardware claims)

**Hardware claims in attestation extension:**
- `attestationSecurityLevel`: `StrongBox` (2) or `TrustedEnvironment` (1)
- `keyMasterSecurityLevel`: Hardware vs. software
- `verified_boot_state`: Device integrity (unlocked bootloader = warning)

**Integration with C2PA:**
- C2PA signing cert: Self-signed X.509 (no Trust List)
- Attestation chain: Separate embedded blob (as custom assertion or sidecar)

**Problem:** These are **two separate certificate chains**:
1. Self-signed C2PA signing cert (for manifest signature)
2. Google-signed attestation chain (proving key is in StrongBox)

Standard C2PA validators won't understand or verify the attestation chain.

### 3.3 "Untrusted Signer" Label

**From [Hacker Factor blog](https://www.hackerfactor.com/blog/index.php?/archives/1037-C2PA-and-Untrusted-Certificates.html) and [C2PA FAQ](https://c2pa.org/faqs/):**

- C2PA Trust List: Managed by CAI (Content Authenticity Initiative)
- Membership requires: Product conformance testing + CA contract
- Self-signed certs: Show `signingCredential.untrusted` validation status
- User impact: "Untrusted signer" label in Adobe, Content Credentials Verify, etc.

**What "untrusted" means in practice:**
- ✅ Signature is **mathematically valid** (cryptography works)
- ✅ Content hash matches (hard binding verified)
- ✅ Manifest structure is valid (passes spec compliance)
- ❌ Signer is **not on Trust List** (no institutional verification)
- ❌ No "green checkmark" in UIs

**Legal/forensic implications:**
- Expert witness can verify: "The signature is cryptographically valid, content unmodified since signing"
- Court must assess: "Was the signer authorized?" (separate from crypto validity)
- Comparison: Notarized document (Trust List) vs. self-signed affidavit (self-signed cert)

---

## 4. Verification Flow

### 4.1 Post-Decryption Verification

**Scenario:** User decrypts video for lawyer/journalist. Does C2PA "just work"?

**Steps:**
1. Decrypt chunk: `plaintextChunk = decrypt(encryptedChunk, videoKey)`
2. Extract manifest: `manifest = c2pa.readManifest(plaintextChunk)`
3. Verify signature: `c2pa.validateManifest(manifest)` → ⚠️ `signingCredential.untrusted`
4. Verify hard binding: SHA-256(chunk) matches manifest hash → ✅
5. Check assertions: Device, timestamp, location → ✅

**Result:** Verification succeeds **except Trust List check**.

**Standard tools that work:**
- ✅ [Adobe Content Credentials Verify](https://contentcredentials.org/verify)
- ✅ [c2patool CLI](https://opensource.contentauthenticity.org/docs/c2patool/)
- ✅ [Content Authenticity Initiative SDKs](https://opensource.contentauthenticity.org/)

**What they show:**
- ⚠️ "This content includes Content Credentials, but the signer is not verified."
- ✓ Signature valid, content unmodified
- ✓ Assertions (device, timestamp, location) visible

### 4.2 Hardware Attestation Verification (Separate Step)

**Problem:** Standard C2PA tools **don't verify Android Key Attestation**.

**Custom verification required:**
```kotlin
// 1. Extract attestation chain from custom assertion
val attestationChain = manifest.getCustomAssertion("android.key_attestation")

// 2. Verify chain up to Google root
val isValid = AndroidKeyAttestation.verify(attestationChain, googleRootCert)

// 3. Check hardware claims
val attestation = AndroidKeyAttestation.parse(attestationChain)
assert(attestation.attestationSecurityLevel == SecurityLevel.STRONGBOX)
assert(attestation.verifiedBootState == VerifiedBootState.VERIFIED)
```

**Implications:**
- ❌ Requires **custom tooling** (not standard C2PA workflow)
- ❌ Verifiers need Google root certificates + attestation validation logic
- ❌ De-Googled devices: No attestation chain (falls back to self-attestation only)

### 4.3 Third-Party Verification Requirements

**For a lawyer preparing for court:**
1. **Software:** c2patool CLI or Adobe Verify
2. **Video key:** Provided by user (or court-ordered from backend)
3. **Understanding:** "Untrusted signer" doesn't mean "fake"; means "not on CAI Trust List"
4. **Expert witness:** May need to explain self-signed certs vs. Trust List membership

**Comparison to Ed25519-only:**
| Aspect | Ed25519 Only | Ed25519 + C2PA |
|--------|--------------|----------------|
| Verification tool | Custom (Witness verifier) | Standard (c2patool, Adobe) |
| Trust model | Hardware attestation | Trust List (but self-signed = untrusted) |
| Interoperability | None (bespoke format) | High (standard C2PA) |
| Legal acceptance | Novel (requires expert explanation) | Familiar (C2PA = industry standard?) |

**Reality check:** C2PA adoption in legal/forensic contexts is **minimal as of 2026**. News orgs exploring, but no case law. Google Pixel 10 C2PA has [reliability issues](https://www.hackerfactor.com/blog/index.php?/archives/1077-Google-Pixel-10-and-Massive-C2PA-Failures.html) (timestamp drift, inconsistent metadata).

---

## 5. Effort Assessment

### 5.1 Minimum Viable C2PA Integration

**Scope:** Add C2PA manifests to chunks (self-signed, StrongBox-backed), verify with standard tools.

**Implementation tasks:**
1. **Add c2pa-android SDK dependency** (~0.5 day)
   - Update build.gradle, resolve NDK requirements
   - Test on emulator + physical device with StrongBox
2. **Generate X.509 self-signed cert in StrongBox** (~1 day)
   - Implement cert generation on first launch
   - Store cert alias in secure storage
   - Wire up StrongBox key to C2PA signer
3. **Modify `ChunkEncryptor` to create C2PA manifests** (~2 days)
   - Call C2PA SDK to create manifest before encryption
   - Embed device, timestamp, location assertions
   - Bundle manifest + chunk, then encrypt
   - Handle errors (StrongBox unavailable, signing failures)
4. **Update decryption flow to extract manifest** (~1 day)
   - Modify `decryptChunkWithProvenance()` to parse C2PA manifest
   - Expose manifest data to UI/export
5. **Add verification tool to desktop app** (~2 days)
   - Command-line verifier using c2pa-rs (Rust)
   - Or integrate c2patool for batch verification
6. **Testing & documentation** (~1 day)
   - Test on StrongBox devices (Pixel 5+, Samsung S21+)
   - Fallback testing (TEE-only devices)
   - Update user docs: "Self-signed C2PA, not on Trust List"

**Total: 7.5 days** (1.5 weeks for single developer)

### 5.2 Ed25519-Only Baseline

**Current state (from codebase):**
- ✅ Ed25519 signing **already implemented** in `KeyManager.kt` (line 77-85)
- ✅ Hardware-backed signing via `UserKeyManager.kt` (line 347-354)
- ⚠️ **Fragmented:** Session-level keys (KeyManager) vs. user-level keys (UserKeyManager)

**Consolidation tasks:**
1. **Consolidate signing to user-level Ed25519 key** (~0.5 day)
   - Remove session-level `KeyManager.generateSigningKeyPair()`
   - Always use `UserKeyManager.sign()` (already StrongBox-backed)
   - Update `RecordingSession` to require UserKeyManager (line 288-296)
2. **Add Ed25519 key to Android Keystore with attestation** (~1 day)
   - Current impl: BouncyCastle software keys wrapped with master key
   - New: Generate Ed25519 key directly in Keystore (API 31+, or use ECDSA P-256 for older)
   - Request attestation at key creation
3. **Wire up attestation export** (~0.5 day)
   - Fetch attestation chain from Keystore
   - Include in video metadata or chunk 0
4. **Update verification tool** (~1 day)
   - Verify Ed25519 signature
   - Validate attestation chain
   - Check hardware claims (StrongBox, verified boot)
5. **Testing & documentation** (~0.5 day)

**Total: 3.5 days** (0.7 weeks for single developer)

### 5.3 Risk Comparison

| Risk | Ed25519 Only | Ed25519 + C2PA |
|------|--------------|----------------|
| SDK maturity | ✅ BouncyCastle (proven) | ⚠️ c2pa-android (new, less battle-tested) |
| Build complexity | ✅ Pure Kotlin/Java | ⚠️ Requires NDK, Make, Rust toolchain |
| Device compatibility | ✅ All Android (fallback to software) | ⚠️ StrongBox API 28+, TEE fallback |
| Forensic acceptance | ❓ Novel approach (requires expert) | ❓ C2PA = standard, but self-signed = untrusted |
| Maintenance burden | ✅ Low (standard crypto) | ⚠️ Higher (C2PA spec evolves, SDK updates) |
| Interoperability | ❌ None (custom format) | ✅ Standard C2PA (but untrusted label) |

### 5.4 Incremental Approach (Recommendation)

**Phase 1: Ed25519 Baseline (Pre-MVP)** — 3.5 days
- Consolidate to hardware-backed Ed25519 keys
- Add attestation support
- Build verification tool

**Phase 2: C2PA Add-On (Post-MVP, if demand emerges)** — 7.5 days
- Add C2PA manifests as **optional** signing layer
- Feature flag: `ENABLE_C2PA_SIGNING`
- Allows A/B comparison in real-world usage

**Rationale:**
1. **Immediate value:** Ed25519 + attestation provides hardware-backed signing now
2. **Deferred complexity:** C2PA adds 2x effort for marginal forensic benefit (self-signed = untrusted)
3. **Evidence-based decision:** If courts/journalists demand C2PA, add it. If not, saved 7.5 days.

---

## 6. Adoption & Real-World Status

### 6.1 Industry Adoption (2026)

**Confirmed deployments:**
- ✅ **Google Pixel 10** (Sept 2025): Native C2PA support, Assurance Level 2 ([source](https://security.googleblog.com/2025/09/pixel-android-trusted-images-c2pa-content-credentials.html))
- ✅ **Adobe Creative Cloud**: Firefly, Photoshop, Premiere (C2PA signing via Adobe CA)
- ⚠️ **News organizations**: BBC, New York Times "exploring" (no production deployment confirmed)

**Problem:** Pixel 10 C2PA implementation has **serious reliability issues**:
- Timestamp drift (random 1-3 second shifts between captures)
- Metadata inconsistencies (AI processing changes not tracked)
- Video attachments randomly included/excluded ([source](https://www.hackerfactor.com/blog/index.php?/archives/1077-Google-Pixel-10-and-Massive-C2PA-Failures.html))

### 6.2 Legal/Forensic Use

**Current status (2026):**
- ❌ **No case law** citing C2PA Content Credentials as evidence
- ⚠️ CAI hosted conversation on "C2PA in court" (Feb 2026), but no published outcomes
- ⚠️ Legal analysis: ["86% fake - 100% admissible?"](https://www.kennedyslaw.com/en/thought-leadership/article/2026/86-fake-100-admissible-rethinking-evidence-in-the-ai-era/) — courts still accepting AI-manipulated media

**Expert opinion:**
- "A C2PA Manifest signed by an untrusted signer has no more value than any other documentation" ([source](https://www.hackerfactor.com/blog/index.php?/archives/1037-C2PA-and-Untrusted-Certificates.html))
- Self-signed C2PA = digital affidavit (not notarized)

**Comparison to Witness goal:**
- Witness goal: **Cryptographically provable** recording integrity for police accountability
- C2PA self-signed: Proves *content unmodified*, but not *who recorded* (without Trust List)
- Hardware attestation: Proves *hardware-bound key*, but not recognized by C2PA ecosystem

**Assessment:** C2PA **does not materially improve** Witness's legal position vs. Ed25519 + attestation.

### 6.3 Future-Proofing Argument

**Claim:** "C2PA will become expected standard for evidence credibility."

**Counter-evidence:**
1. **Adoption is slow:** 5+ years since C2PA launch, minimal forensic use
2. **Trust List gatekeeping:** CAI controls membership, opaque criteria
3. **Self-signed is second-class:** No path from "untrusted" to "trusted" without CA contract
4. **Pixel 10 failures:** First mass-market C2PA phone has reliability issues (Feb 2026)

**Realistic timeline:**
- 2026-2028: C2PA remains niche (creative industry, AI provenance)
- 2028-2030: Possible forensic adoption **if** reliability improves and courts recognize
- 2030+: May become standard **if** Trust List barriers removed

**Witness position:**
- Ed25519 + attestation provides **strong cryptographic evidence** today
- C2PA adds **interoperability** but not **legal strength** (self-signed)
- If C2PA becomes expected: 7.5-day add-on is manageable pivot

---

## 7. Reframing: Veracity & Portability (Added by TPM)

The spike recommendation optimized for legal courtroom value and effort. The founder's actual priorities are **veracity** (does the evidence prove what it claims, inspectable by anyone?) and **portability** (can the evidence move between systems and survive without Witness-specific tooling?).

### Veracity
Both Ed25519 + attestation and C2PA + attestation provide equivalent cryptographic proof. The difference: C2PA structures assertions (timestamp, device, location, hard binding) in a **standard format** any tool can parse. Ed25519-only wraps the same data in a custom format only Witness tools can read. Veracity is equivalent cryptographically, but C2PA makes it *inspectable by anyone* without trusting Witness software.

### Portability
C2PA is clearly superior. Evidence lives in a standard container. If Witness disappears, a journalist with c2patool can still verify the recording. Ed25519-only locks evidence to the app's survival — every verifier needs Witness-specific software.

### "Untrusted Signer" Reframed
The "untrusted" label is about Trust List membership, not evidence validity. An "untrusted" C2PA manifest still:
- Proves content is unmodified (hard binding verified)
- Has parseable assertions (timestamp, device, location)
- Works in standard tools (Adobe Verify, c2patool)
- Is structurally inspectable by any third party

It just doesn't have a CA vouching for who signed it. For Witness's use case, hardware attestation fills that gap (proves genuine device, separate from C2PA trust model).

### Performance: Unverified Estimates (NOT Benchmarks)

The latency numbers in this report (35-80ms per chunk for C2PA vs. 5-15ms for Ed25519) are **estimates from documentation, not measurements on real devices.** No code was run. Key unknowns:

1. **Can signing keep up with real-time recording?** 80ms within a 2-second chunk window is theoretically fine. But on low-end devices with weaker StrongBox implementations, latency is unknown.
2. **Does manifest creation block the recording pipeline?** Adding C2PA manifest creation before encryption is a synchronous step. If it takes 80ms on a slow device, the pipeline is blocked for 80ms. Unknown whether this affects recording quality under stress.
3. **Manifest size overhead:** 10-20 KB per chunk × 200 chunks = 2-4 MB per recording. Meaningful for users on limited data plans or slow upload connections.
4. **Double signing:** C2PA signs the manifest (X.509) + existing pipeline signs ciphertext (Ed25519). Combined latency on real hardware is unmeasured.
5. **Stress conditions:** This app is used during police encounters — adrenaline, movement, intermittent connectivity. Performance margins matter more here than in normal recording apps.

**These questions require a performance benchmark spike before committing to C2PA for the recording pipeline.** The feasibility spike was research-only; a follow-up implementation spike with actual device measurements is needed if C2PA is pursued.

### Revised Decision Framework

Through the veracity + portability lens:
- **Ed25519-only** = strong crypto, zero portability. Custom format is a dead end if evidence needs to move between systems.
- **C2PA self-signed** = strong crypto, standard portability. "Untrusted" label is about organizational trust, not evidence validity. Performance impact is unknown.
- **The effort delta (7.5 vs 3.5 days) may be worth paying** if portability is a core requirement, because the custom format creates portability debt from day 1.
- **Performance is the open risk.** If C2PA signing can't keep up with real-time recording on target devices, it's a non-starter regardless of portability benefits.

---

## 8. Original Recommendation (Spike Author)

### Recommendation: Ed25519 First, C2PA Later

**Rationale:**

1. **Effort delta: 2x higher for C2PA** (7.5 days vs. 3.5 days)
2. **Legal value: Equivalent** (self-signed C2PA ≈ Ed25519 + attestation)
3. **Interoperability: Yes, but...** C2PA tools show "untrusted" (requires explanation anyway)
4. **Adoption: Unproven** (no forensic track record, Pixel 10 has issues)
5. **Risk: Higher** (SDK maturity, build complexity, maintenance)

**What Ed25519 + Attestation Provides:**
- ✅ Hardware-bound signing key (StrongBox/TEE)
- ✅ Google-signed attestation chain (proves genuine hardware)
- ✅ Chunk-level signatures (integrity + non-repudiation)
- ✅ Battle-tested crypto (BouncyCastle, Android Keystore)

**What C2PA Adds:**
- ✅ Interoperability with Adobe/CAI tools (but "untrusted" label)
- ❌ Does NOT add legal strength (self-signed = no Trust List)
- ❌ Does NOT add hardware verification (attestation is separate)
- ⚠️ Adds complexity (SDK, X.509, manifest overhead)

**Decision Framework:**
- **If courts/journalists demand C2PA:** Add it (7.5-day sprint)
- **If hardware attestation becomes recognized:** Ed25519 is sufficient
- **If neither happens:** Saved 7.5 days by deferring

### Minimal Viable Ed25519 Implementation (3.5 Days)

**Priority 1: Consolidate signing** (0.5 day)
- Remove session-level `KeyManager.generateSigningKeyPair()`
- Use `UserKeyManager.sign()` everywhere
- Update `RecordingSession` line 288-296

**Priority 2: Keystore-native Ed25519** (1 day)
- Generate Ed25519 key directly in Keystore (API 31+)
- Fallback: ECDSA P-256 (API 23+) or BouncyCastle (older)
- Request attestation at key creation

**Priority 3: Attestation export** (0.5 day)
- Fetch attestation chain from Keystore
- Include in video metadata (chunk 0 or sidecar)

**Priority 4: Verification tool** (1 day)
- Kotlin CLI tool: `verify-witness-video`
- Checks: Ed25519 signature + attestation chain + hardware claims

**Priority 5: Testing** (0.5 day)
- Test on Pixel, Samsung, emulator
- Document fallback behavior (no StrongBox)

**Output:** Production-ready signing with hardware attestation, no C2PA dependency.

---

## 8. Open Questions (If C2PA Pursued Later)

1. **Manifest size optimization:** 10-20 KB per chunk × 200 chunks = 2-4 MB overhead. Can manifests be compressed or deduplicated?

2. **Chunk relationships:** C2PA supports `parentOf` for chain-of-custody. Does retroactive linking require re-signing prior chunks?

3. **Attestation integration:** Custom assertion for Android Key Attestation? Or separate sidecar? No standard exists.

4. **Trust List path:** If Witness seeks Trust List membership (unlikely), requires:
   - Operating a CA (infrastructure cost)
   - C2PA Conformance Program testing ($$ + 6-12 months)
   - Ongoing compliance (annual audits)

5. **Offline verification:** C2PA spec "strongly recommends" timestamping via external TSA (time-stamp authority). Does this break offline signing?

6. **Low-end device performance:** StrongBox signing 35-80ms on Pixel. What about Pixel 3a, budget Samsungs?

---

## 9. Sources

**C2PA Specification & Tools:**
- [C2PA Technical Specification 2.2](https://spec.c2pa.org/specifications/specifications/2.2/specs/C2PA_Specification.html)
- [C2PA Manifest Structure](https://opensource.contentauthenticity.org/docs/manifest/understanding-manifest/)
- [c2pa-android GitHub](https://github.com/contentauth/c2pa-android)
- [C2PA Open Source Tools](https://opensource.contentauthenticity.org/docs/c2pa-android/)

**Android Keystore & StrongBox:**
- [Android Keystore System](https://developer.android.com/privacy-and-security/keystore)
- [Key Attestation Documentation](https://developer.android.com/privacy-and-security/security-key-attestation)
- [Safeguarding Cryptographic Keys: TEE and StrongBox](https://medium.com/@dfs.techblog/safeguarding-cryptographic-keys-implementing-tee-and-strongbox-in-android-applications-7894c800e43e)

**C2PA Adoption & Criticism:**
- [Google Pixel 10 C2PA Support](https://security.googleblog.com/2025/09/pixel-android-trusted-images-c2pa-content-credentials.html)
- [Google Pixel 10 C2PA Failures Analysis](https://www.hackerfactor.com/blog/index.php?/archives/1077-Google-Pixel-10-and-Massive-C2PA-Failures.html)
- [C2PA and Untrusted Certificates](https://www.hackerfactor.com/blog/index.php?/archives/1037-C2PA-and-Untrusted-Certificates.html)
- [C2PA in a Court of Law](https://hackerfactor.com/blog/index.php?/archives/1080-C2PA-in-a-Court-of-Law.html)
- [Privacy, Identity and Trust in C2PA](https://worldprivacyforum.org/posts/privacy-identity-and-trust-in-c2pa/)
- [Adobe Content Authenticity for Enterprise](https://business.adobe.com/blog/content-authenticity-arrives-for-enterprises)

**Legal & Forensic Context:**
- [86% Fake - 100% Admissible? Rethinking Evidence in AI Era](https://www.kennedyslaw.com/en/thought-leadership/article/2026/86-fake-100-admissible-rethinking-evidence-in-the-ai-era/)
- [C2PA FAQ](https://c2pa.org/faqs/)

---

## Appendix: Ed25519 vs. C2PA Feature Comparison

| Feature | Ed25519 Only | Ed25519 + C2PA Self-Signed | C2PA Trust List |
|---------|--------------|----------------------------|-----------------|
| **Cryptographic validity** | ✅ | ✅ | ✅ |
| **Hardware-backed key** | ✅ (StrongBox/TEE) | ✅ (StrongBox/TEE) | ✅ |
| **Proof of origin** | ✅ (via attestation) | ✅ (via attestation) | ✅ (via CA cert) |
| **Content integrity** | ✅ (SHA-256 hash) | ✅ (hard binding) | ✅ (hard binding) |
| **Standard interoperability** | ❌ (custom format) | ✅ (C2PA spec) | ✅ (C2PA spec) |
| **Verification tools** | Custom | Adobe, c2patool | Adobe, c2patool |
| **Trust indicator in UI** | N/A | ⚠️ "Untrusted" | ✅ "Verified" |
| **Legal acceptance** | ❓ Novel | ❓ Novel | ❓ Emerging |
| **Effort (days)** | 3.5 | 11 | 11 + CA setup |
| **Maintenance burden** | Low | Medium | High |
| **External dependencies** | None | c2pa-android SDK | SDK + CA contract |
| **Recommendation for Witness** | **✅ Do now** | ⚠️ Defer | ❌ Out of scope |

---

**End of Report**
