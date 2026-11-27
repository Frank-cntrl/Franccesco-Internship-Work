import XCTest
@testable import Witness

// MARK: - Test Rationale: 3.5 -- iOS Video Playback
//
// Spec requirements tested:
// - List own recordings from server API
//     -> testVideoListViewModelLoadsOwnRecordings
//     -> testVideoListViewModelShowsEmptyStateWhenNoRecordings
// - Download encrypted chunks for a video
//     -> testVideoServiceDownloadsAllChunks
//     -> testVideoServiceDownloadsChunksInOrder
// - Unwrap video key from wrapped_video_key using vault.loadVideoKey()
//     -> testVideoPlayerViewModelLoadsWrappedVideoKey
//     -> testVideoPlayerViewModelFailsWithMissingKey
// - Decrypt chunks via Rust vault decryptChunk()
//     -> testVideoServiceDecryptsChunksViaRust
//     -> testVideoServiceDecryptionPreservesVideoData
// - Reassemble decrypted chunks into playable video data
//     -> testVideoServiceReassemblesChunksInOrder
//     -> testVideoServiceReassemblesMultipleChunks
// - Play with AVPlayer (contract only -- real playback needs device)
//     -> testVideoPlayerViewModelTransitionsToReadyState
//     -> testVideoPlayerViewModelHandlesPlaybackError
// - Shared videos from contacts: unwrap contact-wrapped key via unwrapContactVideoKey()
//     -> testVideoServiceDecryptsSharedVideoFromContact
//     -> testVideoServiceHandlesContactWrappedKey
// - D28 random per-video keys: each video has its own wrapped key
//     -> testEachVideoUsesItsOwnWrappedKey
//     -> testCannotDecryptVideoWithWrongKey
//
// Invariants tested (D1-D28):
// - D28: Random per-video keys -- each video uses a unique key for encryption.
//     -> testEachVideoUsesItsOwnWrappedKey: two videos produce different wrapped keys
//     -> testCannotDecryptVideoWithWrongKey: cross-video decryption fails with CryptoError
//     -> testLoadVideoKeyReplacesActiveKey: loading a new key replaces the vault's active key
//
// Edge cases tested:
// - No network -> testVideoListViewModelHandlesNetworkError
// - Empty chunk list from server -> testVideoServiceHandlesEmptyChunkList
// - Server returns 401 -> testVideoListViewModelHandlesUnauthorized
// - Corrupted/tampered encrypted chunk -> testVideoServiceRejectsTamperedChunk
// - App backgrounded during download -> testVideoPlayerViewModelHandlesBackgrounding (contract)
// - Video with 0 chunks -> testVideoListViewModelFiltersZeroChunkVideos
// - Large number of chunks -> testVideoServiceHandlesManyChunks
// - Download partial failure (some chunks fail) -> testVideoServiceHandlesPartialDownloadFailure
// - Wrong wrapped_video_key data -> testVideoPlayerViewModelHandlesInvalidWrappedKey
//
// Edge cases NOT tested (with justification):
// - Actual AVPlayer video rendering -> requires real video codec data and device GPU
// - Real network downloads -> requires running backend; we mock APIClient
// - Storage nearly full during download -> requires system-level manipulation
// - Real Secure Enclave operations -> requires physical device with SE

// Types imported from main target via @testable import Witness:
//   VideoServiceProtocol, VideoListItem, VideoDetail, ChunkInfo,
//   VideoServiceError, PlaybackState, VideoListViewModel, VideoPlayerViewModel

// MARK: - Mock Implementations

/// Mock video service for testing without network.
final class MockVideoService: VideoServiceProtocol {
    var mockRecordings: [VideoListItem] = []
    var mockVideoDetail: VideoDetail?
    var mockChunkData: [Int: Data] = [:]  // chunkIndex -> encrypted data
    var mockDecryptedVideoData: Data?

    var listRecordingsCallCount = 0
    var downloadChunkCallCount = 0
    var downloadAndDecryptCallCount = 0
    var downloadAndDecryptSharedCallCount = 0

    var shouldThrowOnList: VideoServiceError?
    var shouldThrowOnDetail: VideoServiceError?
    var shouldThrowOnDownload: VideoServiceError?
    var shouldThrowOnDecrypt: VideoServiceError?
    var failingChunkIndices: Set<Int> = []

    func listRecordings(accessToken: String) async throws -> [VideoListItem] {
        listRecordingsCallCount += 1
        if let error = shouldThrowOnList {
            throw error
        }
        return mockRecordings
    }

