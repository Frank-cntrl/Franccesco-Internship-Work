//! Tests for CryptoVault — task 1.2a: Vault struct + library key bootstrap.
//!
//! ## Test Rationale: 1.2a — Vault struct + library key bootstrap
//!
//! **Spec requirements tested:**
//! - `initialize_from_recovery(blob, code)` with correct code -> vault initialized, returns CacheBundle
//!   -> `test_initialize_from_recovery_correct_code`
//! - `initialize_from_recovery(blob, wrong_code)` -> error, vault remains empty
//!   -> `test_initialize_from_recovery_wrong_code`
//! - `initialize_from_cache(cache_blob, cache_key)` with correct cache_key -> vault initialized
//!   -> `test_initialize_from_cache_correct_key`
//! - `initialize_from_cache(cache_blob, wrong_key)` -> error, vault remains empty
//!   -> `test_initialize_from_cache_wrong_key`
//! - `initialize_from_recovery()` twice -> error (VaultAlreadyInitialized)
//!   -> `test_double_initialize_from_recovery_errors`
//! - `clear()` -> subsequent `is_initialized()` returns false
//!   -> `test_clear_resets_vault`
//!
//! **Edge cases tested:**
//! - Empty blob -> CryptoError (not panic)
//!   -> `test_empty_blob_returns_crypto_error`
//! - Truncated blob (less than 12+16 bytes for nonce+tag) -> CryptoError
//!   -> `test_truncated_blob_returns_crypto_error`
//! - Cache bundle round-trip: recovery -> get CacheBundle -> clear -> cache init -> operational
//!   -> `test_cache_bundle_round_trip`
//! - clear() then initialize_from_cache -> works (vault reusable after clear)
//!   -> `test_vault_reusable_after_clear_via_cache`
//! - Wrong key -> CryptoError (not a different error type -- decryption oracle prevention)
//!   -> `test_wrong_recovery_code_is_crypto_error_not_other` + `test_wrong_cache_key_is_crypto_error_not_other`
//! - Corrupted ciphertext -> CryptoError
//!   -> `test_corrupted_ciphertext_returns_crypto_error`
//! - Correct recovery code with blob from different library key -> CryptoError
//!   -> `test_recovery_code_with_wrong_blob_is_crypto_error`
//! - Double init via initialize_from_cache -> VaultAlreadyInitialized
//!   -> `test_double_initialize_from_cache_errors`
//! - Initialize from cache then recovery -> VaultAlreadyInitialized
//!   -> `test_initialize_cache_then_recovery_errors`
//! - Initialize from recovery then cache -> VaultAlreadyInitialized
//!   -> `test_initialize_recovery_then_cache_errors`
//!
//! **Edge cases NOT tested (with justification):**
//! - Recovery code check-digit validation: Tested in recovery module (task 1.4),
//!   not vault's responsibility. Vault receives already-decoded bytes.
//! - Storage-full during CacheBundle return: CacheBundle is returned in memory,
//!   storage persistence is the platform's responsibility.
//! - Concurrent access to vault: UniFFI objects are held behind Arc<Mutex> or similar
//!   by the generated bindings. Concurrency safety is a UniFFI concern, not vault logic.
//! - App backgrounded/foregrounded: Vault is an in-memory struct. Lifecycle management
//!   is the platform layer's responsibility (task 2.3).
//!
//! ## Expected Public API
//!
//! The SWE agent should implement CryptoVault with (at minimum) these signatures:
//!
//! ```ignore
//! pub struct CryptoVault { /* fields private */ }
//! pub struct CacheBundle {
//!     pub encrypted_cache_blob: Vec<u8>,
//!     pub cache_key: Vec<u8>,
//! }
//!
//! impl CryptoVault {
//!     pub fn new() -> Self;
//!     pub fn is_initialized(&self) -> bool;
//!     pub fn initialize_from_recovery(
//!         &mut self,
//!         blob: Vec<u8>,
//!         recovery_code: &str,
//!     ) -> Result<CacheBundle>;
//!     pub fn initialize_from_cache(
//!         &mut self,
//!         cache_blob: Vec<u8>,
//!         cache_key: Vec<u8>,
//!     ) -> Result<()>;
//!     pub fn clear(&mut self);
//! }
//! ```
//!
//! The `blob` parameter to `initialize_from_recovery` is the recovery-code-encrypted
//! library key blob from the server, in wire format: nonce(12) || ciphertext || auth_tag(16).
//!
//! The recovery code is a string (Crockford Base32, 52+1 chars) that gets decoded to
//! 32 bytes and used as the AES-256-GCM decryption key. How the decoding happens
//! (inline or via recovery module) is an implementation detail -- tests only care that
//! the correct string decrypts and the wrong string doesn't.
//!
//! CacheBundle.cache_key is a random 32-byte key generated inside Rust.
//! CacheBundle.encrypted_cache_blob is the library key encrypted with that cache_key
//! in the same wire format: nonce(12) || ciphertext || auth_tag(16).

