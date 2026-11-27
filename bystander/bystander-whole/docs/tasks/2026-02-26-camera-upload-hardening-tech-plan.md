# Camera + Upload Pipeline Hardening — Technical Plan

**Date:** 2026-02-26
**Status:** Planning (reviewed — round 2 complete, ready for implementation)
**PRD:** M2 acceptance testing — recording must never fail, cache locally if can't upload, resilient end-to-end.
**Audit:** `docs/planning/camera-upload-pipeline-audit-2026-02-26.md`
**Decisions:** D15 (opaque crypto errors), D24 (no decryption oracles), D28 (video key randomness)

## Overview

During M2 real-device testing, navigating away from the Record tab and returning caused the camera preview to freeze behind a loading spinner. The video was registered with the server, but zero chunks were uploaded. Full audit found 11 issues; each was investigated by a dedicated research subagent surveying standard iOS patterns and Apple documentation.

This plan hardens the Record → Encrypt → Store → Upload → Retry pipeline. Priority: CRITICAL (crash + data loss), HIGH (hang + stale refs), MEDIUM (cleanup).

**Key M2 principles (from the team):**
1. Recording must NEVER pause for anything (token fetch, registration, etc.)
2. If the camera cannot upload, cache locally until it can
3. Token fetch must be fast
4. Recovery from any failure state must be automatic

**Acceptance criteria (mapping principles to subtasks):**

| Principle | Verified by | Measurable outcome |
|-----------|------------|--------------------|
| 1. Never pause recording | 3.1 (token timeout) | Token fetch resolves in ≤5s; recording continues during token/registration failure |
| 2. Cache locally | 5.1 (atomic writes) | Chunks persisted atomically to disk; survive app crash; retried on next launch via `resumePendingUploads()` |
| 3. Fast token fetch | 3.1 (token timeout) | 5s timeout vs current 60s hang — 12× improvement |
| 4. Automatic recovery | 1.1 (ensureSessionRunning), 1.2B (interruption recovery) | Camera auto-restarts on tab return and after system interruption without user action |

## Issue-to-Subtask Traceability

| Audit Issue | Severity | Subtask | Description |
|-------------|----------|---------|-------------|
| 1. Camera never recovers after tab switch | CRITICAL | 1.1 | Replace one-shot guard with idempotent `ensureSessionRunning()` |
| 2. No onDisappear cleanup | CRITICAL | 1.2A | Add `.onDisappear` lifecycle pair |
| 3. appendVideoSample vs finishWriting race | CRITICAL | 2.1 | Serialize on dedicated `writerQueue` |
| 4. Token fetch blocks registration 60s | HIGH | 3.1 | 5-second timeout + cached fallback |
| 5. onChunkReady weak-ref capture | HIGH | 4.1 | Pass chunk handler as parameter per-recording |
| 6. Non-atomic chunk file writes | HIGH | 5.1 | Add `.atomic` + file protection |
| 7. Stale vault/signer in @StateObject | HIGH | — | Deferred: not a real issue (see Deferred section) |
| 8. RecordView.init() throwaway objects | HIGH | — | Deferred: not a real issue (see Deferred section) |
| 9. Registration retry race | MEDIUM | — | Deferred: existing guards sufficient (see Deferred section) |
| 10. No interruption recovery handler | CRITICAL | 1.2B | Observe interruptionEnded + runtimeError |
| 11. @State isStopping thread safety | CRITICAL | 1.2C | `.receive(on: DispatchQueue.main)` |

## Architecture

```
RecordView (.task → ensureSessionRunning, .onDisappear → stopPreview)
    │
    ├── CameraManager (owns AVCaptureSession + sessionQueue)
    │       │
    │       ├── captureOutput() → delivers samples on sessionQueue
    │       ├── observes wasInterrupted / interruptionEnded / runtimeError
    │       └── startRecording(videoId:onChunkReady:) ← per-call handler
    │               │
    │               └── RecordingSession (owns AVAssetWriter + writerQueue)
    │                       │
    │                       ├── appendVideoSample() → writerQueue.sync { append }
    │                       ├── finishWriting() → writerQueue.sync { markAsFinished }, then await writer.finishWriting()
    │                       └── didOutputSegmentData → encrypt → onChunkReady
    │
    └── UploadManager (owns chunk files + state + background URLSession)
            │
            ├── handleChunk() → atomic write → track → submit if registered
            ├── registerVideoAsync() → token w/ 5s timeout → POST /videos
            ├── resumePendingUploads() → cold-start recovery
            └── retryDeferredUploads() → foreground / network restored
            (NOTE: these two functions share ~80% logic — refactor tracked as 6.4)
```

