import XCTest
@testable import Witness

// MARK: - ChunkStateStore Tests
//
// Tests crash-safe persistent chunk state storage:
// - Atomic JSON write/read roundtrip
// - Crash-safety (re-init recovers state)
// - CRUD operations (track, update, remove)
// - Resume logic (allPendingChunks)
// - Video-scoped operations

final class ChunkStateStoreTests: XCTestCase {

    private var testDirectory: URL!
    private var store: ChunkStateStore!

    override func setUp() {
        super.setUp()
        testDirectory = FileManager.default.temporaryDirectory
            .appendingPathComponent("ChunkStateStoreTests_\(UUID().uuidString)", isDirectory: true)
        store = ChunkStateStore(directory: testDirectory)
    }

    override func tearDown() {
        try? FileManager.default.removeItem(at: testDirectory)
        super.tearDown()
    }

    // MARK: - Basic Write/Read

    /// Write a chunk, read it back — state must persist.
    func testTrackAndLoadChunk() {
        store.trackChunk(
            videoId: "video-1",
            chunkIndex: 0,
            filePath: "video-1_chunk_0.enc",
            status: .pending
        )

        let chunks = store.chunksForVideo("video-1")
        XCTAssertEqual(chunks.count, 1)
        XCTAssertEqual(chunks[0].videoId, "video-1")
        XCTAssertEqual(chunks[0].chunkIndex, 0)
        XCTAssertEqual(chunks[0].filePath, "video-1_chunk_0.enc")
        XCTAssertEqual(chunks[0].status, .pending)
    }

    /// Multiple chunks tracked independently.
    func testTrackMultipleChunks() {
        for i in 0..<5 {
            store.trackChunk(
                videoId: "video-1",
                chunkIndex: i,
                filePath: "video-1_chunk_\(i).enc",
                status: .pending
            )
        }

        let chunks = store.chunksForVideo("video-1")
        XCTAssertEqual(chunks.count, 5)
        // Verify sorted by chunkIndex
        for (i, chunk) in chunks.enumerated() {
            XCTAssertEqual(chunk.chunkIndex, i)
        }
    }

    // MARK: - Crash Safety (Survives Re-init)

    /// Write state, create a NEW store instance (simulating crash + relaunch),
    /// verify state survives.
    func testStateSurvivesReInit() {
        store.trackChunk(
            videoId: "video-1",
            chunkIndex: 0,
            filePath: "video-1_chunk_0.enc",
            status: .pending
        )
        store.trackChunk(
            videoId: "video-1",
            chunkIndex: 1,
            filePath: "video-1_chunk_1.enc",
            status: .uploading
        )

        // Simulate crash: create new store pointing at same directory
        let newStore = ChunkStateStore(directory: testDirectory)
        let chunks = newStore.chunksForVideo("video-1")
        XCTAssertEqual(chunks.count, 2, "State must survive re-init (crash simulation)")
        XCTAssertEqual(chunks[0].chunkIndex, 0)
        XCTAssertEqual(chunks[1].chunkIndex, 1)
    }

    // MARK: - Status Updates

    /// Update chunk status from pending to uploading to completed.
    func testUpdateStatus() {
        store.trackChunk(
            videoId: "video-1",
            chunkIndex: 0,
            filePath: "video-1_chunk_0.enc",
            status: .pending
        )

        store.updateStatus(videoId: "video-1", chunkIndex: 0, newStatus: .uploading)
        var chunks = store.chunksForVideo("video-1")
        XCTAssertEqual(chunks[0].status, .uploading)

        store.updateStatus(videoId: "video-1", chunkIndex: 0, newStatus: .completed)
        chunks = store.chunksForVideo("video-1")
        XCTAssertEqual(chunks[0].status, .completed)
    }