use aes_gcm::{
    Aes256Gcm, Nonce,
    aead::{Aead, KeyInit},
};
use rand::RngCore;
use witness_core::WitnessError;
use witness_core::vault::{CacheBundle, CryptoVault};

// ---------------------------------------------------------------------------
// Test helpers: create known-good encrypted blobs for testing.
//
// These use the SAME crypto primitives (AES-256-GCM) and wire format
// (nonce(12) || ciphertext || auth_tag(16)) that the spec mandates.
// This is testing the contract, not leaking implementation details.
// ---------------------------------------------------------------------------

/// Generate a random 32-byte key.
fn random_32_bytes() -> Vec<u8> {
    let mut key = vec![0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut key);
    key
}

/// Encrypt `plaintext` with `key_bytes` (32 bytes) using AES-256-GCM.
/// Returns wire format: nonce(12) || ciphertext || auth_tag(16).
///
/// This simulates what the server holds (a recovery-code-encrypted library key blob)
/// or what Rust returns in CacheBundle (a cache-key-encrypted library key blob).
fn encrypt_blob(plaintext: &[u8], key_bytes: &[u8]) -> Vec<u8> {
    assert_eq!(key_bytes.len(), 32, "Key must be 32 bytes");
    let cipher = Aes256Gcm::new_from_slice(key_bytes).expect("valid key length");

    let mut nonce_bytes = [0u8; 12];
    rand::rngs::OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);

    let ciphertext_with_tag = cipher.encrypt(nonce, plaintext).expect("encryption failed");

    // Wire format: nonce(12) || ciphertext || auth_tag(16)
    let mut blob = Vec::with_capacity(12 + ciphertext_with_tag.len());
    blob.extend_from_slice(&nonce_bytes);
    blob.extend_from_slice(&ciphertext_with_tag);
    blob
}

/// A test fixture: recovery code (Crockford Base32), encrypted blob, and keys.
struct RecoveryFixture {
    /// The 32-byte library key (what's inside the encrypted blob).
    library_key: Vec<u8>,
    /// The "recovery code" string the user would enter.
    recovery_code: String,
    /// The encrypted blob (server-held): recovery_key encrypts library_key.
    encrypted_blob: Vec<u8>,
    /// The raw 32-byte recovery key (decoded from recovery_code).
    recovery_key: Vec<u8>,
}

/// Create a complete test fixture with a random library key and recovery code.
///
/// The recovery code is Crockford Base32 encoded (52 data chars + 1 check digit).
/// The encrypted blob is the library key encrypted with the raw recovery key bytes.
fn create_recovery_fixture() -> RecoveryFixture {
    let library_key = random_32_bytes();
    let recovery_key = random_32_bytes();

    let encrypted_blob = encrypt_blob(&library_key, &recovery_key);

    let rk_array: [u8; 32] = recovery_key.as_slice().try_into().unwrap();
    let recovery_code = witness_core::recovery::encode_recovery_code_from_bytes(&rk_array);

    RecoveryFixture {
        library_key,
        recovery_code,
        encrypted_blob,
        recovery_key,
    }
}

// =====================================================================
// SPEC REQUIREMENT TESTS
// =====================================================================

