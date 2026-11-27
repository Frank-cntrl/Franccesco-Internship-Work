import XCTest
@testable import Witness

// MARK: - Mock APIClient for token tests

private final class TokenTestAPIClient: APIClientProtocol {
    var refreshCallCount = 0
    var refreshResult: Result<TokenRefreshResponse, Error> = .success(
        TokenRefreshResponse(accessToken: "new-token", refreshToken: "new-refresh", expiresIn: 3600)
    )
    /// Artificial delay to simulate network latency (for stampede testing)
    var refreshDelay: TimeInterval = 0

    func refreshToken(refreshToken: String) async throws -> TokenRefreshResponse {
        refreshCallCount += 1
        if refreshDelay > 0 {
            try await Task.sleep(nanoseconds: UInt64(refreshDelay * 1_000_000_000))
        }
        return try refreshResult.get()
    }

    // Unused — satisfy protocol
    func signup(
        email: String,
        password: String,
        libraryKeyBlob: String? = nil,
        resetTokenHash: String? = nil,
        blobAuthTokenHash: String? = nil,
        signingPublicKey: String? = nil
    ) async throws -> AuthResponse {
        fatalError("Not implemented")
    }
    func login(email: String, password: String, signingPublicKey: String? = nil) async throws -> AuthResponse {
        fatalError("Not implemented")
    }
    func logout(accessToken: String, refreshToken: String) async throws {}
    func registerDeviceKey(signingPublicKey: String, accessToken: String, tempToken: String) async throws {
        fatalError("Not implemented")
    }
    func exchangeBlobAuthToken(blobAuthToken: String, accessToken: String) async throws -> TempTokenResponse {
        fatalError("Not implemented")
    }
    func getRecoveryBlobs(accessToken: String, tempToken: String) async throws -> RecoveryBlobsResponse {
        fatalError("Not implemented")
    }
}

// MARK: - Mock KeychainManager for tests

private final class TokenTestKeychainManager: KeychainManagerProtocol {
    var store: [String: String] = [:]
    var dataStore: [String: Data] = [:]

    func set(_ value: String, forKey key: String) throws {
        store[key] = value
    }
    func get(forKey key: String) throws -> String? {
        store[key]
    }
    func setData(_ value: Data, forKey key: String) throws {
        dataStore[key] = value
    }
    func getData(forKey key: String) throws -> Data? {
        dataStore[key]
    }
    func delete(forKey key: String) throws {
        store.removeValue(forKey: key)
        dataStore.removeValue(forKey: key)
    }
    func deleteAll() throws {
        store.removeAll()
        dataStore.removeAll()
    }
}

// MARK: - Tests

final class TokenProviderTests: XCTestCase {

    private var keychain: TokenTestKeychainManager!
    private var tokenManager: TokenManager!
    private var apiClient: TokenTestAPIClient!

    override func setUp() {
        super.setUp()
        keychain = TokenTestKeychainManager()
        tokenManager = TokenManager(keychainManager: keychain)
        apiClient = TokenTestAPIClient()
    }

    // MARK: - Helpers

    private func makeProvider(proactiveWindow: TimeInterval = 300) -> DefaultTokenProvider {
        DefaultTokenProvider(
            tokenManager: tokenManager,
            apiClient: apiClient,
            proactiveRefreshWindow: proactiveWindow
        )
    }

    private func storeToken(accessToken: String = "cached-token", expiresIn: Int = 3600) {
        try! tokenManager.saveTokens(
            accessToken: accessToken,
            refreshToken: "test-refresh",
            userId: "user1",
            expiresIn: expiresIn
        )
    }

    // MARK: - Token with >5min remaining → returns cached, no refresh

    func testReturnsValidCachedToken() async throws {
        storeToken(expiresIn: 3600) // 1 hour — well above 5 min window
        let provider = makeProvider()

        let token = try await provider.getFreshToken()

        XCTAssertEqual(token, "cached-token")
        XCTAssertEqual(apiClient.refreshCallCount, 0)
    }

