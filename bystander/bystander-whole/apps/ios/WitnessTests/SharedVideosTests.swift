import XCTest
@testable import Witness

// MARK: - SharedVideosTests
//
// Tests for shared video listing and playback (subtask 6.2).
// Verifies:
// - fetchSharedVideos sends correct bearer auth (base64url of raw access_secret)
// - fetchSharedVideos parses video list with wrapped_key
// - fetchSharedChunk uses bearer auth (not JWT)
// - Wrong access_secret -> 401
// - Empty video list -> empty array
// - SharedVideosViewModel loads videos and handles errors
// - SharedVideosViewModel.loadVideos() success, 401, and generic error paths
// - SharedVideosViewModel.startPlayback() success and failure paths
// - SharedVideosViewModel.clearPlayback() resets state
// - Multi-chunk video playback with real crypto (M6)
// - Invalid wrappedKey causes playVideo() failure

// MARK: - Mock URL Protocol

private class MockURLProtocol: URLProtocol {
    static var requestHandler: ((URLRequest) throws -> (HTTPURLResponse, Data))?

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        guard let handler = MockURLProtocol.requestHandler else {
            client?.urlProtocolDidFinishLoading(self)
            return
        }
        do {
            let (response, data) = try handler(request)
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }

    override func stopLoading() {}
}

// MARK: - SharedMockVideoService for ViewModel Tests

@MainActor
private final class SharedMockVideoService: VideoServiceProtocol {
    var fetchSharedVideosResult: Result<[SharedVideo], Error> = .success([])
    var fetchSharedChunkResults: [Int: Data] = [:]
    var downloadAndDecryptSharedVideoResult: Result<Data, Error> = .success(Data())

    func fetchSharedVideos(inboxId: String, accessSecret: Data) async throws -> [SharedVideo] {
        try fetchSharedVideosResult.get()
    }

    func fetchSharedChunk(inboxId: String, videoId: String, chunkIndex: Int, accessSecret: Data) async throws -> Data {
        guard let data = fetchSharedChunkResults[chunkIndex] else {
            throw VideoServiceError.downloadFailed(chunkIndex: chunkIndex)
        }
        return data
    }

    func listRecordings(accessToken: String) async throws -> [VideoListItem] { [] }

    func getVideoDetail(videoId: String, accessToken: String) async throws -> VideoDetail {
        VideoDetail(videoId: videoId, chunkCount: 0, chunks: [], isOwner: true)
    }

    func downloadChunk(videoId: String, chunkIndex: Int, accessToken: String) async throws -> Data { Data() }

    func downloadAndDecryptVideo(
        videoId: String,
        wrappedVideoKey: Data,
        vault: CryptoVault,
        accessToken: String,
        cryptoVideoId: String?
    ) async throws -> Data {
        Data()
    }

    func downloadAndDecryptSharedVideo(
        videoId: String,
        contactWrappedKey: Data,
        inboxId: String?,
        vault: CryptoVault,
        accessToken: String
    ) async throws -> Data {
        try downloadAndDecryptSharedVideoResult.get()
    }

    func createVideo(clientId: String?, wrappedVideoKey: Data?, accessToken: String) async throws -> CreateVideoResponse {
        CreateVideoResponse(videoId: "test", uploadUrlTemplate: "")
    }

    func completeVideo(videoId: String, totalChunks: Int, accessToken: String) async throws {}
}

// MARK: - HTTP-Level Test Suite

final class SharedVideosTests: XCTestCase {

    private var videoService: VideoService!
    private var session: URLSession!

    override func setUp() {
        super.setUp()
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [MockURLProtocol.self]
        session = URLSession(configuration: config)
        videoService = VideoService(
            baseURL: URL(string: "https://api.witness.video")!,
            session: session
        )
    }

    override func tearDown() {
        MockURLProtocol.requestHandler = nil
        super.tearDown()
    }

    // MARK: - fetchSharedVideos: bearer auth header