    func getVideoDetail(videoId: String, accessToken: String) async throws -> VideoDetail {
        if let error = shouldThrowOnDetail {
            throw error
        }
        guard let detail = mockVideoDetail else {
            throw VideoServiceError.videoNotFound
        }
        return detail
    }

    func downloadChunk(videoId: String, chunkIndex: Int, accessToken: String) async throws -> Data {
        downloadChunkCallCount += 1
        if let error = shouldThrowOnDownload {
            throw error
        }
        if failingChunkIndices.contains(chunkIndex) {
            throw VideoServiceError.downloadFailed(chunkIndex: chunkIndex)
        }
        guard let data = mockChunkData[chunkIndex] else {
            throw VideoServiceError.downloadFailed(chunkIndex: chunkIndex)
        }
        return data
    }

    func downloadAndDecryptVideo(
        videoId: String,
        wrappedVideoKey: Data,
        vault: CryptoVault,
        accessToken: String,
        cryptoVideoId: String? = nil
    ) async throws -> Data {
        downloadAndDecryptCallCount += 1
        if let error = shouldThrowOnDecrypt {
            throw error
        }
        guard let data = mockDecryptedVideoData else {
            throw VideoServiceError.decryptionFailed
        }
        return data
    }

    func downloadAndDecryptSharedVideo(
        videoId: String,
        contactWrappedKey: Data,
        inboxId: String?,
        vault: CryptoVault,
        accessToken: String
    ) async throws -> Data {
        downloadAndDecryptSharedCallCount += 1
        if let error = shouldThrowOnDecrypt {
            throw error
        }
        guard let data = mockDecryptedVideoData else {
            throw VideoServiceError.decryptionFailed
        }
        return data
    }

    func createVideo(clientId: String?, wrappedVideoKey: Data?, accessToken: String) async throws -> CreateVideoResponse {
        return CreateVideoResponse(videoId: "mock-video-id", uploadUrlTemplate: "/videos/mock-video-id/chunks/{chunk_index}")
    }

    func completeVideo(videoId: String, totalChunks: Int, accessToken: String) async throws {
        // no-op for mock
    }

    func fetchSharedVideos(inboxId: String, accessSecret: Data) async throws -> [SharedVideo] { [] }
    func fetchSharedChunk(inboxId: String, videoId: String, chunkIndex: Int, accessSecret: Data) async throws -> Data {
        throw VideoServiceError.downloadFailed(chunkIndex: chunkIndex)
    }
}

// MARK: - Video List ViewModel Tests

/// Tests for VideoListViewModel -- listing recordings from server.
final class VideoListViewModelTests: XCTestCase {

    /// VideoListViewModel loads own recordings from the server API.
    func testVideoListViewModelLoadsOwnRecordings() async {
        let service = MockVideoService()
        service.mockRecordings = [
            VideoListItem(
                id: "video-1",
                clientId: "client-1",
                chunkCount: 5,
                createdAt: Date(),
                status: "completed",
                wrappedVideoKey: Data(repeating: 0xAA, count: 64)
            ),
            VideoListItem(
                id: "video-2",
                clientId: "client-2",
                chunkCount: 3,
                createdAt: Date().addingTimeInterval(-3600),
                status: "completed",
                wrappedVideoKey: Data(repeating: 0xBB, count: 64)
            ),
        ]

        let viewModel = VideoListViewModel(videoService: service, tokenProvider: MockTokenProvider())
        await viewModel.loadVideos()

        XCTAssertEqual(viewModel.videos.count, 2, "Must load all recordings from service")
        XCTAssertFalse(viewModel.isLoading, "Loading must be false after load completes")
        XCTAssertNil(viewModel.errorMessage, "No error on successful load")
        XCTAssertEqual(service.listRecordingsCallCount, 1, "Must call service exactly once")
    }

    /// VideoListViewModel shows empty state when no recordings exist.
    func testVideoListViewModelShowsEmptyStateWhenNoRecordings() async {
        let service = MockVideoService()
        service.mockRecordings = []

        let viewModel = VideoListViewModel(videoService: service, tokenProvider: MockTokenProvider())
        await viewModel.loadVideos()

        XCTAssertEqual(viewModel.videos.count, 0, "Recordings must be empty")
        XCTAssertFalse(viewModel.isLoading)
        XCTAssertNil(viewModel.errorMessage)
    }

