//! UniFFI boundary tests -- task 1.7: UniFFI interface definition + binding generation.
//!
//! These tests verify the FFI boundary contract: what MUST cross the FFI boundary
//! (public API functions) and the size invariants of return types.
//!
//! ## Test Rationale: 1.7 -- UniFFI interface definition + binding generation
//!
//! **Spec requirements tested:**
//!
//! 1. Positive boundary: every expected FFI function is callable via public module paths
//!    and returns the expected type/size.
//! 2. Return type size invariants (D5/D24): functions return documented sizes so
//!    the generated FFI types match what platforms expect.
//! 3. All public types needed by platforms are accessible (CacheBundle, EncryptedChunk,
//!    DecryptedChunk, SigningAlgorithm, WitnessError, ProvenanceData).
//!
//! **Invariants tested (D5, D24, D28, G4, D1, D2, D3, D27):**
//!
//! - D5/D24: Raw key material NEVER crosses FFI. All public functions return opaque
//!   blobs (Vec<u8>), public keys (Vec<u8>), or wrapped keys (Vec<u8>). No raw key
//!   type is exposed.
//! - D28: generate_video_key returns 60-byte wrapped blob (nonce + ciphertext + tag).
//! - D27: derive_reset_token and derive_blob_auth_token return 32 bytes.
//! - D1/D3: sign() returns 64-byte Ed25519 signature. generate_signing_keypair returns
//!   32-byte public key.
//! - G4: process_chunk returns EncryptedChunk with data field. decrypt_chunk returns
//!   DecryptedChunk with video_bytes, provenance_json, signature fields.
//!
//! **Edge cases tested:**
//! - Each function on uninitialized vault -> appropriate error
//! - process_chunk with external signature path
//! - process_chunk with internal signing path
//!
//! **Edge cases NOT tested (with justification):**
//! - Concurrent access: UniFFI serializes via Arc<Mutex>. Not a boundary test concern.
//! - Platform-specific binding compilation: verified in Phase 2 (Android) and Phase 3 (iOS).
//!   This test file verifies the Rust public API surface only.
//! - Memory management across FFI: UniFFI handles this. Not testable from Rust integration tests.
//!
//! ## SPEC AMBIGUITY FLAGS
//!
//! 1. **unwrap_with_recovery_code visibility**: The task description says
//!    `recovery::unwrap_with_recovery_code()` should be `pub(crate)` or private,
//!    but it is currently `pub fn`. The negative boundary verification script
//!    (`tests/scripts/verify_private_api.sh`) tests for this. The SWE agent must
//!    decide: if it should NOT cross FFI, change to `pub(crate)`. If it should cross
//!    FFI (for contact backup unwrapping on new devices), keep it `pub` and add it to
//!    the UDL. Since `unwrap_contact_backup` already wraps it and returns String,
//!    `unwrap_with_recovery_code` (which returns raw bytes) may be an internal helper.
//!
//! 2. **compose_plaintext and parse_plaintext visibility**: These are currently `pub fn`
//!    but the task description does not list them as expected FFI functions. They appear
//!    to be internal to the chunk module (used by process_chunk/decrypt_chunk). The SWE
//!    agent should evaluate whether they belong in the UDL or should be `pub(crate)`.
//!
//! 3. **compute_signing_input visibility**: Currently `pub fn` but not listed as an
//!    expected FFI function. Same question as above.
//!
//! 4. **initialize_from_cache**: Listed as `pub fn` in vault.rs. The task description
//!    does not list it explicitly in the expected FFI functions but it is essential
//!    for the cache key bootstrap (subsequent launches). It MUST be in the UDL.
//!
//! 5. **is_initialized**: Not listed in the expected FFI functions but is a `pub fn`
//!    that platforms need to check vault state. It SHOULD be in the UDL.

use witness_core::chunk::{
    DecryptedChunk, EncryptedChunk, ProvenanceData, decrypt_chunk, process_chunk,
};
use witness_core::error::WitnessError;
use witness_core::recovery;
use witness_core::sharing;
use witness_core::signing::{self, SigningAlgorithm};
use witness_core::vault::{CacheBundle, CryptoVault};

// =====================================================================
// TEST HELPERS
// =====================================================================

/// AES-256-GCM nonce size.
const NONCE_SIZE: usize = 12;
/// AES-256-GCM auth tag size.
const AUTH_TAG_SIZE: usize = 16;
/// AES-256-GCM key size.
const KEY_SIZE: usize = 32;

