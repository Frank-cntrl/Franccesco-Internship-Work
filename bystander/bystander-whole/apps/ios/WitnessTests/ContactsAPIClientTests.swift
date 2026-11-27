import XCTest
@testable import Witness

// MARK: - Test Rationale: 3.1 -- Contacts API Client
//
// Spec requirements tested:
// - createInbox sends correct body shape and headers (JWT, device signature)
// - checkInboxStatus sends X-Revoke-Token header with base64url(revokeToken)
// - checkInboxStatus parses { claimed: true, x25519_pubkey: "..." } correctly
// - checkInboxStatus parses { claimed: false, x25519_pubkey: null } correctly
// - uploadWrappedKeys sends correct shares array format
// - 404 response -> appropriate error (not crash)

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

private class ContactsMockDeviceSigner: DeviceSignerProtocol {
    let publicKey = Data(repeating: 0xAA, count: 32)
    let algorithm = "es256"
    var lastSignedData: Data?

    func sign(data: Data) throws -> Data {
        lastSignedData = data
        // Return a deterministic fake signature
        return Data(repeating: 0xBB, count: 64)
    }
}

// MARK: - Failing Device Signer

private class ContactsFailingDeviceSigner: DeviceSignerProtocol {
    let publicKey = Data(repeating: 0xCC, count: 32)
    let algorithm = "es256"

    func sign(data: Data) throws -> Data {
        throw NSError(domain: "test.signer", code: 42, userInfo: [NSLocalizedDescriptionKey: "Signing hardware unavailable"])
    }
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

final class ContactsAPIClientTests: XCTestCase {

    private var client: ContactsAPIClient!
    private var session: URLSession!
    private var mockSigner: ContactsMockDeviceSigner!

    override func setUp() {
        super.setUp()
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [MockURLProtocol.self]
        session = URLSession(configuration: config)
        mockSigner = ContactsMockDeviceSigner()
        client = ContactsAPIClient(
            baseURL: URL(string: "https://api.witness.video")!,
            session: session,
            deviceSigner: mockSigner
        )
    }

    override func tearDown() {
        MockURLProtocol.requestHandler = nil
        super.tearDown()
    }

    // MARK: - createInbox

