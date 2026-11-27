import XCTest
@testable import Witness

// MARK: - Test Rationale: H1 + H6 -- APIClient Response Handling + signRequest Failure
//
// H1: Tests that APIClient.perform<T>() maps HTTP status codes to the correct
//     APIError cases and parses error messages from the response body.
// H6: Tests that signRequest failure prevents the request from being sent,
//     rather than silently proceeding unsigned.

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

// MARK: - Mock Device Signer

private class APIMockDeviceSigner: DeviceSignerProtocol {
    let publicKey = Data(repeating: 0xAA, count: 32)
    let algorithm = "es256"

    func sign(data: Data) throws -> Data {
        return Data(repeating: 0xBB, count: 64)
    }
}

// MARK: - Failing Device Signer

private class FailingDeviceSigner: DeviceSignerProtocol {
    let publicKey = Data(repeating: 0xCC, count: 32)
    let algorithm = "es256"

    func sign(data: Data) throws -> Data {
        throw NSError(domain: "test.signer", code: 42, userInfo: [NSLocalizedDescriptionKey: "Signing hardware unavailable"])
    }
}

// MARK: - Test Suite

final class APIClientResponseTests: XCTestCase {

    private var client: APIClient!
    private var session: URLSession!

    override func setUp() {
        super.setUp()
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [MockURLProtocol.self]
        session = URLSession(configuration: config)
        client = APIClient(
            baseURL: URL(string: "https://api.witness.video")!,
            session: session
        )
    }

    override func tearDown() {
        MockURLProtocol.requestHandler = nil
        super.tearDown()
    }

    // MARK: - H1: 200 Success with Valid JSON

    /// 200 response with valid AuthResponse JSON is parsed correctly.
    func testLoginSuccess200ParsesResponse() async throws {
        MockURLProtocol.requestHandler = { request in
            let json = """
            {
                "user_id": "user-abc-123",
                "access_token": "jwt-access-token",
                "refresh_token": "jwt-refresh-token",
                "expires_in": 3600
            }
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, json)
        }

        let result = try await client.login(email: "test@example.com", password: "password123")
        XCTAssertEqual(result.userId, "user-abc-123")
        XCTAssertEqual(result.accessToken, "jwt-access-token")
        XCTAssertEqual(result.refreshToken, "jwt-refresh-token")
        XCTAssertEqual(result.expiresIn, 3600)
    }

    // MARK: - H1: 400 Bad Request

    /// 400 response throws APIError.badRequest with message.
    func testLogin400ThrowsBadRequest() async {
        MockURLProtocol.requestHandler = { request in
            let json = """
            {"error": "Invalid email format"}
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 400,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, json)
        }