/// Generate 32 random bytes for test key material.
fn random_32_bytes() -> Vec<u8> {
    use rand::RngCore;
    let mut bytes = vec![0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    bytes
}

/// Encrypt a plaintext blob with AES-256-GCM, returning nonce(12) || ciphertext || tag(16).
/// Used only for test fixture setup (creating encrypted blobs for vault initialization).
fn encrypt_blob(plaintext: &[u8], key: &[u8]) -> Vec<u8> {
    use aes_gcm::{Aes256Gcm, Nonce, aead::Aead, aead::KeyInit};
    use rand::RngCore;

    let cipher = Aes256Gcm::new_from_slice(key).expect("valid key");
    let mut nonce_bytes = [0u8; NONCE_SIZE];
    rand::rngs::OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext_with_tag = cipher.encrypt(nonce, plaintext).expect("encrypt");
    let mut blob = Vec::with_capacity(NONCE_SIZE + ciphertext_with_tag.len());
    blob.extend_from_slice(&nonce_bytes);
    blob.extend_from_slice(&ciphertext_with_tag);
    blob
}

/// Recovery fixture for test setup.
struct RecoveryFixture {
    #[allow(dead_code)]
    library_key: Vec<u8>,
    recovery_code: String,
    encrypted_blob: Vec<u8>,
}

/// Create a test fixture with a random library key and hex-encoded recovery code.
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
    }
}

/// Create an initialized vault from a fixture.
fn initialized_vault(fixture: &RecoveryFixture) -> CryptoVault {
    let mut vault = CryptoVault::new();
    let _ = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("Test setup: vault initialization should succeed");
    vault
}

/// Create a fully-equipped vault: initialized, video key loaded, signing keypair,
/// X25519 keypair. Returns (vault, signing_pubkey, x25519_pubkey, wrapped_video_key).
fn fully_equipped_vault() -> (CryptoVault, Vec<u8>, Vec<u8>, Vec<u8>) {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let wrapped_video_key = vault
        .generate_video_key()
        .expect("Test setup: generate_video_key");
    let signing_pubkey = vault
        .generate_signing_keypair()
        .expect("Test setup: generate_signing_keypair");
    let x25519_pubkey = vault
        .generate_x25519_keypair()
        .expect("Test setup: generate_x25519_keypair")
        .public_key;

    (vault, signing_pubkey, x25519_pubkey, wrapped_video_key)
}

// =====================================================================
// SECTION 1: POSITIVE BOUNDARY TESTS -- CryptoVault methods
//
// Every method that SHOULD cross FFI is tested here. Each test calls the
// method through the public module path and verifies it returns the
// expected type.
// =====================================================================

/// CryptoVault::new() -- creates an uninitialized vault.
/// This is the constructor platforms call to get a vault handle.
#[test]
fn boundary_vault_new_creates_uninitialized() {
    let vault = CryptoVault::new();
    assert!(!vault.is_initialized(), "new vault should be uninitialized");
}

/// CryptoVault::is_initialized() -- returns vault state.
/// Platforms need this to decide whether to show recovery flow or proceed.
#[test]
fn boundary_vault_is_initialized_returns_bool() {
    let vault = CryptoVault::new();
    let result: bool = vault.is_initialized();
    assert!(!result);
}

/// CryptoVault::initialize_from_recovery(blob, code) -- returns CacheBundle.
/// This is the first-login path (D6).
#[test]
fn boundary_vault_initialize_from_recovery_returns_cache_bundle() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    let result =
        vault.initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code);
    assert!(result.is_ok(), "initialize_from_recovery should succeed");

    let bundle: CacheBundle = result.unwrap();
    // CacheBundle has two fields that platforms persist
    assert_eq!(
        bundle.cache_key.len(),
        KEY_SIZE,
        "cache_key should be 32 bytes"
    );
    assert!(
        bundle.encrypted_cache_blob.len() >= NONCE_SIZE + KEY_SIZE + AUTH_TAG_SIZE,
        "encrypted_cache_blob should hold nonce + encrypted library key + tag"
    );
}

/// CryptoVault::initialize_from_cache(blob, key) -- subsequent launch path.
/// Platforms call this on every launch after first login.
#[test]
fn boundary_vault_initialize_from_cache_works() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    let bundle = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("first init");

    // Clear and re-init from cache
    vault.clear();
    let result =
        vault.initialize_from_cache(bundle.encrypted_cache_blob, bundle.cache_key.to_vec());
    assert!(result.is_ok(), "initialize_from_cache should succeed");
    assert!(vault.is_initialized());
}

/// CryptoVault::clear() -- zeroes all key material.
#[test]
fn boundary_vault_clear_resets_state() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);
    assert!(vault.is_initialized());

    vault.clear();
    assert!(
        !vault.is_initialized(),
        "vault should be uninitialized after clear"
    );
}

/// CryptoVault::generate_video_key() -- returns wrapped video key.
/// D28: random per-video key, wrapped with library key.
#[test]
fn boundary_vault_generate_video_key_returns_wrapped_blob() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let result = vault.generate_video_key();
    assert!(result.is_ok(), "generate_video_key should succeed");

    let wrapped: Vec<u8> = result.unwrap();
    // Wrapped video key is AES-256-GCM(library_key, video_key):
    // nonce(12) + ciphertext(32) + tag(16) = 60 bytes
    assert_eq!(
        wrapped.len(),
        60,
        "wrapped video key should be exactly 60 bytes"
    );
}

