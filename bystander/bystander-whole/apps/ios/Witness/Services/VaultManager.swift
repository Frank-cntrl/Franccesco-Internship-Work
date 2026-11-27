import Foundation
import os.log

private let log = Logger(subsystem: "witness.video", category: "VaultManager")

/// Vault lifecycle states.
///
/// `.error` is distinct from `.needsRecoveryCode` — `.error` means corrupt
/// CacheBundle data in Keychain (E-3), not missing keys.
enum VaultState: Equatable {
    case uninitialized
    case ready
    case needsRecoveryCode
    case error(String)
}

/// Manages the CryptoVault lifecycle: initialization, persistence via Keychain,
/// and state transitions.
///
/// Owns a `CryptoVault` instance and coordinates with `KeychainManager` to
/// persist the CacheBundle (cache key + encrypted library key) across app launches.
///
/// Inject `KeychainManager` via init for testability. In tests, use real
/// KeychainManager on simulator (not mocked) to exercise the full Keychain -> Rust
/// round-trip.
@MainActor
final class VaultManager: ObservableObject {

    @Published var state: VaultState = .uninitialized

    /// The underlying Rust CryptoVault instance.
    ///
    /// Callers use this for `generateVideoKey`, `processChunk`, `decryptChunk`, etc.
    /// Only valid when `state == .ready`.
    private(set) var vault: CryptoVault

    /// The userId that initialized the current vault, used to detect mismatched
    /// idempotent calls (S3: guard must verify userId matches loaded vault).
    private var initializedUserId: String?

    private let keychainManager: KeychainManagerProtocol

    init(keychainManager: KeychainManagerProtocol) {
        self.keychainManager = keychainManager
        self.vault = CryptoVault()
    }

    /// Convenience initializer with default KeychainManager.
    convenience init() {
        self.init(keychainManager: KeychainManager())
    }

    // MARK: - Initialization from Keychain

    /// Attempts to restore the vault from a persisted CacheBundle in Keychain.
    ///
    /// - If no CacheBundle found -> `.needsRecoveryCode`
    /// - If CacheBundle found and Rust init succeeds -> `.ready`
    /// - If CacheBundle found but Rust init fails (corrupt data, E-3) -> `.error`
    ///
    /// Does NOT delete corrupt entries on failure — let recovery flow handle it.
    func initializeFromKeychain(userId: String) {
        let uid = String(userId.prefix(8))
        log.info("initializeFromKeychain: userId=\(uid, privacy: .private)…")

        // Guard: if vault is already initialized for this user, return early (idempotent).
        // Other states (.error, .needsRecoveryCode) proceed normally — they
        // represent uninitialized-equivalent states where re-init is valid.
        if state == .ready {
            if initializedUserId == userId {
                log.info("initializeFromKeychain: vault already .ready for same user — returning early")
                return
            }
            // Different user — this is a bug in the caller (should have called clear() first)
            log.error("initializeFromKeychain: vault .ready for different user, clearing first")
            clear()
        }

        do {
            guard let bundle = try keychainManager.loadCacheBundle(forUserId: userId) else {
                log.info("initializeFromKeychain: no CacheBundle found → needsRecoveryCode")
                state = .needsRecoveryCode
                return
            }

            log.info("initializeFromKeychain: CacheBundle found, initializing vault")
            try Witness.initializeFromCache(
                vault: vault,
                cacheBlob: bundle.encryptedBlob,
                cacheKey: bundle.cacheKey
            )
            state = .ready
            initializedUserId = userId
            generateAndStoreX25519Pubkey(userId: userId)
            log.info("initializeFromKeychain: vault ready")
        } catch {
            // Corrupt CacheBundle — distinct from missing keys
            state = .error("Cache data corrupted — recovery code required")
            log.error("initializeFromKeychain: failed — \(type(of: error), privacy: .public)")
        }
    }

    // MARK: - Initialization from Recovery Code

    /// Initializes the vault from a recovery blob and code.
    ///
    /// On success: persists CacheBundle to Keychain, sets state to `.ready`.
    /// On failure: state stays `.uninitialized`, Keychain unchanged, throws the error.
    func initializeFromRecovery(blob: Data, recoveryCode: String, userId: String) throws {
        let uid = String(userId.prefix(8))
        log.info("initializeFromRecovery: userId=\(uid, privacy: .private)…, blob=\(blob.count) bytes")

        // Guard: if vault is already initialized for this user, return early (idempotent).
        // Matches initializeFromKeychain pattern — check userId, not just state.
        if state == .ready {
            if initializedUserId == userId {
                log.info("initializeFromRecovery: vault already .ready for same user — returning early")
                return
            }
            log.error("initializeFromRecovery: vault .ready for different user, clearing first")
            clear()
        }

        let cacheBundle = try Witness.initializeFromRecovery(
            vault: vault,
            blob: blob,
            recoveryCode: recoveryCode
        )

        log.info("initializeFromRecovery: cacheKey=\(cacheBundle.cacheKey.count) bytes, blob=\(cacheBundle.encryptedCacheBlob.count) bytes")
        do {
            try keychainManager.saveCacheBundle(
                cacheKey: cacheBundle.cacheKey,
                encryptedBlob: cacheBundle.encryptedCacheBlob,
                forUserId: userId
            )
        } catch {
            // BUG-2 fix: Rust vault is initialized but Keychain write failed.
            // Roll back to a fresh vault so the caller can retry the full flow.
            log.error("initializeFromRecovery: Keychain save failed, rolling back vault — \(type(of: error), privacy: .public)")
            vault = CryptoVault()
            state = .uninitialized
            initializedUserId = nil
            throw error
        }

        state = .ready
        initializedUserId = userId
        generateAndStoreX25519Pubkey(userId: userId)
        log.info("initializeFromRecovery: vault ready")
    }

