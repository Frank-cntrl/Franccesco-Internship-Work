import XCTest
import CryptoKit
@testable import Witness

// MARK: - VideoService Tests
//
// Tests for VideoService API methods: createVideo, completeVideo,
// listRecordings, getVideoDetail, downloadChunk, and downloadAndDecryptVideo.
// Uses MockURLProtocol to intercept network requests and verify:
// - Correct HTTP method and endpoint
// - Request body format
// - Response parsing
// - Error handling (401, 404, network errors)
// - Full decrypt pipeline with real Rust FFI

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

// MARK: - Helpers

/// Extract HTTP body data from a URLRequest, reading from httpBodyStream if httpBody is nil.
/// URLSession + URLProtocol may move the body to a stream internally.
private func requestBodyData(_ request: URLRequest) -> Data? {
    if let body = request.httpBody {
        return body
    }
    guard let stream = request.httpBodyStream else { return nil }
    stream.open()
    var data = Data()
    let buffer = UnsafeMutablePointer<UInt8>.allocate(capacity: 1024)
    while stream.hasBytesAvailable {
        let count = stream.read(buffer, maxLength: 1024)
        if count > 0 { data.append(buffer, count: count) }
    }
    buffer.deallocate()
    stream.close()
    return data
}

// MARK: - Test Suite

final class VideoServiceTests: XCTestCase {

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

    // MARK: - createVideo()

    /// createVideo sends POST /videos and parses response.
    func testCreateVideoSuccess() async throws {
        MockURLProtocol.requestHandler = { request in
            XCTAssertEqual(request.httpMethod, "POST")
            XCTAssertEqual(request.url?.path.hasSuffix("/videos"), true,
                "URL path must end with /videos")
            XCTAssertEqual(
                request.value(forHTTPHeaderField: "Authorization"),
                "Bearer test-token"
            )

            let responseJSON = """
            {
                "video_id": "server-uuid-123",
                "client_id": null,
                "upload_url_template": "/videos/server-uuid-123/chunks/{chunk_index}"
            }
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 201,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, responseJSON)
        }

        let result = try await videoService.createVideo(clientId: nil, wrappedVideoKey: nil, accessToken: "test-token")
        XCTAssertEqual(result.videoId, "server-uuid-123")
        XCTAssertTrue(result.uploadUrlTemplate.contains("server-uuid-123"))
    }

    /// createVideo sends client_id in body when provided.
    func testCreateVideoWithClientId() async throws {
        MockURLProtocol.requestHandler = { request in
            // Verify client_id is in the request body
            if let body = requestBodyData(request) {
                let json = try? JSONSerialization.jsonObject(with: body) as? [String: Any]
                XCTAssertEqual(json?["client_id"] as? String, "my-client-id")
            }

            let responseJSON = """
            {
                "video_id": "server-uuid-456",
                "client_id": "my-client-id",
                "upload_url_template": "/videos/server-uuid-456/chunks/{chunk_index}"
            }
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 201,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, responseJSON)
        }

