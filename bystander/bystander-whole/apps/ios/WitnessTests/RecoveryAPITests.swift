import XCTest
@testable import Witness

final class RecoveryAPITests: XCTestCase {

    // MARK: - TempTokenResponse

    func testDecodeTempTokenResponseFromValidJSON() throws {
        let json = """
        {"temp_token": "abc123", "expires_in": 300}
        """.data(using: .utf8)!

        let decoded = try JSONDecoder().decode(TempTokenResponse.self, from: json)

        XCTAssertEqual(decoded.tempToken, "abc123")
        XCTAssertEqual(decoded.expiresIn, 300)
    }

    func testDecodeTempTokenResponseMissingRequiredFieldThrows() {
        let json = """
        {"expires_in": 300}
        """.data(using: .utf8)!

        XCTAssertThrowsError(try JSONDecoder().decode(TempTokenResponse.self, from: json)) { error in
            XCTAssertTrue(error is DecodingError)
        }
    }

    // MARK: - RecoveryBlobsResponse

    func testDecodeRecoveryBlobsResponseWithBlobPresent() throws {
        let json = """
        {"library_key_blob": "base64encodedblob=="}
        """.data(using: .utf8)!

        let decoded = try JSONDecoder().decode(RecoveryBlobsResponse.self, from: json)

        XCTAssertEqual(decoded.libraryKeyBlob, "base64encodedblob==")
    }

    func testDecodeRecoveryBlobsResponseWithNullBlob() throws {
        let json = """
        {"library_key_blob": null}
        """.data(using: .utf8)!

        let decoded = try JSONDecoder().decode(RecoveryBlobsResponse.self, from: json)

        XCTAssertNil(decoded.libraryKeyBlob)
    }

    // MARK: - Enhanced Signup with Recovery Fields (1.3)

    /// Helper: creates an APIClient backed by RecoveryMockURLProtocol.
    private func makeSignupTestClient() -> APIClient {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [RecoveryMockURLProtocol.self]
        let session = URLSession(configuration: config)
        return APIClient(
            baseURL: URL(string: "https://test.example.com")!,
            session: session
        )
    }

    /// Helper: parses the JSON body from a captured URLRequest.
    private func parseBody(_ request: URLRequest) throws -> [String: Any] {
        let data = request.httpBody ?? request.httpBodyStream.flatMap { stream in
            stream.open()
            defer { stream.close() }
            var buffer = [UInt8](repeating: 0, count: 65536)
            let read = stream.read(&buffer, maxLength: buffer.count)
            return read > 0 ? Data(buffer[0..<read]) : nil
        } ?? Data()
        return try JSONSerialization.jsonObject(with: data) as! [String: Any]
    }

    func testSignupNoRecoveryFieldsBodyContainsOnlyEmailAndPassword() async throws {
        RecoveryMockURLProtocol.capturedRequests = []
        RecoveryMockURLProtocol.requestHandler = { request in
            let json = """
            {"user_id":"u1","access_token":"at","refresh_token":"rt","expires_in":3600}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!, statusCode: 201,
                httpVersion: nil, headerFields: nil
            )!
            return (response, json)
        }

        let client = makeSignupTestClient()
        _ = try await client.signup(email: "a@b.com", password: "pass123")

        let captured = try XCTUnwrap(RecoveryMockURLProtocol.capturedRequests.first,
            "Must capture a request")
        let body = try parseBody(captured)
        XCTAssertEqual(body["email"] as? String, "a@b.com")
        XCTAssertEqual(body["password"] as? String, "pass123")
        XCTAssertNil(body["library_key_blob"])
        XCTAssertNil(body["reset_token_hash"])
        XCTAssertNil(body["blob_auth_token_hash"])
        XCTAssertEqual(body.count, 2, "Body should contain only email and password")
    }

    func testSignupWithAllRecoveryFieldsBodyContainsAllFiveFields() async throws {
        RecoveryMockURLProtocol.capturedRequests = []
        RecoveryMockURLProtocol.requestHandler = { request in
            let json = """
            {"user_id":"u1","access_token":"at","refresh_token":"rt","expires_in":3600}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!, statusCode: 201,
                httpVersion: nil, headerFields: nil
            )!
            return (response, json)
        }

        let client = makeSignupTestClient()
        _ = try await client.signup(
            email: "a@b.com",
            password: "pass123",
            libraryKeyBlob: "blob-base64",
            resetTokenHash: "reset-hash-hex",
            blobAuthTokenHash: "blob-auth-hash-hex"
        )

