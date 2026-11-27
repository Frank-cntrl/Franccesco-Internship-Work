# W11: Test Quality Remediation Phase 2 — Technical Plan

**Date:** 2026-02-26
**Status:** Planning
**Audit:** `docs/planning/test-quality-audit-2026-02-26.md`
**Scorecard:** `docs/testing/ios-test-scorecard.md`

## Overview

Phase 2 of test quality remediation targets the three remaining below-60% logic-layer files (RecordingSession at 31.5%, ProvenanceBuilder at 0%, OnboardingServices at 10%) and the weakest qualitative dimension (Concurrency at C+). The goal is B+ → A- overall, with logic layer coverage crossing the 85% threshold and Concurrency grade reaching at least B+.

All coverage percentages in this plan are **Xcode line coverage** as reported by `xcrun xccov view --report --json`, excluding SwiftUI views (18 files), hardware-dependent files (CameraManager, DeviceSigner), and generated files (witness_core.swift). This matches the Phase 1 methodology documented in the audit.

### Post-hardening baseline (updated 2026-02-26)

Camera+upload pipeline hardening (commits `c0cd162..HEAD`) added 32 tests (635→667) and ~600 lines of production code. Key coverage impacts:

| File | Scorecard (c0cd162) | Now | Change |
|------|-------------------|-----|--------|
| RecordingSession | 32.4% (92/284) | 31.5% (98/311) | +27 lines (writerQueue serialization) |
| UploadManager | 94.0% (1069/1137) | 91.5% (1102/1205) | +68 lines (fetchTokenWithTimeout, wrapped key retry) |
| TokenProvider | 100% (62/62) | 95.4% (62/65) | +3 lines (getCachedToken nonisolated) |
| TokenManager | 100% (59/59) | 95.5% (63/66) | +7 lines |
| CameraManager | excluded (538) | excluded (785) | +247 lines (ensureSessionRunning, interruption) |

### Coverage projection

Current logic layer: **83.7%** = 3,803 covered / 4,542 coverable lines.

| File | Current covered | Coverable | New lines to cover | Projected |
|------|----------------|-----------|-------------------|-----------|
| RecordingSession (311 lines) | 98 | 311 | +89 (delegate + guards + writerQueue) | 187/311 = 60% |
| ProvenanceBuilder (80 lines) | 0 | 80 | +56 | 56/80 = 70% |
| OnboardingServices (87 lines) | 9 | 87 | +35 | 44/87 = 51% |
| UploadManager (1205 lines) | 1102 | 1205 | +30 (fetchTokenWithTimeout, retry paths) | 1132/1205 = 94% |
| TokenProvider (65 lines) | 62 | 65 | +3 (getCachedToken) | 65/65 = 100% |
| TokenManager (66 lines) | 63 | 66 | +3 | 66/66 = 100% |
| **Totals** | 3,803 | 4,542 | **+216** | 4,019/4,542 = **88.5%** |

The 85% threshold is achievable with comfortable margin. The hardening work widened the gap by ~1% but also added testable new code.

## Architecture

No production code changes. All work is test-only — new test files and expanded existing test files. The approach:

1. **RecordingSession** — The 31.5% coverage gap includes the `assetWriter(_:didOutputSegmentData:...)` delegate method, the `appendVideoSample`/`appendAudioSample` methods, and new `writerQueue.sync` blocks added by the camera hardening work. On simulator, `startWriting()` skips AVAssetWriter setup, so the delegate path never fires. However, `assetWriter(_:didOutputSegmentData:...)` is a public method we can call directly with synthetic `Data`, a nil `AVAssetSegmentReport`, and `.separable`/`.initialization` segment types. The `appendVideoSample`/`appendAudioSample` methods require `CMSampleBuffer` which can be constructed programmatically. Note: `processSegmentData()` now has an `isStopping` guard (added in hardening) that silently drops segments after `finishWriting()` — existing tests that call `injectSegmentData` after `finishWriting` will now get different behavior.

2. **ProvenanceBuilder** — Currently 0% because all tests use `MockProvenanceBuilder`. The real `ProvenanceBuilder` does base64url encoding, GPS extraction from `CLLocationManager`, device metadata via `utsname`, and delegates to `DeviceSignerProtocol`. All testable with a `MockDeviceSigner` and optional `CLLocationManager`.

3. **OnboardingServices** — Three production classes (`UserDefaultsOnboardingPersistence`, `RustRecoveryCodeGenerator`, `APIPINService`) at 10% coverage. `UserDefaultsOnboardingPersistence` is trivially testable with injected `UserDefaults(suiteName:)`. `RustRecoveryCodeGenerator` calls real Rust FFI — test that output passes `validateRecoveryCode()`. `APIPINService.storePin()` is a documented no-op (D20 deferral) — one test confirming it doesn't throw.

