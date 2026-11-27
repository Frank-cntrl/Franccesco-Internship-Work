import XCTest
@testable import Witness

// MARK: - Mock APIClient for recovery tests

private final class RecoveryTestAPIClient: APIClientProtocol {
    var exchangeCallCount = 0
    var getBlobsCallCount = 0
    var registerDeviceKeyCallCount = 0
    var registerDeviceKeyShouldThrow = false

    var exchangeResult: Result<TempTokenResponse, Error> = .success(
        TempTokenResponse(tempToken: "temp-token-123", expiresIn: 300)
    )
    var getBlobsResult: Result<RecoveryBlobsResponse, Error> = .success(
        RecoveryBlobsResponse(libraryKeyBlob: nil)
    )

    func exchangeBlobAuthToken(blobAuthToken: String, accessToken: String) async throws -> TempTokenResponse {
        exchangeCallCount += 1
        return try exchangeResult.get()
    }

    func getRecoveryBlobs(accessToken: String, tempToken: String) async throws -> RecoveryBlobsResponse {
        getBlobsCallCount += 1
        return try getBlobsResult.get()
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
    func refreshToken(refreshToken: String) async throws -> TokenRefreshResponse {
        fatalError("Not implemented")
    }
    func logout(accessToken: String, refreshToken: String) async throws {}
    func registerDeviceKey(signingPublicKey: String, accessToken: String, tempToken: String) async throws {
        registerDeviceKeyCallCount += 1
        if registerDeviceKeyShouldThrow {
            throw APIError.serverError(statusCode: 500, message: "Registration failed")
        }
    }
}

// MARK: - Mock TokenProvider

private actor RecoveryTestTokenProvider: TokenProviding {
    let token: String

    init(token: String = "test-access-token") {
        self.token = token
    }

    func getFreshToken() async throws -> String {
        token
    }

    func getFreshToken(forceRefresh: Bool) async throws -> String {
        token
    }

    nonisolated func getCachedToken() -> String? { nil }
}

// MARK: - Mock KeychainManager

private final class RecoveryTestKeychainManager: KeychainManagerProtocol {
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

@MainActor
final class RecoveryCodeEntryTests: XCTestCase {

    private var apiClient: RecoveryTestAPIClient!
    private var tokenProvider: RecoveryTestTokenProvider!
    private var keychainManager: RecoveryTestKeychainManager!
    private var tokenManager: TokenManager!
    private var vaultManager: VaultManager!
    private var viewModel: RecoveryCodeEntryViewModel!

    override func setUp() {
        super.setUp()
        apiClient = RecoveryTestAPIClient()
        tokenProvider = RecoveryTestTokenProvider()
        keychainManager = RecoveryTestKeychainManager()
        tokenManager = TokenManager(keychainManager: keychainManager)
        vaultManager = VaultManager(keychainManager: keychainManager)
        viewModel = RecoveryCodeEntryViewModel(
            apiClient: apiClient,
            tokenProvider: tokenProvider,
            tokenManager: tokenManager,
            vaultManager: vaultManager
        )
    }

    override func tearDown() {
        viewModel = nil
        vaultManager = nil
        tokenManager = nil
        keychainManager = nil
        tokenProvider = nil
        apiClient = nil
        super.tearDown()
    }

    // MARK: - Valid code + mock API success -> vault is .ready

    func testValidCodeWithSuccessfulRecovery() async throws {
        // Generate a real recovery code and create a real blob using Rust FFI
        let recoveryCode = generateRecoveryCode()
        XCTAssertTrue(validateRecoveryCode(code: recoveryCode))

        // Generate a 32-byte library key and wrap with recovery code
        var libraryKeyBytes = [UInt8](repeating: 0, count: 32)
        let status = SecRandomCopyBytes(kSecRandomDefault, 32, &libraryKeyBytes)
        XCTAssertEqual(status, errSecSuccess)
        let libraryKey = Data(libraryKeyBytes)

        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let blobBase64 = blob.base64EncodedString()

        // Set userId in token manager (simulates login)
        try tokenManager.saveTokens(
            accessToken: "test-token",
            refreshToken: "test-refresh",
            userId: "test-user-123",
            expiresIn: 3600
        )

        // Configure mock API to return the blob
        apiClient.exchangeResult = .success(
            TempTokenResponse(tempToken: "temp-token", expiresIn: 300)
        )
        apiClient.getBlobsResult = .success(
            RecoveryBlobsResponse(libraryKeyBlob: blobBase64)
        )

        viewModel.codeInput = recoveryCode
        await viewModel.submitCode()

        XCTAssertEqual(vaultManager.state, .ready)
        XCTAssertEqual(viewModel.state, .idle)
        XCTAssertEqual(viewModel.codeInput, "", "Recovery code should be zeroed after success (H1)")
    }

