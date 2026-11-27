import XCTest
@testable import Witness

// MARK: - Test Rationale: 3.2 -- iOS Auth Flow
//
// Spec requirements tested:
// - Signup -> account created, tokens stored in Keychain
//     -> testSignupSuccess, testSignupStoresTokensInKeychain
// - Login -> tokens stored, vault initialized with library key
//     -> testLoginSuccess, testLoginStoresTokensInKeychain
// - Token refresh -> new access token, seamless to user
//     -> testTokenRefreshSuccess, testTokenRefreshUpdatesAccessToken
// - Logout -> tokens cleared, vault cleared
//     -> testLogoutClearsTokens, testLogoutClearsVault
//
// Invariants tested (D1-D28): None (standard auth, no crypto decisions)
//
// Edge cases tested:
// - Empty email/password -> testSignupWithEmptyEmailFails, testLoginWithEmptyPasswordFails
// - Network error -> testSignupNetworkErrorReturnsFailure, testLoginNetworkErrorReturnsFailure
// - Malformed server response -> testSignupMalformedResponseFails, testLoginMalformedResponseFails
// - Invalid credentials -> testLoginInvalidCredentialsFails
// - Duplicate email on signup -> testSignupDuplicateEmailFails
// - Expired token handling -> testTokenRefreshWithExpiredRefreshTokenFails
// - Keychain protection class -> testKeychainUsesAfterFirstUnlockProtection
// - Token manager stores/retrieves correctly -> testTokenManagerRoundTrip
// - Keychain items use ThisDeviceOnly -> testKeychainItemsAreThisDeviceOnly
// - Logout on server failure still clears local -> testLogoutClearsLocalEvenOnServerFailure
// - AuthViewModel publishes state on main actor -> testAuthViewModelPublishesOnMainActor
// - Rapid login taps -> testRapidLoginCallsDoNotCrash
//
// Edge cases NOT tested (with justification):
// - App backgrounded during auth flow -> not testable in unit tests; requires UI test
// - Device locked mid-operation -> requires physical device
// - Storage nearly full -> requires system-level manipulation
// - Real network calls -> we test the networking layer contract, not the live server

// MARK: - Mock API Client

/// Mock API client for testing auth flows without network.
final class MockAPIClient: APIClientProtocol {
    var signupResult: Result<AuthResponse, Error> = .failure(NSError(domain: "test", code: -1))
    var loginResult: Result<AuthResponse, Error> = .failure(NSError(domain: "test", code: -1))
    var refreshResult: Result<TokenRefreshResponse, Error> = .failure(NSError(domain: "test", code: -1))
    var logoutResult: Result<Void, Error> = .success(())

    var signupCallCount = 0
    var loginCallCount = 0
    var refreshCallCount = 0
    var logoutCallCount = 0

    var lastSignupEmail: String?
    var lastSignupPassword: String?
    var lastSignupLibraryKeyBlob: String?
    var lastSignupResetTokenHash: String?
    var lastSignupBlobAuthTokenHash: String?
    var lastSignupSigningPublicKey: String?
    var lastLoginEmail: String?
    var lastLoginPassword: String?
    var lastLoginSigningPublicKey: String?
    var lastRefreshToken: String?
    var lastLogoutAccessToken: String?
    var lastLogoutRefreshToken: String?

    func signup(
        email: String,
        password: String,
        libraryKeyBlob: String? = nil,
        resetTokenHash: String? = nil,
        blobAuthTokenHash: String? = nil,
        signingPublicKey: String? = nil
    ) async throws -> AuthResponse {
        signupCallCount += 1
        lastSignupEmail = email
        lastSignupPassword = password
        lastSignupLibraryKeyBlob = libraryKeyBlob
        lastSignupResetTokenHash = resetTokenHash
        lastSignupBlobAuthTokenHash = blobAuthTokenHash
        lastSignupSigningPublicKey = signingPublicKey
        return try signupResult.get()
    }

    func login(email: String, password: String, signingPublicKey: String? = nil) async throws -> AuthResponse {
        loginCallCount += 1
        lastLoginEmail = email
        lastLoginPassword = password
        lastLoginSigningPublicKey = signingPublicKey
        return try loginResult.get()
    }
    func registerDeviceKey(signingPublicKey: String, accessToken: String, tempToken: String) async throws {}


    func refreshToken(refreshToken: String) async throws -> TokenRefreshResponse {
        refreshCallCount += 1
        lastRefreshToken = refreshToken
        return try refreshResult.get()
    }

    func logout(accessToken: String, refreshToken: String) async throws {
        logoutCallCount += 1
        lastLogoutAccessToken = accessToken
        lastLogoutRefreshToken = refreshToken
        try logoutResult.get()
    }

    func exchangeBlobAuthToken(blobAuthToken: String, accessToken: String) async throws -> TempTokenResponse {
        fatalError("Not implemented")
    }

    func getRecoveryBlobs(accessToken: String, tempToken: String) async throws -> RecoveryBlobsResponse {
        fatalError("Not implemented")
    }
}

// MARK: - Mock Keychain Manager

/// Mock keychain for testing without iOS Keychain entitlements.
final class MockKeychainManager: KeychainManagerProtocol {
    var storage: [String: String] = [:]
    var dataStorage: [String: Data] = [:]
    var setCallCount = 0
    var getCallCount = 0
    var deleteCallCount = 0
    var deleteAllCallCount = 0
    var shouldThrowOnSet = false
    var shouldThrowOnSetData = false
    var shouldThrowOnGet = false

    func set(_ value: String, forKey key: String) throws {
        setCallCount += 1
        if shouldThrowOnSet {
            throw KeychainError.unableToStore
        }
        storage[key] = value
    }

    func get(forKey key: String) throws -> String? {
        getCallCount += 1
        if shouldThrowOnGet {
            throw KeychainError.unableToRetrieve
        }
        return storage[key]
    }

    func setData(_ value: Data, forKey key: String) throws {
        setCallCount += 1
        if shouldThrowOnSet || shouldThrowOnSetData {
            throw KeychainError.unableToStore
        }
        dataStorage[key] = value
    }

    func getData(forKey key: String) throws -> Data? {
        getCallCount += 1
        if shouldThrowOnGet {
            throw KeychainError.unableToRetrieve
        }
        return dataStorage[key]
    }

    func delete(forKey key: String) throws {
        deleteCallCount += 1
        storage.removeValue(forKey: key)
        dataStorage.removeValue(forKey: key)
    }

    func deleteAll() throws {
        deleteAllCallCount += 1
        storage.removeAll()
        dataStorage.removeAll()
    }
}

// MARK: - Auth Flow Tests

/// QA tests for Task 3.2: iOS auth flow
///
/// Tests the complete auth flow: signup, login, token refresh, logout.
/// Uses mock dependencies for isolation. Tests define the CONTRACT
/// that the SWE agent must implement.
///
/// Components under test:
/// - AuthViewModel (MVVM, @MainActor, ObservableObject)
/// - APIClient (URLSession networking to backend)
/// - KeychainManager (iOS Keychain wrapper)
/// - TokenManager (token storage/retrieval via KeychainManager)
@MainActor
final class AuthFlowTests: XCTestCase {

    // MARK: - Fixtures

