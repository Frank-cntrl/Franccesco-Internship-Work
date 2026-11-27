import XCTest
@testable import Witness

/// Tests for KeychainManager binary Data methods (subtask 1.1).
///
/// These tests hit the real iOS Keychain on the simulator.
/// Each test cleans up after itself via deleteAll in tearDown.
final class KeychainDataTests: XCTestCase {

    private var keychain: KeychainManager!

    override func setUp() {
        super.setUp()
        // Use a test-specific service to avoid colliding with app data
        keychain = KeychainManager(service: "org.witness.app.tests.data")
    }

    override func tearDown() {
        try? keychain.deleteAll()
        keychain = nil
        super.tearDown()
    }

    // MARK: - Write and read back 32 random bytes

    func testSetDataAndGetData_roundTrip() throws {
        var bytes = [UInt8](repeating: 0, count: 32)
        let status = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        XCTAssertEqual(status, errSecSuccess, "Failed to generate random bytes")

        let original = Data(bytes)
        try keychain.setData(original, forKey: "test_random_32")

        let retrieved = try keychain.getData(forKey: "test_random_32")
        XCTAssertEqual(retrieved, original, "Retrieved data should match original byte-for-byte")
    }

    // MARK: - Overwrite returns new Data

    func testSetData_overwrite_returnsNewValue() throws {
        let first = Data([0x01, 0x02, 0x03])
        let second = Data([0xAA, 0xBB, 0xCC, 0xDD])

        try keychain.setData(first, forKey: "test_overwrite")
        try keychain.setData(second, forKey: "test_overwrite")

        let retrieved = try keychain.getData(forKey: "test_overwrite")
        XCTAssertEqual(retrieved, second, "Should return the overwritten value")
    }

    // MARK: - Delete a Data key -> read returns nil

    func testDeleteDataKey_readReturnsNil() throws {
        let data = Data([0xFF, 0xFE, 0xFD])
        try keychain.setData(data, forKey: "test_delete_data")

        // Verify it was stored
        XCTAssertEqual(try keychain.getData(forKey: "test_delete_data"), data)

        // Delete and verify nil
        try keychain.delete(forKey: "test_delete_data")
        let retrieved = try keychain.getData(forKey: "test_delete_data")
        XCTAssertNil(retrieved, "Should return nil after deletion")
    }

    // MARK: - Read a key that was never written -> nil, no error

    func testGetData_neverWritten_returnsNil() throws {
        let retrieved = try keychain.getData(forKey: "test_nonexistent_key")
        XCTAssertNil(retrieved, "Should return nil for a key that was never written")
    }

    // MARK: - CacheBundle user-scoped storage (subtask 1.2)

    func testSaveCacheBundle_loadReturnsExactByteMatch() throws {
        let cacheKey = Data([0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08,
                             0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x0E, 0x0F, 0x10,
                             0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18,
                             0x19, 0x1A, 0x1B, 0x1C, 0x1D, 0x1E, 0x1F, 0x20])
        let blob = Data([0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0xFF])

        try keychain.saveCacheBundle(cacheKey: cacheKey, encryptedBlob: blob, forUserId: "userA")

        let loaded = try XCTUnwrap(
            try keychain.loadCacheBundle(forUserId: "userA"),
            "Should return a CacheBundle for userA")
        XCTAssertEqual(loaded.cacheKey, cacheKey, "cacheKey should match byte-for-byte")
        XCTAssertEqual(loaded.encryptedBlob, blob, "encryptedBlob should match byte-for-byte")
    }

    func testSaveCacheBundle_twoUsers_loadReturnsOwnData() throws {
        let cacheKeyA = Data([0x01, 0x02, 0x03])
        let blobA = Data([0xAA, 0xBB])
        let cacheKeyB = Data([0x04, 0x05, 0x06])
        let blobB = Data([0xCC, 0xDD])

        try keychain.saveCacheBundle(cacheKey: cacheKeyA, encryptedBlob: blobA, forUserId: "userA")
        try keychain.saveCacheBundle(cacheKey: cacheKeyB, encryptedBlob: blobB, forUserId: "userB")

        let loadedA = try keychain.loadCacheBundle(forUserId: "userA")
        XCTAssertEqual(loadedA?.cacheKey, cacheKeyA, "userA cacheKey should be A's data")
        XCTAssertEqual(loadedA?.encryptedBlob, blobA, "userA blob should be A's data")

        let loadedB = try keychain.loadCacheBundle(forUserId: "userB")
        XCTAssertEqual(loadedB?.cacheKey, cacheKeyB, "userB cacheKey should be B's data")
        XCTAssertEqual(loadedB?.encryptedBlob, blobB, "userB blob should be B's data")
    }

