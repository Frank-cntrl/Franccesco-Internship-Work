import XCTest
import CryptoKit
@testable import Witness

/// Tests for VaultManager state machine (subtask 2.1).
///
/// These tests exercise the FULL Keychain -> Rust round-trip on simulator.
/// The round-trip test (encrypt -> clear -> restore from Keychain -> decrypt
/// -> byte-for-byte match) is the single most important test — it proves
/// vault persistence actually works.
///
/// All tests use real KeychainManager on simulator (not mocked).
@MainActor
final class VaultManagerTests: XCTestCase {

    private var keychain: KeychainManager!
    private var vaultManager: VaultManager!

    override func setUp() {
        super.setUp()
        keychain = KeychainManager(service: "org.witness.app.tests.vault")
        vaultManager = VaultManager(keychainManager: keychain)
    }

    override func tearDown() {
        try? keychain.deleteAll()
        keychain = nil
        vaultManager = nil
        super.tearDown()
    }

    // MARK: - Helpers

    /// Generate a recovery blob and code for vault initialization.
    private func makeRecoveryMaterial() throws -> (blob: Data, recoveryCode: String) {
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        return (blob: blob, recoveryCode: recoveryCode)
    }

    /// Encrypt a chunk using the given vault's current state.
    /// Returns the encrypted chunk and the wrapped video key (needed for decrypt).
    /// Generates a signing keypair if the vault doesn't have one yet.
    private func encryptTestChunk(
        vault: CryptoVault,
        videoId: String,
        chunkIndex: UInt32,
        plaintext: Data
    ) throws -> (encrypted: EncryptedChunk, wrappedVideoKey: Data) {
        let wrappedVideoKey = try generateVideoKey(vault: vault)

        // processChunk requires either a signing keypair or an external signature.
        // Generate a signing keypair for the vault.
        let _ = try generateSigningKeypair(vault: vault)

        let provenanceJson = Data("{\"timestamp\":1234}".utf8)

        let encrypted = try processChunk(
            vault: vault,
            videoId: videoId,
            chunkIndex: chunkIndex,
            videoBytes: plaintext,
            externalSignature: nil,
            provenanceJson: provenanceJson
        )
        return (encrypted: encrypted, wrappedVideoKey: wrappedVideoKey)
    }

    // MARK: - 1. Create VaultManager -> state is .uninitialized

    func testInitialState_isUninitialized() {
        XCTAssertEqual(vaultManager.state, .uninitialized)
    }

    // MARK: - 2. initializeFromRecovery -> state .ready

    func testInitializeFromRecovery_setsStateReady() throws {
        let (blob, code) = try makeRecoveryMaterial()

        try vaultManager.initializeFromRecovery(blob: blob, recoveryCode: code, userId: "user1")

        XCTAssertEqual(vaultManager.state, .ready)
    }

    // MARK: - 3. generateVideoKey succeeds when .ready

    func testGenerateVideoKey_succeeds_whenReady() throws {
        let (blob, code) = try makeRecoveryMaterial()
        try vaultManager.initializeFromRecovery(blob: blob, recoveryCode: code, userId: "user1")

        let wrappedKey = try generateVideoKey(vault: vaultManager.vault)
        XCTAssertGreaterThan(wrappedKey.count, 0, "Wrapped video key should not be empty")
    }

    // MARK: - 4. processChunk with 1KB known plaintext -> save ciphertext

    func testProcessChunk_1KB_producesEncryptedData() throws {
        let (blob, code) = try makeRecoveryMaterial()
        try vaultManager.initializeFromRecovery(blob: blob, recoveryCode: code, userId: "user1")

        let plaintext = Data(repeating: 0x42, count: 1024)
        let (encrypted, _) = try encryptTestChunk(
            vault: vaultManager.vault, videoId: "video-1", chunkIndex: 0, plaintext: plaintext
        )

        XCTAssertGreaterThan(encrypted.data.count, 0, "Encrypted data should not be empty")
        XCTAssertNotEqual(encrypted.data, plaintext, "Encrypted data should differ from plaintext")
    }