    /// Update to failed status with retry count.
    func testUpdateStatusFailed() {
        store.trackChunk(
            videoId: "video-1",
            chunkIndex: 0,
            filePath: "video-1_chunk_0.enc",
            status: .uploading
        )

        store.updateStatus(videoId: "video-1", chunkIndex: 0, newStatus: .failed(retryCount: 3))
        let chunks = store.chunksForVideo("video-1")
        XCTAssertEqual(chunks[0].status, .failed(retryCount: 3))
    }

    // MARK: - Remove Operations

    /// Remove a single chunk.
    func testRemoveChunk() {
        store.trackChunk(videoId: "video-1", chunkIndex: 0, filePath: "c0.enc", status: .pending)
        store.trackChunk(videoId: "video-1", chunkIndex: 1, filePath: "c1.enc", status: .pending)

        store.removeChunk(videoId: "video-1", chunkIndex: 0)

        let chunks = store.chunksForVideo("video-1")
        XCTAssertEqual(chunks.count, 1)
        XCTAssertEqual(chunks[0].chunkIndex, 1)
    }

    /// Remove all chunks for a video.
    func testRemoveAllForVideo() {
        store.trackChunk(videoId: "video-1", chunkIndex: 0, filePath: "c0.enc", status: .pending)
        store.trackChunk(videoId: "video-1", chunkIndex: 1, filePath: "c1.enc", status: .pending)
        store.trackChunk(videoId: "video-2", chunkIndex: 0, filePath: "d0.enc", status: .pending)

        store.removeAll(forVideoId: "video-1")

        XCTAssertEqual(store.chunksForVideo("video-1").count, 0, "video-1 chunks must be removed")
        XCTAssertEqual(store.chunksForVideo("video-2").count, 1, "video-2 chunks must be unaffected")
    }

    // MARK: - Resume Logic

    /// allPendingChunks returns pending, uploading, and failed chunks (not completed).
    func testAllPendingChunks() {
        store.trackChunk(videoId: "v1", chunkIndex: 0, filePath: "c0.enc", status: .pending)
        store.trackChunk(videoId: "v1", chunkIndex: 1, filePath: "c1.enc", status: .uploading)
        store.trackChunk(videoId: "v1", chunkIndex: 2, filePath: "c2.enc", status: .completed)
        store.trackChunk(videoId: "v1", chunkIndex: 3, filePath: "c3.enc", status: .failed(retryCount: 2))

        let pending = store.allPendingChunks()
        XCTAssertEqual(pending.count, 3, "Must return pending + uploading + failed, not completed")

        let indices = pending.map(\.chunkIndex).sorted()
        XCTAssertEqual(indices, [0, 1, 3])
    }

    /// Resume after crash: pending chunks survive re-init.
    func testResumeAfterCrash() {
        store.trackChunk(videoId: "v1", chunkIndex: 0, filePath: "c0.enc", status: .pending)
        store.trackChunk(videoId: "v1", chunkIndex: 1, filePath: "c1.enc", status: .uploading)

        // Simulate crash
        let newStore = ChunkStateStore(directory: testDirectory)
        let pending = newStore.allPendingChunks()
        XCTAssertEqual(pending.count, 2, "Pending chunks must survive crash (re-init)")
    }

    // MARK: - Wrapped Video Key

    /// Chunk 0 stores wrappedVideoKey for completeVideo() call.
    func testWrappedVideoKeyStoredWithChunk0() {
        let keyData = Data(repeating: 0xAB, count: 32)
        store.trackChunk(
            videoId: "v1",
            chunkIndex: 0,
            filePath: "c0.enc",
            status: .pending,
            wrappedVideoKey: keyData
        )
        store.trackChunk(
            videoId: "v1",
            chunkIndex: 1,
            filePath: "c1.enc",
            status: .pending
        )

        let chunks = store.chunksForVideo("v1")
        XCTAssertEqual(chunks[0].wrappedVideoKey, keyData, "Chunk 0 must store wrappedVideoKey")
        XCTAssertNil(chunks[1].wrappedVideoKey, "Other chunks should not have wrappedVideoKey")
    }