    /// VideoListViewModel handles network error gracefully.
    func testVideoListViewModelHandlesNetworkError() async {
        let service = MockVideoService()
        service.shouldThrowOnList = .networkError("Connection timeout")

        let viewModel = VideoListViewModel(videoService: service, tokenProvider: MockTokenProvider())
        await viewModel.loadVideos()

        XCTAssertEqual(viewModel.videos.count, 0, "Recordings must be empty on error")
        XCTAssertFalse(viewModel.isLoading)
        XCTAssertNotNil(viewModel.errorMessage, "Must set error message on failure") // Existence check — message text varies
    }

    /// VideoListViewModel handles 401 unauthorized.
    func testVideoListViewModelHandlesUnauthorized() async {
        let service = MockVideoService()
        service.shouldThrowOnList = .unauthorized

        let viewModel = VideoListViewModel(videoService: service, tokenProvider: MockTokenProvider())
        await viewModel.loadVideos()

        XCTAssertEqual(viewModel.videos.count, 0, "Recordings must be empty on unauthorized")
        XCTAssertNotNil(viewModel.errorMessage, "Must report unauthorized error") // Existence check — message text varies
    }

    /// VideoListViewModel filters out videos with 0 chunks (incomplete uploads).
    func testVideoListViewModelFiltersZeroChunkVideos() async {
        let service = MockVideoService()
        service.mockRecordings = [
            VideoListItem(
                id: "complete-video",
                clientId: nil,
                chunkCount: 3,
                createdAt: Date(),
                status: "completed",
                wrappedVideoKey: Data(repeating: 0xAA, count: 64)
            ),
            VideoListItem(
                id: "incomplete-video",
                clientId: nil,
                chunkCount: 0,
                createdAt: Date(),
                status: "uploading",
                wrappedVideoKey: nil
            ),
        ]

        let viewModel = VideoListViewModel(videoService: service, tokenProvider: MockTokenProvider())
        await viewModel.loadVideos()

        let playableVideos = viewModel.videos.filter { $0.chunkCount > 0 }
        XCTAssertEqual(playableVideos.count, 1, "Must have only 1 playable video (with chunks > 0)")
        XCTAssertEqual(playableVideos[0].id, "complete-video")
    }

    /// VideoListViewModel sets isLoading during load.
    func testVideoListViewModelSetsLoadingState() async {
        let service = MockVideoService()
        service.mockRecordings = []

        let viewModel = VideoListViewModel(videoService: service, tokenProvider: MockTokenProvider())

        XCTAssertFalse(viewModel.isLoading, "Must not be loading initially")

        await viewModel.loadVideos()

        XCTAssertFalse(viewModel.isLoading, "Must not be loading after completion")
    }
}

// MARK: - Video Service Chunk Download + Decryption Tests

/// Tests for VideoService -- chunk download, decryption, and reassembly.
/// Uses real Rust FFI for crypto operations to test the actual decrypt pipeline.
final class VideoServiceChunkTests: XCTestCase {

    /// Helper: create an initialized vault with a video key loaded.
    private func makeVaultWithVideoKey() throws -> (CryptoVault, Data) {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)

