import XCTest
@testable import Witness

/// QA tests for Task 3.1: Xcode project + xcframework integration (D24)
///
/// These tests verify that the Rust crypto core is correctly integrated
/// into the iOS project via UniFFI-generated Swift bindings packaged
/// in an xcframework. Every test exercises real behavior through the
/// FFI boundary -- no tautological assertions.
///
/// Invariants tested: D24 (Rust shared crypto core via UniFFI)
///
/// Test rationale:
///   - Spec requires: Swift can import CryptoVault, basic vault operations work
///   - D24 requires: Rust crypto core accessible via UniFFI from Swift
///   - Edge cases: empty inputs, large data, error propagation across FFI
final class CryptoVaultIntegrationTests: XCTestCase {

    // MARK: - Test Helpers

    /// Create an initialized vault for tests that require key operations.
    /// Uses Rust FFI for recovery code generation and blob wrapping (M1: Crockford Base32).
    private func makeInitializedVault() throws -> CryptoVault {
        let vault = CryptoVault()
        let libraryKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
        let recoveryCode = generateRecoveryCode()
        let blob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
        let _ = try initializeFromRecovery(vault: vault, blob: blob, recoveryCode: recoveryCode)
        return vault
    }

    // MARK: - Import and Construction

    /// Verify CryptoVault can be constructed from Swift.
    /// This is the most basic test: if the xcframework is not linked,
    /// or if the modulemap is wrong, this will fail to compile.
    func testCryptoVaultConstruction() throws {
        let vault = CryptoVault()
        // CryptoVault is non-optional — verify runtime behavior instead of existence
        XCTAssertFalse(vault.isInitialized(),
            "Fresh CryptoVault must not be initialized (proves construction succeeded)")
    }

    // MARK: - Recovery Code Operations

    /// Verify recovery code generation returns a non-empty Crockford Base32 string.
    /// Exercises: generate_recovery_code() FFI function.
    func testGenerateRecoveryCode() throws {
        let code = generateRecoveryCode()
        XCTAssertGreaterThan(code.count, 0, "Recovery code must not be empty")
        // Crockford Base32: uppercase alphanumeric minus I, L, O, U
        // Should be 52 chars + 1 checksum = 53 chars (per D5 spec)
        XCTAssertGreaterThanOrEqual(code.count, 50, "Recovery code should be at least 50 characters")
    }

    /// Verify recovery code validation accepts a generated code.
    func testValidateRecoveryCodeAcceptsGenerated() throws {
        let code = generateRecoveryCode()
        let isValid = validateRecoveryCode(code: code)
        XCTAssertTrue(isValid, "Generated recovery code must pass validation")
    }

    /// Verify recovery code validation rejects garbage input.
    func testValidateRecoveryCodeRejectsGarbage() throws {
        let isValid = validateRecoveryCode(code: "not-a-valid-code")
        XCTAssertFalse(isValid, "Garbage input must fail validation")
    }

    /// Verify recovery code validation rejects empty string.
    func testValidateRecoveryCodeRejectsEmpty() throws {
        let isValid = validateRecoveryCode(code: "")
        XCTAssertFalse(isValid, "Empty string must fail validation")
    }

    /// M1: Old hex-format recovery codes must be rejected.
    /// Recovery codes are now Crockford Base32 (53 chars). Hex-encoded 32-byte
    /// keys (64 chars) must not pass validation.
    func testValidateRecoveryCodeRejectsHexFormat() throws {
        // Simulate the old hex-encoded recovery code format
        let hexCode = (0..<32).map { _ in UInt8.random(in: 0...255) }
            .map { String(format: "%02x", $0) }.joined()
        XCTAssertEqual(hexCode.count, 64, "Hex-encoded 32 bytes should be 64 chars")
        let isValid = validateRecoveryCode(code: hexCode)
        XCTAssertFalse(isValid, "M1: Old hex-format recovery codes must be rejected")
    }

    // MARK: - Vault Initialization

    /// Verify vault initialization via recovery code round-trip works.
    func testVaultInitializationFromRecovery() throws {
        let vault = try makeInitializedVault()
        XCTAssertTrue(vault.isInitialized(), "Vault must be initialized after recovery")
    }

    /// Verify uninitialized vault reports as not initialized.
    func testUninitializedVaultReportsNotInitialized() throws {
        let vault = CryptoVault()
        XCTAssertFalse(vault.isInitialized(), "Fresh vault must not be initialized")
    }

    // MARK: - Signing Keypair Generation

    /// Verify Ed25519 signing keypair generation through vault.
    /// Returns the public key bytes -- exercises vault internal state mutation.
    func testGenerateSigningKeypair() throws {
        let vault = try makeInitializedVault()
        let publicKey = try generateSigningKeypair(vault: vault)
        XCTAssertEqual(publicKey.count, 32, "Ed25519 public key must be 32 bytes")
    }

    /// Verify signing works after keypair generation.
    /// Round-trip: generate key -> sign message -> verify non-empty signature.
    func testSignMessage() throws {
        let vault = try makeInitializedVault()
        let _ = try generateSigningKeypair(vault: vault)

        let message = Data("test message for signing".utf8)
        let signature = try sign(vault: vault, message: message)
        XCTAssertEqual(signature.count, 64, "Ed25519 signature must be 64 bytes")
    }

    /// Verify signing fails when no keypair has been generated
    /// (vault is initialized but signing key not yet created).
    func testSignWithoutKeypairFails() throws {
        let vault = try makeInitializedVault()
        let message = Data("test message".utf8)

        XCTAssertThrowsError(try sign(vault: vault, message: message)) { error in
            XCTAssertTrue(error is WitnessError, "Error should be WitnessError, got \(type(of: error))")
        }
    }

    // MARK: - X25519 Key Exchange