    // MARK: - 5. clear() -> state .uninitialized, vault operations throw

    func testClear_resetsState_andVaultOperationsThrow() throws {
        let (blob, code) = try makeRecoveryMaterial()
        try vaultManager.initializeFromRecovery(blob: blob, recoveryCode: code, userId: "user1")
        XCTAssertEqual(vaultManager.state, .ready)

        vaultManager.clear()

        XCTAssertEqual(vaultManager.state, .uninitialized)
        XCTAssertThrowsError(try generateVideoKey(vault: vaultManager.vault)) {
            XCTAssertTrue($0 is WitnessError, "Should throw WitnessError, got \(type(of: $0))")
        }
    }

    // MARK: - 6. initializeFromKeychain -> state .ready (restores from Keychain)

    func testInitializeFromKeychain_restoresFromKeychain() throws {
        let (blob, code) = try makeRecoveryMaterial()
        // First: initialize from recovery (saves CacheBundle to Keychain)
        try vaultManager.initializeFromRecovery(blob: blob, recoveryCode: code, userId: "user1")
        XCTAssertEqual(vaultManager.state, .ready)

        // Create a fresh VaultManager (simulating app relaunch)
        let freshManager = VaultManager(keychainManager: keychain)

        // Restore from Keychain
        freshManager.initializeFromKeychain(userId: "user1")

        XCTAssertEqual(freshManager.state, .ready)
    }

    // MARK: - 7. decryptChunk with saved ciphertext -> byte-for-byte match (THE critical test)

    func testRoundTrip_encryptClearRestoreDecrypt_byteMatch() throws {
        let userId = "user-roundtrip"
        let videoId = "video-roundtrip"
        let (blob, code) = try makeRecoveryMaterial()

        // Step 1: Initialize vault from recovery
        try vaultManager.initializeFromRecovery(blob: blob, recoveryCode: code, userId: userId)
        XCTAssertEqual(vaultManager.state, .ready)

        // Step 2: Encrypt known plaintext
        let plaintext = Data((0..<1024).map { UInt8($0 % 256) })
        let (encrypted, wrappedVideoKey) = try encryptTestChunk(
            vault: vaultManager.vault, videoId: videoId, chunkIndex: 0, plaintext: plaintext
        )

        // Step 3: Clear vault (simulates logout / app kill)
        vaultManager.clear()
        XCTAssertEqual(vaultManager.state, .uninitialized)

        // Step 4: Create fresh VaultManager and restore from Keychain
        let freshManager = VaultManager(keychainManager: keychain)
        freshManager.initializeFromKeychain(userId: userId)
        XCTAssertEqual(freshManager.state, .ready, "Vault should restore from Keychain")

        // Step 5: Load the video key and decrypt
        try loadVideoKey(vault: freshManager.vault, wrappedKey: wrappedVideoKey)
        let decrypted = try decryptChunk(
            vault: freshManager.vault,
            videoId: videoId,
            chunkIndex: 0,
            encrypted: encrypted
        )

        // Step 6: THE critical assertion — byte-for-byte match
        XCTAssertEqual(
            decrypted.videoBytes, plaintext,
            "Decrypted video bytes must match original plaintext byte-for-byte"
        )
    }

    // MARK: - 8. initializeFromKeychain with no stored data -> .needsRecoveryCode

    func testInitializeFromKeychain_noData_needsRecoveryCode() {
        vaultManager.initializeFromKeychain(userId: "nonexistent-user")

        XCTAssertEqual(vaultManager.state, .needsRecoveryCode)
    }

    // MARK: - 9. initializeFromKeychain with corrupt data -> .error

