//! Tests for CryptoVault X25519 key management — task 1.2c.
//!
//! ## Test Rationale: 1.2c — X25519 key management + lifecycle safety
//!
//! **Spec requirements tested:**
//! - `generate_x25519_keypair()` → returns 32-byte X25519 public key
//!   → `test_generate_x25519_keypair_returns_32_byte_public_key`
//! - Two `generate_x25519_keypair()` calls produce different public keys (random keypairs)
//!   → `test_two_generates_produce_different_public_keys`
//! - `generate_x25519_keypair()` on uninitialized vault → VaultNotInitialized
//!   → `test_generate_x25519_on_uninitialized_vault`
//! - `clear()` zeroes all keys — subsequent `generate_x25519_keypair()` fails
//!   → `test_clear_zeroes_all_keys_x25519_fails_after`
//! - `clear()` zeroes video_key — subsequent `derive_chunk_key()` fails (cross-subtask 1.2b)
//!   → `test_clear_zeroes_video_key_derive_chunk_key_fails`
//!
//! **Cross-subtask lifecycle tests (seams between 1.2a/b/c):**
//! - Full init: recovery → video key → x25519 keypair → all succeed
//!   → `test_full_init_sequence_recovery_video_key_x25519`
//! - Logout/re-login: recovery → video key → clear → cache init → load video key → x25519
//!   → `test_logout_relogin_cycle`
//! - Re-init after clear: clear → cache init → vault fully operational again
//!   → `test_reinit_after_clear_fully_operational`
//! - Stale handles: generate video key → clear → stale wrapped key unusable
//!   → `test_stale_wrapped_key_unusable_after_clear`
//!
//! **Edge cases tested:**
//! - `generate_x25519_keypair()` after clear → VaultNotInitialized
//!   → `test_generate_x25519_after_clear`
//! - Generate x25519 twice → second replaces first (new public key)
//!   → `test_second_x25519_generate_replaces_first`
//! - X25519 generate does not affect video key operations (independent key slots)
//!   → `test_x25519_generate_does_not_affect_video_key`
//! - Video key operations do not affect X25519 public key (independent slots)
//!   → `test_video_key_operations_do_not_affect_x25519`
//! - X25519 public key is non-zero (valid Curve25519 point)
//!   → `test_x25519_public_key_is_nonzero`
//!
//! **Edge cases NOT tested (with justification):**
//! - X25519 Diffie-Hellman exchange: This is the sharing module's concern (task 2.x).
//!   The vault only stores the keypair and returns the public key. The actual key
//!   agreement is tested in the sharing module.
//! - Zeroize of old X25519 private key on replacement: Cannot observe memory state
//!   from test code. The spec says Zeroizing<> handles zeroing on Drop. Verified by
//!   code review, not functional test. The behavioral test (second generate replaces
//!   first) covers the observable contract.
//! - Concurrent access: UniFFI serializes access via Arc<Mutex>. Not vault logic's concern.
//! - Storage/persistence of X25519 keypair: Platform layer's responsibility. The vault
//!   is in-memory only.
//!
//! ## Expected Public API (additions for 1.2c)
//!
//! ```ignore
//! impl CryptoVault {
//!     // Existing from 1.2a:
//!     pub fn new() -> Self;
//!     pub fn is_initialized(&self) -> bool;
//!     pub fn initialize_from_recovery(&mut self, blob: Vec<u8>, recovery_code: &str) -> Result<CacheBundle>;
//!     pub fn initialize_from_cache(&mut self, cache_blob: Vec<u8>, cache_key: Vec<u8>) -> Result<()>;
//!     pub fn clear(&mut self);
//!
//!     // From 1.2b:
//!     pub fn generate_video_key(&mut self) -> Result<Vec<u8>>;
//!     pub fn load_video_key(&mut self, wrapped_key: Vec<u8>) -> Result<()>;
//!     pub fn derive_chunk_key(&self, video_id: &str, chunk_index: u32) -> Result<Vec<u8>>;
//!
//!     // New for 1.2c:
//!     pub fn generate_x25519_keypair(&mut self) -> Result<X25519KeypairResult>;  // returns X25519KeypairResult { wrapped_secret, public_key }
//!     // No get_x25519_private() — private key NEVER crosses FFI (D5, D24)
//! }
//! ```
//!
//! ## Key Constraints (D5, D24)
//!
//! - X25519 private key (`Zeroizing<StaticSecret>`) lives in vault, NEVER crosses FFI.
//! - Only the 32-byte public key is returned from `generate_x25519_keypair()`.
//! - `clear()` zeroes ALL key material: library_key, video_key, x25519_private.
//! - All key types use `Zeroizing` wrapper. On Drop: all material zeroed via `zeroize`.