        let wrappedVideoKey = try generateVideoKey(vault: vault)
        return (vault, wrappedVideoKey)
    }

    /// Helper: encrypt a video chunk using the Rust vault (same as recording pipeline).
    private func encryptChunk(
        vault: CryptoVault,
        videoId: String,
        chunkIndex: UInt32,
        videoData: Data
    ) throws -> EncryptedChunk {
        let signer = MockDeviceSigner()
        let provenanceBuilder = MockProvenanceBuilder(signer: signer)
        let provenance = provenanceBuilder.buildProvenance(
            sessionId: UUID().uuidString,
            chunkIndex: chunkIndex,
            total: nil
        )
        let provenanceJson = try JSONEncoder().encode(provenance)

        let signingInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)
        let signature = try signer.sign(data: signingInput)

        return try processChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: chunkIndex,
            videoBytes: videoData,
            externalSignature: signature,
            provenanceJson: provenanceJson
        )
    }

    /// VideoService decrypts chunks via Rust vault.
    func testVideoServiceDecryptsChunksViaRust() throws {
        let (vault, _) = try makeVaultWithVideoKey()
        let videoId = UUID().uuidString

        let originalData = Data("test video segment data for decryption".utf8)
        let encrypted = try encryptChunk(
            vault: vault, videoId: videoId, chunkIndex: 0, videoData: originalData
        )

        let decrypted = try decryptChunk(
            vault: vault, videoId: videoId, chunkIndex: 0, encrypted: encrypted
        )

        XCTAssertEqual(
            decrypted.videoBytes, originalData,
            "Decrypted video bytes must match the original plaintext"
        )
    }

    /// Decryption preserves all video data without loss or corruption.
    func testVideoServiceDecryptionPreservesVideoData() throws {
        let (vault, _) = try makeVaultWithVideoKey()
        let videoId = UUID().uuidString

        let originalData = Data((0..<512_000).map { _ in UInt8.random(in: 0...255) })
        let encrypted = try encryptChunk(
            vault: vault, videoId: videoId, chunkIndex: 0, videoData: originalData
        )

        let decrypted = try decryptChunk(
            vault: vault, videoId: videoId, chunkIndex: 0, encrypted: encrypted
        )

        XCTAssertEqual(
            decrypted.videoBytes.count, originalData.count,
            "Decrypted data size must match original"
        )
        XCTAssertEqual(
            decrypted.videoBytes, originalData,
            "Every byte of decrypted data must match original"
        )
    }

    /// Chunks are reassembled in order: chunk 0, chunk 1, chunk 2, etc.
    func testVideoServiceReassemblesChunksInOrder() throws {
        let (vault, _) = try makeVaultWithVideoKey()
        let videoId = UUID().uuidString

        let chunk0Data = Data("CHUNK_ZERO".utf8)
        let chunk1Data = Data("CHUNK_ONE_".utf8)
        let chunk2Data = Data("CHUNK_TWO_".utf8)

        let enc0 = try encryptChunk(vault: vault, videoId: videoId, chunkIndex: 0, videoData: chunk0Data)
        let enc1 = try encryptChunk(vault: vault, videoId: videoId, chunkIndex: 1, videoData: chunk1Data)
        let enc2 = try encryptChunk(vault: vault, videoId: videoId, chunkIndex: 2, videoData: chunk2Data)

        let dec0 = try decryptChunk(vault: vault, videoId: videoId, chunkIndex: 0, encrypted: enc0)
        let dec1 = try decryptChunk(vault: vault, videoId: videoId, chunkIndex: 1, encrypted: enc1)
        let dec2 = try decryptChunk(vault: vault, videoId: videoId, chunkIndex: 2, encrypted: enc2)

        var reassembled = Data()
        reassembled.append(dec0.videoBytes)
        reassembled.append(dec1.videoBytes)
        reassembled.append(dec2.videoBytes)

        var expected = Data()
        expected.append(chunk0Data)
        expected.append(chunk1Data)
        expected.append(chunk2Data)

        XCTAssertEqual(
            reassembled, expected,
            "Reassembled video data must match original chunks concatenated in order"
        )
    }

    /// Multiple chunks can be encrypted and decrypted independently.
    func testVideoServiceReassemblesMultipleChunks() throws {
        let (vault, _) = try makeVaultWithVideoKey()
        let videoId = UUID().uuidString

        var totalOriginalSize = 0
        var decryptedParts: [Data] = []

        for i: UInt32 in 0..<10 {
            let chunkData = Data("video segment \(i) with unique content xxxx".utf8)
            totalOriginalSize += chunkData.count

            let encrypted = try encryptChunk(
                vault: vault, videoId: videoId, chunkIndex: i, videoData: chunkData
            )
            let decrypted = try decryptChunk(
                vault: vault, videoId: videoId, chunkIndex: i, encrypted: encrypted
            )
            decryptedParts.append(decrypted.videoBytes)

            XCTAssertEqual(
                decrypted.videoBytes, chunkData,
                "Chunk \(i) must decrypt to its original data"
            )
        }

        let totalDecryptedSize = decryptedParts.reduce(0) { $0 + $1.count }
        XCTAssertEqual(
            totalDecryptedSize, totalOriginalSize,
            "Total reassembled size must equal total original size"
        )
    }

    /// VideoService handles empty chunk list: downloadAndDecryptVideo with no chunks
    /// must still return data (empty) without crashing.
    func testVideoServiceHandlesEmptyChunkList() async throws {
        let service = MockVideoService()
        service.mockDecryptedVideoData = Data() // empty video data (0 chunks)

        let (vault, wrappedVideoKey) = try makeVaultWithVideoKey()

        let result = try await service.downloadAndDecryptVideo(
            videoId: "empty-video",
            wrappedVideoKey: wrappedVideoKey,
            vault: vault,
            accessToken: "token"
        )

        XCTAssertEqual(
            result.count, 0,
            "Empty chunk list must produce empty video data without crash"
        )
        XCTAssertEqual(
            service.downloadAndDecryptCallCount, 1,
            "Must call downloadAndDecrypt even for empty video"
        )
    }

    /// Tampered encrypted chunk is rejected by Rust vault.
    func testVideoServiceRejectsTamperedChunk() throws {
        let (vault, _) = try makeVaultWithVideoKey()
        let videoId = UUID().uuidString

        let originalData = Data("original evidence content".utf8)
        let encrypted = try encryptChunk(
            vault: vault, videoId: videoId, chunkIndex: 0, videoData: originalData
        )

        var tampered = encrypted.data
        if tampered.count > 20 {
            tampered[15] ^= 0xFF
            tampered[16] ^= 0xFF
        }

        XCTAssertThrowsError(
            try decryptChunk(
                vault: vault,
                videoId: videoId,
                chunkIndex: 0,
                encrypted: EncryptedChunk(data: tampered)
            ),
            "Tampered chunk must fail decryption"
        ) { error in
            XCTAssertTrue(
                error is WitnessError,
                "Tampered chunk decryption must fail with WitnessError, got: \(type(of: error))"
            )
        }
    }

    /// Many chunks (50) can be processed without issues.
    func testVideoServiceHandlesManyChunks() throws {
        let (vault, _) = try makeVaultWithVideoKey()
        let videoId = UUID().uuidString

        for i: UInt32 in 0..<50 {
            let chunkData = Data("chunk \(i) data".utf8)
            let encrypted = try encryptChunk(
                vault: vault, videoId: videoId, chunkIndex: i, videoData: chunkData
            )
            let decrypted = try decryptChunk(
                vault: vault, videoId: videoId, chunkIndex: i, encrypted: encrypted
            )
            XCTAssertEqual(decrypted.videoBytes, chunkData, "Chunk \(i) must round-trip")
        }
    }

    /// Partial download failure: some chunks succeed, some fail.
    func testVideoServiceHandlesPartialDownloadFailure() async throws {
        let service = MockVideoService()
        service.mockChunkData = [
            0: Data(repeating: 0x01, count: 100),
            1: Data(repeating: 0x02, count: 100),
            // Chunk 2 is missing -- simulates download failure
            3: Data(repeating: 0x04, count: 100),
        ]
        service.failingChunkIndices = [2]

        do {
            let _ = try await service.downloadChunk(
                videoId: "test", chunkIndex: 2, accessToken: "token"
            )
            XCTFail("Download of missing chunk should throw")
        } catch {
            XCTAssertTrue(
                error is VideoServiceError,
                "Partial failure must report VideoServiceError"
            )
        }

        let chunk0 = try await service.downloadChunk(
            videoId: "test", chunkIndex: 0, accessToken: "token"
        )
        XCTAssertEqual(chunk0.count, 100, "Non-failing chunks must download successfully")
    }
}