    func testInitializeFromKeychain_corruptData_setsErrorState() throws {
        // Write garbage bytes to Keychain as if they were a CacheBundle
        let garbageCacheKey = Data(repeating: 0xFF, count: 32)
        let garbageBlob = Data(repeating: 0xAB, count: 128)
        try keychain.saveCacheBundle(
            cacheKey: garbageCacheKey, encryptedBlob: garbageBlob, forUserId: "corrupt-user"
        )

        vaultManager.initializeFromKeychain(userId: "corrupt-user")

        if case .error(let message) = vaultManager.state {
            XCTAssertTrue(
                message.contains("corrupt") || message.contains("Corrupt") || message.contains("Cache"),
                "Error message should mention corruption: \(message)"
            )
        } else {
            XCTFail("Expected .error state, got \(vaultManager.state)")
        }
    }

    // MARK: - 10. initializeFromRecovery with wrong code -> stays .uninitialized, Keychain unchanged

    func testInitializeFromRecovery_wrongCode_staysUninitialized() throws {
        let (blob, _) = try makeRecoveryMaterial()
        let wrongCode = generateRecoveryCode() // Different code

        XCTAssertThrowsError(
            try vaultManager.initializeFromRecovery(
                blob: blob, recoveryCode: wrongCode, userId: "user-wrong-code"
            )
        )

        XCTAssertEqual(vaultManager.state, .uninitialized, "State should remain .uninitialized")

        // Keychain should be unchanged (no CacheBundle saved)
        let loaded = try keychain.loadCacheBundle(forUserId: "user-wrong-code")
        XCTAssertNil(loaded, "Keychain should not contain a CacheBundle for failed init")
    }

    // MARK: - 11. initializeFromKeychain idempotency (VL-1 + VL-2 consolidated)

    /// Calling initializeFromKeychain on an already-.ready vault must be idempotent:
    /// state stays .ready, existing key material is preserved, decrypt still works.
    /// Covers both double-Keychain-init (VL-1) and Keychain-after-recovery (VL-2).
    func testInitializeFromKeychain_isIdempotent_preservesKeyMaterial() throws {
        let (blob, code) = try makeRecoveryMaterial()
        try vaultManager.initializeFromRecovery(blob: blob, recoveryCode: code, userId: "user-idempotent")
        XCTAssertEqual(vaultManager.state, .ready)

        // Encrypt something to prove key material works before re-init
        let plaintext = Data("idempotency test data".utf8)
        let (encrypted, wrappedVideoKey) = try encryptTestChunk(
            vault: vaultManager.vault, videoId: "video-idempotent", chunkIndex: 0, plaintext: plaintext
        )

        // Call initializeFromKeychain on the same manager (vault already .ready from recovery)
        vaultManager.initializeFromKeychain(userId: "user-idempotent")
        XCTAssertEqual(vaultManager.state, .ready,
            "Vault should remain .ready after idempotent initializeFromKeychain")

        // Call again (double call) — still idempotent
        vaultManager.initializeFromKeychain(userId: "user-idempotent")
        XCTAssertEqual(vaultManager.state, .ready,
            "Second initializeFromKeychain should also be idempotent")

        // Verify key material survived: decrypt data encrypted before re-init
        try loadVideoKey(vault: vaultManager.vault, wrappedKey: wrappedVideoKey)
        let decrypted = try decryptChunk(
            vault: vaultManager.vault, videoId: "video-idempotent", chunkIndex: 0, encrypted: encrypted
        )
        XCTAssertEqual(decrypted.videoBytes, plaintext,
            "Key material must be preserved through idempotent initializeFromKeychain calls")
    }

    // MARK: - 12. initializeFromKeychain from .error state (T3)

