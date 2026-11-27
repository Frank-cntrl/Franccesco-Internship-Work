import CryptoKit
import Foundation
import Security

/// Signs data using the iOS Secure Enclave P-256 key (D29).
///
/// On physical devices: Uses `SecKeyCreateRandomKey` with `kSecAttrTokenIDSecureEnclave`
/// to create a hardware-bound, non-extractable P-256 key. The key never leaves the
/// Secure Enclave — signing operations are performed inside the hardware.
///
/// On simulator: Falls back to CryptoKit P-256 software keys (Secure Enclave is
/// not available in the simulator). The signing interface is identical.
///
/// ## Key Properties (D29)
/// - Algorithm: P-256 ECDSA (ecdsaSignatureMessageX962SHA256)
/// - Key storage: Secure Enclave (kSecAttrTokenIDSecureEnclave)
/// - Accessibility: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
/// - Non-extractable: Key cannot be exported or backed up
/// - Public key format: X9.62 uncompressed (65 bytes: 04 || x || y)
/// - Signature format: IEEE P1363 raw (r||s, exactly 64 bytes)
///
/// ## Key Lifecycle (D3)
/// - New key generated per device (consistent with D3: on device loss, new key)
/// - Old recordings remain verifiable with the old public key stored in provenance
final class SecureEnclaveDeviceSigner: DeviceSignerProtocol {

    /// Tag for the Secure Enclave key in the Keychain.
    private static let keyTag = "org.witness.device-signing-key"

    /// The Secure Enclave private key reference (or software key on simulator).
    private let privateKeyRef: SecKey?

    /// CryptoKit fallback for simulator.
    private let softwareKey: P256.Signing.PrivateKey?

    /// Cached public key data (X9.62 uncompressed format).
    private let cachedPublicKey: Data

    var publicKey: Data {
        cachedPublicKey
    }

    var algorithm: String {
        "P-256"
    }

    init() throws {
        if Self.isSecureEnclaveAvailable {
            // Real device: Secure Enclave P-256
            let keyRef = try Self.loadOrCreateSecureEnclaveKey()
            self.privateKeyRef = keyRef
            self.softwareKey = nil
            self.cachedPublicKey = try Self.extractPublicKey(from: keyRef)
        } else {
            // Simulator: CryptoKit software P-256
            self.privateKeyRef = nil
            let key = P256.Signing.PrivateKey()
            self.softwareKey = key
            self.cachedPublicKey = key.publicKey.x963Representation
        }
    }

    // MARK: - DeviceSignerProtocol

    func sign(data: Data) throws -> Data {
        if let keyRef = privateKeyRef {
            // Secure Enclave returns DER — convert to P1363 (r||s, 64 bytes)
            let derBytes = try Self.signWithSecureEnclave(keyRef: keyRef, data: data)
            let ecdsaSig = try P256.Signing.ECDSASignature(derRepresentation: derBytes)
            return ecdsaSig.rawRepresentation
        } else if let key = softwareKey {
            // Software fallback (simulator) — use rawRepresentation directly
            let signature = try key.signature(for: data)
            return signature.rawRepresentation
        } else {
            throw SigningError.noSigningKey
        }
    }

    // MARK: - Secure Enclave Key Management

    /// Check if the Secure Enclave is available on this device.
    static var isSecureEnclaveAvailable: Bool {
        #if targetEnvironment(simulator)
        return false
        #else
        return SecureEnclave.isAvailable
        #endif
    }

    /// Load an existing Secure Enclave key or create a new one.
    private static func loadOrCreateSecureEnclaveKey() throws -> SecKey {
        do {
            return try loadSecureEnclaveKey()
        } catch SigningError.noSigningKey {
            // Key not found — create a new one
            return try createSecureEnclaveKey()
        }
        // Other errors (corrupted keychain, access denied) propagate
    }

    /// Load the Secure Enclave signing key from the Keychain.
    private static func loadSecureEnclaveKey() throws -> SecKey {
        let query: [String: Any] = [
            kSecClass as String: kSecClassKey,
            kSecAttrApplicationTag as String: keyTag.data(using: .utf8)!,
            kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
            kSecReturnRef as String: true,
        ]

        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)

        guard status == errSecSuccess, let key = item else {
            throw SigningError.noSigningKey
        }

        // swiftlint:disable:next force_cast
        return key as! SecKey
    }

    /// Create a new P-256 key in the Secure Enclave.
    private static func createSecureEnclaveKey() throws -> SecKey {
        let access = SecAccessControlCreateWithFlags(
            kCFAllocatorDefault,
            kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
            .privateKeyUsage,
            nil
        )

        guard let accessControl = access else {
            throw SigningError.secureEnclaveNotAvailable
        }

        let attributes: [String: Any] = [
            kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
            kSecAttrKeySizeInBits as String: 256,
            kSecAttrTokenID as String: kSecAttrTokenIDSecureEnclave,
            kSecPrivateKeyAttrs as String: [
                kSecAttrIsPermanent as String: true,
                kSecAttrApplicationTag as String: keyTag.data(using: .utf8)!,
                kSecAttrAccessControl as String: accessControl,
            ] as [String: Any],
        ]

        var error: Unmanaged<CFError>?
        guard let privateKey = SecKeyCreateRandomKey(attributes as CFDictionary, &error) else {
            throw SigningError.secureEnclaveNotAvailable
        }

        return privateKey
    }

    // MARK: - Signing

    /// Sign data using the Secure Enclave key.
    /// Uses ecdsaSignatureMessageX962SHA256 (P-256 ECDSA with SHA-256 hashing).
    private static func signWithSecureEnclave(keyRef: SecKey, data: Data) throws -> Data {
        var error: Unmanaged<CFError>?
        guard let signature = SecKeyCreateSignature(
            keyRef,
            .ecdsaSignatureMessageX962SHA256,
            data as CFData,
            &error
        ) else {
            throw SigningError.signingFailed
        }

        return signature as Data
    }

    // MARK: - Public Key Extraction

    /// Extract the public key from a SecKey in X9.62 uncompressed format.
    private static func extractPublicKey(from privateKey: SecKey) throws -> Data {
        guard let publicKey = SecKeyCopyPublicKey(privateKey) else {
            throw SigningError.noSigningKey
        }

        var error: Unmanaged<CFError>?
        guard let publicKeyData = SecKeyCopyExternalRepresentation(publicKey, &error) else {
            throw SigningError.noSigningKey
        }

        return publicKeyData as Data
    }
}

// MARK: - Fallback Software Signer

/// Software-only P-256 signer used when Secure Enclave is unavailable.
/// Functionally identical to SecureEnclaveDeviceSigner's simulator path,
/// but usable on device when keychain is corrupted. Signatures won't be
/// hardware-bound but recording still works.
///
/// Uses a static key so device identity is at least consistent within
/// an app session. Not persisted across launches — known limitation
/// for this rare fallback path.
#if targetEnvironment(simulator)
struct FallbackSoftwareSigner: DeviceSignerProtocol {
    private static let sharedKey = P256.Signing.PrivateKey()

    var publicKey: Data { Self.sharedKey.publicKey.x963Representation }
    var algorithm: String { "P-256" }

    func sign(data: Data) throws -> Data {
        try Self.sharedKey.signature(for: data).rawRepresentation
    }
}
#endif
