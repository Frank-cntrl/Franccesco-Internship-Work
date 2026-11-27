# Cross-Platform Recording Pipeline Analysis

**Date:** 2026-02-12
**Scope:** Full pipeline from Record tap → cloud-confirmed (or persisted-on-disk-ready-to-upload)
**Method:** Line-by-line code read of both Android and iOS implementations

---

## Pipeline Stage Comparison

### Stage 1: Record Button Tap → First Frame Captured

| Aspect | Android | iOS | Preferred | Gap/Risk |
|--------|---------|-----|-----------|----------|
| **VideoId source** | Client-generated: `YYYYMMDD-HHMMSS-XXXX-ZZZ` (timestamp + 4-char UUID + timezone) | Server-assigned via `POST /videos`. `clientId: nil` always passed despite parameter existing. | **Android.** Client ID eliminates network dependency at record start. | **iOS P0 blocker.** Cannot record without server round-trip. |
| **Video registration** | Async coroutine — `POST /videos` fires in background, does NOT block camera | Synchronous `await` — camera start waits for `POST /videos` to return (up to 30s timeout) | **Android.** Registration is a bookkeeping step, not a gate. | iOS blocks on a network call that can fail or take 30s. |
| **Camera start latency** | ~0ms after button tap. Encoders start immediately. | Network RTT + ~50ms. Minimum ~100ms on fast wifi, up to 30s timeout on poor connection. | **Android.** For police encounters, 100ms+ latency is unacceptable risk. | iOS user sees nothing happening while `POST /videos` resolves. No spinner, no feedback. |
| **Auth check before recording** | None required to start. Token obtained async for registration. | Hard guard: `getAccessToken()` returns nil → "Not authenticated", recording aborted. | **Android.** Recording should never fail because a token is stale. Token only matters for upload. | iOS conflates "can record locally" with "can authenticate to server." |
| **Failure mode** | Registration failure logged as warning. `serverVideoId` stays nil, uploads fall back to client ID. | Any error in chain → `errorMessage = "Recording failed"`. Camera never starts. | **Android.** Graceful degradation vs total failure. | iOS all-or-nothing: one network hiccup = no recording. |
| **Token expiry check** | Not needed at record start. Tokens refreshed proactively before each upload. | No expiry check. Stale token → 401 from `createVideo` → "Recording failed." | **Android.** Token is irrelevant until upload time. | iOS could fail to record with a token that expired 1 second ago, despite being "logged in." |

### Stage 2: Active Recording — Chunk Production