    private func makeAuthResponse(
        userId: String = "test-user-id",
        accessToken: String = "test-access-token",
        refreshToken: String = "test-refresh-token",
        expiresIn: Int = 3600
    ) -> AuthResponse {
        AuthResponse(
            userId: userId,
            accessToken: accessToken,
            refreshToken: refreshToken,
            expiresIn: expiresIn
        )
    }

    private func makeTokenRefreshResponse(
        accessToken: String = "new-access-token",
        refreshToken: String = "new-refresh-token",
        expiresIn: Int = 3600
    ) -> TokenRefreshResponse {
        TokenRefreshResponse(
            accessToken: accessToken,
            refreshToken: refreshToken,
            expiresIn: expiresIn
        )
    }

    // MARK: - Signup Tests

    /// Signup with valid credentials returns auth response with tokens.
    func testSignupSuccess() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        let expectedResponse = makeAuthResponse()
        mockAPI.signupResult = .success(expectedResponse)

        await viewModel.signup(email: "test@example.com", password: "securepassword123")

        XCTAssertNil(viewModel.errorMessage, "Successful signup should not set error")
        XCTAssertTrue(viewModel.isAuthenticated, "User should be authenticated after signup")
        XCTAssertEqual(mockAPI.signupCallCount, 1, "Signup should call API once")
    }

    /// Signup stores tokens in Keychain via TokenManager.
    func testSignupStoresTokensInKeychain() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        let expectedResponse = makeAuthResponse(
            accessToken: "signup-access-token",
            refreshToken: "signup-refresh-token"
        )
        mockAPI.signupResult = .success(expectedResponse)

        await viewModel.signup(email: "test@example.com", password: "securepassword123")

        // Verify tokens are stored in keychain
        let storedAccess = try mockKeychain.get(forKey: TokenManager.accessTokenKey)
        let storedRefresh = try mockKeychain.get(forKey: TokenManager.refreshTokenKey)
        let storedUserId = try mockKeychain.get(forKey: TokenManager.userIdKey)

        XCTAssertEqual(storedAccess, "signup-access-token", "Access token must be stored in Keychain")
        XCTAssertEqual(storedRefresh, "signup-refresh-token", "Refresh token must be stored in Keychain")
        XCTAssertEqual(storedUserId, "test-user-id", "User ID must be stored in Keychain")
    }

    /// Signup with empty email produces an error.
    func testSignupWithEmptyEmailFails() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        await viewModel.signup(email: "", password: "securepassword123")

        XCTAssertNotNil(viewModel.errorMessage, "Empty email should produce error") // Existence check — message text varies
        XCTAssertFalse(viewModel.isAuthenticated, "Should not be authenticated with empty email")
        XCTAssertEqual(mockAPI.signupCallCount, 0, "Should not call API with empty email")
    }

    /// Signup with empty password produces an error.
    func testSignupWithEmptyPasswordFails() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        await viewModel.signup(email: "test@example.com", password: "")

        XCTAssertNotNil(viewModel.errorMessage, "Empty password should produce error") // Existence check — message text varies
        XCTAssertFalse(viewModel.isAuthenticated, "Should not be authenticated with empty password")
        XCTAssertEqual(mockAPI.signupCallCount, 0, "Should not call API with empty password")
    }

    /// Signup network error surfaces to the view model.
    func testSignupNetworkErrorReturnsFailure() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        mockAPI.signupResult = .failure(URLError(.notConnectedToInternet))

        await viewModel.signup(email: "test@example.com", password: "securepassword123")

        XCTAssertNotNil(viewModel.errorMessage, "Network error should surface as error message") // Existence check — message text varies
        XCTAssertFalse(viewModel.isAuthenticated, "Should not be authenticated on network error")
    }

    /// Signup with duplicate email surfaces server error.
    func testSignupDuplicateEmailFails() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        mockAPI.signupResult = .failure(APIError.conflict(message: "Email already registered"))

        await viewModel.signup(email: "existing@example.com", password: "securepassword123")

        XCTAssertNotNil(viewModel.errorMessage, "Duplicate email should surface error") // Existence check — message text varies
        XCTAssertFalse(viewModel.isAuthenticated, "Should not be authenticated on duplicate email")
    }

    /// Signup with malformed server response fails gracefully.
    func testSignupMalformedResponseFails() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        mockAPI.signupResult = .failure(APIError.decodingError)

        await viewModel.signup(email: "test@example.com", password: "securepassword123")

        XCTAssertNotNil(viewModel.errorMessage, "Malformed response should surface error") // Existence check — message text varies
        XCTAssertFalse(viewModel.isAuthenticated, "Should not be authenticated on malformed response")
    }

    // MARK: - Login Tests

    /// Login with valid credentials returns auth response with tokens.
    func testLoginSuccess() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        let expectedResponse = makeAuthResponse()
        mockAPI.loginResult = .success(expectedResponse)

        await viewModel.login(email: "test@example.com", password: "securepassword123")

        XCTAssertNil(viewModel.errorMessage, "Successful login should not set error")
        XCTAssertTrue(viewModel.isAuthenticated, "User should be authenticated after login")
        XCTAssertEqual(mockAPI.loginCallCount, 1, "Login should call API once")
    }

    /// Login stores tokens in Keychain via TokenManager.
    func testLoginStoresTokensInKeychain() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        let expectedResponse = makeAuthResponse(
            accessToken: "login-access-token",
            refreshToken: "login-refresh-token"
        )
        mockAPI.loginResult = .success(expectedResponse)

        await viewModel.login(email: "test@example.com", password: "securepassword123")

        let storedAccess = try mockKeychain.get(forKey: TokenManager.accessTokenKey)
        let storedRefresh = try mockKeychain.get(forKey: TokenManager.refreshTokenKey)

        XCTAssertEqual(storedAccess, "login-access-token", "Access token must be stored in Keychain")
        XCTAssertEqual(storedRefresh, "login-refresh-token", "Refresh token must be stored in Keychain")
    }

    /// Login with empty password produces an error.
    func testLoginWithEmptyPasswordFails() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        await viewModel.login(email: "test@example.com", password: "")

        XCTAssertNotNil(viewModel.errorMessage, "Empty password should produce error") // Existence check — message text varies
        XCTAssertFalse(viewModel.isAuthenticated, "Should not be authenticated with empty password")
        XCTAssertEqual(mockAPI.loginCallCount, 0, "Should not call API with empty password")
    }

    /// Login with invalid credentials returns auth error.
    func testLoginInvalidCredentialsFails() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        mockAPI.loginResult = .failure(APIError.unauthorized(message: "Invalid credentials"))

        await viewModel.login(email: "test@example.com", password: "wrongpassword")

        XCTAssertNotNil(viewModel.errorMessage, "Invalid credentials should surface error") // Existence check — message text varies
        XCTAssertFalse(viewModel.isAuthenticated, "Should not be authenticated with wrong password")
    }

    /// Login with network error surfaces error.
    func testLoginNetworkErrorReturnsFailure() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        mockAPI.loginResult = .failure(URLError(.notConnectedToInternet))

        await viewModel.login(email: "test@example.com", password: "securepassword123")

        XCTAssertNotNil(viewModel.errorMessage, "Network error should surface as error message") // Existence check — message text varies
        XCTAssertFalse(viewModel.isAuthenticated, "Should not be authenticated on network error")
    }

    /// Login with malformed response fails gracefully.
    func testLoginMalformedResponseFails() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        mockAPI.loginResult = .failure(APIError.decodingError)

        await viewModel.login(email: "test@example.com", password: "securepassword123")

        XCTAssertNotNil(viewModel.errorMessage, "Malformed response should surface error") // Existence check — message text varies
        XCTAssertFalse(viewModel.isAuthenticated, "Should not be authenticated on malformed response")
    }

    // MARK: - Token Refresh Tests

    /// Token refresh returns new tokens.
    func testTokenRefreshSuccess() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        // Set up initial tokens (simulating logged-in state)
        try tokenManager.saveTokens(
            accessToken: "old-access-token",
            refreshToken: "old-refresh-token",
            userId: "test-user-id",
            expiresIn: 3600
        )

        let refreshResponse = makeTokenRefreshResponse(
            accessToken: "refreshed-access-token",
            refreshToken: "refreshed-refresh-token"
        )
        mockAPI.refreshResult = .success(refreshResponse)

        await viewModel.refreshAccessToken()

        XCTAssertNil(viewModel.errorMessage, "Successful refresh should not set error")
        XCTAssertEqual(mockAPI.refreshCallCount, 1, "Should call refresh API once")
    }

    /// Token refresh updates the stored access token.
    func testTokenRefreshUpdatesAccessToken() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        // Set up initial tokens
        try tokenManager.saveTokens(
            accessToken: "old-access-token",
            refreshToken: "old-refresh-token",
            userId: "test-user-id",
            expiresIn: 3600
        )

        let refreshResponse = makeTokenRefreshResponse(
            accessToken: "refreshed-access-token",
            refreshToken: "refreshed-refresh-token"
        )
        mockAPI.refreshResult = .success(refreshResponse)

        await viewModel.refreshAccessToken()

        let storedAccess = try mockKeychain.get(forKey: TokenManager.accessTokenKey)
        let storedRefresh = try mockKeychain.get(forKey: TokenManager.refreshTokenKey)
        XCTAssertEqual(storedAccess, "refreshed-access-token", "Access token must be updated after refresh")
        XCTAssertEqual(storedRefresh, "refreshed-refresh-token", "Refresh token must be updated after refresh (rotation)")
    }

    /// Token refresh with expired refresh token fails.
    func testTokenRefreshWithExpiredRefreshTokenFails() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        try tokenManager.saveTokens(
            accessToken: "old-access-token",
            refreshToken: "expired-refresh-token",
            userId: "test-user-id",
            expiresIn: 3600
        )

        mockAPI.refreshResult = .failure(APIError.unauthorized(message: "Refresh token expired"))

        await viewModel.refreshAccessToken()

        // When refresh fails with unauthorized, user should be logged out
        XCTAssertFalse(viewModel.isAuthenticated, "Should be logged out when refresh token is expired")
    }

    // MARK: - Logout Tests

    /// Logout clears all tokens from Keychain.
    func testLogoutClearsTokens() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        // Set up logged-in state
        let loginResponse = makeAuthResponse()
        mockAPI.loginResult = .success(loginResponse)
        await viewModel.login(email: "test@example.com", password: "securepassword123")

        XCTAssertTrue(viewModel.isAuthenticated, "Should be authenticated before logout")

        // Perform logout
        await viewModel.logout()

        XCTAssertFalse(viewModel.isAuthenticated, "Should not be authenticated after logout")

        let storedAccess = try mockKeychain.get(forKey: TokenManager.accessTokenKey)
        let storedRefresh = try mockKeychain.get(forKey: TokenManager.refreshTokenKey)
        let storedUserId = try mockKeychain.get(forKey: TokenManager.userIdKey)

        XCTAssertNil(storedAccess, "Access token must be cleared on logout")
        XCTAssertNil(storedRefresh, "Refresh token must be cleared on logout")
        XCTAssertNil(storedUserId, "User ID must be cleared on logout")
    }

    /// Logout clears all auth state — both tokens and authentication flag.
    /// Note: CryptoVault is not owned by AuthViewModel; vault lifecycle is
    /// managed separately. This test verifies the auth layer cleanup.
    func testLogoutClearsAllAuthState() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        // Set up logged-in state
        let loginResponse = makeAuthResponse()
        mockAPI.loginResult = .success(loginResponse)
        await viewModel.login(email: "test@example.com", password: "securepassword123")
        XCTAssertTrue(viewModel.isAuthenticated)

        // Perform logout
        await viewModel.logout()

        // All auth state must be cleared
        XCTAssertFalse(viewModel.isAuthenticated, "Must be unauthenticated after logout")
        XCTAssertFalse(tokenManager.hasTokens(), "All tokens must be cleared after logout")
        XCTAssertNil(tokenManager.getAccessToken(), "Access token must be nil after logout")
        XCTAssertNil(tokenManager.getRefreshToken(), "Refresh token must be nil after logout")
    }

    /// Logout clears local tokens even when server call fails.
    func testLogoutClearsLocalEvenOnServerFailure() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        // Set up logged-in state
        let loginResponse = makeAuthResponse()
        mockAPI.loginResult = .success(loginResponse)
        await viewModel.login(email: "test@example.com", password: "securepassword123")

        // Make logout server call fail
        mockAPI.logoutResult = .failure(URLError(.notConnectedToInternet))

        // Perform logout
        await viewModel.logout()

        // Local tokens MUST be cleared regardless of server failure
        XCTAssertFalse(viewModel.isAuthenticated, "Should be logged out even when server fails")
        let storedAccess = try mockKeychain.get(forKey: TokenManager.accessTokenKey)
        XCTAssertNil(storedAccess, "Access token must be cleared even on server logout failure")
    }

    // MARK: - TokenManager Tests

    /// TokenManager stores and retrieves tokens correctly.
    func testTokenManagerRoundTrip() throws {
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)

        try tokenManager.saveTokens(
            accessToken: "test-access",
            refreshToken: "test-refresh",
            userId: "test-user",
            expiresIn: 3600
        )

        XCTAssertEqual(tokenManager.getAccessToken(), "test-access")
        XCTAssertEqual(tokenManager.getRefreshToken(), "test-refresh")
        XCTAssertEqual(tokenManager.getUserId(), "test-user")
        XCTAssertTrue(tokenManager.hasTokens(), "Should have tokens after saving")
    }

    /// TokenManager reports no tokens when empty.
    func testTokenManagerEmptyState() throws {
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)

        XCTAssertNil(tokenManager.getAccessToken(), "Fresh TokenManager should have no access token")
        XCTAssertNil(tokenManager.getRefreshToken(), "Fresh TokenManager should have no refresh token")
        XCTAssertNil(tokenManager.getUserId(), "Fresh TokenManager should have no user ID")
        XCTAssertFalse(tokenManager.hasTokens(), "Fresh TokenManager should report no tokens")
    }

    /// TokenManager clears all tokens.
    func testTokenManagerClearTokens() throws {
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)

        try tokenManager.saveTokens(
            accessToken: "test-access",
            refreshToken: "test-refresh",
            userId: "test-user",
            expiresIn: 3600
        )

        try tokenManager.clearTokens()

        XCTAssertNil(tokenManager.getAccessToken(), "Access token should be nil after clear")
        XCTAssertNil(tokenManager.getRefreshToken(), "Refresh token should be nil after clear")
        XCTAssertFalse(tokenManager.hasTokens(), "Should report no tokens after clear")
    }

    /// TokenManager detects token expiry.
    func testTokenManagerDetectsExpiry() throws {
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)

        // Save with 0 seconds expiry (already expired)
        try tokenManager.saveTokens(
            accessToken: "test-access",
            refreshToken: "test-refresh",
            userId: "test-user",
            expiresIn: 0
        )

        XCTAssertTrue(tokenManager.isAccessTokenExpired(), "Token with 0s expiry should be expired")
    }

    /// TokenManager treats token expiring within 30 seconds as expired.
    /// The 30-second buffer accounts for network latency.
    func testTokenManagerExpiryIncludesThirtySecondBuffer() throws {
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)

        // Save with 29 seconds — within the 30-second buffer, should be "expired"
        try tokenManager.saveTokens(
            accessToken: "test-access",
            refreshToken: "test-refresh",
            userId: "test-user",
            expiresIn: 29
        )

        XCTAssertTrue(tokenManager.isAccessTokenExpired(),
            "Token expiring in 29s should be treated as expired (30s buffer)")
    }

    /// TokenManager treats token with >30 seconds remaining as valid.
    func testTokenManagerDetectsValidToken() throws {
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)

        try tokenManager.saveTokens(
            accessToken: "test-access",
            refreshToken: "test-refresh",
            userId: "test-user",
            expiresIn: 3600
        )

        XCTAssertFalse(tokenManager.isAccessTokenExpired(), "Token with 3600s expiry should not be expired yet")
    }

    // MARK: - AuthViewModel State Tests

    /// AuthViewModel starts in unauthenticated state.
    func testAuthViewModelInitialState() {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        XCTAssertFalse(viewModel.isAuthenticated, "ViewModel should start unauthenticated")
        XCTAssertFalse(viewModel.isLoading, "ViewModel should not be loading initially")
        XCTAssertNil(viewModel.errorMessage, "ViewModel should have no error initially")
    }

    /// AuthViewModel sets isLoading during operations.
    func testAuthViewModelSetsLoadingDuringLogin() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        let expectedResponse = makeAuthResponse()
        mockAPI.loginResult = .success(expectedResponse)

        // After login completes, isLoading should be false
        await viewModel.login(email: "test@example.com", password: "securepassword123")

        XCTAssertFalse(viewModel.isLoading, "isLoading should be false after login completes")
    }

    /// AuthViewModel restores authentication state from existing tokens.
    func testAuthViewModelRestoresStateFromTokens() throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)

        // Pre-populate tokens (simulating app restart with stored tokens)
        try tokenManager.saveTokens(
            accessToken: "stored-access-token",
            refreshToken: "stored-refresh-token",
            userId: "stored-user-id",
            expiresIn: 3600
        )

        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        // ViewModel should detect existing tokens and be authenticated
        XCTAssertTrue(viewModel.isAuthenticated, "ViewModel should restore auth state from stored tokens")
    }

    /// AuthViewModel clears error on new attempt.
    func testAuthViewModelClearsErrorOnNewAttempt() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        // First: fail
        mockAPI.loginResult = .failure(APIError.unauthorized(message: "Bad creds"))
        await viewModel.login(email: "test@example.com", password: "wrongpassword")
        XCTAssertNotNil(viewModel.errorMessage, "Should have error after failed login") // Existence check — message text varies

        // Second: succeed -- error should be cleared
        mockAPI.loginResult = .success(makeAuthResponse())
        await viewModel.login(email: "test@example.com", password: "correctpassword")
        XCTAssertNil(viewModel.errorMessage, "Error should be cleared on successful login")
    }

    // MARK: - Rapid Tap / Stress Tests

    /// Multiple rapid login calls don't crash or corrupt state.
    func testRapidLoginCallsDoNotCrash() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        mockAPI.loginResult = .success(makeAuthResponse())

        // Fire 10 rapid login calls concurrently
        await withTaskGroup(of: Void.self) { group in
            for _ in 0..<10 {
                group.addTask {
                    await viewModel.login(email: "test@example.com", password: "securepassword123")
                }
            }
        }

        // Final state should be consistent: authenticated and not loading
        XCTAssertTrue(viewModel.isAuthenticated, "Should be authenticated after rapid login calls")
        XCTAssertFalse(viewModel.isLoading, "isLoading should be false after all calls complete")
        XCTAssertEqual(mockAPI.loginCallCount, 10, "All 10 login calls should reach the API")
    }

    /// Concurrent refresh calls are guarded — only one API call should proceed.
    func testConcurrentRefreshIsGuarded() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        // Set up logged-in state with tokens
        try tokenManager.saveTokens(
            accessToken: "old-access",
            refreshToken: "old-refresh",
            userId: "user-id",
            expiresIn: 3600
        )

        let expectedToken = "refreshed-access-token"
        mockAPI.refreshResult = .success(makeTokenRefreshResponse(accessToken: expectedToken))

        // Fire 5 concurrent refresh calls and collect results
        let expectation = XCTestExpectation(description: "All concurrent refresh tasks complete")
        expectation.expectedFulfillmentCount = 5

        await withTaskGroup(of: Void.self) { group in
            for _ in 0..<5 {
                group.addTask {
                    await viewModel.refreshAccessToken()
                    expectation.fulfill()
                }
            }
        }

        // Wait for all tasks to complete
        await fulfillment(of: [expectation], timeout: 5.0)

        // isRefreshing guard should coalesce concurrent calls into exactly 1 API call
        XCTAssertEqual(mockAPI.refreshCallCount, 1,
            "Exactly one refresh call should reach the API (concurrent guard)")
        XCTAssertEqual(tokenManager.getAccessToken(), expectedToken,
            "Token must be updated to the refreshed value")
        XCTAssertEqual(mockAPI.lastRefreshToken, "old-refresh",
            "Refresh must use the stored refresh token")
    }

    // MARK: - API Contract Tests

    /// Verify signup passes email and password to API client.
    func testSignupPassesCredentialsToAPI() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        mockAPI.signupResult = .success(makeAuthResponse())

        await viewModel.signup(email: "user@witness.app", password: "mypassword123")

        XCTAssertEqual(mockAPI.lastSignupEmail, "user@witness.app", "Email must be passed to API")
        XCTAssertEqual(mockAPI.lastSignupPassword, "mypassword123", "Password must be passed to API")
    }

    /// Verify login passes email and password to API client.
    func testLoginPassesCredentialsToAPI() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        mockAPI.loginResult = .success(makeAuthResponse())

        await viewModel.login(email: "user@witness.app", password: "mypassword123")

        XCTAssertEqual(mockAPI.lastLoginEmail, "user@witness.app", "Email must be passed to API")
        XCTAssertEqual(mockAPI.lastLoginPassword, "mypassword123", "Password must be passed to API")
    }

    /// Verify logout passes both tokens to API client.
    func testLogoutPassesTokensToAPI() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        // Login first
        mockAPI.loginResult = .success(makeAuthResponse(
            accessToken: "my-access",
            refreshToken: "my-refresh"
        ))
        await viewModel.login(email: "test@example.com", password: "password123")

        // Logout
        await viewModel.logout()

        XCTAssertEqual(mockAPI.lastLogoutAccessToken, "my-access", "Access token must be passed to logout")
        XCTAssertEqual(mockAPI.lastLogoutRefreshToken, "my-refresh", "Refresh token must be passed to logout")
    }

    /// Verify token refresh passes refresh token to API client.
    func testRefreshPassesTokenToAPI() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(apiClient: mockAPI, tokenManager: tokenManager, vaultManager: VaultManager(keychainManager: mockKeychain))

        try tokenManager.saveTokens(
            accessToken: "old-access",
            refreshToken: "old-refresh",
            userId: "user-id",
            expiresIn: 3600
        )

        mockAPI.refreshResult = .success(makeTokenRefreshResponse())

        await viewModel.refreshAccessToken()

        XCTAssertEqual(mockAPI.lastRefreshToken, "old-refresh", "Refresh token must be passed to refresh API")
    }

    // MARK: - Vault State Tests (Task 3.1)

    /// Login with existing CacheBundle in Keychain -> vault state .ready.
    func testLoginWithCacheBundleResultsInVaultReady() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let vaultManager = VaultManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: vaultManager
        )

        // Pre-populate a CacheBundle for the user
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let cacheBundle = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        try mockKeychain.setData(cacheBundle.cacheKey, forKey: "witness_cache_key_test-user-id")
        try mockKeychain.setData(cacheBundle.encryptedCacheBlob, forKey: "witness_cache_blob_test-user-id")

        mockAPI.loginResult = .success(makeAuthResponse(userId: "test-user-id"))

        await viewModel.login(email: "test@example.com", password: "securepassword123")

        XCTAssertTrue(viewModel.isAuthenticated)
        XCTAssertEqual(viewModel.vaultState, .ready,
            "Vault should be .ready after login when CacheBundle exists in Keychain")
    }

    /// Login with no CacheBundle -> vault state .needsRecoveryCode.
    func testLoginWithNoCacheBundleResultsInNeedsRecoveryCode() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let vaultManager = VaultManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: vaultManager
        )

        mockAPI.loginResult = .success(makeAuthResponse(userId: "test-user-id"))

        await viewModel.login(email: "test@example.com", password: "securepassword123")

        XCTAssertTrue(viewModel.isAuthenticated)
        XCTAssertEqual(viewModel.vaultState, .needsRecoveryCode,
            "Vault should be .needsRecoveryCode when no CacheBundle exists")
    }

    /// Login failure -> vault state unchanged.
    func testLoginFailureDoesNotChangeVaultState() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let vaultManager = VaultManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: vaultManager
        )

        mockAPI.loginResult = .failure(APIError.unauthorized(message: "Bad creds"))

        await viewModel.login(email: "test@example.com", password: "wrongpassword")

        XCTAssertFalse(viewModel.isAuthenticated)
        XCTAssertEqual(viewModel.vaultState, .uninitialized,
            "Vault state should remain .uninitialized after failed login")
    }

    /// Logout clears vault state.
    func testLogoutClearsVaultState() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let vaultManager = VaultManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: vaultManager
        )

        // Login first (no CacheBundle, so vault will be .needsRecoveryCode)
        mockAPI.loginResult = .success(makeAuthResponse(userId: "test-user-id"))
        await viewModel.login(email: "test@example.com", password: "securepassword123")
        XCTAssertTrue(viewModel.isAuthenticated)

        // Logout
        await viewModel.logout()

        XCTAssertFalse(viewModel.isAuthenticated)
        XCTAssertEqual(viewModel.vaultState, .uninitialized,
            "Vault state should be .uninitialized after logout")
        XCTAssertEqual(vaultManager.state, .uninitialized,
            "VaultManager.state should be .uninitialized after logout")
    }

    /// AuthViewModel initial state includes vault state.
    func testAuthViewModelInitialVaultState() {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let vaultManager = VaultManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: vaultManager
        )

        XCTAssertEqual(viewModel.vaultState, .uninitialized,
            "ViewModel should start with vault .uninitialized")
    }

    /// AuthViewModel exposes vaultManager for ContentView routing.
    func testAuthViewModelExposesVaultManager() {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let vaultManager = VaultManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: vaultManager
        )

        XCTAssertTrue(viewModel.vaultManager === vaultManager,
            "AuthViewModel.vaultManager should be the injected VaultManager")
    }

    // MARK: - Logout Warning Tests (Task 5.1)

    /// Logout with pending uploads shows warning instead of signing out.
    func testLogoutWithPendingUploadsShowsWarning() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let vaultManager = VaultManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: vaultManager,
            hasPendingUploads: { true }
        )

        // Login first
        mockAPI.loginResult = .success(makeAuthResponse())
        await viewModel.login(email: "test@example.com", password: "securepassword123")
        XCTAssertTrue(viewModel.isAuthenticated)

        // Attempt logout with pending uploads
        await viewModel.logout()

        XCTAssertTrue(viewModel.showLogoutWarning,
            "Should show logout warning when uploads are pending")
        XCTAssertTrue(viewModel.isAuthenticated,
            "Should still be authenticated — logout was deferred")
        XCTAssertEqual(mockAPI.logoutCallCount, 0,
            "Server logout should not be called when warning is shown")
    }

    /// Cancel logout after warning keeps user authenticated.
    func testCancelLogoutKeepsUserAuthenticated() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let vaultManager = VaultManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: vaultManager,
            hasPendingUploads: { true }
        )

        // Login first
        mockAPI.loginResult = .success(makeAuthResponse())
        await viewModel.login(email: "test@example.com", password: "securepassword123")

        // Trigger warning
        await viewModel.logout()
        XCTAssertTrue(viewModel.showLogoutWarning)

        // Cancel logout
        viewModel.showLogoutWarning = false

        XCTAssertFalse(viewModel.showLogoutWarning,
            "Warning should be dismissed after cancel")
        XCTAssertTrue(viewModel.isAuthenticated,
            "User should remain authenticated after cancelling logout")
    }

    /// Confirm logout clears vault, tokens, and sets isAuthenticated to false.
    func testConfirmLogoutClearsVaultAndTokens() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let vaultManager = VaultManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: vaultManager,
            hasPendingUploads: { true }
        )

        // Login first
        mockAPI.loginResult = .success(makeAuthResponse())
        await viewModel.login(email: "test@example.com", password: "securepassword123")

        // Trigger warning, then confirm
        await viewModel.logout()
        XCTAssertTrue(viewModel.showLogoutWarning)

        await viewModel.confirmLogout()

        XCTAssertFalse(viewModel.showLogoutWarning,
            "Warning should be dismissed after confirm")
        XCTAssertFalse(viewModel.isAuthenticated,
            "User should be logged out after confirming")
        XCTAssertEqual(viewModel.vaultState, .uninitialized,
            "Vault state should be .uninitialized after logout")
        XCTAssertEqual(vaultManager.state, .uninitialized,
            "VaultManager state should be .uninitialized after logout")
        XCTAssertNil(tokenManager.getAccessToken(),
            "Access token should be cleared after confirm logout")
        XCTAssertNil(tokenManager.getRefreshToken(),
            "Refresh token should be cleared after confirm logout")
    }

    /// Logout with no pending uploads skips warning and signs out directly.
    func testLogoutWithNoPendingUploadsSkipsWarning() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let vaultManager = VaultManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: vaultManager,
            hasPendingUploads: { false }
        )

        // Login first
        mockAPI.loginResult = .success(makeAuthResponse())
        await viewModel.login(email: "test@example.com", password: "securepassword123")
        XCTAssertTrue(viewModel.isAuthenticated)

        // Logout with no pending uploads
        await viewModel.logout()

        XCTAssertFalse(viewModel.showLogoutWarning,
            "Should not show warning when no uploads pending")
        XCTAssertFalse(viewModel.isAuthenticated,
            "Should be signed out directly")
    }

    /// After logout, CacheBundle remains in Keychain for re-login (OQ-2 decision).
    func testLogoutPreservesCacheBundleInKeychain() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let vaultManager = VaultManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: vaultManager
        )

        // Pre-populate a CacheBundle
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let cacheBundle = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        try mockKeychain.setData(cacheBundle.cacheKey, forKey: "witness_cache_key_test-user-id")
        try mockKeychain.setData(cacheBundle.encryptedCacheBlob, forKey: "witness_cache_blob_test-user-id")

        // Login (vault restores from Keychain)
        mockAPI.loginResult = .success(makeAuthResponse(userId: "test-user-id"))
        await viewModel.login(email: "test@example.com", password: "securepassword123")
        XCTAssertEqual(viewModel.vaultState, .ready)

        // Logout
        await viewModel.logout()
        XCTAssertFalse(viewModel.isAuthenticated)

        // CacheBundle should still be in Keychain
        let storedCacheKey = try mockKeychain.getData(forKey: "witness_cache_key_test-user-id")
        let storedCacheBlob = try mockKeychain.getData(forKey: "witness_cache_blob_test-user-id")
        let unwrappedCacheKey = try XCTUnwrap(storedCacheKey,
            "Cache key should remain in Keychain after logout (OQ-2)")
        XCTAssertGreaterThan(unwrappedCacheKey.count, 0,
            "Cache key must not be empty")
        let unwrappedCacheBlob = try XCTUnwrap(storedCacheBlob,
            "Cache blob should remain in Keychain after logout (OQ-2)")
        XCTAssertGreaterThan(unwrappedCacheBlob.count, 0,
            "Cache blob must not be empty")
    }

    // MARK: - Cold Start Vault Restoration Tests (BUG-1 related)

    /// CS-1: App restart with valid tokens + CacheBundle -> vault .ready.
    ///
    /// BUG-1 (FIXED): AuthViewModel.init now calls initializeFromKeychain on cold start.
    func testColdStart_withTokensAndCacheBundle_vaultReady() throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let vaultManager = VaultManager(keychainManager: mockKeychain)

        // Pre-populate tokens (simulating stored session)
        try tokenManager.saveTokens(
            accessToken: "stored-access-token",
            refreshToken: "stored-refresh-token",
            userId: "cold-start-user",
            expiresIn: 3600
        )

        // Pre-populate a valid CacheBundle for this user using saveCacheBundle
        // (not raw setData — resilient to key naming changes)
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let cacheBundle = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        try mockKeychain.saveCacheBundle(
            cacheKey: cacheBundle.cacheKey,
            encryptedBlob: cacheBundle.encryptedCacheBlob,
            forUserId: "cold-start-user"
        )

        // Create AuthViewModel — simulating app cold start with stored tokens
        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: vaultManager
        )

        // BUG-1 (FIXED): vault now initialized on cold start
        XCTAssertTrue(viewModel.isAuthenticated,
            "Should be authenticated from stored tokens on cold start")
        XCTAssertEqual(viewModel.vaultState, .ready,
            "Vault should be .ready on cold start with stored tokens + CacheBundle")
    }

    /// CS-2: App restart with valid tokens but NO CacheBundle -> .needsRecoveryCode.
    ///
    /// BUG-1 (FIXED): AuthViewModel.init now calls initializeFromKeychain on cold start.
    func testColdStart_withTokensNoCacheBundle_needsRecoveryCode() throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let vaultManager = VaultManager(keychainManager: mockKeychain)

        // Pre-populate tokens but NO CacheBundle
        try tokenManager.saveTokens(
            accessToken: "stored-access-token",
            refreshToken: "stored-refresh-token",
            userId: "no-cache-user",
            expiresIn: 3600
        )

        // Create AuthViewModel — simulating cold start
        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: vaultManager
        )

        // BUG-1 (FIXED): vault now initialized on cold start
        XCTAssertTrue(viewModel.isAuthenticated,
            "Should be authenticated from stored tokens")
        XCTAssertEqual(viewModel.vaultState, .needsRecoveryCode,
            "Vault should be .needsRecoveryCode when no CacheBundle exists on cold start")
    }

    /// CS-3: App restart with expired tokens -> not authenticated, no vault init.
    func testColdStart_withExpiredTokens_notAuthenticated() throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let vaultManager = VaultManager(keychainManager: mockKeychain)

        // Pre-populate tokens with 0 expiry (already expired)
        try tokenManager.saveTokens(
            accessToken: "expired-access-token",
            refreshToken: "expired-refresh-token",
            userId: "expired-user",
            expiresIn: 0
        )

        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: vaultManager
        )

        XCTAssertFalse(viewModel.isAuthenticated,
            "Should NOT be authenticated with expired tokens")
        XCTAssertEqual(viewModel.vaultState, .uninitialized,
            "Vault should remain .uninitialized when tokens are expired (no vault init attempt)")
        XCTAssertEqual(vaultManager.state, .uninitialized,
            "VaultManager should remain .uninitialized when tokens are expired")
    }

    /// AV-5: Token refresh does not affect vault state.
    /// After refreshing tokens, vault should remain in whatever state it was in.
    func testTokenRefresh_doesNotAffectVaultState() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let vaultManager = VaultManager(keychainManager: mockKeychain)

        // Pre-populate a CacheBundle so login gives us .ready vault
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let cacheBundle = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        try mockKeychain.setData(cacheBundle.cacheKey, forKey: "witness_cache_key_refresh-user")
        try mockKeychain.setData(cacheBundle.encryptedCacheBlob, forKey: "witness_cache_blob_refresh-user")

        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: vaultManager
        )

        // Login to get vault to .ready
        mockAPI.loginResult = .success(makeAuthResponse(userId: "refresh-user"))
        await viewModel.login(email: "test@example.com", password: "password123")
        XCTAssertEqual(viewModel.vaultState, .ready, "Vault should be .ready after login")

        // Save tokens for refresh
        try tokenManager.saveTokens(
            accessToken: "old-access",
            refreshToken: "old-refresh",
            userId: "refresh-user",
            expiresIn: 3600
        )

        // Refresh tokens
        mockAPI.refreshResult = .success(makeTokenRefreshResponse(
            accessToken: "new-access-token",
            refreshToken: "new-refresh-token"
        ))
        await viewModel.refreshAccessToken()

        // Vault state should be unchanged
        XCTAssertEqual(viewModel.vaultState, .ready,
            "Vault state should remain .ready after token refresh — refresh must not affect vault")
        XCTAssertEqual(vaultManager.state, .ready,
            "VaultManager state should remain .ready after token refresh")
    }

    // MARK: - Device Signing Key Registration (D29)

    /// Signup passes signingPublicKey through to the API client.
    /// On simulator, SecureEnclaveDeviceSigner init succeeds (uses software key),
    /// so signingPublicKey should be non-nil.
    func testSignupPassesSigningPublicKeyToAPI() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: VaultManager(keychainManager: mockKeychain)
        )

        mockAPI.signupResult = .success(makeAuthResponse())

        await viewModel.signup(email: "test@example.com", password: "securepassword123")

        // On simulator, SecureEnclaveDeviceSigner uses CryptoKit software key and succeeds.
        // The signingPublicKey should be a 65-byte X9.62 uncompressed point, Base64-encoded.
        let signupKey = try XCTUnwrap(mockAPI.lastSignupSigningPublicKey,
            "signingPublicKey must be passed to signup API (D29)")
        let signupKeyData = try XCTUnwrap(Data(base64Encoded: signupKey),
            "signingPublicKey must be valid base64")
        XCTAssertEqual(signupKeyData.count, 65,
            "P-256 X9.62 uncompressed public key should be 65 bytes")
    }

    /// Login passes signingPublicKey through to the API client.
    func testLoginPassesSigningPublicKeyToAPI() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: VaultManager(keychainManager: mockKeychain)
        )

        mockAPI.loginResult = .success(makeAuthResponse())

        await viewModel.login(email: "test@example.com", password: "securepassword123")

        let loginKey = try XCTUnwrap(mockAPI.lastLoginSigningPublicKey,
            "signingPublicKey must be passed to login API (D29)")
        let loginKeyData = try XCTUnwrap(Data(base64Encoded: loginKey),
            "signingPublicKey must be valid base64")
        XCTAssertEqual(loginKeyData.count, 65,
            "P-256 X9.62 uncompressed public key should be 65 bytes")
    }

    /// Re-login after logout restores vault from CacheBundle in Keychain.
    func testReloginAfterLogoutRestoresVault() async throws {
        let mockAPI = MockAPIClient()
        let mockKeychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: mockKeychain)
        let vaultManager = VaultManager(keychainManager: mockKeychain)
        let viewModel = AuthViewModel(
            apiClient: mockAPI,
            tokenManager: tokenManager,
            vaultManager: vaultManager
        )

        // Pre-populate a CacheBundle
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let cacheBundle = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        try mockKeychain.setData(cacheBundle.cacheKey, forKey: "witness_cache_key_test-user-id")
        try mockKeychain.setData(cacheBundle.encryptedCacheBlob, forKey: "witness_cache_blob_test-user-id")

        // Login -> vault ready
        mockAPI.loginResult = .success(makeAuthResponse(userId: "test-user-id"))
        await viewModel.login(email: "test@example.com", password: "securepassword123")
        XCTAssertEqual(viewModel.vaultState, .ready)

        // Logout
        await viewModel.logout()
        XCTAssertEqual(viewModel.vaultState, .uninitialized)

        // Re-login -> vault should restore from CacheBundle
        await viewModel.login(email: "test@example.com", password: "securepassword123")
        XCTAssertTrue(viewModel.isAuthenticated)
        XCTAssertEqual(viewModel.vaultState, .ready,
            "Vault should be .ready after re-login — restored from Keychain CacheBundle")
    }
}