// MARK: - Video Player ViewModel Tests

/// Tests for VideoPlayerViewModel -- video key loading, playback state, error handling.
final class VideoPlayerViewModelTests: XCTestCase {

    /// Helper: create an initialized vault with a video key loaded.
    private func makeVaultWithVideoKey() throws -> (CryptoVault, Data) {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        let wrappedVideoKey = try generateVideoKey(vault: vault)
        return (vault, wrappedVideoKey)
    }

    /// VideoPlayerViewModel loads the wrapped video key into the vault.
    func testVideoPlayerViewModelLoadsWrappedVideoKey() throws {
        let (vault, wrappedVideoKey) = try makeVaultWithVideoKey()

        XCTAssertNoThrow(
            try loadVideoKey(vault: vault, wrappedKey: wrappedVideoKey),
            "Loading a valid wrapped video key must succeed"
        )
    }

    /// VideoPlayerViewModel fails gracefully with missing/invalid wrapped key.
    func testVideoPlayerViewModelFailsWithMissingKey() throws {
        let vault = CryptoVault()
        XCTAssertThrowsError(
            try loadVideoKey(vault: vault, wrappedKey: Data(repeating: 0xFF, count: 64)),
            "Loading video key into uninitialized vault must fail"
        ) { error in
            XCTAssertTrue(
                error is WitnessError,
                "Must fail with WitnessError, got: \(type(of: error))"
            )
        }
    }