| Aspect | Android | iOS | Preferred | Gap/Risk |
|--------|---------|-----|-----------|----------|
| **Segment interval** | First chunk: 2.5s. Subsequent: 2.0s. | All chunks: 2.0s. | **Standardize on 2.0s for both platforms.** ~~Android's 2.5s first chunk~~ Decision: uniform 2s segment interval. Simpler, consistent, and the 0.5s difference is negligible. | Android T-NEW: change first chunk from 2.5s to 2.0s. |
| **Segment cutting** | Keyframe-aligned. Waits for keyframe if past target. Uses `SegmentMuxer` + `FragmentedMp4Writer` (fMP4 with moof+mdat per 1s fragment). ~1400 lines of custom muxing code. | AVAssetWriter `.mpeg4AppleHLS` profile, `segmentInterval = 2.0s`, `initialSegmentStartTime = .zero`. ~300 lines of wrapper code. System manages keyframe alignment natively. | **iOS — for mission-critical evidence recording.** Android's manual muxing has real fragility: (1) no keyframe timeout — if encoder malfunctions, segment grows indefinitely; (2) silent write failures — malformed frames logged but not handled, muxer left in undefined state; (3) crash resilience is an illusion — `FragmentedMp4Writer` (fMP4) only activates in video-only mode, but audio is always enabled, so it falls back to `MediaMuxer` with moov-at-end (2.5s loss window, not 1s); (4) no segment validation — muxed files never checked for playability. iOS's AVAssetWriter handles all of this natively with ~1100 fewer lines of attack surface. For a system where evidence loss = life-or-death, less custom code in the critical path is strictly better. | Android muxer fragility score: 6/10. iOS AVAssetWriter: 2/10. Android should consider migrating to platform MediaMuxer with segment API (API 28+) to reduce fragility, or at minimum add keyframe timeout + segment validation. |
| **Encryption** | Per-chunk: derive chunk key from master via `deriveChunkKey(index)`. AES-256-GCM. Provenance embedded inside ciphertext before video data. | Per-chunk: Rust `processChunk()` AES-256-GCM. Provenance + signature embedded per D24/D28. | **Equivalent.** Both use Rust crypto core. | Provenance embedding format should be verified as identical (D24 spec). |
| **Signing** | Ed25519 via BouncyCastle (software). Private key exists in application memory during signing — NOT hardware-backed. Android Keystore (StrongBox/TEE) is used only for the wrapping key that protects Ed25519 keys at rest. D2 mentions API 31+ hardware Ed25519 but it is NOT implemented. | P-256 via Secure Enclave (on device) or CryptoKit (on sim). Private key never leaves hardware — non-extractable, signing happens inside Secure Enclave. | **iOS — significantly.** True hardware-backed non-extractable keys. Android's Ed25519 keys are extractable during signing (vulnerable to memory dumps). | Android gap: D3 states signing key should be "hardware-bound, non-extractable" but current implementation does NOT achieve this. Android Keystore supports Ed25519 on API 31+ (Android 12+) but minSdk is 28. Consider: (a) implement hardware Ed25519 for API 31+ with software fallback for 28-30, or (b) switch to P-256/ECDSA which has hardware support on API 23+. |
| **Chunk storage during recording** | Each chunk: encrypted file written to `pending/{videoId}/chunk_N.enc` IMMEDIATELY after encryption. Registered in `LocalBackupManager` (SharedPreferences). | All chunks held in `[EncryptedChunk]` array **in memory only**. Nothing on disk until `stopRecording()`. | **Android — critically.** Disk persistence per-chunk means crash loses at most 1 chunk. **iOS fix: stream each encrypted chunk to disk as it's produced.** AVAssetWriter's `didOutputSegmentData` callback fires every 2s — write the encrypted result to disk immediately in that callback instead of accumulating in memory. This also fixes the encryption-failure recovery gap: if encryption fails, persist the raw segment to disk for later retry. Tradeoffs: (1) +1 disk write per 2s segment (~200KB each) — negligible on modern flash; (2) slightly more complex `RecordingSession` — must track file paths, not just in-memory array; (3) disk space — a 10-min recording = ~60MB, well within budget. The tradeoff is overwhelmingly worth it: crash loses at most 1 chunk (2s) instead of the entire recording. | **iOS loses ALL chunks on crash during recording.** 30-second recording = 15 chunks = all gone if app is killed. Not acceptable for evidence recording. |
| **Hash chain** | `lastEncryptedChunkHash` — SHA-256 of previous chunk embedded in next chunk's provenance. **STALE CODE.** Android still has hash chain but D13 explicitly removed it. | No hash chain. Chunks are independent. **Correct per D13.** | **iOS is correct. Android is out of sync.** D13 removed hash chain in favor of indexed chunks with signed total count. Rationale: with hardware-bound signing keys, each chunk is individually signed — hash chain's cascade protection is redundant and introduces a first-chunk vulnerability (three reviewers flagged: adversary could replace chunk 0 since it has no previous hash). Tamper detection via: `chunk_index` sequence + `total` on final chunk + per-chunk signature. | **Android bug:** `RecordingSession.kt` still maintains `lastEncryptedChunkHash` and `ProvenanceData.kt` still has `prevChunkHash`. Dead code per D13 — should be removed. |
| **Chunk processing errors** | Not visible in analyzed code — encryption is trusted. | If `chunkProcessor.processSegment()` throws: chunk silently dropped, recording continues. `onError?()` fires with generic "Encryption error." | **Neither is ideal.** Android should have explicit error handling. iOS silently drops evidence. | iOS should persist the raw segment on encryption failure so the chunk isn't lost. |

### Stage 3: Upload During Recording