use aes_gcm::{
    Aes256Gcm, Nonce,
    aead::{Aead, KeyInit},
};
use rand::RngCore;
use witness_core::WitnessError;
use witness_core::vault::CryptoVault;

// ---------------------------------------------------------------------------
// Test helpers — same pattern as vault_tests.rs / video_key_tests.rs.
// Duplicated to keep test files independent (each is a separate compilation unit).
// ---------------------------------------------------------------------------

/// Generate a random 32-byte key.
fn random_32_bytes() -> Vec<u8> {
    let mut key = vec![0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut key);
    key
}

/// Encrypt `plaintext` with `key_bytes` (32 bytes) using AES-256-GCM.
/// Returns wire format: nonce(12) || ciphertext || auth_tag(16).
fn encrypt_blob(plaintext: &[u8], key_bytes: &[u8]) -> Vec<u8> {
    assert_eq!(key_bytes.len(), 32, "Key must be 32 bytes");
    let cipher = Aes256Gcm::new_from_slice(key_bytes).expect("valid key length");

    let mut nonce_bytes = [0u8; 12];
    rand::rngs::OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);

    let ciphertext_with_tag = cipher.encrypt(nonce, plaintext).expect("encryption failed");

    let mut blob = Vec::with_capacity(12 + ciphertext_with_tag.len());
    blob.extend_from_slice(&nonce_bytes);
    blob.extend_from_slice(&ciphertext_with_tag);
    blob
}

/// Test fixture: recovery code, encrypted blob, and library key.
struct RecoveryFixture {
    /// The 32-byte library key (what's inside the encrypted blob).
    #[allow(dead_code)]
    library_key: Vec<u8>,
    /// The "recovery code" string the user would enter.
    recovery_code: String,
    /// The encrypted blob (server-held): recovery_key encrypts library_key.
    encrypted_blob: Vec<u8>,
    /// The raw 32-byte recovery key (decoded from recovery_code).
    #[allow(dead_code)]
    recovery_key: Vec<u8>,
}

/// Create a complete test fixture with a random library key and recovery code.
fn create_recovery_fixture() -> RecoveryFixture {
    let library_key = random_32_bytes();
    let recovery_key = random_32_bytes();
    let encrypted_blob = encrypt_blob(&library_key, &recovery_key);
    let recovery_code = witness_core::recovery::encode_recovery_code_from_bytes(
        &<[u8; 32]>::try_from(recovery_key.as_slice()).unwrap(),
    );

    RecoveryFixture {
        library_key,
        recovery_code,
        encrypted_blob,
        recovery_key,
    }
}

/// Initialize a vault from a recovery fixture. Returns the initialized vault.
/// Panics if initialization fails — this is a test setup helper, not a test.
fn initialized_vault(fixture: &RecoveryFixture) -> CryptoVault {
    let mut vault = CryptoVault::new();
    let _ = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("Test setup: vault initialization should succeed");
    vault
}

/// Initialize a vault from a recovery fixture. Returns (vault, CacheBundle).
/// Used by lifecycle tests that need to simulate cache re-init.
fn initialized_vault_with_bundle(
    fixture: &RecoveryFixture,
) -> (CryptoVault, witness_core::vault::CacheBundle) {
    let mut vault = CryptoVault::new();
    let bundle = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("Test setup: vault initialization should succeed");
    (vault, bundle)
}

// =====================================================================
// SPEC REQUIREMENT TESTS
// =====================================================================