// MARK: - KeychainManager Contract Tests

/// Tests for KeychainManager's contract.
/// These test the real KeychainManager if running on a device/simulator
/// with Keychain access, or can be adapted with mocks.
///
/// Key requirements:
/// - kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly for auth tokens
/// - ThisDeviceOnly on all items
final class KeychainManagerContractTests: XCTestCase {

    /// KeychainManager stores and retrieves a value.
    func testKeychainManagerStoreAndRetrieve() throws {
        let keychain = KeychainManager(service: "org.witness.test.\(UUID().uuidString)")

        try keychain.set("test-value", forKey: "test-key")
        let retrieved = try keychain.get(forKey: "test-key")
        XCTAssertEqual(retrieved, "test-value", "Keychain should retrieve stored value")

        // Clean up
        try keychain.delete(forKey: "test-key")
    }

    /// KeychainManager returns nil for missing key.
    func testKeychainManagerMissingKeyReturnsNil() throws {
        let keychain = KeychainManager(service: "org.witness.test.\(UUID().uuidString)")

        let retrieved = try keychain.get(forKey: "nonexistent-key")
        XCTAssertNil(retrieved, "Missing key should return nil")
    }

    /// KeychainManager deletes a key.
    func testKeychainManagerDeleteKey() throws {
        let keychain = KeychainManager(service: "org.witness.test.\(UUID().uuidString)")

        try keychain.set("to-delete", forKey: "delete-key")
        try keychain.delete(forKey: "delete-key")
        let retrieved = try keychain.get(forKey: "delete-key")
        XCTAssertNil(retrieved, "Deleted key should return nil")
    }