| Aspect | Android | iOS | Preferred | Gap/Risk |
|--------|---------|-----|-----------|----------|
| **Uploads while recording** | YES. Each chunk queued immediately after encryption. First chunk uses priority channel. | **NO.** All uploads begin in batch after `stopRecording()`. | **Android — critically.** Evidence reaches cloud within seconds of capture. | iOS: user could record for 5 min, then stop and wait for entire batch upload. If they're arrested, phone seized — evidence still local only. |
| **First-chunk-secured indicator** | `_firstChunkSecured.value = true` when first chunk confirmed by server. Visible in UI. | None. User has no indication any evidence reached cloud. | **Android has the capability. UX decision deferred** — whether/how to surface this is a design decision. Options: (a) subtle icon change (shield/checkmark), (b) brief toast, (c) persistent recording-screen indicator, (d) none (rely on implicit trust). | iOS should implement the plumbing (event from UploadManager when chunk 0 confirmed) regardless of UX decision — the signal is useful for logging, testing, and future UX. |
| **Upload concurrency** | 2 workers. Priority channel for chunk 0, normal channel for rest. Explicit `select` prefers priority. | All chunks submitted simultaneously to `URLSession.uploadTask()`. OS manages parallelism (~4-6 concurrent). | **Both have genuine strengths.** Pros/cons: **Android (2 explicit workers):** Pro: predictable CPU/battery usage, explicit backpressure, priority ordering guaranteed. Con: lower throughput on good networks (2 concurrent vs 4-6), more application code to maintain. **iOS (OS-managed background session):** Pro: survives app suspension/termination, OS optimizes for battery/thermal, higher throughput on good networks, zero application thread management. Con: opaque scheduling (can't control order or timing), no priority support (OS decides), no backpressure signal to application, can't interrupt/cancel individual transfers cleanly. **Risk:** iOS background URLSession has a known quirk — `isDiscretionary = false` helps but the OS can still defer uploads under thermal pressure or low battery. For evidence recording, this is acceptable because the alternative (app-managed uploads that die on suspension) is worse. | Recommendation: iOS should use background URLSession (survival trumps control) but add application-level priority by submitting chunk 0 first with a brief delay before the rest. |
| **Backpressure** | Normal channel capacity 50. If queue full, `queueChunk()` suspends, pausing chunk production. | No backpressure. All chunks enqueued at once after recording. | **Android.** Prevents OOM on slow networks during long recordings. | iOS could OOM if a very long recording produces hundreds of chunks held in memory. |

### Stage 4: Stop Recording → Chunks Enqueued

| Aspect | Android | iOS | Preferred | Gap/Risk |
|--------|---------|-----|-----------|----------|
| **Final segment** | `segmentMuxer.finalize()` — writes final segment to disk. Even if process dies after this, chunk exists. | `writer.finishWriting()` — triggers final segment callback, sets `total` on last chunk. Returns all chunks from memory. | **Not equivalent. Android is crash-safe, iOS is not.** iOS chunks are in memory for the entire recording duration — a crash at any point before `finishWriting()` completes loses everything. This is not acceptable for evidence recording. Fix: persist each chunk to disk in the `didOutputSegmentData` callback (see Stage 2 chunk storage row). | Android has all chunks on disk already. iOS has them in memory until this moment — **crash = total loss.** |
| **Chunk persistence** | Already on disk from Stage 2. Each chunk registered in `LocalBackupManager`. | NOW persisted: each chunk written to `Documents/witness_uploads/{videoId}_chunk_{index}.enc` and tracked in `chunk_state.json`. | **Android** — chunks were safe long before stop. | iOS has a window (entire recording duration) where chunks exist only in RAM. |
| **Token for upload** | Fresh token obtained per-upload with proactive refresh. | Token captured at stop time. Same stale token used for all uploads and `completeVideo()`. | **Android — critically.** Tokens should be fresh at upload time, not recording time. | iOS T15: if uploads take longer than token lifetime, all remaining uploads fail with 401 (permanent, no retry). |
| **Enqueue errors** | Not relevant (chunks already queued during recording). | Per-chunk try/catch. Failure of one chunk doesn't prevent others. | **iOS error isolation pattern is good** but the batch itself shouldn't exist. With per-chunk persistence + upload-during-recording, each chunk is enqueued individually as it's produced. The per-chunk try/catch pattern still applies — just to one chunk at a time instead of 15 at once. | Moot once upload-during-recording is implemented. |

### Stage 5: Upload Execution

| Aspect | Android | iOS | Preferred | Gap/Risk |
|--------|---------|-----|-----------|----------|
| **Max retries** | 10 (normal), 25 (hostile mode). | 5. | **Android.** More retries = more resilient in bad networks. | iOS gives up after 5 attempts (~31s total backoff). **When internet is restored later:** On Android, `NetworkMonitor.onAvailable()` fires → `onNetworkRestored()` wakes all waiting workers instantly + `retryPendingChunks()` re-queues all `PENDING_UPLOAD` and `UPLOAD_FAILED` chunks from `LocalBackupManager`. On iOS: **nothing happens.** `retryFailedUploads()` exists but is never called. Failed chunks sit on disk forever. This is the critical difference — Android's retry budget is effectively infinite because network restoration re-queues everything. |
| **Backoff strategy** | 1s, 2s, 4s, 8s, 16s, 32s cap. +/-20% jitter. **Interruptible**: network restoration signal immediately wakes waiting uploads. | 1s, 2s, 4s, 8s, 16s cap (60s stated but formula caps at 16). Not interruptible — waits full delay. | **Android — significantly.** Interruptible backoff means instant retry when network returns. | iOS: chunk waiting in 16s backoff ignores network restoration for remaining delay. |
| **Hostile network detection** | Rolling window of last 10 upload results. ≥50% failure rate → hostile mode activates (max retries increases 10→25). <20% failure rate → normal mode resumes. Detection is purely statistical — no packet inspection or RTT probing. "Hostile" means "uploads are failing a lot right now" regardless of cause (bad cell signal, throttled network, overloaded server, captive portal). | None. | **Android.** Adaptive behavior for genuinely bad networks. The mechanism is simple: track a sliding window of success/failure, adjust patience accordingly. No network classification needed. | iOS treats flaky cellular and solid wifi identically. Implementation is straightforward: array of last N upload results, compute failure rate, toggle a boolean. |
| **Dynamic timeouts** | `NetworkSpeedTracker`: rolling average of last 10 upload speeds. Timeout = `(size/speed) * 2.5 + 10s`, clamped to 30s-5min. | Fixed: `timeoutIntervalForRequest = 60s`, `timeoutIntervalForResource = 3600s`. | **Android.** Dynamic timeouts prevent premature timeout on slow connections and wasted time on fast ones. | iOS: 60s per request is fine for most cases but can't adapt. |
| **Token refresh during upload** | Before each upload: check if token expires within 5 min → proactive refresh. On 401: refresh once, retry. Coordinated via `TokenRefreshManager` singleton with Mutex. | None. 401 = permanent failure (retryCount set to 0, no retry). | **Android — critically.** Token refresh is essential for multi-hour upload sessions. | iOS: any expired token = all remaining chunks permanently fail. |
| **Network awareness** | `NetworkMonitor` with `ConnectivityManager.NetworkCallback`. Tracks `CONNECTED`/`NONE`/`CAPTIVE_PORTAL`. Upload workers wait when no network (no CPU burn). Network restoration triggers immediate retry + re-queue of failed chunks. | None. No `NWPathMonitor`, no reachability observer. Background URLSession relies on OS scheduling. | **Android — critically.** Explicit network awareness enables instant retry and prevents wasted retries. | iOS: `retryFailedUploads()` and `resumePendingUploads()` exist but are **never called from any production code path.** Dead code. |
| **Upload priority** | Chunk 0 gets `HIGH` priority (separate channel). All others `NORMAL`. Workers `select` priority channel first. | All chunks treated equally. OS decides order. | **Android.** First chunk = first evidence in cloud. **Pros:** Guarantees first evidence reaches cloud ASAP — critical for "phone seized" scenario. Provides the `firstChunkSecured` signal. Simple to implement (separate queue/channel). **Cons:** Minimal — priority only applies to chunk 0, so it doesn't starve other chunks. One risk: if chunk 0 upload fails repeatedly while chunks 1-N succeed, the priority channel retries chunk 0 indefinitely while normal channel is idle. Android handles this by moving failed priority uploads to normal channel after max retries. **Tradeoff:** Adds one queue and a `select` statement. Worth it for the threat model. | iOS: submit chunk 0 upload first, then remaining chunks. Background URLSession doesn't support explicit priority but submission order influences scheduling. |

### Stage 6: Video Completion

| Aspect | Android | iOS | Preferred | Gap/Risk |
|--------|---------|-----|-----------|----------|
| **Trigger** | `awaitCompletion(30s)` then `POST /videos/{id}/complete`. | Callback fires when `checkVideoCompletion()` sees all chunks uploaded. | **iOS pattern is better.** Event-driven vs timeout-based. | Android's 30s timeout may be too short for large recordings on slow networks. |
| **Retry on failure** | None. Single attempt. Failure = permanent. | None. Single attempt. Failure = permanent. | **Neither.** Both should retry `completeVideo`. **What completeVideo does:** `POST /videos/{id}/complete` sets `status='complete'`, stores `total_chunks`, `completed_at`, and critically `wrapped_library_key` (the per-video encryption key wrapped with the library key). Without completion: (a) video stays in `uploading` status — won't appear in video list for sharing, (b) `wrapped_library_key` is never stored — library sharing is impossible (recipients can't decrypt), (c) `total_chunks` is unknown — no integrity check that all chunks arrived, (d) `encrypted_metadata` (GPS + thumbnail) is lost. **How to fix:** Retry with exponential backoff (3 attempts, 5s/15s/60s). On persistent failure, persist the completion payload in ChunkStateStore. On app relaunch, scan for videos with all chunks `.completed` but no `completeVideo` sent — reconcile. | Both platforms: video with all chunks uploaded but no `complete` call = orphaned data that can't be shared or verified as complete. |
| **Token for completion** | Uses token available at call time (after `awaitCompletion`). | Uses token captured at stop-time (potentially hours stale). | **Android** (slightly less stale). **What this token is:** Standard JWT access token for authentication — the same token used for all API calls. No special "completion token." It authenticates the `POST /videos/{id}/complete` request to prove the caller owns the video. **Options to fix staleness:** (a) **Re-fetch at call time** (simplest): `tokenManager.getAccessToken()` right before the HTTP call. Pro: always fresh. Con: still no refresh if token is expired. (b) **Token-provider closure** (Android pattern): pass `() -> String` instead of `String`. Upload layer calls provider at upload time. Pro: decouples token lifecycle from recording lifecycle. Con: slightly more complex API. (c) **Proactive refresh** (best): before `completeVideo()`, check `isAccessTokenExpired()` → refresh if needed → then call. Pro: handles expiry. Con: requires `AuthService` accessible from upload layer. **Recommended: (c)** — same pattern Android uses for chunk uploads. UploadManager should own a reference to `TokenManager` + `AuthService`, not receive tokens as parameters. | Both should use fresh tokens. iOS is worse due to potentially much longer delay between capture and use. |
| **Crash between last upload and completion** | LocalBackupManager has chunk data. UploadWorker can pick up on restart. But `completeVideo` reconciliation is NOT implemented. | ChunkStateStore has `wrappedVideoKey`. But `completeVideo` reconciliation is NOT implemented. | **Neither.** Both have the same gap. | T13: crash-recovery reconciliation needed on both platforms. |

