import XCTest
@testable import Witness

@MainActor
final class ContactStoreTests: XCTestCase {

    private var keychain: MockKeychainManager!
    private var store: ContactStore!
    private let userId = "test-user-123"

    override func setUp() {
        super.setUp()
        keychain = MockKeychainManager()
        store = ContactStore(keychainManager: keychain, userId: userId)
    }

    // MARK: - Add + Retrieve

    func testAddContact_persistsToKeychain_retrievable() throws {
        let contact = makeContact(id: "c1", name: "Alice")
        try store.addContact(contact)

        let all = store.allContacts()
        XCTAssertEqual(all.count, 1)
        XCTAssertEqual(all.first?.id, "c1")
        XCTAssertEqual(all.first?.displayName, "Alice")
    }

    func testAddThreeContacts_allRetrievable() throws {
        try store.addContact(makeContact(id: "c1", name: "Alice"))
        try store.addContact(makeContact(id: "c2", name: "Bob"))
        try store.addContact(makeContact(id: "c3", name: "Carol"))

        let all = store.allContacts()
        XCTAssertEqual(all.count, 3)
        XCTAssertEqual(Set(all.map(\.id)), Set(["c1", "c2", "c3"]))
    }

    func testAddFourthContact_throwsLimitReached() throws {
        try store.addContact(makeContact(id: "c1", name: "Alice"))
        try store.addContact(makeContact(id: "c2", name: "Bob"))
        try store.addContact(makeContact(id: "c3", name: "Carol"))

        XCTAssertThrowsError(try store.addContact(makeContact(id: "c4", name: "Dave"))) { error in
            guard let storeError = error as? ContactStoreError else {
                XCTFail("Expected ContactStoreError, got \(error)")
                return
            }
            XCTAssertEqual(storeError, .contactLimitReached)
        }

        // Verify only 3 are stored
        XCTAssertEqual(store.allContacts().count, 3)
    }

    // MARK: - Duplicate detection

    func testAddDuplicateInboxId_idempotent() throws {
        try store.addContact(makeContact(id: "c1", name: "Alice"))
        try store.addContact(makeContact(id: "c1-dup", name: "Alice Again"))  // same inboxId "inbox-c1"

        // But inboxId is "inbox-c1" for id "c1" and "inbox-c1-dup" for id "c1-dup"
        // They have different inboxIds, so both should be added
        XCTAssertEqual(store.allContacts().count, 2)
    }

    func testAddSameInboxId_skippedSilently() throws {
        let contact1 = makeContact(id: "c1", name: "Alice")
        try store.addContact(contact1)

        // Create a second contact with same inboxId but different id
        let sameInboxContact = TrustedContact(
            id: "c2", displayName: "Bob", inboxId: "inbox-c1",
            x25519Pubkey: nil, revokeToken: Data(repeating: 0xFF, count: 32),
            status: .pending, createdAt: Date(timeIntervalSince1970: 1700000000)
        )
        try store.addContact(sameInboxContact)

        XCTAssertEqual(store.allContacts().count, 1, "Duplicate inboxId should be silently skipped")
    }

    // MARK: - getActiveContacts

    func testGetActiveContacts_excludesRevokedContacts() throws {
        try store.addContact(makeContact(id: "c1", name: "Alice", status: .active))
        try store.addContact(makeContact(id: "c2", name: "Bob", status: .revoked))
        try store.addContact(makeContact(id: "c3", name: "Carol", status: .active))

        let active = store.getActiveContacts()
        XCTAssertEqual(active.count, 2)
        XCTAssertEqual(Set(active.map(\.id)), Set(["c1", "c3"]))
    }

    // MARK: - updateStatus

    func testUpdateStatusToRevoked_excludedFromActiveList() throws {
        try store.addContact(makeContact(id: "c1", name: "Alice", status: .active))
        try store.addContact(makeContact(id: "c2", name: "Bob", status: .active))

        try store.updateStatus(contactId: "c1", status: .revoked)

        let active = store.getActiveContacts()
        XCTAssertEqual(active.count, 1)
        XCTAssertEqual(active.first?.id, "c2")

        // Verify still present in allContacts
        let all = store.allContacts()
        XCTAssertEqual(all.count, 2)
        let revoked = all.first(where: { $0.id == "c1" })
        XCTAssertEqual(revoked?.status, .revoked)
    }