        let result = try await videoService.createVideo(clientId: "my-client-id", wrappedVideoKey: nil, accessToken: "test-token")
        XCTAssertEqual(result.videoId, "server-uuid-456")
    }

    /// createVideo throws unauthorized on 401.
    func testCreateVideoUnauthorized() async {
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
            _ = try await videoService.createVideo(clientId: nil, wrappedVideoKey: nil, accessToken: "bad-token")
            XCTFail("Should throw unauthorized")
        } catch let error as VideoServiceError {
            XCTAssertEqual(error, .unauthorized)
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    /// createVideo with wrappedVideoKey sends both client_id and wrapped_video_key in body.
    func testCreateVideoWithWrappedVideoKeySendsBothFields() async throws {
        let testKeyData = Data(repeating: 0xDE, count: 32)
        let expectedBase64 = testKeyData.base64EncodedString()

        MockURLProtocol.requestHandler = { request in
            // Verify body contains both client_id and wrapped_video_key
            if let body = requestBodyData(request) {
                let json = try? JSONSerialization.jsonObject(with: body) as? [String: Any]
                XCTAssertEqual(json?["client_id"] as? String, "test", "Body must contain client_id")
                XCTAssertEqual(
                    json?["wrapped_video_key"] as? String,
                    expectedBase64,
                    "Body must contain wrapped_video_key as base64"
                )
            } else {
                XCTFail("Request body must not be nil when wrappedVideoKey is provided")
            }

            let responseJSON = """
            {
                "video_id": "vid-with-key",
                "client_id": "test",
                "upload_url_template": "/videos/vid-with-key/chunks/{chunk_index}"
            }
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 201,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, responseJSON)
        }

        let result = try await videoService.createVideo(
            clientId: "test",
            wrappedVideoKey: testKeyData,
            accessToken: "test-token"
        )
        XCTAssertEqual(result.videoId, "vid-with-key")
    }

    /// createVideo with wrappedVideoKey nil sends only client_id (no wrapped_library_key).
    func testCreateVideoWithNilWrappedVideoKeySendsOnlyClientId() async throws {
        MockURLProtocol.requestHandler = { request in
            // Verify body contains client_id but NOT wrapped_library_key
            if let body = requestBodyData(request) {
                let json = try? JSONSerialization.jsonObject(with: body) as? [String: Any]
                XCTAssertEqual(json?["client_id"] as? String, "test", "Body must contain client_id")
                XCTAssertNil(
                    json?["wrapped_library_key"],
                    "Body must NOT contain wrapped_library_key when wrappedVideoKey is nil"
                )
            } else {
                XCTFail("Request body must not be nil when clientId is provided")
            }

            let responseJSON = """
            {
                "video_id": "vid-no-key",
                "client_id": "test",
                "upload_url_template": "/videos/vid-no-key/chunks/{chunk_index}"
            }
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 201,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, responseJSON)
        }

        let result = try await videoService.createVideo(
            clientId: "test",
            wrappedVideoKey: nil,
            accessToken: "test-token"
        )
        XCTAssertEqual(result.videoId, "vid-no-key")
    }

    // MARK: - completeVideo()

    /// completeVideo sends POST /videos/:videoId/complete with only total_chunks (no wrapped_library_key).
    func testCompleteVideoSendsOnlyTotalChunks() async throws {
        MockURLProtocol.requestHandler = { request in
            XCTAssertEqual(request.httpMethod, "POST")
            XCTAssertEqual(request.url?.path.contains("/videos/vid-123/complete"), true,
                "URL path must contain /videos/vid-123/complete")
            XCTAssertEqual(
                request.value(forHTTPHeaderField: "Authorization"),
                "Bearer test-token"
            )

            // Verify body contains only total_chunks, NOT wrapped_library_key
            if let body = requestBodyData(request) {
                let json = try? JSONSerialization.jsonObject(with: body) as? [String: Any]
                XCTAssertEqual(json?["total_chunks"] as? Int, 5)
                XCTAssertNil(
                    json?["wrapped_library_key"],
                    "completeVideo must NOT send wrapped_library_key (moved to createVideo)"
                )
            } else {
                XCTFail("Request body must not be nil")
            }

            let responseJSON = """
            {"video_id": "vid-123", "status": "complete", "total_chunks": 5}
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, responseJSON)
        }

        try await videoService.completeVideo(
            videoId: "vid-123",
            totalChunks: 5,
            accessToken: "test-token"
        )
        // No throw = success
    }

    /// completeVideo throws videoNotFound on 404.
    func testCompleteVideoNotFound() async {
        MockURLProtocol.requestHandler = { request in
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 404,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, Data())
        }

        do {
            try await videoService.completeVideo(
                videoId: "nonexistent",
                totalChunks: 1,
                accessToken: "test-token"
            )
            XCTFail("Should throw videoNotFound")
        } catch let error as VideoServiceError {
            XCTAssertEqual(error, .videoNotFound)
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    /// completeVideo throws unauthorized on 401.
    func testCompleteVideoUnauthorized() async {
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
            try await videoService.completeVideo(
                videoId: "vid-123",
                totalChunks: 1,
                accessToken: "bad-token"
            )
            XCTFail("Should throw unauthorized")
        } catch let error as VideoServiceError {
            XCTAssertEqual(error, .unauthorized)
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    // MARK: - listRecordings()

    /// listRecordings parses video list JSON correctly.
    func testListRecordingsSuccess() async throws {
        MockURLProtocol.requestHandler = { request in
            XCTAssertEqual(request.httpMethod, "GET")
            XCTAssertTrue(request.url?.path.hasSuffix("/videos") ?? false)
            XCTAssertEqual(
                request.value(forHTTPHeaderField: "Authorization"),
                "Bearer test-token"
            )

            let responseJSON = """
            {
                "videos": [
                    {
                        "id": "vid-1",
                        "client_id": "20260226-120000-ABCD-001",
                        "status": "complete",
                        "total_chunks": 3,
                        "created_at": 1740484800000,
                        "completed_at": 1740484900000,
                        "wrapped_video_key": "dGVzdHdyYXBwZWRrZXk="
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

        let videos = try await videoService.listRecordings(accessToken: "test-token")
        XCTAssertEqual(videos.count, 1)
        XCTAssertEqual(videos[0].id, "vid-1")
        XCTAssertEqual(videos[0].clientId, "20260226-120000-ABCD-001")
        XCTAssertEqual(videos[0].chunkCount, 3)
        XCTAssertEqual(videos[0].status, "complete")
        // wrapped_video_key "base64encodedkey==" is valid base64 -> should decode
        let wrappedKey = try XCTUnwrap(videos[0].wrappedVideoKey, "wrappedVideoKey must be decoded from base64")
        XCTAssertGreaterThan(wrappedKey.count, 0, "wrappedVideoKey must not be empty")
    }

    /// listRecordings returns empty array when server returns no videos.
    func testListRecordingsEmptyList() async throws {
        MockURLProtocol.requestHandler = { request in
            let responseJSON = """
            {"videos": []}
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, responseJSON)
        }

        let videos = try await videoService.listRecordings(accessToken: "test-token")
        XCTAssertTrue(videos.isEmpty, "Empty video list must return empty array")
    }

    /// listRecordings throws unauthorized on 401.
    func testListRecordingsUnauthorized() async {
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
            _ = try await videoService.listRecordings(accessToken: "bad-token")
            XCTFail("Should throw unauthorized")
        } catch let error as VideoServiceError {
            XCTAssertEqual(error, .unauthorized)
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    // MARK: - getVideoDetail()

    /// getVideoDetail parses video detail JSON correctly.
    func testGetVideoDetailSuccess() async throws {
        MockURLProtocol.requestHandler = { request in
            XCTAssertEqual(request.httpMethod, "GET")
            XCTAssertTrue(request.url?.path.hasSuffix("/videos/vid-1") ?? false)

            let responseJSON = """
            {
                "video_id": "vid-1",
                "status": "complete",
                "total_chunks": 3,
                "created_at": 1740484800000,
                "completed_at": null,
                "is_owner": true,
                "chunks": [
                    {"chunk_index": 0, "size_bytes": 1024, "uploaded_at": 1740484800000},
                    {"chunk_index": 1, "size_bytes": 2048, "uploaded_at": 1740484801000}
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

        let detail = try await videoService.getVideoDetail(
            videoId: "vid-1", accessToken: "test-token"
        )
        XCTAssertEqual(detail.videoId, "vid-1")
        XCTAssertEqual(detail.chunkCount, 3)
        XCTAssertEqual(detail.chunks.count, 2)
        XCTAssertTrue(detail.isOwner)
        // Verify chunks are parsed with correct indices
        let sortedChunks = detail.chunks.sorted { $0.chunkIndex < $1.chunkIndex }
        XCTAssertEqual(sortedChunks[0].chunkIndex, 0)
        XCTAssertEqual(sortedChunks[0].sizeBytes, 1024)
        XCTAssertEqual(sortedChunks[1].chunkIndex, 1)
        XCTAssertEqual(sortedChunks[1].sizeBytes, 2048)
    }

    /// getVideoDetail throws videoNotFound on 404.
    func testGetVideoDetailNotFound() async {
        MockURLProtocol.requestHandler = { request in
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 404,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, Data())
        }

        do {
            _ = try await videoService.getVideoDetail(
                videoId: "nonexistent", accessToken: "test-token"
            )
            XCTFail("Should throw videoNotFound")
        } catch let error as VideoServiceError {
            XCTAssertEqual(error, .videoNotFound)
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    // MARK: - downloadChunk()

    /// downloadChunk returns binary data on 200.
    func testDownloadChunkSuccess() async throws {
        let expectedData = Data(repeating: 0xFF, count: 1024)

        MockURLProtocol.requestHandler = { request in
            XCTAssertEqual(request.httpMethod, "GET")
            XCTAssertTrue(request.url?.path.hasSuffix("/videos/vid-1/chunks/0") ?? false)
            XCTAssertEqual(
                request.value(forHTTPHeaderField: "Authorization"),
                "Bearer test-token"
            )

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, expectedData)
        }

        let data = try await videoService.downloadChunk(
            videoId: "vid-1", chunkIndex: 0, accessToken: "test-token"
        )
        XCTAssertEqual(data.count, 1024)
        XCTAssertEqual(data, expectedData)
    }

    /// downloadChunk sets 60s timeout on the request.
    func testDownloadChunkTimeout() async throws {
        MockURLProtocol.requestHandler = { request in
            XCTAssertEqual(
                request.timeoutInterval, 60,
                "downloadChunk must set 60s timeout for large chunk downloads"
            )

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, Data(count: 100))
        }

        _ = try await videoService.downloadChunk(
            videoId: "vid-1", chunkIndex: 0, accessToken: "test-token"
        )
    }

    /// downloadChunk throws unauthorized on 401.
    func testDownloadChunkUnauthorized() async {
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
            _ = try await videoService.downloadChunk(
                videoId: "vid-1", chunkIndex: 0, accessToken: "bad-token"
            )
            XCTFail("Should throw unauthorized")
        } catch let error as VideoServiceError {
            XCTAssertEqual(error, .unauthorized)
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    // MARK: - downloadAndDecryptVideo() pipeline

    /// Helper: create an initialized vault with a video key.
    private func makeVaultWithVideoKey() throws -> (CryptoVault, Data) {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        let wrappedVideoKey = try generateVideoKey(vault: vault)
        return (vault, wrappedVideoKey)
    }

    /// Helper: encrypt a chunk using the real Rust vault.
    private func encryptTestChunk(
        vault: CryptoVault,
        videoId: String,
        chunkIndex: UInt32,
        videoData: Data
    ) throws -> EncryptedChunk {
        let signer = P256.Signing.PrivateKey()
        let pubKeyBase64url = signer.publicKey.x963Representation
            .base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")

        let provenance = ProvenanceInput(
            session_id: "test-session",
            chunk_index: chunkIndex,
            total: nil,
            os_timestamp: Int64(Date().timeIntervalSince1970 * 1000),
            gps_timestamp: nil,
            gps_lat: nil,
            gps_lon: nil,
            gps_accuracy: nil,
            gps_altitude: nil,
            algorithm: "P-256",
            device_public_key: pubKeyBase64url,
            device_manufacturer: nil,
            device_model: nil,
            os_version: nil,
            camera_position: nil
        )
        let provenanceJson = try JSONEncoder().encode(provenance)

        let signingInput = try computeSigningInput(provenanceJson: provenanceJson, videoBytes: videoData)
        let signature = try signer.signature(for: signingInput).derRepresentation

        return try processChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: chunkIndex,
            videoBytes: videoData,
            externalSignature: signature,
            provenanceJson: provenanceJson
        )
    }

    /// Full download+decrypt pipeline: encrypts 2 chunks, mocks server responses,
    /// calls downloadAndDecryptVideo, and verifies reassembled plaintext matches original.
    func testDownloadAndDecryptVideoPipeline() async throws {
        let videoId = "test-vid"
        let (vault, wrappedVideoKey) = try makeVaultWithVideoKey()

        // Encrypt 2 chunks with real Rust FFI
        let originalData0 = Data("chunk zero video data here!!".utf8)
        let originalData1 = Data("chunk one video data follows".utf8)

        let encrypted0 = try encryptTestChunk(
            vault: vault, videoId: videoId, chunkIndex: 0, videoData: originalData0
        )
        let encrypted1 = try encryptTestChunk(
            vault: vault, videoId: videoId, chunkIndex: 1, videoData: originalData1
        )

        // Mock server: getVideoDetail returns chunk metadata, downloadChunk returns encrypted data
        MockURLProtocol.requestHandler = { request in
            let path = request.url!.path

            if path.hasSuffix("/videos/\(videoId)") && !path.contains("/chunks/") {
                // GET /videos/:videoId -> video detail
                let responseJSON = """
                {
                    "video_id": "\(videoId)",
                    "status": "complete",
                    "total_chunks": 2,
                    "created_at": 1740484800000,
                    "completed_at": 1740484900000,
                    "is_owner": true,
                    "chunks": [
                        {"chunk_index": 0, "size_bytes": \(encrypted0.data.count), "uploaded_at": 1740484800000},
                        {"chunk_index": 1, "size_bytes": \(encrypted1.data.count), "uploaded_at": 1740484801000}
                    ]
                }
                """.data(using: .utf8)!

                let response = HTTPURLResponse(
                    url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil
                )!
                return (response, responseJSON)
            } else if path.contains("/chunks/0") {
                // GET /videos/:videoId/chunks/0 -> encrypted chunk 0
                let response = HTTPURLResponse(
                    url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil
                )!
                return (response, encrypted0.data)
            } else if path.contains("/chunks/1") {
                // GET /videos/:videoId/chunks/1 -> encrypted chunk 1
                let response = HTTPURLResponse(
                    url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil
                )!
                return (response, encrypted1.data)
            } else {
                XCTFail("Unexpected request path: \(path)")
                let response = HTTPURLResponse(
                    url: request.url!, statusCode: 500, httpVersion: nil, headerFields: nil
                )!
                return (response, Data())
            }
        }

        // Call the full pipeline
        let decryptedData = try await videoService.downloadAndDecryptVideo(
            videoId: videoId,
            wrappedVideoKey: wrappedVideoKey,
            vault: vault,
            accessToken: "test-token"
        )

        // Verify reassembled plaintext matches original chunks concatenated
        var expected = Data()
        expected.append(originalData0)
        expected.append(originalData1)

        XCTAssertEqual(
            decryptedData, expected,
            "Reassembled decrypted video must match original chunk data concatenated in order"
        )
    }

    // MARK: - signRequest() throw propagation

    /// When deviceSigner.sign() throws, createVideo propagates the error (not silent swallow).
    func testCreateVideoThrowsWhenSignerFails() async {
        let signer = FailingDeviceSigner()
        let signingService = VideoService(
            baseURL: URL(string: "https://api.witness.video")!,
            session: session,
            deviceSigner: signer
        )

        // No request handler needed — signRequest should throw before network call
        MockURLProtocol.requestHandler = { _ in
            XCTFail("Network request should not be made when signing fails")
            let response = HTTPURLResponse(
                url: URL(string: "https://api.witness.video/videos")!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, Data())
        }

        do {
            _ = try await signingService.createVideo(
                clientId: "test",
                wrappedVideoKey: nil,
                accessToken: "test-token"
            )
            XCTFail("Should throw when signer fails")
        } catch is SigningError {
            // Expected — signing error propagated
        } catch {
            // Any error is acceptable as long as it's thrown (not swallowed)
        }
    }

    /// When deviceSigner.sign() throws, completeVideo propagates the error.
    func testCompleteVideoThrowsWhenSignerFails() async {
        let signer = FailingDeviceSigner()
        let signingService = VideoService(
            baseURL: URL(string: "https://api.witness.video")!,
            session: session,
            deviceSigner: signer
        )

        MockURLProtocol.requestHandler = { _ in
            XCTFail("Network request should not be made when signing fails")
            let response = HTTPURLResponse(
                url: URL(string: "https://api.witness.video/videos/vid/complete")!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, Data())
        }

        do {
            try await signingService.completeVideo(
                videoId: "vid-123",
                totalChunks: 5,
                accessToken: "test-token"
            )
            XCTFail("Should throw when signer fails")
        } catch is SigningError {
            // Expected — signing error propagated
        } catch {
            // Any error is acceptable as long as it's thrown (not swallowed)
        }
    }
}

// MARK: - Test Double

/// A device signer that always throws, for testing error propagation.
private final class FailingDeviceSigner: DeviceSignerProtocol {
    var publicKey: Data { Data() }
    var algorithm: String { "P-256" }

    func sign(data: Data) throws -> Data {
        throw SigningError.signingFailed
    }
}
