//! Tests for encrypt/decrypt pipeline + wire format — task 1.3b.
//!
//! ## Test Rationale: 1.3b — Encrypt/decrypt pipeline + wire format
//!
//! This file tests the end-to-end chunk encryption/decryption pipeline:
//! `process_chunk()` composes plaintext, optionally signs it, derives the chunk
//! key, encrypts with AES-256-GCM, and returns an `EncryptedChunk`.
//! `decrypt_chunk()` is the inverse: decrypts, parses plaintext, and returns
//! the original fields.
//!
//! **Invariants tested:**
//! - D28 (random per-video keys): Each encryption uses a per-video key wrapped
//!   by library_key. Different videos produce different ciphertext.
//! - G4 (two-signature model): Sign plaintext before encryption. When signature
//!   is None and vault has a software Ed25519 key, Rust signs internally. When
//!   signature is Some(...), Rust uses the provided external signature.
//! - D13 (wire format): Encrypted chunk = nonce(12) || ciphertext || auth_tag(16).
//!
//! **Spec requirements tested (from tech plan 1.3b test scenarios):**
//! - Encrypt then decrypt -> original payload recovered
//!   -> `test_encrypt_then_decrypt_round_trip`
//! - Wrong key -> decryption fails (auth tag mismatch)
//!   -> `test_decrypt_with_wrong_key_fails`
//! - Tampered ciphertext -> decryption fails
//!   -> `test_decrypt_tampered_ciphertext_fails`
//! - Random nonce -> same plaintext produces different ciphertext each time
//!   -> `test_same_plaintext_different_ciphertext_random_nonce`
//!
//! **Pipeline tests (process_chunk):**
//! - process_chunk with internal signing (signature=None, vault has Ed25519 key)
//!   -> `test_process_chunk_internal_signing`
//! - process_chunk with external signature (signature=Some(...))
//!   -> `test_process_chunk_external_signature`
//! - process_chunk with no signature and no signing key -> error
//!   -> `test_process_chunk_no_signature_no_key_errors`
//! - decrypt_chunk recovers exact fields (video_bytes + provenance match)
//!   -> `test_decrypt_chunk_recovers_original_fields`
//!
//! **Wire format tests:**
//! - Encrypted chunk wire format: exactly nonce(12) + ciphertext + auth_tag(16)
//!   -> `test_encrypted_chunk_wire_format_layout`
//! - Minimum encrypted chunk size: 12 (nonce) + 9 (minimal plaintext) + 16 (tag) = 37 bytes
//!   -> `test_encrypted_chunk_minimum_size`
//!
//! **Tampering/error tests:**
//! - decrypt_chunk with wrong chunk key -> CryptoError
//!   -> `test_decrypt_with_wrong_key_fails`
//! - decrypt_chunk with tampered nonce -> fails
//!   -> `test_decrypt_tampered_nonce_fails`
//! - decrypt_chunk with tampered ciphertext -> fails
//!   -> `test_decrypt_tampered_ciphertext_fails`
//! - decrypt_chunk with tampered auth tag -> fails
//!   -> `test_decrypt_tampered_auth_tag_fails`
//! - decrypt_chunk with truncated data -> error
//!   -> `test_decrypt_truncated_data_fails`
//!
//! **Differentiation tests:**
//! - Chunk key derivation: different video_id/index -> different encrypted output
//!   -> `test_different_chunk_index_different_ciphertext`
//! - Same plaintext, encrypted twice -> different ciphertext (random nonce)
//!   -> `test_same_plaintext_different_ciphertext_random_nonce`
//!
//! **Edge case tests:**
//! - Empty video_bytes works
//!   -> `test_process_chunk_empty_video_bytes`
//! - Large video_bytes (1MB) works
//!   -> `test_process_chunk_large_video_bytes`
//! - Empty provenance_json works
//!   -> `test_process_chunk_empty_provenance`
//!
//! **State error tests:**
//! - process_chunk on uninitialized vault -> error
//!   -> `test_process_chunk_uninitialized_vault_errors`
//! - process_chunk on vault with no video key -> error
//!   -> `test_process_chunk_no_video_key_errors`
//!
//! **Edge cases NOT tested (with justification):**
//! - Plaintext composition correctness: Already covered by chunk_tests.rs (task 1.3a).
//!   process_chunk delegates to compose_plaintext internally; we test the composed
//!   result indirectly through decrypt_chunk round-trip.
//! - HKDF chunk key derivation correctness: Already covered by video_key_tests.rs
//!   (task 1.2b). process_chunk delegates to derive_chunk_key.
//! - Ed25519 signing correctness: Already covered by signing_tests.rs (task 1.6).
//!   process_chunk delegates to vault.sign() for internal signing.
//! - Concurrent access: UniFFI objects are behind Arc<Mutex>.
//! - Nonce uniqueness guarantee: AES-256-GCM nonces are 96-bit random from OsRng.
//!   The probability of collision is 2^-48 after 2^24 encryptions. We cannot test
//!   statistical uniqueness in a unit test. We test that two encryptions produce
//!   different output (which implies different nonces) in the nonce randomness test.
//!
//! ## Expected Public API
//!
//! ```ignore
//! pub struct EncryptedChunk {
//!     pub data: Vec<u8>,  // nonce(12) || ciphertext || auth_tag(16)
//! }
//!
//! pub struct DecryptedChunk {
//!     pub video_bytes: Vec<u8>,
//!     pub provenance_json: Vec<u8>,
//!     pub signature: Vec<u8>,
//! }
//!
//! // In chunk.rs:
//! pub fn process_chunk(
//!     vault: &CryptoVault,
//!     video_id: &str,
//!     chunk_index: u32,
//!     video_bytes: &[u8],
//!     signature: Option<&[u8]>,    // None = sign internally; Some = use provided signature
//!     provenance_json: &[u8],
//! ) -> Result<EncryptedChunk>;
//!
//! pub fn decrypt_chunk(
//!     vault: &CryptoVault,
//!     video_id: &str,
//!     chunk_index: u32,
//!     encrypted_chunk: &EncryptedChunk,
//! ) -> Result<DecryptedChunk>;
//! ```
//!
//! ## Encrypted Chunk Wire Format
//!
//! ```text
//! [nonce (12 bytes) || ciphertext || auth_tag (16 bytes)]
//! ```
//!
//! The ciphertext is the AES-256-GCM encryption of the plaintext wire format
//! from task 1.3a:
//! ```text
//! [version(1) | sig_len(4 LE) | signature | json_len(4 LE) | provenance_json | video_bytes]
//! ```
//!
//! ## Signing Workflow (G4)
//!
//! - When `signature` is `None` and vault has a software Ed25519 key:
//!   Rust computes signing_input = provenance_json || video_bytes, signs it,
//!   and includes the signature in the plaintext.
//! - When `signature` is `Some(sig_bytes)`:
//!   Rust uses the provided external signature (hardware keystore path).
//! - When `signature` is `None` and no software key:
//!   Returns error — cannot proceed without a signature.

use aes_gcm::{
    Aes256Gcm, Nonce,
    aead::{Aead, KeyInit},
};
use rand::RngCore;
use witness_core::WitnessError;
use witness_core::chunk::{
    self, DecryptedChunk, EncryptedChunk, compose_plaintext, compute_signing_input, parse_plaintext,
};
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