/// Spec: initialize_from_recovery(blob, correct_code) -> vault initialized, returns CacheBundle.
///
/// Traces to: Tech plan 1.2a test scenario 1.
/// Traces to: Bootstrap research "First login" flow steps 1-5.
#[test]
fn test_initialize_from_recovery_correct_code() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    assert!(!vault.is_initialized(), "Vault should start uninitialized");

    let result =
        vault.initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code);

    assert!(
        result.is_ok(),
        "initialize_from_recovery with correct code should succeed"
    );
    assert!(
        vault.is_initialized(),
        "Vault should be initialized after successful recovery"
    );

    let cache_bundle = result.unwrap();

    // CacheBundle must have non-empty fields
    assert!(
        !cache_bundle.encrypted_cache_blob.is_empty(),
        "CacheBundle.encrypted_cache_blob must not be empty"
    );
    assert!(
        !cache_bundle.cache_key.is_empty(),
        "CacheBundle.cache_key must not be empty"
    );

    // Cache key must be 32 bytes (256-bit AES key)
    assert_eq!(
        cache_bundle.cache_key.len(),
        32,
        "CacheBundle.cache_key must be 32 bytes, got {}",
        cache_bundle.cache_key.len()
    );

    // Encrypted cache blob must be at least nonce(12) + tag(16) + 32 bytes ciphertext
    // Minimum: 12 + 32 + 16 = 60 bytes for a 32-byte library key
    assert!(
        cache_bundle.encrypted_cache_blob.len() >= 12 + 32 + 16,
        "CacheBundle.encrypted_cache_blob too small: {} bytes (minimum 60 for 32-byte key)",
        cache_bundle.encrypted_cache_blob.len()
    );
}

/// Spec: initialize_from_recovery(blob, wrong_code) -> error, vault remains empty, no CacheBundle.
///
/// Traces to: Tech plan 1.2a test scenario 2.
/// Security: Wrong recovery code must not initialize vault or leak any information.
#[test]
fn test_initialize_from_recovery_wrong_code() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    // Use a different key as the "wrong" recovery code (valid format, wrong bytes)
    let wrong_key = random_32_bytes();
    let wrong_rk: [u8; 32] = wrong_key.as_slice().try_into().unwrap();
    let wrong_code = witness_core::recovery::encode_recovery_code_from_bytes(&wrong_rk);
    assert_ne!(
        wrong_code, fixture.recovery_code,
        "Test setup: codes must differ"
    );

    let result = vault.initialize_from_recovery(fixture.encrypted_blob.clone(), &wrong_code);

    assert!(
        result.is_err(),
        "initialize_from_recovery with wrong code should fail"
    );
    assert!(
        !vault.is_initialized(),
        "Vault must remain uninitialized after failed recovery"
    );
}

/// Spec: initialize_from_cache(cache_blob, cache_key) with correct cache_key -> vault initialized.
///
/// Traces to: Tech plan 1.2a test scenario 3.
/// Traces to: Bootstrap research "Subsequent launches" flow.
#[test]
fn test_initialize_from_cache_correct_key() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    // First: initialize from recovery to get a CacheBundle
    let cache_bundle = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("recovery init should succeed");

    // Clear the vault (simulating app restart)
    vault.clear();
    assert!(
        !vault.is_initialized(),
        "Vault should be uninitialized after clear"
    );

    // Re-initialize from cache
    let result = vault.initialize_from_cache(
        cache_bundle.encrypted_cache_blob.clone(),
        cache_bundle.cache_key.to_vec(),
    );

    assert!(
        result.is_ok(),
        "initialize_from_cache with correct key should succeed"
    );
    assert!(
        vault.is_initialized(),
        "Vault should be initialized after cache restore"
    );
}