    // MARK: - Token with <5min remaining → triggers refresh

    func testRefreshesTokenNearExpiry() async throws {
        storeToken(expiresIn: 120) // 2 min — within 5 min proactive window
        let provider = makeProvider()

        let token = try await provider.getFreshToken()

        XCTAssertEqual(token, "new-token")
        XCTAssertEqual(apiClient.refreshCallCount, 1)
    }

    // MARK: - Token expired → triggers refresh

    func testRefreshesExpiredToken() async throws {
        // Store a token that expired 60 seconds ago
        let pastExpiry = Date().addingTimeInterval(-60).timeIntervalSince1970
        keychain.store[TokenManager.accessTokenKey] = "expired-token"
        keychain.store[TokenManager.refreshTokenKey] = "test-refresh"
        keychain.store[TokenManager.tokenExpiryKey] = String(pastExpiry)

        let provider = makeProvider()
        let token = try await provider.getFreshToken()

        XCTAssertEqual(token, "new-token")
        XCTAssertEqual(apiClient.refreshCallCount, 1)
    }

    // MARK: - forceRefresh: true with valid token → still refreshes

    func testForceRefreshOverridesValidToken() async throws {
        storeToken(expiresIn: 3600)
        let provider = makeProvider()

        let token = try await provider.getFreshToken(forceRefresh: true)

        XCTAssertEqual(token, "new-token")
        XCTAssertEqual(apiClient.refreshCallCount, 1)
    }

    // MARK: - Two concurrent calls → only one refresh (stampede prevention)

    func testConcurrentCallsCoalesceIntoSingleRefresh() async throws {
        storeToken(expiresIn: 120) // needs refresh
        apiClient.refreshDelay = 0.1 // 100ms to ensure overlap
        let provider = makeProvider()

        async let token1 = provider.getFreshToken()
        async let token2 = provider.getFreshToken()

        let results = try await [token1, token2]
        XCTAssertEqual(results, ["new-token", "new-token"])
        XCTAssertEqual(apiClient.refreshCallCount, 1, "Should coalesce into a single refresh call")
    }

    // MARK: - Refresh fails → throws TokenProviderError.refreshFailed

    func testRefreshFailureThrows() async {
        storeToken(expiresIn: 120)
        apiClient.refreshResult = .failure(NSError(domain: "test", code: 500))
        let provider = makeProvider()

        do {
            _ = try await provider.getFreshToken()
            XCTFail("Expected error")
        } catch {
            XCTAssertEqual(error as? TokenProviderError, .refreshFailed)
        }
    }

    // MARK: - No tokens stored → throws noTokenAvailable

    func testNoTokensThrows() async {
        // Don't store any tokens
        let provider = makeProvider()

        do {
            _ = try await provider.getFreshToken()
            XCTFail("Expected error")
        } catch {
            XCTAssertEqual(error as? TokenProviderError, .noTokenAvailable)
        }
    }

    // MARK: - tokenExpiresAt() returns stored date

    func testTokenExpiresAtReturnsDate() throws {
        storeToken(expiresIn: 3600)

        let expiresAt = try XCTUnwrap(tokenManager.tokenExpiresAt(),
            "tokenExpiresAt() must return a date after storing a token")

        // Should be roughly 1 hour from now (within 5 seconds tolerance)
        let expectedExpiry = Date().addingTimeInterval(3600)
        XCTAssertEqual(expiresAt.timeIntervalSince1970, expectedExpiry.timeIntervalSince1970, accuracy: 5)
    }

    func testTokenExpiresAtReturnsNilWhenNoExpiry() {
        XCTAssertNil(tokenManager.tokenExpiresAt())
    }

    // MARK: - C3: Keychain write failure during refresh

