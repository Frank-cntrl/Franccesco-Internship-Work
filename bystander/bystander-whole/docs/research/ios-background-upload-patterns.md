# iOS Background Media Upload Patterns — Production App Research

**Created:** 2026-02-12
**Purpose:** Task 0.1 research for offline-first recording tech plan
**Status:** Complete

---

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [Primary Target: Signal iOS](#signal-ios)
3. [Primary Target: iCloud Photo Library / Apple System](#icloud--apple-system)
4. [Primary Target: Google Photos iOS](#google-photos-ios)
5. [Secondary Target: Dropbox iOS](#dropbox-ios)
6. [Secondary Target: ProtonDrive iOS](#protondrive-ios)
7. [Secondary Target: TUSKit (tus protocol)](#tuskit)
8. [Synthesized Answers to Specific Questions](#synthesized-answers)
9. [Plan Assumption Validation](#plan-assumption-validation)
10. [Recommended Values for Key Decisions Table](#recommended-values)

---

## Executive Summary

Background media upload on iOS is constrained by the platform in ways that Android is not. After researching Signal, iCloud, Google Photos, Dropbox, ProtonDrive, and the tus protocol ecosystem, the key findings are:

1. **Background URLSession is the only reliable mechanism** for uploads that survive app suspension/termination. Every serious production app uses it. The system daemon (`nsurlsessiond`) manages transfers independently of app process lifetime.

2. **The system retries automatically** for up to 7 days (default `timeoutIntervalForResource`), with increasing intervals. You do NOT need to implement your own retry for background URLSession tasks -- the system handles transient failures.

3. **NWPathMonitor is largely unnecessary** when using background URLSession, because background sessions `always wait for connectivity` automatically. Manual reachability checks add complexity without benefit for the upload path.

4. **BGAppRefreshTask is NOT the right tool** for upload retry. BGProcessingTask is more appropriate for catch-up work, but background URLSession already handles retry. BGAppRefreshTask's 30-second window is too short for meaningful upload work.

5. **Token management is the hardest problem.** Background URLSession tasks execute when the app is suspended. Apple's recommended pattern is `willBeginDelayedRequest` delegate + `earliestBeginDate` for token refresh at upload time, or pre-minting long-lived transfer tokens.

6. **Dropbox uses significant-location-change monitoring** as a background wake trigger for photo uploads -- not BGAppRefreshTask. This is the most battle-tested pattern for "wake and upload" on iOS.

7. **Upload prioritization is app-managed**, not system-managed. Apps that need ordering must implement it themselves (e.g., Android Signal's priority channel for chunk 0).

---

## Signal iOS

**Source:** Open source at [github.com/signalapp/Signal-iOS](https://github.com/signalapp/Signal-iOS). Architecture analyzed via [DeepWiki](https://deepwiki.com/signalapp/Signal-iOS) and GitHub issues.

### Upload Architecture

- Signal uses **foreground URLSession** for attachment uploads, not background URLSession. Media is uploaded when the user sends a message while the app is in the foreground.
- Uploads go to Signal's CDN (cdn0/cdn2) using **resumable upload forms** with pre-signed URLs obtained from the Signal service.
- The upload pipeline is managed by `AttachmentUploadManager` in `SignalServiceKit/Attachments/`.
- Message sending is queued through a **persistent job queue** backed by GRDB (SQLite). Failed sends are retried when the app returns to the foreground.

### Retry Strategy

- Signal does **not** use background URLSession for message/attachment uploads. If the app is suspended mid-upload, the upload fails and is retried on next foreground.
- The message sender has retry logic, but specifics of the exponential backoff values are not publicly documented in easily accessible form.
- Signal registers `BGTaskScheduler` identifiers for background maintenance work (e.g., `AttachmentValidationBackfillMigrator`), but these are for database maintenance, not upload retry.
- From GitHub issues: uploads sometimes fail when the device is locked during video compression ([#2902](https://github.com/signalapp/Signal-iOS/issues/2902)), confirming foreground-only upload behavior.

### Token/Auth Management

- Signal uses its own authentication protocol tied to the Signal service. Auth tokens are refreshed as part of the message sending pipeline.
- No evidence of background token refresh -- all auth happens in-process when the app is active.

### Key Takeaway for Witness

Signal's model is **not directly applicable** to Witness. Signal uploads are user-initiated (send message) and happen in the foreground. Witness needs to upload chunks that were recorded offline, potentially hours or days later, requiring true background upload capability.

---

## iCloud / Apple System

**Source:** Apple documentation, WWDC sessions (2022, 2023, 2025), developer forums.

### Background URLSession: The Foundation

Apple's own services (iCloud Photos, iCloud Drive, Mail attachments) all use the Background URLSession infrastructure that Apple provides to third-party developers. The key properties:

- **`URLSessionConfiguration.background(withIdentifier:)`**: Creates a session managed by the `nsurlsessiond` system daemon.
- **File-based uploads only**: Background upload tasks must reference a file on disk. `Data` and `InputStream` uploads fail when the app is suspended.
- **Delegate-based API only**: No completion handler variants. Delegate methods fire when the app is relaunched by the system.
- **Automatic retry**: The system retries failed tasks at increasing intervals until `timeoutIntervalForResource` expires (default: **7 days**).
- **Connectivity waiting**: Background sessions **always wait for connectivity** -- `waitsForConnectivity` is implicitly true.
- **System-managed scheduling**: The `nsurlsessiond` daemon uses an undocumented algorithm factoring in Wi-Fi availability, battery level, charging state, and user activity patterns.

### WWDC 2023 — Resumable Uploads (Session 10006)

- URLSession now supports **HTTP resumable uploads** using draft-ietf-httpbis-resumable-upload protocol.
- Available on iOS 17+ for background sessions.
- If a task is interrupted, the system tries to **resume from where it left off** (not restart from the beginning).
- If resumption fails, the system automatically **retries from the beginning**.
- This is protocol-level (requires server support), not just a client feature.

### WWDC 2025 — Finish Tasks in the Background (Session 227)

- Introduced **`BGContinuedProcessingTask`**: for tasks started by explicit user action (like an export) that have a definite end.
- Allows progress updates to the system.
- Has an expiration handler.
- **Not** for routine sync or backup -- specifically for user-initiated work.

### iOS 26.1 — Background Resource Upload Extension (PhotoKit)

- New in iOS 26.1: **Background Resource Upload extension** for photo library backup apps.
- The **system manages uploads** on the app's behalf, handling scheduling, network, power, and retry.
- Extension-based: the system calls your extension when it's time to process uploads.
- Available to third-party apps (Google Photos, etc.).
- **Not applicable to Witness** (only for PhotoKit asset backup, not arbitrary data uploads).

### System Retry Behavior (from Developer Forums)

- Background URLSession retries at **increasing intervals**. Forum reports show retry delays reaching **1024 seconds** (~17 minutes) after repeated failures.
- The retry interval **backs off exponentially** -- similar to the system's rate limiter behavior.
- Retries continue for the duration of `timeoutIntervalForResource` (default 7 days, configurable).
- The system does **not** expose the retry algorithm or allow configuration of retry intervals.
- There is a **resume rate limiter** that the system applies; completing tasks in a single session signals the system to ease throttling.

### `isDiscretionary` Property

- When `true`: system optimizes scheduling based on Wi-Fi, battery, charging state. Tasks may be delayed **hours**.
- When `false`: tasks execute as soon as possible.
- For user-initiated uploads: set `false`. For background sync: set `true`.
- **Recommendation for Witness**: `false` for active recording uploads, `true` for deferred catch-up uploads.

### Auth Handling in Background Sessions

From Apple Developer Forums and documentation:

- Background sessions support **Basic and Digest HTTP authentication challenges** natively.
- For **Bearer/OAuth tokens**: must be set directly in the `Authorization` header. No built-in challenge flow.
- **`urlSession(_:task:willBeginDelayedRequest:completionHandler:)`**: Called when a delayed task (via `earliestBeginDate`) is about to start. This is the recommended interception point for refreshing tokens before upload begins.
- **Recommended pattern**: Set `earliestBeginDate` on background tasks, then refresh tokens in `willBeginDelayedRequest` before allowing the upload to proceed.
- **Alternative pattern**: Pre-mint a long-lived "transfer token" using a foreground session, then use that token for the background upload request.

---

## Google Photos iOS

**Source:** User reports, Google support forums, iOS 26.1 announcements, Google Drive API documentation.

### Upload Architecture

- Google Photos on iOS has historically been **severely limited** by iOS background execution constraints.
- Users consistently report that **uploads only happen when the app is open** in the foreground.
- Google Photos does NOT appear to use background URLSession effectively for bulk photo backup -- the iOS constraints are too restrictive for the volume of data.
- **iOS 26.1** will change this with the new PhotoKit Background Resource Upload extension, giving Google Photos system-managed background upload capability.

### Background Wake Strategies

- Google Photos appears to use **BGAppRefreshTask** and/or **BGProcessingTask** for periodic wake-ups, but the execution windows are too short/infrequent for large photo libraries.
- No evidence of significant-location-change monitoring (unlike Dropbox).
- User reports confirm highly unreliable background behavior.

### Google Drive API Upload Protocol

While not Google Photos-specific, the Google Drive API (which Google Photos likely shares infrastructure with) uses:

- **Resumable upload protocol**: Chunks in multiples of **256 KB**.
- **308 Resume Incomplete** responses with `Range` header to indicate received bytes.
- **Retry on 5xx**: Exponential backoff for server errors.
- **No retry on 4xx**: Client errors are permanent failures.

### Key Takeaway for Witness

Google Photos is a **cautionary tale** -- even Google struggles with iOS background upload. Their solution required Apple to build a new system extension (iOS 26.1). For Witness, this reinforces that **background URLSession is the only viable mechanism** for pre-iOS-26.1, and expectations for background upload throughput should be modest.

---

## Dropbox iOS

**Source:** [Dropbox Tech Blog](https://dropbox.tech/mobile/making-camera-uploads-for-android-faster-and-more-reliable), Dropbox help documentation, user forums.

### Upload Architecture

- Dropbox uses **background URLSession** for camera upload transfers.
- Files are split into **4 MB blocks** with hash computation before upload, followed by a commit request listing all block hashes.
- **Parallel processing**: Multiple files upload concurrently (dynamic adjustment based on available memory).
- iOS received a **Swift rewrite** with comparable architecture to the Android Kotlin rewrite.

### Background Wake Strategy: Significant Location Change

- Dropbox uses **significant location change monitoring** to wake the app in the background.
- When the device moves approximately **500 meters**, iOS delivers a location change notification.
- These notifications arrive **no more frequently than once every 5 minutes**.
- On each wake, Dropbox gets another ~10 minutes of background execution time to upload.
- This requires **location services permission** from the user (Dropbox explicitly states it does not collect location data, only uses it for wake triggers).
- This is the most battle-tested background upload wake strategy on iOS for photo backup apps.

### Retry Strategy

- **Categorized retry logic**: Transient errors get multiple retry attempts; permanent errors get zero retries.
- **Backoff intervals** between retry attempts (specific values not publicly disclosed).
- The rewrite significantly reduced aggressive retry behavior from the C++ predecessor, which "aggressively retried failed uploads an unlimited number of times."
- Error classification: If an error is likely transient, retry multiple times. If likely permanent, don't retry at all.
- This conserves network and battery while reducing user-facing errors.

### Key Takeaway for Witness

Dropbox's **significant-location-change** pattern is relevant for Witness -- in a field recording scenario, the user is moving, which naturally triggers location updates. However, it requires location permission, which may be a privacy concern for a police accountability app. The **4 MB block size** and **error classification** patterns are directly applicable.

---

## ProtonDrive iOS

**Source:** [ProtonDrive iOS source code](https://github.com/ProtonDriveApps/ios-drive) (open source, GPL-3.0), [Proton support documentation](https://proton.me/support/drive-ios-background-uploads).

### Upload Architecture

- ProtonDrive is **end-to-end encrypted** (like Witness), so the upload pipeline includes client-side encryption before upload.
- The iOS app is open source, using Swift Package Manager for dependencies.
- Background upload behavior is **limited by iOS constraints**: 30 seconds to 4 minutes of background execution time.

### iOS Limitations Acknowledged

- Apple grants apps background time of **30 seconds to 4 minutes**, depending on device usage and charging status.
- iOS does not notify ProtonDrive when new images are captured.
- Background uploads occur **sporadically** when devices are idle.
- Proton's recommendation: open the app regularly for faster sync.
- Proton states they "work continuously to improve services within the constraints imposed by iOS."

### Key Takeaway for Witness

ProtonDrive's honest assessment of iOS limitations is valuable. Even with open source code and a dedicated team, background upload on iOS is fundamentally constrained. Witness should set expectations accordingly: **foreground uploads are fast and reliable; background uploads are best-effort.**

---

## TUSKit

**Source:** [tus.io](https://tus.io/), [TUSKit GitHub](https://github.com/tus/TUSKit).

### Protocol Overview

- **tus** is an open protocol for resumable file uploads built on HTTP.
- TUSKit is the official iOS client (Swift, MIT license).
- Supports both foreground and background URLSession modes.

### Retry Behavior

- TUSClient **automatically retries** uploads a few times, then gives up and reports an error.
- After failure, you can call `retry()` to try again.
- If a resumed upload fails, it **resumes from where it left off** (not from the beginning).

### Important Warning on Chunking

- TUSKit documentation **strongly discourages chunking with background uploads**: "Chunking is strongly discouraged when you intend to leverage background uploads since you would have to make several network calls, one after the other, to complete your upload."
- This is because background URLSession tasks execute independently; orchestrating sequential chunk uploads is unreliable when the app may be suspended between chunks.

### Key Takeaway for Witness

The TUSKit warning about chunking + background uploads is critical. Witness uploads 2-second encrypted chunks sequentially. This means:
- Each chunk should be its own independent background URLSession upload task.
- Chunk ordering and completion tracking must be persistent (ChunkStateStore handles this).
- Do NOT rely on sequential execution within a single background session.

---

## Synthesized Answers to Specific Questions

### Q1: Do these apps use `URLSessionConfiguration.background` for media uploads?

| App | Background URLSession? | Notes |
|-----|----------------------|-------|
| Signal | **No** | Foreground URLSession only. Retries via persistent job queue on next foreground. |
| iCloud | **Yes** | Foundation of Apple's own transfer infrastructure. |
| Google Photos | **Limited** | Appears to use it but with severe practical limitations pre-iOS 26.1. |
| Dropbox | **Yes** | Combined with significant-location-change wake triggers. |
| ProtonDrive | **Yes** | But acknowledges 30s-4min background window limitation. |
| TUSKit | **Yes** (optional) | Supports both foreground and background modes. |

**Verdict:** Background URLSession is the correct choice for Witness. Signal's foreground-only model does not apply because Signal uploads are user-initiated sends, not deferred offline recordings.

### Q2: Do any use BGAppRefreshTask or BGProcessingTask for upload retry?

- **BGAppRefreshTask**: No production app appears to rely on this for upload retry. The 30-second execution window is too short for meaningful upload work. It is used for lightweight sync checks (e.g., "are there new items to upload?").
- **BGProcessingTask**: More appropriate for catch-up work (database maintenance, preparing uploads). Nextcloud uses it for background upload scheduling, but reports reliability issues (tasks terminated after 25 seconds despite documentation claiming minutes).
- **Background URLSession handles its own retry** -- the system retries automatically at increasing intervals for up to 7 days. BGProcessingTask is not needed for retry.
- **WWDC 2025 introduced BGContinuedProcessingTask** for user-initiated work with progress tracking, but this is for explicit user actions, not background sync.

**Verdict:** Neither BGAppRefreshTask nor BGProcessingTask should be the primary retry mechanism. Background URLSession's built-in retry is sufficient. BGProcessingTask can supplement as a periodic "reconciliation" check (e.g., "are there orphaned chunks that need re-queuing?").

### Q3: How is NWPathMonitor integrated?

- **Background URLSession makes NWPathMonitor largely unnecessary** for the upload path. Background sessions always wait for connectivity automatically.
- Apple's own recommendation (via Donny Wals, SwiftLee, and Apple forums): "checking for connections with utilities like NWPathMonitor usually ends up doing more harm than good."
- **Dropbox** uses significant-location-change monitoring instead of NWPathMonitor for background wake.
- NWPathMonitor is useful for **UI state** (showing "offline" indicators) but should NOT gate upload logic.

**Verdict:** NWPathMonitor should be used for UI display only. Upload path should rely on background URLSession's built-in connectivity waiting. Remove NWPathMonitor from the upload trigger architecture.

### Q4: Retry strategy details

**System-managed retry (Background URLSession):**
- The system retries at **exponentially increasing intervals**.
- Observed intervals from developer logs: up to **1024 seconds** (~17 min) between retries.
- Continues for `timeoutIntervalForResource` duration (default **7 days**).
- The algorithm is undocumented and changes between iOS versions.
- System factors: Wi-Fi, cellular, battery, charging, user activity patterns.

**App-managed retry (industry patterns):**

| Provider | Base Delay | Max Delay | Max Attempts | Jitter | Permanent Failure |
|----------|-----------|-----------|-------------|--------|-------------------|
| AWS SDK | 100ms (normal) / 1s (throttle) | 20s | 3 (default) | Yes (full jitter) | 4xx except 408/429 |
| Google Cloud Storage | 1s | 32s | 6 (gsutil) / 32 (gcloud) | Yes | 4xx except 408/429 |
| Dropbox | Undisclosed | Undisclosed | Categorized | Implied | Permanent errors = 0 retries |
| TUSKit | Auto (few) | Auto | Few, then give up | Unknown | Reports error, manual retry |

**Permanent failure conditions (consensus across providers):**
- HTTP 400 Bad Request
- HTTP 401 Unauthorized (after token refresh attempt)
- HTTP 403 Forbidden
- HTTP 404 Not Found
- HTTP 409 Conflict
- HTTP 413 Payload Too Large
- Crypto/validation errors (corrupted data)

**Retryable conditions:**
- HTTP 408 Request Timeout
- HTTP 429 Too Many Requests
- HTTP 500, 502, 503, 504 (server errors)
- Network timeout / connection reset
- DNS resolution failure (transient)

### Q5: Token/auth management for background uploads

**Recommended patterns (from Apple forums and community):**

1. **`willBeginDelayedRequest` delegate** (Apple-recommended):
   - Set `earliestBeginDate` on upload tasks.
   - When the system is ready to execute the task, `urlSession(_:task:willBeginDelayedRequest:completionHandler:)` fires.
   - In this delegate, refresh the token, update the request's `Authorization` header, then call the completion handler.
   - Limitation: requires the app to be launched/active when the delegate fires.

2. **Pre-minted transfer token** (Apple-recommended alternative):
   - Use a foreground session to obtain a long-lived transfer token from the server.
   - Set this token in the background upload request's headers.
   - The token must outlive the potential background execution delay (could be hours).
   - **Best fit for Witness**: Server-side "upload token" with 24-hour expiry, minted at recording stop time.

3. **Actor-based stampede prevention** (Swift concurrency pattern):
   - `AuthManager` as a Swift `actor` ensures only one token refresh is in flight at a time.
   - Other requests `await` the in-flight refresh `Task`.
   - Pattern: store `refreshTask: Task<Token, Error>?` on the actor. If non-nil, await it instead of starting a new refresh.

### Q6: Stampede prevention

**Consensus pattern: Actor + shared Task**

```
actor AuthManager {
    private var refreshTask: Task<Token, Error>?

    func validToken() async throws -> Token {
        if let existing = currentToken, !existing.isExpired { return existing }
        if let task = refreshTask { return try await task.value }
        let task = Task { try await performRefresh() }
        refreshTask = task
        defer { refreshTask = nil }
        return try await task.value
    }
}
```

This ensures:
- Only one refresh request flies at a time.
- Concurrent callers await the same Task.
- Actor serialization prevents data races.
- `defer` cleans up the task reference.

### Q7: Upload prioritization

- **No production app publicly documents upload prioritization** for chunks within a single video/file.
- **Background URLSession does not support priority ordering** of tasks. The system schedules tasks using its own undocumented algorithm.
- **Android Signal** has a priority channel for chunk 0 (first chunk), but this is a foreground concurrency pattern, not background URLSession.
- **Practical approach**: Create background upload tasks in priority order (most important first). The system generally processes them roughly in order, though it makes no guarantees.
- For Witness: enqueue chunk 0 first (enables server-side video registration), then remaining chunks in order. But do not depend on execution order.

---

## Plan Assumption Validation

| Plan Assumption | Validated? | Revision Needed |
|----------------|-----------|-----------------|
| Background URLSession for uploads | **CONFIRMED** | No change. This is the correct and only viable approach. |
| BGAppRefreshTask for periodic retry | **REVISE** | Remove. Background URLSession handles retry automatically (7 days). Use BGProcessingTask only for periodic reconciliation (orphan detection), not retry. |
| Exponential backoff 1s->32s, ~6 attempts then defer | **REVISE** | Not needed for background URLSession tasks (system handles this). Keep for foreground-only operations (e.g., video registration POST, completeVideo POST). For those, Google's 1s->32s/6-attempt pattern is reasonable. |
| Token refresh with 5-min proactive window | **REVISE** | Use `willBeginDelayedRequest` delegate for background tasks OR pre-mint 24-hour transfer tokens at recording stop. For foreground operations, Actor-based stampede prevention with proactive refresh is correct. |
| NWPathMonitor for connectivity-restored trigger | **REVISE** | Remove from upload trigger path. Background URLSession waits for connectivity automatically. Keep NWPathMonitor for UI display only (offline indicator). |

---

## Recommended Values for Key Decisions Table

### Background URLSession Configuration

| Property | Recommended Value | Rationale |
|----------|------------------|-----------|
| `identifier` | `"witness.video.upload"` | Bundle-ID-derived, unique per session purpose |
| `isDiscretionary` | `false` for active uploads, `true` for deferred | Active uploads should not be delayed by system optimization |
| `sessionSendsLaunchEvents` | `true` | App must be relaunched to process completion |
| `timeoutIntervalForResource` | `604800` (7 days, default) | Witness use case: user may be offline for days |
| `httpMaximumConnectionsPerHost` | `2` | Match Android's 2 concurrent workers |

### Retry Strategy (Foreground Operations Only)

Background URLSession tasks should NOT have app-level retry -- the system handles this.

For foreground API calls (createVideo, completeVideo, token refresh):

| Parameter | Value | Rationale |
|-----------|-------|-----------|
| Base delay | 1 second | Matches Google Cloud Storage, reasonable for mobile |
| Max delay | 32 seconds | Matches GCS gsutil; keeps user-perceived latency bounded |
| Max attempts | 5 | Slightly fewer than GCS's 6; mobile battery conservation |
| Jitter | Full jitter (0..delay) | Prevents thundering herd on connectivity restore |
| Retryable codes | 408, 429, 500, 502, 503, 504 | Industry consensus |
| Permanent failure codes | 400, 401 (after refresh), 403, 404, 413 | No retry; surface error to user/log |

### Token Management

| Decision | Value | Rationale |
|----------|-------|-----------|
| Background upload auth | Pre-minted transfer token, 24h expiry | Simplest; avoids delegate complexity; covers offline-for-hours scenario |
| Foreground auth | Actor-based refresh with shared Task | Prevents stampede; Swift-native concurrency |
| Proactive refresh window | 5 minutes before expiry | Keep from plan; reasonable buffer |
| `willBeginDelayedRequest` | Implement as fallback | If transfer token expires, refresh in delegate before upload starts |

### Background Wake Strategy

| Strategy | Recommendation | Rationale |
|----------|---------------|-----------|
| Background URLSession auto-retry | **Primary** | System handles retry for 7 days automatically |
| BGProcessingTask | **Secondary** | Periodic reconciliation: detect orphaned chunks, re-enqueue failed videos. Schedule with `requiresNetworkConnectivity = true`. Run every 4-6 hours. |
| Significant location change | **Not recommended** | Requires location permission -- privacy concern for police accountability app. Users may not consent. |
| BGAppRefreshTask | **Not recommended** | 30-second window too short. Not reliable for upload work. |

### Chunk Upload Architecture

| Decision | Value | Rationale |
|----------|-------|-----------|
| Each chunk = independent background upload task | Yes | TUSKit warning: do not rely on sequential execution in background |
| Chunk size | 2-second segments (existing) | Already established. File size varies with video quality. |
| File format | Encrypted chunk file on disk | Background URLSession requires file reference |
| Completion tracking | ChunkStateStore (existing) | Persistent, crash-safe, atomic JSON |
| Enqueue order | Chunk 0 first, then sequential | Chunk 0 enables server-side video creation; no hard ordering guarantee |

---

## Sources

### Apple Documentation and WWDC
- [Background URLSession Configuration](https://developer.apple.com/documentation/foundation/urlsessionconfiguration/background(withidentifier:))
- [Build robust and resumable file transfers — WWDC23](https://developer.apple.com/videos/play/wwdc2023/10006/)
- [Finish tasks in the background — WWDC25](https://developer.apple.com/videos/play/wwdc2025/227/)
- [Uploading asset resources in the background (iOS 26.1)](https://developer.apple.com/documentation/photokit/uploading-asset-resources-in-the-background)
- [isDiscretionary property](https://developer.apple.com/documentation/foundation/urlsessionconfiguration/1411552-isdiscretionary)
- [waitsForConnectivity property](https://developer.apple.com/documentation/foundation/nsurlsessionconfiguration/2908812-waitsforconnectivity)
- [BGProcessingTask](https://developer.apple.com/documentation/backgroundtasks/bgprocessingtask)
- [BGAppRefreshTask](https://developer.apple.com/documentation/backgroundtasks/bgapprefreshtask)
- [NWPathMonitor](https://developer.apple.com/documentation/network/nwpathmonitor)

### Apple Developer Forums
- [Tune NSURLSessionUploadTask retry](https://developer.apple.com/forums/thread/70682)
- [Background uploads with short-lived tokens](https://developer.apple.com/forums/thread/721262)
- [Background Access Token Refresh](https://developer.apple.com/forums/thread/124063)
- [Background URLSession throttling](https://developer.apple.com/forums/thread/672982)
- [Background URL Sessions upload slowly in foreground](https://developer.apple.com/forums/thread/759048)
- [URLSession Token Authentication](https://developer.apple.com/forums/thread/89811)

### Blog Posts and Technical Articles
- [URLSession: Common pitfalls with background download & upload tasks (SwiftLee)](https://www.avanderlee.com/swift/urlsession-common-pitfalls-with-background-download-upload-tasks/)
- [Optimizing your app for Network Reachability (SwiftLee)](https://www.avanderlee.com/swift/optimizing-network-reachability/)
- [Testing Background Uploads in iOS (Adam Wulf)](https://adamwulf.me/2025/01/testing-background-uploads-in-ios/)
- [Uploading data in the background in iOS (Livefront)](https://medium.com/livefront/uploading-data-in-the-background-in-ios-f93722013c6a)
- [Background upload in iOS (Diana Nareiko)](https://medium.com/@diananareiko8/background-upload-in-ios-f885ed439bd3)
- [Implementing background upload queue with Swift (Nemanja Kovacevic)](https://medium.com/nemanja-kovacevic/implementing-background-upload-queue-with-swift-dd1d6089ab72)
- [Building a token refresh flow using async await in Swift (Donny Wals)](https://www.donnywals.com/building-a-token-refresh-flow-with-async-await-and-swift-concurrency/)
- [Preventing Multiple Token Refreshes in Swift Using Actors](https://medium.com/@moutamanuel26/preventing-multiple-token-refreshes-in-swift-using-actors-and-proper-concurrency-management-aae48a95bf4f)
- [Exponential Backoff and Retry Patterns in Mobile](https://yaircarreno.medium.com/exponential-backoff-and-retry-patterns-in-mobile-80232107c22)

### Industry Retry Strategies
- [AWS SDK Retry behavior](https://docs.aws.amazon.com/sdkref/latest/guide/feature-retry-behavior.html)
- [Google Cloud Storage Retry strategy](https://cloud.google.com/storage/docs/retry-strategy)
- [AWS Timeouts, retries and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/)

### Open Source Projects
- [Signal iOS (GitHub)](https://github.com/signalapp/Signal-iOS)
- [ProtonDrive iOS (GitHub)](https://github.com/ProtonDriveApps/ios-drive)
- [TUSKit — tus protocol iOS client (GitHub)](https://github.com/tus/TUSKit)
- [Making camera uploads for Android faster and more reliable (Dropbox Tech Blog)](https://dropbox.tech/mobile/making-camera-uploads-for-android-faster-and-more-reliable)

### Dropbox
- [Camera uploads not working in the background](https://help.dropbox.com/create-upload/upload-not-working-in-background)
- [Proton Drive iOS background upload limitations](https://proton.me/support/drive-ios-background-uploads)

### iOS 26.1
- [iOS 26.1 will let third-party apps back up photos in the background (9to5Mac)](https://9to5mac.com/2025/10/24/ios-26-1-third-party-photos-backup-background/)
- [iOS 26.1 Set To Bring A Huge Upgrade For Google Photos Users (BGR)](https://www.bgr.com/2008006/ios-26-1-background-upload-update/)