/// Spec: initialize_from_cache(cache_blob, wrong_key) -> error, vault remains empty.
///
/// Traces to: Tech plan 1.2a test scenario 4.
/// Security: Wrong cache key must not initialize vault.
#[test]
fn test_initialize_from_cache_wrong_key() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    // First: initialize from recovery to get a CacheBundle
    let cache_bundle = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("recovery init should succeed");

    // Clear the vault
    vault.clear();

    // Try to re-initialize with wrong cache key
    let wrong_cache_key = random_32_bytes();
    assert_ne!(
        wrong_cache_key, cache_bundle.cache_key,
        "Test setup: cache keys must differ"
    );

    let result =
        vault.initialize_from_cache(cache_bundle.encrypted_cache_blob.clone(), wrong_cache_key);

    assert!(
        result.is_err(),
        "initialize_from_cache with wrong key should fail"
    );
    assert!(
        !vault.is_initialized(),
        "Vault must remain uninitialized after failed cache restore"
    );
}

/// Spec: initialize_from_recovery() twice -> error (VaultAlreadyInitialized).
///
/// Traces to: Tech plan 1.2a test scenario 5.
/// Security: Prevents overwriting an active vault's library key.
#[test]
fn test_double_initialize_from_recovery_errors() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    // First init succeeds
    let _ = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("first recovery init should succeed");

    // Second init with same args should fail
    let result =
        vault.initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code);

    assert!(
        result.is_err(),
        "Double initialize_from_recovery should fail"
    );

    // Must be VaultAlreadyInitialized, not CryptoError
    match result.unwrap_err() {
        WitnessError::VaultAlreadyInitialized => {} // expected
        other => panic!("Expected VaultAlreadyInitialized, got: {other:?}"),
    }

    // Vault should still be initialized (first init intact)
    assert!(
        vault.is_initialized(),
        "Vault should remain initialized after rejected double-init"
    );
}

/// Spec: clear() -> subsequent is_initialized() returns false.
///
/// Traces to: Tech plan 1.2a test scenario 6.
#[test]
fn test_clear_resets_vault() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("recovery init should succeed");
    assert!(vault.is_initialized(), "Vault should be initialized");

    vault.clear();
    assert!(
        !vault.is_initialized(),
        "Vault should be uninitialized after clear()"
    );
}

// =====================================================================
// EDGE CASE TESTS
// =====================================================================

/// Edge case: empty blob -> CryptoError (not panic).
///
/// An empty blob could come from a server bug or corrupted download.
/// Must fail gracefully, not crash the app.
#[test]
fn test_empty_blob_returns_crypto_error() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    let result = vault.initialize_from_recovery(Vec::new(), &fixture.recovery_code);

    assert!(result.is_err(), "Empty blob should return error");
    match result.unwrap_err() {
        WitnessError::CryptoError => {} // expected -- could also be InvalidInput, both acceptable
        WitnessError::InvalidInput(_) => {} // also acceptable for malformed input
        other => panic!("Expected CryptoError or InvalidInput for empty blob, got: {other:?}"),
    }
    assert!(
        !vault.is_initialized(),
        "Vault must remain uninitialized after empty blob"
    );
}

/// Edge case: truncated blob (less than 12+16 bytes for nonce+tag) -> CryptoError.
///
/// A truncated blob could come from a partial download or storage corruption.
#[test]
fn test_truncated_blob_returns_crypto_error() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    // A blob with only 20 bytes -- less than nonce(12) + tag(16) = 28 minimum
    let truncated_blob = vec![0u8; 20];

    let result = vault.initialize_from_recovery(truncated_blob, &fixture.recovery_code);

    assert!(result.is_err(), "Truncated blob should return error");
    match result.unwrap_err() {
        WitnessError::CryptoError => {}     // expected
        WitnessError::InvalidInput(_) => {} // also acceptable for obviously-malformed input
        other => panic!("Expected CryptoError or InvalidInput for truncated blob, got: {other:?}"),
    }
    assert!(
        !vault.is_initialized(),
        "Vault must remain uninitialized after truncated blob"
    );
}