/// Spec: generate_x25519_keypair() → returns 32-byte X25519 public key.
///
/// Traces to: Tech plan 1.2c test scenario 1.
/// X25519 public keys are always 32 bytes (Curve25519 compressed point).
/// The private key is stored inside the vault and is NOT returned.
#[test]
fn test_generate_x25519_keypair_returns_32_byte_public_key() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let result = vault.generate_x25519_keypair();
    assert!(
        result.is_ok(),
        "generate_x25519_keypair() on initialized vault should succeed, got: {:?}",
        result.err()
    );

    let public_key = result.unwrap().public_key;
    assert_eq!(
        public_key.len(),
        32,
        "X25519 public key must be exactly 32 bytes, got {}",
        public_key.len()
    );
}

/// Spec: Two generate_x25519_keypair() calls produce different public keys.
///
/// Traces to: Tech plan 1.2c test scenario 1 (randomness).
/// X25519 keypairs are generated from random private keys. Two calls
/// must produce different public keys (different random private keys →
/// different corresponding public keys). Collision probability is negligible
/// for 256-bit keys.
#[test]
fn test_two_generates_produce_different_public_keys() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let pub_key_1 = vault
        .generate_x25519_keypair()
        .expect("first generate should succeed")
        .public_key;
    let pub_key_2 = vault
        .generate_x25519_keypair()
        .expect("second generate should succeed")
        .public_key;

    assert_ne!(
        pub_key_1, pub_key_2,
        "Two generate_x25519_keypair() calls must produce different public keys \
         (random keypairs, not derived). If equal, the RNG may be broken."
    );
}

/// Spec: generate_x25519_keypair() on uninitialized vault → VaultNotInitialized.
///
/// Traces to: Tech plan 1.2c test scenario 3 (via spec requirement).
/// The vault requires a library key to be operational. Without initialization,
/// all key generation operations must fail.
#[test]
fn test_generate_x25519_on_uninitialized_vault() {
    let mut vault = CryptoVault::new();
    assert!(!vault.is_initialized());

    let result = vault.generate_x25519_keypair();

    assert!(
        result.is_err(),
        "generate_x25519_keypair on uninitialized vault should fail"
    );
    match result.unwrap_err() {
        WitnessError::VaultNotInitialized => {} // CORRECT — vault needs library_key first
        other => panic!(
            "generate_x25519_keypair on uninitialized vault must produce VaultNotInitialized, got: {other:?}"
        ),
    }
}

/// Spec: clear() zeroes all keys — subsequent generate_x25519_keypair() fails.
///
/// Traces to: Tech plan 1.2c test scenario 2.
/// clear() must zero library_key, video_key, AND x25519_private. After clear(),
/// the vault is uninitialized and all operations requiring key material must fail.
#[test]
fn test_clear_zeroes_all_keys_x25519_fails_after() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    // Generate an X25519 keypair — should work on initialized vault.
    let _pub_key = vault
        .generate_x25519_keypair()
        .expect("generate should succeed before clear")
        .public_key;

    // Clear the vault — zeroes ALL key material.
    vault.clear();
    assert!(
        !vault.is_initialized(),
        "Vault must not be initialized after clear()"
    );

    // generate_x25519_keypair must fail — vault is cleared.
    let result = vault.generate_x25519_keypair();
    assert!(
        result.is_err(),
        "generate_x25519_keypair after clear() must fail"
    );
    match result.unwrap_err() {
        WitnessError::VaultNotInitialized => {} // CORRECT
        other => panic!(
            "generate_x25519_keypair after clear must produce VaultNotInitialized, got: {other:?}"
        ),
    }
}

/// Spec: clear() zeroes video_key — subsequent derive_chunk_key() fails.
///
/// Cross-subtask with 1.2b. After clear(), video_key is gone along with
/// library_key and x25519_private. derive_chunk_key() requires both
/// library_key and video_key, so it must fail.
#[test]
fn test_clear_zeroes_video_key_derive_chunk_key_fails() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    // Generate a video key and verify chunk derivation works.
    let _wrapped = vault
        .generate_video_key()
        .expect("generate video key should succeed");
    let _chunk_key = vault
        .derive_chunk_key("test-video", 0)
        .expect("derive should succeed before clear");

    // Clear the vault.
    vault.clear();

    // derive_chunk_key must fail — both library_key and video_key are gone.
    let result = vault.derive_chunk_key("test-video", 0);
    assert!(result.is_err(), "derive_chunk_key after clear() must fail");
}