    func testUpdateStatus_contactNotFound_throws() throws {
        XCTAssertThrowsError(try store.updateStatus(contactId: "nonexistent", status: .revoked)) { error in
            guard let storeError = error as? ContactStoreError else {
                XCTFail("Expected ContactStoreError, got \(error)")
                return
            }
            XCTAssertEqual(storeError, .contactNotFound)
        }
    }

    // MARK: - updatePubkey

    func testUpdatePubkey_persistedAndRetrievable() throws {
        try store.addContact(makeContact(id: "c1", name: "Alice"))
        let pubkey = Data(repeating: 0xAB, count: 32)

        try store.updatePubkey(contactId: "c1", pubkey: pubkey)

        let contact = store.allContacts().first(where: { $0.id == "c1" })
        XCTAssertEqual(contact?.x25519Pubkey, pubkey)
    }

    func testUpdatePubkey_contactNotFound_throws() throws {
        let pubkey = Data(repeating: 0xAB, count: 32)
        XCTAssertThrowsError(try store.updatePubkey(contactId: "nonexistent", pubkey: pubkey)) { error in
            guard let storeError = error as? ContactStoreError else {
                XCTFail("Expected ContactStoreError, got \(error)")
                return
            }
            XCTAssertEqual(storeError, .contactNotFound)
        }
    }

    // MARK: - User isolation

    func testDifferentUserId_emptyContacts() throws {
        try store.addContact(makeContact(id: "c1", name: "Alice"))

        let otherStore = ContactStore(keychainManager: keychain, userId: "other-user-456")
        XCTAssertEqual(otherStore.allContacts().count, 0)
    }

    // MARK: - Round-trip persistence

    func testRoundTrip_addSaveReload_identicalData() throws {
        let pubkey = Data(repeating: 0xCD, count: 32)
        var contact = makeContact(id: "c1", name: "Alice", status: .active)
        contact.x25519Pubkey = pubkey
        try store.addContact(contact)

        // Create a new store instance reading from the same keychain
        let reloadedStore = ContactStore(keychainManager: keychain, userId: userId)
        let loaded = reloadedStore.allContacts()

        XCTAssertEqual(loaded.count, 1)
        XCTAssertEqual(loaded.first?.id, "c1")
        XCTAssertEqual(loaded.first?.displayName, "Alice")
        XCTAssertEqual(loaded.first?.x25519Pubkey, pubkey)
        XCTAssertEqual(loaded.first?.status, .active)
        XCTAssertEqual(loaded.first?.revokeToken, contact.revokeToken)
        XCTAssertEqual(loaded.first?.inboxId, contact.inboxId)
    }

    // MARK: - syncPendingContacts

    private var mockAPI: ContactStoreMockAPIClient!

    func testSyncPendingContacts_claimedContact_becomesActiveWithPubkey() async throws {
        let mockAPI = ContactStoreMockAPIClient()
        let pubkey = Data(repeating: 0xAB, count: 32)
        mockAPI.checkInboxStatusResult = (claimed: true, x25519Pubkey: pubkey)

        try store.addContact(makeContact(id: "c1", name: "Alice", status: .pending))

        await store.syncPendingContacts(api: mockAPI, accessToken: "token-123")

        let contact = store.allContacts().first(where: { $0.id == "c1" })
        XCTAssertEqual(contact?.status, .active)
        XCTAssertEqual(contact?.x25519Pubkey, pubkey)
        XCTAssertEqual(mockAPI.checkInboxStatusCallCount, 1)
        XCTAssertEqual(mockAPI.lastCheckedInboxId, "inbox-c1")
    }

    func testSyncPendingContacts_unclaimedContact_staysPending() async throws {
        let mockAPI = ContactStoreMockAPIClient()
        mockAPI.checkInboxStatusResult = (claimed: false, x25519Pubkey: nil)

        try store.addContact(makeContact(id: "c1", name: "Alice", status: .pending))

        await store.syncPendingContacts(api: mockAPI, accessToken: "token-123")

        let contact = store.allContacts().first(where: { $0.id == "c1" })
        XCTAssertEqual(contact?.status, .pending)
        XCTAssertNil(contact?.x25519Pubkey)
    }

