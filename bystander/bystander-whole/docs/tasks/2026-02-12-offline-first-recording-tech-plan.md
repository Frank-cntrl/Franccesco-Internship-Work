# Offline-First Recording Pipeline — Technical Plan

**Date:** 2026-02-12
**Status:** Planning
**Analysis:** `docs/plans/cross-platform-pipeline-analysis.md`
**Resolves:** T13 (crash recovery), T14 (P0 recording latency), T15 (token staleness)

## Overview

iOS `startRecording()` blocks on `POST /videos` — recording cannot start without internet. This is a P0 for an app designed for field use where connectivity may be absent for days/weeks. The fix decouples recording from network completely: client-generated videoId, immediate camera start, per-chunk disk persistence during recording, streaming upload as chunks are produced, token provider pattern for fresh auth, and never-give-up retry with event-driven triggers.

Additionally, `wrapped_library_key` (the per-video encryption key) moves from `completeVideo` to video registration. This enables contact sharing before video completion — contacts can decrypt chunks as they arrive. `completeVideo` becomes pure verification: `{ total_chunks }` only.

## Architecture

```
┌──────────────────────────────────────────────────────────────────────┐
│ RecordView                                                           │
│                                                                      │
│  tap → clientVideoId = generateClientVideoId()                       │
│        wrappedVideoKey = generateVideoKey(vault:)                    │
│        uploadManager.startVideo(clientId, wrappedVideoKey)           │
│        cameraManager.startRecording(videoId: clientVideoId)  ← IMMEDIATE
│                                                                      │
│  AVAssetWriter.didOutputSegmentData (every 2s)                       │
│    → encrypt(segment) → onChunkReady callback                        │
│      → uploadManager.handleChunk(chunk, videoId, chunkIndex)         │
│          ├─ persist file to Documents/witness_uploads/   (sync)      │
│          ├─ chunkStateStore.trackChunk()                 (sync)      │
│          └─ if registered: submit to background URLSession (async)   │
│             else: queued locally, submitted after registration       │
│                                                                      │
│  stopRecording → uploadManager.finalizeVideo(videoId, totalChunks)   │
└──────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────┐
│ UploadManager (owns full video lifecycle)                            │
│                                                                      │
│  startVideo()   → persist VideoRecord → async POST /videos           │
│  handleChunk()  → persist file + state → submit background upload    │
│  finalizeVideo()→ persist totalChunks → completeVideo when all done  │
│                                                                      │
│  TokenProvider:    fresh token per upload, 401 → refresh + retry     │
│  NetworkMonitor:   NWPathMonitor → retry registrations/completions   │
│  Retry:            chunks: system-managed; API: 1s→32s backoff       │
│  Resume:           on launch, scan ChunkStateStore for pending work  │
│  Reconciliation:   detect all-complete videos → fire completeVideo   │
└──────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────┐
│ Backend                                                              │
│                                                                      │
│  POST /videos:             + wrapped_library_key (stored at reg.)    │
│  POST /videos/:id/complete:  { total_chunks } only (verification)   │
└──────────────────────────────────────────────────────────────────────┘
```

## Key Decisions