// =====================================================================
// CROSS-SUBTASK LIFECYCLE TESTS (1.2a/b/c seams)
// =====================================================================

/// Lifecycle: recovery → video key → x25519 keypair → all succeed.
///
/// Tests the full initialization sequence across all three subtasks (1.2a, 1.2b, 1.2c).
/// This is the happy path for a new user session:
/// 1. User enters recovery code (1.2a: initialize_from_recovery)
/// 2. App starts recording (1.2b: generate_video_key)
/// 3. App sets up contact sharing (1.2c: generate_x25519_keypair)
///
/// Traces to: Tech plan cross-subtask lifecycle test 1.
#[test]
fn test_full_init_sequence_recovery_video_key_x25519() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    // Step 1: Initialize from recovery (1.2a)
    let _cache_bundle = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("1.2a: initialize_from_recovery should succeed");
    assert!(
        vault.is_initialized(),
        "Vault must be initialized after recovery"
    );

    // Step 2: Generate video key (1.2b)
    let wrapped_video_key = vault
        .generate_video_key()
        .expect("1.2b: generate_video_key should succeed after recovery init");
    assert_eq!(
        wrapped_video_key.len(),
        60,
        "WrappedVideoKey must be 60 bytes"
    );

    // Step 3: Generate X25519 keypair (1.2c)
    let x25519_pub = vault
        .generate_x25519_keypair()
        .expect("1.2c: generate_x25519_keypair should succeed after full init")
        .public_key;
    assert_eq!(x25519_pub.len(), 32, "X25519 public key must be 32 bytes");

    // Verify all subsystems still work after the full sequence.
    let chunk_key = vault
        .derive_chunk_key("full-init-test", 0)
        .expect("derive_chunk_key should work after full init");
    assert_eq!(chunk_key.len(), 32, "Chunk key must be 32 bytes");
}

/// Lifecycle: recovery → video key → clear → cache init → load video key → x25519.
///
/// Tests the logout/re-login cycle across subtask boundaries:
/// 1. User sets up (recovery + video key)
/// 2. User signs out (clear)
/// 3. User signs back in (cache init)
/// 4. App restores video key (load from wrapped blob)
/// 5. App generates new X25519 keypair for contact sharing
///
/// Traces to: Tech plan cross-subtask lifecycle test 3.
#[test]
fn test_logout_relogin_cycle() {
    let fixture = create_recovery_fixture();

    // Phase 1: Initial setup
    let (mut vault, cache_bundle) = initialized_vault_with_bundle(&fixture);

    let wrapped_video_key = vault
        .generate_video_key()
        .expect("generate video key should succeed");

    let _x25519_pub_1 = vault
        .generate_x25519_keypair()
        .expect("first x25519 generate should succeed")
        .public_key;

    // Record a chunk key for later comparison.
    let chunk_key_before = vault
        .derive_chunk_key("logout-test", 0)
        .expect("derive before logout should succeed");

    // Phase 2: Logout (clear)
    vault.clear();
    assert!(!vault.is_initialized(), "Vault must be empty after clear");

    // Phase 3: Re-login from cache
    vault
        .initialize_from_cache(
            cache_bundle.encrypted_cache_blob.clone(),
            cache_bundle.cache_key.to_vec(),
        )
        .expect("cache init should succeed after clear");
    assert!(
        vault.is_initialized(),
        "Vault must be initialized after cache init"
    );

    // Phase 4: Restore video key
    vault
        .load_video_key(wrapped_video_key)
        .expect("load_video_key should succeed with same library_key");

    // Verify the restored video key produces the same chunk keys.
    let chunk_key_after = vault
        .derive_chunk_key("logout-test", 0)
        .expect("derive after re-login should succeed");
    assert_eq!(
        chunk_key_before, chunk_key_after,
        "Video key must be the same after logout/re-login cycle — \
         chunk keys should match"
    );

    // Phase 5: Generate new X25519 keypair (new session, new contact keys)
    let x25519_pub_2 = vault
        .generate_x25519_keypair()
        .expect("x25519 generate should succeed after re-login")
        .public_key;
    assert_eq!(x25519_pub_2.len(), 32, "X25519 public key must be 32 bytes");
}

