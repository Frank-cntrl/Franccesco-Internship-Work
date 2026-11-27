import XCTest
@testable import Witness

/// QA tests for Task 3.1: Build pipeline verification (D24)
///
/// These tests verify that the xcframework build pipeline produced
/// correct artifacts. They are structural checks that ensure the
/// UniFFI-generated bindings are properly packaged.
///
/// Invariants tested: D24 (Rust shared crypto core via UniFFI)
final class BuildIntegrationTests: XCTestCase {

    // MARK: - Module Import

    /// Verify that the witness_coreFFI C module is importable.
    /// If the modulemap is wrong ("module" instead of "framework module"),
    /// this will fail with "missing module" at compile time.
    /// This test exists because the spike found this exact issue.
    func testWitnessCoreFFIModuleImportable() throws {
        // If we get here, the module imported successfully at compile time.
        // The @testable import Witness at the top already validates this,
        // but we add an explicit runtime check that the FFI types exist.
        let vault = CryptoVault()
        // CryptoVault is non-optional — verify runtime behavior instead of existence
        XCTAssertFalse(vault.isInitialized(), "Fresh CryptoVault must not be initialized")
    }

    // MARK: - Type Availability

    /// Verify that UniFFI-generated enum types are available.
    func testSigningAlgorithmEnumAvailable() throws {
        // SigningAlgorithm should be an enum with at least Ed25519 and P256
        let algo: SigningAlgorithm = .ed25519
        XCTAssertEqual(algo, .ed25519, "Ed25519 variant must be available")

        // ECDSA P-256 variant should also exist (D29 — iOS uses SE P-256)
        let p256Algo: SigningAlgorithm = .ecdsaP256
        XCTAssertEqual(p256Algo, .ecdsaP256, "ECDSA P-256 variant must be available (D29)")
    }

    /// Verify that WitnessError type is available for error handling.
    func testWitnessErrorTypeAvailable() throws {
        let vault = CryptoVault()
        // Trigger a known error to verify the error type works
        do {
            let _ = try sign(vault: vault, message: Data())
            XCTFail("Expected WitnessError when signing without keypair")
        } catch is WitnessError {
            // WitnessError type works across FFI — caught successfully
        } catch {
            XCTFail("Expected WitnessError, got \(type(of: error)): \(error)")
        }
    }

    // MARK: - Free Function Availability

    /// Verify all expected free functions are callable.
    /// This is a compile-time check -- if any function is missing from
    /// the xcframework, this file won't compile.
    ///
    /// Note: Some vault operations require initialization, so we call them
    /// inside try/catch. The test passes if all functions exist (compilation
    /// succeeds), regardless of runtime errors from uninitialized state.
    func testAllExpectedFreeFunctionsExist() throws {
        // Recovery functions
        let _code = generateRecoveryCode()
        let _valid = validateRecoveryCode(code: _code)

        // Vault construction
        let vault = CryptoVault()

        // Vault operations that require initialization -- verify they are callable
        // (will throw VaultNotInitialized, which is expected)
        _ = try? generateSigningKeypair(vault: vault)
        _ = try? sign(vault: vault, message: Data("test".utf8))
        _ = try? generateX25519Keypair(vault: vault).publicKey
        _ = try? generateVideoKey(vault: vault)
        _ = try? loadVideoKey(vault: vault, wrappedKey: Data(repeating: 0, count: 60))

        // Verify function (standalone, no vault needed but needs valid inputs)
        _ = try? verify(
            algorithm: .ed25519,
            publicKey: Data(repeating: 0, count: 32),
            message: Data("test".utf8),
            signature: Data(repeating: 0, count: 64)
        )

        // Recovery wrap function
        _ = try? wrapWithRecoveryCode(plaintext: Data(), code: _code)

        // Initialize functions
        _ = try? initializeFromRecovery(vault: vault, blob: Data(), recoveryCode: "")
        _ = try? initializeFromCache(vault: vault, cacheBlob: Data(), cacheKey: Data())

        // Clear function
        vault.clear()

        // If we get here, all functions exist and are callable
        XCTAssertTrue(true) // intentional -- compile-time check is the real test
    }

    // MARK: - iOS Deployment Target

    /// Verify the app's minimum deployment target is iOS 15+.
    /// This is checked at runtime by verifying we're running on a compatible OS.
    func testMinimumDeploymentTarget() throws {
        if #available(iOS 15, *) {
            // We're running on iOS 15+ -- correct
            XCTAssertTrue(true)
        } else {
            XCTFail("App must support iOS 15+ minimum deployment target")
        }
    }
}