4. **Concurrency stress tests** — The existing `testConcurrentVideoOperations` in ChunkStateStoreTests is the only concurrent test. Need stress tests for TokenProvider (50-task stampede) and ChunkStateStore (concurrent read/write with real assertions). Plus a TSan-clean run to catch data races.

5. **New hardening code coverage** — The camera+upload hardening added testable code that dropped UploadManager from 94%→91.5% and TokenProvider from 100%→95.4%. `fetchTokenWithTimeout()` (UploadManager) and `getCachedToken()` (TokenProvider) are the main gaps. These are small additions (3-30 lines each) that can be covered alongside the existing subtasks.

## Subtasks

### 1. RecordingSession Coverage (32% → ≥60%)

#### 1.1 Test AVAssetWriter delegate method directly

**Depends on:** none
**Files:** `witness-validation/ios/WitnessTests/CameraRecordingTests.swift`

Call `assetWriter(_:didOutputSegmentData:segmentType:segmentReport:)` directly on a `RecordingSession` instance (it's a public `AVAssetWriterDelegate` method). This exercises the real delegate path that produces chunks — the same code path that fires on device.

Test with `.initialization` segment type first (captures init segment data), then `.separable` segments (triggers chunk processing pipeline). Verify:
- Init segment is captured and prepended to chunk 0
- Chunk index increments correctly
- `onChunkReady` fires with correct encrypted chunk and index
- `onChunkProcessed` fires per chunk
- Final segment (after `stopWritingAndMarkStopping()`) sets total in provenance

This is the highest-value coverage gap — it covers the delegate method body which accounts for ~70 lines of currently-uncovered code.

Key decision: Call the delegate method directly rather than trying to construct a real AVAssetWriter. The method signature takes `AVAssetWriter` as first param — pass a dummy instance created via `AVAssetWriter(contentType: .mpeg4Movie)`. The method never reads from the writer param (it uses its own state). Use `AVAssetSegmentType.separable` and `.initialization` enum values directly.

Follow pattern from `RecordingSessionAdditionalTests.makeSessionWithVault()` for vault/session setup.

**Test scenarios:** (`witness-validation/ios/WitnessTests/CameraRecordingTests.swift`)
- `.initialization` segment → captured as `initSegmentData`, `chunkCount` stays 0, `onChunkReady` not called
- `.separable` segment after init → chunk 0 produced with init data prepended (assert encrypted chunk size > init + segment size), `onChunkReady` fires with index 0
- `.separable` segment without prior init → chunk 0 produced without prepend, `onChunkReady` fires with index 0
- Two `.separable` segments → indices 0 and 1, `chunkCount` == 2, `onChunkProcessed` called twice
- `onChunkReady` is nil → `chunkCount` does not increment, `onChunkProcessed` is not called (assert both)
- Encryption failure in `chunkProcessor.processSegment()` → `onError` fires with the error, `chunkCount` does NOT increment
- Final segment after `stopWritingAndMarkStopping()` → decrypt and verify provenance has `total` set

**Verify:** `xcodebuild test -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6'` — all tests pass, RecordingSession coverage ≥50%.

#### 1.2 Test appendVideoSample and appendAudioSample state guards (conditional)

**Depends on:** 1.1
**Files:** `witness-validation/ios/WitnessTests/CameraRecordingTests.swift`

**Gate:** Only implement this subtask if RecordingSession coverage after 1.1 is still below 60%. If 1.1 alone crosses 60%, skip this subtask.

`appendVideoSample` and `appendAudioSample` check `isWriting`, `sessionStarted`, nil `assetWriter`/`videoWriterInput`/`audioWriterInput`, and writer status under lock. On simulator, `startWriting()` sets `isWriting = true` but leaves `assetWriter` nil — so calling `appendVideoSample` after `startWriting()` exercises the nil-assetWriter error path without needing CMSampleBuffer construction.

Key decision: Test the state guards and error callbacks using the nil-writer path on simulator. This avoids CMSampleBuffer construction entirely — we don't need a real sample buffer because the guard clauses fire before `input.append()` is reached. Construct a minimal `CMSampleBuffer` only if the nil-writer tests are insufficient.

For minimal CMSampleBuffer construction: use `CMSampleBufferCreate(allocator: kCFAllocatorDefault, dataBuffer: nil, dataReady: false, ...)` with a `CMVideoFormatDescriptionCreate` for H.264. The buffer doesn't need real video data — it just needs to be non-nil to pass the method signature.

**Test scenarios:** (`witness-validation/ios/WitnessTests/CameraRecordingTests.swift`)
- `appendVideoSample` before `startWriting()` → returns silently, `onError` not called
- `appendVideoSample` after `startWriting()` on simulator → `onError` fires exactly once with "Writer unavailable"
- `appendVideoSample` called twice with nil assetWriter → `onError` fires only on first call (assert call count == 1)
- `appendAudioSample` before `startWriting()` → returns silently, `onError` not called
- `appendAudioSample` after `startWriting()` but before any video sample → returns silently (sessionStarted == false)

**Verify:** All tests pass, RecordingSession coverage ≥60%.

### 2. ProvenanceBuilder Coverage (0% → ≥70%)

#### 2.1 Test real ProvenanceBuilder with MockDeviceSigner

**Depends on:** none
**Files:** `witness-validation/ios/WitnessTests/ProvenanceBuilderTests.swift` (new file)

Create a dedicated test file for the real `ProvenanceBuilder` (not `MockProvenanceBuilder`). Duplicate `MockDeviceSigner` inline in the new test file (same approach as other test files — avoids refactoring CameraRecordingTests imports). Test all fields of the returned `ProvenanceInput`.

Key decisions:
- Duplicate `MockDeviceSigner` inline rather than extracting to shared helper — keeps test files self-contained, matches existing project pattern where each test file defines its own mocks.
- Use `MockDeviceSigner` (which performs real CryptoKit P-256 signing, not fixed-byte stubs) for the signer dependency — this is appropriate because we're testing ProvenanceBuilder's field population, not signing behavior.
- Pass `nil` for `locationManager` — on simulator, `CLLocationManager.location` is nil anyway. GPS-nil is the primary test path.
- The `publicKeyBase64url` lazy property caches the base64url encoding — test that the encoding matches `ProvenanceBuilder.base64urlEncode(signer.publicKey)`.
- Device model comes from `utsname` — on simulator this returns something like "arm64" or "x86_64". Just assert it's non-empty.

**Test scenarios:** (`witness-validation/ios/WitnessTests/ProvenanceBuilderTests.swift`)
- `buildProvenance()` returns `ProvenanceInput` with correct `session_id` and `chunk_index`
- `algorithm` property returns signer's algorithm ("P-256")
- `signingPublicKey` returns signer's public key bytes (assert length == 65 for uncompressed P-256)
- `device_public_key` field is valid base64url: decode via `ProvenanceBuilder.base64urlDecode()` and assert equals `signer.publicKey`
- `os_timestamp` is within 2 seconds of current time (milliseconds since epoch)
- `total` is nil for non-final chunks, set to provided value for final chunk
- `device_manufacturer` equals "Apple"
- `os_version` starts with "iOS "
- `device_model` is non-empty string
- `gps_lat`/`gps_lon`/`gps_timestamp` are nil when no location manager provided
- `cameraPosition` passthrough — nil when not provided, "front"/"back" when provided
- `base64urlEncode` static method: `Data([0xFB, 0xFF, 0xFE])` → `"u__-"` (known vector with `+`, `/`, `=` replacements)

**Verify:** All tests pass, ProvenanceBuilder coverage ≥70%.

### 3. OnboardingServices Coverage (10% → ≥50%)

#### 3.1 Test production OnboardingServices implementations

**Depends on:** none
**Files:** `witness-validation/ios/WitnessTests/OnboardingServicesTests.swift` (new file)

Test the three production classes in `OnboardingServices.swift`:

1. **UserDefaultsOnboardingPersistence** — Inject `UserDefaults(suiteName: "test-\(UUID())")` for isolation. Test read/write/persistence of the completion flag. Use `removePersistentDomain(forName:)` in tearDown for cleanup.

2. **RustRecoveryCodeGenerator** — Calls real `generateRecoveryCode()` from Rust FFI. Validate output using `validateRecoveryCode()` (also exported via UniFFI). Recovery codes are Crockford Base32, 53 chars after stripping dashes, with mod-37 check digit. Verify two calls produce different codes.

3. **APIPINService** — Documented no-op (D20 deferral). One test: `storePin("1234")` does not throw. This confirms the placeholder doesn't regress.

Key decision: `SystemPermissionsManager` is excluded — it calls `AVCaptureDevice.authorizationStatus` and `CLLocationManager.authorizationStatus` which depend on system state we can't control in unit tests. Leave it at 0% and accept it as hardware-dependent (same category as CameraManager/DeviceSigner).

**Test scenarios:** (`witness-validation/ios/WitnessTests/OnboardingServicesTests.swift`)
- `UserDefaultsOnboardingPersistence.isOnboardingComplete()` returns false by default
- `markOnboardingComplete()` then `isOnboardingComplete()` returns true
- Separate instance with same `UserDefaults(suiteName:)` → reads persisted value (survives "restart")
- `RustRecoveryCodeGenerator.generate()` returns non-empty string
- `validateRecoveryCode(code: generated)` returns true (real Rust FFI validation)
- Two `generate()` calls produce different codes (assert not equal)
- `APIPINService.storePin("1234")` completes without throwing

**Verify:** All tests pass, OnboardingServices coverage ≥50%.

### 4. Concurrency Stress Tests

#### 4.1 TokenProvider stampede test — 50 concurrent tasks

**Depends on:** none
**Files:** `witness-validation/ios/WitnessTests/TokenProviderTests.swift`

The existing `testConcurrentCallsCoalesceIntoSingleRefresh` uses only 2 concurrent tasks. Scale to 50 to stress-test the actor-based coalescing. Assert exactly 1 refresh call reaches the API.

`DefaultTokenProvider` is an `actor`. The coalescing logic at line 59 checks `if let existingTask = refreshTask` BEFORE checking `forceRefresh` — so all concurrent calls, including `forceRefresh: true`, coalesce into the in-flight task. This means exactly 1 API call for any number of concurrent callers.

Key decision: Use `withThrowingTaskGroup` to launch 50 tasks simultaneously, each calling `provider.getFreshToken()`. The `TokenTestAPIClient` already supports `refreshDelay` — set to 0.2s to ensure all 50 tasks overlap. Assert `refreshCallCount == 1` strictly.

Follow existing `TokenProviderTests` patterns — same setUp, same mock classes.

**Test scenarios:** (`witness-validation/ios/WitnessTests/TokenProviderTests.swift`)
- 50 concurrent `getFreshToken()` calls with expired token → all 50 return "new-token", `refreshCallCount` == 1 (strict equality)

**Verify:** All tests pass, no flakiness on 5 consecutive runs.

#### 4.2 ChunkStateStore concurrent stress test

**Depends on:** none
**Files:** `witness-validation/ios/WitnessTests/ChunkStateStoreTests.swift`

Replace the existing weak `testConcurrentVideoOperations` (which asserts only `true`) with a test that has real assertions on final state.

Key decision: Use `DispatchQueue.global().async` with `XCTestExpectation` (existing pattern), not `TaskGroup` — ChunkStateStore uses `NSLock`, not Swift concurrency. Test at the same abstraction level. Use 30 concurrent operations (sufficient for contention without slowing the suite).

**Test scenarios:** (`witness-validation/ios/WitnessTests/ChunkStateStoreTests.swift`)
- 30 concurrent `trackVideo` calls with distinct video IDs (`"vid-0"` through `"vid-29"`) + interleaved `allPendingChunks()` reads → after all complete, all 30 video IDs exist in state (assert `unregisteredVideos().count + registeredVideos().count == 30`)
- 30 concurrent `updateChunkStatus` on the same chunk → final status is one of the written values (not nil, not corrupted — assert `status != nil`)

**Verify:** All tests pass, no TSan warnings.

### 5. Hardening Code Coverage Recovery

#### 5.1 Cover fetchTokenWithTimeout and getCachedToken

**Depends on:** none
**Files:** `witness-validation/ios/WitnessTests/UploadPipelineTests.swift`, `witness-validation/ios/WitnessTests/TokenProviderTests.swift`

Camera+upload hardening added `fetchTokenWithTimeout()` to UploadManager (races `getFreshToken()` against a 5-second deadline with cached fallback) and `getCachedToken()` to TokenProvider (nonisolated sync keychain read). Both dropped coverage from previous 100%/94% baselines.

`fetchTokenWithTimeout`: Test the timeout path (mock token provider with >5s delay → returns cached token), the success path (fast response → returns fresh token), and the nil-nil path (timeout + no cache → returns nil). Use existing UploadPipelineTests infrastructure — the `makeUploadManager()` helper already wires mock dependencies.

`getCachedToken`: Test that it returns the access token from keychain without triggering a refresh. Test that it returns nil when no token is stored. These are 2 simple tests added to TokenProviderTests.

**Test scenarios:** (`witness-validation/ios/WitnessTests/UploadPipelineTests.swift`, `witness-validation/ios/WitnessTests/TokenProviderTests.swift`)
- `fetchTokenWithTimeout` with fast provider → returns fresh token
- `fetchTokenWithTimeout` with slow provider (>5s) → returns cached token from `getCachedToken()`
- `fetchTokenWithTimeout` with slow provider + no cache → returns nil
- `getCachedToken()` with stored token → returns the token (no API call)
- `getCachedToken()` with no stored token → returns nil

**Verify:** UploadManager coverage ≥93%, TokenProvider coverage returns to 100%.

#### 5.2 Cover UploadManager wrapped key retry paths

**Depends on:** none
**Files:** `witness-validation/ios/WitnessTests/UploadPipelineTests.swift`

Hardening added wrapped key retry in `resumePendingUploads()` and `retryDeferredUploads()` — if a video is registered but wrapped keys weren't uploaded, retry the upload. This is ~15 lines of new code in UploadManager.

Follow existing `WrappedKeyUploadTests` patterns (already in UploadPipelineTests).

**Test scenarios:** (`witness-validation/ios/WitnessTests/UploadPipelineTests.swift`)
- `resumePendingUploads` with registered video + unsent wrapped keys → triggers `uploadPendingWrappedKeys`
- `retryDeferredUploads` with registered video + unsent wrapped keys → triggers `uploadPendingWrappedKeys`
- `resumePendingUploads` with unregistered video + wrapped keys → does NOT trigger upload (waits for registration)

**Verify:** UploadManager coverage ≥94%.

#### 5.3 TSan clean run

**Depends on:** 1.1, 2.1, 3.1, 4.1, 4.2, 5.1, 5.2
**Files:** none (build configuration only)

Run the full test suite with Thread Sanitizer enabled. Fix any data race warnings in production code.

Key decisions:
- TSan is enabled via `xcodebuild` flag `-enableThreadSanitizer YES`. This slows tests ~2-5x but catches real races.
- Any TSan warning in production code must be fixed (add lock/actor/Sendable).
- TSan warnings in test mocks are suppressible ONLY if: (a) the mock class has no production equivalent, AND (b) the warning is on a test-only property (e.g., `callCount` accessed from multiple test tasks). Each suppression must have a `// TSan: safe — test-only counter, no production equivalent` comment at the site.

**Test scenarios:** (no new test file)
- Full test suite runs clean under TSan
- If races found in production code: fix them, then re-run

**Verify:** `xcodebuild test -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6' -enableThreadSanitizer YES` — 0 TSan warnings in production code.

## Risks and Mitigations

| Risk | Mitigation |
|------|------------|
| Subtask 1.2 CMSampleBuffer construction is complex | 1.2 is gated on 1.1 results — only attempted if coverage still below 60%. Nil-writer path avoids CMSampleBuffer entirely. |
| TSan false positives from mock classes | Suppressions allowed only for test-only mocks with no production equivalent. Each must have justification comment. |
| `CLLocationManager.location` is nil on simulator | Test GPS-nil path as primary. GPS fields are populated by the same code that reads `location` — if location is non-nil, all GPS fields are set. |
| RecordingSession delegate method takes `AVAssetWriter` param | Pass a dummy `AVAssetWriter(contentType:)` — the delegate method never reads from it (uses own state) |

## Open Questions

None — all decisions resolved.

## Expected Outcome

| Metric | Before | After | Target |
|--------|--------|-------|--------|
| RecordingSession coverage | 31.5% | ≥60% | ≥60% |
| ProvenanceBuilder coverage | 0.0% | ≥70% | ≥70% |
| OnboardingServices coverage | 10.3% | ≥50% | ≥50% |
| UploadManager coverage | 91.5% | ≥94% | ≥93% |
| TokenProvider coverage | 95.4% | 100% | 100% |
| Logic layer coverage | 83.7% | ~88.5% | ≥85% |
| Concurrency grade | C+ | B+/A- | B+ |
| Overall grade | B+ | A- | A- |
| Test count | 667 | ~700-720 | — |

## How to measure

```bash
cd witness-validation/ios
xcodebuild test -scheme Witness \
  -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6' \
  -enableCodeCoverage YES \
  -resultBundlePath /tmp/witness-coverage.xcresult

xcrun xccov view --report --json /tmp/witness-coverage.xcresult | python3 -c "
import json, sys; data = json.load(sys.stdin)
for t in data['targets']:
  for f in t['files']:
    n = f['path'].split('/')[-1]
    if 'Test' not in n and 'Generated' not in f['path'] and f['executableLines'] > 0:
      print(f'{f[\"lineCoverage\"]*100:6.1f}%  {f[\"coveredLines\"]:>5}/{f[\"executableLines\"]:<5}  {n}')
"
```