    func testKeychainWriteFailureDuringRefreshPropagatesError() async {
        // Scenario: API refresh succeeds, but keychain write fails in updateTokens().
        // The server has already invalidated the old refresh token, so the user
        // is now in a degraded state — but the error must propagate, not be swallowed.
        let failingKeychain = PartialWriteFailKeychainManager()
        // Seed a refresh token so performRefresh() can proceed
        failingKeychain.store[TokenManager.refreshTokenKey] = "test-refresh"
        failingKeychain.store[TokenManager.accessTokenKey] = "old-token"
        failingKeychain.store[TokenManager.tokenExpiryKey] = String(Date().addingTimeInterval(-60).timeIntervalSince1970)
        // Fail on the very first set() call (inside updateTokens)
        failingKeychain.failOnSetCallNumber = 1

        let failingTokenManager = TokenManager(keychainManager: failingKeychain)
        let provider = DefaultTokenProvider(
            tokenManager: failingTokenManager,
            apiClient: apiClient,
            proactiveRefreshWindow: 300
        )

        do {
            _ = try await provider.getFreshToken(forceRefresh: true)
            XCTFail("Expected error when keychain write fails")
        } catch {
            // TokenProvider wraps all refresh errors as .refreshFailed
            XCTAssertEqual(error as? TokenProviderError, .refreshFailed)
        }
        XCTAssertEqual(apiClient.refreshCallCount, 1, "API was called before keychain failure")
    }

    func testPartialKeychainWriteDocumentsInconsistentState() async {
        // Scenario: updateTokens() writes accessToken (succeeds), then refreshToken (fails).
        // This leaves partial state: new access token + OLD refresh token.
        // Documenting this behavior — a production fix would add rollback.
        let failingKeychain = PartialWriteFailKeychainManager()
        failingKeychain.store[TokenManager.refreshTokenKey] = "old-refresh"
        failingKeychain.store[TokenManager.accessTokenKey] = "old-token"
        failingKeychain.store[TokenManager.tokenExpiryKey] = String(Date().addingTimeInterval(-60).timeIntervalSince1970)
        // Fail on 2nd set() call — after accessToken written, before refreshToken
        failingKeychain.failOnSetCallNumber = 2

        let failingTokenManager = TokenManager(keychainManager: failingKeychain)
        let provider = DefaultTokenProvider(
            tokenManager: failingTokenManager,
            apiClient: apiClient,
            proactiveRefreshWindow: 300
        )

        do {
            _ = try await provider.getFreshToken(forceRefresh: true)
            XCTFail("Expected error on partial write")
        } catch {
            XCTAssertEqual(error as? TokenProviderError, .refreshFailed)
        }

        // Document the partial state: accessToken was updated, refreshToken still old
        XCTAssertEqual(failingKeychain.store[TokenManager.accessTokenKey], "new-token",
                       "Access token was written before failure")
        XCTAssertEqual(failingKeychain.store[TokenManager.refreshTokenKey], "old-refresh",
                       "Refresh token still has OLD value — partial write. Server already invalidated old-refresh, so user is stuck.")
    }

    // MARK: - L4: Nil refresh token path

    func testNilRefreshTokenThrowsNoTokenAvailableWithoutCallingAPI() async {
        // Store an access token but NO refresh token
        keychain.store[TokenManager.accessTokenKey] = "some-token"
        keychain.store[TokenManager.tokenExpiryKey] = String(Date().addingTimeInterval(-60).timeIntervalSince1970)
        // No refresh token stored

        let provider = makeProvider()

        do {
            _ = try await provider.getFreshToken(forceRefresh: true)
            XCTFail("Expected noTokenAvailable error")
        } catch {
            XCTAssertEqual(error as? TokenProviderError, .noTokenAvailable)
        }
        XCTAssertEqual(apiClient.refreshCallCount, 0, "Should NOT call API when no refresh token exists")
    }

    // MARK: - TokenManager try? coverage with failing keychain

    func testGetAccessTokenReturnsNilWhenKeychainThrows() {
        let failingKeychain = FailingKeychainManager()
        let tm = TokenManager(keychainManager: failingKeychain)
        XCTAssertNil(tm.getAccessToken())
    }

