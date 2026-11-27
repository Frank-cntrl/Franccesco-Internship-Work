import Foundation
import os.log

private let log = Logger(subsystem: "witness.video", category: "ChunkStateStore")

// MARK: - Chunk State Model

/// Persistent state for a single chunk in the upload pipeline.
///
/// Stored as part of a JSON file in Documents/witness_uploads/.
/// Codable for atomic JSON serialization.
struct ChunkState: Codable, Equatable {
    let videoId: String
    let chunkIndex: Int
    let filePath: String       // Relative to chunkDirectory
    var status: ChunkPersistStatus
    let createdAt: Date
    var wrappedVideoKey: Data? // Stored with chunk 0 for completeVideo() call
}

/// Persistence-layer status for chunks. Separate from ChunkUploadStatus
/// (which is in-memory queue state) to keep the on-disk format simple and Codable.
enum ChunkPersistStatus: Codable, Equatable {
    case pending
    case uploading
    case completed
    case failed(retryCount: Int)
}

// MARK: - Video Record Model

/// Persistent state for a video in the upload pipeline.
///
/// Tracks the full video lifecycle: creation → registration → upload → completion.
/// Stored alongside ChunkState in the same JSON file via PersistentUploadState.
struct VideoRecord: Codable, Equatable {
    let clientVideoId: String
    var serverVideoId: String?
    let wrappedVideoKey: Data
    var totalChunks: Int?
    var isRegistered: Bool
    let createdAt: Date
}

// MARK: - Wrapped Key Record Model

/// A single contact-wrapped video key, persisted alongside the video record.
///
/// When recording starts with contacts, the video key is wrapped for each
/// contact's X25519 public key. These must survive app kill between
/// recording start and upload completion.
struct WrappedKeyRecord: Codable, Equatable {
    let inboxId: String
    let wrappedKey: Data  // Base64-encoded in JSON via Codable's Data handling
}

// MARK: - Persistent Upload State (wrapper for JSON file)

/// Top-level structure for chunk_state.json.
/// Wraps both chunk state (keyed by "videoId:chunkIndex") and video records.
struct PersistentUploadState: Codable {
    var chunks: [String: ChunkState]
    var videos: [VideoRecord]
    /// Contact-wrapped video keys keyed by clientVideoId.
    /// Persisted at recording start, cleared after successful upload to server.
    var wrappedKeys: [String: [WrappedKeyRecord]]?
}

// MARK: - Chunk State Store

/// Crash-safe chunk state persistence using atomic JSON writes.
///
/// Design:
/// - All state is serialized to a single JSON file
/// - Writes use `Data.write(to:options:.atomic)` which does temp→fsync→rename
/// - Reads decode the full file on each access (file is small, ~100 chunks max)
/// - Documents directory survives force-quit and app updates
/// - NSFileProtectionComplete encrypts at rest when device locked
///
/// Thread safety: All public methods are synchronized via NSLock.
/// Safe to call from any thread (main actor, URLSession delegate queue, etc).
final class ChunkStateStore {

    // MARK: - Paths

    /// Directory for chunk files and state JSON.
    let chunkDirectory: URL

    /// Path to the state JSON file.
    private let stateFileURL: URL

    /// Protects load/mutate/save operations from concurrent access.
    private let lock = NSLock()

    /// Cached in-memory state — loaded once from disk, updated on every write.
    /// Eliminates redundant disk reads and JSON decodes during recording hot path.
    private var cachedState: PersistentUploadState?

    // MARK: - Init

    /// Initialize with default Documents/witness_uploads/ directory.
    init() {
        let documentsDir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first!
        let dir = documentsDir.appendingPathComponent("witness_uploads", isDirectory: true)
        self.chunkDirectory = dir
        self.stateFileURL = dir.appendingPathComponent("chunk_state.json")
        ensureDirectory()
    }

    /// Initialize with a custom directory (for testing).
    init(directory: URL) {
        self.chunkDirectory = directory
        self.stateFileURL = directory.appendingPathComponent("chunk_state.json")
        ensureDirectory()
    }

    // MARK: - Chunk Public API

    /// Track a new chunk in the state store.
    func trackChunk(videoId: String, chunkIndex: Int, filePath: String, status: ChunkPersistStatus, wrappedVideoKey: Data? = nil) {
        lock.lock()
        defer { lock.unlock() }
        var state = _loadState()
        let chunk = ChunkState(
            videoId: videoId,
            chunkIndex: chunkIndex,
            filePath: filePath,
            status: status,
            createdAt: Date(),
            wrappedVideoKey: wrappedVideoKey
        )
        let key = stateKey(videoId: videoId, chunkIndex: chunkIndex)
        state.chunks[key] = chunk
        _saveState(state)
    }