    /// fetchSharedVideos sends Authorization: Bearer <base64url(access_secret raw bytes)>.
    func testFetchSharedVideosSendsCorrectBearerAuth() async throws {
        let accessSecret = Data(repeating: 0xAB, count: 32)
        let expectedBearer = "Bearer \(accessSecret.base64urlEncodedString())"

        MockURLProtocol.requestHandler = { request in
            XCTAssertEqual(request.httpMethod, "GET")
            XCTAssertTrue(request.url?.path.contains("/inboxes/inbox-123/videos") ?? false)
            XCTAssertEqual(
                request.value(forHTTPHeaderField: "Authorization"),
                expectedBearer,
                "Authorization header must be Bearer <base64url(accessSecret)>"
            )

            let responseJSON = """
            { "videos": [] }
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, responseJSON)
        }

        let videos = try await videoService.fetchSharedVideos(
            inboxId: "inbox-123",
            accessSecret: accessSecret
        )
        XCTAssertEqual(videos.count, 0)
    }

    // MARK: - fetchSharedVideos: parse video list with wrapped_key

    /// fetchSharedVideos parses video list response including wrapped_key (base64url, 92 bytes decoded).
    func testFetchSharedVideosParsesList() async throws {
        let accessSecret = Data(repeating: 0x01, count: 32)
        // 92 bytes for wrapped key
        let wrappedKeyData = Data(repeating: 0xDE, count: 92)
        let wrappedKeyB64URL = wrappedKeyData.base64urlEncodedString()

        MockURLProtocol.requestHandler = { request in
            let responseJSON = """
            {
                "videos": [
                    {
                        "video_id": "vid-abc",
                        "wrapped_key": "\(wrappedKeyB64URL)",
                        "created_at": 1740484800000,
                        "total_chunks": 3,
                        "client_id": "20260225-120000-ABCD-001",
                        "metadata_blob": null
                    },
                    {
                        "video_id": "vid-def",
                        "wrapped_key": "\(wrappedKeyB64URL)",
                        "created_at": 1740385800000,
                        "total_chunks": 1,
                        "client_id": null,
                        "metadata_blob": null
                    }
                ]
            }
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, responseJSON)
        }