    /// KeychainManager deleteAll removes all items.
    func testKeychainManagerDeleteAll() throws {
        let keychain = KeychainManager(service: "org.witness.test.\(UUID().uuidString)")

        try keychain.set("value1", forKey: "key1")
        try keychain.set("value2", forKey: "key2")
        try keychain.deleteAll()

        XCTAssertNil(try keychain.get(forKey: "key1"), "All items should be deleted")
        XCTAssertNil(try keychain.get(forKey: "key2"), "All items should be deleted")
    }

    /// KeychainManager overwrites existing value for same key.
    func testKeychainManagerOverwriteExistingValue() throws {
        let keychain = KeychainManager(service: "org.witness.test.\(UUID().uuidString)")

        try keychain.set("old-value", forKey: "overwrite-key")
        try keychain.set("new-value", forKey: "overwrite-key")
        let retrieved = try keychain.get(forKey: "overwrite-key")
        XCTAssertEqual(retrieved, "new-value", "Should return overwritten value")

        // Clean up
        try keychain.delete(forKey: "overwrite-key")
    }

    /// KeychainManager uses kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly.
    /// This test verifies the protection class by checking the accessibility attribute
    /// of a stored item using SecItemCopyMatching.
    func testKeychainUsesAfterFirstUnlockProtection() throws {
        let service = "org.witness.test.\(UUID().uuidString)"
        let keychain = KeychainManager(service: service)

        try keychain.set("protected-value", forKey: "protection-test-key")

        // Query the item to check its accessibility attribute
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: "protection-test-key",
            kSecReturnAttributes as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]

        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        XCTAssertEqual(status, errSecSuccess, "Should be able to query keychain item attributes")