    /// createInbox sends POST /inboxes with revoke_token_hash in body and correct headers.
    func testCreateInboxSendsCorrectBodyAndHeaders() async throws {
        MockURLProtocol.requestHandler = { request in
            // Verify HTTP method and endpoint
            XCTAssertEqual(request.httpMethod, "POST")
            XCTAssertTrue(request.url?.path.hasSuffix("/inboxes") ?? false,
                "URL path should end with /inboxes, got: \(request.url?.path ?? "nil")")

            // Verify Authorization header
            XCTAssertEqual(
                request.value(forHTTPHeaderField: "Authorization"),
                "Bearer test-jwt-token"
            )

            // Verify Content-Type
            XCTAssertEqual(
                request.value(forHTTPHeaderField: "Content-Type"),
                "application/json"
            )

            // Verify device signature header is present and non-empty (POST request)
            XCTAssertFalse(request.value(forHTTPHeaderField: "X-Device-Signature")?.isEmpty ?? true,
                "POST request should have non-empty device signature")

            // Verify body contains revoke_token_hash
            if let body = requestBodyData(request) {
                let json = try? JSONSerialization.jsonObject(with: body) as? [String: Any]
                XCTAssertEqual(json?["revoke_token_hash"] as? String, "abc123hex",
                    "Body must contain revoke_token_hash")
            } else {
                XCTFail("Request body must not be nil")
            }

            let responseJSON = """
            {
                "inbox_id": "inbox-uuid-456",
                "locator": "witness.video/i/inbox-uuid-456"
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

        let result = try await client.createInbox(
            revokeTokenHash: "abc123hex",
            accessToken: "test-jwt-token"
        )
        XCTAssertEqual(result.inboxId, "inbox-uuid-456")
        XCTAssertEqual(result.locator, "witness.video/i/inbox-uuid-456")
    }

    // MARK: - checkInboxStatus

    /// checkInboxStatus sends GET with X-Revoke-Token header as base64url of raw bytes.
    func testCheckInboxStatusSendsRevokeTokenHeader() async throws {
        let revokeToken = Data([0xfb, 0xff, 0xfe, 0x01, 0x02])
        let expectedBase64url = revokeToken.base64urlEncodedString()

        MockURLProtocol.requestHandler = { request in
            // Verify HTTP method
            XCTAssertEqual(request.httpMethod, "GET")

            // Verify URL contains inbox ID
            XCTAssertTrue(request.url?.path.contains("/inboxes/inbox-123") ?? false,
                "URL should contain inbox ID, got: \(request.url?.path ?? "nil")")

            // Verify X-Revoke-Token header
            XCTAssertEqual(
                request.value(forHTTPHeaderField: "X-Revoke-Token"),
                expectedBase64url,
                "X-Revoke-Token must be base64url of raw bytes"
            )

            // GET request should NOT have device signature
            XCTAssertNil(request.value(forHTTPHeaderField: "X-Device-Signature"),
                "GET request should not have device signature")

            let responseJSON = """
            {
                "claimed": true,
                "x25519_pubkey": "dGVzdC1wdWJrZXktZGF0YQ"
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

        let result = try await client.checkInboxStatus(
            inboxId: "inbox-123",
            revokeToken: revokeToken,
            accessToken: nil
        )
        XCTAssertTrue(result.claimed)
        let pubkey = try XCTUnwrap(result.x25519Pubkey, "x25519Pubkey must be present when claimed")
        XCTAssertGreaterThan(pubkey.count, 0, "x25519Pubkey must not be empty")
    }

    /// checkInboxStatus parses claimed=true with x25519_pubkey correctly.
    func testCheckInboxStatusParsesClaimed() async throws {
        // base64url for "test-key-bytes" -> dGVzdC1rZXktYnl0ZXM
        let pubkeyBase64url = "dGVzdC1rZXktYnl0ZXM"

        MockURLProtocol.requestHandler = { request in
            let responseJSON = """
            {
                "claimed": true,
                "x25519_pubkey": "\(pubkeyBase64url)"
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

        let result = try await client.checkInboxStatus(
            inboxId: "inbox-123",
            revokeToken: Data([0x01]),
            accessToken: nil
        )
        XCTAssertTrue(result.claimed)
        // "test-key-bytes" in UTF-8
        XCTAssertEqual(result.x25519Pubkey, "test-key-bytes".data(using: .utf8))
    }

    /// checkInboxStatus parses claimed=false with null pubkey correctly.
    func testCheckInboxStatusParsesUnclaimed() async throws {
        MockURLProtocol.requestHandler = { request in
            let responseJSON = """
            {
                "claimed": false,
                "x25519_pubkey": null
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

        let result = try await client.checkInboxStatus(
            inboxId: "inbox-999",
            revokeToken: Data([0x01]),
            accessToken: nil
        )
        XCTAssertFalse(result.claimed)
        XCTAssertNil(result.x25519Pubkey)
    }

    // MARK: - uploadWrappedKeys

    /// uploadWrappedKeys sends POST with correct shares array format.
    func testUploadWrappedKeysSendsCorrectSharesFormat() async throws {
        let key1 = Data([0x01, 0x02, 0x03])
        let key2 = Data([0x04, 0x05, 0x06])

        MockURLProtocol.requestHandler = { request in
            // Verify HTTP method and endpoint
            XCTAssertEqual(request.httpMethod, "POST")
            XCTAssertTrue(request.url?.path.contains("/videos/vid-abc/share-inboxes") ?? false,
                "URL should contain video ID and share-inboxes, got: \(request.url?.path ?? "nil")")

            // Verify Authorization header
            XCTAssertEqual(
                request.value(forHTTPHeaderField: "Authorization"),
                "Bearer test-jwt"
            )

            // Verify device signature is present and non-empty (POST request)
            XCTAssertFalse(request.value(forHTTPHeaderField: "X-Device-Signature")?.isEmpty ?? true,
                "POST request should have non-empty device signature")

            // Verify body shape
            if let body = requestBodyData(request) {
                let json = try? JSONSerialization.jsonObject(with: body) as? [String: Any]
                let shares = json?["shares"] as? [[String: Any]]
                guard let unwrappedShares = shares else {
                    XCTFail("Body must contain shares array")
                    return (HTTPURLResponse(), Data())
                }
                XCTAssertEqual(unwrappedShares.count, 2, "Should have 2 shares")

                // Verify first share
                XCTAssertEqual(unwrappedShares[0]["inbox_id"] as? String, "inbox-1")
                XCTAssertEqual(unwrappedShares[0]["wrapped_key"] as? String, key1.base64urlEncodedString())

                // Verify second share
                XCTAssertEqual(unwrappedShares[1]["inbox_id"] as? String, "inbox-2")
                XCTAssertEqual(unwrappedShares[1]["wrapped_key"] as? String, key2.base64urlEncodedString())
            } else {
                XCTFail("Request body must not be nil")
            }

            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, "{}".data(using: .utf8)!)
        }

        try await client.uploadWrappedKeys(
            videoId: "vid-abc",
            shares: [
                (inboxId: "inbox-1", wrappedKey: key1),
                (inboxId: "inbox-2", wrappedKey: key2),
            ],
            accessToken: "test-jwt"
        )
        // No throw = success
    }

    // MARK: - Error handling

    /// 404 response produces notFound error, not crash.
    func testNotFoundResponseProducesError() async {
        MockURLProtocol.requestHandler = { request in
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 404,
                httpVersion: nil,
                headerFields: nil
            )!
            let body = """
            {"error": "Inbox not found"}
            """.data(using: .utf8)!
            return (response, body)
        }

        do {
            _ = try await client.checkInboxStatus(
                inboxId: "nonexistent",
                revokeToken: Data([0x01]),
                accessToken: nil
            )
            XCTFail("Should throw on 404")
        } catch let error as ContactsAPIError {
            XCTAssertEqual(error, .notFound)
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    /// 401 response produces unauthorized error.
    func testUnauthorizedResponseProducesError() async {
        MockURLProtocol.requestHandler = { request in
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 401,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, "{}".data(using: .utf8)!)
        }

        do {
            _ = try await client.createInbox(
                revokeTokenHash: "abc",
                accessToken: "expired-token"
            )
            XCTFail("Should throw on 401")
        } catch let error as ContactsAPIError {
            XCTAssertEqual(error, .unauthorized)
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    // MARK: - claimInbox HTTP-level (H2)

    /// claimInbox sends POST method.
    func testClaimInboxSendsPOST() async throws {
        MockURLProtocol.requestHandler = { request in
            XCTAssertEqual(request.httpMethod, "POST")

            let json = """
            {"inbox_id": "inbox-claimed-1"}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, json)
        }

        _ = try await client.claimInbox(
            locator: "loc-abc",
            accessSecretHash: "deadbeef",
            x25519Pubkey: Data(repeating: 0x01, count: 32),
            accessToken: "test-jwt"
        )
    }

    /// claimInbox URL path is /inboxes/<locator>/claim.
    func testClaimInboxURLPath() async throws {
        MockURLProtocol.requestHandler = { request in
            XCTAssertTrue(
                request.url?.path.hasSuffix("/inboxes/my-locator-99/claim") ?? false,
                "URL path should be /inboxes/<locator>/claim, got: \(request.url?.path ?? "nil")"
            )

            let json = """
            {"inbox_id": "inbox-99"}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, json)
        }

        _ = try await client.claimInbox(
            locator: "my-locator-99",
            accessSecretHash: "abc",
            x25519Pubkey: Data(repeating: 0x01, count: 32),
            accessToken: "jwt"
        )
    }

    /// claimInbox sends Bearer authorization header.
    func testClaimInboxSendsBearerAuth() async throws {
        MockURLProtocol.requestHandler = { request in
            XCTAssertEqual(
                request.value(forHTTPHeaderField: "Authorization"),
                "Bearer my-claim-token"
            )

            let json = """
            {"inbox_id": "inbox-auth"}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, json)
        }

        _ = try await client.claimInbox(
            locator: "loc",
            accessSecretHash: "hash",
            x25519Pubkey: Data(repeating: 0x01, count: 32),
            accessToken: "my-claim-token"
        )
    }

    /// claimInbox has device signature header (POST request).
    func testClaimInboxHasDeviceSignature() async throws {
        MockURLProtocol.requestHandler = { request in
            XCTAssertFalse(
                request.value(forHTTPHeaderField: "X-Device-Signature")?.isEmpty ?? true,
                "POST claimInbox should have non-empty device signature"
            )

            let json = """
            {"inbox_id": "inbox-sig"}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, json)
        }

        _ = try await client.claimInbox(
            locator: "loc",
            accessSecretHash: "hash",
            x25519Pubkey: Data(repeating: 0x01, count: 32),
            accessToken: "jwt"
        )
    }

    /// claimInbox body contains access_secret_hash and x25519_pubkey (base64url).
    func testClaimInboxBodyContents() async throws {
        let pubkey = Data([0xDE, 0xAD, 0xBE, 0xEF])

        MockURLProtocol.requestHandler = { request in
            if let body = requestBodyData(request) {
                let json = try? JSONSerialization.jsonObject(with: body) as? [String: Any]
                XCTAssertEqual(json?["access_secret_hash"] as? String, "cafe1234",
                    "Body must contain access_secret_hash")
                XCTAssertEqual(json?["x25519_pubkey"] as? String, pubkey.base64urlEncodedString(),
                    "Body must contain x25519_pubkey as base64url")
            } else {
                XCTFail("Request body must not be nil")
            }

            let json = """
            {"inbox_id": "inbox-body"}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, json)
        }

        _ = try await client.claimInbox(
            locator: "loc",
            accessSecretHash: "cafe1234",
            x25519Pubkey: pubkey,
            accessToken: "jwt"
        )
    }

    /// claimInbox response parsing returns correct inbox_id.
    func testClaimInboxResponseParsing() async throws {
        MockURLProtocol.requestHandler = { request in
            let json = """
            {"inbox_id": "server-returned-inbox-id-xyz"}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, json)
        }

        let inboxId = try await client.claimInbox(
            locator: "loc",
            accessSecretHash: "hash",
            x25519Pubkey: Data(repeating: 0x01, count: 32),
            accessToken: "jwt"
        )
        XCTAssertEqual(inboxId, "server-returned-inbox-id-xyz")
    }

    // MARK: - checkResponse: 400 Bad Request

    /// 400 response from checkResponse throws ContactsAPIError.badRequest.
    func testBadRequestResponseProducesError() async {
        MockURLProtocol.requestHandler = { request in
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 400,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, """
            {"error": "Invalid request body"}
            """.data(using: .utf8)!)
        }

        do {
            _ = try await client.createInbox(
                revokeTokenHash: "bad-hash",
                accessToken: "jwt"
            )
            XCTFail("Should throw on 400")
        } catch let error as ContactsAPIError {
            XCTAssertEqual(error, .badRequest(message: "Bad request"))
            // Verify it's specifically badRequest, not serverError
            if case .badRequest(let message) = error {
                XCTAssertEqual(message, "Bad request")
            } else {
                XCTFail("Expected badRequest, got \(error)")
            }
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    // MARK: - checkResponse: 500 Server Error (default case)

    /// 500 response from checkResponse throws ContactsAPIError.serverError with status code.
    func testServerErrorResponseProducesError() async {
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

        do {
            _ = try await client.createInbox(
                revokeTokenHash: "hash",
                accessToken: "jwt"
            )
            XCTFail("Should throw on 500")
        } catch let error as ContactsAPIError {
            XCTAssertEqual(error, .serverError(statusCode: 500, message: "Server error"))
            // Verify the status code is captured
            if case .serverError(let statusCode, let message) = error {
                XCTAssertEqual(statusCode, 500)
                XCTAssertEqual(message, "Server error")
            } else {
                XCTFail("Expected serverError, got \(error)")
            }
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    // MARK: - checkResponse: 503 Service Unavailable (default case)

    /// 503 response from checkResponse throws ContactsAPIError.serverError with correct status code.
    func testServiceUnavailableResponseProducesError() async {
        MockURLProtocol.requestHandler = { request in
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 503,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, "{}".data(using: .utf8)!)
        }

        do {
            try await client.uploadWrappedKeys(
                videoId: "vid-123",
                shares: [(inboxId: "inbox-1", wrappedKey: Data([0x01]))],
                accessToken: "jwt"
            )
            XCTFail("Should throw on 503")
        } catch let error as ContactsAPIError {
            // 503 hits the default case in checkResponse
            if case .serverError(let statusCode, _) = error {
                XCTAssertEqual(statusCode, 503)
            } else {
                XCTFail("Expected serverError, got \(error)")
            }
            // Verify it's not confused with other error types
            XCTAssertNotEqual(error, .unauthorized)
            XCTAssertNotEqual(error, .notFound)
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    // MARK: - signRequest failure (H6)

    /// When device signer throws, createInbox() throws and the request is NOT sent.
    func testSignRequestFailurePreventsRequest() async {
        let failingSigner = ContactsFailingDeviceSigner()
        let failClient = ContactsAPIClient(
            baseURL: URL(string: "https://api.witness.video")!,
            session: session,
            deviceSigner: failingSigner
        )

        var requestSent = false
        MockURLProtocol.requestHandler = { request in
            requestSent = true
            let json = """
            {"inbox_id": "should-not-reach", "locator": "nope"}
            """.data(using: .utf8)!
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 201,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, json)
        }

        do {
            _ = try await failClient.createInbox(
                revokeTokenHash: "abc",
                accessToken: "jwt"
            )
            XCTFail("Should throw when signer fails")
        } catch {
            // Expected: signing error propagated
            XCTAssertFalse(requestSent, "Request must NOT be sent when signing fails")
        }
    }
}