/// Create an initialized vault with a random library key.
fn create_initialized_vault() -> CryptoVault {
    let library_key = random_32_bytes();
    let recovery_key = random_32_bytes();
    let encrypted_blob = encrypt_blob(&library_key, &recovery_key);
    let recovery_code = witness_core::recovery::encode_recovery_code_from_bytes(
        &<[u8; 32]>::try_from(recovery_key.as_slice()).unwrap(),
    );

    let mut vault = CryptoVault::new();
    vault
        .initialize_from_recovery(encrypted_blob, &recovery_code)
        .expect("vault initialization should succeed");
    vault
}

/// Create an initialized vault with a video key generated and signing keypair ready.
/// Returns (vault, public_key_bytes).
fn create_ready_vault() -> (CryptoVault, Vec<u8>) {
    let mut vault = create_initialized_vault();

    // Generate video key (D28: random per-video key)
    let _wrapped = vault
        .generate_video_key()
        .expect("generate_video_key should succeed");

    // Generate signing keypair (for internal signing path)
    let public_key = vault
        .generate_signing_keypair()
        .expect("generate_signing_keypair should succeed");

    (vault, public_key)
}

/// Create an initialized vault with a video key but NO signing keypair.
/// Used for testing the external signature path and no-key error path.
fn create_vault_with_video_key_no_signing() -> CryptoVault {
    let mut vault = create_initialized_vault();
    let _wrapped = vault
        .generate_video_key()
        .expect("generate_video_key should succeed");
    vault
}

/// Standard test provenance JSON.
fn test_provenance() -> Vec<u8> {
    br#"{"timestamp":1707580800,"gps":"40.7128,-74.0060","device":"test-device"}"#.to_vec()
}

/// Standard test video bytes.
fn test_video_bytes() -> Vec<u8> {
    vec![0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07]
}

// =====================================================================
// TECH PLAN TEST SCENARIOS (mandatory coverage)
// =====================================================================

/// Tech plan scenario 1: Encrypt then decrypt -> original payload recovered.
///
/// Traces to: Tech plan 1.3b test scenario 1.
/// Traces to: D28 (random per-video keys), G4 (sign plaintext before encryption).
///
/// This is the fundamental correctness test: process_chunk then decrypt_chunk
/// must recover the original video_bytes and provenance_json.
#[test]
fn test_encrypt_then_decrypt_round_trip() {
    let (vault, _public_key) = create_ready_vault();

    let video_id = "round-trip-test-video";
    let chunk_index: u32 = 0;
    let video_bytes = test_video_bytes();
    let provenance_json = test_provenance();

    // Encrypt with internal signing (signature=None)
    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &video_bytes,
        None,
        &provenance_json,
    )
    .expect("process_chunk should succeed with internal signing");

    // Decrypt
    let decrypted = chunk::decrypt_chunk(&vault, video_id, chunk_index, &encrypted)
        .expect("decrypt_chunk should succeed on valid encrypted chunk");

    // Verify original data recovered
    assert_eq!(
        decrypted.video_bytes, video_bytes,
        "Decrypted video_bytes must match original"
    );
    assert_eq!(
        decrypted.provenance_json, provenance_json,
        "Decrypted provenance_json must match original"
    );

    // Signature should be present (64 bytes for Ed25519)
    assert_eq!(
        decrypted.signature.len(),
        64,
        "Internal signing should produce a 64-byte Ed25519 signature, got {}",
        decrypted.signature.len()
    );
}

/// Tech plan scenario 2: Wrong key -> decryption fails (auth tag mismatch).
///
/// Traces to: Tech plan 1.3b test scenario 2.
/// Security: AES-256-GCM must detect when the wrong key is used.
///
/// We create two vaults with different library keys (and thus different video
/// keys / chunk keys). Encrypting with one vault and decrypting with another
/// must fail.
#[test]
fn test_decrypt_with_wrong_key_fails() {
    let (vault1, _pk1) = create_ready_vault();
    let (vault2, _pk2) = create_ready_vault();

    let video_id = "wrong-key-test-video";
    let chunk_index: u32 = 0;
    let video_bytes = test_video_bytes();
    let provenance_json = test_provenance();

    // Encrypt with vault1
    let encrypted = chunk::process_chunk(
        &vault1,
        video_id,
        chunk_index,
        &video_bytes,
        None,
        &provenance_json,
    )
    .expect("process_chunk should succeed");

    // Attempt to decrypt with vault2 (different library_key -> different chunk key)
    let result = chunk::decrypt_chunk(&vault2, video_id, chunk_index, &encrypted);

    assert!(
        result.is_err(),
        "Decryption with wrong key must fail — auth tag mismatch"
    );
    match result.unwrap_err() {
        WitnessError::CryptoError => {} // CORRECT — all crypto failures -> CryptoError
        other => panic!(
            "Wrong-key decryption must produce CryptoError (decryption oracle prevention), got: {other:?}"
        ),
    }
}

/// Tech plan scenario 3: Tampered ciphertext -> decryption fails.
///
/// Traces to: Tech plan 1.3b test scenario 3.
/// Security: AES-256-GCM authentication must detect any modification to the
/// ciphertext. This is critical for evidence integrity — tampered evidence
/// must be rejected, not silently accepted.
#[test]
fn test_decrypt_tampered_ciphertext_fails() {
    let (vault, _public_key) = create_ready_vault();

    let video_id = "tamper-test-video";
    let chunk_index: u32 = 0;
    let video_bytes = test_video_bytes();
    let provenance_json = test_provenance();

    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &video_bytes,
        None,
        &provenance_json,
    )
    .expect("process_chunk should succeed");

    // Tamper with ciphertext (byte after the 12-byte nonce, before the 16-byte tag)
    let mut tampered = EncryptedChunk {
        data: encrypted.data.clone(),
    };
    // Flip a bit in the ciphertext body (offset 12 = first ciphertext byte)
    if tampered.data.len() > 12 {
        tampered.data[12] ^= 0xFF;
    }

    let result = chunk::decrypt_chunk(&vault, video_id, chunk_index, &tampered);

    assert!(
        result.is_err(),
        "Tampered ciphertext must fail decryption — AES-GCM auth tag mismatch"
    );
    match result.unwrap_err() {
        WitnessError::CryptoError => {} // CORRECT
        other => panic!("Tampered ciphertext must produce CryptoError, got: {other:?}"),
    }
}

