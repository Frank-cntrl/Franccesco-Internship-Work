# Offline-First Recording Pipeline — Status & Resume Document

**Created:** 2026-02-12
**Status:** Review phase — needs formal cross-platform analysis, then tech plan
**Branch:** `phase3/ios-app`

---

## Context: What Was Built This Session

Wired the iOS end-to-end pipeline (Record → Upload → Download → Decrypt → Play) across 9 tasks, then ran 4 rounds of code review fixing Critical/High/Medium issues.

### Files Created
- `witness-validation/ios/Witness/Upload/ChunkStateStore.swift` — crash-safe atomic JSON persistence for chunk upload state (NSLock thread safety, `completeUntilFirstUserAuthentication` file protection)
- `witness-validation/ios/WitnessTests/ChunkStateStoreTests.swift` — 13 tests
- `witness-validation/ios/WitnessTests/VideoServiceTests.swift` — 6 tests

### Files Modified
- `witness-validation/ios/Witness/Camera/RecordView.swift` — wired startRecording/stopRecording to upload pipeline
- `witness-validation/ios/Witness/Upload/UploadManager.swift` — ChunkStateStore integration, video completion handlers, stateLock, resumePendingUploads
- `witness-validation/ios/Witness/Upload/UploadQueue.swift` — added NSLock thread safety to all public methods
- `witness-validation/ios/Witness/ContentView.swift` — AppDependencies @StateObject (survives SwiftUI re-init), shared DI
- `witness-validation/ios/Witness/Services/VideoService.swift` — createVideo() + completeVideo() on VideoServiceProtocol
- `witness-validation/ios/WitnessTests/VideoPlaybackTests.swift` — MockVideoService conformance
- `witness-validation/backend/src/index.ts` — IS_PRODUCTION sig bypass for dev, wrapped_video_key in GET /videos
- `witness-validation/ios/Witness.xcodeproj/project.pbxproj` — new file references
- `docs/planning/BACKLOG.md` — T12-T15 added

### Test Results
- **239 iOS tests, 0 failures** (19 new: 13 ChunkStateStore + 6 VideoService)
- **Backend:** 673 passed, 3 failed (pre-existing in e2e-library-sharing.test.ts)
- **All changes unstaged, no commit yet**

---

## Critical Design Problem Discovered

**iOS recording requires network before camera starts.** `startRecording()` calls `POST /videos` to get a server-assigned videoId, blocking camera start. The app is designed for field use where there may be no internet for days/weeks. Recording must work completely offline.

---

## Android vs iOS Comparison (from codebase analysis)

### Android Recording Flow (CORRECT — offline-first)
1. **Button tap** → `HomeActivity.startRecording()` → `RecordingSession.startRecording()`
2. **Client generates videoId** with timestamp format: `YYYYMMDD-HHMMSS-XXXX-ZZZ`
3. **registerVideo() called ASYNC in coroutine** — does NOT block camera
4. **Camera starts immediately** — no waiting for network
5. **If registration fails:** log warning, chunks stored locally, retry later
6. **Upload uses `serverVideoId ?: videoId`** — falls back to client ID
7. **Each 2-sec chunk:** encrypt → persist to `pending/{videoId}/chunk_N.enc` → queue for upload
8. **Upload starts immediately** if online (chunk 0 gets priority channel)
9. **On stop:** wait 30s for uploads → `POST /videos/:id/complete`
10. **Offline chunks:** persist in SharedPreferences via LocalBackupManager, retry when network returns

**Key files:**
- `witness-validation/app/.../HomeActivity.kt` — button tap, camera init
- `witness-validation/app/.../recording/RecordingSession.kt` — orchestration (startRecording at line ~370)
- `witness-validation/app/.../recording/UploadManager.kt` — 2 concurrent worker coroutines, priority channel
- `witness-validation/app/.../recording/ChunkUploader.kt` — HTTP POST, registerVideo, completeVideo
- `witness-validation/app/.../recording/LocalBackupManager.kt` — SharedPreferences chunk state