    /// Update the status of a tracked chunk.
    func updateStatus(videoId: String, chunkIndex: Int, newStatus: ChunkPersistStatus) {
        lock.lock()
        defer { lock.unlock() }
        var state = _loadState()
        let key = stateKey(videoId: videoId, chunkIndex: chunkIndex)
        if var chunk = state.chunks[key] {
            chunk.status = newStatus
            state.chunks[key] = chunk
            _saveState(state)
        }
    }

    /// Remove a chunk from the state store.
    func removeChunk(videoId: String, chunkIndex: Int) {
        lock.lock()
        defer { lock.unlock() }
        var state = _loadState()
        let key = stateKey(videoId: videoId, chunkIndex: chunkIndex)
        state.chunks.removeValue(forKey: key)
        _saveState(state)
    }

    /// Get all chunks for a specific video.
    func chunksForVideo(_ videoId: String) -> [ChunkState] {
        lock.lock()
        defer { lock.unlock() }
        return _loadState().chunks.values.filter { $0.videoId == videoId }.sorted { $0.chunkIndex < $1.chunkIndex }
    }

    /// Get all pending or failed chunks across all videos (for resume on relaunch).
    func allPendingChunks() -> [ChunkState] {
        lock.lock()
        defer { lock.unlock() }
        return _loadState().chunks.values.filter { chunk in
            switch chunk.status {
            case .pending, .uploading, .failed:
                return true
            case .completed:
                return false
            }
        }.sorted { $0.createdAt < $1.createdAt }
    }

    /// Remove all chunks for a video.
    func removeAll(forVideoId videoId: String) {
        lock.lock()
        defer { lock.unlock() }
        var state = _loadState()
        let keysToRemove = state.chunks.keys.filter { state.chunks[$0]?.videoId == videoId }
        for key in keysToRemove {
            state.chunks.removeValue(forKey: key)
        }
        _saveState(state)
    }

    /// Load all chunk state from disk.
    func load() -> [String: ChunkState] {
        lock.lock()
        defer { lock.unlock() }
        return _loadState().chunks
    }

    // MARK: - Video Public API

    /// Track a new video in the state store.
    /// Idempotent: duplicate clientVideoId is silently ignored (prevents double-tracking
    /// when startVideo is called again during retry).
    func trackVideo(clientVideoId: String, wrappedVideoKey: Data) {
        lock.lock()
        defer { lock.unlock() }
        var state = _loadState()

        // Deduplicate: skip if clientVideoId already tracked
        guard !state.videos.contains(where: { $0.clientVideoId == clientVideoId }) else {
            return
        }

        let record = VideoRecord(
            clientVideoId: clientVideoId,
            serverVideoId: nil,
            wrappedVideoKey: wrappedVideoKey,
            totalChunks: nil,
            isRegistered: false,
            createdAt: Date()
        )
        state.videos.append(record)
        _saveState(state)
    }

    /// Set serverVideoId and mark as registered after POST /videos succeeds.
    func updateServerVideoId(clientVideoId: String, serverVideoId: String) {
        lock.lock()
        defer { lock.unlock() }
        var state = _loadState()
        if let idx = state.videos.firstIndex(where: { $0.clientVideoId == clientVideoId }) {
            state.videos[idx].serverVideoId = serverVideoId
            state.videos[idx].isRegistered = true
            _saveState(state)
        }
    }

    /// Set totalChunks when recording stops.
    func setTotalChunks(clientVideoId: String, totalChunks: Int) {
        lock.lock()
        defer { lock.unlock() }
        var state = _loadState()
        if let idx = state.videos.firstIndex(where: { $0.clientVideoId == clientVideoId }) {
            state.videos[idx].totalChunks = totalChunks
            _saveState(state)
        }
    }

    /// Get a single video record by client ID.
    func videoRecord(clientVideoId: String) -> VideoRecord? {
        lock.lock()
        defer { lock.unlock() }
        return _loadState().videos.first { $0.clientVideoId == clientVideoId }
    }

    /// Get all videos with isRegistered == false.
    func unregisteredVideos() -> [VideoRecord] {
        lock.lock()
        defer { lock.unlock() }
        return _loadState().videos.filter { !$0.isRegistered }
    }