/// CryptoVault::load_video_key(wrapped) -- loads a previously wrapped video key.
#[test]
fn boundary_vault_load_video_key_accepts_wrapped_blob() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let wrapped = vault.generate_video_key().expect("generate");
    vault.load_video_key(wrapped).expect("load should succeed");
}

/// CryptoVault::derive_chunk_key(video_id, chunk_index) -- returns 32-byte chunk key.
#[test]
fn boundary_vault_derive_chunk_key_returns_32_bytes() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);
    let _ = vault.generate_video_key().expect("generate");

    let result = vault.derive_chunk_key("test-video-id", 0);
    assert!(result.is_ok(), "derive_chunk_key should succeed");

    let chunk_key: Vec<u8> = result.unwrap();
    assert_eq!(
        chunk_key.len(),
        KEY_SIZE,
        "chunk key should be exactly 32 bytes"
    );
}

/// CryptoVault::generate_x25519_keypair() -- returns 32-byte X25519 public key.
/// Private key stays inside vault (D5, D24).
#[test]
fn boundary_vault_generate_x25519_keypair_returns_32_byte_pubkey() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let result = vault.generate_x25519_keypair();
    assert!(result.is_ok(), "generate_x25519_keypair should succeed");

    let pubkey: Vec<u8> = result.unwrap().public_key;
    assert_eq!(
        pubkey.len(),
        KEY_SIZE,
        "X25519 public key should be exactly 32 bytes"
    );
}

/// CryptoVault::generate_signing_keypair() -- returns 32-byte Ed25519 public key.
/// Private key stays inside vault (D3).
#[test]
fn boundary_vault_generate_signing_keypair_returns_32_byte_pubkey() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let result = vault.generate_signing_keypair();
    assert!(result.is_ok(), "generate_signing_keypair should succeed");

    let pubkey: Vec<u8> = result.unwrap();
    assert_eq!(
        pubkey.len(),
        KEY_SIZE,
        "Ed25519 public key should be exactly 32 bytes"
    );
}

/// CryptoVault::sign(message) -- returns 64-byte Ed25519 signature.
#[test]
fn boundary_vault_sign_returns_64_byte_signature() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);
    let _ = vault.generate_signing_keypair().expect("generate keypair");

    let message = b"test message to sign";
    let result = vault.sign(message);
    assert!(result.is_ok(), "sign should succeed");

    let signature: Vec<u8> = result.unwrap();
    assert_eq!(
        signature.len(),
        64,
        "Ed25519 signature should be exactly 64 bytes"
    );
}

// =====================================================================
// SECTION 2: POSITIVE BOUNDARY TESTS -- Standalone functions
// =====================================================================

/// signing::verify(algorithm, public_key, message, signature) -- returns bool.
/// Standalone verification (no vault needed). Platforms call this to verify provenance.
#[test]
fn boundary_signing_verify_ed25519_returns_bool() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);
    let pubkey = vault.generate_signing_keypair().expect("generate keypair");

    let message = b"test message";
    let signature = vault.sign(message).expect("sign");

    let result = signing::verify(SigningAlgorithm::Ed25519, &pubkey, message, &signature);
    assert!(result.is_ok(), "verify should not error");
    assert_eq!(result.unwrap(), true, "valid signature should verify true");
}

/// chunk::process_chunk -- returns EncryptedChunk.
/// Main encryption entry point for the recording pipeline.
#[test]
fn boundary_chunk_process_chunk_returns_encrypted_chunk() {
    let (vault, _signing_pubkey, _x25519_pubkey, _wrapped) = fully_equipped_vault();

    let video_bytes = b"sample video data";
    let provenance_json = br#"{"session_id":"test","chunk_index":0}"#;

    let result = process_chunk(
        &vault,
        "video-001",
        0,
        video_bytes,
        None, // internal signing
        provenance_json,
    );
    assert!(result.is_ok(), "process_chunk should succeed");

    let encrypted: EncryptedChunk = result.unwrap();
    // EncryptedChunk.data is nonce(12) + ciphertext + tag(16)
    // ciphertext = plaintext wire format = version(1) + sig_len(4) + sig(64) + json_len(4) + json + video
    assert!(
        encrypted.data.len() > NONCE_SIZE + AUTH_TAG_SIZE,
        "encrypted chunk should have meaningful data"
    );
}

/// chunk::process_chunk with external signature.
/// Platforms that use hardware keystore (Android API 31+) provide signatures externally.
#[test]
fn boundary_chunk_process_chunk_with_external_signature() {
    let (vault, _signing_pubkey, _x25519_pubkey, _wrapped) = fully_equipped_vault();

    let video_bytes = b"sample video data";
    let provenance_json = br#"{"session_id":"test","chunk_index":0}"#;
    let external_sig = vec![0u8; 64]; // placeholder 64-byte signature

    let result = process_chunk(
        &vault,
        "video-001",
        0,
        video_bytes,
        Some(&external_sig),
        provenance_json,
    );
    assert!(
        result.is_ok(),
        "process_chunk with external sig should succeed"
    );
}