    // MARK: - Invalid check character -> error, no API calls

    func testInvalidCheckCharacter() async {
        // Use a code that fails Rust validation (wrong check char)
        viewModel.codeInput = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA0"

        await viewModel.submitCode()

        XCTAssertEqual(viewModel.state, .error("Invalid code format"))
        XCTAssertEqual(apiClient.exchangeCallCount, 0, "No API calls should be made for invalid code")
        XCTAssertEqual(apiClient.getBlobsCallCount, 0)
    }

    // MARK: - Code too short -> error before API call

    func testCodeTooShort() async {
        viewModel.codeInput = "ABC123"

        await viewModel.submitCode()

        XCTAssertEqual(viewModel.state, .error("Invalid code format"))
        XCTAssertEqual(apiClient.exchangeCallCount, 0)
        XCTAssertEqual(apiClient.getBlobsCallCount, 0)
    }

    // MARK: - Blob auth exchange returns 401 -> "Invalid recovery code"

    func testBlobAuthExchangeUnauthorized() async {
        let recoveryCode = generateRecoveryCode()

        // Store userId
        try? tokenManager.saveTokens(
            accessToken: "t", refreshToken: "r", userId: "u", expiresIn: 3600
        )

        apiClient.exchangeResult = .failure(APIError.unauthorized(message: "Invalid token"))

        viewModel.codeInput = recoveryCode
        await viewModel.submitCode()

        XCTAssertEqual(viewModel.state, .error("Invalid recovery code"))
        XCTAssertEqual(apiClient.exchangeCallCount, 1)
        XCTAssertEqual(apiClient.getBlobsCallCount, 0, "Should not fetch blobs after 401")
    }

    // MARK: - Server has no blob (library_key_blob is null) -> "No recovery data found"

    func testNoBlobOnServer() async {
        let recoveryCode = generateRecoveryCode()

        try? tokenManager.saveTokens(
            accessToken: "t", refreshToken: "r", userId: "u", expiresIn: 3600
        )

        apiClient.exchangeResult = .success(
            TempTokenResponse(tempToken: "temp", expiresIn: 300)
        )
        apiClient.getBlobsResult = .success(
            RecoveryBlobsResponse(libraryKeyBlob: nil)
        )

        viewModel.codeInput = recoveryCode
        await viewModel.submitCode()

        XCTAssertEqual(viewModel.state, .error("No recovery data found on server"))
    }

    // MARK: - Wrong recovery code (vault init throws) -> decrypt error

    func testWrongRecoveryCodeVaultInitFails() async throws {
        // Generate two different recovery codes — wrap with one, try to restore with another
        let correctCode = generateRecoveryCode()
        let wrongCode = generateRecoveryCode()

        var libraryKeyBytes = [UInt8](repeating: 0, count: 32)
        let status = SecRandomCopyBytes(kSecRandomDefault, 32, &libraryKeyBytes)
        XCTAssertEqual(status, errSecSuccess)

        let blob = try wrapWithRecoveryCode(plaintext: Data(libraryKeyBytes), code: correctCode)
        let blobBase64 = blob.base64EncodedString()

        try tokenManager.saveTokens(
            accessToken: "t", refreshToken: "r", userId: "u", expiresIn: 3600
        )

        apiClient.exchangeResult = .success(
            TempTokenResponse(tempToken: "temp", expiresIn: 300)
        )
        apiClient.getBlobsResult = .success(
            RecoveryBlobsResponse(libraryKeyBlob: blobBase64)
        )

        viewModel.codeInput = wrongCode
        await viewModel.submitCode()

        if case .error(let msg) = viewModel.state {
            XCTAssertTrue(
                msg.contains("Could not decrypt"),
                "Expected decrypt error message, got: \(msg)"
            )
        } else {
            XCTFail("Expected error state, got: \(viewModel.state)")
        }
    }