        do {
            _ = try await client.login(email: "bad", password: "pass")
            XCTFail("Should throw on 400")
        } catch let error as APIError {
            XCTAssertEqual(error, .badRequest(message: "Invalid email format"))
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    // MARK: - H1: 401 Unauthorized

    /// 401 response throws APIError.unauthorized with message.
    func testLogin401ThrowsUnauthorized() async {
        MockURLProtocol.requestHandler = { request in
            let json = """
            {"error": "Invalid credentials"}
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 401,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, json)
        }

        do {
            _ = try await client.login(email: "test@example.com", password: "wrong")
            XCTFail("Should throw on 401")
        } catch let error as APIError {
            XCTAssertEqual(error, .unauthorized(message: "Invalid credentials"))
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    // MARK: - H1: 409 Conflict

    /// 409 response throws APIError.conflict with message.
    func testSignup409ThrowsConflict() async {
        MockURLProtocol.requestHandler = { request in
            let json = """
            {"error": "Email already exists"}
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 409,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, json)
        }

        do {
            _ = try await client.signup(email: "taken@example.com", password: "pass")
            XCTFail("Should throw on 409")
        } catch let error as APIError {
            XCTAssertEqual(error, .conflict(message: "Email already exists"))
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    // MARK: - H1: 500 Server Error

    /// 500 response throws APIError.serverError with status code and message.
    func testLogin500ThrowsServerError() async {
        MockURLProtocol.requestHandler = { request in
            let json = """
            {"error": "Internal server error"}
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 500,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, json)
        }

        do {
            _ = try await client.login(email: "test@example.com", password: "pass")
            XCTFail("Should throw on 500")
        } catch let error as APIError {
            XCTAssertEqual(error, .serverError(statusCode: 500, message: "Internal server error"))
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    // MARK: - H1: Malformed JSON

    /// 200 response with invalid JSON throws APIError.decodingError.
    func testLogin200MalformedJSONThrowsDecodingError() async {
        MockURLProtocol.requestHandler = { request in
            let badJSON = "not valid json {{{".data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, badJSON)
        }

        do {
            _ = try await client.login(email: "test@example.com", password: "pass")
            XCTFail("Should throw on malformed JSON")
        } catch let error as APIError {
            XCTAssertEqual(error, .decodingError)
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    // MARK: - H1: Error Message Extraction

    /// Error response body's "error" field is extracted into the APIError message.
    func testErrorMessageExtractedFromResponseBody() async {
        MockURLProtocol.requestHandler = { request in
            let json = """
            {"error": "Email already exists"}
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 400,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, json)
        }

        do {
            _ = try await client.signup(email: "taken@example.com", password: "pass")
            XCTFail("Should throw on 400")
        } catch let error as APIError {
            if case .badRequest(let message) = error {
                XCTAssertEqual(message, "Email already exists",
                    "Error message should be extracted from response body")
            } else {
                XCTFail("Expected badRequest, got \(error)")
            }
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    // MARK: - H6: signRequest Failure Prevents Request

    /// When device signer throws, signup() throws and the request is NOT sent.
    func testSignRequestFailurePreventsRequest() async {
        let failingSigner = FailingDeviceSigner()
        let failClient = APIClient(
            baseURL: URL(string: "https://api.witness.video")!,
            session: session,
            deviceSigner: failingSigner
        )

        var requestSent = false
        MockURLProtocol.requestHandler = { request in
            requestSent = true
            let json = """
            {
                "user_id": "user-1",
                "access_token": "tok",
                "refresh_token": "ref",
                "expires_in": 3600
            }
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, json)
        }

        do {
            _ = try await failClient.signup(email: "test@example.com", password: "pass")
            XCTFail("Should throw when signer fails")
        } catch {
            // Expected: signing error propagated
            XCTAssertFalse(requestSent, "Request must NOT be sent when signing fails")
        }
    }

    // MARK: - refreshToken: 200 Success

    /// refreshToken 200 response with valid TokenRefreshResponse JSON is parsed correctly.
    func testRefreshTokenSuccess200ParsesResponse() async throws {
        MockURLProtocol.requestHandler = { request in
            XCTAssertEqual(request.httpMethod, "POST")
            XCTAssertTrue(request.url?.path.hasSuffix("/auth/refresh") ?? false,
                "URL path should end with /auth/refresh, got: \(request.url?.path ?? "nil")")

            let json = """
            {
                "access_token": "new-access-token",
                "refresh_token": "new-refresh-token",
                "expires_in": 7200
            }
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, json)
        }

        let result = try await client.refreshToken(refreshToken: "old-refresh-token")
        XCTAssertEqual(result.accessToken, "new-access-token")
        XCTAssertEqual(result.refreshToken, "new-refresh-token")
        XCTAssertEqual(result.expiresIn, 7200)
    }

    // MARK: - refreshToken: 401 Unauthorized

    /// refreshToken 401 response throws APIError.unauthorized.
    func testRefreshToken401ThrowsUnauthorized() async {
        MockURLProtocol.requestHandler = { request in
            let json = """
            {"error": "Token expired"}
            """.data(using: .utf8)!

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 401,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, json)
        }

        do {
            _ = try await client.refreshToken(refreshToken: "expired-token")
            XCTFail("Should throw on 401")
        } catch let error as APIError {
            XCTAssertEqual(error, .unauthorized(message: "Token expired"))
            // Verify the error contains the server's message, not a default
            if case .unauthorized(let message) = error {
                XCTAssertEqual(message, "Token expired")
            }
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    // MARK: - logout: 200 Success

    /// logout 200 response completes without throwing.
    func testLogoutSuccess200DoesNotThrow() async throws {
        var capturedRequest: URLRequest?
        MockURLProtocol.requestHandler = { request in
            capturedRequest = request

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, "{}".data(using: .utf8)!)
        }

        try await client.logout(accessToken: "my-access-token", refreshToken: "my-refresh-token")

        // Verify the request was sent with correct method and authorization
        XCTAssertEqual(capturedRequest?.httpMethod, "POST")
        XCTAssertEqual(capturedRequest?.value(forHTTPHeaderField: "Authorization"),
                       "Bearer my-access-token")
    }

    // MARK: - logout: 500 Server Error (still succeeds)

    /// logout swallows server errors (match Android behavior: local logout always succeeds).
    func testLogout500DoesNotThrow() async throws {
        MockURLProtocol.requestHandler = { request in
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 500,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, """
            {"error": "Internal server error"}
            """.data(using: .utf8)!)
        }

        // Should NOT throw even on 500 — logout always succeeds locally
        try await client.logout(accessToken: "tok", refreshToken: "ref")
        // If we reach here, the test passes (no throw)
        XCTAssertTrue(true, "logout should complete without throwing on 500")
    }

    // MARK: - logout: Request body contains refresh_token

    /// logout sends refresh_token in the request body.
    func testLogoutSendsRefreshTokenInBody() async throws {
        var capturedBody: [String: Any]?
        MockURLProtocol.requestHandler = { request in
            if let bodyData = request.httpBody ?? request.httpBodyStream.flatMap({ stream in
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
            }) {
                capturedBody = try? JSONSerialization.jsonObject(with: bodyData) as? [String: Any]
            }

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, "{}".data(using: .utf8)!)
        }

        try await client.logout(accessToken: "access", refreshToken: "the-refresh-token")

        XCTAssertNotNil(capturedBody, "logout body should not be nil")
        XCTAssertEqual(capturedBody?["refresh_token"] as? String, "the-refresh-token")
    }