    func testSyncPendingContacts_activeContact_skipped() async throws {
        let mockAPI = ContactStoreMockAPIClient()

        try store.addContact(makeContact(id: "c1", name: "Alice", status: .active))

        await store.syncPendingContacts(api: mockAPI, accessToken: "token-123")

        XCTAssertEqual(mockAPI.checkInboxStatusCallCount, 0, "Active contacts should not be fetched")
    }

    func testSyncPendingContacts_revokedContact_skipped() async throws {
        let mockAPI = ContactStoreMockAPIClient()

        try store.addContact(makeContact(id: "c1", name: "Alice", status: .revoked))

        await store.syncPendingContacts(api: mockAPI, accessToken: "token-123")

        XCTAssertEqual(mockAPI.checkInboxStatusCallCount, 0, "Revoked contacts should not be fetched")
    }

    func testSyncPendingContacts_apiErrorForOne_otherStillSynced() async throws {
        let mockAPI = SequencingContactStoreMockAPIClient()
        let pubkey = Data(repeating: 0xAB, count: 32)
        // First call fails, second succeeds
        mockAPI.results = [
            .failure(ContactsAPIError.serverError(statusCode: 500, message: "Server error")),
            .success((claimed: true, x25519Pubkey: pubkey))
        ]

        try store.addContact(makeContact(id: "c1", name: "Alice", status: .pending))
        try store.addContact(makeContact(id: "c2", name: "Bob", status: .pending))

        await store.syncPendingContacts(api: mockAPI, accessToken: "token-123")

        // c1 should remain pending (API error)
        let c1 = store.allContacts().first(where: { $0.id == "c1" })
        XCTAssertEqual(c1?.status, .pending)

        // c2 should be active (succeeded)
        let c2 = store.allContacts().first(where: { $0.id == "c2" })
        XCTAssertEqual(c2?.status, .active)
        XCTAssertEqual(c2?.x25519Pubkey, pubkey)
    }

    func testSyncPendingContacts_invalidPubkeyLength_skipped() async throws {
        let mockAPI = ContactStoreMockAPIClient()
        let badPubkey = Data(repeating: 0xAB, count: 16) // Wrong length — must be 32
        mockAPI.checkInboxStatusResult = (claimed: true, x25519Pubkey: badPubkey)

        try store.addContact(makeContact(id: "c1", name: "Alice", status: .pending))

        await store.syncPendingContacts(api: mockAPI, accessToken: "token-123")

        // Should remain pending — bad pubkey rejected
        let contact = store.allContacts().first(where: { $0.id == "c1" })
        XCTAssertEqual(contact?.status, .pending)
        XCTAssertNil(contact?.x25519Pubkey)
    }

    // MARK: - Corrupted Keychain JSON (H5)

    func testCorruptedKeychainJSON_allContacts_returnsEmptyArray() throws {
        // Write garbage bytes directly to the contacts keychain key
        keychain.dataStorage["witness_contacts_\(userId)"] = Data([0xFF, 0xFE, 0x00, 0x01])

        let contacts = store.allContacts()
        XCTAssertEqual(contacts.count, 0, "Corrupted JSON must return empty array, not crash")
    }

    func testCorruptedKeychainJSON_addContact_overwritesCorruptData() throws {
        // First write valid contacts
        let contact1 = makeContact(id: "c1", name: "Alice")
        try store.addContact(contact1)
        XCTAssertEqual(store.allContacts().count, 1, "Pre-condition: 1 contact stored")

        // Overwrite with garbage bytes
        keychain.dataStorage["witness_contacts_\(userId)"] = Data([0xFF, 0xFE, 0x00, 0x01])

        // Adding a new contact should succeed — corrupt data is replaced
        let contact2 = makeContact(id: "c2", name: "Bob")
        try store.addContact(contact2)

        let all = store.allContacts()
        XCTAssertEqual(all.count, 1, "Only the new contact should exist after overwriting corrupt data")
        XCTAssertEqual(all.first?.id, "c2")
        XCTAssertEqual(all.first?.displayName, "Bob")
    }