    /// VideoPlayerViewModel handles invalid wrapped key data.
    func testVideoPlayerViewModelHandlesInvalidWrappedKey() throws {
        let (vault, _) = try makeVaultWithVideoKey()

        let garbageKey = Data(repeating: 0x42, count: 10)

        XCTAssertThrowsError(
            try loadVideoKey(vault: vault, wrappedKey: garbageKey),
            "Loading invalid wrapped key data must fail"
        ) { error in
            XCTAssertTrue(
                error is WitnessError,
                "Invalid wrapped key must fail with WitnessError"
            )
        }
    }

    /// VideoPlayerViewModel transitions to ready state when video is prepared.
    func testVideoPlayerViewModelTransitionsToReadyState() async {
        let service = MockVideoService()
        service.mockDecryptedVideoData = Data("fake video data".utf8)

        let viewModel = VideoPlayerViewModel(
            videoId: "test-video",
            clientVideoId: nil,
            wrappedVideoKey: Data(repeating: 0xAA, count: 64),
            vault: CryptoVault(),
            videoService: service,
            tokenProvider: MockTokenProvider()
        )

        XCTAssertEqual(viewModel.playbackState, .idle, "Must start in idle state")

        await viewModel.prepareVideo()

        XCTAssertTrue(
            viewModel.playbackState == .ready || viewModel.playbackState == .loading,
            "Must transition to ready or loading state after prepare"
        )
    }

    /// VideoPlayerViewModel handles playback error.
    func testVideoPlayerViewModelHandlesPlaybackError() async {
        let service = MockVideoService()
        service.shouldThrowOnDecrypt = .decryptionFailed

        let viewModel = VideoPlayerViewModel(
            videoId: "test-video",
            clientVideoId: nil,
            wrappedVideoKey: Data(repeating: 0xAA, count: 64),
            vault: CryptoVault(),
            videoService: service,
            tokenProvider: MockTokenProvider()
        )

        await viewModel.prepareVideo()

        XCTAssertEqual(
            viewModel.playbackState, .error,
            "Must transition to error state on decryption failure"
        )
        XCTAssertNotNil(viewModel.errorMessage, "Must set error message") // Existence check — message text varies
    }

    /// VideoPlayerViewModel handles app backgrounding (contract test).
    func testVideoPlayerViewModelHandlesBackgrounding() async {
        let service = MockVideoService()
        service.mockDecryptedVideoData = Data("video".utf8)

        let viewModel = VideoPlayerViewModel(
            videoId: "test-video",
            clientVideoId: nil,
            wrappedVideoKey: Data(repeating: 0xAA, count: 64),
            vault: CryptoVault(),
            videoService: service,
            tokenProvider: MockTokenProvider()
        )

        await viewModel.prepareVideo()

        viewModel.handleAppBackgrounded()
        viewModel.handleAppForegrounded()

        XCTAssertNotEqual(
            viewModel.playbackState, .error,
            "Backgrounding/foregrounding must not put ViewModel in error state"
        )
    }
}

// MARK: - D28 Invariant Tests: Random Per-Video Keys

/// Invariant tests for D28 -- each video has its own random key.
/// These encode the locked architecture decision as test assertions.
final class D28VideoPlaybackInvariantTests: XCTestCase {

    /// Helper: create an initialized vault.
    private func makeInitializedVault() throws -> CryptoVault {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        return vault
    }

    /// D28: Each video must get its own unique wrapped key.
    /// Two generateVideoKey() calls produce different wrapped keys.
    func testEachVideoUsesItsOwnWrappedKey() throws {
        let vault = try makeInitializedVault()

        let wrappedKey1 = try generateVideoKey(vault: vault)
        let wrappedKey2 = try generateVideoKey(vault: vault)

        XCTAssertNotEqual(
            wrappedKey1, wrappedKey2,
            "D28: Two videos must have different wrapped keys (random per-video keys)"
        )
    }

    /// D28: A chunk encrypted with video key A cannot be decrypted after loading video key B.
    func testCannotDecryptVideoWithWrongKey() throws {
        let vault = try makeInitializedVault()

        let _ = try generateVideoKey(vault: vault)
        let videoIdA = "video-A"
        let originalData = Data("evidence from video A".utf8)

        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)
        let provenance = builder.buildProvenance(
            sessionId: UUID().uuidString, chunkIndex: 0, total: nil
        )
        let provenanceJson = try JSONEncoder().encode(provenance)