    // MARK: - registerDeviceKey: 200 Success

    /// registerDeviceKey 200 response completes without throwing.
    func testRegisterDeviceKeySuccess200DoesNotThrow() async throws {
        var capturedRequest: URLRequest?
        MockURLProtocol.requestHandler = { request in
            capturedRequest = request

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, "{}".data(using: .utf8)!)
        }

        try await client.registerDeviceKey(
            signingPublicKey: "base64-encoded-key",
            accessToken: "my-jwt",
            tempToken: "my-temp-token"
        )

        // Verify the request was sent to correct endpoint with correct headers
        XCTAssertEqual(capturedRequest?.httpMethod, "PUT")
        XCTAssertTrue(capturedRequest?.url?.path.hasSuffix("/users/signing_key") ?? false,
            "URL path should end with /users/signing_key")
        XCTAssertEqual(capturedRequest?.value(forHTTPHeaderField: "Authorization"), "Bearer my-jwt")
        XCTAssertEqual(capturedRequest?.value(forHTTPHeaderField: "X-Temp-Token"), "my-temp-token")
    }

    // MARK: - registerDeviceKey: 201 Created (also success)

    /// registerDeviceKey 201 response (key created) completes without throwing.
    func testRegisterDeviceKey201DoesNotThrow() async throws {
        MockURLProtocol.requestHandler = { request in
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 201,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, "{}".data(using: .utf8)!)
        }

        // 201 is within the success range (200...201)
        try await client.registerDeviceKey(
            signingPublicKey: "key-data",
            accessToken: "jwt",
            tempToken: "temp"
        )
        XCTAssertTrue(true, "registerDeviceKey should succeed on 201")
    }

    // MARK: - registerDeviceKey: 409 Conflict (key already registered)

    /// registerDeviceKey 409 response throws serverError (not in 200...201 range).
    func testRegisterDeviceKey409ThrowsServerError() async {
        MockURLProtocol.requestHandler = { request in
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 409,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, """
            {"error": "Key already registered"}
            """.data(using: .utf8)!)
        }

        do {
            try await client.registerDeviceKey(
                signingPublicKey: "existing-key",
                accessToken: "jwt",
                tempToken: "temp"
            )
            XCTFail("Should throw on 409")
        } catch let error as APIError {
            // registerDeviceKey uses its own status check (not perform<T>),
            // so any non-200/201 throws serverError with the status code
            if case .serverError(let statusCode, let message) = error {
                XCTAssertEqual(statusCode, 409)
                XCTAssertEqual(message, "Failed to register device key")
            } else {
                XCTFail("Expected serverError, got \(error)")
            }
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    // MARK: - registerDeviceKey: 500 Server Error

    /// registerDeviceKey 500 response throws serverError.
    func testRegisterDeviceKey500ThrowsServerError() async {
        MockURLProtocol.requestHandler = { request in
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 500,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, "{}".data(using: .utf8)!)
        }

        do {
            try await client.registerDeviceKey(
                signingPublicKey: "key",
                accessToken: "jwt",
                tempToken: "temp"
            )
            XCTFail("Should throw on 500")
        } catch let error as APIError {
            if case .serverError(let statusCode, _) = error {
                XCTAssertEqual(statusCode, 500)
            } else {
                XCTFail("Expected serverError, got \(error)")
            }
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }
}