    func testSaveCacheBundle_userB_doesNotOverwriteUserA() throws {
        let cacheKeyA = Data([0x01, 0x02, 0x03])
        let blobA = Data([0xAA, 0xBB])

        try keychain.saveCacheBundle(cacheKey: cacheKeyA, encryptedBlob: blobA, forUserId: "userA")

        // Save for userB after userA
        try keychain.saveCacheBundle(cacheKey: Data([0xFF]), encryptedBlob: Data([0xEE]), forUserId: "userB")

        // userA data should be unchanged
        let loadedA = try keychain.loadCacheBundle(forUserId: "userA")
        XCTAssertEqual(loadedA?.cacheKey, cacheKeyA, "userA cacheKey should be unchanged after saving userB")
        XCTAssertEqual(loadedA?.encryptedBlob, blobA, "userA blob should be unchanged after saving userB")
    }

    func testDeleteCacheBundle_deletesOnlyTargetUser() throws {
        let cacheKeyA = Data([0x01, 0x02])
        let blobA = Data([0xAA])
        let cacheKeyB = Data([0x03, 0x04])
        let blobB = Data([0xBB])

        try keychain.saveCacheBundle(cacheKey: cacheKeyA, encryptedBlob: blobA, forUserId: "userA")
        try keychain.saveCacheBundle(cacheKey: cacheKeyB, encryptedBlob: blobB, forUserId: "userB")

        try keychain.deleteCacheBundle(forUserId: "userA")

        let loadedA = try keychain.loadCacheBundle(forUserId: "userA")
        XCTAssertNil(loadedA, "userA should return nil after deletion")

        let loadedB = try XCTUnwrap(
            try keychain.loadCacheBundle(forUserId: "userB"),
            "userB should still exist after deleting userA")
        XCTAssertEqual(loadedB.cacheKey, cacheKeyB)
        XCTAssertEqual(loadedB.encryptedBlob, blobB)
    }

    func testLoadCacheBundle_neverWritten_returnsNil() throws {
        let loaded = try keychain.loadCacheBundle(forUserId: "userC_never_written")
        XCTAssertNil(loaded, "Should return nil for a userId that was never written, no crash")
    }

    // MARK: - Empty Data round-trip (KC-1)

    /// Writing empty Data() to Keychain and reading it back should return empty Data, not nil.
    func testSetData_emptyData_roundTrips() throws {
        let emptyData = Data()
        try keychain.setData(emptyData, forKey: "test_empty_data")

        let retrieved = try XCTUnwrap(
            try keychain.getData(forKey: "test_empty_data"),
            "Empty Data should be retrievable (not nil)")
        XCTAssertEqual(retrieved, emptyData, "Empty Data should round-trip as empty Data")
        XCTAssertEqual(retrieved.count, 0, "Retrieved Data should have zero bytes")
    }

    // MARK: - saveCacheBundle overwrite existing (KC-6)

    /// Saving a CacheBundle for the same userId twice should overwrite the first.
    /// The second save's data should be returned on load.
    func testSaveCacheBundle_overwriteExisting_returnsNewData() throws {
        let cacheKey1 = Data([0x01, 0x02, 0x03])
        let blob1 = Data([0xAA, 0xBB])
        let cacheKey2 = Data([0x04, 0x05, 0x06, 0x07])
        let blob2 = Data([0xCC, 0xDD, 0xEE])

        try keychain.saveCacheBundle(cacheKey: cacheKey1, encryptedBlob: blob1, forUserId: "overwrite-user")
        try keychain.saveCacheBundle(cacheKey: cacheKey2, encryptedBlob: blob2, forUserId: "overwrite-user")

        let loaded = try XCTUnwrap(
            try keychain.loadCacheBundle(forUserId: "overwrite-user"),
            "Should return a CacheBundle after overwrite")
        XCTAssertEqual(loaded.cacheKey, cacheKey2,
            "cacheKey should be the second (overwritten) value")
        XCTAssertEqual(loaded.encryptedBlob, blob2,
            "encryptedBlob should be the second (overwritten) value")
    }

    // MARK: - Orphaned cache_key without cache_blob (KC-5)

    /// If only cache_key exists but cache_blob does not, loadCacheBundle should return nil.
    /// This can happen if a partial write fails (e.g., blob write crashes).
    func testLoadCacheBundle_orphanedCacheKey_returnsNil() throws {
        // Write only the cache_key, not the blob
        let cacheKey = Data([0x01, 0x02, 0x03, 0x04])
        try keychain.setData(cacheKey, forKey: "witness_cache_key_orphan-user")
        // Deliberately do NOT write witness_cache_blob_orphan-user

        let loaded = try keychain.loadCacheBundle(forUserId: "orphan-user")
        XCTAssertNil(loaded,
            "loadCacheBundle should return nil when only cache_key exists (no blob)")
    }
}