### Stage 7: Background / App Lifecycle

| Aspect | Android | iOS | Preferred | Gap/Risk |
|--------|---------|-----|-----------|----------|
| **App backgrounded during recording** | `onStop()` → stops recording → starts `UploadCompletionService` (foreground service with notification + wake lock). 30s upload window. | No explicit handling. Background URLSession continues in-flight uploads. Recording uses AVCaptureSession which iOS suspends in background. | **Android** for explicit handling. **iOS** for background URLSession surviving suspension. | iOS: recording stops when app backgrounds (AVCaptureSession suspended). No graceful stop-and-upload path. |
| **Screen lock during recording** | BroadcastReceiver for `ACTION_SCREEN_OFF` → stops recording → hands off to `UploadCompletionService`. | No explicit handling. iOS may or may not suspend the app. | **Android.** Explicit handling of a common field scenario. | iOS: screen lock during recording = undefined behavior. |
| **Cross-process upload recovery** | `UploadWorker` (WorkManager) + Room database. Scheduled at app launch with `NetworkType.CONNECTED` constraint. Resets stale jobs, processes pending/failed. | Background URLSession (`org.witness.upload`) reconnects to `nsurlsessiond` daemon on relaunch. But `resumePendingUploads()` is never called. | **Best of both worlds:** iOS already has the two right primitives — it just needs to wire them together. (1) **Background URLSession** handles in-flight uploads that survive app kill (OS-managed, battery-efficient). (2) **ChunkStateStore** tracks all chunk state persistently (atomic JSON, crash-safe). **Missing glue:** On app launch, scan ChunkStateStore for chunks in `.uploading` or `.failed` state. For each, check if background URLSession already has an active task (reconnect via session ID). If not, create a new upload task. Also add `NWPathMonitor` — when network status changes to `.satisfied`, trigger the same scan. This gives: OS-level upload persistence (background URLSession) + application-level recovery for anything the OS dropped + network-aware retry. No Room database needed — ChunkStateStore is the single source of truth. | iOS has the right primitives but doesn't wire them. `resumePendingUploads()` is dead code. |
| **Process death during recording** | `onSaveInstanceState()` saves `was_recording=true` + `video_id`. Chunks already on disk. WorkManager resumes on restart. | No handling. In-memory chunks lost. `currentVideoId` lost. No reconciliation. | **Android — critically.** | iOS: process death during recording = all evidence lost. |