    /// After corrupt data puts the vault in .error state, writing valid data and
    /// re-calling initializeFromKeychain should recover to .ready.
    func testInitializeFromKeychain_fromErrorState_recoversToReady() throws {
        // Step 1: Write corrupt data → vault goes to .error
        let garbageCacheKey = Data(repeating: 0xFF, count: 32)
        let garbageBlob = Data(repeating: 0xAB, count: 128)
        try keychain.saveCacheBundle(
            cacheKey: garbageCacheKey, encryptedBlob: garbageBlob, forUserId: "error-recovery-user"
        )
        vaultManager.initializeFromKeychain(userId: "error-recovery-user")
        guard case .error = vaultManager.state else {
            XCTFail("Expected .error state from corrupt data, got \(vaultManager.state)")
            return
        }

        // Step 2: Write valid CacheBundle for the same user (e.g., after recovery flow)
        let vault = CryptoVault()
        let (blob, code) = try makeRecoveryMaterial()
        let cacheBundle = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: code)
        try keychain.saveCacheBundle(
            cacheKey: cacheBundle.cacheKey,
            encryptedBlob: cacheBundle.encryptedCacheBlob,
            forUserId: "error-recovery-user"
        )

        // Step 3: Re-call initializeFromKeychain — should recover
        // Need a fresh VaultManager since the current one has a tainted Rust vault
        let freshManager = VaultManager(keychainManager: keychain)
        freshManager.initializeFromKeychain(userId: "error-recovery-user")
        XCTAssertEqual(freshManager.state, .ready,
            "Should recover from .error state when valid CacheBundle is written")
    }

    // MARK: - 13. Clear then re-init with new recovery material (VL-3)

    /// After clear(), initializing with new recovery material should work cleanly.
    func testClear_thenInitializeFromRecovery_works() throws {
        let (blob1, code1) = try makeRecoveryMaterial()
        try vaultManager.initializeFromRecovery(blob: blob1, recoveryCode: code1, userId: "user-clear-reinit")
        XCTAssertEqual(vaultManager.state, .ready)

        vaultManager.clear()
        XCTAssertEqual(vaultManager.state, .uninitialized)

        // Re-init with entirely new recovery material
        let (blob2, code2) = try makeRecoveryMaterial()
        try vaultManager.initializeFromRecovery(blob: blob2, recoveryCode: code2, userId: "user-clear-reinit-2")
        XCTAssertEqual(vaultManager.state, .ready,
            "Vault should be .ready after clear + new initializeFromRecovery")

        // Verify it's functional with the new keys
        let wrappedKey = try generateVideoKey(vault: vaultManager.vault)
        XCTAssertGreaterThan(wrappedKey.count, 0,
            "Vault should generate video keys after clear + re-init")
    }

    // MARK: - 14. Double clear is idempotent (VL-4)

    /// Calling clear() twice should not crash or corrupt state.
    func testClear_calledTwice_isIdempotent() throws {
        let (blob, code) = try makeRecoveryMaterial()
        try vaultManager.initializeFromRecovery(blob: blob, recoveryCode: code, userId: "user-double-clear")
        XCTAssertEqual(vaultManager.state, .ready)

        vaultManager.clear()
        XCTAssertEqual(vaultManager.state, .uninitialized)

        // Second clear — must not crash or change state
        vaultManager.clear()
        XCTAssertEqual(vaultManager.state, .uninitialized,
            "Double clear should be idempotent — state stays .uninitialized")

        // Verify vault operations correctly throw on cleared vault
        XCTAssertThrowsError(try generateVideoKey(vault: vaultManager.vault)) {
            XCTAssertTrue($0 is WitnessError, "Should throw WitnessError on cleared vault, got \(type(of: $0))")
        }
    }

    // MARK: - 15. initializeFromRecovery with Keychain write failure (VL-6 / BUG-2)

    /// When Keychain write fails after Rust vault init, the vault state should reflect
    /// the failure AND retry should succeed (the rollback creates a fresh CryptoVault).
    ///
    /// Uses MockKeychainManager (from AuthFlowTests) instead of real Keychain to force failure.
    func testInitializeFromRecovery_keychainWriteFails_stateNotReady_retrySucceeds() throws {
        // Use MockKeychainManager that throws on setData
        let mockKeychain = MockKeychainManager()
        let failingManager = VaultManager(keychainManager: mockKeychain)

        let (blob, code) = try makeRecoveryMaterial()

        // Enable failure AFTER creating recovery material (which doesn't use keychain)
        mockKeychain.shouldThrowOnSet = true

        // initializeFromRecovery should throw because Keychain write fails
        XCTAssertThrowsError(
            try failingManager.initializeFromRecovery(
                blob: blob, recoveryCode: code, userId: "user-kc-fail"
            ),
            "Should throw when Keychain write fails"
        )

        // BUG-2: The vault state should be .uninitialized since rollback resets it.
        XCTAssertEqual(failingManager.state, .uninitialized,
            "Vault state should be .uninitialized after Keychain failure rollback")

        // T1: Verify retry succeeds — this is the core value of the BUG-2 rollback.
        // If vault = CryptoVault() was not called, the Rust vault would be stuck
        // in an initialized state and this would throw on double-init.
        mockKeychain.shouldThrowOnSet = false
        let (blob2, code2) = try makeRecoveryMaterial()
        try failingManager.initializeFromRecovery(
            blob: blob2, recoveryCode: code2, userId: "user-kc-fail"
        )
        XCTAssertEqual(failingManager.state, .ready,
            "Retry after Keychain failure should succeed — vault was rolled back to fresh state")
    }

    // MARK: - X25519 keypair generation during vault init

    /// After vault init from recovery, X25519 pubkey should be in Keychain (32 bytes).
    func testVaultInit_generatesX25519Pubkey_inKeychain() throws {
        let (blob, code) = try makeRecoveryMaterial()
        try vaultManager.initializeFromRecovery(blob: blob, recoveryCode: code, userId: "user-x25519")
        XCTAssertEqual(vaultManager.state, .ready)

        // Pubkey should be stored in Keychain
        let pubkey = try XCTUnwrap(
            try keychain.getData(forKey: "witness_x25519_pubkey_user-x25519"),
            "X25519 pubkey should be written to Keychain after vault init")
        XCTAssertEqual(pubkey.count, 32, "X25519 pubkey should be 32 bytes")
    }

    /// After vault init from Keychain (cold start), X25519 pubkey should be in Keychain (32 bytes).
    func testVaultInitFromKeychain_generatesX25519Pubkey() throws {
        let (blob, code) = try makeRecoveryMaterial()
        try vaultManager.initializeFromRecovery(blob: blob, recoveryCode: code, userId: "user-x25519-kc")

        // Cold start: new VaultManager, restore from Keychain
        let freshManager = VaultManager(keychainManager: keychain)
        freshManager.initializeFromKeychain(userId: "user-x25519-kc")
        XCTAssertEqual(freshManager.state, .ready)

        let pubkey = try XCTUnwrap(
            try keychain.getData(forKey: "witness_x25519_pubkey_user-x25519-kc"),
            "X25519 pubkey should be written to Keychain after Keychain init")
        XCTAssertEqual(pubkey.count, 32, "X25519 pubkey should be 32 bytes")
    }

    /// Calling initializeFromKeychain on an already-ready vault (idempotent) should not change the pubkey.
    func testIdempotentInit_doesNotChangeX25519Pubkey() throws {
        let (blob, code) = try makeRecoveryMaterial()
        try vaultManager.initializeFromRecovery(blob: blob, recoveryCode: code, userId: "user-x25519-idem")

        let pubkeyBefore = try XCTUnwrap(
            try keychain.getData(forKey: "witness_x25519_pubkey_user-x25519-idem"),
            "X25519 pubkey must exist before idempotent re-init")
        XCTAssertEqual(pubkeyBefore.count, 32, "X25519 pubkey should be 32 bytes")

        // Idempotent call — vault already .ready for same user
        vaultManager.initializeFromKeychain(userId: "user-x25519-idem")
        XCTAssertEqual(vaultManager.state, .ready)

        let pubkeyAfter = try keychain.getData(forKey: "witness_x25519_pubkey_user-x25519-idem")
        XCTAssertEqual(pubkeyBefore, pubkeyAfter,
            "Idempotent init should not change the X25519 pubkey")
    }

    /// getX25519Pubkey() returns the stored pubkey value after init.
    func testGetX25519Pubkey_returnsStoredValue() throws {
        let (blob, code) = try makeRecoveryMaterial()
        try vaultManager.initializeFromRecovery(blob: blob, recoveryCode: code, userId: "user-x25519-get")

        let pubkey = try XCTUnwrap(vaultManager.getX25519Pubkey(),
            "getX25519Pubkey() should return a value after vault init")
        XCTAssertEqual(pubkey.count, 32, "getX25519Pubkey() should return 32 bytes")

        // Should match what's in Keychain
        let keychainPubkey = try keychain.getData(forKey: "witness_x25519_pubkey_user-x25519-get")
        XCTAssertEqual(pubkey, keychainPubkey, "getX25519Pubkey() should match Keychain value")
    }

    /// getX25519Pubkey() returns nil before vault initialization.
    func testGetX25519Pubkey_beforeInit_returnsNil() {
        let pubkey = vaultManager.getX25519Pubkey()
        XCTAssertNil(pubkey, "getX25519Pubkey() should return nil before vault init")
    }

    /// Cold-start re-init must NOT regenerate the X25519 keypair — contacts have the old pubkey.
    func testColdStartReinit_preservesX25519Pubkey() throws {
        let (blob, code) = try makeRecoveryMaterial()
        try vaultManager.initializeFromRecovery(blob: blob, recoveryCode: code, userId: "user-coldstart")

        let pubkeyFirst = try XCTUnwrap(
            try keychain.getData(forKey: "witness_x25519_pubkey_user-coldstart"),
            "X25519 pubkey must exist after initial vault init")
        XCTAssertEqual(pubkeyFirst.count, 32, "X25519 pubkey should be 32 bytes")

        // Simulate app relaunch: new VaultManager, init from Keychain
        let freshManager = VaultManager(keychainManager: keychain)
        freshManager.initializeFromKeychain(userId: "user-coldstart")
        XCTAssertEqual(freshManager.state, .ready)

        let pubkeySecond = try keychain.getData(forKey: "witness_x25519_pubkey_user-coldstart")
        XCTAssertEqual(pubkeyFirst, pubkeySecond,
            "Cold-start reinit must NOT change X25519 pubkey — contacts depend on stability")
    }

    // MARK: - X25519 keypair persistence across restart

    /// After vault init from recovery, the wrapped X25519 secret should be in Keychain.
    /// A second VaultManager init from Keychain should reload (not regenerate) the keypair.
    func testX25519Keypair_reloadsOnSecondInit() throws {
        let userId = "user-x25519-reload"
        let (blob, code) = try makeRecoveryMaterial()
        try vaultManager.initializeFromRecovery(blob: blob, recoveryCode: code, userId: userId)
        XCTAssertEqual(vaultManager.state, .ready)

        // Wrapped secret should now be in Keychain
        let wrappedSecret = try XCTUnwrap(
            try keychain.getData(forKey: "witness_x25519_secret_\(userId)"),
            "Wrapped X25519 secret must be stored in Keychain after init")
        XCTAssertGreaterThan(wrappedSecret.count, 0, "Wrapped secret must be non-empty")

        let pubkeyBefore = try XCTUnwrap(
            try keychain.getData(forKey: "witness_x25519_pubkey_\(userId)"))

        // Simulate restart: new VaultManager, init from Keychain
        let freshManager = VaultManager(keychainManager: keychain)
        freshManager.initializeFromKeychain(userId: userId)
        XCTAssertEqual(freshManager.state, .ready)

        // Pubkey should be unchanged (loaded, not regenerated)
        let pubkeyAfter = try keychain.getData(forKey: "witness_x25519_pubkey_\(userId)")
        XCTAssertEqual(pubkeyBefore, pubkeyAfter,
            "Pubkey must remain stable across restart — loaded, not regenerated")

        // Wrapped secret should also be unchanged
        let wrappedSecretAfter = try keychain.getData(forKey: "witness_x25519_secret_\(userId)")
        XCTAssertEqual(wrappedSecret, wrappedSecretAfter,
            "Wrapped secret must remain stable across restart")
    }

    /// Corrupted wrapped secret in Keychain triggers regeneration of a new keypair.
    func testX25519Keypair_corruptionTriggersRegeneration() throws {
        let userId = "user-x25519-corrupt"
        let (blob, code) = try makeRecoveryMaterial()
        try vaultManager.initializeFromRecovery(blob: blob, recoveryCode: code, userId: userId)

        let pubkeyBefore = try XCTUnwrap(
            try keychain.getData(forKey: "witness_x25519_pubkey_\(userId)"))

        // Corrupt the wrapped secret
        try keychain.setData(Data(repeating: 0xFF, count: 10), forKey: "witness_x25519_secret_\(userId)")

        // Simulate restart: new VaultManager, init from Keychain
        let freshManager = VaultManager(keychainManager: keychain)
        freshManager.initializeFromKeychain(userId: userId)
        XCTAssertEqual(freshManager.state, .ready, "Vault should recover from corrupted X25519 secret")

        // A new keypair should have been generated (different pubkey)
        let pubkeyAfter = try XCTUnwrap(
            try keychain.getData(forKey: "witness_x25519_pubkey_\(userId)"))
        XCTAssertEqual(pubkeyAfter.count, 32, "Regenerated pubkey must be 32 bytes")
        XCTAssertNotEqual(pubkeyBefore, pubkeyAfter,
            "Corrupted secret must trigger regeneration — pubkey must change")

        // New wrapped secret should be valid (non-empty, different from corrupt data)
        let newWrappedSecret = try XCTUnwrap(
            try keychain.getData(forKey: "witness_x25519_secret_\(userId)"))
        XCTAssertGreaterThan(newWrappedSecret.count, 10,
            "Regenerated wrapped secret must be a valid encrypted blob")
    }

    /// End-to-end: wrap a video key for a contact, restart the recipient's vault,
    /// then unwrap — proving the X25519 keypair survives restart.
    func testX25519Keypair_endToEndRestart_unwrapSucceeds() throws {
        let recipientUserId = "user-x25519-e2e-recipient"
        let sharerUserId = "user-x25519-e2e-sharer"

        // Recipient: init vault, generate X25519 keypair
        let recipientKeychain = KeychainManager(service: "org.witness.app.tests.vault.recipient")
        let recipientManager = VaultManager(keychainManager: recipientKeychain)
        let (recipientBlob, recipientCode) = try makeRecoveryMaterial()
        try recipientManager.initializeFromRecovery(
            blob: recipientBlob, recoveryCode: recipientCode, userId: recipientUserId)
        let recipientPubkey = try XCTUnwrap(recipientManager.getX25519Pubkey())

        // Sharer: init vault, generate video key + X25519 keypair, wrap video key for recipient
        let sharerKeychain = KeychainManager(service: "org.witness.app.tests.vault.sharer")
        let sharerManager = VaultManager(keychainManager: sharerKeychain)
        let (sharerBlob, sharerCode) = try makeRecoveryMaterial()
        try sharerManager.initializeFromRecovery(
            blob: sharerBlob, recoveryCode: sharerCode, userId: sharerUserId)
        let _ = try generateVideoKey(vault: sharerManager.vault)

        let wrappedForRecipient = try wrapCurrentVideoKey(
            vault: sharerManager.vault, contactPubkey: recipientPubkey)

        // Recipient restarts: new VaultManager, init from Keychain
        let freshRecipientManager = VaultManager(keychainManager: recipientKeychain)
        freshRecipientManager.initializeFromKeychain(userId: recipientUserId)
        XCTAssertEqual(freshRecipientManager.state, .ready)

        // Unwrap should succeed — the X25519 keypair was reloaded from Keychain
        XCTAssertNoThrow(
            try unwrapContactVideoKey(
                vault: freshRecipientManager.vault,
                wrapped: wrappedForRecipient,
                inboxId: nil),
            "Recipient must unwrap video key after restart — X25519 keypair persistence fix")

        // Cleanup additional keychains
        try? recipientKeychain.deleteAll()
        try? sharerKeychain.deleteAll()
    }

    // MARK: - 16. Multi-user isolation: bidirectional — both users' data survives

    /// Verifies that two users' vault lifecycles don't corrupt each other's persisted
    /// CacheBundle. User A encrypts, user B onboards, then both restore and decrypt.
    /// Uses a fresh VaultManager for the restore (simulates cold start).
    func testMultiUserIsolation_bidirectional() throws {
        let userIdA = "multi-userA"
        let userIdB = "multi-userB"
        let videoIdA = "video-multi-A"
        let videoIdB = "video-multi-B"

        // Step 1: User A onboards and encrypts
        let (blobA, codeA) = try makeRecoveryMaterial()
        try vaultManager.initializeFromRecovery(blob: blobA, recoveryCode: codeA, userId: userIdA)
        XCTAssertEqual(vaultManager.state, .ready)

        let plaintextA = Data("user A's secret data — must survive user B".utf8)
        let (encryptedA, wrappedKeyA) = try encryptTestChunk(
            vault: vaultManager.vault, videoId: videoIdA, chunkIndex: 0, plaintext: plaintextA
        )

        // Step 2: Clear (logout user A)
        vaultManager.clear()

        // Step 3: User B onboards and encrypts
        let (blobB, codeB) = try makeRecoveryMaterial()
        try vaultManager.initializeFromRecovery(blob: blobB, recoveryCode: codeB, userId: userIdB)
        XCTAssertEqual(vaultManager.state, .ready)

        let plaintextB = Data("user B's secret data — must survive user A restore".utf8)
        let (encryptedB, wrappedKeyB) = try encryptTestChunk(
            vault: vaultManager.vault, videoId: videoIdB, chunkIndex: 0, plaintext: plaintextB
        )

        // Step 4: Clear (logout user B)
        vaultManager.clear()

        // Step 5: Restore user A from Keychain (fresh manager = cold start)
        let freshManagerA = VaultManager(keychainManager: keychain)
        freshManagerA.initializeFromKeychain(userId: userIdA)
        XCTAssertEqual(freshManagerA.state, .ready, "User A should restore from Keychain")

        try loadVideoKey(vault: freshManagerA.vault, wrappedKey: wrappedKeyA)
        let decryptedA = try decryptChunk(
            vault: freshManagerA.vault, videoId: videoIdA, chunkIndex: 0, encrypted: encryptedA
        )
        XCTAssertEqual(decryptedA.videoBytes, plaintextA,
            "User A's data must survive user B's vault lifecycle")

        // Step 6: Restore user B from Keychain (C5: bidirectional check)
        let freshManagerB = VaultManager(keychainManager: keychain)
        freshManagerB.initializeFromKeychain(userId: userIdB)
        XCTAssertEqual(freshManagerB.state, .ready, "User B should restore from Keychain")

        try loadVideoKey(vault: freshManagerB.vault, wrappedKey: wrappedKeyB)
        let decryptedB = try decryptChunk(
            vault: freshManagerB.vault, videoId: videoIdB, chunkIndex: 0, encrypted: encryptedB
        )
        XCTAssertEqual(decryptedB.videoBytes, plaintextB,
            "User B's data must also survive user A's restore")
    }
}