        let captured = try XCTUnwrap(RecoveryMockURLProtocol.capturedRequests.first,
            "Must capture a request")
        let body = try parseBody(captured)
        XCTAssertEqual(body["email"] as? String, "a@b.com")
        XCTAssertEqual(body["password"] as? String, "pass123")
        XCTAssertEqual(body["library_key_blob"] as? String, "blob-base64")
        XCTAssertEqual(body["reset_token_hash"] as? String, "reset-hash-hex")
        XCTAssertEqual(body["blob_auth_token_hash"] as? String, "blob-auth-hash-hex")
        XCTAssertEqual(body.count, 5, "Body should contain all 5 fields")
    }

    func testSignupWithRecoveryFieldsReturns201DecodesAuthResponse() async throws {
        RecoveryMockURLProtocol.requestHandler = { request in
            let json = """
            {"user_id":"user-42","access_token":"tok-abc","refresh_token":"ref-xyz","expires_in":7200}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!, statusCode: 201,
                httpVersion: nil, headerFields: nil
            )!
            return (response, json)
        }

        let client = makeSignupTestClient()
        let result = try await client.signup(
            email: "test@example.com",
            password: "secure",
            libraryKeyBlob: "blob",
            resetTokenHash: "hash1",
            blobAuthTokenHash: "hash2"
        )

        XCTAssertEqual(result.userId, "user-42")
        XCTAssertEqual(result.accessToken, "tok-abc")
        XCTAssertEqual(result.refreshToken, "ref-xyz")
        XCTAssertEqual(result.expiresIn, 7200)
    }

    func testSignupWithRecoveryFieldsReturns409ThrowsConflict() async throws {
        RecoveryMockURLProtocol.requestHandler = { request in
            let json = """
            {"error":"Email already exists","code":"CONFLICT","message":"Duplicate"}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!, statusCode: 409,
                httpVersion: nil, headerFields: nil
            )!
            return (response, json)
        }

        let client = makeSignupTestClient()
        do {
            _ = try await client.signup(
                email: "dupe@example.com",
                password: "pass",
                libraryKeyBlob: "blob",
                resetTokenHash: "hash1",
                blobAuthTokenHash: "hash2"
            )
            XCTFail("Expected APIError.conflict")
        } catch let error as APIError {
            if case .conflict(let message) = error {
                XCTAssertEqual(message, "Email already exists")
            } else {
                XCTFail("Expected conflict, got \(error)")
            }
        }
    }
}

// MARK: - URLProtocol Mock for Recovery API Tests (1.2)

/// Intercepts URLSession requests for testing APIClient methods.
private final class RecoveryMockURLProtocol: URLProtocol {

    /// Handler receives the request and returns (response, data) or throws.
    static var requestHandler: ((URLRequest) throws -> (HTTPURLResponse, Data))?

    /// Captured requests for header/body assertions.
    static var capturedRequests: [URLRequest] = []

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        RecoveryMockURLProtocol.capturedRequests.append(request)

