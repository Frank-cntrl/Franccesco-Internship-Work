# Camera + Upload Pipeline Audit — 2026-02-26

## Context

During M2 acceptance testing on real devices (sharing flow), the second recording failed:
- Camera appeared stuck behind "Setting up camera..." spinner after tab navigation
- Video registered with server but 0 chunks uploaded (no data was produced)
- Root cause: `hasSetUpPipeline` one-shot guard prevented camera session recovery after TabView navigation

Full audit of Record → Encrypt → Store → Upload → Retry pipeline conducted. 11 issues found, 11 parallel research agents investigated standard patterns for each.

## Research Agent Transcripts

Full agent outputs preserved at:
- `/private/tmp/claude-501/-Users-<USER>-Projects-witness-project-ios/tasks/a520f399c9538faca.output` — #1 AVCaptureSession + SwiftUI TabView
- `/private/tmp/claude-501/-Users-<USER>-Projects-witness-project-ios/tasks/a8cd99bdc28b61251.output` — #2 Camera onDisappear cleanup
- `/private/tmp/claude-501/-Users-<USER>-Projects-witness-project-ios/tasks/a83e5ceb465e3c2a1.output` — #3 AVAssetWriter synchronization
- `/private/tmp/claude-501/-Users-<USER>-Projects-witness-project-ios/tasks/a8383610928e0d3a8.output` — #4 Async token timeout
- `/private/tmp/claude-501/-Users-<USER>-Projects-witness-project-ios/tasks/ab83ec6fc4ecc2c85.output` — #5 Callback ownership
- `/private/tmp/claude-501/-Users-<USER>-Projects-witness-project-ios/tasks/af739f740ad2511d2.output` — #6 Durable file writes
- `/private/tmp/claude-501/-Users-<USER>-Projects-witness-project-ios/tasks/a938e805b90a4081f.output` — #7 @StateObject dependency injection
- `/private/tmp/claude-501/-Users-<USER>-Projects-witness-project-ios/tasks/aa85a2494d219fe87.output` — #8 @StateObject init performance
- `/private/tmp/claude-501/-Users-<USER>-Projects-witness-project-ios/tasks/a8a920a7cd682bdc0.output` — #9 Async work queue serialization
- `/private/tmp/claude-501/-Users-<USER>-Projects-witness-project-ios/tasks/af5054d4d33d6a0d3.output` — #10 AVCaptureSession interruption recovery
- `/private/tmp/claude-501/-Users-<USER>-Projects-witness-project-ios/tasks/a72d157c572101386.output` — #11 @State thread safety

## Issues and Fixes

### CRITICAL

#### Issue 1+2: Camera session never recovers after tab switch / no onDisappear cleanup
- **Files:** `RecordView.swift`, `CameraManager.swift`
- **Root cause:** One-shot `hasSetUpPipeline` @State guard prevents camera restart. No `onDisappear` to stop session when leaving tab.
- **Pattern:** Replace with idempotent `ensureSessionRunning()`. Use `onAppear`/`onDisappear` pair. Stop session on disappear UNLESS recording is active (never interrupt evidence capture). TabView preserves @State, .task re-fires on each tab return.
- **Sources:** Apple AVCam sample, fatbobman TabView lifecycle analysis, Apple interruptionEndedNotification docs