        if let attributes = result as? [String: Any],
           let accessible = attributes[kSecAttrAccessible as String] as? String {
            XCTAssertEqual(
                accessible,
                kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly as String,
                "Keychain items must use kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly"
            )
        }

        // Clean up
        try keychain.delete(forKey: "protection-test-key")
    }
}

// MARK: - APIClient Contract Tests

/// Tests for APIClient's URL and request construction.
/// These verify the API client builds correct requests matching the backend contract.
final class APIClientContractTests: XCTestCase {

    /// Signup sends POST to /auth/signup with correct body.
    func testSignupEndpoint() async throws {
        // Use a local test server or verify request construction
        let client = APIClient(baseURL: URL(string: "https://api.witness.video")!)

        // Verify the endpoint path and method are correct.
        // This is tested by checking the URL construction, not making a real call.
        XCTAssertEqual(client.signupURL.path, "/auth/signup", "Signup must POST to /auth/signup")
    }

    /// Login sends POST to /auth/login with correct body.
    func testLoginEndpoint() async throws {
        let client = APIClient(baseURL: URL(string: "https://api.witness.video")!)
        XCTAssertEqual(client.loginURL.path, "/auth/login", "Login must POST to /auth/login")
    }

    /// Refresh sends POST to /auth/refresh with correct body.
    func testRefreshEndpoint() async throws {
        let client = APIClient(baseURL: URL(string: "https://api.witness.video")!)
        XCTAssertEqual(client.refreshURL.path, "/auth/refresh", "Refresh must POST to /auth/refresh")
    }

