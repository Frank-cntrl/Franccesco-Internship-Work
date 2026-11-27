import Combine
import Foundation
import os.log

private let log = Logger(subsystem: "witness.video", category: "UploadManager")

/// Sync lock helper — safe to call from async contexts (unlike NSLock.lock() directly).
@discardableResult
private func withLock<T>(_ lock: NSLock, _ body: () -> T) -> T {
    lock.lock()
    defer { lock.unlock() }
    return body()
}

/// Manages the full video upload lifecycle: registration, chunk upload, and completion.
///
/// Architecture:
/// - Uses URLSessionConfiguration.background for uploads that survive app backgrounding
/// - File-based uploads only (uploadTask(with:fromFile:)) per Apple's background transfer requirements
/// - Delegate-based only (no completion handlers) for background URLSession compatibility
/// - Chunks persist to temp files before upload
/// - Never-give-up tiered retry: burst (1s->32s), then deferred (event-triggered)
/// - Progress reporting via ObservableObject for SwiftUI
/// - Owns full video lifecycle: registration, upload, completion, retry
///
/// Lifecycle:
/// 1. RecordView calls startVideo() — persists VideoRecord, spawns async registration
/// 2. RecordingSession produces chunks → onChunkReady → handleChunk() persists and uploads
/// 3. RecordView calls finalizeVideo() — persists totalChunks, triggers completion if ready
/// 4. On app relaunch, resumePendingUploads() reconciles and resumes all pending work
final class UploadManager: NSObject, URLSessionDelegate, URLSessionTaskDelegate, URLSessionDataDelegate, ObservableObject {

    // MARK: - Constants

    /// Background session identifier. Must be constant across app launches
    /// so the OS can reconnect to pending transfers after force-quit.
    let backgroundSessionIdentifier: String = "org.witness.upload"

    /// Maximum burst retry attempts before entering deferred tier.
    /// Burst: exponential backoff 1s, 2s, 4s, 8s, 16s, 32s (6 attempts, ~63s total).
    static let burstRetryLimit: Int = 6

    /// Base URL for the backend API.
    private let baseURL: URL

    /// Persistent chunk state store (crash-safe).
    private let chunkStateStore: ChunkStateStore?

    /// Token provider for fresh auth tokens (replaces explicit accessToken parameters).
    private let tokenProvider: TokenProviding?

    /// Video service for registration and completion API calls.
    private let videoService: VideoServiceProtocol?

    /// Network monitor for connectivity-triggered retries.
    private weak var networkMonitor: (any NetworkMonitoring)?

    /// Device signer for chunk signature headers.
    private let deviceSigner: DeviceSignerProtocol?

    /// Contacts API client for uploading wrapped video keys to shared inboxes.
    private let contactsAPIClient: ContactsAPIClientProtocol?

    // MARK: - Background Configuration Properties

    /// Whether the background session is discretionary.
    /// Must be false for evidence uploads (urgent, not deferrable).
    var isDiscretionary: Bool {
        return backgroundConfiguration.isDiscretionary
    }

    /// Whether the session sends launch events.
    /// Must be true so the app is woken when uploads complete.
    var sessionSendsLaunchEvents: Bool {
        return backgroundConfiguration.sessionSendsLaunchEvents
    }

    // MARK: - State

    /// Upload queue managing chunk ordering and status.
    private let queue = UploadQueue()

    /// Map from URLSessionTask.taskIdentifier -> (videoId, chunkIndex) for delegate callbacks.
    private var taskMap: [Int: (videoId: String, chunkIndex: Int)] = [:]

    /// In-memory retry attempt counters per chunk (keyed by "videoId:chunkIndex").
    /// Reset to 0 on app restart (correct — restart is a natural retry trigger).
    private var retryAttempts: [String: Int] = [:]

    /// Wrapped video keys for contacts, keyed by clientVideoId.
    /// Set at recording start, consumed by task 5.2 for upload after registration.
    private var pendingWrappedKeys: [String: [(inboxId: String, wrappedKey: Data)]] = [:]

    /// Protects taskMap, retryAttempts, completionInFlight, and test hooks
    /// from concurrent access (main actor writes, URLSession delegate queue reads).
    private let stateLock = NSLock()

    /// Tracks which clientVideoIds have an active callCompleteVideo Task in flight.
    /// Prevents duplicate completeVideo API calls from concurrent completion checks.
    private var completionInFlight: Set<String> = []

    /// Serial queue for chunk file I/O — keeps disk writes off the AVAssetWriter callback queue.
    let chunkProcessingQueue = DispatchQueue(label: "witness.chunkProcessing", qos: .userInitiated)

    /// Whether an updateCounts dispatch is already scheduled on main.
    private var _updateCountsScheduled: Bool = false

    /// The last URLRequest created (for testing/inspection).
    /// Protected by stateLock for thread safety.
    private(set) var lastCreatedRequest: URLRequest?

    // MARK: - Sync Lock Helpers (safe to call from async contexts)

    /// Increment a test hook counter under stateLock. Avoids NSLock in async functions.
    private func incrementCreateVideoCount() {
        stateLock.lock()
        defer { stateLock.unlock() }
        createVideoCallCount += 1
    }

    private func incrementCompleteVideoCount() {
        stateLock.lock()
        defer { stateLock.unlock() }
        completeVideoCallCount += 1
    }

    private func incrementTokenRefreshCount() {
        stateLock.lock()
        defer { stateLock.unlock() }
        tokenRefreshCount += 1
    }

    /// Register a URLSessionTask in taskMap and store the request. Returns the task for resuming.
    private func registerSessionTask(_ sessionTask: URLSessionUploadTask, request: URLRequest, videoId: String, chunkIndex: Int) {
        stateLock.lock()
        defer { stateLock.unlock() }
        lastCreatedRequest = request
        taskMap[sessionTask.taskIdentifier] = (videoId: videoId, chunkIndex: chunkIndex)
    }

    /// Atomically check-and-insert into completionInFlight. Returns true if inserted (caller should proceed).
    private func tryBeginCompletion(clientVideoId: String) -> Bool {
        stateLock.lock()
        defer { stateLock.unlock() }
        guard !completionInFlight.contains(clientVideoId) else { return false }
        completionInFlight.insert(clientVideoId)
        return true
    }

    /// Remove from completionInFlight when done.
    private func endCompletion(clientVideoId: String) {
        stateLock.lock()
        defer { stateLock.unlock() }
        completionInFlight.remove(clientVideoId)
    }