/// Tech plan scenario 4: Random nonce -> same plaintext produces different ciphertext each time.
///
/// Traces to: Tech plan 1.3b test scenario 4.
/// Security: AES-256-GCM nonces must be random. If the same nonce were used
/// twice with the same key, it would catastrophically break confidentiality
/// (XOR of plaintexts leaks). Random nonces prevent this.
#[test]
fn test_same_plaintext_different_ciphertext_random_nonce() {
    let (vault, _public_key) = create_ready_vault();

    let video_id = "nonce-test-video";
    let chunk_index: u32 = 0;
    let video_bytes = test_video_bytes();
    let provenance_json = test_provenance();

    // Encrypt the same data twice
    let encrypted1 = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &video_bytes,
        None,
        &provenance_json,
    )
    .expect("first encryption should succeed");

    let encrypted2 = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &video_bytes,
        None,
        &provenance_json,
    )
    .expect("second encryption should succeed");

    // The encrypted data must differ (different random nonces)
    assert_ne!(
        encrypted1.data, encrypted2.data,
        "Two encryptions of the same plaintext must produce different ciphertext \
         (random 96-bit nonce). If they match, the nonce is not random — \
         CATASTROPHIC for AES-GCM security."
    );

    // Both must still decrypt correctly
    let decrypted1 = chunk::decrypt_chunk(&vault, video_id, chunk_index, &encrypted1)
        .expect("first decryption should succeed");
    let decrypted2 = chunk::decrypt_chunk(&vault, video_id, chunk_index, &encrypted2)
        .expect("second decryption should succeed");

    assert_eq!(
        decrypted1.video_bytes, decrypted2.video_bytes,
        "Both decryptions must produce the same video_bytes"
    );
    assert_eq!(
        decrypted1.provenance_json, decrypted2.provenance_json,
        "Both decryptions must produce the same provenance_json"
    );
}

// =====================================================================
// PIPELINE TESTS — process_chunk signing modes
// =====================================================================

/// process_chunk with internal signing (signature=None, vault has Ed25519 key).
///
/// When the caller provides no signature and the vault has a software Ed25519
/// key, process_chunk must sign internally: compute signing_input =
/// provenance_json || video_bytes, sign with vault's Ed25519 key, and include
/// the signature in the plaintext.
///
/// Traces to: G4 two-signature model — sign plaintext before encryption.
#[test]
fn test_process_chunk_internal_signing() {
    let (vault, public_key) = create_ready_vault();

    let video_id = "internal-sign-test";
    let chunk_index: u32 = 0;
    let video_bytes = test_video_bytes();
    let provenance_json = test_provenance();

    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &video_bytes,
        None, // No external signature -> sign internally
        &provenance_json,
    )
    .expect("process_chunk with internal signing should succeed");

    // Decrypt to verify the signature was included
    let decrypted = chunk::decrypt_chunk(&vault, video_id, chunk_index, &encrypted)
        .expect("decrypt should succeed");

    // Signature must be 64 bytes (Ed25519)
    assert_eq!(
        decrypted.signature.len(),
        64,
        "Internal signature must be 64 bytes (Ed25519)"
    );

    // The signature must verify against the provenance signing input
    let signing_input = compute_signing_input(&provenance_json, &video_bytes).unwrap();
    let valid = witness_core::signing::verify(
        witness_core::signing::SigningAlgorithm::Ed25519,
        &public_key,
        &signing_input,
        &decrypted.signature,
    )
    .expect("verify should not error on valid signature");

    assert!(
        valid,
        "G4: Internal signature must verify with vault's public key. \
         Signing input = provenance_json || video_bytes."
    );
}

/// process_chunk with external signature (signature=Some(...)).
///
/// When the caller provides an external signature (e.g., from Android hardware
/// keystore), process_chunk must use it as-is without computing its own.
///
/// Traces to: G4 — hardware keystore signing path.
#[test]
fn test_process_chunk_external_signature() {
    let mut vault = create_vault_with_video_key_no_signing();

    // Generate a signing keypair externally for test purposes.
    // In production, this would be the Android hardware keystore signature.
    // We need the vault to have a signing keypair to create a valid test signature,
    // so we temporarily add one.
    let public_key = vault
        .generate_signing_keypair()
        .expect("generate_signing_keypair should succeed");

    let video_bytes = test_video_bytes();
    let provenance_json = test_provenance();

    // Create an external signature (simulating hardware keystore)
    let signing_input = compute_signing_input(&provenance_json, &video_bytes).unwrap();
    let external_sig = vault.sign(&signing_input).expect("sign should succeed");

    assert_eq!(external_sig.len(), 64, "Ed25519 signature must be 64 bytes");

    let video_id = "external-sig-test";
    let chunk_index: u32 = 0;

    // Provide external signature via Some(...)
    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &video_bytes,
        Some(&external_sig),
        &provenance_json,
    )
    .expect("process_chunk with external signature should succeed");

    // Decrypt and verify the external signature was included verbatim
    let decrypted = chunk::decrypt_chunk(&vault, video_id, chunk_index, &encrypted)
        .expect("decrypt should succeed");

    assert_eq!(
        decrypted.signature, external_sig,
        "External signature must be included verbatim in the plaintext — \
         process_chunk must NOT re-sign when a signature is provided"
    );

    // Verify the signature is valid
    let valid = witness_core::signing::verify(
        witness_core::signing::SigningAlgorithm::Ed25519,
        &public_key,
        &signing_input,
        &decrypted.signature,
    )
    .expect("verify should not error");

    assert!(valid, "External signature must verify correctly");
}

/// process_chunk with no signature and no signing key -> error.
///
/// When the caller provides no signature (None) and the vault has no Ed25519
/// signing keypair, process_chunk cannot proceed. It must return an error.
///
/// Traces to: Task spec — "When signature is None and no software key, returns error."
#[test]
fn test_process_chunk_no_signature_no_key_errors() {
    let vault = create_vault_with_video_key_no_signing();
    // Vault has video key but NO signing keypair.

    let video_id = "no-sig-no-key-test";
    let chunk_index: u32 = 0;
    let video_bytes = test_video_bytes();
    let provenance_json = test_provenance();

    let result = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &video_bytes,
        None, // No external signature
        &provenance_json,
    );

    assert!(
        result.is_err(),
        "process_chunk with no signature and no signing key must fail"
    );

    // The error should indicate the missing signing capability.
    // CryptoError is acceptable (vault.sign() returns CryptoError when no keypair).
    // InvalidInput would also be acceptable.
    match result.unwrap_err() {
        WitnessError::CryptoError => {} // vault.sign() failed — no keypair
        WitnessError::InvalidInput(_) => {} // explicit "no signing key" check
        other => {
            panic!("Missing signing key must produce CryptoError or InvalidInput, got: {other:?}")
        }
    }
}

/// decrypt_chunk recovers exact original fields (video_bytes + provenance match).
///
/// This is a more detailed version of the round-trip test that checks every
/// field of DecryptedChunk matches the original inputs.
#[test]
fn test_decrypt_chunk_recovers_original_fields() {
    let (vault, _public_key) = create_ready_vault();

    let video_id = "field-recovery-test";
    let chunk_index: u32 = 7;
    let video_bytes = b"\xDE\xAD\xBE\xEF\xCA\xFE\xBA\xBE".to_vec();
    let provenance_json = br#"{"ts":1234567890,"gps":"37.7749,-122.4194"}"#.to_vec();

    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &video_bytes,
        None,
        &provenance_json,
    )
    .expect("process_chunk should succeed");

    let decrypted = chunk::decrypt_chunk(&vault, video_id, chunk_index, &encrypted)
        .expect("decrypt_chunk should succeed");

    assert_eq!(
        decrypted.video_bytes, video_bytes,
        "Recovered video_bytes must be byte-for-byte identical to original"
    );
    assert_eq!(
        decrypted.provenance_json, provenance_json,
        "Recovered provenance_json must be byte-for-byte identical to original"
    );

    // Signature must be non-empty (internal signing produced it)
    assert!(
        !decrypted.signature.is_empty(),
        "Signature must be present in decrypted output"
    );
}