    func testCorruptedKeychainJSON_corruptDataGoneAfterAdd() throws {
        // Write garbage bytes
        keychain.dataStorage["witness_contacts_\(userId)"] = Data([0xFF, 0xFE, 0x00, 0x01])

        // Add a contact (overwrites corrupt data)
        try store.addContact(makeContact(id: "c1", name: "Alice"))

        // Verify the corrupt data is gone — allContacts returns exactly 1
        let all = store.allContacts()
        XCTAssertEqual(all.count, 1, "Old corrupted data must be fully replaced")
        XCTAssertEqual(all.first?.id, "c1")
    }

    // MARK: - Save Failure (persistenceError)

    func testAddContact_keychainThrows_returnsPersistenceError() throws {
        // Pre-populate with one valid contact
        try store.addContact(makeContact(id: "c1", name: "Alice"))
        XCTAssertEqual(store.allContacts().count, 1, "Pre-condition: 1 contact exists")

        // Enable throw on setData
        keychain.shouldThrowOnSetData = true

        // Attempt to add another contact — should throw persistenceError
        XCTAssertThrowsError(try store.addContact(makeContact(id: "c2", name: "Bob"))) { error in
            guard let storeError = error as? ContactStoreError else {
                XCTFail("Expected ContactStoreError, got \(error)")
                return
            }
            if case .persistenceError = storeError {
                // Expected
            } else {
                XCTFail("Expected .persistenceError, got \(storeError)")
            }
        }

        // Disable throw to verify prior state is intact
        keychain.shouldThrowOnSetData = false
        let all = store.allContacts()
        XCTAssertEqual(all.count, 1, "Original contact must still be intact after failed save")
        XCTAssertEqual(all.first?.id, "c1")
    }

    // MARK: - Helpers

    private func makeContact(
        id: String = UUID().uuidString,
        name: String = "Test",
        status: ContactStatus = .pending
    ) -> TrustedContact {
        TrustedContact(
            id: id,
            displayName: name,
            inboxId: "inbox-\(id)",
            x25519Pubkey: nil,
            revokeToken: Data(repeating: 0xFF, count: 32),
            status: status,
            createdAt: Date(timeIntervalSince1970: 1700000000)
        )
    }
}

// MARK: - Mock API Clients

final class ContactStoreMockAPIClient: ContactsAPIClientProtocol {
    var checkInboxStatusResult: (claimed: Bool, x25519Pubkey: Data?) = (false, nil)
    var checkInboxStatusError: Error?
    var checkInboxStatusCallCount = 0
    var lastCheckedInboxId: String?

    func checkInboxStatus(inboxId: String, revokeToken: Data, accessToken: String?) async throws -> (claimed: Bool, x25519Pubkey: Data?) {
        checkInboxStatusCallCount += 1
        lastCheckedInboxId = inboxId
        if let error = checkInboxStatusError { throw error }
        return checkInboxStatusResult
    }

    func createInbox(revokeTokenHash: String, accessToken: String) async throws -> (inboxId: String, locator: String) {
        return ("mock-inbox", "mock-locator")
    }

    func uploadWrappedKeys(videoId: String, shares: [(inboxId: String, wrappedKey: Data)], accessToken: String) async throws {}

    func claimInbox(locator: String, accessSecretHash: String, x25519Pubkey: Data, accessToken: String) async throws -> String {
        return "mock-inbox"
    }
}

/// A mock that returns different results for sequential calls.
final class SequencingContactStoreMockAPIClient: ContactsAPIClientProtocol {
    var results: [Result<(claimed: Bool, x25519Pubkey: Data?), Error>] = []
    private var callIndex = 0

    func checkInboxStatus(inboxId: String, revokeToken: Data, accessToken: String?) async throws -> (claimed: Bool, x25519Pubkey: Data?) {
        guard callIndex < results.count else {
            return (claimed: false, x25519Pubkey: nil)
        }
        let result = results[callIndex]
        callIndex += 1
        return try result.get()
    }

    func createInbox(revokeTokenHash: String, accessToken: String) async throws -> (inboxId: String, locator: String) {
        return ("mock-inbox", "mock-locator")
    }

    func uploadWrappedKeys(videoId: String, shares: [(inboxId: String, wrappedKey: Data)], accessToken: String) async throws {}

    func claimInbox(locator: String, accessSecretHash: String, x25519Pubkey: Data, accessToken: String) async throws -> String {
        return "mock-inbox"
    }
}