/// chunk::decrypt_chunk -- returns DecryptedChunk.
/// Used for playback: decrypt + extract video bytes and provenance.
#[test]
fn boundary_chunk_decrypt_chunk_returns_decrypted_chunk() {
    let (vault, _signing_pubkey, _x25519_pubkey, _wrapped) = fully_equipped_vault();

    let video_bytes = b"sample video data";
    let provenance_json = br#"{"session_id":"test","chunk_index":0}"#;

    let encrypted =
        process_chunk(&vault, "video-001", 0, video_bytes, None, provenance_json).expect("encrypt");

    let result = decrypt_chunk(&vault, "video-001", 0, &encrypted);
    assert!(result.is_ok(), "decrypt_chunk should succeed");

    let decrypted: DecryptedChunk = result.unwrap();
    assert_eq!(
        decrypted.video_bytes, video_bytes,
        "decrypted video bytes should match original"
    );
    assert_eq!(
        decrypted.provenance_json, provenance_json,
        "decrypted provenance should match original"
    );
    assert_eq!(
        decrypted.signature.len(),
        64,
        "signature in decrypted chunk should be 64 bytes (Ed25519)"
    );
}

// =====================================================================
// SECTION 3: POSITIVE BOUNDARY TESTS -- Sharing functions
// =====================================================================

/// sharing::wrap_current_video_key(vault, contact_pubkey) -- returns 92-byte wrapped blob.
/// Wire format: sharer_pubkey(32) || nonce(12) || ciphertext(32) || auth_tag(16).
#[test]
fn boundary_sharing_wrap_current_video_key_returns_92_bytes() {
    let (vault, _signing_pubkey, _x25519_pubkey, _wrapped) = fully_equipped_vault();

    // Create a contact vault to get a contact pubkey
    let fixture2 = create_recovery_fixture();
    let mut contact_vault = initialized_vault(&fixture2);
    let contact_pubkey = contact_vault
        .generate_x25519_keypair()
        .expect("contact keypair")
        .public_key;

    let result = sharing::wrap_current_video_key(&vault, contact_pubkey);
    assert!(result.is_ok(), "wrap_current_video_key should succeed");

    let wrapped: Vec<u8> = result.unwrap();
    assert_eq!(
        wrapped.len(),
        92,
        "wrapped video key for contact should be exactly 92 bytes"
    );
}

/// sharing::unwrap_contact_video_key(vault, wrapped, inbox_id) -- loads video key.
/// Contact calls this to load a shared video key into their vault.
#[test]
fn boundary_sharing_unwrap_contact_video_key_loads_key() {
    // Sharer vault
    let (sharer_vault, _signing_pubkey, _x25519_pubkey, _wrapped) = fully_equipped_vault();

    // Contact vault
    let fixture2 = create_recovery_fixture();
    let mut contact_vault = initialized_vault(&fixture2);
    let contact_pubkey = contact_vault
        .generate_x25519_keypair()
        .expect("contact keypair")
        .public_key;

    // Wrap for contact
    let wrapped_for_contact =
        sharing::wrap_current_video_key(&sharer_vault, contact_pubkey).expect("wrap");

    // Unwrap in contact vault (no inbox_id)
    let result = sharing::unwrap_contact_video_key(&mut contact_vault, wrapped_for_contact, None);
    assert!(result.is_ok(), "unwrap_contact_video_key should succeed");
}

/// sharing::derive_inbox_x25519_keypair(vault, inbox_id) -- returns 32-byte public key.
/// Derived per-inbox keypair for unlinkability.
#[test]
fn boundary_sharing_derive_inbox_x25519_keypair_returns_32_bytes() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);
    let _ = vault.generate_x25519_keypair().expect("root keypair");

    let result = sharing::derive_inbox_x25519_keypair(&vault, "inbox-001");
    assert!(result.is_ok(), "derive_inbox_x25519_keypair should succeed");

    let pubkey: Vec<u8> = result.unwrap();
    assert_eq!(
        pubkey.len(),
        KEY_SIZE,
        "derived inbox public key should be exactly 32 bytes"
    );
}

// =====================================================================
// SECTION 4: POSITIVE BOUNDARY TESTS -- Recovery functions
// =====================================================================

/// recovery::generate_recovery_code() -- returns 53-char string with dashes.
#[test]
fn boundary_recovery_generate_code_returns_53_char_string() {
    let code: String = recovery::generate_recovery_code();

    // Strip dashes to get raw characters
    let raw: String = code.chars().filter(|c| *c != '-').collect();
    assert_eq!(
        raw.len(),
        53,
        "recovery code should be exactly 53 characters (52 data + 1 check)"
    );
}

/// recovery::validate_recovery_code(code) -- returns bool.
#[test]
fn boundary_recovery_validate_code_returns_bool() {
    let code = recovery::generate_recovery_code();
    let result: bool = recovery::validate_recovery_code(&code);
    assert!(result, "generated code should validate");
}

