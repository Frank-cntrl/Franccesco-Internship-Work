import XCTest
@testable import Witness

/// Tests for wrapped key generation at recording start (subtask 5.1).
///
/// Uses a real CryptoVault (Rust UniFFI) for wrapping and a mock ContactStore
/// with configured contacts. Verifies that active contacts get wrapped keys,
/// pending/revoked contacts are skipped, and wrapping failures don't block recording.
@MainActor
final class WrappedKeyTests: XCTestCase {

    private var keychain: KeychainManager!
    private var vaultManager: VaultManager!

    override func setUp() {
        super.setUp()
        keychain = KeychainManager(service: "org.witness.app.tests.wrappedkey")
        vaultManager = VaultManager(keychainManager: keychain)
    }

    override func tearDown() {
        try? keychain.deleteAll()
        keychain = nil
        vaultManager = nil
        super.tearDown()
    }

    // MARK: - Helpers

    /// Generate recovery material and initialize the vault.
    private func initializeTestVault() throws -> CryptoVault {
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        try vaultManager.initializeFromRecovery(blob: blob, recoveryCode: recoveryCode, userId: "test-user")
        return vaultManager.vault
    }

    /// Create a valid X25519 public key using the Rust vault (generates a real keypair).
    private func makeValidX25519Pubkey() throws -> Data {
        // Create a separate vault to generate a contact's keypair
        let contactLibraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let contactCode = generateRecoveryCode()
        let contactBlob = try wrapWithRecoveryCode(plaintext: contactLibraryKey, code: contactCode)
        let contactVault = CryptoVault()
        let _ = try Witness.initializeFromRecovery(vault: contactVault, blob: contactBlob, recoveryCode: contactCode)
        let pubkey = try generateX25519Keypair(vault: contactVault).publicKey
        return pubkey
    }

    private func makeContact(
        id: String = UUID().uuidString,
        name: String = "Test",
        status: ContactStatus = .active,
        x25519Pubkey: Data? = nil
    ) -> TrustedContact {
        TrustedContact(
            id: id,
            displayName: name,
            inboxId: "inbox-\(id)",
            x25519Pubkey: x25519Pubkey,
            revokeToken: Data(repeating: 0xFF, count: 32),
            status: status,
            createdAt: Date(timeIntervalSince1970: 1700000000)
        )
    }

    // MARK: - 0 active contacts -> no wrapping calls, recording proceeds

    func testWrapKeysForContacts_zeroActiveContacts_returnsEmptyArray() throws {
        let vault = try initializeTestVault()
        _ = try generateVideoKey(vault: vault)

        let contacts: [TrustedContact] = []
        let result = wrapKeysForActiveContacts(vault: vault, contacts: contacts)

        XCTAssertTrue(result.isEmpty, "Should return empty array when no contacts")
    }

    // MARK: - 2 active contacts -> 2 wrapped keys produced

    func testWrapKeysForContacts_twoActiveContacts_producesTwoWrappedKeys() throws {
        let vault = try initializeTestVault()
        _ = try generateVideoKey(vault: vault)

        let pubkey1 = try makeValidX25519Pubkey()
        let pubkey2 = try makeValidX25519Pubkey()

        let contacts = [
            makeContact(id: "c1", name: "Alice", status: .active, x25519Pubkey: pubkey1),
            makeContact(id: "c2", name: "Bob", status: .active, x25519Pubkey: pubkey2),
        ]

        let result = wrapKeysForActiveContacts(vault: vault, contacts: contacts)

        XCTAssertEqual(result.count, 2, "Should produce 2 wrapped keys for 2 active contacts")
        XCTAssertEqual(result[0].inboxId, "inbox-c1")
        XCTAssertEqual(result[1].inboxId, "inbox-c2")
        XCTAssertFalse(result[0].wrappedKey.isEmpty, "Wrapped key should not be empty")
        XCTAssertFalse(result[1].wrappedKey.isEmpty, "Wrapped key should not be empty")
    }

    // MARK: - PENDING contact (no pubkey) -> skipped, no error