    // MARK: - Test Hooks (protected by stateLock)

    /// Exposed for tests: number of createVideo calls made.
    private(set) var createVideoCallCount: Int = 0

    /// Exposed for tests: number of completeVideo calls made.
    private(set) var completeVideoCallCount: Int = 0

    /// Exposed for tests: number of token refreshes triggered.
    private(set) var tokenRefreshCount: Int = 0

    /// Exposed for tests: whether retryDeferredUploads was called.
    private(set) var retryDeferredCalled: Bool = false

    /// Exposed for tests: tracks which chunks had upload tasks submitted.
    private(set) var submittedUploadTasks: [(videoId: String, chunkIndex: Int)] = []

    /// Test-only: register a fake task identifier in taskMap so delegate methods can be exercised.
    func registerTestTaskMapping(taskIdentifier: Int, videoId: String, chunkIndex: Int) {
        stateLock.lock()
        taskMap[taskIdentifier] = (videoId: videoId, chunkIndex: chunkIndex)
        stateLock.unlock()
    }

    /// Get pending wrapped keys for a video (for task 5.2 upload and testing).
    func getPendingWrappedKeys(clientVideoId: String) -> [(inboxId: String, wrappedKey: Data)]? {
        stateLock.lock()
        defer { stateLock.unlock() }
        return pendingWrappedKeys[clientVideoId]
    }

    // MARK: - Published Properties (ObservableObject)

    /// Total upload progress (0.0 to 1.0).
    @Published var totalProgress: Double = 0.0

    /// Number of chunks in each state.
    @Published var pendingCount: Int = 0
    @Published var uploadingCount: Int = 0
    @Published var completedCount: Int = 0

    // MARK: - URLSession

    private var sessionConfiguration: URLSessionConfiguration?

    private lazy var backgroundConfiguration: URLSessionConfiguration = {
        let config = URLSessionConfiguration.background(withIdentifier: backgroundSessionIdentifier)
        config.isDiscretionary = false  // Evidence upload is urgent
        config.sessionSendsLaunchEvents = true  // Wake app on completion
        config.allowsCellularAccess = true
        config.timeoutIntervalForResource = 60 * 60  // 1 hour max per resource
        config.timeoutIntervalForRequest = 60  // 60 seconds per request
        return config
    }()

    private lazy var urlSession: URLSession = {
        return URLSession(
            configuration: sessionConfiguration ?? backgroundConfiguration,
            delegate: self,
            delegateQueue: nil  // System manages the queue
        )
    }()

    // MARK: - Temp File Management

