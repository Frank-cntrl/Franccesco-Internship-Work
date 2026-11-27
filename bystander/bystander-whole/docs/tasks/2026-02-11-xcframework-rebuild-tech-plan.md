# XCFramework Rebuild After C1/C2/M1 Breaking Changes - Technical Plan

**Date:** 2026-02-11
**Status:** Planning
**PRD:** N/A — maintenance task triggered by Rust breaking changes (commit ee3cb4b)

## Overview

The Rust crypto core just had 3 breaking changes committed:
- **C1:** `compute_signing_input` adds `json_len(4-byte LE u32)` prefix (eliminates concatenation boundary ambiguity). Exported via FFI so platforms call Rust instead of constructing signing input independently.
- **C2:** `derive_chunk_key` removed from FFI exports (D24 — raw chunk key bytes must never cross FFI)
- **M1:** Recovery code uses Crockford Base32 instead of hex. `initializeFromRecovery` now calls `decode_recovery_code()` which expects 53-char Crockford codes, not 64-char hex strings.

The xcframework hasn't been rebuilt since these changes. Three categories of Swift breakage:

1. **Compile error (C2):** `VideoPlaybackTests.swift:1009` calls `deriveChunkKey()` — removed from FFI.
2. **Runtime failure (M1):** 11 test helpers across 3 files construct recovery codes as hex strings (`recoveryKeyData.map { String(format: "%02x", $0) }.joined()`). After rebuild, all `initializeFromRecovery` calls fail with `InvalidRecoveryCode` because Rust now expects Crockford Base32.
3. **Correctness issue (C1):** 18 locations across `CameraRecordingTests.swift` (13) and `VideoPlaybackTests.swift` (5) manually construct signing input as `provenanceJson + videoData` (no `json_len` prefix). These won't fail at runtime (Rust doesn't verify external signatures in `processChunk`), but they encode the wrong format. Should use `computeSigningInput()` FFI call.

Goal: rebuild xcframework, fix all three categories, verify iOS app compiles and tests pass on simulator.

## Architecture

No architecture changes — rebuild and fixup. The pipeline is:

```
Rust source (already updated) → cross-compile → uniffi-bindgen → xcframework → Swift bindings
                                                                                    ↓
                                                          Fix compile errors (C2), runtime failures (M1),
                                                          correctness issues (C1)
                                                                    ↓
                                                              Verify on simulator
```

---

## Section 1: Rebuild and Fix

#### 1.1 Rebuild xcframework with updated Rust FFI

**Depends on:** none
**Files:** `witness-validation/ios/build/` (rebuilt artifacts), `witness-validation/ios/Witness/Generated/witness_core.swift` (regenerated)

Run `./witness-validation/ios/scripts/build-xcframework.sh debug` to rebuild the xcframework. This regenerates the Swift bindings with the updated FFI surface. The `debug` profile is used for faster iteration — it does not affect the FFI surface or binding generation.

After rebuild, diff old vs new `witness_core.swift` to verify only expected changes: `computeSigningInput` added, `deriveChunkKey` removed.

**Test scenarios:** (no test file — build verification)
- Build script exits 0
- Generated `witness_core.swift` contains `computeSigningInput` and does NOT contain `deriveChunkKey`

**Verify:** `./witness-validation/ios/scripts/build-xcframework.sh debug` exits 0

#### 1.2 Fix recovery code test helpers — hex to Crockford Base32 (M1)

**Depends on:** 1.1
**Files:** `witness-validation/ios/WitnessTests/CryptoVaultIntegrationTests.swift`, `witness-validation/ios/WitnessTests/CameraRecordingTests.swift`, `witness-validation/ios/WitnessTests/VideoPlaybackTests.swift`

11 test helpers across 3 files construct recovery codes as hex strings. After M1, Rust expects Crockford Base32. All `initializeFromRecovery` calls will fail with `InvalidRecoveryCode`.

