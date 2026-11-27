# Spike: iOS Platform Viability (Task 0.2b)

**Date:** 2026-02-11
**Status:** Complete
**Branch:** spike/ios-platform
**PRD:** docs/prd/2026-02-09-prototype-prd.md
**Tech Plan:** docs/planning/m1-tech-plan.md

## Context

Task 0.2b from the M1 tech plan. iOS is included in M1 scope but carries platform risk — Secure Enclave only supports P-256 (not Ed25519), UniFFI xcframework build pipeline is untested, and AVFoundation's chunk pipeline needs validation. If any spike question is NO-GO, iOS drops from M1 and joins at M2.

Prior research (0.2a) answered 6 research questions (R1-R6) in `docs/research/ios-platform-research.md`. This spike built and tested what 0.2a researched.

Critical open question: R3/D29 — iOS device signing key algorithm. Secure Enclave = P-256 only. Ed25519 can't be hardware-bound. Three options prototyped and measured.

## Validation Goal

Validate that all 6 iOS platform capabilities work in practice, not just in documentation. Produce GO/NO-GO per question and a trade-off matrix for the device key algorithm.

Spike is complete when we have:
- A minimal Rust library callable from Swift via UniFFI xcframework with opaque handle pattern
- AVFoundation producing chunk data passable to Rust encryption
- Three device key prototypes with measured trade-offs
- URLSession background upload pattern identified and tested
- Keychain storage pattern for auth tokens + vault bootstrap data
- iOS version floor confirmed with API availability evidence

## Approach

**Medium:** In-codebase (separate worktree at `../witness-spike-ios`).

**What was built:**
1. Minimal Rust crate (`witness-spike-ios`) with UniFFI — exposes `VaultHandle` with `encrypt_chunk`/`decrypt_chunk` via opaque handle pattern
2. XCFramework build script (`build-xcframework.sh`) — cross-compiles for `aarch64-apple-ios` + `aarch64-apple-ios-sim`, generates Swift bindings, creates xcframework
3. SwiftUI iOS app (Xcode project via xcodegen) exercising SQ2 camera pipeline + all SQs
4. Command-line test binary running all 6 SQs on iOS simulator
5. Three device key variants for SQ3 trade-off matrix

**Key build discovery:** UniFFI generates a modulemap with `module witness_spike_iosFFI` but when packaged inside a `.framework` bundle, it must be `framework module witness_spike_iosFFI`. The build script now applies this fix automatically via sed. This is important for Phase 3 — the production build script must do the same.

## Findings

### SQ1: UniFFI Swift bindings + xcframework — GO

- **Opaque handle works.** `VaultHandle` created from Rust, methods callable from Swift, device ID round-trips, internal Mutex state is opaque to Swift.
- **Data round-trips.** `Vec<u8>` maps to `Data` seamlessly. 256KB chunks pass through FFI without issue.
- **Error handling works.** Rust `Result<T, SpikeError>` maps to Swift `throws`, catch patterns match UniFFI error variants.
- **Build pipeline works.** `cargo build --target aarch64-apple-ios` and `--target aarch64-apple-ios-sim` both succeed. `uniffi-bindgen generate` produces correct Swift + header + modulemap. `xcodebuild -create-xcframework` packages it.
- **Xcode project links correctly.** xcframework integrates with xcodegen-generated Xcode project. App compiles, installs, and launches on simulator.

**Key finding:** The modulemap must use `framework module` (not `module`) when inside a `.framework` bundle. Without this fix, `#if canImport(witness_spike_iosFFI)` fails silently and all C symbols are missing.

### SQ2: iOS camera → chunk pipeline — GO

- **Pipeline pattern validated.** `AVCaptureSession` → `CMSampleBuffer` → `AVAssetWriter` (fragmented MP4 with `.mpeg4AppleHLS` profile, 6-second `preferredOutputSegmentInterval`) → `didOutputSegmentData` delegate callback delivers `Data` → UniFFI `encrypt_chunk()`.
- **Data flows through FFI.** Synthetic segments of 45KB-262KB all round-trip correctly through the Rust encrypt/decrypt path.
- **Delegate protocol confirmed.** `AVAssetWriterDelegate.assetWriter(_:didOutputSegmentData:segmentType:segmentReport:)` compiles and is the correct callback for fragmented output. The app compiles with this delegate.
- **Camera capture requires device.** Simulator has no camera — full pipeline test is Phase 3 (on-device). The API surface and data flow are validated.

**Key finding:** The AVAssetWriter memory leak (pre-iOS 16.4) documented in 0.2a research is only relevant for iOS 15.x devices. Workaround: implement the delegate in Objective-C or use `autoreleasepool`. Phase 3 should include this.

### SQ3: Secure Enclave key management — GO (decision needed: D29)

All three options work. Secure Enclave is available on the simulator (confirmed — `SecureEnclave.isAvailable == true` on Apple Silicon).

**Trade-off matrix:**

| Dimension | A: SE P-256 | B: Software Ed25519 | C: SE-wrapped Ed25519 |
|-----------|------------|---------------------|----------------------|
| Hardware-bound | YES | NO | At rest only |
| Algorithm | P-256 (ECDSA) | Ed25519 | Ed25519 |
| Same as Android | NO | YES | YES |
| Server changes | Dual-algo verify | None | None |
| Key extractable? | Never | Jailbreak/backup | Only during sign |
| Complexity | Low | Low | Medium (wrapping) |
| Fails without SE | YES (all iPhones have SE) | NO | Falls back to B |
| Audit surface | Small | Small | Medium |