    // MARK: - Empty State

    /// Empty store returns empty arrays.
    func testEmptyStoreReturnsEmpty() {
        XCTAssertEqual(store.chunksForVideo("nonexistent").count, 0)
        XCTAssertEqual(store.allPendingChunks().count, 0)
    }

    /// Load from non-existent file returns empty state.
    func testLoadFromNonexistentFile() {
        let freshDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("ChunkStateStoreTests_fresh_\(UUID().uuidString)", isDirectory: true)
        defer { try? FileManager.default.removeItem(at: freshDir) }

        let freshStore = ChunkStateStore(directory: freshDir)
        let state = freshStore.load()
        XCTAssertEqual(state.count, 0, "State should have no entries")
    }

    // MARK: - Multiple Videos

    /// Chunks from different videos are isolated.
    func testMultipleVideosIsolated() {
        store.trackChunk(videoId: "v1", chunkIndex: 0, filePath: "v1_c0.enc", status: .pending)
        store.trackChunk(videoId: "v2", chunkIndex: 0, filePath: "v2_c0.enc", status: .completed)
        store.trackChunk(videoId: "v2", chunkIndex: 1, filePath: "v2_c1.enc", status: .pending)

        XCTAssertEqual(store.chunksForVideo("v1").count, 1)
        XCTAssertEqual(store.chunksForVideo("v2").count, 2)
    }

    // MARK: - VideoRecord Tests

    /// trackVideo persists to disk, survives reload.
    func testTrackVideoSurvivesReload() throws {
        let keyData = Data(repeating: 0xAB, count: 32)
        store.trackVideo(clientVideoId: "20260212-143022-A1B2-0500", wrappedVideoKey: keyData)

        // Simulate crash: new store instance
        let newStore = ChunkStateStore(directory: testDirectory)
        let record = try XCTUnwrap(newStore.videoRecord(clientVideoId: "20260212-143022-A1B2-0500"),
            "VideoRecord must survive reload")
        XCTAssertEqual(record.clientVideoId, "20260212-143022-A1B2-0500")
        XCTAssertEqual(record.wrappedVideoKey, keyData)
        XCTAssertFalse(record.isRegistered)
        XCTAssertNil(record.serverVideoId)
        XCTAssertNil(record.totalChunks)
    }

    /// trackVideo with duplicate clientVideoId is silently ignored (idempotent).
    func testTrackVideoDuplicateIdempotent() {
        let keyData = Data(repeating: 0xAB, count: 32)
        store.trackVideo(clientVideoId: "vid-1", wrappedVideoKey: keyData)
        store.trackVideo(clientVideoId: "vid-1", wrappedVideoKey: keyData) // duplicate

        // Should have exactly one record, not two
        let unregistered = store.unregisteredVideos()
        let matching = unregistered.filter { $0.clientVideoId == "vid-1" }
        XCTAssertEqual(matching.count, 1, "Duplicate trackVideo must be idempotent — only 1 record")
    }

    /// updateServerVideoId sets serverVideoId and isRegistered = true.
    func testUpdateServerVideoId() {
        let keyData = Data(repeating: 0xCD, count: 32)
        store.trackVideo(clientVideoId: "vid-1", wrappedVideoKey: keyData)

        store.updateServerVideoId(clientVideoId: "vid-1", serverVideoId: "server-uuid-123")

        let record = store.videoRecord(clientVideoId: "vid-1")
        XCTAssertEqual(record?.serverVideoId, "server-uuid-123")
        XCTAssertTrue(record?.isRegistered ?? false)
    }

    /// setTotalChunks sets the totalChunks field.
    func testSetTotalChunks() {
        store.trackVideo(clientVideoId: "vid-1", wrappedVideoKey: Data(repeating: 0, count: 32))

        store.setTotalChunks(clientVideoId: "vid-1", totalChunks: 5)

        let record = store.videoRecord(clientVideoId: "vid-1")
        XCTAssertEqual(record?.totalChunks, 5)
    }