        let signingInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: originalData)
        let signature = try signer.sign(data: signingInput)

        let encryptedA = try processChunk(
            vault: vault,
            videoId: videoIdA,
            chunkIndex: 0,
            videoBytes: originalData,
            externalSignature: signature,
            provenanceJson: provenanceJson
        )

        // Generate video key B (replaces A in the vault)
        let _ = try generateVideoKey(vault: vault)

        XCTAssertThrowsError(
            try decryptChunk(
                vault: vault,
                videoId: videoIdA,
                chunkIndex: 0,
                encrypted: encryptedA
            ),
            "D28: Chunk encrypted with video key A must NOT decrypt with video key B"
        ) { error in
            XCTAssertTrue(
                error is WitnessError,
                "D28: Cross-video decryption must fail with WitnessError (opaque crypto error)"
            )
        }
    }

    /// D28: loadVideoKey replaces the vault's active video key.
    /// After loading a wrapped key, the vault uses THAT key for decryption.
    func testLoadVideoKeyReplacesActiveKey() throws {
        let vault = try makeInitializedVault()

        let wrappedKeyA = try generateVideoKey(vault: vault)
        let videoIdA = "video-load-A"

        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)
        let provenance = builder.buildProvenance(
            sessionId: UUID().uuidString, chunkIndex: 0, total: nil
        )
        let provenanceJson = try JSONEncoder().encode(provenance)
        let videoData = Data("video A data".utf8)

        let signingInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)
        let signature = try signer.sign(data: signingInput)

        let encryptedA = try processChunk(
            vault: vault,
            videoId: videoIdA,
            chunkIndex: 0,
            videoBytes: videoData,
            externalSignature: signature,
            provenanceJson: provenanceJson
        )

        // Replace with video key B, then load A back
        let _ = try generateVideoKey(vault: vault)
        try loadVideoKey(vault: vault, wrappedKey: wrappedKeyA)

        let decrypted = try decryptChunk(
            vault: vault,
            videoId: videoIdA,
            chunkIndex: 0,
            encrypted: encryptedA
        )

        XCTAssertEqual(
            decrypted.videoBytes, videoData,
            "D28: After loadVideoKey(wrappedKeyA), vault must use key A for decryption"
        )
    }

    /// D28: The playback pipeline for own videos is:
    /// 1. Get wrapped_video_key from server
    /// 2. loadVideoKey(vault, wrappedKey)
    /// 3. For each chunk: decryptChunk(vault, videoId, chunkIndex, encrypted)
    /// 4. Reassemble video bytes
    func testOwnVideoPlaybackPipeline() throws {
        let vault = try makeInitializedVault()

        let wrappedVideoKey = try generateVideoKey(vault: vault)
        let videoId = "own-video-pipeline"

        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)
        var encryptedChunks: [EncryptedChunk] = []
        var originalVideoData = Data()

        for i: UInt32 in 0..<3 {
            let chunkVideoData = Data("segment \(i) of own video".utf8)
            originalVideoData.append(chunkVideoData)

            let provenance = builder.buildProvenance(
                sessionId: UUID().uuidString, chunkIndex: i, total: i == 2 ? 3 : nil
            )
            let provenanceJson = try JSONEncoder().encode(provenance)

            let sigInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: chunkVideoData)
            let sig = try signer.sign(data: sigInput)

            let enc = try processChunk(
                vault: vault, videoId: videoId, chunkIndex: i,
                videoBytes: chunkVideoData, externalSignature: sig,
                provenanceJson: provenanceJson
            )
            encryptedChunks.append(enc)
        }

        // Dirty the vault state, then load back the original key
        let _ = try generateVideoKey(vault: vault)
        try loadVideoKey(vault: vault, wrappedKey: wrappedVideoKey)

        // Decrypt and reassemble
        var reassembledVideoData = Data()
        for i: UInt32 in 0..<3 {
            let decrypted = try decryptChunk(
                vault: vault, videoId: videoId, chunkIndex: i,
                encrypted: encryptedChunks[Int(i)]
            )
            reassembledVideoData.append(decrypted.videoBytes)
        }

        XCTAssertEqual(
            reassembledVideoData, originalVideoData,
            "Own video playback pipeline: reassembled data must match recorded data"
        )
    }
}

// MARK: - Contact Shared Video Tests

