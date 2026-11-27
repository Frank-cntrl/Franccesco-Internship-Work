import CryptoKit
import XCTest
@testable import Witness

// MARK: - Test Rationale: 6.1 -- Claim Invite Flow
//
// Spec requirements tested:
// - Valid URL -> claim_bundle parsed correctly (all 4 fields extracted)
// - deriveKeypair called with correct inbox_id
// - Claim request sends correct access_secret_hash and x25519_pubkey
// - Successful claim -> credentials stored locally in Keychain
// - URL with missing fragment -> error
// - URL with invalid base64url -> error
// - URL with incomplete claim_bundle (missing field) -> error
// - claim_bundle with access_secret wrong length -> error
// - Claim returns 404 -> "Invite expired or already claimed"
// - Already-claimed inbox -> navigate to claimed state without re-claiming

// MARK: - Mock Contacts API Client

private class MockContactsAPIClient: ContactsAPIClientProtocol {
    var claimInboxResult: Result<String, Error> = .success("inbox-uuid-123")
    var lastClaimLocator: String?
    var lastClaimAccessSecretHash: String?
    var lastClaimX25519Pubkey: Data?
    var lastClaimAccessToken: String?
    var claimInboxCallCount = 0

    func createInbox(revokeTokenHash: String, accessToken: String) async throws -> (inboxId: String, locator: String) {
        ("", "")
    }

    func checkInboxStatus(inboxId: String, revokeToken: Data, accessToken: String?) async throws -> (claimed: Bool, x25519Pubkey: Data?) {
        (false, nil)
    }

    func uploadWrappedKeys(videoId: String, shares: [(inboxId: String, wrappedKey: Data)], accessToken: String) async throws {}

    func claimInbox(locator: String, accessSecretHash: String, x25519Pubkey: Data, accessToken: String) async throws -> String {
        claimInboxCallCount += 1
        lastClaimLocator = locator
        lastClaimAccessSecretHash = accessSecretHash
        lastClaimX25519Pubkey = x25519Pubkey
        lastClaimAccessToken = accessToken
        return try claimInboxResult.get()
    }
}

// MARK: - Mock Token Provider (local to this file)

private final class ClaimMockTokenProvider: TokenProviding {
    var token = "test-jwt-token"
    func getFreshToken() async throws -> String { token }
    func getFreshToken(forceRefresh: Bool) async throws -> String { token }
    func getCachedToken() -> String? { nil }
}

// MARK: - Mock Keychain Manager (local to this file)

private final class ClaimMockKeychainManager: KeychainManagerProtocol {
    var storage: [String: String] = [:]
    var dataStorage: [String: Data] = [:]

    func set(_ value: String, forKey key: String) throws {
        storage[key] = value
    }
    func get(forKey key: String) throws -> String? {
        storage[key]
    }
    func setData(_ value: Data, forKey key: String) throws {
        dataStorage[key] = value
    }
    func getData(forKey key: String) throws -> Data? {
        dataStorage[key]
    }
    func delete(forKey key: String) throws {
        storage.removeValue(forKey: key)
        dataStorage.removeValue(forKey: key)
    }
    func deleteAll() throws {
        storage.removeAll()
        dataStorage.removeAll()
    }
}

// MARK: - Test Helpers

/// Build a valid claim_bundle JSON and base64url-encode it.
/// Returns the full invite URL string and the raw components.
private func makeValidInviteURL(
    accessSecret: Data = Data(repeating: 0xAB, count: 32),
    inboxId: String = "inbox-uuid-123",
    sharerPubkey: Data = Data(repeating: 0xCD, count: 32),
    sharerName: String = "the team",
    locator: String = "abc123locator"
) -> (url: String, accessSecret: Data, inboxId: String, sharerPubkey: Data) {
    let bundle: [String: Any] = [
        "access_secret": accessSecret.base64urlEncodedString(),
        "inbox_id": inboxId,
        "sharer_x25519_pubkey": sharerPubkey.base64urlEncodedString(),
        "sharer_display_name": sharerName
    ]
    let json = try! JSONSerialization.data(withJSONObject: bundle)
    let fragment = json.base64urlEncodedString()
    let url = "https://witness.video/invite/\(locator)#\(fragment)"
    return (url, accessSecret, inboxId, sharerPubkey)
}

// MARK: - Test Suite

@MainActor
final class ClaimInviteTests: XCTestCase {