**Fix pattern:** Replace hand-rolled hex encoding + AES-GCM encryption with Rust FFI calls:
```
// OLD (broken after M1):
let recoveryKey = SymmetricKey(size: .bits256)
let recoveryCode = recoveryKeyData.map { String(format: "%02x", $0) }.joined()
let sealedBox = try AES.GCM.seal(libraryKey, using: recoveryKey)
// ... manual blob construction ...
let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)

// NEW (uses Rust FFI):
let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
let recoveryCode = generateRecoveryCode()
let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
```

This is simpler (fewer lines), uses the canonical Rust implementation (guaranteed valid Crockford codes with check digit), and removes the need for `SymmetricKey` / `AES.GCM` from test helpers.

**CryptoKit import cleanup:** After this fix, `CryptoVaultIntegrationTests.swift` no longer uses CryptoKit at all (the recovery helper was its only usage). Remove `import CryptoKit` from that file. `CameraRecordingTests.swift` and `VideoPlaybackTests.swift` still use CryptoKit for P256 signing in `MockDeviceSigner` — keep the import in those files.

**Affected locations** (11 total):
- `CryptoVaultIntegrationTests.swift`: line 37
- `CameraRecordingTests.swift`: lines 307, 621, 713, 1059, 1243, 1352
- `VideoPlaybackTests.swift`: lines 281, 561, 704, 909

**Test scenarios:** (`witness-validation/ios/WitnessTests/CryptoVaultIntegrationTests.swift`)
- `makeInitializedVault()` succeeds (no `InvalidRecoveryCode`)
- Vault is initialized after call (`vault.isInitialized()` returns true)
- All existing tests that use these helpers pass unchanged

**Verify:** `xcodebuild test` for each affected test class passes

#### 1.3 Fix VideoPlaybackTests.swift — replace deriveChunkKey call + C1 signing input (C2, C1)

**Depends on:** 1.2
**Files:** `witness-validation/ios/WitnessTests/VideoPlaybackTests.swift`

Two fixes in this file:

**C2 fix (deriveChunkKey removal):** `VideoPlaybackTests.swift:1009` calls `deriveChunkKey()` — removed from FFI. Replace with a `processChunk`/`decryptChunk` round-trip. The test at line ~982 (`testUnwrapContactVideoKeyWithInboxId`) already has a sharer vault (with video key) and recipient vault. The replacement:

```swift
// OLD (line 1007-1013):
let videoId = "inbox-shared-video"
let chunkKey = try deriveChunkKey(vault: recipientVault, videoId: videoId, chunkIndex: 0)
XCTAssertEqual(chunkKey.count, 32, "...")

// NEW — encrypt with sharer vault, decrypt with recipient vault:
let testVideoData = Data(repeating: 0xAB, count: 64)
let testProvenance = Data("{\"test\":true}".utf8)
let testSigningInput = computeSigningInput(provenanceJson: testProvenance, videoBytes: testVideoData)
let testSig = try signer.sign(data: testSigningInput)
let videoId = "inbox-shared-video"
let encrypted = try processChunk(
    vault: sharerVault, videoId: videoId, chunkIndex: 0,
    videoBytes: testVideoData, externalSignature: testSig, provenanceJson: testProvenance)
let decrypted = try decryptChunk(vault: recipientVault, videoId: videoId, chunkIndex: 0, encrypted: encrypted)
XCTAssertEqual(decrypted.videoBytes, testVideoData,
    "After unwrapContactVideoKey with inboxId, must be able to decrypt chunks")
```

Note: the `signer` and `sharerVault` are already available in the test method's scope (set up around line 980). Use `computeSigningInput()` for the signing input — NOT the manual concatenation pattern.

**C1 fix (signing input format):** 5 locations manually construct signing input with the old format:
- Line 312: `var signingInput = Data(); signingInput.append(provenanceJson); signingInput.append(videoData)`
- Line 747: same pattern with `originalData`
- Line 799: same pattern
- Line 860: `var sigInput = Data(); sigInput.append(...)`
- Line 943: `var sigInput = Data(); sigInput.append(...)`

Replace all with: `let signingInput = computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)`

**Test scenarios:** (`witness-validation/ios/WitnessTests/VideoPlaybackTests.swift`)
- `testUnwrapContactVideoKeyWithInboxId`: encrypt/decrypt round-trip succeeds, `decrypted.videoBytes == testVideoData`
- All 5 signing input locations use `computeSigningInput()` FFI call
- All existing tests pass