// =====================================================================
// WIRE FORMAT TESTS
// =====================================================================

/// Encrypted chunk wire format: exactly nonce(12) + ciphertext + auth_tag(16).
///
/// Traces to: D13 — encrypted chunk wire format.
///
/// The encrypted chunk data field must be laid out as:
/// [nonce (12 bytes) || ciphertext || auth_tag (16 bytes)]
///
/// We verify this by checking that the total size matches expectations:
/// - Nonce: 12 bytes
/// - Ciphertext: same size as the plaintext (AES-256-GCM does not add padding)
/// - Auth tag: 16 bytes
///
/// The plaintext size is: 1 (version) + 4 (sig_len) + 64 (signature) +
/// 4 (json_len) + len(provenance_json) + len(video_bytes).
#[test]
fn test_encrypted_chunk_wire_format_layout() {
    let (vault, _public_key) = create_ready_vault();

    let video_id = "wire-format-test";
    let chunk_index: u32 = 0;
    let video_bytes = test_video_bytes(); // 8 bytes
    let provenance_json = test_provenance();

    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &video_bytes,
        None,
        &provenance_json,
    )
    .expect("process_chunk should succeed");

    let data = &encrypted.data;

    // Nonce is the first 12 bytes
    assert!(
        data.len() >= 12 + 16,
        "Encrypted chunk must be at least 28 bytes (nonce + auth_tag), got {}",
        data.len()
    );

    // Calculate expected plaintext size:
    // version(1) + sig_len(4) + signature(64) + json_len(4) + provenance_json + video_bytes
    let expected_plaintext_size = 1 + 4 + 64 + 4 + provenance_json.len() + video_bytes.len();

    // Expected encrypted chunk size: nonce(12) + plaintext_size + auth_tag(16)
    // AES-256-GCM does NOT add padding — ciphertext size == plaintext size.
    let expected_encrypted_size = 12 + expected_plaintext_size + 16;

    assert_eq!(
        data.len(),
        expected_encrypted_size,
        "Encrypted chunk must be exactly nonce(12) + plaintext({}) + auth_tag(16) = {} bytes, got {}. \
         Wire format: [nonce(12) || ciphertext || auth_tag(16)]",
        expected_plaintext_size,
        expected_encrypted_size,
        data.len()
    );
}

/// Minimum encrypted chunk size.
///
/// The smallest possible encrypted chunk:
/// - Plaintext: version(1) + sig_len(4) + 0 (empty sig) + json_len(4) + 0 + 0 = 9 bytes
///   (But note: if internal signing is used, signature is 64 bytes. With external
///   empty signature: sig_len=0.)
/// - Encrypted: nonce(12) + 9 + auth_tag(16) = 37 bytes (with empty external signature)
///
/// We use an external empty signature to get the true minimum.
#[test]
fn test_encrypted_chunk_minimum_size() {
    let mut vault = create_vault_with_video_key_no_signing();

    // We need the vault to accept process_chunk with an explicit empty signature.
    // This is an edge case: an empty external signature is valid at the wire format
    // level (sig_len=0).
    let video_id = "min-size-test";
    let chunk_index: u32 = 0;
    let empty_sig: Vec<u8> = vec![];
    let empty_json: &[u8] = &[];
    let empty_video: &[u8] = &[];

    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        empty_video,
        Some(&empty_sig),
        empty_json,
    )
    .expect("process_chunk with empty external signature should succeed");

    // Minimum plaintext: version(1) + sig_len(4) + sig(0) + json_len(4) + json(0) + video(0) = 9
    // Encrypted: nonce(12) + 9 + auth_tag(16) = 37
    assert_eq!(
        encrypted.data.len(),
        37,
        "Minimum encrypted chunk must be 37 bytes (nonce(12) + minimal_plaintext(9) + auth_tag(16)), got {}",
        encrypted.data.len()
    );
}

// =====================================================================
// TAMPERING TESTS
// =====================================================================

/// Tampered nonce -> decryption fails.
///
/// Changing the nonce means AES-256-GCM will use the wrong nonce for
/// decryption, causing the authentication tag to fail.
#[test]
fn test_decrypt_tampered_nonce_fails() {
    let (vault, _public_key) = create_ready_vault();

    let video_id = "tamper-nonce-test";
    let chunk_index: u32 = 0;
    let video_bytes = test_video_bytes();
    let provenance_json = test_provenance();

    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &video_bytes,
        None,
        &provenance_json,
    )
    .expect("process_chunk should succeed");

    // Tamper with the nonce (first 12 bytes)
    let mut tampered = EncryptedChunk {
        data: encrypted.data.clone(),
    };
    tampered.data[0] ^= 0xFF; // Flip bits in first nonce byte

    let result = chunk::decrypt_chunk(&vault, video_id, chunk_index, &tampered);

    assert!(result.is_err(), "Tampered nonce must fail decryption");
    match result.unwrap_err() {
        WitnessError::CryptoError => {} // CORRECT
        other => panic!("Tampered nonce must produce CryptoError, got: {other:?}"),
    }
}

/// Tampered auth tag -> decryption fails.
///
/// Changing the authentication tag directly tests AES-GCM's integrity check.
#[test]
fn test_decrypt_tampered_auth_tag_fails() {
    let (vault, _public_key) = create_ready_vault();

    let video_id = "tamper-tag-test";
    let chunk_index: u32 = 0;
    let video_bytes = test_video_bytes();
    let provenance_json = test_provenance();

    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &video_bytes,
        None,
        &provenance_json,
    )
    .expect("process_chunk should succeed");

    // Tamper with the auth tag (last 16 bytes)
    let mut tampered = EncryptedChunk {
        data: encrypted.data.clone(),
    };
    let len = tampered.data.len();
    tampered.data[len - 1] ^= 0xFF; // Flip bits in last byte (auth tag)

    let result = chunk::decrypt_chunk(&vault, video_id, chunk_index, &tampered);

    assert!(result.is_err(), "Tampered auth tag must fail decryption");
    match result.unwrap_err() {
        WitnessError::CryptoError => {} // CORRECT
        other => panic!("Tampered auth tag must produce CryptoError, got: {other:?}"),
    }
}

/// Truncated encrypted chunk -> error.
///
/// An encrypted chunk shorter than nonce(12) + auth_tag(16) = 28 bytes
/// cannot be valid. Must fail gracefully, not panic.
#[test]
fn test_decrypt_truncated_data_fails() {
    let (vault, _public_key) = create_ready_vault();

    let video_id = "truncated-test";
    let chunk_index: u32 = 0;

    // Only 20 bytes — less than nonce(12) + tag(16)
    let truncated = EncryptedChunk {
        data: vec![0u8; 20],
    };

    let result = chunk::decrypt_chunk(&vault, video_id, chunk_index, &truncated);

    assert!(
        result.is_err(),
        "Truncated encrypted chunk (20 bytes) must fail"
    );
}