/// Lifecycle: clear → cache init → vault fully operational again.
///
/// After clear(), the vault can be re-initialized from cache and all
/// operations work: video key generation, X25519 keypair generation,
/// chunk key derivation.
///
/// Traces to: Tech plan cross-subtask lifecycle test 4.
#[test]
fn test_reinit_after_clear_fully_operational() {
    let fixture = create_recovery_fixture();
    let (mut vault, cache_bundle) = initialized_vault_with_bundle(&fixture);

    // Clear the vault.
    vault.clear();
    assert!(!vault.is_initialized());

    // Re-initialize from cache.
    vault
        .initialize_from_cache(
            cache_bundle.encrypted_cache_blob.clone(),
            cache_bundle.cache_key.to_vec(),
        )
        .expect("cache init should succeed after clear");
    assert!(vault.is_initialized());

    // All operations should work:

    // 1.2b: video key generation
    let wrapped = vault
        .generate_video_key()
        .expect("generate_video_key should succeed after re-init");
    assert_eq!(wrapped.len(), 60);

    // 1.2b: chunk key derivation
    let chunk_key = vault
        .derive_chunk_key("reinit-test", 0)
        .expect("derive_chunk_key should succeed after re-init");
    assert_eq!(chunk_key.len(), 32);

    // 1.2c: X25519 keypair generation
    let x25519_pub = vault
        .generate_x25519_keypair()
        .expect("generate_x25519_keypair should succeed after re-init")
        .public_key;
    assert_eq!(x25519_pub.len(), 32);
}

/// Lifecycle: generate video key → clear → stale wrapped key unusable.
///
/// After clear(), the library_key is gone. A wrapped video key from the
/// previous session cannot be loaded because load_video_key requires the
/// library_key to decrypt it — and the vault is now uninitialized.
///
/// Even after re-initialization with a DIFFERENT library key, the wrapped
/// key from the old session should fail to load (encrypted with old library_key).
///
/// Traces to: Tech plan cross-subtask lifecycle test 5.
#[test]
fn test_stale_wrapped_key_unusable_after_clear() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    // Generate a video key and save the wrapped form.
    let wrapped_from_old_session = vault.generate_video_key().expect("generate should succeed");

    // Clear the vault.
    vault.clear();

    // Attempt to load the wrapped key on an uninitialized vault → must fail.
    let result = vault.load_video_key(wrapped_from_old_session.clone());
    assert!(
        result.is_err(),
        "load_video_key on uninitialized vault must fail"
    );
    match result.unwrap_err() {
        WitnessError::VaultNotInitialized => {} // CORRECT
        other => panic!(
            "load_video_key on cleared vault must produce VaultNotInitialized, got: {other:?}"
        ),
    }

    // Re-initialize with a DIFFERENT library key.
    let fixture2 = create_recovery_fixture();
    let _ = vault
        .initialize_from_recovery(fixture2.encrypted_blob.clone(), &fixture2.recovery_code)
        .expect("re-init with different library key should succeed");

    // Attempt to load the old session's wrapped key → must fail (wrong library_key).
    let result2 = vault.load_video_key(wrapped_from_old_session);
    assert!(
        result2.is_err(),
        "load_video_key with wrapped key from different library_key must fail"
    );
    match result2.unwrap_err() {
        WitnessError::CryptoError => {} // CORRECT — decryption fails, different key
        other => panic!(
            "Stale wrapped key with wrong library_key must produce CryptoError, got: {other:?}"
        ),
    }
}

// =====================================================================
// EDGE CASE TESTS
// =====================================================================

/// Edge case: generate_x25519_keypair() after clear → VaultNotInitialized.
///
/// Redundant with test_clear_zeroes_all_keys_x25519_fails_after but tests
/// the specific sequence: init → x25519 generate → clear → x25519 generate.
#[test]
fn test_generate_x25519_after_clear() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    // First generate succeeds.
    let _pub_key = vault
        .generate_x25519_keypair()
        .expect("generate should succeed on initialized vault")
        .public_key;

    // Clear.
    vault.clear();

    // Second generate fails.
    let result = vault.generate_x25519_keypair();
    assert!(
        result.is_err(),
        "generate_x25519_keypair after clear must fail"
    );
    match result.unwrap_err() {
        WitnessError::VaultNotInitialized => {} // CORRECT
        other => panic!(
            "generate_x25519_keypair after clear must produce VaultNotInitialized, got: {other:?}"
        ),
    }
}

