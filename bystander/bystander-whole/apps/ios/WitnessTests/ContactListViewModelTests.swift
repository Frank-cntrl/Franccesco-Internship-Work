import XCTest
@testable import Witness

// MARK: - Test Rationale: ContactListViewModel
//
// Tests cover:
// - loadContacts() populates myContacts from ContactStore
// - loadSharedInboxes() reads keychain index + credentials
// - loadSharedInboxes() handles empty keychain, corrupted data, missing credentials
// - addClaimedInbox() adds to index, deduplicates, handles keychain failure

// MARK: - Mock KeychainManager

private final class ContactListMockKeychainManager: KeychainManagerProtocol {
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

// MARK: - Mock ContactsAPIClient

private final class MockContactsAPI: ContactsAPIClientProtocol {
    func createInbox(revokeTokenHash: String, accessToken: String) async throws -> (inboxId: String, locator: String) {
        ("mock-inbox", "mock-locator")
    }
    func checkInboxStatus(inboxId: String, revokeToken: Data, accessToken: String?) async throws -> (claimed: Bool, x25519Pubkey: Data?) {
        (false, nil)
    }
    func uploadWrappedKeys(videoId: String, shares: [(inboxId: String, wrappedKey: Data)], accessToken: String) async throws {}
    func claimInbox(locator: String, accessSecretHash: String, x25519Pubkey: Data, accessToken: String) async throws -> String {
        "mock-inbox"
    }
}

// MARK: - Test Suite

@MainActor
final class ContactListViewModelTests: XCTestCase {

    private var keychain: ContactListMockKeychainManager!
    private var contactStore: ContactStore!
    private var mockAPI: MockContactsAPI!
    private var viewModel: ContactListViewModel!
    private let userId = "test-user"

    override func setUp() {
        super.setUp()
        keychain = ContactListMockKeychainManager()
        contactStore = ContactStore(keychainManager: keychain, userId: userId)
        mockAPI = MockContactsAPI()
        viewModel = ContactListViewModel(
            contactStore: contactStore,
            contactsAPI: mockAPI,
            keychainManager: keychain,
            userId: userId
        )
    }

    // MARK: - loadContacts() with populated store

    func testLoadContacts_withPopulatedStore_populatesMyContacts() throws {
        let contact1 = TrustedContact(
            id: "c1",
            displayName: "Alice",
            inboxId: "inbox-1",
            x25519Pubkey: nil,
            revokeToken: Data(repeating: 0x01, count: 32),
            status: .pending,
            createdAt: Date()
        )
        let contact2 = TrustedContact(
            id: "c2",
            displayName: "Bob",
            inboxId: "inbox-2",
            x25519Pubkey: Data(repeating: 0x02, count: 32),
            revokeToken: Data(repeating: 0x03, count: 32),
            status: .active,
            createdAt: Date()
        )
        try contactStore.addContact(contact1)
        try contactStore.addContact(contact2)

        viewModel.loadContacts()

        XCTAssertEqual(viewModel.myContacts.count, 2, "Should load both contacts")
        XCTAssertEqual(viewModel.myContacts[0].displayName, "Alice")
        XCTAssertEqual(viewModel.myContacts[1].displayName, "Bob")
    }

    // MARK: - loadSharedInboxes() with valid keychain data

    func testLoadSharedInboxes_withValidKeychainData_populatesSharedInboxes() throws {
        // Set up index with two inbox IDs
        let indexData = try JSONEncoder().encode(["inbox-1", "inbox-2"])
        keychain.dataStorage["witness_claimed_inboxes_\(userId)"] = indexData

        // Credentials for inbox-1
        let cred1: [String: Any] = [
            "access_secret": Data(repeating: 0x01, count: 32).base64urlEncodedString(),
            "sharer_display_name": "Alice"
        ]
        keychain.dataStorage["witness_shared_inbox_inbox-1"] = try JSONSerialization.data(withJSONObject: cred1)

        // Credentials for inbox-2
        let cred2: [String: Any] = [
            "access_secret": Data(repeating: 0x02, count: 32).base64urlEncodedString(),
            "sharer_display_name": "Bob"
        ]
        keychain.dataStorage["witness_shared_inbox_inbox-2"] = try JSONSerialization.data(withJSONObject: cred2)

        viewModel.loadSharedInboxes()

        XCTAssertEqual(viewModel.sharedInboxes.count, 2, "Should load both shared inboxes")
        XCTAssertEqual(viewModel.sharedInboxes[0].inboxId, "inbox-1")
        XCTAssertEqual(viewModel.sharedInboxes[0].sharerDisplayName, "Alice")
        XCTAssertEqual(viewModel.sharedInboxes[1].inboxId, "inbox-2")
        XCTAssertEqual(viewModel.sharedInboxes[1].sharerDisplayName, "Bob")
    }