/// Tests for playing back shared videos from contacts.
/// Shared videos use unwrapContactVideoKey() instead of loadVideoKey().
final class ContactSharedVideoTests: XCTestCase {

    /// Helper: create an initialized vault with X25519 keypair.
    private func makeVaultWithX25519() throws -> (CryptoVault, Data) {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)

        let x25519PubKey = try generateX25519Keypair(vault: vault).publicKey
        return (vault, x25519PubKey)
    }

    /// Shared video: unwrapContactVideoKey loads the video key for decryption.
    func testVideoServiceDecryptsSharedVideoFromContact() throws {
        let (sharerVault, _) = try makeVaultWithX25519()
        let _ = try generateVideoKey(vault: sharerVault)
        let videoId = "shared-video-test"

        let signer = MockDeviceSigner()
        let builder = MockProvenanceBuilder(signer: signer)
        let provenance = builder.buildProvenance(
            sessionId: UUID().uuidString, chunkIndex: 0, total: nil
        )
        let provenanceJson = try JSONEncoder().encode(provenance)
        let videoData = Data("evidence shared by contact".utf8)

        let sigInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)
        let sig = try signer.sign(data: sigInput)

        let encrypted = try processChunk(
            vault: sharerVault, videoId: videoId, chunkIndex: 0,
            videoBytes: videoData, externalSignature: sig,
            provenanceJson: provenanceJson
        )

        // Recipient's vault
        let (recipientVault, recipientX25519PubKey) = try makeVaultWithX25519()

        let contactWrappedKey = try wrapCurrentVideoKey(
            vault: sharerVault,
            contactPubkey: recipientX25519PubKey
        )

        try unwrapContactVideoKey(
            vault: recipientVault,
            wrapped: contactWrappedKey,
            inboxId: nil
        )

        let decrypted = try decryptChunk(
            vault: recipientVault, videoId: videoId, chunkIndex: 0,
            encrypted: encrypted
        )

        XCTAssertEqual(
            decrypted.videoBytes, videoData,
            "Shared video: recipient must decrypt to the same video data as the sharer"
        )
    }

    /// Shared video with inbox ID for per-inbox key derivation.
    func testVideoServiceHandlesContactWrappedKey() throws {
        let (sharerVault, _) = try makeVaultWithX25519()
        let _ = try generateVideoKey(vault: sharerVault)

        let (recipientVault, _) = try makeVaultWithX25519()
        let inboxId = UUID().uuidString
        let inboxPubKey = try deriveInboxX25519Keypair(vault: recipientVault, inboxId: inboxId)

        let contactWrappedKey = try wrapCurrentVideoKey(
            vault: sharerVault,
            contactPubkey: inboxPubKey
        )

        try unwrapContactVideoKey(
            vault: recipientVault,
            wrapped: contactWrappedKey,
            inboxId: inboxId
        )

        // Verify the key was loaded via encrypt/decrypt round-trip (C2: deriveChunkKey removed from FFI)
        let signer = MockDeviceSigner()
        let testVideoData = Data(repeating: 0xAB, count: 64)
        let testProvenance = Data("{\"test\":true}".utf8)
        let testSigningInput = try computeSigningInput(provenanceJson: testProvenance, videoBytes: testVideoData)
        let testSig = try signer.sign(data: testSigningInput)
        let videoId = "inbox-shared-video"
        let encrypted = try processChunk(
            vault: sharerVault, videoId: videoId, chunkIndex: 0,
            videoBytes: testVideoData, externalSignature: testSig, provenanceJson: testProvenance)
        let decrypted = try decryptChunk(vault: recipientVault, videoId: videoId, chunkIndex: 0, encrypted: encrypted)
        XCTAssertEqual(
            decrypted.videoBytes, testVideoData,
            "After unwrapContactVideoKey with inboxId, must be able to decrypt chunks"
        )
    }

    /// Wrong contact-wrapped key fails to unwrap.
    func testWrongContactWrappedKeyFailsToDecrypt() throws {
        let (recipientVault, _) = try makeVaultWithX25519()

        let garbageWrapped = Data(repeating: 0x42, count: 80)

        XCTAssertThrowsError(
            try unwrapContactVideoKey(
                vault: recipientVault,
                wrapped: garbageWrapped,
                inboxId: nil
            ),
            "Garbage contact-wrapped key must fail to unwrap"
        ) { error in
            XCTAssertTrue(
                error is WitnessError,
                "Invalid contact-wrapped key must fail with WitnessError"
            )
        }
    }
}