/// Empty encrypted chunk -> error.
#[test]
fn test_decrypt_empty_data_fails() {
    let (vault, _public_key) = create_ready_vault();

    let video_id = "empty-test";
    let chunk_index: u32 = 0;

    let empty = EncryptedChunk { data: vec![] };

    let result = chunk::decrypt_chunk(&vault, video_id, chunk_index, &empty);

    assert!(result.is_err(), "Empty encrypted chunk must fail");
}

// =====================================================================
// DIFFERENTIATION TESTS
// =====================================================================

/// Different chunk index -> different encrypted output.
///
/// HKDF uses the chunk index in the info string ("witness-chunk-{index}"),
/// so different indices produce different chunk keys and thus different ciphertext.
#[test]
fn test_different_chunk_index_different_ciphertext() {
    let (vault, _public_key) = create_ready_vault();

    let video_id = "index-diff-test";
    let video_bytes = test_video_bytes();
    let provenance_json = test_provenance();

    let encrypted_0 =
        chunk::process_chunk(&vault, video_id, 0, &video_bytes, None, &provenance_json)
            .expect("chunk 0 encryption should succeed");

    let encrypted_1 =
        chunk::process_chunk(&vault, video_id, 1, &video_bytes, None, &provenance_json)
            .expect("chunk 1 encryption should succeed");

    // Even if random nonces were somehow identical (astronomically unlikely),
    // different chunk keys mean different ciphertext.
    // We verify the ciphertext differs AND that each decrypts with its own index.
    assert_ne!(
        encrypted_0.data, encrypted_1.data,
        "Different chunk indices must produce different encrypted output \
         (different HKDF-derived chunk keys)"
    );

    // Each decrypts correctly with its own index
    let decrypted_0 = chunk::decrypt_chunk(&vault, video_id, 0, &encrypted_0)
        .expect("chunk 0 decryption should succeed");
    let decrypted_1 = chunk::decrypt_chunk(&vault, video_id, 1, &encrypted_1)
        .expect("chunk 1 decryption should succeed");

    assert_eq!(decrypted_0.video_bytes, video_bytes);
    assert_eq!(decrypted_1.video_bytes, video_bytes);

    // Cross-decryption must fail: chunk 0 encrypted data cannot decrypt with index 1's key
    let cross_result = chunk::decrypt_chunk(&vault, video_id, 1, &encrypted_0);
    assert!(
        cross_result.is_err(),
        "Chunk encrypted at index 0 must not decrypt with index 1's chunk key"
    );
}

/// Different video_id -> different encrypted output.
///
/// HKDF uses video_id as salt, so different video IDs produce different chunk keys.
#[test]
fn test_different_video_id_different_ciphertext() {
    let (vault, _public_key) = create_ready_vault();

    let chunk_index: u32 = 0;
    let video_bytes = test_video_bytes();
    let provenance_json = test_provenance();

    let encrypted_a = chunk::process_chunk(
        &vault,
        "video-aaa",
        chunk_index,
        &video_bytes,
        None,
        &provenance_json,
    )
    .expect("video-aaa encryption should succeed");

    let encrypted_b = chunk::process_chunk(
        &vault,
        "video-bbb",
        chunk_index,
        &video_bytes,
        None,
        &provenance_json,
    )
    .expect("video-bbb encryption should succeed");

    assert_ne!(
        encrypted_a.data, encrypted_b.data,
        "Different video_ids must produce different encrypted output \
         (HKDF salt = video_id.as_bytes() provides domain separation)"
    );

    // Cross-decryption must fail
    let cross_result = chunk::decrypt_chunk(&vault, "video-bbb", chunk_index, &encrypted_a);
    assert!(
        cross_result.is_err(),
        "Chunk encrypted for video-aaa must not decrypt with video-bbb's chunk key"
    );
}

// =====================================================================
// EDGE CASE TESTS — Input Variations
// =====================================================================

/// Edge case: empty video_bytes works.
///
/// Could happen if a chunk contains only provenance metadata and no video data.
#[test]
fn test_process_chunk_empty_video_bytes() {
    let (vault, _public_key) = create_ready_vault();

    let video_id = "empty-video-test";
    let chunk_index: u32 = 0;
    let empty_video: &[u8] = &[];
    let provenance_json = test_provenance();

    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        empty_video,
        None,
        &provenance_json,
    )
    .expect("process_chunk with empty video_bytes should succeed");

    let decrypted = chunk::decrypt_chunk(&vault, video_id, chunk_index, &encrypted)
        .expect("decrypt should succeed");

    assert!(
        decrypted.video_bytes.is_empty(),
        "Decrypted video_bytes must be empty"
    );
    assert_eq!(
        decrypted.provenance_json, provenance_json,
        "Provenance must be recovered correctly"
    );
}

/// Edge case: empty provenance_json works.
///
/// Unlikely in practice but the pipeline must handle it.
#[test]
fn test_process_chunk_empty_provenance() {
    let (vault, _public_key) = create_ready_vault();

    let video_id = "empty-prov-test";
    let chunk_index: u32 = 0;
    let video_bytes = test_video_bytes();
    let empty_json: &[u8] = &[];

    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &video_bytes,
        None,
        empty_json,
    )
    .expect("process_chunk with empty provenance should succeed");

    let decrypted = chunk::decrypt_chunk(&vault, video_id, chunk_index, &encrypted)
        .expect("decrypt should succeed");

    assert!(
        decrypted.provenance_json.is_empty(),
        "Decrypted provenance must be empty"
    );
    assert_eq!(
        decrypted.video_bytes, video_bytes,
        "Video bytes must be recovered correctly"
    );
}

/// Edge case: both video_bytes and provenance_json empty.
#[test]
fn test_process_chunk_both_empty() {
    let (vault, _public_key) = create_ready_vault();

    let video_id = "both-empty-test";
    let chunk_index: u32 = 0;

    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &[], // empty video
        None,
        &[], // empty provenance
    )
    .expect("process_chunk with both empty should succeed");

    let decrypted = chunk::decrypt_chunk(&vault, video_id, chunk_index, &encrypted)
        .expect("decrypt should succeed");

    assert!(decrypted.video_bytes.is_empty());
    assert!(decrypted.provenance_json.is_empty());
    // Signature should still be present (internal signing of empty content)
    assert_eq!(
        decrypted.signature.len(),
        64,
        "Ed25519 signature must be 64 bytes even for empty content"
    );
}

/// Edge case: large video_bytes (1MB) works.
///
/// Real video chunks are hundreds of KB to several MB. The pipeline must handle
/// large payloads without panic, truncation, or memory issues.
#[test]
fn test_process_chunk_large_video_bytes() {
    let (vault, _public_key) = create_ready_vault();

    let video_id = "large-video-test";
    let chunk_index: u32 = 0;
    let large_video = vec![0xABu8; 1_000_000]; // 1 MB
    let provenance_json = test_provenance();

    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &large_video,
        None,
        &provenance_json,
    )
    .expect("process_chunk with 1MB video should succeed");

    // Verify encrypted size is correct
    let expected_plaintext_size = 1 + 4 + 64 + 4 + provenance_json.len() + large_video.len();
    let expected_encrypted_size = 12 + expected_plaintext_size + 16;
    assert_eq!(
        encrypted.data.len(),
        expected_encrypted_size,
        "Encrypted chunk with 1MB video must be correctly sized"
    );

    let decrypted = chunk::decrypt_chunk(&vault, video_id, chunk_index, &encrypted)
        .expect("decrypt should succeed");

    assert_eq!(
        decrypted.video_bytes.len(),
        1_000_000,
        "Decrypted video must be 1MB"
    );
    assert!(
        decrypted.video_bytes.iter().all(|&b| b == 0xAB),
        "Decrypted video content must be preserved"
    );
}