/// Edge case: cache bundle round-trip.
/// recovery -> get CacheBundle -> clear -> initialize_from_cache with that CacheBundle -> operational.
///
/// This tests the full lifecycle that platforms will use:
/// 1. User enters recovery code (once)
/// 2. App gets CacheBundle, stores it
/// 3. App restarts, uses CacheBundle to restore vault
#[test]
fn test_cache_bundle_round_trip() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    // Step 1: Recovery init
    let cache_bundle = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("recovery init should succeed");

    assert!(
        vault.is_initialized(),
        "Vault should be initialized after recovery"
    );

    // Step 2: Clear (simulates app restart/kill)
    vault.clear();
    assert!(
        !vault.is_initialized(),
        "Vault should be uninitialized after clear"
    );

    // Step 3: Cache init (simulates subsequent launch)
    vault
        .initialize_from_cache(
            cache_bundle.encrypted_cache_blob.clone(),
            cache_bundle.cache_key.to_vec(),
        )
        .expect("cache init with valid CacheBundle should succeed");

    assert!(
        vault.is_initialized(),
        "Vault should be initialized after cache restore"
    );
}

/// Edge case: clear() then initialize_from_cache -> works (vault reusable after clear).
///
/// Ensures the vault doesn't enter an unusable state after clear().
#[test]
fn test_vault_reusable_after_clear_via_cache() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    // Initialize, get cache bundle, clear
    let cache_bundle = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("recovery init should succeed");
    vault.clear();

    // Re-initialize from cache
    vault
        .initialize_from_cache(
            cache_bundle.encrypted_cache_blob.clone(),
            cache_bundle.cache_key.to_vec(),
        )
        .expect("should be able to init from cache after clear");

    assert!(
        vault.is_initialized(),
        "Vault should be initialized after cache restore"
    );

    // Clear again and re-initialize again -- multiple cycles should work
    vault.clear();
    assert!(!vault.is_initialized());

    vault
        .initialize_from_cache(
            cache_bundle.encrypted_cache_blob.clone(),
            cache_bundle.cache_key.to_vec(),
        )
        .expect("should be able to init from cache a second time after clear");
    assert!(vault.is_initialized());
}

// =====================================================================
// CRYPTO-SPECIFIC EDGE CASES
// =====================================================================

/// Crypto edge case: wrong recovery code -> CryptoError specifically.
/// NOT VaultNotInitialized, NOT InvalidRecoveryCode, NOT InternalError.
///
/// Security invariant: all crypto failures map to CryptoError to prevent
/// decryption oracle attacks (error.rs security invariant).
#[test]
fn test_wrong_recovery_code_is_crypto_error_not_other() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    // Create a valid-format but WRONG recovery code (different key bytes).
    let wrong_key = random_32_bytes();
    let wrong_rk: [u8; 32] = wrong_key.as_slice().try_into().unwrap();
    let wrong_code = witness_core::recovery::encode_recovery_code_from_bytes(&wrong_rk);

    let result = vault.initialize_from_recovery(fixture.encrypted_blob.clone(), &wrong_code);

    match result.unwrap_err() {
        WitnessError::CryptoError => {} // CORRECT -- crypto failure
        other => panic!(
            "Wrong recovery code must produce CryptoError (decryption oracle prevention), got: {other:?}"
        ),
    }
}

/// Crypto edge case: wrong cache key -> CryptoError specifically.
///
/// Same decryption oracle prevention as recovery code.
#[test]
fn test_wrong_cache_key_is_crypto_error_not_other() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    let cache_bundle = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("recovery init should succeed");
    vault.clear();

    let wrong_cache_key = random_32_bytes();
    let result =
        vault.initialize_from_cache(cache_bundle.encrypted_cache_blob.clone(), wrong_cache_key);

    match result.unwrap_err() {
        WitnessError::CryptoError => {} // CORRECT
        other => panic!(
            "Wrong cache key must produce CryptoError (decryption oracle prevention), got: {other:?}"
        ),
    }
}

/// Crypto edge case: corrupted ciphertext -> CryptoError.
///
/// AES-GCM authentication tag should detect tampering.
#[test]
fn test_corrupted_ciphertext_returns_crypto_error() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    // Corrupt one byte in the ciphertext portion (after the 12-byte nonce)
    let mut corrupted_blob = fixture.encrypted_blob.clone();
    if corrupted_blob.len() > 12 {
        corrupted_blob[12] ^= 0xFF; // flip bits in the first ciphertext byte
    }

    let result = vault.initialize_from_recovery(corrupted_blob, &fixture.recovery_code);

    assert!(result.is_err(), "Corrupted ciphertext should fail");
    match result.unwrap_err() {
        WitnessError::CryptoError => {} // CORRECT
        other => panic!("Corrupted ciphertext must produce CryptoError, got: {other:?}"),
    }
    assert!(
        !vault.is_initialized(),
        "Vault must remain uninitialized after corrupted blob"
    );
}

