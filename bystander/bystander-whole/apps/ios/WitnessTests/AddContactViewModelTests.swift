import XCTest
@testable import Witness

// MARK: - Test Rationale: 3.2 -- AddContactViewModel
//
// Spec requirements tested:
// - createContact("Mom") calls createInbox with SHA-256 hash of revoke_token
// - Success -> contact saved to store with .pending status and correct inboxId
// - Success -> URL contains locator in path, claim_bundle in fragment
// - claim_bundle contains access_secret, inbox_id, sharer_x25519_pubkey, sharer_display_name
// - Server failure -> contact NOT saved, state transitions to error
// - Fragment is valid base64url-encoded JSON
// - X25519 pubkey not in Keychain -> error

// MARK: - Mock ContactsAPIClient

private final class MockContactsAPI: ContactsAPIClientProtocol {
    var createInboxResult: Result<(inboxId: String, locator: String), Error> = .success((inboxId: "inbox-uuid-123", locator: "abc123loc"))
    var capturedRevokeTokenHash: String?
    var capturedAccessToken: String?
    var createInboxCallCount = 0

    func createInbox(revokeTokenHash: String, accessToken: String) async throws -> (inboxId: String, locator: String) {
        createInboxCallCount += 1
        capturedRevokeTokenHash = revokeTokenHash
        capturedAccessToken = accessToken
        return try createInboxResult.get()
    }

    func checkInboxStatus(inboxId: String, revokeToken: Data, accessToken: String?) async throws -> (claimed: Bool, x25519Pubkey: Data?) {
        (claimed: false, x25519Pubkey: nil)
    }

    func uploadWrappedKeys(videoId: String, shares: [(inboxId: String, wrappedKey: Data)], accessToken: String) async throws {}

    func claimInbox(locator: String, accessSecretHash: String, x25519Pubkey: Data, accessToken: String) async throws -> String {
        return "mock-inbox"
    }
}

// MARK: - Mock Token Provider

private final class VMTestTokenProvider: TokenProviding {
    var token = "test-jwt-token"

    func getFreshToken() async throws -> String { token }
    func getFreshToken(forceRefresh: Bool) async throws -> String { token }
    func getCachedToken() -> String? { nil }
}

// MARK: - Mock Keychain (local to this file)

private final class VMTestKeychainManager: KeychainManagerProtocol {
    var storage: [String: String] = [:]
    var dataStorage: [String: Data] = [:]
    var shouldThrowOnSetData = false

    func set(_ value: String, forKey key: String) throws { storage[key] = value }
    func get(forKey key: String) throws -> String? { storage[key] }
    func setData(_ value: Data, forKey key: String) throws {
        if shouldThrowOnSetData { throw NSError(domain: "test", code: -1, userInfo: [NSLocalizedDescriptionKey: "Mock setData failure"]) }
        dataStorage[key] = value
    }
    func getData(forKey key: String) throws -> Data? { dataStorage[key] }
    func delete(forKey key: String) throws { storage.removeValue(forKey: key); dataStorage.removeValue(forKey: key) }
    func deleteAll() throws { storage.removeAll(); dataStorage.removeAll() }
}

// MARK: - Test Suite

@MainActor
final class AddContactViewModelTests: XCTestCase {

    private var mockAPI: MockContactsAPI!
    private var mockTokenProvider: VMTestTokenProvider!
    private var keychain: VMTestKeychainManager!
    private var contactStore: ContactStore!
    private var viewModel: AddContactViewModel!
    private let userId = "test-user-123"
    private let fakeX25519Pubkey = Data(repeating: 0xAA, count: 32)

    override func setUp() {
        super.setUp()
        mockAPI = MockContactsAPI()
        mockTokenProvider = VMTestTokenProvider()
        keychain = VMTestKeychainManager()
        contactStore = ContactStore(keychainManager: keychain, userId: userId)

        // Pre-populate X25519 pubkey in keychain (sharer's pubkey)
        keychain.dataStorage["witness_x25519_pubkey_\(userId)"] = fakeX25519Pubkey

        viewModel = AddContactViewModel(
            contactStore: contactStore,
            contactsAPI: mockAPI,
            keychainManager: keychain,
            userId: userId,
            sharerEmail: "the team@example.com",
            tokenProvider: mockTokenProvider
        )
    }

    // MARK: - createContact calls createInbox with SHA-256 hash of revoke_token

    func testCreateContact_callsCreateInbox_withSHA256Hash() async {
        viewModel.displayName = "Mom"
        await viewModel.createContact()

        XCTAssertEqual(mockAPI.createInboxCallCount, 1, "Should call createInbox exactly once")
        // SHA-256 hash should be 64 hex chars
        let hash = mockAPI.capturedRevokeTokenHash ?? ""
        XCTAssertEqual(hash.count, 64, "SHA-256 hex hash should be 64 chars, got \(hash.count)")
        // Verify it's valid hex
        let hexChars = CharacterSet(charactersIn: "0123456789abcdef")
        XCTAssertTrue(hash.unicodeScalars.allSatisfy { hexChars.contains($0) },
            "Hash should be lowercase hex, got: \(hash)")
    }