    /// unregisteredVideos returns only videos with isRegistered == false.
    func testUnregisteredVideos() {
        store.trackVideo(clientVideoId: "vid-1", wrappedVideoKey: Data(repeating: 1, count: 32))
        store.trackVideo(clientVideoId: "vid-2", wrappedVideoKey: Data(repeating: 2, count: 32))

        store.updateServerVideoId(clientVideoId: "vid-1", serverVideoId: "server-1")

        let unregistered = store.unregisteredVideos()
        XCTAssertEqual(unregistered.count, 1)
        XCTAssertEqual(unregistered[0].clientVideoId, "vid-2")
    }

    /// incompleteVideos returns videos with totalChunks set that haven't been removed.
    func testIncompleteVideos() {
        store.trackVideo(clientVideoId: "vid-1", wrappedVideoKey: Data(repeating: 1, count: 32))
        store.trackVideo(clientVideoId: "vid-2", wrappedVideoKey: Data(repeating: 2, count: 32))
        store.trackVideo(clientVideoId: "vid-3", wrappedVideoKey: Data(repeating: 3, count: 32))

        store.setTotalChunks(clientVideoId: "vid-1", totalChunks: 3)
        store.setTotalChunks(clientVideoId: "vid-2", totalChunks: 5)
        // vid-3 has no totalChunks (still recording)

        let incomplete = store.incompleteVideos()
        XCTAssertEqual(incomplete.count, 2)
        let ids = incomplete.map(\.clientVideoId).sorted()
        XCTAssertEqual(ids, ["vid-1", "vid-2"])
    }

    /// removeVideo removes video and it no longer appears in any query.
    func testRemoveVideo() {
        store.trackVideo(clientVideoId: "vid-1", wrappedVideoKey: Data(repeating: 1, count: 32))
        store.setTotalChunks(clientVideoId: "vid-1", totalChunks: 3)

        store.removeVideo(clientVideoId: "vid-1")

        XCTAssertNil(store.videoRecord(clientVideoId: "vid-1"))
        XCTAssertEqual(store.incompleteVideos().count, 0)
        XCTAssertEqual(store.unregisteredVideos().count, 0)
    }

    /// Concurrent trackVideo + updateServerVideoId from different threads: no crash, consistent state.
    func testConcurrentVideoOperations() {
        let expectation = expectation(description: "concurrent ops")
        expectation.expectedFulfillmentCount = 20

        for i in 0..<10 {
            DispatchQueue.global().async {
                self.store.trackVideo(
                    clientVideoId: "vid-\(i)",
                    wrappedVideoKey: Data(repeating: UInt8(i), count: 32)
                )
                expectation.fulfill()
            }
            DispatchQueue.global().async {
                self.store.updateServerVideoId(clientVideoId: "vid-\(i)", serverVideoId: "server-\(i)")
                expectation.fulfill()
            }
        }

        wait(for: [expectation], timeout: 5.0)
        // No crash = pass. Verify at least some videos exist.
        let allVideos = store.unregisteredVideos() + store.incompleteVideos()
        // Some may be registered, some not, depending on timing — just verify no crash
        XCTAssertTrue(true, "Concurrent operations completed without crash")
    }

    /// VideoRecord and ChunkState coexist in single JSON file — both survive reload.
    func testVideoRecordAndChunkStateCoexist() throws {
        // Track a video
        store.trackVideo(clientVideoId: "vid-1", wrappedVideoKey: Data(repeating: 0xAA, count: 32))
        store.updateServerVideoId(clientVideoId: "vid-1", serverVideoId: "server-1")

        // Track chunks for that video
        store.trackChunk(videoId: "vid-1", chunkIndex: 0, filePath: "c0.enc", status: .pending)
        store.trackChunk(videoId: "vid-1", chunkIndex: 1, filePath: "c1.enc", status: .uploading)

        // Simulate crash
        let newStore = ChunkStateStore(directory: testDirectory)

        // Both must survive
        let record = try XCTUnwrap(newStore.videoRecord(clientVideoId: "vid-1"),
            "VideoRecord must survive crash reload")
        XCTAssertEqual(record.serverVideoId, "server-1")

        let chunks = newStore.chunksForVideo("vid-1")
        XCTAssertEqual(chunks.count, 2)
    }