    func testWrapKeysForContacts_pendingContactNoPubkey_skipped() throws {
        let vault = try initializeTestVault()
        _ = try generateVideoKey(vault: vault)

        let pubkey = try makeValidX25519Pubkey()
        let contacts = [
            makeContact(id: "c1", name: "Alice", status: .active, x25519Pubkey: pubkey),
            makeContact(id: "c2", name: "Bob", status: .pending, x25519Pubkey: nil),
        ]

        let result = wrapKeysForActiveContacts(vault: vault, contacts: contacts)

        XCTAssertEqual(result.count, 1, "Pending contact without pubkey should be skipped")
        XCTAssertEqual(result[0].inboxId, "inbox-c1")
    }

    // MARK: - REVOKED contact -> skipped (not in getActiveContacts result)

    func testWrapKeysForContacts_revokedContact_skipped() throws {
        let vault = try initializeTestVault()
        _ = try generateVideoKey(vault: vault)

        let pubkey = try makeValidX25519Pubkey()
        let contacts = [
            makeContact(id: "c1", name: "Alice", status: .active, x25519Pubkey: pubkey),
            makeContact(id: "c2", name: "Bob", status: .revoked, x25519Pubkey: pubkey),
        ]

        // Simulate what RecordView does: filter to active only
        let activeContacts = contacts.filter { $0.status == .active }
        let result = wrapKeysForActiveContacts(vault: vault, contacts: activeContacts)

        XCTAssertEqual(result.count, 1, "Revoked contact should not produce a wrapped key")
        XCTAssertEqual(result[0].inboxId, "inbox-c1")
    }

    // MARK: - Wrapping failure for 1 contact -> other contacts still wrapped

    func testWrapKeysForContacts_oneInvalidPubkey_otherStillWrapped() throws {
        let vault = try initializeTestVault()
        _ = try generateVideoKey(vault: vault)

        let validPubkey = try makeValidX25519Pubkey()
        let invalidPubkey = Data(repeating: 0xAB, count: 16) // Wrong length

        let contacts = [
            makeContact(id: "c1", name: "Alice", status: .active, x25519Pubkey: validPubkey),
            makeContact(id: "c2", name: "Bob", status: .active, x25519Pubkey: invalidPubkey),
        ]

        let result = wrapKeysForActiveContacts(vault: vault, contacts: contacts)

        // c1 should succeed, c2 should be skipped (bad pubkey)
        XCTAssertEqual(result.count, 1, "Invalid pubkey contact should be skipped, valid one kept")
        XCTAssertEqual(result[0].inboxId, "inbox-c1")
    }

    // MARK: - UploadManager.startVideo stores pendingWrappedKeys

    func testUploadManager_startVideo_storesPendingWrappedKeys() throws {
        let uploadManager = UploadManager(
            baseURL: URL(string: "https://example.com")!
        )

        let wrappedKeys: [(inboxId: String, wrappedKey: Data)] = [
            (inboxId: "inbox-1", wrappedKey: Data(repeating: 0x01, count: 92)),
            (inboxId: "inbox-2", wrappedKey: Data(repeating: 0x02, count: 92)),
        ]

        uploadManager.startVideo(
            clientVideoId: "test-video-001",
            wrappedVideoKey: Data(repeating: 0xAA, count: 64),
            contactWrappedKeys: wrappedKeys
        )

        let stored = uploadManager.getPendingWrappedKeys(clientVideoId: "test-video-001")
        XCTAssertEqual(stored?.count, 2, "Should store 2 pending wrapped keys")
        XCTAssertEqual(stored?[0].inboxId, "inbox-1")
        XCTAssertEqual(stored?[1].inboxId, "inbox-2")
    }

    func testUploadManager_startVideo_nilWrappedKeys_noPendingKeys() throws {
        let uploadManager = UploadManager(
            baseURL: URL(string: "https://example.com")!
        )

        uploadManager.startVideo(
            clientVideoId: "test-video-002",
            wrappedVideoKey: Data(repeating: 0xAA, count: 64)
        )

        let stored = uploadManager.getPendingWrappedKeys(clientVideoId: "test-video-002")
        XCTAssertNil(stored, "Should have no pending wrapped keys when none provided")
    }
}