        let videos = try await videoService.fetchSharedVideos(
            inboxId: "inbox-456",
            accessSecret: accessSecret
        )
        XCTAssertEqual(videos.count, 2)
        XCTAssertEqual(videos[0].id, "vid-abc")
        XCTAssertEqual(videos[0].wrappedKey.count, 92)
        XCTAssertEqual(videos[0].chunkCount, 3)
        XCTAssertEqual(videos[0].clientId, "20260225-120000-ABCD-001")
        XCTAssertEqual(videos[1].id, "vid-def")
        XCTAssertEqual(videos[1].chunkCount, 1)
        XCTAssertNil(videos[1].clientId)
    }

    // MARK: - fetchSharedVideos: integer created_at and total_chunks decoding

    /// Verifies that integer created_at (unix ms) is decoded correctly into a Date,
    /// and total_chunks/client_id fields are parsed.
    func testFetchSharedVideosDecodesIntegerCreatedAtAndNewFields() async throws {
        let accessSecret = Data(repeating: 0x02, count: 32)
        let wrappedKeyData = Data(repeating: 0xAA, count: 92)
        let wrappedKeyB64URL = wrappedKeyData.base64urlEncodedString()

        // 1740484800000 ms = 2025-02-25 12:00:00 UTC
        MockURLProtocol.requestHandler = { request in
            let responseJSON = """
            {
                "videos": [
                    {
                        "video_id": "vid-ts-test",
                        "wrapped_key": "\(wrappedKeyB64URL)",
                        "created_at": 1740484800000,
                        "total_chunks": 5,
                        "client_id": "20250225-120000-XYZW-001",
                        "metadata_blob": null
                    }
                ]
            }
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, responseJSON)
        }

        let videos = try await videoService.fetchSharedVideos(
            inboxId: "inbox-ts",
            accessSecret: accessSecret
        )
        XCTAssertEqual(videos.count, 1)
        XCTAssertEqual(videos[0].id, "vid-ts-test")
        XCTAssertEqual(videos[0].chunkCount, 5)
        XCTAssertEqual(videos[0].clientId, "20250225-120000-XYZW-001")

        // Verify the date was parsed from unix milliseconds
        let expectedDate = Date(timeIntervalSince1970: 1740484800.0)
        XCTAssertEqual(
            videos[0].createdAt.timeIntervalSince1970,
            expectedDate.timeIntervalSince1970,
            accuracy: 1.0,
            "created_at should be parsed from unix milliseconds"
        )
    }

    // MARK: - fetchSharedChunk: bearer auth

    /// fetchSharedChunk sends bearer auth using base64url(accessSecret), not a JWT.
    func testFetchSharedChunkUsesBearerAuth() async throws {
        let accessSecret = Data(repeating: 0xCD, count: 32)
        let expectedBearer = "Bearer \(accessSecret.base64urlEncodedString())"

        MockURLProtocol.requestHandler = { request in
            XCTAssertEqual(request.httpMethod, "GET")
            XCTAssertTrue(
                request.url?.path.contains("/inboxes/inbox-789/videos/vid-abc/chunks/0") ?? false,
                "URL must be /inboxes/:inbox_id/videos/:video_id/chunks/:chunk_index"
            )
            XCTAssertEqual(
                request.value(forHTTPHeaderField: "Authorization"),
                expectedBearer,
                "Chunk fetch must use bearer auth (not JWT)"
            )

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, Data(repeating: 0xFF, count: 1024))
        }

        let chunkData = try await videoService.fetchSharedChunk(
            inboxId: "inbox-789",
            videoId: "vid-abc",
            chunkIndex: 0,
            accessSecret: accessSecret
        )
        XCTAssertEqual(chunkData.count, 1024)
    }

    // MARK: - Wrong access_secret -> 401

    /// Wrong access_secret results in 401 unauthorized from server.
    func testFetchSharedVideosWrongSecretThrows401() async {
        let accessSecret = Data(repeating: 0x00, count: 32)

        MockURLProtocol.requestHandler = { request in
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 401,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, Data())
        }

        do {
            _ = try await videoService.fetchSharedVideos(
                inboxId: "inbox-wrong",
                accessSecret: accessSecret
            )
            XCTFail("Should throw unauthorized")
        } catch let error as VideoServiceError {
            XCTAssertEqual(error, .unauthorized)
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    // MARK: - Empty video list -> empty array

    /// Empty video list returns empty array, not error.
    func testFetchSharedVideosEmptyList() async throws {
        let accessSecret = Data(repeating: 0x01, count: 32)

        MockURLProtocol.requestHandler = { request in
            let responseJSON = """
            { "videos": [] }
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, responseJSON)
        }

        let videos = try await videoService.fetchSharedVideos(
            inboxId: "inbox-empty",
            accessSecret: accessSecret
        )
        XCTAssertTrue(videos.isEmpty)
    }

    // MARK: - cryptoVideoId: clientId preferred for HKDF key derivation

    /// When clientId is present, it should be used as the crypto video ID for HKDF key derivation.
    /// The server UUID (id) should only be used for API calls, not for decryption.
    func testCryptoVideoIdPrefersClientIdWhenPresent() {
        let video = SharedVideo(
            id: "server-uuid-abc",
            clientId: "20260225-120000-ABCD-001",
            wrappedKey: Data(repeating: 0xDE, count: 92),
            createdAt: Date(),
            chunkCount: 2,
            status: "complete"
        )

        // This mirrors the logic in SharedVideosViewModel.playVideo():
        //   let cryptoVideoId = video.clientId ?? video.id
        let cryptoVideoId = video.clientId ?? video.id
        XCTAssertEqual(cryptoVideoId, "20260225-120000-ABCD-001",
                        "cryptoVideoId must use clientId (YYYYMMDD format) for HKDF key derivation")
        XCTAssertNotEqual(cryptoVideoId, video.id,
                          "cryptoVideoId must NOT be the server UUID when clientId is present")
    }

    /// When clientId is nil (legacy videos), cryptoVideoId falls back to server UUID.
    func testCryptoVideoIdFallsBackToServerUuidWhenClientIdNil() {
        let video = SharedVideo(
            id: "server-uuid-legacy",
            clientId: nil,
            wrappedKey: Data(repeating: 0xDE, count: 92),
            createdAt: Date(),
            chunkCount: 1,
            status: "complete"
        )

        let cryptoVideoId = video.clientId ?? video.id
        XCTAssertEqual(cryptoVideoId, "server-uuid-legacy",
                        "cryptoVideoId must fall back to server UUID when clientId is nil")
    }

    // MARK: - fetchSharedChunk: 401 on wrong secret

    /// fetchSharedChunk throws unauthorized on 401.
    func testFetchSharedChunkWrongSecretThrows401() async {
        let accessSecret = Data(repeating: 0x00, count: 32)

        MockURLProtocol.requestHandler = { request in
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 401,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, Data())
        }

        do {
            _ = try await videoService.fetchSharedChunk(
                inboxId: "inbox-wrong",
                videoId: "vid-abc",
                chunkIndex: 0,
                accessSecret: accessSecret
            )
            XCTFail("Should throw unauthorized")
        } catch let error as VideoServiceError {
            XCTAssertEqual(error, .unauthorized)
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }
}