/// Crypto edge case: correct recovery code with blob encrypted under a different key.
///
/// This simulates a server returning the wrong user's blob, or a man-in-the-middle
/// substituting a blob. Must fail with CryptoError.
#[test]
fn test_recovery_code_with_wrong_blob_is_crypto_error() {
    let fixture1 = create_recovery_fixture();
    let fixture2 = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    // Use fixture1's recovery code but fixture2's blob
    let result =
        vault.initialize_from_recovery(fixture2.encrypted_blob.clone(), &fixture1.recovery_code);

    assert!(result.is_err(), "Mismatched blob/code should fail");
    match result.unwrap_err() {
        WitnessError::CryptoError => {} // CORRECT
        other => panic!("Mismatched blob/code must produce CryptoError, got: {other:?}"),
    }
    assert!(
        !vault.is_initialized(),
        "Vault must remain uninitialized after mismatched blob"
    );
}

/// Edge case: double initialize via initialize_from_cache should also error.
///
/// Same protection as double recovery init -- can't overwrite an active vault.
#[test]
fn test_double_initialize_from_cache_errors() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    let cache_bundle = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("recovery init should succeed");
    vault.clear();

    // First cache init succeeds
    vault
        .initialize_from_cache(
            cache_bundle.encrypted_cache_blob.clone(),
            cache_bundle.cache_key.to_vec(),
        )
        .expect("first cache init should succeed");

    // Second cache init should fail
    let result = vault.initialize_from_cache(
        cache_bundle.encrypted_cache_blob.clone(),
        cache_bundle.cache_key.to_vec(),
    );

    assert!(result.is_err(), "Double initialize_from_cache should fail");
    match result.unwrap_err() {
        WitnessError::VaultAlreadyInitialized => {} // expected
        other => panic!("Expected VaultAlreadyInitialized, got: {other:?}"),
    }
    assert!(
        vault.is_initialized(),
        "Vault should remain initialized after rejected double-init"
    );
}

/// Edge case: initialize via cache then attempt recovery -> VaultAlreadyInitialized.
///
/// Regardless of init path, once initialized, all init attempts must fail.
#[test]
fn test_initialize_cache_then_recovery_errors() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    let cache_bundle = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("recovery init should succeed");
    vault.clear();

    // Init from cache
    vault
        .initialize_from_cache(
            cache_bundle.encrypted_cache_blob.clone(),
            cache_bundle.cache_key.to_vec(),
        )
        .expect("cache init should succeed");

    // Attempt recovery init on already-initialized vault
    let result =
        vault.initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code);

    assert!(result.is_err());
    match result.unwrap_err() {
        WitnessError::VaultAlreadyInitialized => {}
        other => panic!("Expected VaultAlreadyInitialized, got: {other:?}"),
    }
}

/// Edge case: initialize via recovery then attempt cache -> VaultAlreadyInitialized.
#[test]
fn test_initialize_recovery_then_cache_errors() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    let cache_bundle = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("recovery init should succeed");

    // Attempt cache init on already-initialized vault
    let result = vault.initialize_from_cache(
        cache_bundle.encrypted_cache_blob.clone(),
        cache_bundle.cache_key.to_vec(),
    );

    assert!(result.is_err());
    match result.unwrap_err() {
        WitnessError::VaultAlreadyInitialized => {}
        other => panic!("Expected VaultAlreadyInitialized, got: {other:?}"),
    }
}

/// Edge case: empty cache key (0 bytes) -> error (not panic).
#[test]
fn test_empty_cache_key_returns_error() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    let cache_bundle = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("recovery init should succeed");
    vault.clear();

    let result = vault.initialize_from_cache(
        cache_bundle.encrypted_cache_blob.clone(),
        Vec::new(), // empty key
    );

    assert!(result.is_err(), "Empty cache key should fail");
    assert!(
        !vault.is_initialized(),
        "Vault must remain uninitialized after empty key"
    );
}