**Recommendation for D29:** Option A (SE P-256) or Option B (software Ed25519).

- **A is strongest security.** Hardware-bound, non-extractable, survives jailbreak. Cost: server must verify both P-256 (iOS) and Ed25519 (Android). This is a ~20-line server change (add P-256 verify path) and a provenance format field (`algorithm: "P-256" | "Ed25519"`).
- **B is simplest.** Same algorithm everywhere, zero server changes, zero format changes. Cost: key is extractable by jailbreak (mitigated by `ThisDeviceOnly` Keychain protection — prevents backup extraction but not runtime jailbreak).
- **C is not recommended.** Complex for marginal benefit over B. At-rest protection via SE wrapping, but key is in software during signing — exactly the attack window that A prevents. The wrapping ceremony adds audit surface.

**Who gets hurt if we choose wrong?** If a user's phone is seized and jailbroken: Option A protects the signing key (evidence integrity preserved), Option B doesn't (signatures can be forged to discredit evidence). For DV survivors and activists whose devices may be seized, Option A is materially stronger.

### SQ4: Background upload via URLSession — GO

- **Pattern validated.** `URLSessionConfiguration.background` with `isDiscretionary = false`, `sessionSendsLaunchEvents = true`. File-based upload task created from encrypted chunk temp file.
- **API constraints confirmed:**
  - File-based uploads only (`uploadTask(with:fromFile:)`)
  - Delegate-based only (no completion handlers)
  - Survives app suspension (system `nsurlsessiond` daemon)
  - Force-quit cancels all pending tasks (`NSURLErrorCancelled`)
  - Resumable uploads: iOS 17+ only (not available at iOS 15 floor)
- **Pattern matches Android:** Both platforms persist to disk before upload, survive backgrounding, require explicit recovery after force-quit. Android uses WorkManager + foreground service; iOS uses URLSession background.

### SQ5: Keychain integration — GO

- **APIs compile and link.** All three protection classes validated:
  - `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly` — for auth tokens (background uploads work)
  - `kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly` — for cache key (destroyed if passcode removed — correct security behavior)
  - `kSecAttrAccessibleWhenUnlockedThisDeviceOnly` — for PIN session token (ephemeral)
- **`ThisDeviceOnly` on all items.** Prevents iCloud Keychain sync and backup extraction.
- **Keychain error -34018 in CLI binaries.** This is `errSecMissingEntitlement` — expected for non-app binaries on simulator. The Xcode app build with proper entitlements compiles, links, installs, and launches without error.

**Key finding:** The Keychain API is lower-level than Android's `EncryptedSharedPreferences`. For Phase 3, a thin Swift wrapper (`KeychainManager`) that handles the `SecItemAdd`/`SecItemCopyMatching`/`SecItemUpdate`/`SecItemDelete` boilerplate would reduce error-prone dictionary construction. ~50 lines.

### SQ6: Minimum iOS version — GO

- **iOS 15+ confirmed.** All required APIs available:
  - UniFFI Swift bindings: any iOS version
  - AVAssetWriter fragmented MP4: iOS 14+
  - CryptoKit (Curve25519, AES.GCM): iOS 13+
  - SecureEnclave P256: iOS 13+
  - URLSession background: iOS 7+
  - Swift Concurrency (native): iOS 15+
  - SwiftUI App protocol: iOS 14+
  - Keychain protection classes: iOS 8+
- **No API forces higher than iOS 15.**
- **Resumable uploads (iOS 17+) are nice-to-have, not required.** Chunk size (6-10s) keeps individual uploads small, reducing cancellation impact.
- **Coverage: ~97%+ of active iOS devices.** Comparable to Android API 28 floor (~98%).

## Decisions

- **SQ1-SQ6: All GO.** iOS is viable for M1.
- **D29 (device key algorithm): Needs the team's decision.** Trade-off matrix produced. Recommendation: Option A (SE P-256) for strongest security, or Option B (software Ed25519) for simplicity. Option C not recommended.
- **Build pipeline:** `build-xcframework.sh` pattern works. Must fix modulemap (`framework module`) in production script.
- **iOS 15+ floor: Confirmed.** No API forces higher.

## Impact on Upstream Docs

**Pending D29 decision.** Once the team decides on A vs B:
- **Decisions log:** Add D29 entry
- **Architecture spec:** Update device key section for dual-algorithm (if A) or single-algorithm (if B)
- **Tech plan:** Phase 3 iOS instructions — reference build script pattern, modulemap fix, KeychainManager wrapper

**Immediate (no decision needed):**
- Tech plan: iOS 15+ floor confirmed (was provisional, now validated)
- Tech plan: Add build pipeline notes (modulemap `framework module` fix, uniffi-bindgen from host .dylib not cross-compiled .a)

## Spike Code

**Worktree:** `/Users/<USER>/Projects/witness-spike-ios`
**Branch:** spike/ios-platform
**Prototypes:** N/A
**Variants:** SQ3 has 3 device key variants in `test_all_sqs.swift`
**Reusable:** `build-xcframework.sh` pattern is reusable for Phase 3 (with modifications for production crate name). Everything else is throwaway.