    // MARK: - loadSharedInboxes() with empty keychain

    func testLoadSharedInboxes_withEmptyKeychain_returnsEmpty() {
        // No index key set at all
        viewModel.loadSharedInboxes()

        XCTAssertTrue(viewModel.sharedInboxes.isEmpty, "Should be empty when no index key exists")
    }

    // MARK: - loadSharedInboxes() with corrupted keychain

    func testLoadSharedInboxes_withCorruptedKeychain_returnsEmpty() {
        // Set index to garbage bytes that won't decode as JSON
        keychain.dataStorage["witness_claimed_inboxes_\(userId)"] = Data([0xFF, 0xFE, 0xFD, 0xFC])

        viewModel.loadSharedInboxes()

        XCTAssertTrue(viewModel.sharedInboxes.isEmpty, "Should be empty when index is corrupted (not crash)")
    }

    // MARK: - loadSharedInboxes() with missing credentials

    func testLoadSharedInboxes_withMissingCredentials_skipsInbox() throws {
        // Set up index with one inbox ID but no credentials for it
        let indexData = try JSONEncoder().encode(["inbox-1"])
        keychain.dataStorage["witness_claimed_inboxes_\(userId)"] = indexData
        // Deliberately NOT setting witness_shared_inbox_inbox-1

        viewModel.loadSharedInboxes()

        XCTAssertTrue(viewModel.sharedInboxes.isEmpty, "Should skip inbox with missing credentials")
    }

    // MARK: - addClaimedInbox() adds inbox to empty index

    func testAddClaimedInbox_addsToEmptyIndex() throws {
        ContactListViewModel.addClaimedInbox(
            inboxId: "inbox-1",
            keychainManager: keychain,
            userId: userId
        )

        let indexKey = "witness_claimed_inboxes_\(userId)"
        let data = try XCTUnwrap(keychain.dataStorage[indexKey],
            "Should write index data to keychain")
        let inboxIds = try JSONDecoder().decode([String].self, from: data)
        XCTAssertEqual(inboxIds, ["inbox-1"], "Index should contain the added inbox")
    }

    // MARK: - addClaimedInbox() duplicate not added twice

    func testAddClaimedInbox_duplicateNotAddedTwice() throws {
        ContactListViewModel.addClaimedInbox(
            inboxId: "inbox-1",
            keychainManager: keychain,
            userId: userId
        )
        ContactListViewModel.addClaimedInbox(
            inboxId: "inbox-1",
            keychainManager: keychain,
            userId: userId
        )

        let indexKey = "witness_claimed_inboxes_\(userId)"
        let data = keychain.dataStorage[indexKey]!
        let inboxIds = try JSONDecoder().decode([String].self, from: data)
        XCTAssertEqual(inboxIds, ["inbox-1"], "Index should contain exactly one entry (no duplicate)")
    }

    // MARK: - addClaimedInbox() keychain write failure does not crash

    func testAddClaimedInbox_keychainWriteFailure_doesNotCrash() {
        keychain.shouldThrowOnSetData = true

        // Should not crash — method uses try? internally
        ContactListViewModel.addClaimedInbox(
            inboxId: "inbox-1",
            keychainManager: keychain,
            userId: userId
        )

        // Verify nothing was written (setData threw)
        let indexKey = "witness_claimed_inboxes_\(userId)"
        XCTAssertNil(keychain.dataStorage[indexKey], "Should not have written data when setData throws")
    }
}