    private var mockAPI: MockContactsAPIClient!
    private var mockKeychain: ClaimMockKeychainManager!
    private var mockTokenProvider: ClaimMockTokenProvider!
    private var derivedPubkey: Data!
    private var lastDeriveInboxId: String?
    private var vm: ClaimInviteViewModel!

    @MainActor
    override func setUp() {
        super.setUp()
        mockAPI = MockContactsAPIClient()
        mockKeychain = ClaimMockKeychainManager()
        mockTokenProvider = ClaimMockTokenProvider()
        derivedPubkey = Data(repeating: 0xEE, count: 32)
        lastDeriveInboxId = nil

        vm = ClaimInviteViewModel(
            keychainManager: mockKeychain,
            contactsAPI: mockAPI,
            tokenProvider: mockTokenProvider,
            userId: "test-user-claim",
            deriveKeypair: { [self] inboxId in
                self.lastDeriveInboxId = inboxId
                return self.derivedPubkey
            }
        )
    }

    // MARK: - Parse: Valid URL

    /// Valid URL -> claim_bundle parsed correctly (all 4 fields extracted).
    func testValidURLParsesAllFields() {
        let invite = makeValidInviteURL()
        vm.inviteURLString = invite.url

        vm.parseInviteURL()

        if case .confirmClaim(let name) = vm.state {
            XCTAssertEqual(name, "the team")
        } else {
            XCTFail("Expected .confirmClaim, got \(vm.state)")
        }
    }

    /// Parse extracts locator from URL path.
    func testValidURLExtractsLocator() {
        let invite = makeValidInviteURL(locator: "my-locator-xyz")
        vm.inviteURLString = invite.url

        vm.parseInviteURL()

        // Locator is stored internally; we verify it's used during claim
        if case .confirmClaim = vm.state {
            // OK
        } else {
            XCTFail("Expected .confirmClaim, got \(vm.state)")
        }
    }

    // MARK: - Parse: Error Cases

    /// URL with missing fragment -> error.
    func testMissingFragmentProducesError() {
        vm.inviteURLString = "https://witness.video/invite/abc123"

        vm.parseInviteURL()

        if case .error(let msg) = vm.state {
            XCTAssertEqual(msg, "Invalid invite link")
        } else {
            XCTFail("Expected .error, got \(vm.state)")
        }
    }

    /// URL with invalid base64url fragment -> error.
    func testInvalidBase64URLProducesError() {
        vm.inviteURLString = "https://witness.video/invite/abc123#!!!not-valid-base64!!!"

        vm.parseInviteURL()

        if case .error(let msg) = vm.state {
            XCTAssertEqual(msg, "Invalid invite link")
        } else {
            XCTFail("Expected .error, got \(vm.state)")
        }
    }

    /// URL with incomplete claim_bundle (missing field) -> error.
    func testMissingFieldProducesError() {
        // Build a bundle missing sharer_x25519_pubkey
        let bundle: [String: Any] = [
            "access_secret": Data(repeating: 0xAB, count: 32).base64urlEncodedString(),
            "inbox_id": "inbox-uuid-123",
            // missing sharer_x25519_pubkey
            "sharer_display_name": "the team"
        ]
        let json = try! JSONSerialization.data(withJSONObject: bundle)
        let fragment = json.base64urlEncodedString()
        vm.inviteURLString = "https://witness.video/invite/abc123#\(fragment)"

        vm.parseInviteURL()

        if case .error(let msg) = vm.state {
            XCTAssertEqual(msg, "Invalid invite link")
        } else {
            XCTFail("Expected .error, got \(vm.state)")
        }
    }

    /// claim_bundle with access_secret wrong length -> error.
    func testAccessSecretWrongLengthProducesError() {
        let invite = makeValidInviteURL(accessSecret: Data(repeating: 0xAB, count: 16)) // 16 bytes, not 32
        vm.inviteURLString = invite.url

        vm.parseInviteURL()

        if case .error(let msg) = vm.state {
            XCTAssertEqual(msg, "Invalid invite link")
        } else {
            XCTFail("Expected .error, got \(vm.state)")
        }
    }