// MARK: - SharedVideosViewModel Unit Tests

@MainActor
final class SharedVideosViewModelTests: XCTestCase {

    // MARK: - Helpers

    /// Initialize a real CryptoVault from recovery (Rust FFI).
    private func makeVault() throws -> CryptoVault {
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let vault = CryptoVault()
        let _ = try Witness.initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        return vault
    }

    /// Create a SharedVideosViewModel with a SharedMockVideoService.
    private func makeViewModel(
        mockService: SharedMockVideoService,
        vault: CryptoVault? = nil,
        inboxId: String = "test-inbox"
    ) throws -> SharedVideosViewModel {
        let v: CryptoVault
        if let vault = vault {
            v = vault
        } else {
            v = try makeVault()
        }
        return SharedVideosViewModel(
            inboxId: inboxId,
            accessSecret: Data(repeating: 0x01, count: 32),
            sharerName: "Alice",
            videoService: mockService,
            vault: v
        )
    }

    /// Minimal provenance JSON for processChunk.
    private func makeProvenanceJSON() -> Data {
        let provenance: [String: Any] = [
            "timestamp": "2026-01-01T00:00:00Z",
            "device": "test-device",
            "app_version": "1.0.0",
        ]
        return try! JSONSerialization.data(withJSONObject: provenance)
    }

    // MARK: - Task 1: loadVideos() Tests

    /// loadVideos success: returns 2 videos sorted by createdAt descending.
    func testLoadVideos_successPath_returnsSortedVideos() async throws {
        let mockService = SharedMockVideoService()
        let olderDate = Date(timeIntervalSince1970: 1_000_000)
        let newerDate = Date(timeIntervalSince1970: 2_000_000)

        // Return videos in ascending order; ViewModel should sort descending
        mockService.fetchSharedVideosResult = .success([
            SharedVideo(id: "vid-old", clientId: nil, wrappedKey: Data(repeating: 0xAA, count: 92), createdAt: olderDate, chunkCount: 1, status: "complete"),
            SharedVideo(id: "vid-new", clientId: "20260101-120000-ABCD-001", wrappedKey: Data(repeating: 0xBB, count: 92), createdAt: newerDate, chunkCount: 2, status: "complete"),
        ])

        let vm = try makeViewModel(mockService: mockService)
        await vm.loadVideos()

        XCTAssertEqual(vm.videos.count, 2, "Should have 2 videos")
        XCTAssertNil(vm.error, "No error on success")
        XCTAssertFalse(vm.isLoading, "isLoading must be false after completion")
        XCTAssertEqual(vm.videos[0].id, "vid-new", "Newer video must be first (descending sort)")
        XCTAssertEqual(vm.videos[1].id, "vid-old", "Older video must be second")
    }

    /// loadVideos with 401 unauthorized error shows access denied message.
    func testLoadVideos_unauthorizedError_showsAccessDeniedMessage() async throws {
        let mockService = SharedMockVideoService()
        mockService.fetchSharedVideosResult = .failure(VideoServiceError.unauthorized)

        let vm = try makeViewModel(mockService: mockService)
        await vm.loadVideos()

        XCTAssertEqual(vm.error, "Access denied. The share link may have been revoked.",
                        "401 error must show specific access denied message")
        XCTAssertTrue(vm.videos.isEmpty, "Videos must be empty on 401")
        XCTAssertFalse(vm.isLoading, "isLoading must be false after error")
    }

    /// loadVideos with generic error shows generic failure message.
    func testLoadVideos_genericError_showsGenericMessage() async throws {
        let mockService = SharedMockVideoService()
        mockService.fetchSharedVideosResult = .failure(VideoServiceError.networkError("timeout"))

        let vm = try makeViewModel(mockService: mockService)
        await vm.loadVideos()

        XCTAssertEqual(vm.error, "Failed to load shared videos. Please try again.",
                        "Generic error must show generic failure message")
        XCTAssertTrue(vm.videos.isEmpty, "Videos must be empty on generic error")
        XCTAssertFalse(vm.isLoading, "isLoading must be false after error")
    }