    // MARK: - State Transitions

    /// Transition from `.error` to `.needsRecoveryCode` so the user can enter their
    /// recovery code to restore the vault. Resets the vault instance to allow re-init.
    func transitionToNeedsRecovery() {
        log.info("transitionToNeedsRecovery: clearing vault for recovery attempt")
        vault = CryptoVault()
        state = .needsRecoveryCode
        initializedUserId = nil
    }

    // MARK: - X25519 Keypair

    /// Ensure the X25519 keypair is loaded in the vault and persisted in Keychain.
    ///
    /// Called after every successful vault init (both from Keychain and from recovery).
    /// On first call: generates a new keypair, wraps the secret with the library key,
    /// and stores both the wrapped secret and pubkey in Keychain.
    /// On subsequent calls (app restart): reloads the wrapped secret into the vault.
    /// If the stored secret is corrupted, regenerates a fresh keypair.
    private func generateAndStoreX25519Pubkey(userId: String) {
        let secretKey = "witness_x25519_secret_\(userId)"
        let pubkeyKey = "witness_x25519_pubkey_\(userId)"

        // Try to reload an existing wrapped secret.
        if let wrappedSecret = try? keychainManager.getData(forKey: secretKey) {
            do {
                try loadX25519Keypair(vault: vault, wrappedSecret: wrappedSecret)
                log.info("generateAndStoreX25519Pubkey: reloaded keypair from Keychain")
                return
            } catch {
                // Corruption: fall through to regenerate.
                log.error("generateAndStoreX25519Pubkey: reload failed, regenerating — \(type(of: error), privacy: .public)")
            }
        }

        // Generate a new keypair (first launch or corruption recovery).
        // Write pubkey first: if we crash between writes, next restart won't find the
        // secret and will regenerate (safe). The reverse (secret without pubkey) would
        // leave getX25519Pubkey() returning nil permanently.
        do {
            let result = try generateX25519Keypair(vault: vault)
            try keychainManager.setData(result.publicKey, forKey: pubkeyKey)
            try keychainManager.setData(result.wrappedSecret, forKey: secretKey)
            log.info("generateAndStoreX25519Pubkey: generated and stored new keypair")
        } catch {
            // Non-fatal: sharing won't work but recording still functions
            log.error("generateAndStoreX25519Pubkey: failed — \(type(of: error), privacy: .public)")
        }
    }

    /// Returns the X25519 public key for the current user, or nil if vault is not initialized.
    func getX25519Pubkey() -> Data? {
        guard let userId = initializedUserId else { return nil }
        return try? keychainManager.getData(forKey: "witness_x25519_pubkey_\(userId)")
    }

    // MARK: - Clear

    /// Zeros vault key material in memory by replacing the CryptoVault instance.
    ///
    /// The old CryptoVault is dropped, triggering Rust's `Drop` trait which
    /// zeroizes key material. Does NOT delete Keychain entries (OQ-2 decision:
    /// keep keys on logout so re-login restores without recovery code).
    func clear() {
        log.info("clear: zeroing vault key material")
        vault = CryptoVault()
        state = .uninitialized
        initializedUserId = nil
    }
}

// MARK: - KeychainManagerProtocol CacheBundle extension

/// Adds CacheBundle convenience methods to the protocol so VaultManager
/// can call them through the protocol interface.
extension KeychainManagerProtocol {
    func saveCacheBundle(cacheKey: Data, encryptedBlob: Data, forUserId userId: String) throws {
        try setData(cacheKey, forKey: "witness_cache_key_\(userId)")
        do {
            try setData(encryptedBlob, forKey: "witness_cache_blob_\(userId)")
        } catch {
            // Rollback: remove orphaned cache key on partial write failure
            try? delete(forKey: "witness_cache_key_\(userId)")
            throw error
        }
    }

    func loadCacheBundle(forUserId userId: String) throws -> (cacheKey: Data, encryptedBlob: Data)? {
        guard let cacheKey = try getData(forKey: "witness_cache_key_\(userId)"),
              let encryptedBlob = try getData(forKey: "witness_cache_blob_\(userId)") else {
            return nil
        }
        return (cacheKey: cacheKey, encryptedBlob: encryptedBlob)
    }

    func deleteCacheBundle(forUserId userId: String) throws {
        try delete(forKey: "witness_cache_key_\(userId)")
        try delete(forKey: "witness_cache_blob_\(userId)")
    }
}