### Stage 8: Crash Recovery

| Aspect | Android | iOS | Preferred | Gap/Risk |
|--------|---------|-----|-----------|----------|
| **Mid-recording crash** | Chunks on disk. SharedPreferences has state. WorkManager resumes uploads on restart. At most 1 chunk (current segment) lost. | All chunks in memory. Nothing on disk. Everything lost. | **Android — critically.** | **iOS single biggest reliability gap.** |
| **Mid-upload crash** | SharedPreferences + Room database dual persistence. WorkManager with `NetworkType.CONNECTED` constraint triggers on restart. UploadWorker processes pending/failed jobs. | Chunk files survive in `Documents/`. ChunkStateStore (`chunk_state.json`) survives. Background URLSession in-flight tasks may complete via `nsurlsessiond`. But new uploads for failed chunks are never triggered. | **Android** for active recovery. iOS has data but no recovery trigger. | iOS: chunks on disk, state on disk, but nobody reads them on relaunch. |
| **Persistence mechanism** | SharedPreferences (JSON, `synchronized` block). **Not crash-safe** — partial write can corrupt. | ChunkStateStore: atomic JSON write (write-to-temp-then-rename), NSLock thread safety, `completeUntilFirstUserAuthentication` file protection. | **iOS** for persistence safety. Android SharedPreferences has known partial-write risk (T12). | Android T12: SharedPreferences corruption could lose upload state for all videos. |
| **completeVideo reconciliation** | Not implemented. Known gap. | Not implemented. Known gap. | **Neither.** | T13: both platforms need reconciliation for "all uploaded, not completed." |