    // MARK: - Task 2: startPlayback() Tests

    /// startPlayback success: sets playbackData and clears error state.
    func testStartPlayback_successPath_setsPlaybackData() async throws {
        // Use real crypto to build a valid video that playVideo() can process
        let receiverVault = try makeVault()
        let _ = try generateX25519Keypair(vault: receiverVault).publicKey
        let inboxId = "inbox-playback-\(UUID().uuidString)"
        let derivedPubkey = try deriveInboxX25519Keypair(vault: receiverVault, inboxId: inboxId)

        let sharerVault = try makeVault()
        let _ = try generateX25519Keypair(vault: sharerVault).publicKey
        let _ = try generateSigningKeypair(vault: sharerVault)

        let clientVideoId = "20260226-160000-TEST-001"
        let plaintext = Data("startPlayback success test data".utf8)
        let _ = try generateVideoKey(vault: sharerVault)
        let encrypted = try processChunk(
            vault: sharerVault,
            videoId: clientVideoId,
            chunkIndex: 0,
            videoBytes: plaintext,
            externalSignature: nil,
            provenanceJson: makeProvenanceJSON()
        )
        let wrappedKey = try wrapCurrentVideoKey(vault: sharerVault, contactPubkey: derivedPubkey)

        let mockService = SharedMockVideoService()
        mockService.fetchSharedChunkResults = [0: encrypted.data]

        let video = SharedVideo(
            id: "server-vid-1",
            clientId: clientVideoId,
            wrappedKey: wrappedKey,
            createdAt: Date(),
            chunkCount: 1,
            status: "complete"
        )

        let vm = SharedVideosViewModel(
            inboxId: inboxId,
            accessSecret: Data(repeating: 0x01, count: 32),
            sharerName: "Alice",
            videoService: mockService,
            vault: receiverVault
        )

        await vm.startPlayback(video)

        let playbackData = try XCTUnwrap(vm.playbackData, "playbackData must be set on success")
        XCTAssertEqual(playbackData, plaintext, "Decrypted data must match original plaintext")
        XCTAssertNil(vm.playbackError, "playbackError must be nil on success")
        XCTAssertFalse(vm.isPlaybackLoading, "isPlaybackLoading must be false after completion")
    }

    /// startPlayback failure: sets playbackError and clears playbackData.
    func testStartPlayback_failure_setsPlaybackError() async throws {
        let mockService = SharedMockVideoService()
        // No chunk results configured -- fetchSharedChunk will throw downloadFailed
        let vault = try makeVault()
        let _ = try generateX25519Keypair(vault: vault).publicKey

        let video = SharedVideo(
            id: "server-vid-fail",
            clientId: nil,
            wrappedKey: Data(repeating: 0xFF, count: 1), // Invalid key -- will fail unwrap
            createdAt: Date(),
            chunkCount: 1,
            status: "complete"
        )

        let vm = SharedVideosViewModel(
            inboxId: "test-inbox",
            accessSecret: Data(repeating: 0x01, count: 32),
            sharerName: "Alice",
            videoService: mockService,
            vault: vault
        )

        await vm.startPlayback(video)

        XCTAssertEqual(vm.playbackError, "Unable to play this video. Please try again.",
                        "Failure must show generic playback error message")
        XCTAssertNil(vm.playbackData, "playbackData must be nil on failure")
        XCTAssertFalse(vm.isPlaybackLoading, "isPlaybackLoading must be false after failure")
    }

    // MARK: - Task 3: clearPlayback() Test

    /// clearPlayback resets playbackData and playbackError to nil.
    func testClearPlayback_resetsState() throws {
        let mockService = SharedMockVideoService()
        let vm = try makeViewModel(mockService: mockService)

        // Manually set state to simulate post-playback
        vm.playbackData = Data("some video data".utf8)
        vm.playbackError = "Some error"

        vm.clearPlayback()

        XCTAssertNil(vm.playbackData, "playbackData must be nil after clearPlayback()")
        XCTAssertNil(vm.playbackError, "playbackError must be nil after clearPlayback()")
    }