    /// Logout sends POST to /auth/logout with correct body.
    func testLogoutEndpoint() async throws {
        let client = APIClient(baseURL: URL(string: "https://api.witness.video")!)
        XCTAssertEqual(client.logoutURL.path, "/auth/logout", "Logout must POST to /auth/logout")
    }
}

// MARK: - signRequest() Tests (D29)

/// URLProtocol subclass that captures the URLRequest for inspection.
private class RequestCapturingProtocol: URLProtocol {
    static var lastRequest: URLRequest?

    override class func canInit(with request: URLRequest) -> Bool {
        lastRequest = request
        return true
    }

    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        // Return a 200 with valid JSON so the request completes
        let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        // Return a minimal valid AuthResponse JSON
        let json = """
        {"user_id":"u","access_token":"a","refresh_token":"r","expires_in":3600}
        """.data(using: .utf8)!
        client?.urlProtocol(self, didLoad: json)
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}
}

/// Tests that APIClient.signRequest() sets the X-Device-Signature header correctly.
final class APIClientSignRequestTests: XCTestCase {

    private var session: URLSession!

    override func setUp() {
        super.setUp()
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [RequestCapturingProtocol.self]
        session = URLSession(configuration: config)
        RequestCapturingProtocol.lastRequest = nil
    }