---

## Scenario Matrix

### Scenario A: No Internet at All

| Stage | Android | iOS |
|-------|---------|-----|
| Tap Record | Camera starts immediately. VideoId generated locally. | **FAILS.** `POST /videos` throws. "Recording failed." User cannot record. |
| Active recording | Chunks encrypted, written to disk, queued for upload. Upload workers wait for network (1s poll loop, no CPU burn). | N/A — recording never started. |
| Stop recording | Chunks persist. `awaitCompletion(30s)` times out. "15 chunks pending (XX KB local)". | N/A. |
| Hours later, wifi appears | `NetworkMonitor` fires. `uploadManager.onNetworkRestored()` wakes workers. `retryPendingChunks()` re-queues failed. Uploads begin immediately. OR: if session released, `UploadWorker` (WorkManager) fires on `NetworkType.CONNECTED`. | N/A. Nothing was recorded. |
| Final state | All chunks uploaded. `completeVideo()` called. Evidence preserved. | **Zero evidence.** Nothing recorded, nothing persisted. |

### Scenario B: Internet Drops Mid-Recording (e.g., Enter Subway)

| Stage | Android | iOS |
|-------|---------|-----|
| Before drop | Chunks 0-4 uploaded and confirmed. First-chunk-secured = true. | Recording in progress. All chunks in memory (no uploads during recording). |
| At network loss | `NetworkMonitor.onLost()`. Workers pause. Chunks continue to be created and encrypted to disk. | Recording continues normally (no network needed during recording). |
| After drop | Chunks 5-14 encrypted, persisted to disk, queued. Workers idle. | Chunks 5-14 encrypted, held in memory. |
| Stop recording | Chunks 5-14 in `PENDING_UPLOAD`. Files on disk. Workers ready to resume. | Chunks 0-14 returned from `finishWriting()`. Files written to disk. Upload tasks created. Tasks fail immediately. 5 retries with backoff (~31s total) per chunk. |
| 5 minutes later, back online | `networkRestoredSignal` wakes workers. Chunks 5-14 upload. `completeVideo()` fires. | **Chunks permanently failed** (5 retries exhausted). Files on disk. `retryFailedUploads()` exists but never called. |
| Final state | Full video uploaded and completed. | Chunks 0-4 may have uploaded (if URL session retried). Chunks 5-14 stuck on disk. `completeVideo()` never fires. Video incomplete. **Partial evidence loss.** |

### Scenario C: Intermittent Internet (Flapping During Upload)

| Stage | Android | iOS |
|-------|---------|-----|
| Upload of chunk 3 fails mid-transfer | OkHttp throws `IOException`. `uploadWithRetry()` starts backoff: 1s + jitter. | `URLSession` delegate fires `didCompleteWithError`. Retry scheduled: 1s delay. |
| Network flaps | Each retry: backoff increases (1s→2s→4s→8s→...). On network restoration: `networkRestoredSignal` interrupts delay, retry is IMMEDIATE. Rolling failure window tracked. | Each retry: backoff increases (1s→2s→4s→8s→16s). No interruption — waits full delay even if network is back. |
| After 10+ failures | **Hostile mode activates** (25 max retries, ~10 min total backoff). Workers continue attempting. | After 5 failures: chunk permanently failed. File on disk, no further attempts. |
| Network stabilizes | Remaining chunks upload. `completeVideo()` fires. | Some chunks uploaded, some permanently failed. `completeVideo()` never fires (requires ALL chunks). |
| Final state | Video complete, all evidence preserved. | Partial upload. Failed chunks on disk with no retry path. Video incomplete on server. |