**Key changes from current architecture:**
- `hasSetUpPipeline` one-shot guard → idempotent `ensureSessionRunning()` (recoverable)
- NSLock-based TOCTOU in RecordingSession → serial `writerQueue` (VideoSnake pattern)
- 60s token hang → 5s timeout + cached fallback
- Stored `onChunkReady` closure → per-recording parameter (scoped lifetime, non-optional)
- `Data.write(to:)` → `.atomic` + `.completeFileProtectionUntilFirstUserAuthentication`
- `resumePendingUploads` / `retryDeferredUploads` → unified retry function (separate refactor task 6.4)

**Execution order:**
- **Independent (parallelizable):** 2.1, 3.1, 5.1 can run at any point.
- **Sequential chain:** 1.1 → 1.2 → 4.1 (1.2 depends on 1.1 logically; 4.1 depends on 1.1 due to shared files: CameraManager.swift, RecordView.swift, Protocols.swift).
- **After chain:** 6.1 depends on 3.1.

---

## Section 1: Camera Lifecycle (CRITICAL — Issues 1, 2, 10, 11)

**D-tags:** D15 (error messages in `cameraError` must be generic — no crypto internals)

### 1.1 Replace one-shot guard with idempotent ensureSessionRunning()

**Depends on:** none
**Files:** `witness-validation/ios/Witness/Camera/CameraManager.swift`, `witness-validation/ios/Witness/Camera/RecordView.swift`, `witness-validation/ios/Witness/Services/Protocols.swift`, `witness-validation/ios/WitnessTests/CameraRecordingTests.swift`

Add `ensureSessionRunning()` to `CameraManager` and `CameraManagerProtocol`. This method is idempotent: if session is already running, return immediately; if configured but stopped, call `startRunning()` on `sessionQueue`; if not configured, configure then start. Follow the existing `startPreview()` pattern: `withCheckedThrowingContinuation` bridging `sessionQueue.async` to async/await.