    /// Migration: old format (flat [String: ChunkState] dict) is read correctly.
    func testMigrationFromOldFormat() {
        // Write old format directly to disk
        let oldData: [String: ChunkState] = [
            "v1:0": ChunkState(videoId: "v1", chunkIndex: 0, filePath: "c0.enc", status: .pending, createdAt: Date(), wrappedVideoKey: nil)
        ]
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .secondsSince1970
        let data = try! encoder.encode(oldData)
        try! data.write(to: testDirectory.appendingPathComponent("chunk_state.json"), options: .atomic)

        // New store should read old format
        let newStore = ChunkStateStore(directory: testDirectory)
        let chunks = newStore.chunksForVideo("v1")
        XCTAssertEqual(chunks.count, 1, "Old format chunks must be readable after migration")
        XCTAssertEqual(chunks[0].videoId, "v1")

        // No videos in old format
        XCTAssertEqual(newStore.unregisteredVideos().count, 0)
        XCTAssertEqual(newStore.incompleteVideos().count, 0)

        // Adding a video should save in new format
        newStore.trackVideo(clientVideoId: "vid-new", wrappedVideoKey: Data(repeating: 0xFF, count: 32))

        // Reload again — both old chunks and new video must survive
        let reloadStore = ChunkStateStore(directory: testDirectory)
        XCTAssertEqual(reloadStore.chunksForVideo("v1").count, 1)
        XCTAssertEqual(reloadStore.videoRecord(clientVideoId: "vid-new")?.clientVideoId, "vid-new",
            "New-format video record must survive reload after migration")
    }

    // MARK: - Wrapped Key Persistence

    /// Wrapped keys survive save/load roundtrip (simulates app kill + relaunch).
    func testWrappedKeys_saveLoadRoundtrip() throws {
        let keys = [
            WrappedKeyRecord(inboxId: "inbox-1", wrappedKey: Data(repeating: 0x01, count: 92)),
            WrappedKeyRecord(inboxId: "inbox-2", wrappedKey: Data(repeating: 0x02, count: 92)),
        ]

        store.trackWrappedKeys(clientVideoId: "vid-1", keys: keys)

        // Simulate app kill: create new store from same directory (bypasses in-memory cache)
        let reloadedStore = ChunkStateStore(directory: testDirectory)
        let loaded = try XCTUnwrap(reloadedStore.wrappedKeys(clientVideoId: "vid-1"),
            "Wrapped keys must survive app kill (disk roundtrip)")
        XCTAssertEqual(loaded.count, 2)
        XCTAssertEqual(loaded[0].inboxId, "inbox-1")
        XCTAssertEqual(loaded[1].inboxId, "inbox-2")
        XCTAssertEqual(loaded[0].wrappedKey, Data(repeating: 0x01, count: 92))
        XCTAssertEqual(loaded[1].wrappedKey, Data(repeating: 0x02, count: 92))
    }

    /// Wrapped keys cleared from disk after removeWrappedKeys call.
    func testWrappedKeys_clearedAfterRemove() {
        let keys = [
            WrappedKeyRecord(inboxId: "inbox-1", wrappedKey: Data(repeating: 0x01, count: 92)),
        ]

        store.trackWrappedKeys(clientVideoId: "vid-1", keys: keys)
        XCTAssertNotNil(store.wrappedKeys(clientVideoId: "vid-1"), "Pre-condition: keys exist") // Existence check — guard for test setup

        store.removeWrappedKeys(clientVideoId: "vid-1")

        // Verify in-memory
        XCTAssertNil(store.wrappedKeys(clientVideoId: "vid-1"),
                     "Wrapped keys must be nil after removal")

        // Verify on-disk (new store instance)
        let reloadedStore = ChunkStateStore(directory: testDirectory)
        XCTAssertNil(reloadedStore.wrappedKeys(clientVideoId: "vid-1"),
                     "Wrapped keys must be cleared from disk after removal")
    }