    /// Verify X25519 keypair generation through vault.
    func testGenerateX25519Keypair() throws {
        let vault = try makeInitializedVault()
        let publicKey = try generateX25519Keypair(vault: vault).publicKey
        XCTAssertEqual(publicKey.count, 32, "X25519 public key must be 32 bytes")
    }

    // MARK: - Video Key Operations

    /// Verify video key generation returns a wrapped key on initialized vault.
    func testGenerateVideoKeyOnInitializedVault() throws {
        let vault = try makeInitializedVault()
        let wrappedKey = try generateVideoKey(vault: vault)
        XCTAssertGreaterThan(wrappedKey.count, 0, "Wrapped video key must not be empty")
    }

    /// Verify video key generation fails on uninitialized vault.
    func testGenerateVideoKeyRequiresInitialization() throws {
        let vault = CryptoVault()
        XCTAssertThrowsError(try generateVideoKey(vault: vault)) { error in
            XCTAssertTrue(error is WitnessError, "Error should be WitnessError, got \(type(of: error))")
        }
    }

    // MARK: - Vault Clear

    /// Verify vault clear does not crash.
    func testVaultClear() throws {
        let vault = CryptoVault()
        vault.clear()
        // No crash = success. Clearing an empty vault is valid.
    }

    /// Verify vault clear on initialized vault resets state.
    func testVaultClearResetsInitializedState() throws {
        let vault = try makeInitializedVault()
        XCTAssertTrue(vault.isInitialized(), "Vault must be initialized before clear")
        vault.clear()
        XCTAssertFalse(vault.isInitialized(), "Vault must not be initialized after clear")
    }

    // MARK: - Error Propagation Across FFI (D24)

    /// Verify that Rust errors propagate as Swift throwable errors.
    /// This tests the UniFFI error mapping: WitnessError -> Swift Error.
    func testErrorPropagationAcrossFFI() throws {
        let vault = CryptoVault()
        let bogusWrappedKey = Data(repeating: 0xFF, count: 64)
        XCTAssertThrowsError(try loadVideoKey(vault: vault, wrappedKey: bogusWrappedKey)) { error in
            XCTAssertTrue(error is WitnessError, "FFI error should be WitnessError, got \(type(of: error))")
        }
    }

    /// Verify that initialize_from_recovery with invalid data fails cleanly.
    func testInitializeFromRecoveryWithBadDataFails() throws {
        let vault = CryptoVault()
        let bogusBlob = Data(repeating: 0xAB, count: 128)
        let bogusCode = "AAAA1111BBBB2222CCCC3333DDDD4444EEEE5555FFFF6666GG"

        XCTAssertThrowsError(
            try initializeFromRecovery(vault: vault, blob: bogusBlob, recoveryCode: bogusCode)
        ) { error in
            XCTAssertTrue(error is WitnessError, "FFI error should be WitnessError, got \(type(of: error))")
        }
    }

    // MARK: - Data Round-Trip Through FFI (D24)

    /// Verify that Vec<u8> <-> Data round-trips work correctly.
    /// Generate signing keypair, sign a known message, verify signature.
    /// The actual cryptographic correctness is tested in Rust;
    /// this test verifies the FFI data marshalling is correct.
    func testDataRoundTripThroughFFI() throws {
        let vault = try makeInitializedVault()
        let pubkey = try generateSigningKeypair(vault: vault)

        let message = Data([0x00, 0x01, 0x02, 0x03, 0xFF, 0xFE, 0xFD])
        let signature = try sign(vault: vault, message: message)

        let isValid = try verify(
            algorithm: .ed25519,
            publicKey: pubkey,
            message: message,
            signature: signature
        )
        XCTAssertTrue(isValid, "Signature produced by vault must verify against vault's public key")
    }

    /// Verify that a tampered message fails verification.
    func testTamperedMessageFailsVerification() throws {
        let vault = try makeInitializedVault()
        let pubkey = try generateSigningKeypair(vault: vault)

        let message = Data("original message".utf8)
        let signature = try sign(vault: vault, message: message)

        let tamperedMessage = Data("tampered message".utf8)
        let isValid = try verify(
            algorithm: .ed25519,
            publicKey: pubkey,
            message: tamperedMessage,
            signature: signature
        )
        XCTAssertFalse(isValid, "Tampered message must fail signature verification")
    }

    /// Verify large data passes through FFI without truncation.
    /// 256KB is the chunk size from the spike.
    func testLargeDataThroughFFI() throws {
        let vault = try makeInitializedVault()
        let _ = try generateSigningKeypair(vault: vault)

        let largeMessage = Data(repeating: 0x42, count: 256 * 1024)
        let signature = try sign(vault: vault, message: largeMessage)
        XCTAssertEqual(signature.count, 64, "Signature of large message must still be 64 bytes")
    }

    /// Verify empty data passes through FFI correctly.
    func testEmptyDataThroughFFI() throws {
        let vault = try makeInitializedVault()
        let _ = try generateSigningKeypair(vault: vault)

        let emptyMessage = Data()
        let signature = try sign(vault: vault, message: emptyMessage)
        XCTAssertEqual(signature.count, 64, "Signature of empty message must still be 64 bytes")
    }

    // MARK: - Multiple Vault Instances

    /// Verify that multiple CryptoVault instances are independent.
    /// Each vault has its own internal state.
    func testMultipleVaultInstancesAreIndependent() throws {
        let vault1 = try makeInitializedVault()
        let vault2 = try makeInitializedVault()

        let pubkey1 = try generateSigningKeypair(vault: vault1)
        let pubkey2 = try generateSigningKeypair(vault: vault2)

        XCTAssertNotEqual(pubkey1, pubkey2, "Different vault instances must generate different keypairs")
    }
}