    /// Get videos with totalChunks set that have not been removed.
    func incompleteVideos() -> [VideoRecord] {
        lock.lock()
        defer { lock.unlock() }
        return _loadState().videos.filter { $0.totalChunks != nil }
    }

    /// Remove a video record after successful completion.
    func removeVideo(clientVideoId: String) {
        lock.lock()
        defer { lock.unlock() }
        var state = _loadState()
        state.videos.removeAll { $0.clientVideoId == clientVideoId }
        _saveState(state)
    }

    // MARK: - Wrapped Keys Public API

    /// Persist contact-wrapped video keys for a video.
    /// Called at recording start so keys survive app kill.
    func trackWrappedKeys(clientVideoId: String, keys: [WrappedKeyRecord]) {
        lock.lock()
        defer { lock.unlock() }
        var state = _loadState()
        if state.wrappedKeys == nil {
            state.wrappedKeys = [:]
        }
        state.wrappedKeys?[clientVideoId] = keys
        _saveState(state)
    }

    /// Load persisted wrapped keys for a video.
    func wrappedKeys(clientVideoId: String) -> [WrappedKeyRecord]? {
        lock.lock()
        defer { lock.unlock() }
        return _loadState().wrappedKeys?[clientVideoId]
    }

    /// Remove wrapped keys after successful upload to server.
    func removeWrappedKeys(clientVideoId: String) {
        lock.lock()
        defer { lock.unlock() }
        var state = _loadState()
        state.wrappedKeys?[clientVideoId] = nil
        _saveState(state)
    }

    /// Get all video IDs that have persisted wrapped keys (for resume).
    func allWrappedKeyVideoIds() -> [String] {
        lock.lock()
        defer { lock.unlock() }
        return Array(_loadState().wrappedKeys?.keys ?? [:].keys)
    }

    // MARK: - Private (non-locking)

    /// Non-locking load — caller must hold lock.
    /// Returns cached state if available; otherwise reads from disk once.
    /// Tries new PersistentUploadState format first, falls back to old [String: ChunkState] format.
    private func _loadState() -> PersistentUploadState {
        if let cached = cachedState {
            return cached
        }

        guard FileManager.default.fileExists(atPath: stateFileURL.path) else {
            let empty = PersistentUploadState(chunks: [:], videos: [])
            cachedState = empty
            return empty
        }
        do {
            let data = try Data(contentsOf: stateFileURL)
            let decoder = JSONDecoder()
            decoder.dateDecodingStrategy = .secondsSince1970

            // Try new format first
            if let state = try? decoder.decode(PersistentUploadState.self, from: data) {
                cachedState = state
                return state
            }

            // Fall back to old format: flat [String: ChunkState] dictionary
            let oldChunks = try decoder.decode([String: ChunkState].self, from: data)
            let state = PersistentUploadState(chunks: oldChunks, videos: [])
            cachedState = state
            return state
        } catch {
            log.error("Failed to load state: \(error.localizedDescription)")
            let empty = PersistentUploadState(chunks: [:], videos: [])
            cachedState = empty
            return empty
        }
    }

    /// Non-locking save — caller must hold lock.
    /// Updates in-memory cache and persists to disk atomically.
    private func _saveState(_ state: PersistentUploadState) {
        do {
            let encoder = JSONEncoder()
            encoder.dateEncodingStrategy = .secondsSince1970
            let data = try encoder.encode(state)
            try data.write(to: stateFileURL, options: [.atomic])
            cachedState = state
        } catch {
            log.error("Failed to save state: \(error.localizedDescription)")
            cachedState = nil  // Invalidate cache; next read will reload from disk
        }
    }

    private func stateKey(videoId: String, chunkIndex: Int) -> String {
        "\(videoId):\(chunkIndex)"
    }

    private func ensureDirectory() {
        do {
            try FileManager.default.createDirectory(at: chunkDirectory, withIntermediateDirectories: true)
            // Set file protection on the directory — new files inherit this protection class.
            // completeUntilFirstUserAuthentication: encrypted at rest before first unlock,
            // accessible in background after first unlock. Must NOT use .complete —
            // background URLSession delegate callbacks need read/write access while locked.
            try FileManager.default.setAttributes(
                [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication],
                ofItemAtPath: chunkDirectory.path
            )
        } catch {
            log.error("Failed to create chunk directory: \(error.localizedDescription)")
        }
    }
}
