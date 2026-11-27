import Foundation

/// Manages the ordering and persistence of chunk upload work items.
///
/// Provides FIFO ordering, status tracking, and mark-complete/mark-failed operations.
/// Thread safety: All public methods are synchronized via NSLock.
/// Safe to call from any thread (main actor, URLSession delegate queue, etc).
final class UploadQueue {

    // MARK: - Storage

    /// All items tracked by the queue, keyed by "videoId:chunkIndex".
    private var items: [String: ChunkUploadItem] = [:]

    /// FIFO ordering: keys in insertion order.
    private var orderedKeys: [String] = []

    /// Protects items and orderedKeys from concurrent access.
    private let lock = NSLock()

    // MARK: - Key Generation

    private func key(videoId: String, chunkIndex: Int) -> String {
        "\(videoId):\(chunkIndex)"
    }

    // MARK: - Operations

    /// Add a chunk to the upload queue.
    func enqueue(item: ChunkUploadItem) {
        lock.lock()
        defer { lock.unlock() }
        let k = key(videoId: item.videoId, chunkIndex: item.chunkIndex)
        items[k] = item
        if !orderedKeys.contains(k) {
            orderedKeys.append(k)
        }
    }

    /// Get the next chunk ready for upload (FIFO order).
    /// Returns nil if no pending/persisted items are available.
    func dequeue() -> ChunkUploadItem? {
        lock.lock()
        defer { lock.unlock() }
        guard let index = orderedKeys.firstIndex(where: { key in
            guard let item = items[key] else { return false }
            return item.status == .persisted || item.status == .pending
        }) else {
            return nil
        }

        let k = orderedKeys[index]
        orderedKeys.remove(at: index)
        // Mark as uploading before returning
        if var mutableItem = items[k] {
            mutableItem.status = .uploading
            items[k] = mutableItem
            return mutableItem
        }
        return items[k]
    }

    /// Mark a chunk as completed.
    func markCompleted(videoId: String, chunkIndex: Int) {
        lock.lock()
        defer { lock.unlock() }
        let k = key(videoId: videoId, chunkIndex: chunkIndex)
        if var item = items[k] {
            item.status = .completed
            items[k] = item
        }
        // Remove from ordered keys so it won't be dequeued
        orderedKeys.removeAll { $0 == k }
    }

    /// Mark a chunk as failed with updated retry count.
    func markFailed(videoId: String, chunkIndex: Int, retryCount: Int) {
        lock.lock()
        defer { lock.unlock() }
        let k = key(videoId: videoId, chunkIndex: chunkIndex)
        if var item = items[k] {
            item.status = .failed(retryCount: retryCount)
            item.retryCount = retryCount
            items[k] = item
        }
    }

    /// Get all items in the queue (including completed/failed).
    var allItems: [ChunkUploadItem] {
        lock.lock()
        defer { lock.unlock() }
        return Array(items.values)
    }

    /// Number of pending/persisted items ready for upload.
    var count: Int {
        lock.lock()
        defer { lock.unlock() }
        return orderedKeys.count
    }

    /// Get items for a specific video.
    func items(forVideoId videoId: String) -> [Int: ChunkUploadItem] {
        lock.lock()
        defer { lock.unlock() }
        return items.values
            .filter { $0.videoId == videoId }
            .reduce(into: [:]) { result, item in result[item.chunkIndex] = item }
    }

    /// Get a specific item.
    func item(videoId: String, chunkIndex: Int) -> ChunkUploadItem? {
        lock.lock()
        defer { lock.unlock() }
        return items[key(videoId: videoId, chunkIndex: chunkIndex)]
    }

    /// Update item status.
    func updateStatus(videoId: String, chunkIndex: Int, status: ChunkUploadStatus) {
        lock.lock()
        defer { lock.unlock() }
        let k = key(videoId: videoId, chunkIndex: chunkIndex)
        if var item = items[k] {
            item.status = status
            items[k] = item
        }
    }

    /// Re-enqueue failed items for retry.
    func reEnqueueFailed() {
        lock.lock()
        defer { lock.unlock() }
        for (k, var item) in items {
            if case .failed = item.status {
                item.status = .persisted
                items[k] = item
                if !orderedKeys.contains(k) {
                    orderedKeys.append(k)
                }
            }
        }
    }

    /// Cancel all items for a video.
    func cancelAll(forVideoId videoId: String) {
        lock.lock()
        defer { lock.unlock() }
        for (k, var item) in items where item.videoId == videoId {
            item.status = .cancelled
            items[k] = item
            orderedKeys.removeAll { $0 == k }
        }
    }
}