#### Issue 3: AVAssetWriter append vs finishWriting race condition
- **File:** `RecordingSession.swift`
- **Root cause:** Lock released before `input.append()`, but `finishWriting` can call `markAsFinished()` in that gap. `append()` after `markAsFinished()` = **uncatchable NSException crash**.
- **Pattern:** Serial dispatch queue for ALL writer operations (Apple's VideoSnake pattern). Dispatch finish onto same queue — it naturally drains pending appends. No explicit counting needed.
- **Sources:** Apple VideoSnake sample (WWDC 2012), react-native-vision-camera crash fix, AVAssetWriter.h header docs

### HIGH

#### Issue 4: Token fetch blocks registration indefinitely (60s timeout)
- **File:** `UploadManager.swift:852`
- **Pattern:** Race `getFreshToken()` against 5s timeout via `withThrowingTaskGroup`. On timeout, fall back to cached token. If stale, server 401 → existing retry handles it.
- **Sources:** Donny Wals task timeout pattern, mcky.dev async race pattern

#### Issue 5: onChunkReady callback captures weak reference
- **File:** `RecordView.swift:232`
- **Pattern:** Pass chunk handler per-recording-call: `cameraManager.startRecording(videoId:onChunkReady:)`. Scopes closure to recording session lifetime. Eliminates stored closure on CameraManager.
- **Sources:** Apple WWDC20 Data Essentials, service layer architecture patterns

#### Issue 6: Non-atomic chunk file writes
- **Files:** `UploadManager.swift:334, 404`
- **Pattern:** Add `.atomic` + `.completeFileProtectionUntilFirstUserAuthentication` to both `Data.write()` calls. ~10μs cost on APFS. Store SHA256 checksum at write time, verify before upload.
- **Sources:** Apple APFS docs, Signal-iOS file handling patterns

#### Issue 7+8: @StateObject dependency injection + throwaway object creation
- **Files:** `RecordView.swift:36-43`
- **Pattern:** Keep CameraManager as @StateObject (camera shouldn't be app-scoped). Inline construction into autoclosure: `StateObject(wrappedValue: CameraManager(...))`. Currently creates throwaway AVCaptureSessions on every parent body eval.
- **Resolution on disagreement:** Agent #7 said lift to AppDependencies, Agent #8 said keep @StateObject. Resolution: keep @StateObject with proper autoclosure + `ensureSessionRunning()` for freshness.
- **Sources:** Jared Sinclair autoclosure analysis, Apple StateObject docs, WWDC20 Data Essentials

### MEDIUM

#### Issue 9: Race between resumePendingUploads registration retry and chunk re-enqueue
- **File:** `UploadManager.swift:501-578`
- **Pattern:** Extract into `RecoveryCoordinator` actor. Per-video sequential pipeline: register→upload→complete. Add `registrationInFlight` dedup set (matching existing `completionInFlight`). Coalescing gate prevents duplicate recovery from concurrent triggers.
- **Sources:** dfed/swift-async-queue, AWS S3 TransferUtility architecture

#### Issue 10: No AVCaptureSession interruption recovery
- **Files:** `RecordView.swift`, `CameraManager.swift`
- **Pattern:** Observe 3 critical notifications: wasInterrupted, interruptionEnded, runtimeError. On interruptionEnded: clear error UI, session auto-resumes. On runtimeError/mediaServicesWereReset: restart on sessionQueue. Never auto-restart recording.
- **5 interruption reasons:** videoDeviceNotAvailableInBackground, audioDeviceInUseByAnotherClient, videoDeviceInUseByAnotherClient, videoDeviceNotAvailableWithMultipleForegroundApps, videoDeviceNotAvailableDueToSystemPressure
- **Sources:** Apple AVCam sample, AVCaptureSession.InterruptionReason docs

#### Issue 11: @State isStopping not guaranteed thread-safe
- **File:** `RecordView.swift:151`
- **Pattern:** Add `.receive(on: DispatchQueue.main)` to notification publishers. `wasInterruptedNotification` can fire from background thread. SwiftUI's onReceive likely dispatches to main but Apple doesn't guarantee it.
- **Sources:** Apple notification threading docs, fatbobman SwiftUI+MainActor analysis

## Other Fixes Applied During Testing Session

- **Info.plist usage descriptions regression** (`1cabd11`): Commit `e58ae47` (AddContactViewModel) silently deleted NSCameraUsageDescription, NSMicrophoneUsageDescription, NSLocationWhenInUseUsageDescription from project.pbxproj. Restored all 3 keys.
- **Backend deployed** with 4 sharing commits to `api.witness.video`
- **D1 database cleared** for fresh M2 testing
- **Invite code seeded:** `WITNESS2026` (100 uses)

## M2 Testing Observations (the team's feedback)

1. Recording must NEVER pause for anything (token fetch, registration, etc.)
2. If camera cannot upload due to lacking data, cache locally/permanently until it can
3. Getting tokens should be fast
4. Need mechanism to deal with latency in sharing keys arriving (for Beta)

## Next Step

Tech plan the fixes. Prioritize CRITICAL issues (1-3) first, then HIGH (4-8), then MEDIUM (9-11).