    /// claim_bundle with sharer_x25519_pubkey wrong length -> error.
    func testSharerPubkeyWrongLengthProducesError() {
        let invite = makeValidInviteURL(sharerPubkey: Data(repeating: 0xCD, count: 16)) // 16 bytes, not 32
        vm.inviteURLString = invite.url

        vm.parseInviteURL()

        if case .error(let msg) = vm.state {
            XCTAssertEqual(msg, "Invalid invite link")
        } else {
            XCTFail("Expected .error, got \(vm.state)")
        }
    }

    /// Empty string URL -> error.
    func testEmptyURLProducesError() {
        vm.inviteURLString = ""

        vm.parseInviteURL()

        if case .error(let msg) = vm.state {
            XCTAssertEqual(msg, "Invalid invite link")
        } else {
            XCTFail("Expected .error, got \(vm.state)")
        }
    }

    /// sharer_display_name too long (>50 chars) -> error.
    func testSharerNameTooLongProducesError() {
        let longName = String(repeating: "A", count: 51)
        let invite = makeValidInviteURL(sharerName: longName)
        vm.inviteURLString = invite.url

        vm.parseInviteURL()

        if case .error(let msg) = vm.state {
            XCTAssertEqual(msg, "Invalid invite link")
        } else {
            XCTFail("Expected .error for long name, got \(vm.state)")
        }
    }

    // MARK: - Already Claimed

    /// Already-claimed inbox -> navigate to claimed state without re-claiming.
    func testAlreadyClaimedInboxSkipsClaim() {
        let invite = makeValidInviteURL()
        // Pre-store inbox in keychain
        let keychainKey = "witness_shared_inbox_\(invite.inboxId)"
        try! mockKeychain.setData(Data("existing".utf8), forKey: keychainKey)

        vm.inviteURLString = invite.url
        vm.parseInviteURL()

        if case .claimed(let inboxId) = vm.state {
            XCTAssertEqual(inboxId, invite.inboxId)
        } else {
            XCTFail("Expected .claimed, got \(vm.state)")
        }
    }

    // MARK: - Claim Flow

    /// deriveKeypair called with correct inbox_id.
    func testClaimCallsDeriveKeypairWithCorrectInboxId() async {
        let invite = makeValidInviteURL()
        vm.inviteURLString = invite.url
        vm.parseInviteURL()

        await vm.claimInvite()

        XCTAssertEqual(lastDeriveInboxId, invite.inboxId)
    }

    /// Claim request sends correct access_secret_hash (SHA-256 hex) and x25519_pubkey.
    func testClaimSendsCorrectHashAndPubkey() async {
        let accessSecret = Data(repeating: 0xAB, count: 32)
        let invite = makeValidInviteURL(accessSecret: accessSecret)
        vm.inviteURLString = invite.url
        vm.parseInviteURL()

        await vm.claimInvite()

        // Verify access_secret_hash is SHA-256 hex of the access_secret
        let expectedHash = sha256Hex(accessSecret)
        XCTAssertEqual(mockAPI.lastClaimAccessSecretHash, expectedHash)

        // Verify x25519_pubkey is the derived pubkey
        XCTAssertEqual(mockAPI.lastClaimX25519Pubkey, derivedPubkey)

        // Verify locator
        XCTAssertEqual(mockAPI.lastClaimLocator, "abc123locator")
    }

    /// Successful claim -> credentials stored locally in Keychain.
    func testSuccessfulClaimStoresCredentials() async throws {
        let invite = makeValidInviteURL()
        vm.inviteURLString = invite.url
        vm.parseInviteURL()

        await vm.claimInvite()

        // Verify state
        if case .claimed(let inboxId) = vm.state {
            XCTAssertEqual(inboxId, invite.inboxId)
        } else {
            XCTFail("Expected .claimed, got \(vm.state)")
        }

        // Verify keychain storage
        let keychainKey = "witness_shared_inbox_\(invite.inboxId)"
        let storedData = try XCTUnwrap(try mockKeychain.getData(forKey: keychainKey),
            "Keychain must contain data for claimed inbox")

        // Verify stored JSON has correct fields
        let stored = try XCTUnwrap(
            try JSONSerialization.jsonObject(with: storedData) as? [String: Any],
            "Stored data must be valid JSON dict")
        XCTAssertEqual(stored["inbox_id"] as? String, invite.inboxId)
        XCTAssertEqual(stored["sharer_display_name"] as? String, "the team")
        let accessSecret = try XCTUnwrap(stored["access_secret"] as? String,
            "Stored JSON must contain access_secret")
        XCTAssertFalse(accessSecret.isEmpty, "access_secret must not be empty")
    }