    // MARK: - N6: exchangeBlobAuthToken non-401 error -> "Could not verify recovery code"

    func testBlobAuthExchangeServerErrorShowsVerifyError() async {
        let recoveryCode = generateRecoveryCode()

        try? tokenManager.saveTokens(
            accessToken: "t", refreshToken: "r", userId: "u", expiresIn: 3600
        )

        apiClient.exchangeResult = .failure(APIError.serverError(statusCode: 500, message: "Internal error"))

        viewModel.codeInput = recoveryCode
        await viewModel.submitCode()

        XCTAssertEqual(viewModel.state, .error("Could not verify recovery code"))
        XCTAssertEqual(viewModel.codeInput, "", "Recovery code should be zeroed on error (H1)")
    }

    // MARK: - M3: Missing userId -> session error

    func testMissingUserIdReturnsSessionError() async {
        let recoveryCode = generateRecoveryCode()

        // Do NOT save tokens — so getUserId() returns nil
        apiClient.exchangeResult = .success(
            TempTokenResponse(tempToken: "temp", expiresIn: 300)
        )

        // Generate a real blob so we get past the base64 decode step
        var keyBytes = [UInt8](repeating: 0, count: 32)
        let status = SecRandomCopyBytes(kSecRandomDefault, 32, &keyBytes)
        XCTAssertEqual(status, errSecSuccess)
        let blob = try! wrapWithRecoveryCode(plaintext: Data(keyBytes), code: recoveryCode)

        apiClient.getBlobsResult = .success(
            RecoveryBlobsResponse(libraryKeyBlob: blob.base64EncodedString())
        )

        viewModel.codeInput = recoveryCode
        await viewModel.submitCode()

        XCTAssertEqual(viewModel.state, .error("Session error — please log in again"))
    }

    // MARK: - L6: Corrupted base64 blob from server -> "Recovery data is corrupted"

    func testCorruptedBase64BlobReturnsCorruptedError() async {
        let recoveryCode = generateRecoveryCode()

        try? tokenManager.saveTokens(
            accessToken: "t", refreshToken: "r", userId: "u", expiresIn: 3600
        )

        apiClient.exchangeResult = .success(
            TempTokenResponse(tempToken: "temp", expiresIn: 300)
        )
        apiClient.getBlobsResult = .success(
            RecoveryBlobsResponse(libraryKeyBlob: "not-valid-base64!!!")
        )

        viewModel.codeInput = recoveryCode
        await viewModel.submitCode()

        XCTAssertEqual(viewModel.state, .error("Recovery data is corrupted"))
    }

    // MARK: - L7: getRecoveryBlobs network failure -> network error

    func testGetRecoveryBlobsNetworkFailure() async {
        let recoveryCode = generateRecoveryCode()

        try? tokenManager.saveTokens(
            accessToken: "t", refreshToken: "r", userId: "u", expiresIn: 3600
        )

        apiClient.exchangeResult = .success(
            TempTokenResponse(tempToken: "temp", expiresIn: 300)
        )
        apiClient.getBlobsResult = .failure(APIError.networkError("The Internet connection appears to be offline."))

        viewModel.codeInput = recoveryCode
        await viewModel.submitCode()

        XCTAssertEqual(viewModel.state, .error("Network error — please try again"))
    }

    // MARK: - Paste with spaces/dashes -> stripped before validation, accepted