| # | Decision | Rationale |
|---|----------|-----------|
| 1 | **Client videoId format:** `YYYYMMDD-HHMMSS-XXXX-ZZZ` | Matches Android. Sortable. Contains timezone offset. No network needed. |
| 2 | **2-second segment interval** (unchanged) | Industry standard for HLS/fMP4 streaming. Per-chunk disk persistence eliminates the full-recording-loss risk. Crash loses max 1 in-progress segment (2s). 1s is a future option if crash resilience needs to tighten. |
| 3 | **UploadManager owns full lifecycle** | Registration, upload, completion, retry. RecordView only cares about camera. Eliminates token passing, stale closures, and split ownership. |
| 4 | **Never-give-up retry** | **Chunk uploads:** Background URLSession handles retry automatically (system-managed exponential backoff, up to 7 days via `timeoutIntervalForResource`). No app-level retry for chunks. **Foreground API calls** (createVideo, completeVideo, token refresh): exponential backoff 1s→32s, 5 attempts, full jitter. Re-trigger pending registrations/completions on: app foreground, NWPathMonitor connectivity restored. In-memory counters only — restart resets to fresh burst. Terminal failures: HTTP 404/410 → cleanup, not retry. *(Updated per Research 0.1 — BGAppRefreshTask removed, Background URLSession's built-in retry confirmed by Signal, Dropbox, ProtonDrive, TUSKit patterns.)* |
| 5 | **TokenProvider pattern** | Protocol wrapping TokenManager + AuthService. Fresh token per foreground API call. Proactive refresh (5-min window). 401 → force refresh + retry. Actor-isolated coordination prevents stampede (shared `Task` pattern). For background URLSession uploads: token baked into request headers at task creation time — use `willBeginDelayedRequest` delegate as fallback for token refresh if app is relaunched. *(Research 0.1 confirms Actor + shared Task as consensus pattern; `willBeginDelayedRequest` is Apple-recommended for background auth.)* |
| 6 | **wrapped_library_key at registration** | Enables contact sharing before completion. `completeVideo` becomes pure verification. GPS already in every chunk's provenance — no data waits for completion. *(Research 0.3 confirms: Apple iCloud, Proton Drive, Tresorit, Google CSE, and HLS streaming all distribute keys before content upload. Messaging apps (Signal, Wire) are the exception — different threat model.)* |
| 7 | **Per-chunk disk persistence during recording** | Each encrypted chunk written to disk in `didOutputSegmentData` callback via `onChunkReady`. Crash loses max 1 chunk vs entire recording. |
| 8 | **Upload during recording** | Stream chunks to cloud as produced (Android pattern). Chunk 0 submitted first for earliest evidence in cloud. Each chunk is an independent background URLSession upload task (`isDiscretionary = false` for active recording, `true` for deferred catch-up). *(Research 0.1 — TUSKit explicitly warns against sequential chunk orchestration in background sessions. Research 0.2 — upload-during-recording is unique to Witness among human rights apps; correct for our threat model where device seizure is the primary risk.)* |

**Note:** Decisions 3-8 have been validated by Section 0 research (2026-02-12). Key revisions applied: BGAppRefreshTask removed (Background URLSession handles retry); NWPathMonitor scoped to foreground triggers only; `isDiscretionary` values specified; wrapped_library_key timing confirmed by 5 production E2E systems. Research documents: `docs/research/ios-background-upload-patterns.md`, `docs/research/offline-first-capture-patterns.md`, `docs/research/e2e-key-distribution-timing.md`.

---

## Section 0: Research — Validate Patterns Against Industry Practice

Research gates implementation. **Timebox: 2 hours per task (6 hours total).** If no contradicting evidence is found within the timebox, current assumptions stand. Each task gates specific sections — not all of Sections 1-7.

**Decision rule for Open Questions:** Research overrides the current assumption only if (a) multiple production apps converge on a different approach AND (b) the alternative is demonstrably better for our threat model. A single counterexample does not override — it gets noted as a data point.

#### 0.1 Research: iOS background upload resilience patterns

**Depends on:** none
**Files:** `docs/research/ios-background-upload-patterns.md`

Research how production apps handle background media upload on iOS. Cover both platform-scale products and security-focused products — our app sits at the intersection.

**Primary targets (most relevant to our use case):**
- **Signal** — E2E encrypted media upload on iOS. Background URLSession? Retry strategy? Token/session management? Does it ever permanently give up?
- **iCloud Photo Library** — Apple's own Background URLSession implementation. Retry strategy? Token management for long queues?
- **Google Photos** — iOS background upload. Background URLSession or custom? Retry behavior?

**Secondary targets (expand if time permits):** Google Drive, Dropbox, ProtonDrive, Wire.

**Specific questions to answer:**
1. Do these apps use `URLSessionConfiguration.background` for media uploads, or foreground sessions with manual retry?
2. Do any use `BGAppRefreshTask` for upload retry? Or `BGProcessingTask`?
3. How is `NWPathMonitor` (or Reachability) integrated? Debounce? Transition handling (wifi↔cell, captive portals)?
4. Retry strategy: backoff values, max attempts, tier structure, permanent failure conditions
5. Token/auth management: how do they handle auth expiry for Background URLSession tasks (headers set at creation time)? Pre-check? Reactive refresh? Session re-creation?
6. Stampede prevention: how do they prevent concurrent token refreshes from multiple upload workers?
7. Upload prioritization: do any prioritize certain uploads (first chunk, most recent, smallest)?

**Timebox:** 2 hours. Go with current assumptions if no contradicting evidence found.

**Gates:** Section 3.1 (TokenProvider refresh window), Section 4.2 (backoff values, retry tiers), Section 6.1 (NWPathMonitor debounce), Section 6.2 (BGAppRefreshTask vs alternatives).

**Acceptance criteria:** Updated Key Decisions table with final values for: backoff timers, refresh window, background task API, debounce strategy. Each value either confirmed or revised with citation.

**Deliverable:** Research document with findings per app (3-4 most relevant), synthesized recommendations. Flag anywhere our current plan contradicts observed practice.

**Verify:** Key Decisions table updated, gated sections unblocked.

#### 0.2 Research: Offline-first evidence/media capture patterns

**Depends on:** none
**Files:** `docs/research/offline-first-capture-patterns.md`

Research how apps designed for low/no-connectivity field use handle offline recording, local persistence, and eventual upload.

**Primary targets (directly in our threat model):**
- **Tella** (Horizontal) — Built explicitly for human rights documentation in hostile environments. Offline recording, local encryption, eventual upload. ID generation? Persistence strategy?
- **ProofMode** (Guardian Project) — Provenance/proof metadata for media. Offline capture and later sync.
- **eyeWitness to Atrocities** — Evidence collection for international justice. Offline capture patterns?

**Secondary targets (expand if time permits):** CameraV/InformaCam (predecessor tools), Google Camera/Apple Camera (local persistence), YouTube Studio (chunked resume upload).

**Specific questions to answer:**
1. Client-generated ID format: UUID, timestamp, hybrid? Collision avoidance strategy?
2. Per-chunk vs per-recording disk persistence during recording. What's the crash resilience strategy?
3. Upload-during-recording vs batch-after-stop: which approach do field apps use and why?
4. Segment interval choices for fMP4/HLS recording (1s, 2s, 6s, 10s?) and rationale
5. Local state persistence: SQLite, JSON, Core Data, flat files? What survives crashes?
6. Upload queue management when device has been offline for days/weeks with many recordings
7. Priority ordering when multiple recordings are queued (most recent first? oldest first? smallest first?)

**Timebox:** 2 hours. Go with current assumptions if no contradicting evidence found.

**Gates:** Section 2.1 (state format — JSON vs SQLite), Section 5.1 (per-chunk vs batch persistence), Section 5.2 (client videoId format, upload-during-recording).

**Acceptance criteria:** Updated Key Decisions table with final values for: persistence format, streaming strategy, videoId format. Each value either confirmed or revised with citation.

**Deliverable:** Research document with findings per app (3-4 most relevant from each category), synthesized recommendations. Flag anywhere our current plan contradicts observed practice from apps that actually operate in our threat model.

**Verify:** Key Decisions table updated, gated sections unblocked.

#### 0.3 Research: E2E key distribution timing relative to content upload

**Depends on:** none
**Files:** `docs/research/e2e-key-distribution-timing.md`

Research how E2E encrypted products time encryption key distribution relative to content upload. Our plan sends `wrapped_library_key` at video registration (before any content uploads). This enables contacts to decrypt chunks as they arrive. Validate this against established practice.

**Primary targets (E2E with sharing):**
- **Signal** — When is the message/media encryption key sent relative to the encrypted content? At send time (before upload completes)? After?
- **ProtonDrive** — Per-file key distribution timing for shared files. Early vs late key distribution.
- **iCloud E2E (Advanced Data Protection)** — Per-file key distribution timing. At creation? At completion?

**Secondary targets (expand if time permits):** ProtonMail, Wire, Tresorit, Google Workspace CSE.

**Specific questions to answer:**
1. Do any of these apps distribute encryption keys before content upload is complete?
2. What are the security implications of early key distribution? (attacker with key but incomplete content vs. attacker with complete content but no key)
3. Is there precedent for "share as chunks arrive" (progressive decryption)?
4. Does early key distribution create forward secrecy concerns?
5. For our threat model (evidence seizure, device confiscation): is it safer to have the key on the server early (before content) or late (after content)?

**Timebox:** 2 hours. Go with current assumption (early distribution) if no security red flags found.

**Gates:** Section 1.1 (wrapped_library_key at registration), Section 7.1 (createVideo signature).

**Acceptance criteria:** Decision #6 either confirmed with supporting evidence or revised with security rationale. Updated Key Decisions table.

**Deliverable:** Research document with findings per product (3-4 most relevant), security analysis of early vs late key distribution for our threat model, recommendation with rationale.

**Verify:** Key Decisions table updated, gated sections unblocked. If research contradicts Decision #6, revise the plan.

---

## Section 1: Backend — Video Registration + Narrowed Completion

> **Gated on 0.3** — if research shows security risks with early key distribution, Section 1.1 changes.

#### 1.1 Accept wrapped_library_key in POST /videos

**Depends on:** none
**Files:** `witness-validation/backend/src/index.ts`, `witness-validation/backend/tests/video-upload.test.ts`

Modify `POST /videos` to accept an optional `wrapped_library_key` field in the request body alongside the existing `client_id`. Store it in the `wrapped_library_key` column on INSERT (column already exists from AM1 migration 013 — no schema change needed).

Current INSERT:
```sql
INSERT INTO videos (id, user_id, status, created_at, client_id) VALUES (?, ?, ?, ?, ?)
```

Add `wrapped_library_key` to the INSERT. Parse from request body alongside `client_id`. Remain optional — existing clients that don't send it continue to work.

Follow the existing body parsing pattern in the POST /videos handler (try/catch around `c.req.json()`).

**Blob format validation (Research 0.3):** If `wrapped_library_key` is provided, validate it is a valid base64 string. The expected decoded length is 60 bytes (12-byte nonce + 32-byte AES-256-GCM ciphertext + 16-byte auth tag). A malformed blob would make the video permanently inaccessible to contacts. Log a warning if length is unexpected but still store it — the server cannot verify the auth tag itself (it lacks the library_key). This is a defensive check, not a blocking validation.

**Test scenarios:** (`witness-validation/backend/tests/video-upload.test.ts`)
- POST /videos with `{ client_id, wrapped_library_key: "<base64>" }` → 201, key stored in DB
- POST /videos with `{ client_id }` only → 201, `wrapped_library_key` is NULL (backward compat)
- POST /videos with no body → 201, both fields NULL (existing behavior preserved)
- GET /videos after registration with key → response includes `wrapped_video_key` field (existing mapping logic already handles this)

**Verify:** `cd witness-validation/backend && npm test`

#### 1.2 Narrow POST /videos/:id/complete to verification only

**Depends on:** 1.1
**Files:** `witness-validation/backend/src/index.ts`, `witness-validation/backend/tests/video-upload.test.ts`

Modify `POST /videos/:id/complete` to accept only `{ total_chunks }`. Remove `wrapped_library_key` and `encrypted_metadata` from the body parsing and UPDATE statement.

Current UPDATE:
```sql
UPDATE videos SET status = 'complete', total_chunks = ?, completed_at = ?, wrapped_library_key = ?, encrypted_metadata = ? WHERE id = ?
```

New UPDATE:
```sql
UPDATE videos SET status = 'complete', total_chunks = ?, completed_at = ? WHERE id = ?
```

If `wrapped_library_key` was NOT set during registration (legacy videos), `completeVideo` still succeeds — the key is absent, so contact sharing is unavailable for this video. This only affects videos created before the migration; all new videos send the key at registration per Section 1.1. Log a warning in this case.

The body type narrows from `{ total_chunks?, wrapped_library_key?, encrypted_metadata? }` to `{ total_chunks? }`. Silently ignore extra fields for backward compatibility during transition.

**Test scenarios:** (`witness-validation/backend/tests/video-upload.test.ts`)
- POST /videos/:id/complete with `{ total_chunks: 5 }` → 200, status = 'complete', total_chunks = 5
- POST /videos/:id/complete with `{ total_chunks: 5, wrapped_library_key: "..." }` → 200, extra field ignored, `wrapped_library_key` NOT overwritten from registration value
- Video registered with key in 1.1, then completed → GET /videos returns `wrapped_video_key` from registration
- POST /videos/:id/complete with no body → 200, total_chunks derived from chunks table count (existing behavior)

**Verify:** `cd witness-validation/backend && npm test`

---

## Section 2: Video-Level State Persistence

> **Gated on 0.2** — persistence format (JSON vs SQLite) may change based on research. The VideoRecord model and methods are stable regardless of format.

#### 2.1 Add VideoRecord to ChunkStateStore

**Depends on:** none
**Files:** `witness-validation/ios/Witness/Upload/ChunkStateStore.swift`, `witness-validation/ios/WitnessTests/ChunkStateStoreTests.swift`

Add a `VideoRecord` model and video-level tracking to ChunkStateStore. This enables UploadManager to own the full video lifecycle (register, upload, complete) across app restarts.

**VideoRecord model:**
```
struct VideoRecord: Codable, Equatable {
    let clientVideoId: String        // Client-generated ID (YYYYMMDD-HHMMSS-XXXX-ZZZ)
    var serverVideoId: String?       // Server-assigned UUID (set after POST /videos succeeds)
    let wrappedVideoKey: Data        // Per-video key wrapped by library key
    var totalChunks: Int?            // Set when recording stops
    var isRegistered: Bool           // false = pending, true = POST /videos succeeded
    let createdAt: Date
}
```

No separate `VideoRegistrationStatus` enum needed. Two states: registered or not. Registration retry and completion retry both use in-memory counters (reset to 0 on app restart — correct behavior, since restart is a natural retry trigger). `completeVideo` retries on every trigger (foreground, network restore, BGAppRefreshTask) with the standard burst backoff from Section 4.2. If videos get stuck, `incompleteVideos()` will surface stale entries — add a persisted diagnostic counter at that point if needed.

**Persistence:** Add `VideoRecord` array to the existing `chunk_state.json` via a new top-level wrapper struct:
```
struct PersistentUploadState: Codable {
    var chunks: [String: ChunkState]  // Existing format (keyed by "videoId:chunkIndex")
    var videos: [VideoRecord]          // New video-level tracking
}
```
Same file, same atomic write pattern (temp→fsync→rename), same NSLock, same `completeUntilFirstUserAuthentication` file protection. **Migration:** On `_load()`, first try decoding as `PersistentUploadState`. If that fails (old format), decode as `[String: ChunkState]` and wrap it: `PersistentUploadState(chunks: oldData, videos: [])`. This is a one-time migration — subsequent saves write the new format. The existing error-swallowing `catch` block in `_load()` must be updated to try both formats before returning empty state. At our scale (1-5 videos, ~100 chunks), a single file with one load/save path is simpler and sufficient. Split only if profiling shows contention.

**New methods:**
- `trackVideo(clientVideoId:wrappedVideoKey:)` — persist new video record with `isRegistered = false`
- `updateServerVideoId(clientVideoId:serverVideoId:)` — set after POST /videos succeeds, set `isRegistered = true`
- `setTotalChunks(clientVideoId:totalChunks:)` — set when recording stops
- `videoRecord(clientVideoId:)` → `VideoRecord?`
- `unregisteredVideos()` → `[VideoRecord]` — videos with `isRegistered == false`
- `incompleteVideos()` → `[VideoRecord]` — videos with `totalChunks != nil` that have not been removed via `removeVideo()` (i.e., server-side completion has not been confirmed)
- `removeVideo(clientVideoId:)` — clean up after successful completion

Follow the existing `_load()`/`_save()` lock discipline pattern in ChunkStateStore.

**Test scenarios:** (`witness-validation/ios/WitnessTests/ChunkStateStoreTests.swift`)
- `trackVideo` → persists to disk, survives reload
- `updateServerVideoId` → sets serverVideoId and `isRegistered = true`
- `setTotalChunks` → sets totalChunks field
- `unregisteredVideos` → returns only videos with `isRegistered == false`
- `incompleteVideos` → returns videos with `totalChunks != nil` that haven't been removed
- `removeVideo` → video no longer returned by any query
- Concurrent `trackVideo` + `updateServerVideoId` from different threads → no crash, consistent state (NSLock)
- Atomic write survives simulated crash (write to temp, verify rename occurred)
- VideoRecord and ChunkState coexist in single JSON file — both survive reload

**Verify:** `cd witness-validation/ios && xcodebuild test -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6'`

---

## Section 3: Token + Network Infrastructure

> **Gated on 0.1** — token refresh proactive window (5 min) and NWPathMonitor debounce strategy may change based on research.

#### 3.1 Extract TokenProvider from existing auth stack

**Depends on:** none
**Files:** `witness-validation/ios/Witness/Services/TokenProvider.swift`, `witness-validation/ios/WitnessTests/TokenProviderTests.swift`

The full token refresh stack already exists but is trapped inside `AuthViewModel` (a `@MainActor` UI class). Extract it into a standalone `TokenProvider` that `UploadManager` can use from any thread.

**Existing pieces (all built):**
- `TokenManager.isAccessTokenExpired()` — 30-second early expiry buffer
- `TokenManager.getAccessToken()` / `getRefreshToken()` / `updateTokens()`
- `APIClient.refreshToken(refreshToken:)` → calls `POST /auth/refresh`
- `AuthViewModel.refreshAccessToken()` — coordinates refresh with `isRefreshing` guard
- Backend `POST /auth/refresh` — token rotation with reuse detection

**Protocol:**
```
protocol TokenProvider: Sendable {
    func getFreshToken() async throws -> String
    func getFreshToken(forceRefresh: Bool) async throws -> String
}
```

**Implementation: `DefaultTokenProvider`**
- Holds references to `TokenManager` (cached token + expiry check) and `APIClient` (refresh call)
- `getFreshToken()`: read `tokenManager.tokenExpiresAt()` (new method — returns the raw expiry `Date?`). If token expires in >5 minutes (tentative — gated on 0.1 research), return `getAccessToken()`. If token expires in ≤5 minutes (or is nil/expired), call `apiClient.refreshToken()`, then `tokenManager.updateTokens()`, then return new token.
- `getFreshToken(forceRefresh: true)`: always refresh (for 401 recovery)
- **Coordination:** Use an actor to prevent refresh stampede. Multiple concurrent callers waiting for a refresh coalesce into a single network call. This replaces `AuthViewModel.isRefreshing` guard (which is `@MainActor`-isolated and inaccessible from background queues).
- **TokenManager API addition:** Add `tokenExpiresAt() -> Date?` — returns the stored expiry timestamp. TokenProvider reads this directly to apply its own 5-minute proactive window. The existing `isAccessTokenExpired()` (30-second buffer) remains unchanged for UI use.
- Throws `TokenProviderError.refreshFailed` if refresh fails. Callers (UploadManager) treat this as transient — chunk moves to deferred retry tier, retries on next trigger.

Follow the existing protocol pattern from `VideoServiceProtocol` (protocol + concrete implementation + mock for tests).

**Test scenarios:** (`witness-validation/ios/WitnessTests/TokenProviderTests.swift`)
- Token with >5min remaining → returns cached token, no refresh call
- Token with <5min remaining → triggers refresh, returns new token
- Token expired → triggers refresh, returns new token
- `forceRefresh: true` with valid token → still refreshes
- Two concurrent `getFreshToken()` calls during refresh → only one refresh call made (mock verifies call count)
- Refresh fails → throws `TokenProviderError.refreshFailed`
- Refresh fails, retry succeeds → returns new token on second attempt

**Verify:** `cd witness-validation/ios && xcodebuild test -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6'`

#### 3.2 Create NetworkMonitor (NWPathMonitor wrapper)

**Depends on:** none
**Files:** `witness-validation/ios/Witness/Services/NetworkMonitor.swift`, `witness-validation/ios/WitnessTests/NetworkMonitorTests.swift`

Create a `NetworkMonitor` class wrapping `NWPathMonitor` that publishes network status and fires callbacks on connectivity changes. This drives retry of **foreground API calls** (video registration, completeVideo) on reconnect. **Important (Research 0.1):** Background URLSession upload tasks already wait for connectivity automatically — NWPathMonitor does NOT trigger chunk upload retry. Its role is: (1) UI display (offline indicator), (2) trigger `retryDeferredUploads()` which handles pending registrations and completions, not individual chunk re-uploads.

**Design:**
- `NetworkMonitor: ObservableObject` — can be observed by SwiftUI views for status display
- `@Published var isConnected: Bool` — current network status
- `var onConnectivityRestored: (() -> Void)?` — callback fired when transitioning from disconnected → connected
- Start monitoring on init, stop on deinit
- Monitor runs on a dedicated `DispatchQueue` (not main — NWPathMonitor docs require a non-main queue)
- `NWPathMonitor.pathUpdateHandler` fires on every network change. Track previous state to detect transitions (not just current state).

**Protocol for testability:**
```
protocol NetworkMonitoring: AnyObject {
    var isConnected: Bool { get }
    var onConnectivityRestored: (() -> Void)? { get set }
}
```

Concrete `NetworkMonitor` uses real `NWPathMonitor`. Mock version for tests allows manual state control. **Single-callback design note:** `onConnectivityRestored` is a single optional closure — UploadManager is the sole consumer. Both registration retry and deferred chunk retry funnel through `retryDeferredUploads()`, so one callback suffices. If a second consumer is needed later, migrate to Combine publisher.

Follow the `ObservableObject` pattern from `UploadManager` (publish on main thread via `DispatchQueue.main.async`).

**Test scenarios:** (`witness-validation/ios/WitnessTests/NetworkMonitorTests.swift`)
- Mock monitor: set connected → `isConnected` is true
- Mock monitor: set disconnected → `isConnected` is false
- Mock monitor: transition disconnected → connected → `onConnectivityRestored` fires once
- Mock monitor: transition connected → connected → `onConnectivityRestored` does NOT fire (no transition)
- Mock monitor: transition connected → disconnected → `onConnectivityRestored` does NOT fire

Note: Real `NWPathMonitor` cannot be easily unit-tested (requires real network stack). Tests use the mock. Manual verification on device confirms real behavior.

**Verify:** `cd witness-validation/ios && xcodebuild test -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6'`

---

## Section 4: UploadManager — Full Video Lifecycle

> **Gated on 0.1** — backoff values (1s→32s) and Background URLSession pattern may change based on research. The lifecycle structure (startVideo/handleChunk/finalizeVideo) is stable.

#### 4.1 UploadManager owns video registration and completion

**Depends on:** 2.1, 3.1
**Files:** `witness-validation/ios/Witness/Upload/UploadManager.swift`, `witness-validation/ios/WitnessTests/UploadPipelineTests.swift`

Refactor UploadManager to own the full video lifecycle: registration (`POST /videos`), chunk upload, and completion (`POST /videos/:id/complete`). This replaces the current design where RecordView calls `videoService.createVideo()` and passes tokens around.

**New init parameters:**
- `tokenProvider: TokenProvider` — replaces `accessToken: String` parameters throughout
- `videoService: VideoServiceProtocol` — for registration and completion API calls
- Keep existing: `baseURL`, `chunkStateStore`

**New public methods:**
- `func startVideo(clientVideoId: String, wrappedVideoKey: Data)` (sync, non-throwing) — persist `VideoRecord` to ChunkStateStore, then spawn an internal `Task` for async registration (`POST /videos` with `client_id` + `wrapped_library_key`). Returns immediately — camera doesn't wait, caller does NOT `await`. On success: update `serverVideoId` in ChunkStateStore, flush queued chunks. On failure: leave `isRegistered = false`, will retry. **Disk-full handling:** If ChunkStateStore `_save()` fails (full disk, permission error), log the failure and return without throwing — camera still starts, recording still works. The VideoRecord will be re-created on the first `handleChunk()` call if missing.
- `handleChunk(_ chunk: EncryptedChunk, videoId: String, chunkIndex: Int)` — **sync phase:** persist chunk file to disk + track in ChunkStateStore (both NSLock-protected, safe to call from sessionQueue). **Async phase:** if video is registered (`serverVideoId != nil`), spawn a `Task` that calls `tokenProvider.getFreshToken()` and creates a background upload task. If not yet registered, chunk stays local — upload triggers when registration succeeds. This replaces `enqueueChunk()` (which required `accessToken` parameter).
- `finalizeVideo(clientVideoId: String, totalChunks: Int)` — persist `totalChunks` to ChunkStateStore. If all chunks already uploaded AND video registered: call `completeVideo` immediately. Otherwise: completion fires automatically when the last chunk upload succeeds (existing `checkVideoCompletion` pattern).

**Modified methods:**
- `enqueueChunk()` → renamed to `handleChunk()`, remove `accessToken` parameter, use `tokenProvider` internally
- `registerVideoCompletion()` → removed. UploadManager self-manages completion by checking ChunkStateStore video record state when last chunk completes.
- `resumePendingUploads()` → remove `accessToken` parameter, use `tokenProvider` internally
- `retryUpload()` → fetch fresh token from `tokenProvider` before creating new upload task

**Registration retry logic:**
- On `startVideo()` failure: leave `isRegistered = false` in ChunkStateStore, increment in-memory retry counter
- Retry on: network restored (via NetworkMonitor callback), app foregrounding, `resumePendingUploads()`
- Scan `chunkStateStore.unregisteredVideos()` → retry `POST /videos` with fresh token
- On restart: in-memory retry counter resets to 0 (restart is a natural trigger, fresh burst is correct)

**Chunk upload depends on registration.** Chunks are persisted locally as soon as produced (via `handleChunk`), but upload tasks are only submitted to Background URLSession after the video is registered (`serverVideoId != nil`). The existing chunk upload endpoint (`POST /videos/:id/chunks/:index`) requires the server-assigned video ID. If registration hasn't succeeded yet, chunks queue locally in ChunkStateStore with `.pending` status. Once registration succeeds and `serverVideoId` is set, `handleChunk` (for new chunks) and `resumePendingUploads` (for queued chunks) submit upload tasks using the server ID.

**Completion logic:**
- When last chunk for a video uploads successfully: check ChunkStateStore
  - Is the video registered (has `serverVideoId`)?
  - Are all `totalChunks` uploaded?
  - If both: call `videoService.completeVideo(videoId: serverVideoId, totalChunks: N)` with fresh token
  - If not yet registered: set a flag to fire completion as soon as registration succeeds

**Test scenarios:** (`witness-validation/ios/WitnessTests/UploadPipelineTests.swift`)
- `startVideo()` → VideoRecord persisted with `isRegistered = false`
- `startVideo()` with mock videoService returning success → `serverVideoId` updated, `isRegistered = true`
- `startVideo()` with mock videoService throwing → `isRegistered` stays false, retries on next trigger
- `handleChunk()` before registration → chunk persisted to disk + ChunkStateStore, but NO upload task created
- `handleChunk()` after registration → chunk persisted AND upload task submitted with serverVideoId
- Registration succeeds → all locally-queued chunks for that video get upload tasks submitted
- `handleChunk()` → chunk file persisted, ChunkState tracked, upload task created
- `handleChunk()` uses TokenProvider (mock verifies `getFreshToken()` called, not hardcoded token)
- `finalizeVideo()` when all chunks complete + video registered → `completeVideo()` called
- `finalizeVideo()` when chunks still uploading → completeVideo deferred until last chunk succeeds
- `finalizeVideo()` when video not yet registered → completeVideo deferred until registration succeeds

**Verify:** `cd witness-validation/ios && xcodebuild test -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6'`

#### 4.2 Never-give-up tiered retry

**Depends on:** 3.2, 4.1
**Files:** `witness-validation/ios/Witness/Upload/UploadManager.swift`, `witness-validation/ios/WitnessTests/UploadPipelineTests.swift`

Replace the current `maxRetryCount = 5` cap with a never-give-up tiered retry system. Evidence must never be permanently abandoned.

**Retry tiers:**

| Tier | Trigger | Strategy | Duration |
|------|---------|----------|----------|
| Burst | First failure | Exponential backoff: 1s, 2s, 4s, 8s, 16s, 32s (cap) | ~6 attempts in ~63s |
| Deferred | After burst exhausted | Stop active timer. Wait for external trigger. | Until trigger |
| Event-driven | Network restored / app foreground / BGAppRefreshTask | Re-enter burst tier for all deferred chunks | Repeats |

**Implementation changes:**
- Remove `maxRetryCount` constant (currently 5)
- Track retry attempt count per chunk **in memory only** (not persisted). On app restart, all non-completed chunks reset to attempt 0 — restart is a natural retry trigger, fresh burst is correct behavior.
- In `urlSession(_:task:didCompleteWithError:)`:
  - On failure with attempt < 6: increment attempt, schedule next retry with exponential backoff
  - On failure with attempt ≥ 6: stop scheduling retries for this chunk. Mark as "deferred" in memory — no more active timers. Chunk waits for an external trigger.
  - On 401: call `tokenProvider.getFreshToken(forceRefresh: true)`, create new upload task with fresh token (do NOT permanently fail on auth errors)
- `retryDeferredUploads()` — new method called by NetworkMonitor and app lifecycle hooks. Resets all in-memory attempt counters to 0 and re-submits non-completed chunks. Simple loop over ChunkStateStore entries with status != `.completed`.
- **Terminal failure detection:** HTTP 404 (video deleted server-side) or 410 (Gone) on chunk upload or `completeVideo` is a terminal condition — call `removeVideo()` + `removeAll(forVideoId:)` to clean up. Do NOT retry. This prevents zombie VideoRecords from accumulating for server-deleted videos (account deletion, admin action). All other HTTP errors are transient and trigger retry.
- `retryDelay(forAttempt:)` — keep existing logic but remove the 60s cap concern since there's no max

**ChunkStateStore persistence:** No changes to `ChunkPersistStatus` enum. The existing `.pending`, `.uploading`, `.completed`, `.failed(retryCount:)` cases are sufficient. On-disk `.failed` chunks are re-entered into burst on any trigger (restart, foreground, network restore). The retry tier is purely in-memory state that doesn't need to survive restarts.

**401 handling (CRITICAL fix):**
Current behavior on 401: `queue.updateStatus(status: .failed(retryCount: 0))` — permanent failure, no retry.
New behavior: `tokenProvider.getFreshToken(forceRefresh: true)` → create new upload task → submit. If refresh also fails (e.g., no network): move to deferred tier, retry on next trigger.

**Test scenarios:** (`witness-validation/ios/WitnessTests/UploadPipelineTests.swift`)
- Network error during burst → retry with exponential backoff (verify delay doubles)
- 6 consecutive failures → chunk stops active retry (no more scheduled timers)
- `retryDeferredUploads()` → all non-completed chunks reset to attempt 0, re-submitted
- 401 response → token refresh attempted, new upload task created with fresh token
- 401 + refresh failure → chunk stops active retry (not permanent failure), waits for trigger
- Network restored trigger → non-completed chunks re-enter burst from attempt 0
- App restart → all in-memory retry state reset, `resumePendingUploads` re-enters burst for all
- Chunk eventually succeeds after multiple bursts → marked `.completed`, file cleaned up
- 404 on chunk upload → VideoRecord + ChunkStates cleaned up (terminal failure, no retry)
- 404 on `completeVideo` → same terminal cleanup

**Verify:** `cd witness-validation/ios && xcodebuild test -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6'`

#### 4.3 Crash reconciliation on resume

**Depends on:** 2.1, 4.1
**Files:** `witness-validation/ios/Witness/Upload/UploadManager.swift`, `witness-validation/ios/WitnessTests/UploadPipelineTests.swift`

Implement T13: detect the "all chunks uploaded but completeVideo never fired" state on app resume and fire completeVideo. This covers the crash-between-last-upload-and-completion edge case.

**Logic in `resumePendingUploads()`:**
1. Scan `chunkStateStore.incompleteVideos()` — videos with `totalChunks` set
2. For each video: count chunks with status `.completed` in ChunkStateStore
3. If `completedChunks == totalChunks` AND video is registered (`serverVideoId != nil`):
   - Call `videoService.completeVideo(videoId: serverVideoId, totalChunks: N)` with fresh token
   - On success: clean up video record + chunk records from ChunkStateStore
   - On failure: leave video in ChunkStateStore, retry on next trigger (foreground, network restore, BGAppRefreshTask). Uses standard burst backoff from Section 4.2 (in-memory counter). Never permanently abandon.
   - On 404/410: server has deleted this video — call `removeVideo()` + `removeAll(forVideoId:)` to clean up (terminal failure per Section 4.2).
4. If video is NOT registered: re-trigger registration first (handled by 4.1's registration retry)
5. If chunks still pending: re-enqueue them (existing `resumePendingUploads` logic)

**Edge cases:**
- App killed exactly after last chunk upload response but before `checkVideoCompletion` fires → reconciliation catches this
- App killed during `completeVideo` network call → next resume retries. `completeVideo` is idempotent on the backend (sets status to 'complete' which is a no-op if already complete)
- Multiple resume calls → idempotent. ChunkStateStore removal after successful completion prevents double-firing.

**Test scenarios:** (`witness-validation/ios/WitnessTests/UploadPipelineTests.swift`)
- All 5 chunks `.completed`, video registered, totalChunks = 5 → `completeVideo` called on resume
- 4 of 5 chunks `.completed` → `completeVideo` NOT called, pending chunk re-enqueued
- All chunks `.completed` but video not registered → registration retried, completeVideo deferred
- `completeVideo` succeeds on resume → VideoRecord + ChunkStates cleaned up
- `completeVideo` fails (network) on resume → retried on next resume/trigger

**Verify:** `cd witness-validation/ios && xcodebuild test -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6'`

---

## Section 5: Streaming Recording Pipeline

> **Gated on 0.2** — per-chunk streaming vs batch persistence and segment interval may change based on research. The callback mechanism and offline-first recording start are stable.

#### 5.1 Per-chunk streaming callback from RecordingSession

**Depends on:** none
**Files:** `witness-validation/ios/Witness/Recording/RecordingSession.swift`, `witness-validation/ios/Witness/Camera/CameraManager.swift`, `witness-validation/ios/WitnessTests/CameraRecordingTests.swift`

Change RecordingSession from accumulating encrypted chunks in memory to streaming them via a callback as each segment is produced. This enables upload-during-recording and eliminates full-recording-loss on crash.

**RecordingSession changes:**
- Add `var onChunkReady: ((EncryptedChunk, UInt32) -> Void)?` callback. Fires with `(encryptedChunk, chunkIndex)` each time a segment is processed.
- In `assetWriter(_:didOutputSegmentData:...)`: after encrypting, call `onChunkReady?(encrypted, chunkIdx)`. Remove appending to `encryptedChunks` array — the callback is the sole consumer. Delete the `encryptedChunks` property.
- `finishWriting()` return type changes from `[EncryptedChunk]` to `Int` (total chunk count). The caller (RecordView) passes this count to `uploadManager.finalizeVideo()`.
- **Encryption failure during streaming:** If `chunkProcessor.processSegment()` throws, fire the `onError` callback and stop the recording gracefully (call `finishWriting()`). Do NOT persist the raw unencrypted segment (violates D15 — evidence must be encrypted at rest). Encryption failure indicates corrupted vault state — continuing to record unencryptable segments provides no value. `finishWriting()` returns the count of successfully encrypted chunks produced before the failure. All chunks encrypted before the failure are preserved and uploadable.

**CameraManager changes:**
- Add `var onChunkReady: ((EncryptedChunk, UInt32) -> Void)?` — forwarded from RecordingSession.
- In `startRecording(videoId:)`: wire `recording.onChunkReady` to `self.onChunkReady` (relay the callback).
- `stopRecording()` returns `Int` (chunk count) instead of `[EncryptedChunk]`. Update all callers.

**Thread safety and sync-to-async bridge:** `didOutputSegmentData` fires on the `sessionQueue` (AVCaptureSession's delegate queue). The `onChunkReady` callback is called on this queue (synchronous). `handleChunk()` is split into two phases:
1. **Sync phase** (runs in the callback on sessionQueue): persist chunk file to disk + track in ChunkStateStore. Both operations are NSLock-protected and synchronous. This ensures the chunk survives a crash immediately.
2. **Async phase** (spawns a `Task`): if video is registered, create a background upload task with a fresh token from `tokenProvider.getFreshToken()`. The Task bridges sync → async. If token fetch fails, chunk stays persisted locally and retries on next trigger.

Follow the existing callback patterns: `onChunkProcessed` (already fires per chunk for UI counter) and `onError` (fires on encryption failure). The `onChunkReady` callback follows the same convention.

**Test scenarios:** (`witness-validation/ios/WitnessTests/CameraRecordingTests.swift`)
- Inject 3 segments → `onChunkReady` fires 3 times with chunk indices 0, 1, 2
- `onChunkReady` fires during recording, before `finishWriting()` is called (streaming, not batched)
- `finishWriting()` returns chunk count (Int), not chunk array
- `onChunkReady` not set → no crash, chunks silently discarded (log warning)
- Final segment (isLastSegment=true) → `onChunkReady` fires with correct chunk, total field set in provenance
- Encryption failure on chunk 2 → `onError` fires, recording stops gracefully, `finishWriting()` returns 2 (chunks 0-1 preserved)
- `encryptedChunks` array no longer exists — verify removed

**Verify:** `cd witness-validation/ios && xcodebuild test -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6'`

#### 5.2 RecordView offline-first recording start

**Depends on:** 4.1, 5.1 (**Note:** 5.1 and 5.2 MUST be implemented in the same commit — 5.1 changes `stopRecording()` return type from `[EncryptedChunk]` to `Int`, which breaks RecordView until 5.2 updates the call site.)
**Files:** `witness-validation/ios/Witness/Camera/RecordView.swift`, `witness-validation/ios/WitnessTests/CameraRecordingTests.swift`

Rewrite `startRecording()` and `stopRecording()` in RecordView to be completely network-independent. Recording starts immediately. UploadManager handles all network operations.

**Client videoId generation:**
Add a `generateClientVideoId()` function that produces the `YYYYMMDD-HHMMSS-XXXX-ZZZ` format:
- `YYYYMMDD-HHMMSS`: current local time
- `XXXX`: 4 random hex characters (collision avoidance)
- `ZZZ`: timezone offset (e.g., `-05`, `+09`, `+0530` for half-hour zones)

This matches Android's `RecordingSession.generateVideoId()` format. Place the function in a shared utility (or inline in RecordView — it's small).

**New `startRecording()` flow:**
1. `let clientVideoId = generateClientVideoId()` — local, instant
2. `let wrappedVideoKey = try generateVideoKey(vault: vault)` — local Rust call, instant
3. `uploadManager.startVideo(clientVideoId: clientVideoId, wrappedVideoKey: wrappedVideoKey)` — async, non-blocking, returns immediately
4. `cameraManager.startRecording(videoId: clientVideoId)` — camera starts NOW

**Remove from `startRecording()`:**
- `guard let accessToken = tokenManager.getAccessToken()` — no auth check before recording
- `videoService.createVideo()` — moved to UploadManager
- `await` on any network call — recording start is synchronous (modulo Rust crypto which is <1ms)

**Wire `onChunkReady` callback:**
In `startRecording()`, before calling `cameraManager.startRecording()`:
```
cameraManager.onChunkReady = { [weak uploadManager] chunk, chunkIndex in
    uploadManager?.handleChunk(chunk, videoId: clientVideoId, chunkIndex: Int(chunkIndex))
}
```

**New `stopRecording()` flow:**
1. `let chunkCount = try await cameraManager.stopRecording()` — stop camera, get total successfully-encrypted chunk count
2. `uploadManager.finalizeVideo(clientVideoId: currentVideoId, totalChunks: chunkCount)` — tell UploadManager recording is done

**Remove from `stopRecording()`:**
- Token guard (`guard let accessToken = tokenManager.getAccessToken()`)
- Chunk enqueue loop (moved to `onChunkReady` callback during recording)
- `registerVideoCompletion()` call (UploadManager self-manages)
- `wrappedVideoKey` guard (moved to `startRecording` → UploadManager)

**RecordView dependency changes:**
- Remove `videoService` dependency — UploadManager owns it now
- Keep `tokenManager` only if needed for other UI purposes (e.g., showing auth status). If not, remove it too.
- Add: nothing new — UploadManager already injected

**@State cleanup:**
- Keep `currentVideoId: String?` (now stores clientVideoId)
- Remove `currentWrappedVideoKey: Data?` (UploadManager owns it via ChunkStateStore)

**Test scenarios:** (`witness-validation/ios/WitnessTests/CameraRecordingTests.swift`)
- `startRecording()` with no network / no token → camera starts (assert `cameraManager.isRecording == true`)
- `startRecording()` calls `uploadManager.startVideo()` with client-generated videoId
- `startRecording()` does NOT call `videoService.createVideo()` directly
- `onChunkReady` callback fires during recording → `uploadManager.handleChunk()` called for each chunk
- `stopRecording()` → `cameraManager.stopRecording()` returns Int chunk count, `uploadManager.finalizeVideo()` called with that count
- `generateClientVideoId()` format matches `YYYYMMDD-HHMMSS-XXXX-ZZZ` regex

**Verify:** `cd witness-validation/ios && xcodebuild test -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6'`

---

## Section 6: App Lifecycle Wiring

> **Partially gated on 0.1** — Section 6.3 (BGAppRefreshTask) API choice may change. Sections 6.1 and 6.2 are not gated.

#### 6.1 Wire AppDependencies, launch resume, and network triggers

**Depends on:** 3.1, 3.2, 4.1, 4.2, 5.2
**Files:** `witness-validation/ios/Witness/ContentView.swift`, `witness-validation/ios/WitnessTests/UploadPipelineTests.swift`

Wire the new components into AppDependencies and connect the app lifecycle hooks.

**AppDependencies changes:**
- Add `let apiClient: APIClient` — shared instance (already exists as `APIClient()`, just needs to be a stored property)
- Add `let tokenProvider: TokenProvider` — `DefaultTokenProvider(tokenManager: tokenManager, apiClient: apiClient)`
- Add `let networkMonitor: NetworkMonitor`
- Update `UploadManager` init: pass `tokenProvider`, `videoService`, `chunkStateStore`
- Wire `networkMonitor.onConnectivityRestored` to `uploadManager.retryDeferredUploads()`
- Call `uploadManager.resumePendingUploads()` in `init()` — on app launch, resume any interrupted work

**MainAppView changes:**
- Remove `videoService` from `RecordView` init (RecordView no longer needs it)
- Remove `tokenManager` from `RecordView` init (no longer needed — UploadManager owns tokens)
- App foreground hook: `.onReceive(NotificationCenter.default.publisher(for: UIApplication.willEnterForegroundNotification))` → call `uploadManager.retryDeferredUploads()`

**Test scenarios:** (`witness-validation/ios/WitnessTests/UploadPipelineTests.swift`)
- AppDependencies init → UploadManager created with tokenProvider and videoService
- AppDependencies init → `resumePendingUploads()` called (mock verifies)
- Network restored (mock NetworkMonitor) → `retryDeferredUploads()` called on UploadManager
- App foreground notification → `retryDeferredUploads()` called on UploadManager

**Verify:** `cd witness-validation/ios && xcodebuild test -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6'`

#### 6.2 Graceful recording stop on app backgrounding / screen lock

**Depends on:** 5.1, 5.2
**Files:** `witness-validation/ios/Witness/Camera/RecordView.swift`, `witness-validation/ios/Witness/Camera/CameraManager.swift`, `witness-validation/ios/WitnessTests/CameraRecordingTests.swift`

Handle the case where the user locks their phone, receives a phone call, or switches apps during recording. iOS suspends `AVCaptureSession` on backgrounding — if we don't handle this, the recording silently stops with no `finalizeVideo()`, leaving the video permanently incomplete on the server.

**Behavior:**
- Observe `AVCaptureSession.wasInterruptedNotification` (fires when capture session is interrupted by the system)
- Also observe `UIApplication.didEnterBackgroundNotification` as a secondary trigger
- On interruption during active recording:
  1. Call `cameraManager.stopRecording()` — finalizes current segment, returns chunk count
  2. Call `uploadManager.finalizeVideo(clientVideoId:totalChunks:)` — sets totalChunks, triggers completion flow
  3. Update UI state (`cameraManager.isRecording = false`)
  4. The in-progress segment at the moment of interruption is lost (max 2 seconds of evidence) — same as a crash. This is acceptable per Decision #2.
- On return to foreground: camera preview resumes (existing `startPreview()` behavior). User must tap record again for a new video.

**Why this matters:** A user recording a police encounter locks their phone (to protect it) or gets a phone call. Without this handler, all chunks produced before the interruption are persisted and uploadable, but `finalizeVideo()` never fires, so the video can never complete on the server. The user believes they recorded evidence; the system silently orphaned it.

**Test scenarios:** (`witness-validation/ios/WitnessTests/CameraRecordingTests.swift`)
- Recording active + `wasInterruptedNotification` fires → `stopRecording()` called, `finalizeVideo()` called with correct chunk count
- Recording active + `didEnterBackgroundNotification` fires → same graceful stop behavior
- Not recording + background notification → no-op (no crash)
- Interruption during recording → `isRecording` set to false, UI updates
- Return to foreground after interruption → camera preview restarts, record button shows "ready" state

**Verify:** `cd witness-validation/ios && xcodebuild test -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6'` + manual device test: start recording → lock phone → unlock → verify chunks uploaded, video completable

---

#### 6.3 Register BGAppRefreshTask for periodic background upload retry

**Depends on:** 6.1, 6.2
**Files:** `witness-validation/ios/Witness/WitnessApp.swift` (or equivalent SwiftUI App entry point), `witness-validation/ios/Witness/Info.plist`, `witness-validation/ios/WitnessTests/UploadPipelineTests.swift`

> **Gated on 0.1** — the specific background task API (BGAppRefreshTask vs BGProcessingTask vs other) will be confirmed by research. This section is additive to the core pipeline (Section 6.1's NWPathMonitor + foreground triggers handle the common cases). If research shows a different API is better, revise this section.

Register a `BGAppRefreshTask` for periodic background upload retry. This is the standard pattern used by iCloud, Google Drive, WhatsApp, Signal, and other apps that need to complete uploads when the user isn't actively using the app.

**Standard iOS background upload pattern:**
1. **Register task identifier** in `Info.plist` under `BGTaskSchedulerPermittedIdentifiers`: `"org.witness.upload.refresh"`
2. **Register handler** at app launch (before `applicationDidFinishLaunching` returns for UIKit, or in SwiftUI App `init`):
   ```
   BGTaskScheduler.shared.register(forTaskWithIdentifier: "org.witness.upload.refresh", using: nil) { task in
       self.handleBackgroundRefresh(task: task as! BGAppRefreshTask)
   }
   ```
3. **Handler implementation:**
   - Call `uploadManager.resumePendingUploads()` — re-enqueues pending/failed/deferred chunks
   - Call `uploadManager.retryDeferredUploads()` — wakes deferred chunks
   - Set `task.expirationHandler` to clean up gracefully
   - Call `task.setTaskCompleted(success: true)` when done
   - **Schedule the next refresh** before completing (standard pattern — each execution schedules the next one)
4. **Schedule first refresh** after app launch: `BGTaskScheduler.shared.submit(BGAppRefreshTaskRequest(identifier: "org.witness.upload.refresh"))` with `earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)` (15 minutes — system minimum)
5. **Also schedule on app backgrounding** (`.onReceive(NotificationCenter.default.publisher(for: UIApplication.didEnterBackgroundNotification))`) — standard practice to ensure the next refresh is scheduled

**SwiftUI App lifecycle:** The SwiftUI `@main App` struct can register background tasks in its `init()`. The `WitnessApp.swift` file (or equivalent) needs:
- `BGTaskScheduler.shared.register(...)` in `init()`
- Background entry notification to schedule next refresh

**Why this matters for our users:** A detained activist's phone may sit locked in a police evidence room with wifi available. `BGAppRefreshTask` lets the OS wake the app periodically (~15min) to drain the upload queue. Without it, evidence sits on the device until the user actively opens the app.

**Test scenarios:** (`witness-validation/ios/WitnessTests/UploadPipelineTests.swift`)
- `Info.plist` contains `BGTaskSchedulerPermittedIdentifiers` with `"org.witness.upload.refresh"` (build integration test)
- Background refresh handler calls `resumePendingUploads()` and `retryDeferredUploads()` (mock verification)
- Background refresh handler schedules next refresh (verify `BGTaskScheduler.submit` called)
- Task expiration handler completes gracefully (no crash)

**Verify:** `cd witness-validation/ios && xcodebuild test -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6'` + manual device test: record with airplane mode → enable wifi → lock phone → verify uploads complete within 15-30 minutes without opening app

---

## Section 7: iOS VideoService Protocol + Impl Updates

> **Gated on 0.3** — if key distribution timing changes, the `createVideo` signature may change.

#### 7.1 Update VideoServiceProtocol for narrowed completeVideo

**Depends on:** 1.2
**Files:** `witness-validation/ios/Witness/Services/VideoService.swift`, `witness-validation/ios/WitnessTests/VideoServiceTests.swift`, `witness-validation/ios/WitnessTests/VideoPlaybackTests.swift`

Update the `completeVideo` method signature to remove `wrappedVideoKey` parameter (now sent at registration).

**Protocol change:**
```
// Before:
func completeVideo(videoId: String, totalChunks: Int, wrappedVideoKey: Data, accessToken: String) async throws

// After:
func completeVideo(videoId: String, totalChunks: Int, accessToken: String) async throws
```

**Implementation change in `VideoService.completeVideo()`:**
- Remove `wrappedVideoKey` from method signature
- Remove `wrapped_library_key` from the JSON body
- Body becomes: `["total_chunks": totalChunks]`

**Update `createVideo()` to send wrapped_library_key:**
```
// Before:
func createVideo(clientId: String?, accessToken: String) async throws -> CreateVideoResponse

// After:
func createVideo(clientId: String?, wrappedVideoKey: Data?, accessToken: String) async throws -> CreateVideoResponse
```

Add `wrapped_library_key` to the POST /videos JSON body (base64-encoded, same encoding as current completeVideo body). Optional parameter — pass nil when not available.

**Token passing pattern:** `VideoServiceProtocol` methods retain explicit `accessToken: String` parameters — the service is token-agnostic. UploadManager calls `tokenProvider.getFreshToken()` and passes the result to each VideoService method. This keeps VideoService testable with simple string tokens and centralizes token lifecycle in UploadManager.

**Update all call sites:**
- `RecordView.stopRecording()` → removed (UploadManager calls completeVideo now)
- `UploadManager` internal call → update to new signature
- `MockVideoService` in tests → update conformance

**Test scenarios:** (`witness-validation/ios/WitnessTests/VideoServiceTests.swift`)
- `createVideo(clientId: "test", wrappedVideoKey: someData)` → request body contains both `client_id` and `wrapped_library_key`
- `createVideo(clientId: "test", wrappedVideoKey: nil)` → request body contains only `client_id`
- `completeVideo(videoId: "x", totalChunks: 5)` → request body contains only `total_chunks` (no `wrapped_library_key`)

**Verify:** `cd witness-validation/ios && xcodebuild test -scheme Witness -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6'`

---

## Testing Strategy

**Unit tests (primary):**
- ChunkStateStore: VideoRecord persistence, thread safety, crash resilience (13 existing + ~10 new)
- TokenProvider: expiry check, refresh coordination, stampede prevention
- NetworkMonitor: state transitions, callback firing
- UploadManager: video lifecycle (startVideo → handleChunk → finalizeVideo), retry (never-give-up), 401 handling, crash reconciliation, registration-gated uploads
- RecordingSession: onChunkReady callback, streaming behavior
- RecordView: offline start (mock CameraManager + UploadManager)
- VideoService: updated signatures, request body format
- Backend: registration with key, narrowed completion

**Integration tests:**
- Full pipeline on simulator: RecordView tap → inject segments → verify chunks flow to UploadManager → verify VideoRecord lifecycle
- Resume after simulated crash: populate ChunkStateStore with all-complete video → call resumePendingUploads → verify completeVideo fires

**Manual verification (on device):**
1. Enable airplane mode → tap Record → camera starts → record 10 seconds → stop → disable airplane mode → verify chunks upload
2. Record with good wifi → verify chunks stream to server during recording (check backend logs)
3. Kill app during recording → relaunch → verify pending chunks resume upload
4. Record 5 minutes → verify token refresh happens transparently (check os.log for refresh events)
5. Record with intermittent wifi (toggle airplane mode during recording) → verify no chunks permanently lost
6. Record → lock phone → unlock → verify recording stopped gracefully, chunks uploaded, video completable
7. Record → receive phone call → end call → verify same graceful stop behavior

## Risks and Mitigations

| Risk | Mitigation |
|------|------------|
| Background URLSession task creation with fresh token — token may expire before OS executes the transfer (device locked, low power) | On 401 delegate callback: refresh token, create NEW upload task. Don't retry the failed one. |
| NWPathMonitor fires aggressively on wifi/cell transitions, causing burst of retry attempts | Coalesce triggers with a 2-second debounce. Don't re-enter burst for chunks already in burst tier. |
| ChunkStateStore grows unbounded if user records many videos without uploading | Add periodic cleanup: remove VideoRecords + ChunkStates for successfully completed videos. The `removeVideo()` + `removeAll(forVideoId:)` methods handle this. |
| `generateClientVideoId()` collision (same second, same random hex) | 4 hex digits = 65536 combinations per second. Collision probability negligible for single-device use. No mitigation needed. |
| BGAppRefreshTask rejected by OS (battery optimization, user settings) | Not the primary retry path. NWPathMonitor + app foreground cover the common cases. BGAppRefreshTask adds coverage for locked-phone-with-wifi scenarios. |
| Refresh token expired (user hasn't opened app in days) | TokenProvider throws, chunk stops active retry. On next app open, user re-authenticates, chunks drain. Evidence persists locally regardless. |
| Device fills up from offline recordings (never-give-up retry + per-chunk persistence) | Check `FileManager.attributesOfFileSystem` for available space before starting a new recording. Warn user if <500MB. If a chunk write fails during recording (`Data.write` throws), propagate error through `onError` callback, skip that chunk, continue recording. Full eviction policy (LRU, size-capped) is out of scope — tracked as T21 in backlog. |

## Open Questions

All high-level architectural decisions resolved. **Specific implementation values and patterns are pending Section 0 research validation:**

| Question | Gated by | Current assumption | Could change to |
|---|---|---|---|
| Retry backoff values (1s→32s, 6 attempts) | 0.1 | Guessed | Whatever iCloud/Signal actually use |
| Token refresh proactive window (5 min) | 0.1 | Guessed | Whatever platform apps actually use |
| BGAppRefreshTask vs BGProcessingTask vs other | 0.1 | BGAppRefreshTask assumed | Research may show better option |
| NWPathMonitor debounce strategy | 0.1 | None specified | Research may show standard debounce |
| Background URLSession vs foreground + manual retry | 0.1 | Background URLSession assumed | Research may show hybrid approach |
| Client videoId format | 0.2 | `YYYYMMDD-HHMMSS-XXXX-ZZZ` (from Android) | Field evidence apps may use different format |
| Per-chunk streaming vs batch persistence | 0.2 | Per-chunk streaming assumed | Evidence apps may have different rationale |
| Upload priority ordering (chunk 0 first) | 0.2 | Chunk 0 first assumed | Evidence apps may prioritize differently |
| Local state format (JSON files) | 0.2 | Atomic JSON files | Research may show SQLite/Core Data preferred |
| wrapped_library_key at registration (early) | 0.3 | Early distribution assumed | Research may show security risks |

## Backlog Items Created by This Plan

These were identified during analysis but are OUT OF SCOPE for this plan:

| ID | Issue | Priority | Status |
|----|-------|----------|--------|
| T12 | Android: SharedPreferences → atomic pattern for crash safety | P2 | Pre-existing |
| T16 | Android: replace 30s foreground service with WorkManager expedited (Beta) | P2 | Pre-existing |
| T17 | Android: first chunk 2.5s → standardize to 2.0s | P2 | New |
| T18 | Android: remove stale hash chain code (`lastEncryptedChunkHash`) per D13 | P2 | New |
| T19 | Android + iOS: standardize on P-256/ECDSA signing (hardware-backed everywhere) | P1 | New |
| T20 | Android: migrate custom muxer to Media3 FragmentedMp4Muxer | P2 | New |
| T21 | iOS + Android: disk space monitoring and eviction for offline chunk storage | P2 | New |