    // MARK: - Success -> contact saved with .pending status and correct inboxId

    func testCreateContact_success_savesContactWithPendingStatus() async {
        viewModel.displayName = "Mom"
        mockAPI.createInboxResult = .success((inboxId: "inbox-uuid-456", locator: "loc456"))

        await viewModel.createContact()

        let contacts = contactStore.allContacts()
        XCTAssertEqual(contacts.count, 1, "Should save exactly one contact")

        let saved = contacts.first!
        XCTAssertEqual(saved.displayName, "Mom")
        XCTAssertEqual(saved.inboxId, "inbox-uuid-456")
        XCTAssertEqual(saved.status, .pending)
        XCTAssertNil(saved.x25519Pubkey, "Pubkey should be nil for pending contact")
        XCTAssertEqual(saved.revokeToken.count, 32, "Revoke token should be 32 bytes")
    }

    // MARK: - Success -> URL contains locator in path, claim_bundle in fragment

    func testCreateContact_success_URLContainsLocatorAndFragment() async throws {
        viewModel.displayName = "Mom"
        mockAPI.createInboxResult = .success((inboxId: "inbox-uuid-789", locator: "myLocator123"))

        await viewModel.createContact()

        guard case .shareLinkReady(let url) = viewModel.state else {
            XCTFail("Expected .shareLinkReady, got \(viewModel.state)")
            return
        }

        XCTAssertEqual(url.scheme, "https")
        XCTAssertEqual(url.host, "witness.app")
        XCTAssertTrue(url.path.contains("myLocator123"),
            "URL path should contain locator, got: \(url.path)")
        let fragment = try XCTUnwrap(url.fragment, "URL should have a fragment (claim_bundle)")
        XCTAssertFalse(fragment.isEmpty, "Fragment should not be empty")
    }

    // MARK: - claim_bundle contains required fields

    func testCreateContact_success_claimBundleContainsAllFields() async throws {
        viewModel.displayName = "Mom"
        mockAPI.createInboxResult = .success((inboxId: "inbox-uuid-abc", locator: "locABC"))

        await viewModel.createContact()

        guard case .shareLinkReady(let url) = viewModel.state else {
            XCTFail("Expected .shareLinkReady, got \(viewModel.state)")
            return
        }

        // Decode the fragment as base64url JSON
        let fragment = url.fragment!
        guard let jsonData = Data(base64urlEncoded: fragment) else {
            XCTFail("Fragment is not valid base64url")
            return
        }
        guard let bundle = try? JSONSerialization.jsonObject(with: jsonData) as? [String: Any] else {
            XCTFail("Fragment does not decode to JSON dict")
            return
        }

        // Check required fields exist
        let accessSecret = try XCTUnwrap(bundle["access_secret"] as? String,
            "claim_bundle must have access_secret")
        XCTAssertFalse(accessSecret.isEmpty, "access_secret must not be empty")
        XCTAssertEqual(bundle["inbox_id"] as? String, "inbox-uuid-abc",
            "claim_bundle inbox_id must match")
        let sharerPubkey = try XCTUnwrap(bundle["sharer_x25519_pubkey"] as? String,
            "claim_bundle must have sharer_x25519_pubkey")
        XCTAssertFalse(sharerPubkey.isEmpty, "sharer_x25519_pubkey must not be empty")
        XCTAssertEqual(bundle["sharer_display_name"] as? String, "the team@example.com",
            "claim_bundle sharer_display_name must be sharer's email, not contact name")

        // Verify access_secret is base64url of 32 bytes
        let accessSecretB64 = bundle["access_secret"] as! String
        guard let accessSecretData = Data(base64urlEncoded: accessSecretB64) else {
            XCTFail("access_secret is not valid base64url")
            return
        }
        XCTAssertEqual(accessSecretData.count, 32, "access_secret should be 32 bytes")

        // Verify sharer_x25519_pubkey decodes to our fake pubkey
        let pubkeyB64 = bundle["sharer_x25519_pubkey"] as! String
        guard let pubkeyData = Data(base64urlEncoded: pubkeyB64) else {
            XCTFail("sharer_x25519_pubkey is not valid base64url")
            return
        }
        XCTAssertEqual(pubkeyData, fakeX25519Pubkey,
            "sharer_x25519_pubkey should match the stored X25519 public key")
    }

    // MARK: - Server failure -> contact NOT saved, state transitions to error

    func testCreateContact_serverFailure_contactNotSaved() async {
        viewModel.displayName = "Mom"
        mockAPI.createInboxResult = .failure(ContactsAPIError.serverError(statusCode: 500, message: "Internal"))

        await viewModel.createContact()

        XCTAssertEqual(contactStore.allContacts().count, 0,
            "Contact must NOT be saved on server failure")

        guard case .error = viewModel.state else {
            XCTFail("Expected .error state, got \(viewModel.state)")
            return
        }
    }