/// Edge case: generate x25519 twice → second replaces first (new public key).
///
/// The vault should hold at most one X25519 keypair. A second generate replaces
/// the first, producing a different public key (different random private key).
///
/// NOTE: The spec says the vault stores the X25519 private key. It does not
/// explicitly say whether multiple keypairs can coexist. However, by analogy
/// with video_key (at most one), and because the sharing model (D22) is
/// "before-the-fact" (all contacts see all recordings with ONE keypair),
/// we expect at most one X25519 keypair at a time.
#[test]
fn test_second_x25519_generate_replaces_first() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let pub_key_1 = vault
        .generate_x25519_keypair()
        .expect("first generate should succeed")
        .public_key;

    let pub_key_2 = vault
        .generate_x25519_keypair()
        .expect("second generate should succeed")
        .public_key;

    // The two public keys must differ (different random keypairs).
    assert_ne!(
        pub_key_1, pub_key_2,
        "Second generate_x25519_keypair must produce a different public key \
         (new random keypair replaces the old one)"
    );

    // Both must be 32 bytes.
    assert_eq!(pub_key_1.len(), 32);
    assert_eq!(pub_key_2.len(), 32);
}

/// Edge case: X25519 generate does not affect video key operations (independent key slots).
///
/// The X25519 keypair and video key are independent. Generating an X25519 keypair
/// must not interfere with existing video key operations (generate, load, derive).
#[test]
fn test_x25519_generate_does_not_affect_video_key() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let video_id = "x25519-independence-test";
    let chunk_index: u32 = 0;

    // Generate a video key and derive a chunk key.
    let wrapped = vault
        .generate_video_key()
        .expect("generate video key should succeed");
    let chunk_key_before = vault
        .derive_chunk_key(video_id, chunk_index)
        .expect("derive before x25519 should succeed");

    // Generate an X25519 keypair — should NOT affect video key.
    let _x25519_pub = vault
        .generate_x25519_keypair()
        .expect("x25519 generate should succeed")
        .public_key;

    // Derive chunk key again — must be the same (video key unchanged).
    let chunk_key_after = vault
        .derive_chunk_key(video_id, chunk_index)
        .expect("derive after x25519 should succeed");

    assert_eq!(
        chunk_key_before, chunk_key_after,
        "X25519 keypair generation must not affect video key — \
         chunk keys should be identical before and after"
    );

    // Load the wrapped video key — must still work.
    vault
        .load_video_key(wrapped)
        .expect("load_video_key should succeed after x25519 generate");

    let chunk_key_after_load = vault
        .derive_chunk_key(video_id, chunk_index)
        .expect("derive after load should succeed");

    assert_eq!(
        chunk_key_before, chunk_key_after_load,
        "Video key round-trip must still work after X25519 keypair generation"
    );
}

/// Edge case: Video key operations do not affect X25519 public key.
///
/// Symmetric to the above: video key generate/load/replace must not change
/// the X25519 keypair.
///
/// NOTE: There is no API to retrieve the current X25519 public key without
/// generating a new one. So we verify indirectly: generate x25519, then do
/// video key ops, then generate x25519 again. The second x25519 should produce
/// a DIFFERENT key (it's a new random keypair), but the video key ops between
/// the two x25519 calls should not cause any errors.
///
/// The key point: video key operations must not corrupt or clear the X25519 state.
/// If they did, generate_x25519_keypair after video ops would fail.
#[test]
fn test_video_key_operations_do_not_affect_x25519() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    // Generate X25519 keypair first.
    let _x25519_pub_1 = vault
        .generate_x25519_keypair()
        .expect("first x25519 generate should succeed")
        .public_key;

    // Do video key operations.
    let wrapped_1 = vault
        .generate_video_key()
        .expect("generate video key 1 should succeed");
    let _chunk = vault
        .derive_chunk_key("test-video", 0)
        .expect("derive should succeed");
    let wrapped_2 = vault
        .generate_video_key()
        .expect("generate video key 2 should succeed (replaces 1)");
    vault
        .load_video_key(wrapped_1.clone())
        .expect("load video key should succeed");
    let _wrapped_3 = vault
        .generate_video_key()
        .expect("generate video key 3 should succeed");

    // Generate X25519 keypair again — must succeed (video ops didn't break x25519 state).
    let x25519_pub_2 = vault
        .generate_x25519_keypair()
        .expect(
            "x25519 generate after video ops should succeed — \
                 video key operations must not corrupt X25519 state",
        )
        .public_key;
    assert_eq!(
        x25519_pub_2.len(),
        32,
        "X25519 public key must still be 32 bytes after video key operations"
    );
}