### iOS Recording Flow (BROKEN — network-first)
1. **Button tap** → `RecordView.toggleRecording()` → `startRecording()`
2. **Guard: accessToken must exist** — fails if no token
3. **generateVideoKey(vault:)** — local Rust call, fine
4. **`POST /videos` via videoService.createVideo()` — BLOCKS until response**
5. **Server-assigned videoId returned** — only then camera starts
6. **No recording possible without internet**
7. **On stop:** chunks enqueued to UploadManager with token captured at stop-time
8. **completeVideo()** fires via completion handler when last chunk upload confirmed
9. **Token may be stale** by the time completion handler fires

### Specific Differences Table

| Aspect | Android | iOS (current) |
|--------|---------|---------------|
| VideoId generation | Client-side timestamp UUID | Server-assigned (requires network) |
| Network before record | Async, non-blocking | **Blocking — recording can't start** |
| Auth check before record | None | **Guard fails without token** |
| Camera start timing | Immediate | **Waits for POST /videos** |
| Chunk persistence location | `pending/{videoId}/chunk_N.enc` | Documents/witness_uploads/ via ChunkStateStore |
| Chunk persistence timing | Each 2-sec segment, during recording | Batch after recording stops |
| Upload during recording | Yes (chunk 0 priority) | No (batch after stop) |
| Upload workers | 2 concurrent coroutines + priority channel | Background URLSession (single) |
| Token management | Fresh token at upload time, proactive refresh | Token captured at stop-time, may expire |
| Retry | Exponential backoff + jitter, network-aware | Exponential backoff, 5 max retries |
| Crash recovery | SharedPreferences (NOT crash-safe — T12) | ChunkStateStore atomic JSON (crash-safe) |
| completeVideo timing | After 30s upload wait on stop | Async callback when last chunk confirmed |
| Offline support | Full — chunks persist, upload when online | **None — can't record without internet** |

---

## What Needs to Happen Next

### Phase 1: Formal Analysis (NEXT STEP)
Review each difference above and determine:
- Which direction to port (Android→iOS, iOS→Android, or converge to new pattern)
- Which differences are acceptable platform divergence vs bugs
- Priority order

### Phase 2: Tech Plan
Write formal tech plan for the offline-first fix, covering:

**iOS changes (must fix):**
- `startRecording()`: Remove all network/auth deps. Client UUID + local video key + immediate camera start.
- `stopRecording()`: Persist chunks locally only. No network, no token.
- `UploadManager`: Own full video lifecycle (register → upload → complete), fetch fresh tokens at upload time.
- `ChunkStateStore`: Add video-level state (clientVideoId, serverVideoId, wrappedVideoKey, totalChunks, videoCompleted).
- `ContentView`: Inject TokenManager into UploadManager instead of passing tokens through RecordView.

**Potential Android changes:**
- T12: SharedPreferences → atomic pattern for crash safety (ChunkStateStore equivalent)
- Any other findings from the formal analysis

**Resolves backlog items:**
- T13 (crash recovery reconciliation) — video-level state in ChunkStateStore enables this
- T14 (recording start latency) — no network call before camera
- T15 (token staleness) — fresh tokens at upload time

### Phase 3: Implementation
Implement the tech plan with TDD + code review.

---

## Backlog Items Added This Session

| ID | Issue | Priority | Target |
|----|-------|----------|--------|
| T12 | Android SharedPreferences → DataStore/atomic pattern | P2 | M1 |
| T13 | Crash-recovery reconciliation for video completion | P1 | M1 |
| T14 | Optimistic recording start (decouple from network) | ~~P2~~ **P0** | M1 |
| T15 | Token refresh on completeVideo 401 | P2 | M1 |

**T14 is P0, not P2** — recording literally cannot start without internet.

---

## Code Review Findings Fixed (4 rounds)

### Round 1
- CRITICAL: completeVideo() called before chunks uploaded → registerVideoCompletion() deferred callback
- HIGH: ChunkStateStore no thread safety → NSLock with _load()/_save() internals
- HIGH: Double file write + state tracking → UploadManager = single owner
- MEDIUM: nil wrappedVideoKey silently dropped → hard error with log

### Round 2
- HIGH: taskMap races in resume/retry → stateLock on all writes
- HIGH: TOCTOU in checkVideoCompletion → atomic check-and-remove
- MEDIUM: .complete blocks background reads → .completeUntilFirstUserAuthentication
- MEDIUM: orphaned isUploading → removed
- MEDIUM: wrapped_library_key naming → clarifying comment

### Round 3
- HIGH: Partial enqueue drops remaining chunks → per-chunk do/catch
- MEDIUM: SwiftUI recreates dependencies → AppDependencies @StateObject
- MEDIUM: UploadQueue no thread safety → NSLock on all methods
- LOW: Unused chunkStateStore in RecordView → removed

### Round 4
- HIGH: Token staleness → documented limitation + T15 in backlog
- HIGH: Crash recovery gap → documented + T13 in backlog
- MEDIUM: Recording start latency → TODO + T14 in backlog (now P0)

---

## Build Commands
- iOS tests: `cd witness-validation/ios && xcodebuild test -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6'`
- Backend tests: `cd witness-validation/backend && npm test`