// =====================================================================
// STATE ERROR TESTS
// =====================================================================

/// process_chunk on uninitialized vault -> error.
///
/// The vault must be initialized (has library_key) before processing chunks.
#[test]
fn test_process_chunk_uninitialized_vault_errors() {
    let vault = CryptoVault::new();
    assert!(!vault.is_initialized());

    let result = chunk::process_chunk(
        &vault,
        "any-video",
        0,
        &test_video_bytes(),
        Some(&[0u8; 64]),
        &test_provenance(),
    );

    assert!(
        result.is_err(),
        "process_chunk on uninitialized vault must fail"
    );
}

/// process_chunk on vault with no video key -> error.
///
/// The vault is initialized (has library_key) but no video key has been
/// generated or loaded. Chunk key derivation requires a video key.
#[test]
fn test_process_chunk_no_video_key_errors() {
    let vault = create_initialized_vault();
    // Vault is initialized but has no video key and no signing keypair.

    let result = chunk::process_chunk(
        &vault,
        "any-video",
        0,
        &test_video_bytes(),
        Some(&[0u8; 64]), // Provide external sig so signing isn't the failure point
        &test_provenance(),
    );

    assert!(
        result.is_err(),
        "process_chunk without a video key must fail"
    );
}

/// decrypt_chunk on uninitialized vault -> error.
#[test]
fn test_decrypt_chunk_uninitialized_vault_errors() {
    let vault = CryptoVault::new();

    let fake_chunk = EncryptedChunk {
        data: vec![0u8; 64],
    };

    let result = chunk::decrypt_chunk(&vault, "any-video", 0, &fake_chunk);

    assert!(
        result.is_err(),
        "decrypt_chunk on uninitialized vault must fail"
    );
}

/// decrypt_chunk on vault with no video key -> error.
#[test]
fn test_decrypt_chunk_no_video_key_errors() {
    let vault = create_initialized_vault();

    let fake_chunk = EncryptedChunk {
        data: vec![0u8; 64],
    };

    let result = chunk::decrypt_chunk(&vault, "any-video", 0, &fake_chunk);

    assert!(
        result.is_err(),
        "decrypt_chunk without a video key must fail"
    );
}

// =====================================================================
// MUTATION TESTING GAP TESTS
//
// These tests target specific mutants identified by cargo-mutants that
// survived the previous test suite. Each test exercises an exact
// boundary condition to kill the surviving mutant.
// =====================================================================

/// Mutation gap: parse_plaintext with exact minimum size (9 bytes) succeeds.
///
/// The minimum valid plaintext is: version(1) + sig_len(0 as u32 LE) +
/// json_len(0 as u32 LE) = 9 bytes, with empty signature, empty JSON,
/// and empty video.
///
/// This kills mutants that replace `<` with `<=` in the minimum size
/// check (`data.len() < MIN_PLAINTEXT_SIZE`). With `<=`, a 9-byte
/// input would be rejected; with `<`, it passes correctly.
#[test]
fn test_parse_plaintext_exact_minimum_size_succeeds() {
    // Construct the exact minimum valid plaintext: 9 bytes.
    // version=0x01, sig_len=0, json_len=0, no signature, no JSON, no video.
    let min_plaintext: Vec<u8> = vec![
        0x01, // version
        0x00, 0x00, 0x00, 0x00, // sig_len = 0 (u32 LE)
        0x00, 0x00, 0x00, 0x00, // json_len = 0 (u32 LE)
    ];
    assert_eq!(
        min_plaintext.len(),
        9,
        "test setup: must be exactly 9 bytes"
    );

    let result = parse_plaintext(&min_plaintext);

    assert!(
        result.is_ok(),
        "parse_plaintext must SUCCEED with exactly 9 bytes (minimum valid size). \
         A `<=` mutation on the size check would reject this. Error: {:?}",
        result.err()
    );

    let parts = result.unwrap();
    assert_eq!(parts.version, 0x01);
    assert!(parts.signature.is_empty(), "signature must be empty");
    assert!(
        parts.provenance_json.is_empty(),
        "provenance_json must be empty"
    );
    assert!(parts.video_bytes.is_empty(), "video_bytes must be empty");

    // Also verify that 8 bytes (one below minimum) fails.
    let below_min: Vec<u8> = vec![0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00];
    assert_eq!(below_min.len(), 8);
    let below_result = parse_plaintext(&below_min);
    assert!(
        below_result.is_err(),
        "parse_plaintext with 8 bytes must fail (below minimum)"
    );
}

/// Mutation gap: parse_plaintext where sig_len consumes all remaining bytes.
///
/// When sig_len equals the remaining bytes after the header, there are
/// no bytes left for the json_len header. This should return an error.
///
/// This kills the `<` to `<=` mutation on the sig_len boundary check.
/// With the original `>`, sig_len == remaining passes but then fails at
/// the "not enough data for signature plus json_len header" check.
#[test]
fn test_parse_plaintext_sig_len_equals_remaining_no_json_header() {
    // Wire format: version(1) + sig_len(4, value=4) + 4 bytes of sig = 9 total.
    // remaining_after_header = 9 - 5 = 4.
    // sig_len = 4 exactly equals remaining, no room for json_len header.
    let data: Vec<u8> = vec![
        0x01, // version
        0x04, 0x00, 0x00, 0x00, // sig_len = 4 (u32 LE)
        0xAA, 0xBB, 0xCC, 0xDD, // 4 bytes of signature (fills all remaining)
    ];
    assert_eq!(data.len(), 9);

    let result = parse_plaintext(&data);

    assert!(
        result.is_err(),
        "parse_plaintext must reject when sig_len consumes all remaining bytes \
         (no room for json_len header). If this succeeds, the boundary check is wrong."
    );

    // Verify it's specifically the "not enough data for signature plus json_len"
    // error, not the "exceeds remaining" error (which would indicate the `>=` mutant).
    match result {
        Err(WitnessError::InvalidInput(ref msg)) => {
            assert!(
                msg.contains("not enough data"),
                "Error must mention 'not enough data', got: {msg}"
            );
        }
        Err(other) => panic!("Expected InvalidInput, got: {other:?}"),
        Ok(_) => unreachable!(),
    }
}