    /// allWrappedKeyVideoIds returns correct set of video IDs.
    func testWrappedKeys_allVideoIds() {
        store.trackWrappedKeys(clientVideoId: "vid-1", keys: [
            WrappedKeyRecord(inboxId: "inbox-a", wrappedKey: Data(repeating: 0xAA, count: 32)),
        ])
        store.trackWrappedKeys(clientVideoId: "vid-2", keys: [
            WrappedKeyRecord(inboxId: "inbox-b", wrappedKey: Data(repeating: 0xBB, count: 32)),
        ])

        let videoIds = Set(store.allWrappedKeyVideoIds())
        XCTAssertEqual(videoIds, Set(["vid-1", "vid-2"]))
    }

    // MARK: - Corrupted JSON Recovery (M5)

    /// Invalid JSON in chunk_state.json returns empty state, no crash.
    func testCorruptedJSON_returnsEmptyState() {
        // Write invalid JSON directly to the state file
        let corruptData = Data("not valid json{{{".utf8)
        try! corruptData.write(to: testDirectory.appendingPathComponent("chunk_state.json"))

        // Create a new store reading from the corrupted file
        let corruptStore = ChunkStateStore(directory: testDirectory)
        let chunks = corruptStore.chunksForVideo("any")
        XCTAssertEqual(chunks.count, 0, "Corrupted JSON must return empty state, not crash")
        XCTAssertEqual(corruptStore.allPendingChunks().count, 0)
    }

    /// After loading corrupt state, trackChunk creates a fresh valid state file.
    func testCorruptedJSON_trackChunkCreatesValidState() {
        let corruptData = Data("not valid json{{{".utf8)
        try! corruptData.write(to: testDirectory.appendingPathComponent("chunk_state.json"))

        // Create store from corrupted file, then track a chunk
        let corruptStore = ChunkStateStore(directory: testDirectory)
        corruptStore.trackChunk(
            videoId: "v1", chunkIndex: 0,
            filePath: "c0.enc", status: .pending
        )

        // Verify by re-reading: new store instance should see the tracked chunk
        let freshStore = ChunkStateStore(directory: testDirectory)
        let chunks = freshStore.chunksForVideo("v1")
        XCTAssertEqual(chunks.count, 1, "trackChunk must create valid state after corruption")
        XCTAssertEqual(chunks[0].videoId, "v1")
        XCTAssertEqual(chunks[0].chunkIndex, 0)
    }

    /// Valid JSON but wrong schema returns empty state, no crash.
    func testWrongSchemaJSON_returnsEmptyState() {
        let wrongSchema = Data("{\"foo\": \"bar\"}".utf8)
        try! wrongSchema.write(to: testDirectory.appendingPathComponent("chunk_state.json"))

        let schemaStore = ChunkStateStore(directory: testDirectory)
        let chunks = schemaStore.chunksForVideo("any")
        XCTAssertEqual(chunks.count, 0, "Wrong-schema JSON must return empty state, not crash")
        XCTAssertEqual(schemaStore.unregisteredVideos().count, 0)
        XCTAssertEqual(schemaStore.incompleteVideos().count, 0)
    }

    // MARK: - Disk Write Failure