In `RecordView`, remove `@State hasSetUpPipeline` and replace `setupPipeline()` internals: set `isSettingUp = true`, call `cameraManager.ensureSessionRunning()`, set `isSettingUp = false`. Keep vault readiness check in RecordView (not CameraManager's concern). The `.task` modifier re-fires when the view reappears after a tab switch, so `ensureSessionRunning()` is called automatically on each return to the Record tab.

Existing `startPreview()` can remain for backward compatibility but `ensureSessionRunning()` becomes the primary API. The `isSessionConfigured` flag in `configureCaptureSession()` already prevents double-configure — `ensureSessionRunning()` leverages this.

Update `MockCameraManager` in tests to add `ensureSessionRunning()` with `ensureSessionRunningCalled` tracking bool.

**Test scenarios:** (`witness-validation/ios/WitnessTests/CameraRecordingTests.swift`)
- Fresh `MockCameraManager` → call `ensureSessionRunning()` → `ensureSessionRunningCalled` is true
- Call `ensureSessionRunning()` twice → no error, no crash (idempotent)
- `setupPipeline()` called multiple times (simulating tab switches) → `isSettingUp` correctly toggles false each time, no one-shot guard blocking recovery
- RecordView with mock whose `ensureSessionRunning()` throws → `errorMessage` set, `isSettingUp` becomes false (error recovery path)

**Verify:** `xcodebuild test -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6'`

### 1.2 Add onDisappear lifecycle + interruption recovery

**Depends on:** 1.1
**Files:** `witness-validation/ios/Witness/Camera/CameraManager.swift`, `witness-validation/ios/Witness/Camera/RecordView.swift`, `witness-validation/ios/WitnessTests/CameraRecordingTests.swift`

**Part A — onDisappear:** Add `.onDisappear` to RecordView that calls `cameraManager.stopPreview()` UNLESS `cameraManager.isRecording` is true. Evidence capture must never be interrupted — if recording is active during tab switch, session keeps running. The `.task` modifier (from 1.1) handles re-start on return.

**Part B — Interruption recovery:** CameraManager observes three notifications in `init()` using `NotificationCenter.default.addObserver(forName:object:queue:)` (matching existing `orientationDidChangeNotification` observer pattern). Store observers, remove in `deinit`.

Notifications to observe:
- `AVCaptureSession.wasInterruptedNotification` — read `AVCaptureSession.InterruptionReason` from userInfo, set `@Published cameraError` with "Camera interrupted", set `@Published isInterrupted = true`
- `AVCaptureSession.interruptionEndedNotification` — clear `cameraError`, set `isInterrupted = false`. Session auto-resumes per Apple docs — no need to call `startRunning()`.
- `AVCaptureSession.runtimeErrorNotification` — extract `AVError` from userInfo. If `mediaServicesWereReset`, restart session on `sessionQueue` (call `captureSession.startRunning()`). Set `cameraError` if restart fails.

Use a single generic interruption message ("Camera interrupted") rather than per-reason messages. The recovery logic is what matters — specific reason strings can be added later if user feedback warrants it.

**Part C — Thread safety (Issue 11):** RecordView currently has two `.onReceive` notification publishers: `AVCaptureSession.wasInterruptedNotification` and `UIApplication.didEnterBackgroundNotification`. These call `handleInterruption()` which mutates `@State isStopping`. Add `.receive(on: DispatchQueue.main)` to both publishers to ensure `isStopping` is only mutated on main thread. Note: Part B adds *new* observers in CameraManager (for recovery); Part C fixes the *existing* RecordView publishers (for thread safety). These are different notification handling sites.

**Test scenarios:** (`witness-validation/ios/WitnessTests/CameraRecordingTests.swift`)
- MockCameraManager: `stopPreview()` called when `isRecording = false` on disappear
- MockCameraManager: `stopPreview()` NOT called when `isRecording = true` on disappear
- Post `interruptionEndedNotification` → `cameraError` cleared to nil
- Post `runtimeErrorNotification` with `mediaServicesWereReset` → session restart attempted
- Recording state preserved through interruption (isRecording unchanged by interruption handler)

**Verify:** `xcodebuild test`; manual verification: switch tabs, camera recovers; phone call during preview, camera recovers after call ends

---

## Section 2: AVAssetWriter Race Condition (CRITICAL — Issue 3)

**D-tags:** D28 (video key generated per-recording via RecordingSession; writer integrity protects the encryption pipeline)

### 2.1 Serialize writer operations on dedicated writerQueue

**Depends on:** none
**Files:** `witness-validation/ios/Witness/Recording/RecordingSession.swift`, `witness-validation/ios/WitnessTests/CameraRecordingTests.swift`

Add a dedicated serial `writerQueue` (`DispatchQueue(label: "org.witness.recording.writer")`) to RecordingSession. This is Apple's VideoSnake pattern (WWDC 2012): all AVAssetWriter mutation (`append`, `markAsFinished`) goes through one serial queue, eliminating TOCTOU races.

**Current bug:** In `appendVideoSample()`, the lock is released before `input.append(sampleBuffer)`. Meanwhile `finishWriting()` can call `videoWriterInput?.markAsFinished()`. If `append()` runs after `markAsFinished()`, it triggers an uncatchable NSException crash.

**Fix approach:**

1. **Append path** (`appendVideoSample()` / `appendAudioSample()`): Called from CameraManager's `sessionQueue`. Check `isStopping` flag under lock as a fast bail-out (avoids dispatching to writerQueue after stop). If not stopping, use `writerQueue.sync` to call `input.append(sampleBuffer)`. Sync dispatch blocks the session queue until append completes, preventing unbounded queueing: if the writer falls behind, the session queue slows down rather than accumulating pending appends. This matches Apple's VideoSnake pattern.

2. **Finish path** (`finishWriting()`): Set `isStopping = true` under lock (stops new appends from entering writerQueue). Then call `markAsFinished()` via `writerQueue.sync` — because `writerQueue` is a serial FIFO queue, all previously dispatched `append()` blocks have already completed at this point, so `markAsFinished()` is safe. After `markAsFinished()` returns synchronously, call `await writer.finishWriting()` (Apple's native async API, already used in the current code). This avoids the compiler error of trying to `await` inside a GCD closure — `markAsFinished` is sync on the queue, `finishWriting()` is awaited in the async caller.

3. **Segment callback**: The `didOutputSegmentData` delegate callback is already called by the system on its own queue — the chunk processing (encrypt + callback) can continue on that callback queue since it doesn't touch the writer.

Follow the existing `tryMark*` one-shot pattern for error reporting.

**Test scenarios:** (`witness-validation/ios/WitnessTests/CameraRecordingTests.swift`)
- Create RecordingSession with real CryptoVault (using existing `makeSessionWithVault()` helper) → `injectSegmentData()` from 10 concurrent threads + call `finishWriting()` simultaneously → no crash
- Inject N segments, call `finishWriting()` → all N segments processed before finish completes (chunk count matches)
- Call `finishWriting()` then immediately `injectSegmentData()` → late injection is silently dropped (isStopping guard), no crash
- RecordingSession produces expected chunk count when `finishWriting()` is called during active segment injection (existing `testThirtySecondRecordingProducesExpectedChunkCount` pattern)

**Verify:** `xcodebuild test`; stress test with concurrent inject + finish shows no crash

---

## Section 3: Token Timeout + Auth Resilience (HIGH — Issue 4)

**D-tags:** D15/D24 (token errors must not leak auth state details to UI)

### 3.1 Add 5-second timeout to token fetch in registration and upload

**Depends on:** none
**Files:** `witness-validation/ios/Witness/Upload/UploadManager.swift`, `witness-validation/ios/Witness/Services/TokenProvider.swift`, `witness-validation/ios/WitnessTests/UploadPipelineTests.swift`

Three changes:

**1. Timeout mechanism:** In `registerVideoAsync()`, `submitUploadTask()`, and `callCompleteVideo()`, replace the bare `tokenProvider.getFreshToken()` call with a timeout wrapper. Use `withThrowingTaskGroup` to race the token fetch against a 5-second `Task.sleep`. If the sleep wins, cancel the fetch child task and fall back to cached token. Extract a helper `func fetchTokenWithTimeout(from provider: TokenProviding) async -> String?` on UploadManager (hardcode 5s — no configurability needed).

**Cancellation safety:** When the task group cancels the token-fetch child, cancellation propagates into `DefaultTokenProvider.getFreshToken()`. The actor's `refreshTask` pattern already handles this correctly: `refreshTask` is a stored `Task<String, Error>` with a `defer { refreshTask = nil }` in its body. If cancelled, the task throws `CancellationError`, the defer runs and clears `refreshTask`, and subsequent callers start a fresh refresh. No inconsistent state. The key guarantee is that `refreshTask = nil` runs in the defer regardless of cancellation.

**2. New protocol method:** `cachedTokenIfValid()` is `private` on the `DefaultTokenProvider` actor and cannot be called from outside. Add `nonisolated func getCachedToken() -> String?` to the `TokenProviding` protocol. On `DefaultTokenProvider`, implement as `nonisolated func getCachedToken() -> String? { tokenManager.getAccessToken() }` — this is safe because `TokenManager.getAccessToken()` is a synchronous Keychain read, not actor-isolated.

Six conformers need updating:
- `DefaultTokenProvider` (actor) — `nonisolated func getCachedToken() -> String? { tokenManager.getAccessToken() }`
- `MockTokenProvider` (class) — return configurable `cachedToken` property or `nil`
- `IntegrationMockTokenProvider` (class) — return `nil`
- `VMTestTokenProvider` (class) — return `nil`
- `ClaimMockTokenProvider` (class) — return `nil`
- `RecoveryTestTokenProvider` (actor) — `nonisolated func getCachedToken() -> String? { nil }` (actor can have nonisolated sync methods that don't touch isolated state)

**3. Fallback behavior:** On timeout, `fetchTokenWithTimeout` calls `provider.getCachedToken()`. If non-nil, uses the cached token — a stale token triggers server 401, and the existing `handleAuthFailure` force-refreshes on the next attempt. If nil (no cached token at all), returns `nil`. Each caller handles nil:
- `registerVideoAsync()` — bail out, leave video in unregistered state (retried by `resumePendingUploads`/`retryDeferredUploads`)
- `submitUploadTask()` — skip upload, leave chunk in retry queue (retried on next trigger)
- `callCompleteVideo()` — skip completion call (retried by `checkAndCompleteVideo` on next chunk upload or retry trigger)

Update `MockTokenProvider` in tests to add configurable delay and `getCachedToken()` support.

**Test scenarios:** (`witness-validation/ios/WitnessTests/UploadPipelineTests.swift`)
- MockTokenProvider with 10s delay → `fetchTokenWithTimeout` returns cached token after ~5s (not 10s)
- MockTokenProvider with 0s delay → `fetchTokenWithTimeout` returns fresh token immediately
- MockTokenProvider with `shouldThrow = true` → falls back to cached token
- MockTokenProvider with no cached token + timeout → returns nil, caller skips network call
- `registerVideoAsync` with slow token → registration still completes (using cached token)

**Verify:** `xcodebuild test`; no more "REG: fetching token..." hang in logs

---

## Section 4: Callback Ownership (HIGH — Issue 5)

### 4.1 Pass chunk handler per-recording call

**Depends on:** 1.1 (file conflict — both modify CameraManager.swift, RecordView.swift, Protocols.swift)
**Files:** `witness-validation/ios/Witness/Camera/CameraManager.swift`, `witness-validation/ios/Witness/Camera/RecordView.swift`, `witness-validation/ios/Witness/Services/Protocols.swift`, `witness-validation/ios/Witness/Recording/RecordingSession.swift`, `witness-validation/ios/WitnessTests/CameraRecordingTests.swift`

Change `startRecording(videoId:)` to `startRecording(videoId:onChunkReady:)` on both `CameraManagerProtocol` and `CameraManager`. Make `onChunkReady` non-optional (`@escaping (EncryptedChunk, UInt32) -> Void`) — RecordView always provides a handler, so there is no nil case to defend against. CameraManager forwards it directly to `RecordingSession.onChunkReady` inside `startRecording()` (same as current wiring, just sourced from parameter instead of stored property). In RecordView, pass the closure directly in the `startRecording` call instead of setting it beforehand. RecordView captures `uploadManager` with a strong reference (UploadManager lives in AppDependencies @StateObject, won't be deallocated). Remove the stored `var onChunkReady` from CameraManager. Update `MockCameraManager` to match new signature — store `lastOnChunkReady` for test assertions.

**Test scenarios:** (`witness-validation/ios/WitnessTests/CameraRecordingTests.swift`)
- `MockCameraManager.startRecording(videoId:onChunkReady:)` stores the handler; calling `onChunkReady` during recording → handler fires; after `stopRecording()` → handler is nil (RecordingSession released)
- Existing `testRecordingSessionProducesEncryptedChunks` still passes (pipeline contract unchanged)

**Verify:** `xcodebuild test`; all existing camera and recording tests pass

---

## Section 5: Atomic File Writes (HIGH — Issue 6)

### 5.1 Add atomic writes with file protection to chunk persistence

**Depends on:** none
**Files:** `witness-validation/ios/Witness/Upload/UploadManager.swift`, `witness-validation/ios/WitnessTests/UploadPipelineTests.swift`

Add `.atomic` and `.completeFileProtectionUntilFirstUserAuthentication` options to both `Data.write(to:options:)` calls in UploadManager:
- In `handleChunk()`: the `chunkData.write(to: fileURL)` call on `chunkProcessingQueue`
- In `enqueueChunk()`: the `chunk.data.write(to: fileURL)` call (legacy API)

`.atomic` does temp-file + rename on APFS (~10μs cost). Prevents corrupt chunk files if the app crashes mid-write. `.completeFileProtectionUntilFirstUserAuthentication` encrypts chunk data at rest with the device passcode — appropriate for evidence data.

Follow the existing `Data.write()` call sites — just add the `options:` parameter. No structural changes needed.

**Test scenarios:** (`witness-validation/ios/WitnessTests/UploadPipelineTests.swift`)
- Enqueue a chunk → verify file exists and content matches original data (existing `testUploadManagerPersistsChunkAsTempFile` covers this — ensure it still passes)
- Enqueue a chunk via `handleChunk()` path → same verification (file content matches)

**Verify:** `xcodebuild test`; existing upload tests pass

---

## Section 6: Diagnostic Cleanup (MEDIUM)

### 6.1 Remove temporary REG: diagnostic from RecordView and UploadManager

**Depends on:** 3.1
**Files:** `witness-validation/ios/Witness/Camera/RecordView.swift`, `witness-validation/ios/Witness/Upload/UploadManager.swift`

Remove the temporary diagnostic UI added during M2 testing:
- In RecordView: remove the `Text("REG: \(uploadManager.registrationDiag)")` view and its styling
- In UploadManager: remove `@Published var registrationDiag: String = "idle"`, the `updateDiag()` method, and all `await updateDiag(...)` / `self?.registrationDiag = ...` calls (6 call sites in `registerVideoAsync`, `startVideo`, and the `@MainActor` helper)

The diagnostic strings are replaced by existing `os.log` calls which already log the same information (registration state transitions are logged at `.info` level throughout `registerVideoAsync()`).

**Test scenarios:** (none — removal of debug UI, no behavioral change)

**Verify:** `xcodebuild test`; `grep -r "registrationDiag" witness-validation/ios/` returns no matches; confirm each removed `updateDiag` call site has a corresponding `log.info` or `log.error` within 3 lines

---

## Risks and Mitigations

| Risk | Mitigation |
|------|------------|
| writerQueue sync dispatch blocks sessionQueue | Sync dispatch is intentional (back-pressure). `input.append()` is fast (~μs). Apple's VideoSnake uses this exact pattern at 60fps. If append were slow, frames would drop — but dropped frames are already handled by `captureOutput(didDrop:)`. |
| 5s token timeout too aggressive for slow networks | Cached token fallback means upload still proceeds; worst case is 401 → existing retry handles it. 5s is 12× faster than current 60s hang. |
| Task cancellation leaves DefaultTokenProvider inconsistent | `refreshTask` uses `defer { refreshTask = nil }` — cancellation triggers the defer, clearing the task. Subsequent callers start a fresh refresh. No stuck state. |
| `.atomic` write overhead | ~10μs on APFS — negligible vs chunk encryption time (~5ms). |
| Removing registrationDiag loses observability | All diagnostic info already logged via os.log. Console.app / Xcode console provides same data without shipping debug UI. |
| `getCachedToken()` could return a stale token | Server rejects with 401, `handleAuthFailure` force-refreshes. Net effect: one extra round-trip vs hanging for 60s. |
| `getCachedToken()` protocol change touches 6 conformers | All test conformers just return `nil` — minimal change. `DefaultTokenProvider` and `RecoveryTestTokenProvider` (both actors) use `nonisolated` — safe for sync Keychain read. |

## Deferred

- **Issues 7, 8 (@StateObject autoclosure):** Removed from this plan. Analysis confirmed `StateObject(wrappedValue:)` takes an `@autoclosure` that SwiftUI only evaluates once during the first body evaluation. The current pattern of constructing local variables then passing them is functionally equivalent to inlining — no throwaway objects are created on re-evaluation. Not a real issue.
- **Issue 9 (registration dedup):** Removed from this plan. Analysis showed `resumePendingUploads()` and `retryDeferredUploads()` already use disjoint video sets (`contains` guard). The theoretical cross-function race could cause the same video to be registered and uploaded twice, producing a duplicate entry on the server and doubling upload bandwidth for that video. No evidence is lost. Real fix: unify both functions into `retryUploads(coldStart:)` — tracked as task 6.4 in CURRENT-STATE.md.