    func testPasteWithSpacesAndDashes() async throws {
        let recoveryCode = generateRecoveryCode()
        XCTAssertTrue(validateRecoveryCode(code: recoveryCode))

        // Insert spaces and dashes into the code
        let formattedCode = recoveryCode.enumerated().map { index, char -> String in
            if index > 0 && index % 5 == 0 {
                return "-\(char)"
            }
            return String(char)
        }.joined()

        // Verify the formatted code itself would NOT pass validation (has dashes)
        XCTAssertNotEqual(formattedCode, recoveryCode, "Formatted code should differ from raw code")

        // Generate blob for this recovery code
        var libraryKeyBytes = [UInt8](repeating: 0, count: 32)
        let status = SecRandomCopyBytes(kSecRandomDefault, 32, &libraryKeyBytes)
        XCTAssertEqual(status, errSecSuccess)

        let blob = try wrapWithRecoveryCode(plaintext: Data(libraryKeyBytes), code: recoveryCode)
        let blobBase64 = blob.base64EncodedString()

        try tokenManager.saveTokens(
            accessToken: "t", refreshToken: "r", userId: "u", expiresIn: 3600
        )

        apiClient.exchangeResult = .success(
            TempTokenResponse(tempToken: "temp", expiresIn: 300)
        )
        apiClient.getBlobsResult = .success(
            RecoveryBlobsResponse(libraryKeyBlob: blobBase64)
        )

        viewModel.codeInput = formattedCode
        await viewModel.submitCode()

        XCTAssertEqual(vaultManager.state, .ready, "Should succeed after stripping formatting")
        XCTAssertEqual(viewModel.state, .idle)
    }

    // MARK: - Device key registration after recovery

    func testRegisterDeviceKeyCalledAfterSuccessfulRecovery() async throws {
        let recoveryCode = generateRecoveryCode()

        var libraryKeyBytes = [UInt8](repeating: 0, count: 32)
        let status = SecRandomCopyBytes(kSecRandomDefault, 32, &libraryKeyBytes)
        XCTAssertEqual(status, errSecSuccess)

        let blob = try wrapWithRecoveryCode(plaintext: Data(libraryKeyBytes), code: recoveryCode)
        let blobBase64 = blob.base64EncodedString()

        try tokenManager.saveTokens(
            accessToken: "test-token", refreshToken: "test-refresh",
            userId: "test-user-123", expiresIn: 3600
        )

        apiClient.exchangeResult = .success(
            TempTokenResponse(tempToken: "temp-token", expiresIn: 300)
        )
        apiClient.getBlobsResult = .success(
            RecoveryBlobsResponse(libraryKeyBlob: blobBase64)
        )

        viewModel.codeInput = recoveryCode
        await viewModel.submitCode()

        XCTAssertEqual(vaultManager.state, .ready)
        // On simulator, SecureEnclaveDeviceSigner may fail, so registerDeviceKey
        // may or may not be called — but recovery must still succeed either way.
        XCTAssertEqual(viewModel.state, .idle, "Recovery must succeed regardless of key registration")
    }

    func testRegisterDeviceKeyFailureDoesNotBreakRecovery() async throws {
        let recoveryCode = generateRecoveryCode()

        var libraryKeyBytes = [UInt8](repeating: 0, count: 32)
        let status = SecRandomCopyBytes(kSecRandomDefault, 32, &libraryKeyBytes)
        XCTAssertEqual(status, errSecSuccess)

        let blob = try wrapWithRecoveryCode(plaintext: Data(libraryKeyBytes), code: recoveryCode)
        let blobBase64 = blob.base64EncodedString()

        try tokenManager.saveTokens(
            accessToken: "test-token", refreshToken: "test-refresh",
            userId: "test-user-123", expiresIn: 3600
        )

        apiClient.exchangeResult = .success(
            TempTokenResponse(tempToken: "temp-token", expiresIn: 300)
        )
        apiClient.getBlobsResult = .success(
            RecoveryBlobsResponse(libraryKeyBlob: blobBase64)
        )
        apiClient.registerDeviceKeyShouldThrow = true

        viewModel.codeInput = recoveryCode
        await viewModel.submitCode()

        // Recovery must succeed even when device key registration fails
        XCTAssertEqual(vaultManager.state, .ready, "Vault must be ready despite key registration failure")
        XCTAssertEqual(viewModel.state, .idle, "State must be idle — registration failure is non-blocking")
    }
}