**Verify:** `xcodebuild test -project witness-validation/ios/Witness.xcodeproj -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16' -only-testing:WitnessTests/VideoPlaybackTests`

#### 1.4 Fix CameraRecordingTests.swift — use computeSigningInput FFI (C1)

**Depends on:** 1.2
**Files:** `witness-validation/ios/WitnessTests/CameraRecordingTests.swift`

13 locations manually construct signing input with the old format. Replace all with the `computeSigningInput()` FFI call.

**Fix pattern:**
```swift
// OLD:
var signingInput = Data()
signingInput.append(provenanceJson)
signingInput.append(videoData)

// NEW:
let signingInput = computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)
```

**Affected locations** (13 total):
- Standard `signingInput` pattern: lines 341-343, 380-382, 434-436, 483-485, 527-529, 580-582, 646-648, 827-829, 1277-1279, 1326-1328
- `sigInput` variant: lines 1091-1093
- `sigInput1` variant: lines 1375-1377
- `expectedSigningInput` in `testSigningInputIsProvenanceConcatVideo`: lines 684-686

**Two tests need assertion updates:**

`testSigningInputIsPlaintextNotCiphertext` (line 639): Update doc comment from "D13: Signing input = provenance_json || video_bytes" to "D13/C1: Signing input = json_len(4 LE) || provenance_json || video_bytes". Use `computeSigningInput()` for the signing input. The test's core assertion (signing input is plaintext, not ciphertext) remains valid.

`testSigningInputIsProvenanceConcatVideo` (line 671): This test currently asserts `signingInput == provenanceJson + videoData`. After the fix, it should verify the C1 format:
```swift
let signingInput = computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)

// Verify json_len prefix (4 bytes LE)
let prefixBytes = signingInput.prefix(4)
let jsonLen = prefixBytes.withUnsafeBytes { $0.load(as: UInt32.self).littleEndian }
XCTAssertEqual(jsonLen, UInt32(provenanceJson.count), "C1: json_len prefix must equal provenance length")

// Verify provenance follows prefix
let provenanceRange = signingInput[4..<(4 + Int(jsonLen))]
XCTAssertEqual(Data(provenanceRange), provenanceJson, "Provenance bytes must follow json_len prefix")

// Verify video follows provenance
let videoRange = signingInput[(4 + Int(jsonLen))...]
XCTAssertEqual(Data(videoRange), videoData, "Video bytes must follow provenance")

// Verify order matters (reversed input differs)
let reversedInput = computeSigningInput(provenanceJson: videoData, videoBytes: provenanceJson)
XCTAssertNotEqual(signingInput, reversedInput, "D13: Order must be provenance first, then video")
```

**Test scenarios:** (`witness-validation/ios/WitnessTests/CameraRecordingTests.swift`)
- All 13 signing input constructions use `computeSigningInput()` FFI call
- `testSigningInputIsPlaintextNotCiphertext`: verifies signing input is plaintext using FFI call
- `testSigningInputIsProvenanceConcatVideo`: verifies C1 format — 4-byte LE prefix equals provenance length, then provenance bytes, then video bytes, order matters
- All existing tests pass

**Verify:** `xcodebuild test -project witness-validation/ios/Witness.xcodeproj -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16' -only-testing:WitnessTests/CameraRecordingTests`

#### 1.5 Verify full iOS project compiles and all tests pass

**Depends on:** 1.1, 1.2, 1.3, 1.4
**Files:** none (verification only)

Build the full Witness app and test target on simulator. Run all tests to confirm everything works together.

**Test scenarios:** (no test file — build verification)
- App target compiles with zero errors
- Test target compiles with zero errors
- All unit tests pass

**Verify:** `xcodebuild test -project witness-validation/ios/Witness.xcodeproj -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16'` exits 0

---

## Risks and Mitigations

| Risk | Mitigation |
|------|------------|
| Rust cross-compilation targets not installed | `rustup target add aarch64-apple-ios aarch64-apple-ios-sim` |
| Simulator name mismatch | Use `-destination 'generic/platform=iOS Simulator'` as fallback |