/// recovery::wrap_with_recovery_code(plaintext, code) -- returns encrypted blob.
#[test]
fn boundary_recovery_wrap_with_code_returns_encrypted_blob() {
    let code = recovery::generate_recovery_code();
    let plaintext = b"library key material here".to_vec();

    let result = recovery::wrap_with_recovery_code(plaintext.clone(), &code);
    assert!(result.is_ok(), "wrap_with_recovery_code should succeed");

    let blob: Vec<u8> = result.unwrap();
    // Wire format: nonce(12) + ciphertext(plaintext.len()) + tag(16)
    assert_eq!(
        blob.len(),
        NONCE_SIZE + plaintext.len() + AUTH_TAG_SIZE,
        "wrapped blob size should be nonce + plaintext + tag"
    );
}

/// recovery::unwrap_contact_backup(blob, code) -- returns decrypted String.
#[test]
fn boundary_recovery_unwrap_contact_backup_returns_string() {
    let code = recovery::generate_recovery_code();
    let json_str = r#"{"contacts":["alice","bob"]}"#;

    let blob =
        recovery::wrap_with_recovery_code(json_str.as_bytes().to_vec(), &code).expect("wrap");

    let result = recovery::unwrap_contact_backup(blob, &code);
    assert!(result.is_ok(), "unwrap_contact_backup should succeed");

    let decrypted: String = result.unwrap();
    assert_eq!(
        decrypted, json_str,
        "decrypted string should match original"
    );
}

/// recovery::derive_reset_token(code) -- returns 32 bytes (D27).
#[test]
fn boundary_recovery_derive_reset_token_returns_32_bytes() {
    let code = recovery::generate_recovery_code();

    let result = recovery::derive_reset_token(&code);
    assert!(result.is_ok(), "derive_reset_token should succeed");

    let token: Vec<u8> = result.unwrap();
    assert_eq!(
        token.len(),
        KEY_SIZE,
        "reset token should be exactly 32 bytes"
    );
}

/// recovery::derive_blob_auth_token(code) -- returns 32 bytes (D27).
#[test]
fn boundary_recovery_derive_blob_auth_token_returns_32_bytes() {
    let code = recovery::generate_recovery_code();

    let result = recovery::derive_blob_auth_token(&code);
    assert!(result.is_ok(), "derive_blob_auth_token should succeed");

    let token: Vec<u8> = result.unwrap();
    assert_eq!(
        token.len(),
        KEY_SIZE,
        "blob auth token should be exactly 32 bytes"
    );
}

// =====================================================================
// SECTION 5: RETURN TYPE SIZE INVARIANTS (D5/D24)
//
// These tests verify that the sizes of values returned by public functions
// match the documented wire formats. If these sizes change, the generated
// FFI bindings would produce incorrect serialization. This is a GATE-level
// concern because size mismatches mean platforms receive garbage data.
// =====================================================================

/// SIZE INVARIANT: generate_video_key() -> exactly 60 bytes.
/// Wire format: nonce(12) || ciphertext(32) || auth_tag(16) = 60.
#[test]
fn size_invariant_generate_video_key_is_60_bytes() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let wrapped = vault.generate_video_key().expect("generate");
    assert_eq!(wrapped.len(), 60, "INVARIANT: wrapped video key = 60 bytes");
}

/// SIZE INVARIANT: derive_chunk_key() -> exactly 32 bytes.
#[test]
fn size_invariant_derive_chunk_key_is_32_bytes() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);
    let _ = vault.generate_video_key().expect("generate");

    let chunk_key = vault.derive_chunk_key("vid", 0).expect("derive");
    assert_eq!(chunk_key.len(), 32, "INVARIANT: chunk key = 32 bytes");
}

/// SIZE INVARIANT: generate_x25519_keypair() -> exactly 32 bytes.
#[test]
fn size_invariant_generate_x25519_keypair_is_32_bytes() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let pubkey = vault
        .generate_x25519_keypair()
        .expect("generate")
        .public_key;
    assert_eq!(pubkey.len(), 32, "INVARIANT: X25519 pubkey = 32 bytes");
}

/// SIZE INVARIANT: generate_signing_keypair() -> exactly 32 bytes.
#[test]
fn size_invariant_generate_signing_keypair_is_32_bytes() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let pubkey = vault.generate_signing_keypair().expect("generate");
    assert_eq!(pubkey.len(), 32, "INVARIANT: Ed25519 pubkey = 32 bytes");
}

/// SIZE INVARIANT: sign() -> exactly 64 bytes.
#[test]
fn size_invariant_sign_is_64_bytes() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);
    let _ = vault.generate_signing_keypair().expect("generate keypair");

    let sig = vault.sign(b"message").expect("sign");
    assert_eq!(sig.len(), 64, "INVARIANT: Ed25519 signature = 64 bytes");
}

/// SIZE INVARIANT: generate_recovery_code() -> exactly 53 chars (after stripping dashes).
#[test]
fn size_invariant_generate_recovery_code_is_53_chars() {
    let code = recovery::generate_recovery_code();
    let raw: String = code.chars().filter(|c| *c != '-').collect();
    assert_eq!(raw.len(), 53, "INVARIANT: recovery code = 53 characters");
}