### Scenario D: Record Offline, Upload Later (Hours/Days)

| Stage | Android | iOS |
|-------|---------|-----|
| Record 2 minutes offline | 60 chunks encrypted to disk. All in `PENDING_UPLOAD`. | **Cannot record.** `POST /videos` fails → "Recording failed." |
| App closed | Chunks on disk. State in SharedPreferences. Room has upload jobs. | N/A. |
| App reopened days later with wifi | `WitnessApplication.onCreate()` → `UploadWorker.scheduleResumeWork()` → WorkManager fires (network constraint satisfied). UploadWorker reads pending jobs from Room, uploads all. | N/A. |
| **Gap in Android**: | Session data (signing keys, video key) must persist across app restarts for this to work. `VideoKeyStorage` (KeyStore-backed) and `SecureKeyStorage` (KeyStore-backed) handle this. | — |
| Final state | All chunks uploaded. `completeVideo()` called. Evidence preserved from days-old recording. | **No evidence exists.** |

### Scenario E: App Killed During Recording

| Stage | Android | iOS |
|-------|---------|-----|
| Recording in progress, 20 chunks produced | 20 encrypted files on disk. SharedPreferences has 20 entries. Current segment (chunk 21) in muxer buffer, will be lost. | 20 `EncryptedChunk` objects in `[EncryptedChunk]` array in RAM. Zero files on disk. |
| Process death | `onSaveInstanceState()` fires (if possible). Muxer buffer lost (at most 2s of video). | All chunks lost. `currentVideoId` lost. No state preserved. |
| App restarted | `UploadWorker` fires. 20 chunks uploaded. Only the in-progress segment lost. | Zero chunks. Zero state. Recording never happened as far as the system knows. |
| Final state | 20 of 21 chunks preserved. ~2s of evidence lost. | **All evidence lost.** ~40 seconds of recording gone. |

---

## Network Handling Summary

| Capability | Android | iOS | Priority |
|------------|---------|-----|----------|
| **Network monitor** | `ConnectivityManager.NetworkCallback` with `NET_CAPABILITY_VALIDATED` (detects captive portals). Real-time push events. | None. No `NWPathMonitor`. | **P0 for iOS.** |
| **Upload pauses on no network** | Workers check `isNetworkAvailable` before each upload. Wait with 1s poll (no wasted bandwidth or battery). | Background URLSession relies on OS scheduling. No application-level awareness. | **P1 for iOS.** Background URLSession is decent but opaque. |
| **Instant retry on network restore** | `networkRestoredSignal` (CONFLATED channel) interrupts all backoff delays. Workers retry immediately. | No mechanism. Backoff continues regardless of network state. | **P1 for iOS.** |
| **Failed chunk re-queue on network restore** | `retryPendingChunks()` reads `PENDING_UPLOAD` and `UPLOAD_FAILED` from `LocalBackupManager`, re-queues all. | `retryFailedUploads()` exists but **never called**. Dead code. | **P0 for iOS.** Failed chunks are abandoned. |
| **Captive portal detection** | `NET_CAPABILITY_VALIDATED` distinguishes connected-to-wifi from has-internet. | None. | **P2.** Nice-to-have. |
| **Hostile network adaptation** | Rolling failure window. Auto-increases max retries (10→25) when failure rate ≥50%. | None. Fixed 5 retries. | **P1 for iOS.** |

---

## Token / Auth Handling Summary

| Capability | Android | iOS | Priority |
|------------|---------|-----|----------|
| **Token needed to start recording** | No. Registration is async. | **Yes. Hard guard.** No token → "Not authenticated." | **P0 for iOS.** Decouple auth from recording. |
| **Proactive token refresh** | Before each upload: check 5-min expiry window → refresh if needed. | None. Token captured once at stop-time. | **P0 for iOS.** |
| **401 handling** | Refresh token once, retry upload. Coordinated via `TokenRefreshManager` singleton + Mutex (prevents stampede). | 401 = permanent failure. No retry, no refresh. | **P0 for iOS.** |
| **Token storage** | `EncryptedSharedPreferences` (AES-256-GCM via Android Keystore). | Keychain via `TokenManager`. | **Equivalent.** Both use platform-appropriate secure storage. |
| **Refresh token coordination** | `TokenRefreshManager` singleton. `refreshMutex.withLock` ensures one refresh at a time. 10s minimum interval between attempts. | None. No refresh mechanism in upload path. | **P1 for iOS.** |