/// Edge case: X25519 public key is non-zero (valid Curve25519 point).
///
/// An all-zero public key would indicate a degenerate keypair (private key = 0
/// maps to the identity point). While X25519 clamping prevents the absolute worst
/// cases, an all-zero output would be a sign of a broken key generation.
#[test]
fn test_x25519_public_key_is_nonzero() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    // Generate multiple keypairs and verify none are all-zero.
    for i in 0..10 {
        let pub_key = vault
            .generate_x25519_keypair()
            .unwrap_or_else(|e| panic!("generate {i} should succeed, got: {e:?}"))
            .public_key;

        assert!(
            pub_key.iter().any(|&b| b != 0),
            "X25519 public key must not be all zeros (degenerate keypair). \
             Generation {i} produced an all-zero key."
        );
    }
}

/// Multiple full lifecycle cycles work correctly.
///
/// Exercise the vault through multiple init → use → clear cycles to verify
/// no state leaks between sessions.
#[test]
fn test_multiple_lifecycle_cycles() {
    let fixture = create_recovery_fixture();
    let (mut vault, cache_bundle) = initialized_vault_with_bundle(&fixture);

    for cycle in 0..3 {
        // Generate all key types.
        let wrapped = vault
            .generate_video_key()
            .unwrap_or_else(|e| panic!("cycle {cycle}: generate video key failed: {e:?}"));
        let _x25519_pub = vault
            .generate_x25519_keypair()
            .unwrap_or_else(|e| panic!("cycle {cycle}: generate x25519 failed: {e:?}"))
            .public_key;
        let _chunk = vault
            .derive_chunk_key(&format!("cycle-{cycle}-video"), 0)
            .unwrap_or_else(|e| panic!("cycle {cycle}: derive chunk key failed: {e:?}"));

        // Clear.
        vault.clear();
        assert!(
            !vault.is_initialized(),
            "cycle {cycle}: vault must be uninitialized after clear"
        );

        // All operations must fail after clear.
        assert!(
            vault.generate_video_key().is_err(),
            "cycle {cycle}: generate video key after clear must fail"
        );
        assert!(
            vault.generate_x25519_keypair().is_err(),
            "cycle {cycle}: generate x25519 after clear must fail"
        );
        assert!(
            vault.derive_chunk_key("test", 0).is_err(),
            "cycle {cycle}: derive chunk key after clear must fail"
        );

        // Re-initialize from cache.
        vault
            .initialize_from_cache(
                cache_bundle.encrypted_cache_blob.clone(),
                cache_bundle.cache_key.to_vec(),
            )
            .unwrap_or_else(|e| panic!("cycle {cycle}: cache init failed: {e:?}"));
        assert!(
            vault.is_initialized(),
            "cycle {cycle}: vault must be initialized after cache init"
        );
    }
}

/// X25519 generate before video key generate — order should not matter.
///
/// The spec does not prescribe an ordering between X25519 and video key
/// operations. Both should work independently after vault initialization.
#[test]
fn test_x25519_before_video_key_works() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    // X25519 first.
    let x25519_pub = vault
        .generate_x25519_keypair()
        .expect("x25519 generate should succeed before video key")
        .public_key;
    assert_eq!(x25519_pub.len(), 32);

    // Video key second.
    let wrapped = vault
        .generate_video_key()
        .expect("generate video key should succeed after x25519");
    assert_eq!(wrapped.len(), 60);

    // Chunk derivation.
    let chunk = vault
        .derive_chunk_key("order-test", 0)
        .expect("derive should succeed");
    assert_eq!(chunk.len(), 32);
}