    /// Claim returns 404 -> "Invite expired or already claimed".
    func testClaim404ProducesExpiredError() async {
        let invite = makeValidInviteURL()
        vm.inviteURLString = invite.url
        vm.parseInviteURL()

        mockAPI.claimInboxResult = .failure(ContactsAPIError.notFound)

        await vm.claimInvite()

        if case .error(let msg) = vm.state {
            XCTAssertEqual(msg, "Invite expired or already claimed")
        } else {
            XCTFail("Expected .error, got \(vm.state)")
        }
    }

    /// Claim when deriveKeypair throws -> error about account setup.
    func testDeriveKeypairFailureProducesSetupError() async {
        let invite = makeValidInviteURL()
        vm.inviteURLString = invite.url
        vm.parseInviteURL()

        // Replace vm with one that has a failing deriveKeypair
        vm = ClaimInviteViewModel(
            keychainManager: mockKeychain,
            contactsAPI: mockAPI,
            tokenProvider: mockTokenProvider,
            userId: "test-user-claim",
            deriveKeypair: { _ in throw NSError(domain: "test", code: 1) }
        )
        vm.inviteURLString = invite.url
        vm.parseInviteURL()
        await vm.claimInvite()

        if case .error(let msg) = vm.state {
            XCTAssertEqual(msg, "Please set up your account first")
        } else {
            XCTFail("Expected .error, got \(vm.state)")
        }
    }

    /// Claim not called if state is not confirmClaim.
    func testClaimDoesNothingIfNotConfirmState() async {
        // Don't parse -- state is .idle
        await vm.claimInvite()

        XCTAssertEqual(mockAPI.claimInboxCallCount, 0)
        if case .idle = vm.state {
            // OK
        } else {
            XCTFail("Expected .idle, got \(vm.state)")
        }
    }

    // MARK: - JWT Auth (D25)

    /// Claim sends JWT from tokenProvider, NOT the access_secret.
    func testClaimUsesJWTNotAccessSecret() async {
        mockTokenProvider.token = "my-fresh-jwt-token"
        let invite = makeValidInviteURL()
        vm.inviteURLString = invite.url
        vm.parseInviteURL()

        await vm.claimInvite()

        XCTAssertEqual(mockAPI.lastClaimAccessToken, "my-fresh-jwt-token",
            "Claim must use JWT from tokenProvider, not the access_secret")
    }

    // MARK: - Server InboxId Mismatch (H4)

    /// When server returns a different inboxId than the bundle's, credentials are stored
    /// under the server-returned inboxId (server is authoritative).
    func testServerInboxIdMismatchStoresUnderServerInboxId() async throws {
        let bundleInboxId = "bundle-inbox-aaa"
        let serverInboxId = "server-inbox-bbb"

        mockAPI.claimInboxResult = .success(serverInboxId)

        let invite = makeValidInviteURL(inboxId: bundleInboxId)
        vm.inviteURLString = invite.url
        vm.parseInviteURL()

        await vm.claimInvite()

        // State should use server-returned inboxId
        if case .claimed(let claimedId) = vm.state {
            XCTAssertEqual(claimedId, serverInboxId,
                "Claimed state should use server-returned inboxId, not bundle inboxId")
        } else {
            XCTFail("Expected .claimed, got \(vm.state)")
        }

        // Credentials stored under server inboxId
        let serverKey = "witness_shared_inbox_\(serverInboxId)"
        let storedData = try XCTUnwrap(try mockKeychain.getData(forKey: serverKey),
            "Credentials must be stored under server-returned inboxId")

        // Verify the stored inbox_id is the server's
        let stored = try? JSONSerialization.jsonObject(with: storedData) as? [String: Any]
        XCTAssertEqual(stored?["inbox_id"] as? String, serverInboxId,
            "Stored inbox_id must be the server-returned value")

        // Nothing stored under the bundle's inboxId
        let bundleKey = "witness_shared_inbox_\(bundleInboxId)"
        let bundleData = try? mockKeychain.getData(forKey: bundleKey)
        XCTAssertNil(bundleData, "No credentials should be stored under bundle inboxId")
    }

    // MARK: - Helpers

    private func sha256Hex(_ data: Data) -> String {
        let hash = SHA256.hash(data: data)
        return hash.map { String(format: "%02x", $0) }.joined()
    }
}