    /// Base directory for temporary chunk files.
    private var tempDirectory: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("witness_uploads", isDirectory: true)
    }

    /// Ensure the temp directory exists. Call before writing files.
    private func ensureTempDirectory() throws {
        try FileManager.default.createDirectory(at: tempDirectory, withIntermediateDirectories: true)
    }

    // MARK: - Initialization

    /// Full initializer with all dependencies for production use.
    ///
    /// - Parameter sessionConfiguration: Optional URLSessionConfiguration override.
    ///   Tests pass `.ephemeral` to avoid background session daemon interactions.
    init(
        baseURL: URL = URL(string: "https://api.witness.video")!,
        chunkStateStore: ChunkStateStore? = nil,
        tokenProvider: TokenProviding? = nil,
        videoService: VideoServiceProtocol? = nil,
        networkMonitor: (any NetworkMonitoring)? = nil,
        sessionConfiguration: URLSessionConfiguration? = nil,
        deviceSigner: DeviceSignerProtocol? = nil,
        contactsAPIClient: ContactsAPIClientProtocol? = nil
    ) {
        self.baseURL = baseURL
        self.chunkStateStore = chunkStateStore
        self.tokenProvider = tokenProvider
        self.videoService = videoService
        self.networkMonitor = networkMonitor
        self.sessionConfiguration = sessionConfiguration
        self.deviceSigner = deviceSigner
        self.contactsAPIClient = contactsAPIClient
        super.init()
        // Force lazy initialization of the background session
        _ = urlSession

        // Wire network monitor callback for retry on connectivity restored
        self.networkMonitor?.onConnectivityRestored = { [weak self] in
            self?.retryDeferredUploads()
        }
    }

    // MARK: - Video Lifecycle API

    /// Start a new video recording. Persists VideoRecord immediately (sync),
    /// then spawns an async Task for server registration (POST /videos).
    ///
    /// Camera does NOT wait for registration — returns immediately.
    /// If registration fails, chunks queue locally and upload after retry.
    func startVideo(clientVideoId: String, wrappedVideoKey: Data, contactWrappedKeys: [(inboxId: String, wrappedKey: Data)]? = nil) {
        // Store contact-wrapped keys for later upload (task 5.2)
        if let keys = contactWrappedKeys {
            stateLock.lock()
            pendingWrappedKeys[clientVideoId] = keys
            stateLock.unlock()
            // Persist to disk so keys survive app kill between recording start and upload
            let records = keys.map { WrappedKeyRecord(inboxId: $0.inboxId, wrappedKey: $0.wrappedKey) }
            chunkStateStore?.trackWrappedKeys(clientVideoId: clientVideoId, keys: records)
            log.info("startVideo: stored \(keys.count) contact-wrapped keys for \(clientVideoId)")
        }

        // Persist VideoRecord to ChunkStateStore (sync, non-throwing)
        chunkStateStore?.trackVideo(clientVideoId: clientVideoId, wrappedVideoKey: wrappedVideoKey)

        // Spawn async registration (non-blocking)
        Task { [weak self] in
            await self?.registerVideoAsync(clientVideoId: clientVideoId, wrappedVideoKey: wrappedVideoKey)
        }
    }

    /// Handle a new encrypted chunk from the recording pipeline.
    ///
    /// Returns immediately to unblock the AVAssetWriter callback queue.
    /// Disk I/O and state tracking are dispatched to a serial background queue.
    func handleChunk(_ chunk: EncryptedChunk, videoId: String, chunkIndex: Int) {
        // Validate non-empty (fast, no I/O)
        guard !chunk.data.isEmpty else {
            log.error("handleChunk: empty chunk rejected for video \(videoId) chunk \(chunkIndex)")
            return
        }

        // Capture chunk data by value and dispatch I/O off the capture queue
        let chunkData = chunk.data
        chunkProcessingQueue.async { [weak self] in
            guard let self = self else { return }

            // Persist chunk file
            let fileURL: URL
            if let store = self.chunkStateStore {
                let fileName = "\(videoId)_chunk_\(chunkIndex).enc"
                fileURL = store.chunkDirectory.appendingPathComponent(fileName)
            } else {
                do {
                    try self.ensureTempDirectory()
                } catch {
                    log.error("handleChunk: failed to create temp directory: \(error.localizedDescription)")
                    return
                }
                fileURL = self.tempFilePathURL(videoId: videoId, chunkIndex: chunkIndex)
            }

            do {
                try chunkData.write(to: fileURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            } catch {
                log.error("handleChunk: failed to write chunk file: \(error.localizedDescription)")
                return
            }

            // Track in ChunkStateStore (crash-safe)
            self.chunkStateStore?.trackChunk(
                videoId: videoId,
                chunkIndex: chunkIndex,
                filePath: fileURL.lastPathComponent,
                status: .pending
            )

            // Track in in-memory queue
            let item = ChunkUploadItem(
                videoId: videoId,
                chunkIndex: chunkIndex,
                tempFileURL: fileURL,
                accessToken: "",  // Will be fetched from tokenProvider
                status: .persisted,
                retryCount: 0,
                enqueuedAt: Date()
            )
            self.queue.enqueue(item: item)
            self.updateCounts()

            // Check if video is registered — if so, submit upload task
            if let record = self.chunkStateStore?.videoRecord(clientVideoId: videoId),
               record.isRegistered, let serverVideoId = record.serverVideoId {
                self.submitUploadTask(videoId: videoId, serverVideoId: serverVideoId, chunkIndex: chunkIndex, fileURL: fileURL)
            }
            // If not registered, chunk stays local — upload triggers when registration succeeds
        }
    }

    /// Finalize a video recording. Persists totalChunks, triggers completion if ready.
    func finalizeVideo(clientVideoId: String, totalChunks: Int) {
        chunkStateStore?.setTotalChunks(clientVideoId: clientVideoId, totalChunks: totalChunks)

        // Check if we can complete now
        checkAndCompleteVideo(clientVideoId: clientVideoId)

        // Delayed re-check: chunks may still be uploading when finalize is called
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: 5_000_000_000) // 5 seconds
            self?.checkAndCompleteVideo(clientVideoId: clientVideoId)
        }
    }

    // MARK: - Legacy Chunk API (backward compatibility for existing tests)

    /// Queue an encrypted chunk for upload (legacy API — used by existing tests).
    ///
    /// New code should use handleChunk() instead.
    func enqueueChunk(
        _ chunk: EncryptedChunk,
        videoId: String,
        chunkIndex: Int,
        accessToken: String,
        wrappedVideoKey: Data? = nil
    ) throws {
        // Validate non-empty
        guard !chunk.data.isEmpty else {
            throw UploadError.emptyChunk
        }

        // Persist chunk file
        let fileURL: URL
        if let store = chunkStateStore {
            let fileName = "\(videoId)_chunk_\(chunkIndex).enc"
            fileURL = store.chunkDirectory.appendingPathComponent(fileName)
        } else {
            try ensureTempDirectory()
            fileURL = tempFilePathURL(videoId: videoId, chunkIndex: chunkIndex)
        }
        try chunk.data.write(to: fileURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])

        // Persist state to disk (crash-safe)
        chunkStateStore?.trackChunk(
            videoId: videoId,
            chunkIndex: chunkIndex,
            filePath: fileURL.lastPathComponent,
            status: .uploading,
            wrappedVideoKey: wrappedVideoKey
        )

        // Create upload task descriptor
        let uploadTask = ChunkUploadTask(
            videoId: videoId,
            chunkIndex: chunkIndex,
            tempFileURL: fileURL,
            baseURL: baseURL,
            accessToken: accessToken,
            deviceSigner: deviceSigner
        )

        let request = uploadTask.urlRequest
        lastCreatedRequest = request

        // Track in in-memory queue
        let item = ChunkUploadItem(
            videoId: videoId,
            chunkIndex: chunkIndex,
            tempFileURL: fileURL,
            accessToken: accessToken,
            status: .persisted,
            retryCount: 0,
            enqueuedAt: Date()
        )
        queue.enqueue(item: item)

        // Start background upload
        let sessionTask = urlSession.uploadTask(with: request, fromFile: fileURL)
        stateLock.lock()
        taskMap[sessionTask.taskIdentifier] = (videoId: videoId, chunkIndex: chunkIndex)
        stateLock.unlock()
        queue.updateStatus(videoId: videoId, chunkIndex: chunkIndex, status: .uploading)
        sessionTask.resume()

        updateCounts()
    }

    /// Get the status of a specific chunk.
    func chunkStatus(videoId: String, chunkIndex: Int) -> ChunkUploadStatus? {
        return queue.item(videoId: videoId, chunkIndex: chunkIndex)?.status
    }

    /// Get all chunk statuses for a video.
    func allChunkStatuses(videoId: String) -> [Int: ChunkUploadStatus] {
        queue.items(forVideoId: videoId).mapValues(\.status)
    }

    /// Get the temp file URL for a chunk (for inspection/recovery).
    func tempFileURL(videoId: String, chunkIndex: Int) -> URL? {
        let url = tempFilePathURL(videoId: videoId, chunkIndex: chunkIndex)
        return FileManager.default.fileExists(atPath: url.path) ? url : nil
    }

    /// Cancel all uploads for a video.
    func cancelUploads(forVideoId videoId: String) {
        queue.cancelAll(forVideoId: videoId)

        // Cancel active URLSession tasks for this video
        urlSession.getAllTasks { [weak self] tasks in
            guard let self = self else { return }
            self.stateLock.lock()
            let currentMap = self.taskMap
            self.stateLock.unlock()
            for task in tasks {
                if let mapping = currentMap[task.taskIdentifier],
                   mapping.videoId == videoId {
                    task.cancel()
                }
            }
        }

        updateCounts()
    }

    /// Resume uploads that were interrupted (e.g., after force-quit).
    /// Recreating the URLSession with the same identifier automatically
    /// reconnects to pending transfers managed by the nsurlsessiond daemon.
    func resumeInterruptedUploads() {
        _ = urlSession
    }

    /// Resume pending uploads from persistent state (called on app launch).
    ///
    /// Performs crash reconciliation (Section 4.3):
    /// 1. Scan for videos where all chunks are completed but completeVideo never fired
    /// 2. Re-enqueue pending/failed chunks
    /// 3. Retry registration for unregistered videos
    func resumePendingUploads() {
        guard let store = chunkStateStore else { return }

        // Section 4.3: Crash reconciliation — detect all-complete videos
        let incompleteVideos = store.incompleteVideos()
        for video in incompleteVideos {
            guard let totalChunks = video.totalChunks else { continue }

            let chunks = store.chunksForVideo(video.clientVideoId)
            let completedChunks = chunks.filter { $0.status == .completed }

            if completedChunks.count == totalChunks && video.isRegistered, let serverVideoId = video.serverVideoId {
                // All chunks uploaded + registered → fire completeVideo
                Task { [weak self] in
                    await self?.callCompleteVideo(clientVideoId: video.clientVideoId, serverVideoId: serverVideoId, totalChunks: totalChunks)
                }
            } else if !video.isRegistered {
                // Not registered → retry registration
                Task { [weak self] in
                    await self?.registerVideoAsync(clientVideoId: video.clientVideoId, wrappedVideoKey: video.wrappedVideoKey)
                }
            }
            // Else: some chunks still pending — they'll be re-enqueued below
        }

        // Re-enqueue pending/failed chunks
        let pendingChunks = store.allPendingChunks()
        for chunk in pendingChunks {
            let fileURL = store.chunkDirectory.appendingPathComponent(chunk.filePath)
            guard FileManager.default.fileExists(atPath: fileURL.path) else {
                store.removeChunk(videoId: chunk.videoId, chunkIndex: chunk.chunkIndex)
                continue
            }

            let item = ChunkUploadItem(
                videoId: chunk.videoId,
                chunkIndex: chunk.chunkIndex,
                tempFileURL: fileURL,
                accessToken: "",
                status: .persisted,
                retryCount: 0,
                enqueuedAt: Date()
            )
            queue.enqueue(item: item)

            // Only submit upload if video is registered
            if let record = store.videoRecord(clientVideoId: chunk.videoId),
               record.isRegistered, let serverVideoId = record.serverVideoId {
                submitUploadTask(videoId: chunk.videoId, serverVideoId: serverVideoId, chunkIndex: chunk.chunkIndex, fileURL: fileURL)
            }
        }

        // Restore persisted wrapped keys into in-memory pendingWrappedKeys,
        // then trigger upload for any registered video that still has unsent keys
        let wrappedKeyVideoIds = store.allWrappedKeyVideoIds()
        for videoId in wrappedKeyVideoIds {
            if let records = store.wrappedKeys(clientVideoId: videoId) {
                let tuples = records.map { (inboxId: $0.inboxId, wrappedKey: $0.wrappedKey) }
                stateLock.lock()
                // Only restore if not already populated (avoid overwriting a fresh startVideo call)
                if pendingWrappedKeys[videoId] == nil {
                    pendingWrappedKeys[videoId] = tuples
                }
                stateLock.unlock()

                // If video is already registered, retry the wrapped key upload now
                if let record = store.videoRecord(clientVideoId: videoId),
                   record.isRegistered, let serverVideoId = record.serverVideoId {
                    Task { [weak self] in
                        guard let self = self, let tp = self.tokenProvider else { return }
                        guard let token = await self.fetchTokenWithTimeout(from: tp) else { return }
                        await self.uploadPendingWrappedKeys(clientVideoId: videoId, serverVideoId: serverVideoId, token: token)
                    }
                }
            }
        }

        // Retry unregistered videos
        let unregistered = store.unregisteredVideos()
        for video in unregistered {
            // Skip if already handled above in incompleteVideos
            if incompleteVideos.contains(where: { $0.clientVideoId == video.clientVideoId }) { continue }
            Task { [weak self] in
                await self?.registerVideoAsync(clientVideoId: video.clientVideoId, wrappedVideoKey: video.wrappedVideoKey)
            }
        }

        updateCounts()
    }

    /// Retry all deferred uploads. Called by NetworkMonitor and app lifecycle hooks.
    /// Resets all in-memory attempt counters to 0 and re-submits non-completed chunks.
    func retryDeferredUploads() {
        stateLock.lock()
        retryDeferredCalled = true
        retryAttempts.removeAll()
        stateLock.unlock()

        // Re-enqueue failed chunks in the in-memory queue
        queue.reEnqueueFailed()

        // Re-submit via tokenProvider if available
        guard let store = chunkStateStore else {
            // Fall back to retryFailedUploads for legacy mode
            retryFailedUploads()
            return
        }

        // Retry unregistered videos
        let unregistered = store.unregisteredVideos()
        for video in unregistered {
            Task { [weak self] in
                await self?.registerVideoAsync(clientVideoId: video.clientVideoId, wrappedVideoKey: video.wrappedVideoKey)
            }
        }

        // Re-submit pending chunks for registered videos
        let pendingChunks = store.allPendingChunks()
        for chunk in pendingChunks {
            let fileURL = store.chunkDirectory.appendingPathComponent(chunk.filePath)
            guard FileManager.default.fileExists(atPath: fileURL.path) else { continue }

            if let record = store.videoRecord(clientVideoId: chunk.videoId),
               record.isRegistered, let serverVideoId = record.serverVideoId {
                submitUploadTask(videoId: chunk.videoId, serverVideoId: serverVideoId, chunkIndex: chunk.chunkIndex, fileURL: fileURL)
            }
        }

        // Retry unsent wrapped keys for registered videos
        stateLock.lock()
        let keysSnapshot = pendingWrappedKeys
        stateLock.unlock()
        for (videoId, _) in keysSnapshot {
            if let record = store.videoRecord(clientVideoId: videoId),
               record.isRegistered, let serverVideoId = record.serverVideoId {
                Task { [weak self] in
                    guard let self = self, let tp = self.tokenProvider else { return }
                    guard let token = await self.fetchTokenWithTimeout(from: tp) else { return }
                    await self.uploadPendingWrappedKeys(clientVideoId: videoId, serverVideoId: serverVideoId, token: token)
                }
            }
        }

        // Check for completable videos
        let incompleteVideos = store.incompleteVideos()
        for video in incompleteVideos {
            checkAndCompleteVideo(clientVideoId: video.clientVideoId)
        }

        updateCounts()
    }

    /// Retry all failed uploads (legacy — for tests without tokenProvider).
    func retryFailedUploads() {
        queue.reEnqueueFailed()

        let items = queue.allItems.filter { item in
            item.status == .persisted
        }
        for item in items {
            let uploadVideoId = resolveUploadVideoId(clientVideoId: item.videoId)
            let uploadTask = ChunkUploadTask(
                videoId: uploadVideoId,
                chunkIndex: item.chunkIndex,
                tempFileURL: item.tempFileURL,
                baseURL: baseURL,
                accessToken: item.accessToken,
                deviceSigner: deviceSigner
            )
            let request = uploadTask.urlRequest
            let sessionTask = urlSession.uploadTask(with: request, fromFile: item.tempFileURL)
            stateLock.lock()
            taskMap[sessionTask.taskIdentifier] = (videoId: item.videoId, chunkIndex: item.chunkIndex)
            stateLock.unlock()
            queue.updateStatus(videoId: item.videoId, chunkIndex: item.chunkIndex, status: .uploading)
            sessionTask.resume()
        }

        updateCounts()
    }

    /// Compute retry delay with exponential backoff.
    /// Base delay: 1 second, multiplier: 2x per attempt.
    /// Max delay capped at 32 seconds for burst tier.
    func retryDelay(forAttempt attempt: Int) -> TimeInterval {
        let base: TimeInterval = 1.0
        let delay = base * pow(2.0, Double(attempt - 1))
        return min(delay, 32.0)
    }

    // MARK: - Test Simulation Methods

    /// Simulate a chunk upload completion (for testing).
    func simulateChunkCompleted(videoId: String, chunkIndex: Int) {
        queue.markCompleted(videoId: videoId, chunkIndex: chunkIndex)
        chunkStateStore?.updateStatus(videoId: videoId, chunkIndex: chunkIndex, newStatus: .completed)

        // Clean up temp file
        let tempURL = tempFilePathURL(videoId: videoId, chunkIndex: chunkIndex)
        try? FileManager.default.removeItem(at: tempURL)

        // Check video completion
        checkVideoCompletionByVideoId(videoId: videoId)

        updateCounts()
    }

    /// Simulate an upload response (for testing error handling).
    func simulateUploadResponse(videoId: String, chunkIndex: Int, statusCode: Int, error: Error?) {
        let retryKey = "\(videoId):\(chunkIndex)"

        if let error = error as? URLError {
            if error.code == .cancelled {
                queue.updateStatus(videoId: videoId, chunkIndex: chunkIndex, status: .cancelled)
            } else {
                // Network error: increment retry count
                stateLock.lock()
                let attempt = (retryAttempts[retryKey] ?? 0) + 1
                retryAttempts[retryKey] = attempt
                stateLock.unlock()

                let currentItem = queue.item(videoId: videoId, chunkIndex: chunkIndex)
                let newRetryCount = (currentItem?.retryCount ?? 0) + 1
                queue.markFailed(videoId: videoId, chunkIndex: chunkIndex, retryCount: newRetryCount)
            }
        } else if statusCode == 401 {
            // Auth failure: trigger token refresh and retry (NOT permanent failure)
            if tokenProvider != nil {
                Task { [weak self] in
                    await self?.handleAuthFailure(videoId: videoId, chunkIndex: chunkIndex)
                }
            } else {
                // Legacy mode: mark as failed (old behavior for tests without tokenProvider)
                queue.updateStatus(videoId: videoId, chunkIndex: chunkIndex, status: .failed(retryCount: 0))
            }
        } else if statusCode == 410 {
            // 410 Gone: terminal cleanup
            terminalCleanup(videoId: videoId)
        } else if statusCode == 404 {
            // 404: may be transient — defer, don't destroy evidence
            queue.markFailed(videoId: videoId, chunkIndex: chunkIndex, retryCount: Self.burstRetryLimit)
            chunkStateStore?.updateStatus(videoId: videoId, chunkIndex: chunkIndex, newStatus: .failed(retryCount: Self.burstRetryLimit))
        } else if statusCode >= 500 {
            // Server error: track attempts for burst retry (mirrors delegate path)
            stateLock.lock()
            let attempt = (retryAttempts[retryKey] ?? 0) + 1
            retryAttempts[retryKey] = attempt
            stateLock.unlock()

            queue.markFailed(videoId: videoId, chunkIndex: chunkIndex, retryCount: attempt)
            chunkStateStore?.updateStatus(videoId: videoId, chunkIndex: chunkIndex, newStatus: .failed(retryCount: attempt))
        } else if statusCode == 201 {
            simulateChunkCompleted(videoId: videoId, chunkIndex: chunkIndex)
        }

        updateCounts()
    }

    // MARK: - URLSessionTaskDelegate

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        stateLock.lock()
        let mapping = taskMap[task.taskIdentifier]
        stateLock.unlock()
        guard let mapping = mapping else { return }
        let videoId = mapping.videoId
        let chunkIndex = mapping.chunkIndex
        let retryKey = "\(videoId):\(chunkIndex)"

        if let error = error as? URLError {
            if error.code == .cancelled {
                queue.updateStatus(videoId: videoId, chunkIndex: chunkIndex, status: .cancelled)
            } else {
                stateLock.lock()
                let attempt = (retryAttempts[retryKey] ?? 0) + 1
                retryAttempts[retryKey] = attempt
                stateLock.unlock()

                queue.markFailed(videoId: videoId, chunkIndex: chunkIndex, retryCount: attempt)
                chunkStateStore?.updateStatus(videoId: videoId, chunkIndex: chunkIndex, newStatus: .failed(retryCount: attempt))

                if attempt < Self.burstRetryLimit {
                    // Burst tier: schedule retry with exponential backoff
                    let delay = retryDelay(forAttempt: attempt)
                    DispatchQueue.global().asyncAfter(deadline: .now() + delay) { [weak self] in
                        guard let self = self,
                              let item = self.queue.item(videoId: videoId, chunkIndex: chunkIndex),
                              case .failed = item.status else { return }
                        self.retryUpload(videoId: videoId, chunkIndex: chunkIndex)
                    }
                }
                // After burstRetryLimit: chunk stays failed, waits for external trigger
            }
        } else if let httpResponse = task.response as? HTTPURLResponse {
            if httpResponse.statusCode == 201 {
                queue.markCompleted(videoId: videoId, chunkIndex: chunkIndex)
                chunkStateStore?.updateStatus(videoId: videoId, chunkIndex: chunkIndex, newStatus: .completed)
                if let item = queue.item(videoId: videoId, chunkIndex: chunkIndex) {
                    try? FileManager.default.removeItem(at: item.tempFileURL)
                }
                // Reset retry counter on success
                stateLock.lock()
                retryAttempts.removeValue(forKey: retryKey)
                stateLock.unlock()

                checkVideoCompletionByVideoId(videoId: videoId)
            } else if httpResponse.statusCode == 401 {
                // 401: refresh token and retry (CRITICAL: do NOT permanently fail on auth)
                Task { [weak self] in
                    await self?.handleAuthFailure(videoId: videoId, chunkIndex: chunkIndex)
                }
            } else if httpResponse.statusCode == 410 {
                // 410 Gone: terminal — server explicitly deleted this video
                terminalCleanup(videoId: videoId)
            } else if httpResponse.statusCode == 404 {
                // 404 may be transient (registration race, routing) — defer, don't destroy evidence
                log.warning("404 for video \(videoId) chunk \(chunkIndex) — deferring to next trigger")
                queue.markFailed(videoId: videoId, chunkIndex: chunkIndex, retryCount: Self.burstRetryLimit)
                chunkStateStore?.updateStatus(videoId: videoId, chunkIndex: chunkIndex, newStatus: .failed(retryCount: Self.burstRetryLimit))
            } else {
                // Server error (5xx, etc.): track attempts and schedule burst retry
                stateLock.lock()
                let attempt = (retryAttempts[retryKey] ?? 0) + 1
                retryAttempts[retryKey] = attempt
                stateLock.unlock()

                queue.markFailed(videoId: videoId, chunkIndex: chunkIndex, retryCount: attempt)
                chunkStateStore?.updateStatus(videoId: videoId, chunkIndex: chunkIndex, newStatus: .failed(retryCount: attempt))

                if attempt < Self.burstRetryLimit {
                    let delay = retryDelay(forAttempt: attempt)
                    DispatchQueue.global().asyncAfter(deadline: .now() + delay) { [weak self] in
                        guard let self = self,
                              let item = self.queue.item(videoId: videoId, chunkIndex: chunkIndex),
                              case .failed = item.status else { return }
                        self.retryUpload(videoId: videoId, chunkIndex: chunkIndex)
                    }
                }
            }
        }

        stateLock.lock()
        taskMap.removeValue(forKey: task.taskIdentifier)
        stateLock.unlock()
        DispatchQueue.main.async { [weak self] in
            self?.updateCounts()
        }
    }

    // MARK: - URLSessionDelegate

    func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
        DispatchQueue.main.async { [weak self] in
            self?.updateCounts()
        }
    }

    // MARK: - Private: Token Fetch with Timeout

    /// Fetch a fresh token with a 5-second timeout.
    ///
    /// Races `getFreshToken()` against a 5-second deadline. If the fetch takes
    /// longer than 5 seconds or throws, falls back to the provider's cached token.
    /// Returns nil only when both the fetch and the cache miss — callers should
    /// bail out gracefully (leave for retry on next trigger).
    ///
    /// This prevents token fetch from blocking recording (M2 principle 1) and
    /// reduces the worst-case hang from 60s to 5s (M2 principle 3).
    func fetchTokenWithTimeout(from provider: TokenProviding) async -> String? {
        do {
            return try await withThrowingTaskGroup(of: String.self) { group in
                group.addTask {
                    try await provider.getFreshToken()
                }
                group.addTask {
                    try await Task.sleep(nanoseconds: 5_000_000_000)
                    throw CancellationError()
                }

                // The first task to complete wins
                let result = try await group.next()!
                // Cancel the remaining task (either the timeout or the fetch)
                group.cancelAll()
                return result
            }
        } catch {
            // Fetch threw or timed out — fall back to cached token
            log.warning("Token fetch failed or timed out, using cached token")
            return provider.getCachedToken()
        }
    }

    // MARK: - Private: Video Registration

    /// Async registration via videoService.createVideo().
    private func registerVideoAsync(clientVideoId: String, wrappedVideoKey: Data) async {
        guard let videoService = videoService else {
            log.warning("registerVideoAsync: no videoService configured")
            return
        }

        incrementCreateVideoCount()

        do {
            let token: String
            if let tp = tokenProvider {
                guard let fetched = await fetchTokenWithTimeout(from: tp) else {
                    log.warning("registerVideoAsync: token fetch timed out with no cached token — deferring registration")
                    return
                }
                token = fetched
            } else {
                log.warning("registerVideoAsync: no tokenProvider, using empty token")
                token = ""
            }

            let response = try await videoService.createVideo(
                clientId: clientVideoId,
                wrappedVideoKey: wrappedVideoKey,
                accessToken: token
            )

            // Update ChunkStateStore with server-assigned ID
            chunkStateStore?.updateServerVideoId(clientVideoId: clientVideoId, serverVideoId: response.videoId)
            log.info("Video registered: clientId=\(clientVideoId) serverVideoId=\(response.videoId)")

            // Flush queued chunks now that we have a serverVideoId
            flushQueuedChunks(clientVideoId: clientVideoId, serverVideoId: response.videoId)

            // Upload wrapped keys for contacts (non-blocking — failure doesn't stop chunk uploads)
            await uploadPendingWrappedKeys(clientVideoId: clientVideoId, serverVideoId: response.videoId, token: token)

            // Check if video can be completed
            checkAndCompleteVideo(clientVideoId: clientVideoId)
        } catch {
            log.error("Video registration failed for \(clientVideoId): \(error.localizedDescription)")
            // Leave isRegistered = false — will retry on next trigger
        }
    }

    /// Flush queued chunks for a newly registered video.
    private func flushQueuedChunks(clientVideoId: String, serverVideoId: String) {
        guard let store = chunkStateStore else { return }
        let chunks = store.chunksForVideo(clientVideoId)
        for chunk in chunks {
            if chunk.status != .completed {
                let fileURL = store.chunkDirectory.appendingPathComponent(chunk.filePath)
                guard FileManager.default.fileExists(atPath: fileURL.path) else { continue }
                submitUploadTask(videoId: clientVideoId, serverVideoId: serverVideoId, chunkIndex: chunk.chunkIndex, fileURL: fileURL)
            }
        }
    }

    /// Upload pending wrapped video keys for contacts after registration succeeds.
    ///
    /// Thread safety: reads pendingWrappedKeys under stateLock, then makes async API call
    /// without holding the lock. On success, removes keys under lock. On failure, keys
    /// remain for potential retry.
    private func uploadPendingWrappedKeys(clientVideoId: String, serverVideoId: String, token: String) async {
        // Read wrapped keys under lock (sync helper avoids NSLock in async context)
        let wrappedKeys: [(inboxId: String, wrappedKey: Data)]? = withLock(stateLock) {
            pendingWrappedKeys[clientVideoId]
        }

        guard let keys = wrappedKeys, !keys.isEmpty else { return }
        guard let contactsAPI = contactsAPIClient else {
            log.warning("uploadPendingWrappedKeys: no contactsAPIClient configured, skipping \(keys.count) keys")
            return
        }

        do {
            try await contactsAPI.uploadWrappedKeys(videoId: serverVideoId, shares: keys, accessToken: token)
            // Success — remove from in-memory and disk
            withLock(stateLock) {
                pendingWrappedKeys.removeValue(forKey: clientVideoId)
            }
            chunkStateStore?.removeWrappedKeys(clientVideoId: clientVideoId)
            log.info("Uploaded \(keys.count) wrapped keys for video \(clientVideoId) -> \(serverVideoId)")
        } catch {
            // Failure — keys remain in pendingWrappedKeys for retry. Don't block chunk uploads.
            log.error("Failed to upload wrapped keys for \(clientVideoId): \(error.localizedDescription, privacy: .public)")
        }
    }

    /// Submit an upload task for a chunk using tokenProvider for auth.
    ///
    /// If token fetch fails, the chunk is marked `.failed` at the burst retry limit
    /// and added to the deferred retry set, so it will be retried on the next trigger
    /// (network restored, app foreground, etc.) instead of being silently dropped.
    private func submitUploadTask(videoId: String, serverVideoId: String, chunkIndex: Int, fileURL: URL) {
        stateLock.lock()
        submittedUploadTasks.append((videoId: videoId, chunkIndex: chunkIndex))
        stateLock.unlock()

        Task { [weak self] in
            guard let self = self else { return }
            let token: String
            if let tp = self.tokenProvider {
                guard let fetched = await self.fetchTokenWithTimeout(from: tp) else {
                    log.error("submitUploadTask: token unavailable for \(videoId) chunk \(chunkIndex) — deferring to next trigger")
                    // Mark as failed at burst limit so chunk enters deferred tier (not silently lost)
                    self.queue.markFailed(videoId: videoId, chunkIndex: chunkIndex, retryCount: Self.burstRetryLimit)
                    self.chunkStateStore?.updateStatus(videoId: videoId, chunkIndex: chunkIndex, newStatus: .failed(retryCount: Self.burstRetryLimit))
                    self.updateCounts()
                    return
                }
                token = fetched
            } else {
                token = ""
            }

            let uploadTask = ChunkUploadTask(
                videoId: serverVideoId,
                chunkIndex: chunkIndex,
                tempFileURL: fileURL,
                baseURL: self.baseURL,
                accessToken: token,
                deviceSigner: self.deviceSigner
            )
            let request = uploadTask.urlRequest
            let sessionTask = self.urlSession.uploadTask(with: request, fromFile: fileURL)
            self.registerSessionTask(sessionTask, request: request, videoId: videoId, chunkIndex: chunkIndex)
            self.queue.updateStatus(videoId: videoId, chunkIndex: chunkIndex, status: .uploading)
            self.chunkStateStore?.updateStatus(videoId: videoId, chunkIndex: chunkIndex, newStatus: .uploading)
            sessionTask.resume()
        }
    }

    // MARK: - Private: Video Completion

    /// Check if a video can be completed and call completeVideo if ready.
    /// Uses completionInFlight set to prevent duplicate concurrent API calls.
    private func checkAndCompleteVideo(clientVideoId: String) {
        guard let store = chunkStateStore else {
            log.warning("checkComplete: no chunkStateStore for \(clientVideoId)")
            return
        }
        guard let record = store.videoRecord(clientVideoId: clientVideoId) else {
            log.warning("checkComplete: no record for \(clientVideoId)")
            return
        }
        guard let totalChunks = record.totalChunks else {
            log.debug("checkComplete: totalChunks not set for \(clientVideoId)")
            return
        }
        guard record.isRegistered, let serverVideoId = record.serverVideoId else {
            log.warning("checkComplete: not registered for \(clientVideoId)")
            return
        }

        let chunks = store.chunksForVideo(clientVideoId)
        let completedCount = chunks.filter { $0.status == .completed }.count
        log.info("checkComplete: \(clientVideoId) — \(completedCount)/\(totalChunks) chunks completed")

        if completedCount >= totalChunks {
            guard tryBeginCompletion(clientVideoId: clientVideoId) else { return }

            Task { [weak self] in
                await self?.callCompleteVideo(clientVideoId: clientVideoId, serverVideoId: serverVideoId, totalChunks: totalChunks)
                self?.endCompletion(clientVideoId: clientVideoId)
            }
        }
    }

    /// Check video completion by videoId (in-memory queue lookup for delegate callbacks).
    private func checkVideoCompletionByVideoId(videoId: String) {
        checkAndCompleteVideo(clientVideoId: videoId)
    }

    /// Call videoService.completeVideo and clean up on success.
    private func callCompleteVideo(clientVideoId: String, serverVideoId: String, totalChunks: Int) async {
        guard let videoService = videoService else { return }

        incrementCompleteVideoCount()

        do {
            let token: String
            if let tp = tokenProvider {
                guard let fetched = await fetchTokenWithTimeout(from: tp) else {
                    log.warning("callCompleteVideo: token unavailable for \(clientVideoId) — will retry on next trigger")
                    return
                }
                token = fetched
            } else {
                token = ""
            }

            try await videoService.completeVideo(
                videoId: serverVideoId,
                totalChunks: totalChunks,
                accessToken: token
            )

            log.info("Video completed: \(clientVideoId) (server: \(serverVideoId))")

            // Clean up
            chunkStateStore?.removeVideo(clientVideoId: clientVideoId)
            chunkStateStore?.removeAll(forVideoId: clientVideoId)
        } catch let error as VideoServiceError {
            if error == .videoNotFound {
                // 404: terminal — server deleted this video
                log.warning("completeVideo 404 for \(clientVideoId) — terminal cleanup")
                terminalCleanup(videoId: clientVideoId)
            } else {
                log.error("completeVideo failed for \(clientVideoId): \(error) — will retry on next trigger")
            }
        } catch {
            log.error("completeVideo failed for \(clientVideoId): \(error.localizedDescription) — will retry on next trigger")
        }
    }

    // MARK: - Private: Auth Failure Handling

    /// Handle 401 by refreshing token and retrying.
    ///
    /// CRITICAL: `videoId` here is the clientVideoId (from taskMap). The upload URL
    /// must use serverVideoId, so we look it up from ChunkStateStore. Using clientVideoId
    /// would hit a 404 (server only knows serverVideoId), triggering terminal cleanup
    /// and deleting evidence.
    private func handleAuthFailure(videoId: String, chunkIndex: Int) async {
        guard let tp = tokenProvider else {
            queue.updateStatus(videoId: videoId, chunkIndex: chunkIndex, status: .failed(retryCount: 0))
            return
        }

        incrementTokenRefreshCount()

        do {
            let freshToken = try await tp.getFreshToken(forceRefresh: true)
            guard let item = queue.item(videoId: videoId, chunkIndex: chunkIndex) else { return }

            // Look up serverVideoId — clientVideoId in the URL would 404 and destroy evidence
            guard let record = chunkStateStore?.videoRecord(clientVideoId: videoId),
                  let serverVideoId = record.serverVideoId else {
                log.error("handleAuthFailure: no serverVideoId for \(videoId) — deferring to next trigger")
                queue.markFailed(videoId: videoId, chunkIndex: chunkIndex, retryCount: Self.burstRetryLimit)
                chunkStateStore?.updateStatus(videoId: videoId, chunkIndex: chunkIndex, newStatus: .failed(retryCount: Self.burstRetryLimit))
                return
            }

            let uploadTask = ChunkUploadTask(
                videoId: serverVideoId,
                chunkIndex: chunkIndex,
                tempFileURL: item.tempFileURL,
                baseURL: baseURL,
                accessToken: freshToken,
                deviceSigner: deviceSigner
            )
            let request = uploadTask.urlRequest
            let sessionTask = urlSession.uploadTask(with: request, fromFile: item.tempFileURL)
            registerSessionTask(sessionTask, request: request, videoId: videoId, chunkIndex: chunkIndex)
            queue.updateStatus(videoId: videoId, chunkIndex: chunkIndex, status: .uploading)
            sessionTask.resume()
        } catch {
            // Token refresh failed — move to deferred tier
            log.error("Token refresh failed for \(videoId) chunk \(chunkIndex): \(error.localizedDescription)")
            queue.markFailed(videoId: videoId, chunkIndex: chunkIndex, retryCount: Self.burstRetryLimit)
            chunkStateStore?.updateStatus(videoId: videoId, chunkIndex: chunkIndex, newStatus: .failed(retryCount: Self.burstRetryLimit))
        }
    }

    // MARK: - Private: Terminal Cleanup

    /// Clean up a video and its chunks after terminal failure (410 Gone only).
    private func terminalCleanup(videoId: String) {
        log.warning("Terminal failure for video \(videoId) — cleaning up")

        // Clean up in-memory queue
        queue.cancelAll(forVideoId: videoId)

        // Clean up persistent state
        chunkStateStore?.removeVideo(clientVideoId: videoId)
        chunkStateStore?.removeAll(forVideoId: videoId)

        updateCounts()
    }

    // MARK: - Private: Retry

    private func retryUpload(videoId: String, chunkIndex: Int) {
        guard let item = queue.item(videoId: videoId, chunkIndex: chunkIndex) else { return }

        queue.updateStatus(videoId: videoId, chunkIndex: chunkIndex, status: .uploading)

        // Use tokenProvider if available
        if tokenProvider != nil {
            if let store = chunkStateStore,
               let record = store.videoRecord(clientVideoId: videoId),
               record.isRegistered, let serverVideoId = record.serverVideoId {
                submitUploadTask(videoId: videoId, serverVideoId: serverVideoId, chunkIndex: chunkIndex, fileURL: item.tempFileURL)
            }
            return
        }

        // Legacy mode: use stored accessToken.
        let uploadVideoId = resolveUploadVideoId(clientVideoId: videoId)
        let uploadTask = ChunkUploadTask(
            videoId: uploadVideoId,
            chunkIndex: chunkIndex,
            tempFileURL: item.tempFileURL,
            baseURL: baseURL,
            accessToken: item.accessToken,
            deviceSigner: deviceSigner
        )
        let request = uploadTask.urlRequest
        let sessionTask = urlSession.uploadTask(with: request, fromFile: item.tempFileURL)
        stateLock.lock()
        taskMap[sessionTask.taskIdentifier] = (videoId: videoId, chunkIndex: chunkIndex)
        stateLock.unlock()
        sessionTask.resume()
    }

    // MARK: - Private Helpers

    /// Resolve the server-side video ID for uploads. Falls back to clientVideoId
    /// for legacy tests that operate without ChunkStateStore.
    private func resolveUploadVideoId(clientVideoId: String) -> String {
        if let store = chunkStateStore,
           let record = store.videoRecord(clientVideoId: clientVideoId),
           let serverVideoId = record.serverVideoId {
            return serverVideoId
        }
        return clientVideoId
    }

    private func tempFilePathURL(videoId: String, chunkIndex: Int) -> URL {
        tempDirectory.appendingPathComponent("\(videoId)_chunk_\(chunkIndex).enc")
    }

    private func updateCounts() {
        if Thread.isMainThread {
            performUpdateCounts()
        } else {
            // Coalesce rapid-fire updates: skip if one is already scheduled
            stateLock.lock()
            if _updateCountsScheduled {
                stateLock.unlock()
                return
            }
            _updateCountsScheduled = true
            stateLock.unlock()

            DispatchQueue.main.async { [weak self] in
                guard let self = self else { return }
                self.stateLock.lock()
                self._updateCountsScheduled = false
                self.stateLock.unlock()
                self.performUpdateCounts()
            }
        }
    }

    private func performUpdateCounts() {
        let allItems = queue.allItems
        let newPending = allItems.filter { $0.status == .pending || $0.status == .persisted }.count
        let newUploading = allItems.filter { $0.status == .uploading }.count
        let newCompleted = allItems.filter { $0.status == .completed }.count
        let total = allItems.count

        pendingCount = newPending
        uploadingCount = newUploading
        completedCount = newCompleted
        totalProgress = total > 0 ? Double(newCompleted) / Double(total) : 0.0
    }

    /// Cancel all pending upload tasks and invalidate the URL session.
    /// Call before deleting chunk files in tests to prevent NSInvalidArgumentException.
    func invalidateAndCancel() {
        urlSession.invalidateAndCancel()
    }
}