/// Mutation gap: parse_plaintext where json_len exactly equals remaining after sig.
///
/// When json_len equals remaining bytes after the signature, all remaining
/// bytes are consumed as provenance_json, leaving zero video bytes. This
/// is a valid parse -- the video_bytes field is simply empty.
///
/// This tests the boundary: json_len == remaining is valid (leaves zero
/// video bytes), but json_len == remaining + 1 would exceed remaining.
#[test]
fn test_parse_plaintext_json_len_equals_remaining_zero_video() {
    // Wire format: version(1) + sig_len(4, value=0) + json_len(4, value=5) + 5 bytes JSON = 14 total.
    // After header (5 bytes): 9 bytes remain.
    // sig_len = 0: no signature bytes consumed.
    // json_len header at offset 5: json_len = 5.
    // json_start = 5 + 4 = 9. remaining = 14 - 9 = 5.
    // json_len (5) == remaining (5): all remaining consumed as JSON, zero video bytes.
    let json_bytes = b"hello"; // 5 bytes
    let mut data: Vec<u8> = vec![
        0x01, // version
        0x00, 0x00, 0x00, 0x00, // sig_len = 0
        0x05, 0x00, 0x00, 0x00, // json_len = 5
    ];
    data.extend_from_slice(json_bytes);
    assert_eq!(data.len(), 14);

    let result = parse_plaintext(&data);

    assert!(
        result.is_ok(),
        "parse_plaintext must succeed when json_len exactly equals remaining \
         (zero video bytes is valid). Error: {:?}",
        result.err()
    );

    let parts = result.unwrap();
    assert_eq!(parts.version, 0x01);
    assert!(parts.signature.is_empty());
    assert_eq!(parts.provenance_json, json_bytes.to_vec());
    assert!(
        parts.video_bytes.is_empty(),
        "video_bytes must be empty when json_len consumes all remaining bytes"
    );

    // Also verify: json_len = remaining + 1 fails.
    let mut data_overflow = data.clone();
    // Change json_len from 5 to 6 (one more than available)
    data_overflow[5] = 0x06;
    let overflow_result = parse_plaintext(&data_overflow);
    assert!(
        overflow_result.is_err(),
        "json_len exceeding remaining must fail"
    );
}

/// Mutation gap: decrypt_chunk with exactly MIN_ENCRYPTED_CHUNK_SIZE (28 bytes).
///
/// MIN_ENCRYPTED_CHUNK_SIZE = nonce(12) + auth_tag(16) = 28. A chunk of
/// exactly 28 bytes passes the `data.len() < 28` size check (28 is not
/// less than 28), but fails AES-GCM decryption with CryptoError.
///
/// This kills the `<` to `<=` mutation: with `<=`, 28 <= 28 is true,
/// so it would return InvalidInput("too short") instead of reaching
/// the AES-GCM decryption step.
///
/// We verify:
/// 1. 28 bytes: passes size check, fails with CryptoError (not InvalidInput)
/// 2. 27 bytes: fails with InvalidInput("too short")
#[test]
fn test_decrypt_chunk_exactly_min_encrypted_size() {
    let (vault, _pk) = create_ready_vault();

    // Exactly 28 bytes (MIN_ENCRYPTED_CHUNK_SIZE)
    let chunk_28 = EncryptedChunk {
        data: vec![0u8; 28],
    };

    let result_28 = chunk::decrypt_chunk(&vault, "min-size-test", 0, &chunk_28);
    assert!(result_28.is_err(), "28-byte garbage must fail decryption");

    match &result_28.unwrap_err() {
        WitnessError::CryptoError => {
            // CORRECT: size check passed (28 < 28 = false), AES-GCM failed.
        }
        WitnessError::InvalidInput(msg) if msg.contains("too short") => {
            panic!(
                "MUTATION DETECTED: 28-byte chunk was rejected as 'too short'. \
                 The `<` check should pass for 28 bytes (28 < 28 = false). \
                 The `<=` mutant would reject it (28 <= 28 = true). Got: {msg}"
            );
        }
        other => panic!("Expected CryptoError for 28-byte chunk, got: {other:?}"),
    }

    // 27 bytes: must be rejected as "too short"
    let chunk_27 = EncryptedChunk {
        data: vec![0u8; 27],
    };
    let result_27 = chunk::decrypt_chunk(&vault, "min-size-test", 0, &chunk_27);
    assert!(result_27.is_err(), "27-byte chunk must fail");
    match &result_27.unwrap_err() {
        WitnessError::InvalidInput(msg) => {
            assert!(
                msg.contains("too short"),
                "27-byte chunk error must say 'too short', got: {msg}"
            );
        }
        other => panic!("Expected InvalidInput('too short') for 27-byte chunk, got: {other:?}"),
    }

    // 29 bytes: also passes size check, fails with CryptoError
    let chunk_29 = EncryptedChunk {
        data: vec![0u8; 29],
    };
    let result_29 = chunk::decrypt_chunk(&vault, "min-size-test", 0, &chunk_29);
    assert!(result_29.is_err(), "29-byte garbage must fail decryption");
    match &result_29.unwrap_err() {
        WitnessError::CryptoError => {
            // CORRECT: 29 bytes passes size check, AES-GCM fails.
        }
        other => panic!("Expected CryptoError for 29-byte chunk, got: {other:?}"),
    }
}

/// Mutation gap: decrypt_chunk with a valid encrypted zero-byte video.
///
/// Complement to the above: actually encrypt a zero-byte video payload
/// to produce a legitimate encrypted chunk at the minimum meaningful size,
/// then decrypt it to verify the round-trip works for empty video data.
#[test]
fn test_decrypt_chunk_zero_video_bytes_round_trip() {
    let (vault, _pk) = create_ready_vault();

    let video_id = "zero-video-round-trip";
    let chunk_index = 0u32;
    let empty_video: &[u8] = &[];
    let provenance_json = b"{}";

    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        empty_video,
        None,
        provenance_json,
    )
    .expect("process_chunk with empty video must succeed");

    // The encrypted chunk should be:
    // nonce(12) + version(1) + sig_len(4) + sig(64) + json_len(4) + json(2) + video(0) + tag(16)
    // = 12 + 1 + 4 + 64 + 4 + 2 + 0 + 16 = 103 bytes
    assert_eq!(
        encrypted.data.len(),
        12 + 1 + 4 + 64 + 4 + provenance_json.len() + 0 + 16,
        "Encrypted zero-video chunk must have correct size"
    );

    let decrypted = chunk::decrypt_chunk(&vault, video_id, chunk_index, &encrypted)
        .expect("decrypt_chunk must succeed for zero-video payload");

    assert!(
        decrypted.video_bytes.is_empty(),
        "Decrypted video_bytes must be empty for zero-byte video"
    );
    assert_eq!(
        decrypted.provenance_json,
        provenance_json.to_vec(),
        "Provenance JSON must round-trip correctly"
    );
}

// =====================================================================
// D28 INVARIANT: Random per-video keys
// =====================================================================

/// D28: Each video's encrypted chunks use a different key.
///
/// Verifying that the per-video key isolation actually works: if we generate
/// a new video key (simulating a new video session), chunks encrypted with
/// the old key cannot be decrypted.
#[test]
fn test_d28_video_key_isolation() {
    let (mut vault, _pk) = create_ready_vault();

    let video_id = "isolation-test";
    let chunk_index: u32 = 0;
    let video_bytes = test_video_bytes();
    let provenance_json = test_provenance();

    // Encrypt with first video key
    let encrypted_with_key1 = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &video_bytes,
        None,
        &provenance_json,
    )
    .expect("first encryption should succeed");

    // Generate a new video key (replaces the first — simulates new video session)
    let _new_wrapped = vault
        .generate_video_key()
        .expect("new generate should succeed");

    // Attempting to decrypt chunk from key1 should fail (vault now has key2)
    let result = chunk::decrypt_chunk(&vault, video_id, chunk_index, &encrypted_with_key1);
    assert!(
        result.is_err(),
        "D28: Chunk encrypted with old video key must not decrypt with new video key. \
         Each video session uses an independent random key."
    );
}