/// Edge case: cache key of wrong length (not 32 bytes) -> error (not panic).
#[test]
fn test_wrong_length_cache_key_returns_error() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    let cache_bundle = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("recovery init should succeed");
    vault.clear();

    let result = vault.initialize_from_cache(
        cache_bundle.encrypted_cache_blob.clone(),
        vec![0u8; 16], // 16 bytes, not 32
    );

    assert!(result.is_err(), "Wrong-length cache key should fail");
    assert!(!vault.is_initialized());
}

/// Edge case: empty cache blob -> error (not panic).
#[test]
fn test_empty_cache_blob_returns_error() {
    let mut vault = CryptoVault::new();

    let result = vault.initialize_from_cache(Vec::new(), random_32_bytes());

    assert!(result.is_err(), "Empty cache blob should fail");
    assert!(!vault.is_initialized());
}

/// Edge case: new CryptoVault is not initialized.
#[test]
fn test_new_vault_is_not_initialized() {
    let vault = CryptoVault::new();
    assert!(
        !vault.is_initialized(),
        "A new vault must not be initialized"
    );
}

/// Edge case: clear() on an uninitialized vault does not panic.
#[test]
fn test_clear_on_uninitialized_vault_does_not_panic() {
    let mut vault = CryptoVault::new();
    vault.clear(); // Should not panic
    assert!(!vault.is_initialized());
}

/// Each call to initialize_from_recovery should produce a DIFFERENT CacheBundle.
///
/// This ensures the cache key is randomly generated each time, not deterministic.
/// Two different vaults initialized with the same recovery data should get different
/// cache keys (and therefore different encrypted cache blobs).
#[test]
fn test_cache_bundles_are_unique_per_initialization() {
    let fixture = create_recovery_fixture();

    // First vault
    let mut vault1 = CryptoVault::new();
    let bundle1 = vault1
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("first init should succeed");

    // Second vault with same recovery data
    let mut vault2 = CryptoVault::new();
    let bundle2 = vault2
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("second init should succeed");

    // Cache keys must differ (random generation)
    assert_ne!(
        bundle1.cache_key, bundle2.cache_key,
        "Each initialization must produce a unique random cache key"
    );

    // Encrypted cache blobs must also differ (different key + different nonce)
    assert_ne!(
        bundle1.encrypted_cache_blob, bundle2.encrypted_cache_blob,
        "Each initialization must produce a unique encrypted cache blob"
    );
}

/// Corrupted auth tag in blob -> CryptoError.
///
/// Specifically corrupt the last 16 bytes (auth tag) to verify AES-GCM
/// authentication detects it.
#[test]
fn test_corrupted_auth_tag_returns_crypto_error() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    let mut corrupted_blob = fixture.encrypted_blob.clone();
    let len = corrupted_blob.len();
    // Flip bits in the last byte (part of the auth tag)
    if len > 0 {
        corrupted_blob[len - 1] ^= 0xFF;
    }

    let result = vault.initialize_from_recovery(corrupted_blob, &fixture.recovery_code);

    assert!(result.is_err(), "Corrupted auth tag should fail");
    match result.unwrap_err() {
        WitnessError::CryptoError => {} // CORRECT
        other => panic!("Corrupted auth tag must produce CryptoError, got: {other:?}"),
    }
}

/// Corrupted nonce in blob -> CryptoError.
///
/// Changing the nonce means decryption will use the wrong nonce, causing
/// AES-GCM to fail authentication.
#[test]
fn test_corrupted_nonce_returns_crypto_error() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    let mut corrupted_blob = fixture.encrypted_blob.clone();
    // Flip bits in the first byte (part of the nonce)
    corrupted_blob[0] ^= 0xFF;

    let result = vault.initialize_from_recovery(corrupted_blob, &fixture.recovery_code);

    assert!(result.is_err(), "Corrupted nonce should fail");
    match result.unwrap_err() {
        WitnessError::CryptoError => {} // CORRECT
        other => panic!("Corrupted nonce must produce CryptoError, got: {other:?}"),
    }
}