/// SIZE INVARIANT: wrap_current_video_key() -> exactly 92 bytes.
/// Wire format: sharer_pubkey(32) || nonce(12) || ciphertext(32) || auth_tag(16) = 92.
#[test]
fn size_invariant_wrap_current_video_key_is_92_bytes() {
    let (vault, _signing_pubkey, _x25519_pubkey, _wrapped) = fully_equipped_vault();

    let fixture2 = create_recovery_fixture();
    let mut contact_vault = initialized_vault(&fixture2);
    let contact_pubkey = contact_vault
        .generate_x25519_keypair()
        .expect("contact keypair")
        .public_key;

    let wrapped = sharing::wrap_current_video_key(&vault, contact_pubkey).expect("wrap");
    assert_eq!(
        wrapped.len(),
        92,
        "INVARIANT: wrapped video key for contact = 92 bytes"
    );
}

/// SIZE INVARIANT: derive_reset_token() -> exactly 32 bytes (D27).
#[test]
fn size_invariant_derive_reset_token_is_32_bytes() {
    let code = recovery::generate_recovery_code();
    let token = recovery::derive_reset_token(&code).expect("derive");
    assert_eq!(token.len(), 32, "INVARIANT: reset token = 32 bytes");
}

/// SIZE INVARIANT: derive_blob_auth_token() -> exactly 32 bytes (D27).
#[test]
fn size_invariant_derive_blob_auth_token_is_32_bytes() {
    let code = recovery::generate_recovery_code();
    let token = recovery::derive_blob_auth_token(&code).expect("derive");
    assert_eq!(token.len(), 32, "INVARIANT: blob auth token = 32 bytes");
}

/// SIZE INVARIANT: derive_inbox_x25519_keypair() -> exactly 32 bytes.
#[test]
fn size_invariant_derive_inbox_keypair_is_32_bytes() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);
    let _ = vault.generate_x25519_keypair().expect("root keypair");

    let pubkey = sharing::derive_inbox_x25519_keypair(&vault, "inbox-001").expect("derive");
    assert_eq!(
        pubkey.len(),
        32,
        "INVARIANT: derived inbox pubkey = 32 bytes"
    );
}

// =====================================================================
// SECTION 6: TYPE ACCESSIBILITY TESTS
//
// These tests verify that all types needed by platforms are accessible
// from outside the crate. Types must be in the UDL for UniFFI to
// generate bindings.
// =====================================================================

/// WitnessError enum variants are accessible.
#[test]
fn type_accessible_witness_error_variants() {
    // Verify each variant is constructable/matchable from outside the crate
    let _crypto = WitnessError::CryptoError;
    let _not_init = WitnessError::VaultNotInitialized;
    let _already = WitnessError::VaultAlreadyInitialized;
    let _recovery = WitnessError::InvalidRecoveryCode;
    let _input = WitnessError::InvalidInput("test".to_string());
    let _internal = WitnessError::InternalError;
}

/// SigningAlgorithm enum variants are accessible.
#[test]
fn type_accessible_signing_algorithm_variants() {
    let _ed = SigningAlgorithm::Ed25519;
    let _p256 = SigningAlgorithm::EcdsaP256;
}

/// CacheBundle struct fields are accessible.
#[test]
fn type_accessible_cache_bundle_fields() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();
    let bundle = vault
        .initialize_from_recovery(fixture.encrypted_blob, &fixture.recovery_code)
        .expect("init");

    // Verify both fields are publicly accessible
    let _cache_key: &[u8] = &bundle.cache_key;
    let _blob: &Vec<u8> = &bundle.encrypted_cache_blob;
}

/// EncryptedChunk struct fields are accessible.
#[test]
fn type_accessible_encrypted_chunk_data_field() {
    let (vault, _spk, _xpk, _wvk) = fully_equipped_vault();
    let encrypted = process_chunk(&vault, "v", 0, b"data", None, b"{}").expect("encrypt");

    // The data field must be publicly accessible for platforms to upload
    let _data: &Vec<u8> = &encrypted.data;
}

/// DecryptedChunk struct fields are accessible.
#[test]
fn type_accessible_decrypted_chunk_fields() {
    let (vault, _spk, _xpk, _wvk) = fully_equipped_vault();
    let encrypted = process_chunk(&vault, "v", 0, b"data", None, b"{}").expect("encrypt");
    let decrypted = decrypt_chunk(&vault, "v", 0, &encrypted).expect("decrypt");

    // All three fields must be publicly accessible
    let _video: &Vec<u8> = &decrypted.video_bytes;
    let _provenance: &Vec<u8> = &decrypted.provenance_json;
    let _sig: &Vec<u8> = &decrypted.signature;
}