    // MARK: - Task 4: Multi-Chunk Video Playback (M6)

    /// Multi-chunk (3 chunks) video: encrypt 3 chunks, mock fetchSharedChunk for each,
    /// call playVideo(), assert reassembled plaintext matches concatenation of originals.
    func testPlayVideo_multiChunk_reassemblesCorrectly() async throws {
        // Receiver vault + derived inbox keypair
        let receiverVault = try makeVault()
        let _ = try generateX25519Keypair(vault: receiverVault).publicKey
        let inboxId = "inbox-multi-\(UUID().uuidString)"
        let derivedPubkey = try deriveInboxX25519Keypair(vault: receiverVault, inboxId: inboxId)

        // Sharer vault + keypairs
        let sharerVault = try makeVault()
        let _ = try generateX25519Keypair(vault: sharerVault).publicKey
        let _ = try generateSigningKeypair(vault: sharerVault)

        let clientVideoId = "20260226-170000-MULT-001"
        let _ = try generateVideoKey(vault: sharerVault)

        // Encrypt 3 chunks with different plaintext
        let chunk0Plaintext = Data("Chunk zero: first segment of video data.".utf8)
        let chunk1Plaintext = Data("Chunk one: second segment with more content.".utf8)
        let chunk2Plaintext = Data("Chunk two: final segment wrapping up.".utf8)
        let plaintexts = [chunk0Plaintext, chunk1Plaintext, chunk2Plaintext]
        let provenance = makeProvenanceJSON()

        var encryptedChunks: [EncryptedChunk] = []
        for (i, pt) in plaintexts.enumerated() {
            let enc = try processChunk(
                vault: sharerVault,
                videoId: clientVideoId,
                chunkIndex: UInt32(i),
                videoBytes: pt,
                externalSignature: nil,
                provenanceJson: provenance
            )
            encryptedChunks.append(enc)
        }

        // Wrap key for receiver
        let wrappedKey = try wrapCurrentVideoKey(vault: sharerVault, contactPubkey: derivedPubkey)

        // Configure mock to return encrypted chunk data
        let mockService = SharedMockVideoService()
        for (i, enc) in encryptedChunks.enumerated() {
            mockService.fetchSharedChunkResults[i] = enc.data
        }

        let video = SharedVideo(
            id: "server-multi-vid",
            clientId: clientVideoId,
            wrappedKey: wrappedKey,
            createdAt: Date(),
            chunkCount: 3,
            status: "complete"
        )

        let vm = SharedVideosViewModel(
            inboxId: inboxId,
            accessSecret: Data(repeating: 0x01, count: 32),
            sharerName: "Alice",
            videoService: mockService,
            vault: receiverVault
        )

        let decryptedData = try await vm.playVideo(video)

        let expectedConcatenation = chunk0Plaintext + chunk1Plaintext + chunk2Plaintext
        XCTAssertEqual(decryptedData, expectedConcatenation,
                        "Reassembled 3-chunk plaintext must match concatenation of original chunks")
        XCTAssertEqual(decryptedData.count, expectedConcatenation.count,
                        "Total byte count must match")
    }

    // MARK: - Task 5: Invalid wrappedKey Causes Failure

    /// playVideo with an invalid wrappedKey (1 byte, not valid 92-byte key) must throw.
    func testPlayVideo_invalidWrappedKey_throws() async throws {
        let vault = try makeVault()
        let _ = try generateX25519Keypair(vault: vault).publicKey

        let mockService = SharedMockVideoService()
        let video = SharedVideo(
            id: "server-vid-badkey",
            clientId: nil,
            wrappedKey: Data([0xFF]), // 1 byte -- invalid wrapped key
            createdAt: Date(),
            chunkCount: 1,
            status: "complete"
        )

        let vm = SharedVideosViewModel(
            inboxId: "test-inbox",
            accessSecret: Data(repeating: 0x01, count: 32),
            sharerName: "Alice",
            videoService: mockService,
            vault: vault
        )

        do {
            _ = try await vm.playVideo(video)
            XCTFail("playVideo with invalid wrappedKey must throw")
        } catch {
            // Expected: unwrapContactVideoKey rejects the malformed key
            // The specific error type depends on Rust FFI, but it must not succeed
        }
    }
}