        guard let handler = RecoveryMockURLProtocol.requestHandler else {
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

// MARK: - Recovery API Client Method Tests (1.2)

final class RecoveryAPIClientTests: XCTestCase {

    private var session: URLSession!
    private var apiClient: APIClient!

    override func setUp() {
        super.setUp()
        RecoveryMockURLProtocol.capturedRequests = []
        RecoveryMockURLProtocol.requestHandler = nil

        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [RecoveryMockURLProtocol.self]
        session = URLSession(configuration: config)
        apiClient = APIClient(
            baseURL: URL(string: "https://api.witness.video")!,
            session: session
        )
    }

    override func tearDown() {
        RecoveryMockURLProtocol.capturedRequests = []
        RecoveryMockURLProtocol.requestHandler = nil
        super.tearDown()
    }

    // MARK: - exchangeBlobAuthToken

    func testExchangeBlobAuthTokenReturnsValidResponse() async throws {
        RecoveryMockURLProtocol.requestHandler = { request in
            let json = """
            {"temp_token": "temp-abc-123", "expires_in": 300}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!, statusCode: 200,
                httpVersion: nil, headerFields: nil
            )!
            return (response, json)
        }

        let result = try await apiClient.exchangeBlobAuthToken(
            blobAuthToken: "test-blob-auth-token",
            accessToken: "test-access-token"
        )

        XCTAssertEqual(result.tempToken, "temp-abc-123")
        XCTAssertEqual(result.expiresIn, 300)
    }

    func testExchangeBlobAuthTokenWith401ThrowsUnauthorized() async {
        RecoveryMockURLProtocol.requestHandler = { request in
            let json = """
            {"error": "Invalid blob auth token"}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!, statusCode: 401,
                httpVersion: nil, headerFields: nil
            )!
            return (response, json)
        }

        do {
            _ = try await apiClient.exchangeBlobAuthToken(
                blobAuthToken: "bad-token",
                accessToken: "test-access-token"
            )
            XCTFail("Expected unauthorized error")
        } catch let error as APIError {
            if case .unauthorized = error {
                // Expected
            } else {
                XCTFail("Expected APIError.unauthorized, got \(error)")
            }
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    func testExchangeBlobAuthTokenSetsAuthorizationHeader() async throws {
        RecoveryMockURLProtocol.requestHandler = { request in
            let json = """
            {"temp_token": "t", "expires_in": 60}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!, statusCode: 200,
                httpVersion: nil, headerFields: nil
            )!
            return (response, json)
        }

        _ = try await apiClient.exchangeBlobAuthToken(
            blobAuthToken: "token",
            accessToken: "my-access-token"
        )

        let captured = try XCTUnwrap(RecoveryMockURLProtocol.capturedRequests.first,
            "Must capture a request")
        XCTAssertEqual(
            captured.value(forHTTPHeaderField: "Authorization"),
            "Bearer my-access-token"
        )
    }

    // MARK: - getRecoveryBlobs

    func testGetRecoveryBlobsReturnsValidResponse() async throws {
        RecoveryMockURLProtocol.requestHandler = { request in
            let json = """
            {"library_key_blob": "encrypted-blob-base64"}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!, statusCode: 200,
                httpVersion: nil, headerFields: nil
            )!
            return (response, json)
        }

        let result = try await apiClient.getRecoveryBlobs(
            accessToken: "test-access-token",
            tempToken: "temp-token-123"
        )

        XCTAssertEqual(result.libraryKeyBlob, "encrypted-blob-base64")
    }

    func testGetRecoveryBlobsWith401ThrowsUnauthorized() async {
        RecoveryMockURLProtocol.requestHandler = { request in
            let json = """
            {"error": "Unauthorized"}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!, statusCode: 401,
                httpVersion: nil, headerFields: nil
            )!
            return (response, json)
        }

        do {
            _ = try await apiClient.getRecoveryBlobs(
                accessToken: "expired-token",
                tempToken: "temp-token"
            )
            XCTFail("Expected unauthorized error")
        } catch let error as APIError {
            if case .unauthorized = error {
                // Expected
            } else {
                XCTFail("Expected APIError.unauthorized, got \(error)")
            }
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    func testGetRecoveryBlobsSetsAuthorizationHeader() async throws {
        RecoveryMockURLProtocol.requestHandler = { request in
            let json = """
            {"library_key_blob": null}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!, statusCode: 200,
                httpVersion: nil, headerFields: nil
            )!
            return (response, json)
        }

        _ = try await apiClient.getRecoveryBlobs(
            accessToken: "my-access-token",
            tempToken: "temp"
        )

        let captured = try XCTUnwrap(RecoveryMockURLProtocol.capturedRequests.first,
            "Must capture a request")
        XCTAssertEqual(
            captured.value(forHTTPHeaderField: "Authorization"),
            "Bearer my-access-token"
        )
    }

    func testGetRecoveryBlobsSetsTempTokenHeader() async throws {
        RecoveryMockURLProtocol.requestHandler = { request in
            let json = """
            {"library_key_blob": null}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!, statusCode: 200,
                httpVersion: nil, headerFields: nil
            )!
            return (response, json)
        }

        _ = try await apiClient.getRecoveryBlobs(
            accessToken: "access",
            tempToken: "my-temp-token-xyz"
        )

        let captured = try XCTUnwrap(RecoveryMockURLProtocol.capturedRequests.first,
            "Must capture a request")
        XCTAssertEqual(
            captured.value(forHTTPHeaderField: "X-Temp-Token"),
            "my-temp-token-xyz"
        )
    }

    // MARK: - makeRequest with GET method

    func testGetRecoveryBlobsUsesGETMethodWithNoBody() async throws {
        RecoveryMockURLProtocol.requestHandler = { request in
            let json = """
            {"library_key_blob": null}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!, statusCode: 200,
                httpVersion: nil, headerFields: nil
            )!
            return (response, json)
        }

        _ = try await apiClient.getRecoveryBlobs(
            accessToken: "access",
            tempToken: "temp"
        )

        let captured = try XCTUnwrap(RecoveryMockURLProtocol.capturedRequests.first,
            "Must capture a request")
        XCTAssertEqual(captured.httpMethod, "GET", "getRecoveryBlobs must use GET method")
        XCTAssertNil(captured.httpBody, "GET request must have no body")
        XCTAssertNil(
            captured.value(forHTTPHeaderField: "Content-Type"),
            "GET request must not set Content-Type header"
        )
    }
}