    func testGetRefreshTokenReturnsNilWhenKeychainThrows() {
        let failingKeychain = FailingKeychainManager()
        let tm = TokenManager(keychainManager: failingKeychain)
        XCTAssertNil(tm.getRefreshToken())
    }

    func testGetUserIdReturnsNilWhenKeychainThrows() {
        let failingKeychain = FailingKeychainManager()
        let tm = TokenManager(keychainManager: failingKeychain)
        XCTAssertNil(tm.getUserId())
    }

    func testTokenExpiresAtReturnsNilWhenKeychainThrows() {
        let failingKeychain = FailingKeychainManager()
        let tm = TokenManager(keychainManager: failingKeychain)
        XCTAssertNil(tm.tokenExpiresAt())
    }

    func testIsAccessTokenExpiredReturnsTrueWhenKeychainThrows() {
        let failingKeychain = FailingKeychainManager()
        let tm = TokenManager(keychainManager: failingKeychain)
        XCTAssertTrue(tm.isAccessTokenExpired())
    }

    func testHasTokensReturnsFalseWhenKeychainThrows() {
        let failingKeychain = FailingKeychainManager()
        let tm = TokenManager(keychainManager: failingKeychain)
        XCTAssertFalse(tm.hasTokens())
    }

    // MARK: - isAccessTokenExpired 30-second buffer

    func testTokenExpiring25SecondsFromNowIsConsideredExpired() {
        // 25 seconds from now is within the 30-second buffer
        let expiry = Date().addingTimeInterval(25)
        keychain.store[TokenManager.tokenExpiryKey] = String(expiry.timeIntervalSince1970)
        XCTAssertTrue(tokenManager.isAccessTokenExpired(),
                      "Token expiring in 25s should be considered expired (30s buffer)")
    }

    func testTokenExpiring35SecondsFromNowIsNotExpired() {
        // 35 seconds from now is outside the 30-second buffer
        let expiry = Date().addingTimeInterval(35)
        keychain.store[TokenManager.tokenExpiryKey] = String(expiry.timeIntervalSince1970)
        XCTAssertFalse(tokenManager.isAccessTokenExpired(),
                       "Token expiring in 35s should NOT be considered expired (30s buffer)")
    }
}

// MARK: - FailingKeychainManager (always throws)

private final class FailingKeychainManager: KeychainManagerProtocol {
    let error = NSError(domain: "test.keychain", code: -25300, userInfo: [NSLocalizedDescriptionKey: "Simulated keychain failure"])

    func set(_ value: String, forKey key: String) throws { throw error }
    func get(forKey key: String) throws -> String? { throw error }
    func setData(_ value: Data, forKey key: String) throws { throw error }
    func getData(forKey key: String) throws -> Data? { throw error }
    func delete(forKey key: String) throws { throw error }
    func deleteAll() throws { throw error }
}

// MARK: - PartialWriteFailKeychainManager (fails on Nth set() call)

private final class PartialWriteFailKeychainManager: KeychainManagerProtocol {
    var store: [String: String] = [:]
    var dataStore: [String: Data] = [:]
    /// Which set() call number to fail on (1-based). 0 = never fail.
    var failOnSetCallNumber: Int = 0
    private var setCallCount = 0

    let error = NSError(domain: "test.keychain", code: -25300, userInfo: [NSLocalizedDescriptionKey: "Simulated keychain write failure"])

    func set(_ value: String, forKey key: String) throws {
        setCallCount += 1
        if failOnSetCallNumber > 0 && setCallCount >= failOnSetCallNumber {
            throw error
        }
        store[key] = value
    }

    func get(forKey key: String) throws -> String? {
        store[key]
    }

    func setData(_ value: Data, forKey key: String) throws {
        dataStore[key] = value
    }

    func getData(forKey key: String) throws -> Data? {
        dataStore[key]
    }

    func delete(forKey key: String) throws {
        store.removeValue(forKey: key)
        dataStore.removeValue(forKey: key)
    }

    func deleteAll() throws {
        store.removeAll()
        dataStore.removeAll()
    }
}