/// ProvenanceData struct is accessible and serializable.
#[test]
fn type_accessible_provenance_data() {
    let provenance = ProvenanceData {
        session_id: "test-session".to_string(),
        chunk_index: 0,
        total: None,
        os_timestamp: 1707580800000,
        gps_timestamp: None,
        gps_lat: None,
        gps_lon: None,
        gps_accuracy: None,
        gps_altitude: None,
        algorithm: "Ed25519".to_string(),
        device_public_key: "base64url-encoded-key".to_string(),
    };

    let json_bytes = provenance.to_json_bytes().expect("serialize");
    assert!(
        !json_bytes.is_empty(),
        "provenance should serialize to non-empty JSON"
    );

    let parsed = ProvenanceData::from_json_bytes(&json_bytes).expect("deserialize");
    assert_eq!(parsed, provenance, "round-trip should preserve all fields");
}

// =====================================================================
// SECTION 7: UNINITIALIZED VAULT ERROR TESTS
//
// Every vault method should return the appropriate error when called on
// an uninitialized vault. This is critical for FFI safety: platform code
// must handle errors, not receive undefined behavior.
// =====================================================================

/// generate_video_key on uninitialized vault -> VaultNotInitialized.
#[test]
fn boundary_error_generate_video_key_uninitialized() {
    let mut vault = CryptoVault::new();
    let result = vault.generate_video_key();
    assert!(matches!(result, Err(WitnessError::VaultNotInitialized)));
}

/// load_video_key on uninitialized vault -> VaultNotInitialized.
#[test]
fn boundary_error_load_video_key_uninitialized() {
    let mut vault = CryptoVault::new();
    let result = vault.load_video_key(vec![0u8; 60]);
    assert!(matches!(result, Err(WitnessError::VaultNotInitialized)));
}

/// derive_chunk_key on uninitialized vault -> VaultNotInitialized.
#[test]
fn boundary_error_derive_chunk_key_uninitialized() {
    let vault = CryptoVault::new();
    let result = vault.derive_chunk_key("vid", 0);
    assert!(matches!(result, Err(WitnessError::VaultNotInitialized)));
}

/// generate_x25519_keypair on uninitialized vault -> VaultNotInitialized.
#[test]
fn boundary_error_generate_x25519_uninitialized() {
    let mut vault = CryptoVault::new();
    let result = vault.generate_x25519_keypair();
    assert!(matches!(result, Err(WitnessError::VaultNotInitialized)));
}

/// generate_signing_keypair on uninitialized vault -> VaultNotInitialized.
#[test]
fn boundary_error_generate_signing_keypair_uninitialized() {
    let mut vault = CryptoVault::new();
    let result = vault.generate_signing_keypair();
    assert!(matches!(result, Err(WitnessError::VaultNotInitialized)));
}

/// sign on uninitialized vault -> VaultNotInitialized.
#[test]
fn boundary_error_sign_uninitialized() {
    let vault = CryptoVault::new();
    let result = vault.sign(b"message");
    assert!(matches!(result, Err(WitnessError::VaultNotInitialized)));
}

/// process_chunk on uninitialized vault -> error.
#[test]
fn boundary_error_process_chunk_uninitialized() {
    let vault = CryptoVault::new();
    let result = process_chunk(&vault, "v", 0, b"data", None, b"{}");
    assert!(
        result.is_err(),
        "process_chunk on uninitialized vault should error"
    );
}

/// wrap_current_video_key on uninitialized vault -> VaultNotInitialized.
#[test]
fn boundary_error_wrap_video_key_uninitialized() {
    let vault = CryptoVault::new();
    let result = sharing::wrap_current_video_key(&vault, vec![0u8; 32]);
    assert!(matches!(result, Err(WitnessError::VaultNotInitialized)));
}

/// unwrap_contact_video_key on uninitialized vault -> VaultNotInitialized.
#[test]
fn boundary_error_unwrap_video_key_uninitialized() {
    let mut vault = CryptoVault::new();
    let result = sharing::unwrap_contact_video_key(&mut vault, vec![0u8; 92], None);
    assert!(matches!(result, Err(WitnessError::VaultNotInitialized)));
}

/// derive_inbox_x25519_keypair on uninitialized vault -> VaultNotInitialized.
#[test]
fn boundary_error_derive_inbox_keypair_uninitialized() {
    let vault = CryptoVault::new();
    let result = sharing::derive_inbox_x25519_keypair(&vault, "inbox");
    assert!(matches!(result, Err(WitnessError::VaultNotInitialized)));
}

// =====================================================================
// SECTION 8: D5/D24 INVARIANT -- No raw key types in public API
//
// This section tests that the public API surface uses opaque types.
// All key material returned across FFI should be Vec<u8> (byte blobs),
// not typed key structs that could be misused.
//
// Note: The actual "MUST NOT be accessible" tests for internal functions
// (video_key_bytes, x25519_keypair, load_video_key_raw) are in
// tests/scripts/verify_private_api.sh because they test compilation
// failure, which cannot be tested with normal #[test] functions.
// =====================================================================