---

## Latency & Performance Summary

| Metric | Android | iOS | Notes |
|--------|---------|-----|-------|
| **Tap-to-first-frame** | ~0ms (synchronous encoder start) | Network RTT + ~50ms (100ms best case, 30s worst case) | Android: evidence starts capturing immediately. iOS: user waits for server. |
| **First evidence in cloud** | ~3s (2.5s first chunk + upload) | Recording duration + stop + all-chunk-enqueue + upload of first chunk | Android: cloud evidence in seconds. iOS: minutes. |
| **Upload start** | During recording, per-chunk | After recording stops, batch | Android: overlaps recording and uploading. iOS: sequential. |
| **Upload timeout** | Dynamic: `(size/speed)*2.5 + 10s`, clamped 30s-5min | Fixed: 60s per request, 3600s per resource | Android adapts to observed speed. |
| **Retry budget (time)** | ~10 min (normal), ~25 min (hostile) with jitter | ~31s total (1+2+4+8+16) | Android 20-50x more patient. |
| **Concurrent uploads** | 2 workers (explicit) | ~4-6 (OS-managed background session) | iOS may be faster for batch upload on good network. |

---

## "Preferred" Approach Per Stage — With Tradeoffs

| Stage | Preferred | Key Tradeoff |
|-------|-----------|-------------|
| **VideoId** | Android (client-generated) | Server must handle client-ID-to-server-ID mapping. Upload URL templates need client ID support. Slight complexity in backend. |
| **Record start** | Android (zero network dependency) | Server learns about video later (or never, if offline-only). Backend must handle "chunks arrive before video registered" or "video never registered." |
| **Chunk persistence** | Android (per-chunk to disk during recording) | More I/O during recording. On constrained devices, disk writes could theoretically cause frame drops. In practice, encrypted chunks are small (~200KB per 2s segment) and writes are fast. |
| **Upload timing** | Android (during recording) | More complex orchestration. Recording and uploading compete for CPU/battery. But: evidence reaches cloud while recording is active — essential for the threat model. |
| **Upload resilience** | Android (interruptible backoff, hostile mode, network monitor) | More code. More state. More edge cases. But: the alternative is silently losing evidence, which is unacceptable. |
| **Token management** | Android (proactive refresh, coordinated, per-upload) | Requires `TokenManager` accessible from upload layer. Adds refresh coordination complexity. But: without it, any long upload session fails. |
| **Crash recovery** | Hybrid: Android's per-chunk disk persistence + iOS's atomic JSON store | Android SharedPreferences has partial-write risk (T12). iOS atomic write is safer. Best: Android's timing (write during recording) + iOS's mechanism (atomic JSON). |
| **Background uploads** | iOS (background URLSession) | Android's `UploadCompletionService` is a 30s foreground service hack. iOS background URLSession survives app suspension, is OS-managed, uses less battery. Best: iOS primitive with Android's orchestration layer on top. |
| **completeVideo** | Both need work | Neither retries. Both have crash gap. Need: retry with fresh token + reconciliation on app restart. |

---

## Critical iOS Gaps (Ordered by Severity)

| # | Gap | Impact | Resolves |
|---|-----|--------|----------|
| 1 | **Recording blocks on `POST /videos`** | Cannot record without internet. Core value prop broken. | T14 |
| 2 | **All chunks in memory during recording** | App kill = all evidence lost. No crash resilience during recording. | T13 |
| 3 | **No upload during recording** | Evidence doesn't reach cloud until after recording stops. Minutes of delay. | New |
| 4 | **No network monitor** | No retry on network restoration. Failed chunks abandoned forever. `retryFailedUploads()` is dead code. | New |
| 5 | **No token refresh in upload path** | 401 = permanent failure. Long uploads exhaust token. | T15 |
| 6 | **Token captured at stop-time** | Stale token used for all uploads and completion. | T15 |
| 7 | **`resumePendingUploads()` never called** | Chunks on disk from previous sessions are never retried. | New |
| 8 | **No first-chunk-secured indicator** | User has no idea if evidence reached cloud. | New |
| 9 | **No hostile network adaptation** | Fixed 5 retries regardless of network quality. | New |
| 10 | **No app lifecycle handling for recording** | Screen lock or backgrounding during recording = undefined behavior. | New |
| 11 | **completeVideo not retried** | Failure = video permanently incomplete on server. | T13 |
| 12 | **No interruptible backoff** | Upload waits full delay even when network is back. | New |