// =====================================================================
// G4 INVARIANT: Two-signature model
// =====================================================================

/// G4: Signing input is provenance_json || video_bytes, NOT the full plaintext.
///
/// The signature attests to the CONTENT (provenance + video), not the
/// CONTAINER (the plaintext wire format with version/length headers).
/// We verify this by decrypting, extracting the signature, and checking that
/// it verifies against provenance_json || video_bytes.
#[test]
fn test_g4_signing_input_is_content_not_container() {
    let (vault, public_key) = create_ready_vault();

    let video_id = "g4-signing-input-test";
    let chunk_index: u32 = 0;
    let video_bytes = test_video_bytes();
    let provenance_json = test_provenance();

    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &video_bytes,
        None,
        &provenance_json,
    )
    .expect("process_chunk should succeed");

    let decrypted = chunk::decrypt_chunk(&vault, video_id, chunk_index, &encrypted)
        .expect("decrypt should succeed");

    // The correct signing input is provenance_json || video_bytes
    let correct_signing_input = compute_signing_input(&provenance_json, &video_bytes).unwrap();

    let valid = witness_core::signing::verify(
        witness_core::signing::SigningAlgorithm::Ed25519,
        &public_key,
        &correct_signing_input,
        &decrypted.signature,
    )
    .expect("verify should not error");

    assert!(
        valid,
        "G4: Signature must verify against provenance_json || video_bytes (content), \
         NOT the full plaintext wire format (container)"
    );

    // Negative test: the signature should NOT verify against the full plaintext.
    // Compose the plaintext that would have been inside the encrypted chunk.
    let full_plaintext =
        compose_plaintext(&decrypted.signature, &provenance_json, &video_bytes).unwrap();

    let wrong_verify = witness_core::signing::verify(
        witness_core::signing::SigningAlgorithm::Ed25519,
        &public_key,
        &full_plaintext,
        &decrypted.signature,
    );

    match wrong_verify {
        Ok(valid) => assert!(
            !valid,
            "G4: Signature must NOT verify against full plaintext wire format — \
             it signs the CONTENT, not the CONTAINER"
        ),
        Err(_) => {} // Error also indicates failure — acceptable
    }
}

// =====================================================================
// ADDITIONAL ROUND-TRIP TESTS
// =====================================================================

/// Round-trip at multiple chunk indices for the same video.
///
/// Simulates a real video with multiple chunks. Each chunk must encrypt
/// and decrypt independently.
#[test]
fn test_round_trip_multiple_chunks() {
    let (vault, _public_key) = create_ready_vault();

    let video_id = "multi-chunk-test";
    let provenance_json = test_provenance();

    for index in 0..5u32 {
        let video_bytes = vec![index as u8; 1024]; // Different content per chunk

        let encrypted = chunk::process_chunk(
            &vault,
            video_id,
            index,
            &video_bytes,
            None,
            &provenance_json,
        )
        .unwrap_or_else(|e| panic!("Chunk {index} encryption failed: {e:?}"));

        let decrypted = chunk::decrypt_chunk(&vault, video_id, index, &encrypted)
            .unwrap_or_else(|e| panic!("Chunk {index} decryption failed: {e:?}"));

        assert_eq!(
            decrypted.video_bytes, video_bytes,
            "Chunk {index}: video_bytes must round-trip correctly"
        );
        assert_eq!(
            decrypted.provenance_json, provenance_json,
            "Chunk {index}: provenance_json must round-trip correctly"
        );
    }
}

/// Round-trip with external signature preserves signature bytes exactly.
///
/// The external signature (from hardware keystore) must be included in the
/// plaintext verbatim — no modification, no re-signing.
#[test]
fn test_round_trip_external_signature_preserved() {
    let (vault, _public_key) = create_ready_vault();

    let video_id = "ext-sig-preserve-test";
    let chunk_index: u32 = 0;
    let video_bytes = test_video_bytes();
    let provenance_json = test_provenance();

    // Create a recognizable "external signature" pattern
    let external_sig: Vec<u8> = (0u8..64).collect(); // 0x00..0x3F

    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &video_bytes,
        Some(&external_sig),
        &provenance_json,
    )
    .expect("process_chunk with external signature should succeed");

    let decrypted = chunk::decrypt_chunk(&vault, video_id, chunk_index, &encrypted)
        .expect("decrypt should succeed");

    assert_eq!(
        decrypted.signature, external_sig,
        "External signature must be preserved byte-for-byte through encrypt/decrypt cycle"
    );
}

/// process_chunk followed by clearing vault and re-initializing with same
/// library key -> decrypt should work.
///
/// This simulates an app restart: the vault is cleared and re-initialized
/// from cache, but the same library_key (and thus same video key unwrapping)
/// should allow decryption of previously encrypted chunks.
#[test]
fn test_decrypt_after_vault_reinitialize() {
    let library_key = random_32_bytes();
    let recovery_key = random_32_bytes();
    let encrypted_blob = encrypt_blob(&library_key, &recovery_key);
    let recovery_code = witness_core::recovery::encode_recovery_code_from_bytes(
        &<[u8; 32]>::try_from(recovery_key.as_slice()).unwrap(),
    );

    // Initialize vault and generate video key + signing keypair
    let mut vault = CryptoVault::new();
    let cache_bundle = vault
        .initialize_from_recovery(encrypted_blob, &recovery_code)
        .expect("init should succeed");

    let wrapped_video_key = vault.generate_video_key().expect("generate should succeed");
    let _public_key = vault
        .generate_signing_keypair()
        .expect("keypair should succeed");

    let video_id = "reinit-test";
    let chunk_index: u32 = 0;
    let video_bytes = test_video_bytes();
    let provenance_json = test_provenance();

    // Encrypt a chunk
    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        &video_bytes,
        None,
        &provenance_json,
    )
    .expect("process_chunk should succeed");

    // Simulate app restart: clear and re-initialize from cache
    vault.clear();
    vault
        .initialize_from_cache(
            cache_bundle.encrypted_cache_blob.clone(),
            cache_bundle.cache_key.to_vec(),
        )
        .expect("cache init should succeed");

    // Re-load the same wrapped video key
    vault
        .load_video_key(wrapped_video_key)
        .expect("load_video_key should succeed");

    // Decrypt should work with the re-initialized vault
    let decrypted = chunk::decrypt_chunk(&vault, video_id, chunk_index, &encrypted)
        .expect("decrypt should succeed after vault re-initialization");

    assert_eq!(
        decrypted.video_bytes, video_bytes,
        "Video bytes must be recovered after vault re-initialization"
    );
    assert_eq!(
        decrypted.provenance_json, provenance_json,
        "Provenance must be recovered after vault re-initialization"
    );
}