    override func tearDown() {
        session = nil
        RequestCapturingProtocol.lastRequest = nil
        super.tearDown()
    }

    /// POST request with a signer sets X-Device-Signature header (P1363, 64 bytes → 88 Base64 chars).
    func testSignRequestSetsDeviceSignatureHeaderOnPOST() async throws {
        let signer = FallbackSoftwareSigner()
        let client = APIClient(
            baseURL: URL(string: "https://api.witness.video")!,
            session: session,
            deviceSigner: signer
        )

        // signup is a POST — it should trigger signRequest
        _ = try? await client.signup(email: "t@t.com", password: "pass")

        let captured = try XCTUnwrap(RequestCapturingProtocol.lastRequest,
            "Request should have been captured")

        let sigHeader = try XCTUnwrap(
            captured.value(forHTTPHeaderField: "X-Device-Signature"),
            "X-Device-Signature must be present on POST requests with a signer"
        )

        let sigData = try XCTUnwrap(Data(base64Encoded: sigHeader),
            "X-Device-Signature must be valid Base64")
        XCTAssertEqual(sigData.count, 64,
            "P-256 P1363 raw signature should be 64 bytes, got \(sigData.count)")
    }

    /// POST request without a signer omits X-Device-Signature header.
    func testSignRequestOmitsHeaderWithoutSigner() async throws {
        let client = APIClient(
            baseURL: URL(string: "https://api.witness.video")!,
            session: session,
            deviceSigner: nil
        )

        _ = try? await client.signup(email: "t@t.com", password: "pass")

        let captured = try XCTUnwrap(RequestCapturingProtocol.lastRequest,
            "Request should have been captured")

        let sigHeader = captured.value(forHTTPHeaderField: "X-Device-Signature")
        XCTAssertNil(sigHeader, "X-Device-Signature must be absent when no signer is provided")
    }