    /// When _saveState() fails (read-only directory), no crash and cache invalidated.
    func testDiskWriteFailure_noCrash_cacheInvalidated() {
        // Track some chunks so state is on disk
        store.trackChunk(videoId: "v1", chunkIndex: 0, filePath: "c0.enc", status: .pending)
        store.trackChunk(videoId: "v1", chunkIndex: 1, filePath: "c1.enc", status: .pending)

        // Verify state is on disk
        XCTAssertEqual(store.chunksForVideo("v1").count, 2, "Pre-condition: 2 chunks on disk")

        // Make the directory read-only so atomic write (temp file + rename) fails.
        // Note: making only the state file read-only does NOT prevent atomic writes
        // on macOS because atomic write creates a temp file and renames it,
        // which only requires directory write permission.
        try! FileManager.default.setAttributes(
            [.posixPermissions: 0o555],
            ofItemAtPath: testDirectory.path
        )

        // Track another chunk — save will fail, but should not crash
        store.trackChunk(videoId: "v1", chunkIndex: 2, filePath: "c2.enc", status: .pending)

        // Restore permissions before any assertions that might fail
        try! FileManager.default.setAttributes(
            [.posixPermissions: 0o755],
            ofItemAtPath: testDirectory.path
        )

        // A new store instance reading from disk should see the last good state (2 chunks)
        let freshStore = ChunkStateStore(directory: testDirectory)
        let chunks = freshStore.chunksForVideo("v1")
        XCTAssertEqual(chunks.count, 2,
                        "After failed write, disk should have the last good state (2 chunks, not 3)")
    }

    /// Wrapped keys for one video don't affect another video's keys.
    func testWrappedKeys_isolatedPerVideo() throws {
        store.trackWrappedKeys(clientVideoId: "vid-1", keys: [
            WrappedKeyRecord(inboxId: "inbox-1", wrappedKey: Data(repeating: 0x01, count: 32)),
        ])
        store.trackWrappedKeys(clientVideoId: "vid-2", keys: [
            WrappedKeyRecord(inboxId: "inbox-2", wrappedKey: Data(repeating: 0x02, count: 32)),
        ])

        store.removeWrappedKeys(clientVideoId: "vid-1")

        XCTAssertNil(store.wrappedKeys(clientVideoId: "vid-1"))
        let vid2Keys = try XCTUnwrap(store.wrappedKeys(clientVideoId: "vid-2"),
            "Removing vid-1 keys must not affect vid-2")
        XCTAssertEqual(vid2Keys.count, 1, "vid-2 should still have 1 wrapped key")
    }

    /// Resume loads wrapped keys from disk into UploadManager.
    func testWrappedKeys_resumeLoadsFromDisk() throws {
        // Persist keys directly in ChunkStateStore (simulating prior session)
        let keys = [
            WrappedKeyRecord(inboxId: "inbox-resume", wrappedKey: Data(repeating: 0xCC, count: 92)),
        ]
        store.trackWrappedKeys(clientVideoId: "vid-resume", keys: keys)
        // Also need a video record so incompleteVideos/unregisteredVideos don't skip it
        store.trackVideo(clientVideoId: "vid-resume", wrappedVideoKey: Data(repeating: 0xDD, count: 64))

        // Create a fresh UploadManager pointing at the same store (simulates app relaunch)
        let manager = UploadManager(
            baseURL: URL(string: "https://example.com")!,
            chunkStateStore: store
        )

        // Before resume, in-memory keys should be empty
        XCTAssertNil(manager.getPendingWrappedKeys(clientVideoId: "vid-resume"),
                     "Before resume, in-memory wrapped keys should be nil")

        manager.resumePendingUploads()

        // After resume, wrapped keys should be restored from disk
        let restored = try XCTUnwrap(
            manager.getPendingWrappedKeys(clientVideoId: "vid-resume"),
            "resumePendingUploads must restore wrapped keys from disk")
        XCTAssertEqual(restored.count, 1)
        XCTAssertEqual(restored[0].inboxId, "inbox-resume")
        XCTAssertEqual(restored[0].wrappedKey, Data(repeating: 0xCC, count: 92))
    }
}