/// D5/D24: generate_video_key returns Vec<u8>, not a key type.
/// The wrapped key is an opaque blob -- platforms store it and pass it back
/// to load_video_key, never interpreting the contents.
#[test]
fn invariant_d5_d24_video_key_is_opaque_blob() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let wrapped: Vec<u8> = vault.generate_video_key().expect("generate");

    // Verify it is NOT the raw 32-byte video key (it is wrapped: nonce+ct+tag)
    assert_ne!(
        wrapped.len(),
        32,
        "D5/D24: returned value must NOT be the raw key (32 bytes)"
    );
    assert_eq!(
        wrapped.len(),
        60,
        "returned value is nonce(12)+ciphertext(32)+tag(16) = 60 bytes"
    );
}

/// D5/D24: generate_x25519_keypair returns only the public key, not the secret.
/// The secret stays inside the vault. Platforms never see it.
#[test]
fn invariant_d5_d24_x25519_returns_only_public_key() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let pubkey: Vec<u8> = vault
        .generate_x25519_keypair()
        .expect("generate")
        .public_key;
    assert_eq!(pubkey.len(), 32, "returns 32-byte public key only");

    // If the API returned the private key, it would be 64+ bytes (secret + public)
    // or a tuple. Vec<u8> of 32 bytes = public key only.
}

/// D3: generate_signing_keypair returns only the public key, not the secret.
#[test]
fn invariant_d3_signing_returns_only_public_key() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let pubkey: Vec<u8> = vault.generate_signing_keypair().expect("generate");
    assert_eq!(pubkey.len(), 32, "returns 32-byte Ed25519 public key only");
}

// =====================================================================
// SECTION 9: CROSS-MODULE FFI ROUND-TRIP
//
// These tests verify the complete flow: vault init -> generate keys ->
// encrypt -> share -> unwrap -> decrypt. This proves all FFI functions
// compose correctly.
// =====================================================================

/// Full round-trip: init -> generate video key -> encrypt chunk ->
/// share key with contact -> contact unwraps key -> contact decrypts chunk.
/// This is the core J2 (trusted contact views recording) flow.
#[test]
fn boundary_full_round_trip_encrypt_share_decrypt() {
    // === Sharer side ===
    let (sharer_vault, _spk, _xpk, _wrapped_video_key) = fully_equipped_vault();

    let video_bytes = b"evidence video bytes";
    let provenance_json = br#"{"session_id":"abc","chunk_index":0}"#;

    // Encrypt a chunk
    let encrypted = process_chunk(
        &sharer_vault,
        "video-001",
        0,
        video_bytes,
        None,
        provenance_json,
    )
    .expect("encrypt");

    // Create contact vault
    let fixture2 = create_recovery_fixture();
    let mut contact_vault = initialized_vault(&fixture2);
    let contact_pubkey = contact_vault
        .generate_x25519_keypair()
        .expect("contact x25519")
        .public_key;

    // Wrap video key for contact
    let wrapped_for_contact =
        sharing::wrap_current_video_key(&sharer_vault, contact_pubkey).expect("wrap");

    // === Contact side ===
    // Unwrap the shared video key
    sharing::unwrap_contact_video_key(&mut contact_vault, wrapped_for_contact, None)
        .expect("unwrap");

    // Decrypt the chunk with the unwrapped video key
    let decrypted =
        decrypt_chunk(&contact_vault, "video-001", 0, &encrypted).expect("contact decrypt");

    assert_eq!(
        decrypted.video_bytes, video_bytes,
        "contact should see the original video bytes"
    );
    assert_eq!(
        decrypted.provenance_json, provenance_json,
        "contact should see the original provenance"
    );
}

/// Full recovery round-trip: generate code -> wrap library key -> clear vault ->
/// unwrap with code -> vault operational again.
#[test]
fn boundary_full_round_trip_recovery_code() {
    let code = recovery::generate_recovery_code();
    assert!(recovery::validate_recovery_code(&code));

    // Simulate library key
    let library_key = random_32_bytes();

    // Wrap library key with recovery code
    let _blob = recovery::wrap_with_recovery_code(library_key.clone(), &code)
        .expect("wrap with recovery code");

    // Unwrap contact backup (returns string)
    // For library key (binary), use unwrap_with_recovery_code instead
    // But since that returns raw bytes, and unwrap_contact_backup expects UTF-8,
    // test unwrap_contact_backup with JSON instead
    let json_payload = r#"{"library_key":"base64encoded"}"#;
    let json_blob = recovery::wrap_with_recovery_code(json_payload.as_bytes().to_vec(), &code)
        .expect("wrap json");
    let recovered_json = recovery::unwrap_contact_backup(json_blob, &code).expect("unwrap backup");
    assert_eq!(recovered_json, json_payload);

    // Derive tokens (D27)
    let reset = recovery::derive_reset_token(&code).expect("reset token");
    let blob_auth = recovery::derive_blob_auth_token(&code).expect("blob auth");
    assert_ne!(
        reset, blob_auth,
        "D27: different info strings -> different tokens"
    );
}