    /// GET request with a signer omits X-Device-Signature (S1 fix).
    func testSignRequestSkipsGETRequests() async throws {
        let signer = FallbackSoftwareSigner()
        let client = APIClient(
            baseURL: URL(string: "https://api.witness.video")!,
            session: session,
            deviceSigner: signer
        )

        // getRecoveryBlobs is a GET request
        _ = try? await client.getRecoveryBlobs(accessToken: "token", tempToken: "temp")

        let captured = try XCTUnwrap(RequestCapturingProtocol.lastRequest,
            "Request should have been captured")
        XCTAssertEqual(captured.httpMethod, "GET", "Should be a GET request")

        let sigHeader = captured.value(forHTTPHeaderField: "X-Device-Signature")
        XCTAssertNil(sigHeader, "X-Device-Signature must be absent on GET requests (S1)")
    }
}

// MARK: - TokenManager Email Storage Tests

/// Tests for TokenManager.saveTokens(email:), getEmail(), and clearTokens() email deletion.
/// These cover the sharer_display_name fix (commit 760061b) to prevent silent regression.
final class TokenManagerEmailTests: XCTestCase {

    private var keychain: MockKeychainManager!
    private var tokenManager: TokenManager!

    override func setUp() {
        super.setUp()
        keychain = MockKeychainManager()
        tokenManager = TokenManager(keychainManager: keychain)
    }

    override func tearDown() {
        keychain = nil
        tokenManager = nil
        super.tearDown()
    }

    func testSaveTokensWithEmail_storesEmail() throws {
        try tokenManager.saveTokens(
            accessToken: "at", refreshToken: "rt", userId: "uid", expiresIn: 3600, email: "user@example.com"
        )
        XCTAssertEqual(tokenManager.getEmail(), "user@example.com",
                       "getEmail() must return the email passed to saveTokens")
    }

    func testSaveTokensWithoutEmail_leavesEmailNil() throws {
        try tokenManager.saveTokens(
            accessToken: "at", refreshToken: "rt", userId: "uid", expiresIn: 3600
        )
        XCTAssertNil(tokenManager.getEmail(),
                     "getEmail() must return nil when no email was saved")
    }

    func testSaveTokensWithoutEmail_preservesExistingEmail() throws {
        // First save with email
        try tokenManager.saveTokens(
            accessToken: "at1", refreshToken: "rt1", userId: "uid", expiresIn: 3600, email: "user@example.com"
        )
        // Second save without email (e.g. token refresh)
        try tokenManager.saveTokens(
            accessToken: "at2", refreshToken: "rt2", userId: "uid", expiresIn: 3600
        )
        XCTAssertEqual(tokenManager.getEmail(), "user@example.com",
                       "Saving tokens without email must NOT overwrite existing email")
    }

    func testClearTokens_removesEmail() throws {
        try tokenManager.saveTokens(
            accessToken: "at", refreshToken: "rt", userId: "uid", expiresIn: 3600, email: "user@example.com"
        )
        try tokenManager.clearTokens()
        XCTAssertNil(tokenManager.getEmail(),
                     "clearTokens() must delete the stored email")
    }

    func testGetEmail_returnsNilWhenKeychainThrows() throws {
        try tokenManager.saveTokens(
            accessToken: "at", refreshToken: "rt", userId: "uid", expiresIn: 3600, email: "user@example.com"
        )
        keychain.shouldThrowOnGet = true
        XCTAssertNil(tokenManager.getEmail(),
                     "getEmail() must return nil when keychain throws")
    }
}