    // MARK: - Fragment is valid base64url-encoded JSON

    func testCreateContact_success_fragmentIsValidBase64urlJSON() async {
        viewModel.displayName = "Dad"
        mockAPI.createInboxResult = .success((inboxId: "inbox-dad", locator: "locDad"))

        await viewModel.createContact()

        guard case .shareLinkReady(let url) = viewModel.state else {
            XCTFail("Expected .shareLinkReady")
            return
        }

        let fragment = url.fragment!
        // Must be valid base64url (no +, /, or = characters)
        XCTAssertFalse(fragment.contains("+"), "Fragment must not contain + (use base64url)")
        XCTAssertFalse(fragment.contains("/"), "Fragment must not contain / (use base64url)")
        XCTAssertFalse(fragment.contains("="), "Fragment must not contain = padding")

        // Must decode to valid JSON
        guard let data = Data(base64urlEncoded: fragment) else {
            XCTFail("Fragment is not valid base64url")
            return
        }
        XCTAssertNoThrow(try JSONSerialization.jsonObject(with: data),
            "Decoded fragment must be valid JSON")
    }

    // MARK: - X25519 pubkey not in Keychain -> error

    func testCreateContact_noX25519Pubkey_errors() async {
        // Remove the X25519 pubkey from keychain
        keychain.dataStorage.removeValue(forKey: "witness_x25519_pubkey_\(userId)")

        viewModel.displayName = "Mom"
        await viewModel.createContact()

        guard case .error(let message) = viewModel.state else {
            XCTFail("Expected .error state, got \(viewModel.state)")
            return
        }
        XCTAssertTrue(message.contains("Vault"), "Error should mention vault initialization")
        XCTAssertEqual(contactStore.allContacts().count, 0,
            "Contact must NOT be saved when pubkey is missing")
    }

    // MARK: - Name validation: empty name

    func testCreateContact_emptyName_errors() async {
        viewModel.displayName = ""
        await viewModel.createContact()

        guard case .error = viewModel.state else {
            XCTFail("Expected .error for empty name, got \(viewModel.state)")
            return
        }
        XCTAssertEqual(mockAPI.createInboxCallCount, 0, "Should not call API with empty name")
    }

    // MARK: - Name validation: whitespace-only name

    func testCreateContact_whitespaceOnlyName_errors() async {
        viewModel.displayName = "   "
        await viewModel.createContact()

        guard case .error = viewModel.state else {
            XCTFail("Expected .error for whitespace-only name, got \(viewModel.state)")
            return
        }
        XCTAssertEqual(mockAPI.createInboxCallCount, 0, "Should not call API with whitespace-only name")
    }

    // MARK: - Name validation: too long name (>50 chars)

    func testCreateContact_nameTooLong_errors() async {
        viewModel.displayName = String(repeating: "A", count: 51)
        await viewModel.createContact()

        guard case .error = viewModel.state else {
            XCTFail("Expected .error for name > 50 chars, got \(viewModel.state)")
            return
        }
        XCTAssertEqual(mockAPI.createInboxCallCount, 0, "Should not call API with name > 50 chars")
    }

    // MARK: - State transitions through .creatingInbox

    func testCreateContact_transitionsToCreatingInbox() async {
        viewModel.displayName = "Mom"

        // We can't easily observe the intermediate state in a unit test,
        // but we can verify the final successful state
        await viewModel.createContact()

        guard case .shareLinkReady = viewModel.state else {
            XCTFail("Expected .shareLinkReady after successful creation, got \(viewModel.state)")
            return
        }
    }

    // MARK: - JWT token passed to createInbox

    func testCreateContact_passesJWTToken() async {
        mockTokenProvider.token = "my-fresh-jwt"
        viewModel.displayName = "Mom"

        await viewModel.createContact()

        XCTAssertEqual(mockAPI.capturedAccessToken, "my-fresh-jwt",
            "Should pass fresh JWT from token provider to createInbox")
    }

    // MARK: - H7: Orphaned inbox — createInbox succeeds but contact save fails

    func testCreateContact_keychainFailure_orphansInbox() async {
        // Pre-condition: X25519 pubkey is already in keychain (set in setUp)
        // and createInbox will succeed on the server
        viewModel.displayName = "Mom"
        mockAPI.createInboxResult = .success((inboxId: "inbox-orphaned", locator: "loc-orphan"))

        // Make setData throw so that ContactStore.addContact -> saveContacts fails
        keychain.shouldThrowOnSetData = true

        await viewModel.createContact()

        // The createInbox API call succeeded (inbox exists on server),
        // but the contact could not be saved locally
        guard case .error = viewModel.state else {
            XCTFail("Expected .error state when contact save fails, got \(viewModel.state)")
            return
        }

        XCTAssertEqual(contactStore.allContacts().count, 0,
            "Contact must not be saved when keychain write fails")

        // Known limitation: inbox is orphaned on server. No revocation path yet (deferred to task 4.6)
    }
}
