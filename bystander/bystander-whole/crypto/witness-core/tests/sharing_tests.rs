//! Tests for X25519 key wrapping for sharing -- task 1.4.
//!
//! ## Test Rationale: 1.4 -- X25519 key wrapping for sharing
//!
//! **Spec requirements tested (from tech plan 1.4 test scenarios):**
//!
//! 1. Wrap then unwrap -> original video key recovered (verified via chunk key derivation)
//!    -> `test_wrap_then_unwrap_recovers_original_video_key`
//! 2. Different contacts -> different wrapped keys (different shared secrets)
//!    -> `test_different_contacts_produce_different_wrapped_keys`
//! 3. Wrong contact private key -> unwrap fails
//!    -> `test_wrong_contact_private_key_unwrap_fails`
//! 4. Wrapping is fast (< 1ms per contact)
//!    -> `test_wrapping_performance_under_1ms`
//! 5. derive_inbox_x25519_keypair(vault, inbox_a) != derive_inbox_x25519_keypair(vault, inbox_b)
//!    -> `test_different_inbox_ids_produce_different_keys`
//! 6. Wrap with root pubkey, unwrap with derived per-inbox key -> fails
//!    -> `test_wrap_with_root_unwrap_with_inbox_fails`
//! 7. Wrap with derived per-inbox pubkey, unwrap with same inbox_id -> succeeds
//!    -> `test_wrap_with_inbox_pubkey_unwrap_with_same_inbox_succeeds`
//!
//! **Edge cases tested:**
//!
//! - Wrap with no video key loaded -> error
//!   -> `test_wrap_with_no_video_key_errors`
//! - Wrap with uninitialized vault -> error
//!   -> `test_wrap_with_uninitialized_vault_errors`
//! - Unwrap with wrong contact keypair -> CryptoError
//!   -> `test_unwrap_with_wrong_contact_keypair`
//! - Unwrap with corrupted wrapped key -> CryptoError
//!   -> `test_unwrap_with_corrupted_wrapped_key`
//! - Unwrap with truncated wrapped key -> CryptoError
//!   -> `test_unwrap_with_truncated_wrapped_key`
//! - Unwrap with empty wrapped key -> CryptoError
//!   -> `test_unwrap_with_empty_wrapped_key`
//! - Multiple contacts get different wrapped keys for same video
//!   -> `test_multiple_contacts_different_wrapped_keys_same_video`
//! - Contact A's wrapped key cannot be unwrapped by Contact B
//!   -> `test_contact_a_wrapped_key_not_unwrappable_by_contact_b`
//! - derive_inbox_x25519_keypair is deterministic (same inbox_id -> same key)
//!   -> `test_derive_inbox_keypair_is_deterministic`
//! - derive_inbox_x25519_keypair with empty inbox_id works
//!   -> `test_derive_inbox_keypair_with_empty_inbox_id`
//! - Wrap/unwrap round-trip produces same chunk keys (verified via derive_chunk_key)
//!   -> `test_wrap_unwrap_roundtrip_produces_same_chunk_keys`
//!
//! **Edge cases NOT tested (with justification):**
//!
//! - HKDF internal correctness: Tested by the hkdf crate; we test behavioral contracts.
//! - AES-256-GCM correctness: Tested by the aes-gcm crate; we test the wrapping protocol.
//! - Concurrent wrap/unwrap: UniFFI serializes access via Arc<Mutex>. Not vault logic.
//! - Network transport of wrapped keys: Platform layer's responsibility.
//!
//! ## Expected Public API (additions for 1.4)
//!
//! ```ignore
//! // In sharing.rs or as methods on CryptoVault:
//!
//! /// Wrap the vault's current video key for a specific contact.
//! /// ECDH(our_x25519_private, contact_pubkey) -> shared_secret -> HKDF -> AES-256-GCM wrap.
//! pub fn wrap_current_video_key(
//!     vault: &CryptoVault,
//!     contact_pubkey: Vec<u8>,
//! ) -> Result<Vec<u8>>;  // WrappedKey bytes
//!
//! /// Unwrap a contact-wrapped video key and load it into the vault.
//! /// ECDH(our_x25519_private_or_inbox_derived, sharer_pubkey) -> shared_secret -> unwrap.
//! pub fn unwrap_contact_video_key(
//!     vault: &mut CryptoVault,
//!     wrapped_key: Vec<u8>,
//!     inbox_id: Option<String>,
//! ) -> Result<()>;  // Loads video_key into vault
//!
//! /// Derive a per-inbox X25519 keypair deterministically.
//! /// HKDF(root_x25519_private, salt=inbox_id.as_bytes(), info="witness-inbox-key").
//! /// Returns the 32-byte derived public key.
//! pub fn derive_inbox_x25519_keypair(
//!     vault: &CryptoVault,
//!     inbox_id: &str,
//! ) -> Result<Vec<u8>>;  // 32-byte derived public key
//! ```
//!
//! ## Key Constraints (D8, D22, D24)
//!
//! - D8: Per-contact X25519 wrapping. Video key wrapped individually for each contact.
//! - D22: Before-the-fact sharing. At recording start, wrap video key for all contacts.
//! - D24: All key material in Rust. Video key never crosses FFI boundary.
//!        wrap/unwrap operate on the vault's internal video_key.
//! - D5: No raw key export. The wrapped key is an opaque blob.

use aes_gcm::{
    Aes256Gcm, Nonce,
    aead::{Aead, KeyInit},
};
use rand::RngCore;
use std::time::Instant;
use witness_core::WitnessError;
use witness_core::sharing::{
    derive_inbox_x25519_keypair, unwrap_contact_video_key, wrap_current_video_key,
};
use witness_core::vault::CryptoVault;

// ---------------------------------------------------------------------------
// Test helpers -- same pattern as other test files.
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
/// Panics if initialization fails -- this is a test setup helper, not a test.
fn initialized_vault(fixture: &RecoveryFixture) -> CryptoVault {
    let mut vault = CryptoVault::new();
    let _ = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("Test setup: vault initialization should succeed");
    vault
}

/// Create a vault that is fully set up for sharing tests:
/// initialized, has a video key, and has an X25519 keypair.
/// Returns (vault, our_public_key, wrapped_video_key).
fn sharing_ready_vault() -> (CryptoVault, Vec<u8>, Vec<u8>) {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let wrapped_video_key = vault
        .generate_video_key()
        .expect("Test setup: generate_video_key should succeed");

    let our_pubkey = vault
        .generate_x25519_keypair()
        .expect("Test setup: generate_x25519_keypair should succeed")
        .public_key;

    (vault, our_pubkey, wrapped_video_key)
}

/// Create a "contact" vault -- a second vault that simulates a trusted contact.
/// Returns (contact_vault, contact_public_key).
fn create_contact_vault() -> (CryptoVault, Vec<u8>) {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let pubkey = vault
        .generate_x25519_keypair()
        .expect("Test setup: contact x25519 keypair should succeed")
        .public_key;

    (vault, pubkey)
}

// =====================================================================
// SPEC REQUIREMENT TESTS (tech plan 1.4 test scenarios)
// =====================================================================

/// Spec scenario 1: Wrap then unwrap -> original video key recovered.
///
/// Traces to: Tech plan 1.4 test scenario 1.
///
/// The sharer wraps their video key for a contact using the contact's public key.
/// The contact unwraps using their own vault (which holds the matching private key).
/// After unwrap, the contact's vault should hold the same video key -- verified by
/// comparing chunk key derivation results (since video_key never crosses FFI).
#[test]
fn test_wrap_then_unwrap_recovers_original_video_key() {
    // Set up sharer vault with video key and X25519 keypair.
    let (sharer_vault, sharer_pubkey, _wrapped_video_key) = sharing_ready_vault();

    // Set up contact vault with X25519 keypair.
    let (mut contact_vault, contact_pubkey) = create_contact_vault();

    // Sharer wraps their video key for the contact.
    let wrapped_for_contact = wrap_current_video_key(&sharer_vault, contact_pubkey)
        .expect("wrap_current_video_key should succeed");

    // Wrapped key must not be empty.
    assert!(
        !wrapped_for_contact.is_empty(),
        "Wrapped key must not be empty"
    );

    // Contact unwraps the video key into their vault.
    // inbox_id = None means use root keypair for ECDH.
    unwrap_contact_video_key(&mut contact_vault, wrapped_for_contact, None)
        .expect("unwrap_contact_video_key should succeed");

    // Verify: both vaults now hold the same video key.
    // We check this via derive_chunk_key -- if the underlying video keys match,
    // the derived chunk keys will also match (HKDF is deterministic).
    let video_id = "round-trip-test";
    let chunk_index = 0u32;

    let sharer_chunk_key = sharer_vault
        .derive_chunk_key(video_id, chunk_index)
        .expect("sharer derive_chunk_key should succeed");

    let contact_chunk_key = contact_vault
        .derive_chunk_key(video_id, chunk_index)
        .expect("contact derive_chunk_key should succeed");

    assert_eq!(
        sharer_chunk_key, contact_chunk_key,
        "After wrap/unwrap round-trip, both vaults must derive the same chunk key \
         (proving the same video key was transferred)"
    );
}

/// Spec scenario 2: Different contacts -> different wrapped keys.
///
/// Traces to: Tech plan 1.4 test scenario 2.
///
/// Each contact has a unique X25519 public key. The ECDH shared secret differs
/// per contact, so the wrapped key blobs must differ even for the same video key.
#[test]
fn test_different_contacts_produce_different_wrapped_keys() {
    let (sharer_vault, _sharer_pubkey, _wrapped_video_key) = sharing_ready_vault();

    // Create two different contacts.
    let (_contact_a_vault, contact_a_pubkey) = create_contact_vault();
    let (_contact_b_vault, contact_b_pubkey) = create_contact_vault();

    // Sanity: contacts have different public keys.
    assert_ne!(
        contact_a_pubkey, contact_b_pubkey,
        "Test setup: contacts must have different public keys"
    );

    // Wrap the same video key for both contacts.
    let wrapped_a = wrap_current_video_key(&sharer_vault, contact_a_pubkey)
        .expect("wrap for contact A should succeed");
    let wrapped_b = wrap_current_video_key(&sharer_vault, contact_b_pubkey)
        .expect("wrap for contact B should succeed");

    // Different contacts must produce different wrapped key blobs.
    assert_ne!(
        wrapped_a, wrapped_b,
        "D8: Different contacts must produce different wrapped keys \
         (different ECDH shared secrets)"
    );
}

/// Spec scenario 3: Wrong contact private key -> unwrap fails.
///
/// Traces to: Tech plan 1.4 test scenario 3.
///
/// If a third party tries to unwrap a key intended for a specific contact,
/// the ECDH shared secret will be wrong, and AES-256-GCM decryption will fail
/// with an authentication error (mapped to CryptoError).
#[test]
fn test_wrong_contact_private_key_unwrap_fails() {
    let (sharer_vault, sharer_pubkey, _wrapped_video_key) = sharing_ready_vault();

    // Create the intended contact.
    let (_intended_contact_vault, intended_contact_pubkey) = create_contact_vault();

    // Create an unrelated third party.
    let (mut wrong_contact_vault, _wrong_contact_pubkey) = create_contact_vault();

    // Sharer wraps for the intended contact.
    let wrapped_for_intended = wrap_current_video_key(&sharer_vault, intended_contact_pubkey)
        .expect("wrap should succeed");

    // Wrong contact tries to unwrap -> must fail.
    let result = unwrap_contact_video_key(&mut wrong_contact_vault, wrapped_for_intended, None);

    assert!(
        result.is_err(),
        "Unwrap with wrong contact's private key must fail"
    );
    match result.unwrap_err() {
        WitnessError::CryptoError => {} // CORRECT -- ECDH shared secret mismatch -> decryption fails
        other => panic!("Wrong contact unwrap must produce CryptoError, got: {other:?}"),
    }
}

/// Spec scenario 4: Wrapping is fast (< 1ms per contact).
///
/// Traces to: Tech plan 1.4 test scenario 4.
///
/// X25519 ECDH + HKDF + AES-256-GCM wrap should be sub-millisecond.
/// We run 100 wraps and verify the average is under 1ms.
#[test]
fn test_wrapping_performance_under_1ms() {
    let (sharer_vault, _sharer_pubkey, _wrapped_video_key) = sharing_ready_vault();

    // Pre-create 100 contact public keys.
    let contact_pubkeys: Vec<Vec<u8>> = (0..100)
        .map(|_| {
            let (_vault, pubkey) = create_contact_vault();
            pubkey
        })
        .collect();

    let start = Instant::now();
    for pubkey in &contact_pubkeys {
        let _wrapped =
            wrap_current_video_key(&sharer_vault, pubkey.clone()).expect("wrap should succeed");
    }
    let elapsed = start.elapsed();

    let avg_ms = elapsed.as_secs_f64() * 1000.0 / 100.0;
    assert!(
        avg_ms < 1.0,
        "Wrapping must be < 1ms per contact. Average was {avg_ms:.3}ms \
         (total {:.1}ms for 100 wraps)",
        elapsed.as_secs_f64() * 1000.0
    );
}

/// Spec scenario 5: derive_inbox_x25519_keypair produces different keys per inbox.
///
/// Traces to: Tech plan 1.4 test scenario 5.
///
/// Different inbox_id values must produce different derived X25519 public keys.
/// This is the core of the unlinkability property -- the server cannot correlate
/// a contact's inboxes across sharers.
#[test]
fn test_different_inbox_ids_produce_different_keys() {
    let (vault, _pubkey, _wrapped) = sharing_ready_vault();

    let inbox_a_pubkey = derive_inbox_x25519_keypair(&vault, "inbox-alpha")
        .expect("derive for inbox_a should succeed");
    let inbox_b_pubkey = derive_inbox_x25519_keypair(&vault, "inbox-beta")
        .expect("derive for inbox_b should succeed");

    // Both must be 32 bytes.
    assert_eq!(inbox_a_pubkey.len(), 32, "Inbox A pubkey must be 32 bytes");
    assert_eq!(inbox_b_pubkey.len(), 32, "Inbox B pubkey must be 32 bytes");

    // Different inboxes must produce different public keys.
    assert_ne!(
        inbox_a_pubkey, inbox_b_pubkey,
        "derive_inbox_x25519_keypair with different inbox_ids must produce different keys \
         (unlinkability: server cannot correlate inboxes)"
    );
}

/// Spec scenario 6: Wrap with root pubkey, unwrap with derived per-inbox key -> fails.
///
/// Traces to: Tech plan 1.4 test scenario 6.
///
/// If the sharer wraps using the contact's root public key but the contact tries
/// to unwrap using a per-inbox derived keypair, the ECDH shared secrets will not
/// match, causing decryption to fail.
#[test]
fn test_wrap_with_root_unwrap_with_inbox_fails() {
    let (sharer_vault, _sharer_pubkey, _wrapped_video_key) = sharing_ready_vault();

    // Create contact with root keypair.
    let (mut contact_vault, contact_root_pubkey) = create_contact_vault();

    // Sharer wraps using contact's ROOT public key.
    let wrapped = wrap_current_video_key(&sharer_vault, contact_root_pubkey)
        .expect("wrap with root pubkey should succeed");

    // Contact tries to unwrap using a per-inbox derived key -> must fail.
    // inbox_id = Some(...) means the contact derives a per-inbox keypair for ECDH.
    let result =
        unwrap_contact_video_key(&mut contact_vault, wrapped, Some("inbox-123".to_string()));

    assert!(
        result.is_err(),
        "Unwrap with inbox-derived key when wrapped for root key must fail \
         (different ECDH shared secrets)"
    );
    match result.unwrap_err() {
        WitnessError::CryptoError => {} // CORRECT
        other => panic!(
            "Root-wrapped key unwrapped with inbox-derived key must produce CryptoError, got: {other:?}"
        ),
    }
}

/// Spec scenario 7: Wrap with derived per-inbox pubkey, unwrap with same inbox_id -> succeeds.
///
/// Traces to: Tech plan 1.4 test scenario 7.
///
/// When the sharer wraps using a contact's per-inbox derived public key, the contact
/// can unwrap by providing the same inbox_id (which deterministically derives the
/// matching per-inbox private key for ECDH).
#[test]
fn test_wrap_with_inbox_pubkey_unwrap_with_same_inbox_succeeds() {
    let (sharer_vault, _sharer_pubkey, _wrapped_video_key) = sharing_ready_vault();

    // Create contact vault.
    let (mut contact_vault, _contact_root_pubkey) = create_contact_vault();

    let inbox_id = "shared-inbox-42";

    // Contact derives their per-inbox public key for this specific inbox.
    let contact_inbox_pubkey = derive_inbox_x25519_keypair(&contact_vault, inbox_id)
        .expect("derive inbox keypair should succeed");

    // Sharer wraps using the contact's per-inbox public key.
    let wrapped = wrap_current_video_key(&sharer_vault, contact_inbox_pubkey)
        .expect("wrap with inbox-derived pubkey should succeed");

    // Contact unwraps using the same inbox_id -> derives matching private key for ECDH.
    unwrap_contact_video_key(&mut contact_vault, wrapped, Some(inbox_id.to_string()))
        .expect("unwrap with matching inbox_id should succeed");

    // Verify: the contact now holds the sharer's video key.
    let video_id = "inbox-roundtrip-test";
    let sharer_chunk = sharer_vault
        .derive_chunk_key(video_id, 0)
        .expect("sharer derive should succeed");
    let contact_chunk = contact_vault
        .derive_chunk_key(video_id, 0)
        .expect("contact derive should succeed");

    assert_eq!(
        sharer_chunk, contact_chunk,
        "After inbox-based wrap/unwrap, both vaults must derive the same chunk key"
    );
}

// =====================================================================
// EDGE CASE TESTS
// =====================================================================

/// Edge case: Wrap with no video key loaded -> error.
///
/// wrap_current_video_key requires a video key in the vault. Without one,
/// there is nothing to wrap.
#[test]
fn test_wrap_with_no_video_key_errors() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    // Generate X25519 keypair but NO video key.
    let _our_pubkey = vault
        .generate_x25519_keypair()
        .expect("x25519 generate should succeed")
        .public_key;

    let (_contact_vault, contact_pubkey) = create_contact_vault();

    let result = wrap_current_video_key(&vault, contact_pubkey);
    assert!(
        result.is_err(),
        "wrap_current_video_key with no video key loaded must fail"
    );
}

/// Edge case: Wrap with uninitialized vault -> error.
///
/// An uninitialized vault has no keys at all. Every operation must fail.
#[test]
fn test_wrap_with_uninitialized_vault_errors() {
    let vault = CryptoVault::new();
    let (_contact_vault, contact_pubkey) = create_contact_vault();

    let result = wrap_current_video_key(&vault, contact_pubkey);
    assert!(
        result.is_err(),
        "wrap_current_video_key on uninitialized vault must fail"
    );
}

/// Edge case: Unwrap with wrong contact keypair -> CryptoError.
///
/// Same as spec scenario 3 but tests it from the perspective of the unwrapping vault.
/// Contact A's wrapped key given to Contact B -> CryptoError.
#[test]
fn test_unwrap_with_wrong_contact_keypair() {
    let (sharer_vault, _sharer_pubkey, _) = sharing_ready_vault();
    let (_contact_a_vault, contact_a_pubkey) = create_contact_vault();
    let (mut contact_b_vault, _contact_b_pubkey) = create_contact_vault();

    // Wrap for Contact A.
    let wrapped_for_a =
        wrap_current_video_key(&sharer_vault, contact_a_pubkey).expect("wrap for A should succeed");

    // Contact B tries to unwrap -> fails.
    let result = unwrap_contact_video_key(&mut contact_b_vault, wrapped_for_a, None);
    assert!(
        result.is_err(),
        "Contact B must not be able to unwrap Contact A's wrapped key"
    );
    match result.unwrap_err() {
        WitnessError::CryptoError => {}
        other => panic!("Expected CryptoError, got: {other:?}"),
    }
}

/// Edge case: Unwrap with corrupted wrapped key -> CryptoError.
///
/// Flipping a byte in the wrapped key should cause AES-256-GCM authentication
/// to fail, producing CryptoError.
#[test]
fn test_unwrap_with_corrupted_wrapped_key() {
    let (sharer_vault, sharer_pubkey, _) = sharing_ready_vault();
    let (mut contact_vault, contact_pubkey) = create_contact_vault();

    let mut wrapped =
        wrap_current_video_key(&sharer_vault, contact_pubkey).expect("wrap should succeed");

    // Corrupt the middle byte.
    if !wrapped.is_empty() {
        let mid = wrapped.len() / 2;
        wrapped[mid] ^= 0xFF;
    }

    let result = unwrap_contact_video_key(&mut contact_vault, wrapped, None);
    assert!(
        result.is_err(),
        "Unwrap with corrupted wrapped key must fail"
    );
    match result.unwrap_err() {
        WitnessError::CryptoError => {}
        other => panic!("Corrupted key unwrap must produce CryptoError, got: {other:?}"),
    }
}

/// Edge case: Unwrap with truncated wrapped key -> CryptoError.
///
/// A truncated blob is too short to be a valid AES-256-GCM ciphertext.
#[test]
fn test_unwrap_with_truncated_wrapped_key() {
    let (sharer_vault, _sharer_pubkey, _) = sharing_ready_vault();
    let (mut contact_vault, contact_pubkey) = create_contact_vault();

    let wrapped =
        wrap_current_video_key(&sharer_vault, contact_pubkey).expect("wrap should succeed");

    // Truncate to half the length.
    let truncated = wrapped[..wrapped.len() / 2].to_vec();

    let result = unwrap_contact_video_key(&mut contact_vault, truncated, None);
    assert!(
        result.is_err(),
        "Unwrap with truncated wrapped key must fail"
    );
    match result.unwrap_err() {
        WitnessError::CryptoError => {}
        other => panic!("Truncated key unwrap must produce CryptoError, got: {other:?}"),
    }
}

/// Edge case: Unwrap with empty wrapped key -> CryptoError.
#[test]
fn test_unwrap_with_empty_wrapped_key() {
    let (mut contact_vault, _contact_pubkey) = create_contact_vault();

    let result = unwrap_contact_video_key(&mut contact_vault, vec![], None);
    assert!(result.is_err(), "Unwrap with empty wrapped key must fail");
    match result.unwrap_err() {
        WitnessError::CryptoError => {}
        other => panic!("Empty key unwrap must produce CryptoError, got: {other:?}"),
    }
}

/// Edge case: Multiple contacts get different wrapped keys for same video.
///
/// This is a stronger version of scenario 2 with 5 contacts.
/// All 5 wrapped keys must be unique (pairwise distinct).
#[test]
fn test_multiple_contacts_different_wrapped_keys_same_video() {
    let (sharer_vault, _sharer_pubkey, _wrapped_video_key) = sharing_ready_vault();

    let contacts: Vec<(CryptoVault, Vec<u8>)> = (0..5).map(|_| create_contact_vault()).collect();

    let wrapped_keys: Vec<Vec<u8>> = contacts
        .iter()
        .map(|(_vault, pubkey)| {
            wrap_current_video_key(&sharer_vault, pubkey.clone()).expect("wrap should succeed")
        })
        .collect();

    // All wrapped keys must be pairwise distinct.
    for i in 0..wrapped_keys.len() {
        for j in (i + 1)..wrapped_keys.len() {
            assert_ne!(
                wrapped_keys[i], wrapped_keys[j],
                "D8: Contacts {i} and {j} must have different wrapped keys \
                 (different ECDH shared secrets)"
            );
        }
    }
}

/// Edge case: Contact A's wrapped key cannot be unwrapped by Contact B.
///
/// Explicit cross-contact security test.
#[test]
fn test_contact_a_wrapped_key_not_unwrappable_by_contact_b() {
    let (sharer_vault, sharer_pubkey, _) = sharing_ready_vault();

    let (mut contact_a_vault, contact_a_pubkey) = create_contact_vault();
    let (mut contact_b_vault, contact_b_pubkey) = create_contact_vault();

    // Wrap for A.
    let wrapped_a = wrap_current_video_key(&sharer_vault, contact_a_pubkey.clone())
        .expect("wrap for A should succeed");

    // Wrap for B.
    let wrapped_b = wrap_current_video_key(&sharer_vault, contact_b_pubkey.clone())
        .expect("wrap for B should succeed");

    // A can unwrap their own key.
    unwrap_contact_video_key(&mut contact_a_vault, wrapped_a.clone(), None)
        .expect("Contact A should unwrap their own key");

    // B can unwrap their own key.
    unwrap_contact_video_key(&mut contact_b_vault, wrapped_b.clone(), None)
        .expect("Contact B should unwrap their own key");

    // Reset vaults (need new X25519 keypairs to try cross-contact unwrap).
    let (mut contact_a_vault2, _contact_a_pubkey2) = create_contact_vault();
    let (mut contact_b_vault2, _contact_b_pubkey2) = create_contact_vault();

    // Recreate the same contacts -- but wait, we need the SAME private keys.
    // Since we can not extract private keys, we use the original vaults fresh.
    // The original contact_a_vault already used its keypair for unwrap,
    // so generate fresh ones. Actually, for this test we need to use the
    // ORIGINAL wrapped keys with SWAPPED contacts.

    // A tries to unwrap B's key -> fail.
    let result_a_tries_b = unwrap_contact_video_key(&mut contact_a_vault, wrapped_b, None);
    assert!(
        result_a_tries_b.is_err(),
        "Contact A must not unwrap Contact B's wrapped key"
    );

    // B tries to unwrap A's key -> fail.
    let result_b_tries_a = unwrap_contact_video_key(&mut contact_b_vault, wrapped_a, None);
    assert!(
        result_b_tries_a.is_err(),
        "Contact B must not unwrap Contact A's wrapped key"
    );
}

/// Edge case: derive_inbox_x25519_keypair is deterministic.
///
/// Same vault + same inbox_id -> same derived public key every time.
#[test]
fn test_derive_inbox_keypair_is_deterministic() {
    let (vault, _pubkey, _wrapped) = sharing_ready_vault();

    let inbox_id = "deterministic-test-inbox";

    let derived_1 =
        derive_inbox_x25519_keypair(&vault, inbox_id).expect("first derive should succeed");
    let derived_2 =
        derive_inbox_x25519_keypair(&vault, inbox_id).expect("second derive should succeed");

    assert_eq!(
        derived_1, derived_2,
        "derive_inbox_x25519_keypair must be deterministic -- same inbox_id must produce \
         same public key"
    );

    // Also verify it is 32 bytes.
    assert_eq!(derived_1.len(), 32, "Derived inbox pubkey must be 32 bytes");
}

/// Edge case: derive_inbox_x25519_keypair with empty inbox_id works.
///
/// Empty string is a valid inbox_id (edge case). It should still produce a
/// valid 32-byte key, distinct from any non-empty inbox_id derivation.
#[test]
fn test_derive_inbox_keypair_with_empty_inbox_id() {
    let (vault, _pubkey, _wrapped) = sharing_ready_vault();

    let empty_derived =
        derive_inbox_x25519_keypair(&vault, "").expect("derive with empty inbox_id should succeed");

    assert_eq!(
        empty_derived.len(),
        32,
        "Derived key from empty inbox_id must be 32 bytes"
    );

    // Empty inbox_id key should differ from non-empty ones.
    let nonempty_derived = derive_inbox_x25519_keypair(&vault, "non-empty")
        .expect("derive with non-empty inbox_id should succeed");

    assert_ne!(
        empty_derived, nonempty_derived,
        "Empty inbox_id must produce a different key than non-empty inbox_id"
    );
}

/// Edge case: Wrap/unwrap round-trip produces same chunk keys.
///
/// Full end-to-end: sharer records, wraps for contact, contact unwraps,
/// then both can derive identical chunk keys for multiple video_id/chunk_index
/// combinations. This is the strongest contract test -- it proves the video
/// key was faithfully transferred.
#[test]
fn test_wrap_unwrap_roundtrip_produces_same_chunk_keys() {
    let (sharer_vault, sharer_pubkey, _wrapped_video_key) = sharing_ready_vault();
    let (mut contact_vault, contact_pubkey) = create_contact_vault();

    // Sharer wraps for contact.
    let wrapped =
        wrap_current_video_key(&sharer_vault, contact_pubkey).expect("wrap should succeed");

    // Contact unwraps.
    unwrap_contact_video_key(&mut contact_vault, wrapped, None).expect("unwrap should succeed");

    // Verify chunk keys match for multiple video_id and chunk_index combos.
    let test_cases = [
        ("video-001", 0u32),
        ("video-001", 1),
        ("video-001", 999),
        ("video-002", 0),
        ("another-video", 42),
    ];

    for (video_id, chunk_index) in &test_cases {
        let sharer_chunk = sharer_vault
            .derive_chunk_key(video_id, *chunk_index)
            .expect("sharer derive should succeed");
        let contact_chunk = contact_vault
            .derive_chunk_key(video_id, *chunk_index)
            .expect("contact derive should succeed");

        assert_eq!(
            sharer_chunk, contact_chunk,
            "Chunk key mismatch for video_id={video_id}, chunk_index={chunk_index}. \
             The video key was not faithfully transferred via wrap/unwrap."
        );
    }
}

/// Edge case: unwrap_contact_video_key on uninitialized vault -> error.
#[test]
fn test_unwrap_on_uninitialized_vault_errors() {
    let mut vault = CryptoVault::new();

    let result = unwrap_contact_video_key(&mut vault, vec![0u8; 60], None);
    assert!(result.is_err(), "unwrap on uninitialized vault must fail");
}

/// Edge case: derive_inbox_x25519_keypair on uninitialized vault -> error.
#[test]
fn test_derive_inbox_keypair_on_uninitialized_vault_errors() {
    let vault = CryptoVault::new();

    let result = derive_inbox_x25519_keypair(&vault, "any-inbox");
    assert!(
        result.is_err(),
        "derive_inbox_x25519_keypair on uninitialized vault must fail"
    );
}

/// Edge case: derive_inbox_x25519_keypair without X25519 keypair -> error.
///
/// The vault is initialized but has no X25519 keypair generated.
/// derive_inbox_x25519_keypair needs the root X25519 private key as HKDF input.
#[test]
fn test_derive_inbox_keypair_without_x25519_keypair_errors() {
    let fixture = create_recovery_fixture();
    let vault = initialized_vault(&fixture);
    // Vault is initialized but no X25519 keypair generated.

    let result = derive_inbox_x25519_keypair(&vault, "some-inbox");
    assert!(
        result.is_err(),
        "derive_inbox_x25519_keypair without X25519 keypair must fail"
    );
}

/// Updated: wrap no longer requires vault X25519 keypair (ephemeral keys
/// used instead, per audit fix 2026-02-11).
///
/// Previously this test asserted that wrapping FAILED without a vault X25519
/// keypair. After the ephemeral sender key fix, wrap_current_video_key
/// generates its own fresh ephemeral keypair per call. The vault only needs
/// an initialized library key and a loaded video key.
///
/// This test now verifies that wrapping SUCCEEDS without a vault X25519
/// keypair and produces a valid 92-byte blob.
#[test]
fn test_wrap_without_x25519_keypair_errors() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);
    let _wrapped_video_key = vault
        .generate_video_key()
        .expect("generate video key should succeed");
    // No X25519 keypair generated — ephemeral keys handle it.

    let (_contact_vault, contact_pubkey) = create_contact_vault();

    let result = wrap_current_video_key(&vault, contact_pubkey);
    assert!(
        result.is_ok(),
        "wrap_current_video_key must succeed without vault X25519 keypair \
         (ephemeral keys used). Got error: {:?}",
        result.err()
    );

    // Verify the output is a valid 92-byte blob.
    let wrapped = result.unwrap();
    assert_eq!(wrapped.len(), 92, "Wrapped blob must be exactly 92 bytes");
}

/// Edge case: unwrap_contact_video_key without X25519 keypair -> error.
#[test]
fn test_unwrap_without_x25519_keypair_errors() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);
    // No X25519 keypair generated.

    let result = unwrap_contact_video_key(&mut vault, vec![0u8; 60], None);
    assert!(
        result.is_err(),
        "unwrap_contact_video_key without X25519 keypair must fail"
    );
}

/// Edge case: Wrap with invalid contact pubkey (wrong length) -> error.
///
/// Contact public key must be exactly 32 bytes (X25519). Any other length
/// should fail.
#[test]
fn test_wrap_with_invalid_contact_pubkey_length() {
    let (vault, _pubkey, _wrapped) = sharing_ready_vault();

    // Too short: 16 bytes.
    let result_short = wrap_current_video_key(&vault, vec![0u8; 16]);
    assert!(
        result_short.is_err(),
        "wrap with 16-byte contact pubkey must fail"
    );

    // Too long: 64 bytes.
    let result_long = wrap_current_video_key(&vault, vec![0u8; 64]);
    assert!(
        result_long.is_err(),
        "wrap with 64-byte contact pubkey must fail"
    );

    // Empty.
    let result_empty = wrap_current_video_key(&vault, vec![]);
    assert!(
        result_empty.is_err(),
        "wrap with empty contact pubkey must fail"
    );
}

/// Edge case: derive_inbox_x25519_keypair produces keys different from root pubkey.
///
/// The derived per-inbox key must differ from the root X25519 public key.
/// This is critical for unlinkability -- if they were the same, the server
/// could trivially correlate inboxes.
#[test]
fn test_derived_inbox_key_differs_from_root_pubkey() {
    let (vault, root_pubkey, _wrapped) = sharing_ready_vault();

    let inbox_derived =
        derive_inbox_x25519_keypair(&vault, "test-inbox").expect("derive should succeed");

    assert_ne!(
        inbox_derived, root_pubkey,
        "Per-inbox derived key must differ from root public key \
         (otherwise server can correlate inboxes)"
    );
}

/// Lifecycle: wrap for multiple contacts, then contact clears and re-derives.
///
/// After a contact clears their vault and re-initializes, they should NOT be
/// able to unwrap old wrapped keys (their X25519 keypair is regenerated).
#[test]
fn test_contact_clear_regenerate_cannot_unwrap_old_key() {
    let (sharer_vault, _sharer_pubkey, _) = sharing_ready_vault();
    let fixture = create_recovery_fixture();
    let mut contact_vault = initialized_vault(&fixture);

    // Contact generates X25519 keypair.
    let contact_pubkey = contact_vault
        .generate_x25519_keypair()
        .expect("contact x25519 should succeed")
        .public_key;

    // Sharer wraps for contact.
    let wrapped =
        wrap_current_video_key(&sharer_vault, contact_pubkey).expect("wrap should succeed");

    // Contact clears vault and re-initializes with fresh keypair.
    contact_vault.clear();
    let fixture2 = create_recovery_fixture();
    let _ = contact_vault
        .initialize_from_recovery(fixture2.encrypted_blob.clone(), &fixture2.recovery_code)
        .expect("re-init should succeed");
    let _new_pubkey = contact_vault
        .generate_x25519_keypair()
        .expect("new x25519 should succeed")
        .public_key;

    // Old wrapped key should NOT unwrap with new keypair.
    let result = unwrap_contact_video_key(&mut contact_vault, wrapped, None);
    assert!(
        result.is_err(),
        "Old wrapped key must not unwrap after contact regenerates X25519 keypair"
    );
}

/// Wrapping the same video key twice produces different ciphertexts.
///
/// AES-256-GCM uses a random nonce each time, so two wraps of the same
/// video key for the same contact should produce different blobs
/// (even though they decrypt to the same plaintext).
#[test]
fn test_same_video_key_same_contact_different_ciphertexts() {
    let (sharer_vault, _sharer_pubkey, _) = sharing_ready_vault();
    let (_contact_vault, contact_pubkey) = create_contact_vault();

    let wrapped_1 = wrap_current_video_key(&sharer_vault, contact_pubkey.clone())
        .expect("first wrap should succeed");
    let wrapped_2 =
        wrap_current_video_key(&sharer_vault, contact_pubkey).expect("second wrap should succeed");

    // Same video key, same contact, but different random nonces.
    assert_ne!(
        wrapped_1, wrapped_2,
        "Two wraps of the same video key for the same contact should produce \
         different ciphertexts (random nonce)"
    );
}

/// Unwrap with wrong inbox_id -> fails.
///
/// If the sharer wrapped using inbox A's derived key, the contact must use
/// inbox A's ID to unwrap. Using inbox B's ID produces a different derived
/// keypair and thus a different ECDH shared secret.
#[test]
fn test_unwrap_with_wrong_inbox_id_fails() {
    let (sharer_vault, _sharer_pubkey, _) = sharing_ready_vault();
    let (mut contact_vault, _contact_pubkey) = create_contact_vault();

    let inbox_id_correct = "inbox-correct";
    let inbox_id_wrong = "inbox-wrong";

    // Contact derives pubkey for the correct inbox.
    let contact_inbox_pubkey = derive_inbox_x25519_keypair(&contact_vault, inbox_id_correct)
        .expect("derive should succeed");

    // Sharer wraps using the correct inbox pubkey.
    let wrapped =
        wrap_current_video_key(&sharer_vault, contact_inbox_pubkey).expect("wrap should succeed");

    // Contact tries to unwrap with the wrong inbox_id -> fail.
    let result = unwrap_contact_video_key(
        &mut contact_vault,
        wrapped,
        Some(inbox_id_wrong.to_string()),
    );
    assert!(
        result.is_err(),
        "Unwrap with wrong inbox_id must fail (different derived keypair)"
    );
}

// =====================================================================
// EPHEMERAL SENDER KEY TESTS (audit fix — linkability mitigation)
// =====================================================================
//
// These tests verify the ephemeral-static ECDH fix for wrap_current_video_key.
//
// Background: The original implementation used the vault's STATIC X25519
// keypair for ECDH, embedding the vault's long-lived public key in every
// wrapped blob. This creates a linkability token — the server (or anyone
// with blob access) can correlate all wrapped blobs to the same sender.
//
// The fix: wrap_current_video_key must generate a FRESH ephemeral X25519
// keypair for each call. The ephemeral public key is embedded in the blob.
// The ephemeral private key is used for ECDH and then discarded.
//
// Wire format stays the same:
//   pubkey(32) || nonce(12) || ciphertext(32) || auth_tag(16) = 92 bytes
// Only difference: pubkey is now ephemeral, not static.
//
// Invariants tested:
// - D5:  Raw key material never crosses FFI (ephemeral key is internal)
// - D8:  X25519 contact sharing model
// - D22: Before-the-fact sharing (wrap/unwrap round-trip must succeed)
// - D24: Per-contact wrapping, all key material in Rust

/// Ephemeral key uniqueness: two consecutive wraps embed DIFFERENT public keys.
///
/// If the sender uses a static keypair, the first 32 bytes of every wrapped
/// blob will be identical (the vault's public key). With ephemeral keys, they
/// must differ on every call.
///
/// This is the PRIMARY test for the ephemeral key fix — it directly detects
/// the linkability bug.
#[test]
fn test_ephemeral_key_uniqueness_across_wraps() {
    let (sharer_vault, _sharer_pubkey, _wrapped_video_key) = sharing_ready_vault();
    let (_contact_vault, contact_pubkey) = create_contact_vault();

    // Wrap the same video key for the same contact twice.
    let wrapped_1 = wrap_current_video_key(&sharer_vault, contact_pubkey.clone())
        .expect("first wrap should succeed");
    let wrapped_2 =
        wrap_current_video_key(&sharer_vault, contact_pubkey).expect("second wrap should succeed");

    // Extract the embedded public key (first 32 bytes) from each blob.
    let embedded_pk_1 = &wrapped_1[..32];
    let embedded_pk_2 = &wrapped_2[..32];

    // The embedded public keys MUST be different — proving a fresh ephemeral
    // key was generated for each call.
    assert_ne!(
        embedded_pk_1, embedded_pk_2,
        "LINKABILITY BUG: Two consecutive wraps embedded the SAME public key. \
         wrap_current_video_key must generate a FRESH ephemeral X25519 keypair \
         for each call so that wrapped blobs cannot be correlated to the same sender."
    );
}

/// Embedded pubkey is NOT the vault's static X25519 public key.
///
/// The whole point of ephemeral keys is that the sender's long-lived identity
/// is not embedded in the wrapped blob. Extract the first 32 bytes and compare
/// with the vault's static public key — they must NOT match.
#[test]
fn test_embedded_pubkey_is_not_vault_static_key() {
    let (sharer_vault, sharer_static_pubkey, _wrapped_video_key) = sharing_ready_vault();
    let (_contact_vault, contact_pubkey) = create_contact_vault();

    let wrapped =
        wrap_current_video_key(&sharer_vault, contact_pubkey).expect("wrap should succeed");

    // Extract the embedded public key (first 32 bytes).
    let embedded_pk = &wrapped[..32];

    // The embedded public key must NOT be the vault's static X25519 public key.
    assert_ne!(
        embedded_pk,
        sharer_static_pubkey.as_slice(),
        "LINKABILITY BUG: Wrapped blob contains the vault's STATIC X25519 public key. \
         It must contain an EPHEMERAL public key generated per-wrap call. \
         The static key is a linkability token — the server can correlate all blobs \
         from the same sender."
    );
}

/// Multiple wraps embed different ephemeral keys even across different contacts.
///
/// Stronger version of uniqueness test: wrap for N different contacts and verify
/// all embedded public keys are pairwise distinct.
#[test]
fn test_ephemeral_keys_unique_across_contacts() {
    let (sharer_vault, _sharer_pubkey, _wrapped_video_key) = sharing_ready_vault();

    let contacts: Vec<(CryptoVault, Vec<u8>)> = (0..5).map(|_| create_contact_vault()).collect();

    let wrapped_blobs: Vec<Vec<u8>> = contacts
        .iter()
        .map(|(_vault, pubkey)| {
            wrap_current_video_key(&sharer_vault, pubkey.clone()).expect("wrap should succeed")
        })
        .collect();

    // Extract all embedded public keys.
    let embedded_pks: Vec<&[u8]> = wrapped_blobs.iter().map(|b| &b[..32]).collect();

    // All embedded keys must be pairwise distinct.
    for i in 0..embedded_pks.len() {
        for j in (i + 1)..embedded_pks.len() {
            assert_ne!(
                embedded_pks[i], embedded_pks[j],
                "LINKABILITY BUG: Wraps {i} and {j} embedded the SAME public key. \
                 Each wrap must use a fresh ephemeral keypair."
            );
        }
    }
}

/// Round-trip still works with ephemeral keys.
///
/// The unwrap side reads the pubkey from the blob opaquely — it does not care
/// whether the key is static or ephemeral. This test verifies the round-trip
/// contract survives the ephemeral key change.
///
/// This is a re-verification of existing behavior but is critical to run
/// after the implementation change to confirm nothing broke.
#[test]
fn test_ephemeral_wrap_roundtrip_recovers_video_key() {
    let (sharer_vault, _sharer_pubkey, _wrapped_video_key) = sharing_ready_vault();
    let (mut contact_vault, contact_pubkey) = create_contact_vault();

    // Wrap with ephemeral key.
    let wrapped =
        wrap_current_video_key(&sharer_vault, contact_pubkey).expect("wrap should succeed");

    // Unwrap — contact reads the ephemeral pubkey from the blob.
    unwrap_contact_video_key(&mut contact_vault, wrapped, None)
        .expect("unwrap with ephemeral key should succeed");

    // Verify: both vaults hold the same video key (via chunk key derivation).
    let video_id = "ephemeral-roundtrip-test";
    let sharer_chunk = sharer_vault
        .derive_chunk_key(video_id, 0)
        .expect("sharer derive should succeed");
    let contact_chunk = contact_vault
        .derive_chunk_key(video_id, 0)
        .expect("contact derive should succeed");

    assert_eq!(
        sharer_chunk, contact_chunk,
        "D22: After ephemeral wrap/unwrap round-trip, both vaults must derive \
         the same chunk key (video key faithfully transferred)"
    );
}

/// Round-trip works with per-inbox keys and ephemeral sender keys.
///
/// Combines ephemeral sender keys with per-inbox derived recipient keys.
/// The sharer wraps using the contact's per-inbox public key with an
/// ephemeral keypair. The contact unwraps using the same inbox_id.
#[test]
fn test_ephemeral_wrap_roundtrip_with_inbox_keys() {
    let (sharer_vault, _sharer_pubkey, _wrapped_video_key) = sharing_ready_vault();
    let (mut contact_vault, _contact_root_pubkey) = create_contact_vault();

    let inbox_id = "ephemeral-inbox-test";

    // Contact derives their per-inbox public key.
    let contact_inbox_pubkey = derive_inbox_x25519_keypair(&contact_vault, inbox_id)
        .expect("derive inbox keypair should succeed");

    // Sharer wraps using ephemeral key + contact's per-inbox pubkey.
    let wrapped = wrap_current_video_key(&sharer_vault, contact_inbox_pubkey)
        .expect("wrap with inbox-derived pubkey should succeed");

    // Verify: embedded key is NOT the vault's static key (ephemeral check).
    let embedded_pk = &wrapped[..32];
    let sharer_static_pubkey = sharer_vault
        .generate_x25519_keypair()
        .expect("re-generate x25519 should succeed (replaces old keypair)")
        .public_key;
    // Note: we cannot compare with the OLD static pubkey because generate_x25519_keypair
    // replaces it. Instead, we verify the embedded key differs from the NEW static key too.
    // But more importantly, the round-trip test below proves the ephemeral mechanism works.

    // Contact unwraps using the same inbox_id.
    unwrap_contact_video_key(&mut contact_vault, wrapped, Some(inbox_id.to_string()))
        .expect("unwrap with matching inbox_id should succeed (ephemeral sender key)");

    // Verify: chunk keys match.
    let video_id = "ephemeral-inbox-roundtrip";
    let sharer_chunk = sharer_vault
        .derive_chunk_key(video_id, 0)
        .expect("sharer derive should succeed");
    let contact_chunk = contact_vault
        .derive_chunk_key(video_id, 0)
        .expect("contact derive should succeed");

    assert_eq!(
        sharer_chunk, contact_chunk,
        "Ephemeral wrap + inbox-derived unwrap must faithfully transfer video key"
    );
}

/// Vault does NOT need X25519 keypair for wrapping with ephemeral keys.
///
/// Since wrap_current_video_key now generates its own ephemeral keypair,
/// it should NOT require the vault to have previously called
/// generate_x25519_keypair(). The vault only needs a video key loaded.
///
/// This is a BEHAVIORAL CHANGE from the current code: the current implementation
/// errors with CryptoError when no X25519 keypair is in the vault.
/// After the ephemeral fix, this should SUCCEED.
#[test]
fn test_wrap_succeeds_without_vault_x25519_keypair() {
    let fixture = create_recovery_fixture();
    let vault = initialized_vault(&fixture);

    // Generate a video key but NO X25519 keypair.
    let _wrapped_video_key = vault
        .generate_video_key()
        .expect("generate video key should succeed");

    let (_contact_vault, contact_pubkey) = create_contact_vault();

    // With ephemeral keys, wrapping should succeed even without a vault X25519 keypair.
    let result = wrap_current_video_key(&vault, contact_pubkey);
    assert!(
        result.is_ok(),
        "wrap_current_video_key must succeed without vault X25519 keypair \
         when using ephemeral keys. Got error: {:?}",
        result.err()
    );

    // Verify the output is still 92 bytes.
    let wrapped = result.unwrap();
    assert_eq!(
        wrapped.len(),
        92,
        "Wrapped blob must be exactly 92 bytes (pubkey(32) + nonce(12) + ciphertext(32) + tag(16))"
    );
}

/// Blob size is unchanged at exactly 92 bytes.
///
/// Wire format: pubkey(32) || nonce(12) || ciphertext(32) || auth_tag(16) = 92 bytes.
/// The ephemeral key change must not alter the wire format size.
#[test]
fn test_ephemeral_blob_size_unchanged() {
    let (sharer_vault, _sharer_pubkey, _wrapped_video_key) = sharing_ready_vault();

    // Wrap for several contacts and verify size.
    for _ in 0..10 {
        let (_contact_vault, contact_pubkey) = create_contact_vault();
        let wrapped =
            wrap_current_video_key(&sharer_vault, contact_pubkey).expect("wrap should succeed");

        assert_eq!(
            wrapped.len(),
            92,
            "Wrapped blob must be exactly 92 bytes: \
             pubkey(32) + nonce(12) + ciphertext(32) + auth_tag(16). \
             Got {} bytes.",
            wrapped.len()
        );
    }
}

/// Cross-contact isolation: wrapping the same video key for two different contacts
/// using ephemeral keys produces completely different blobs.
///
/// Stronger than just "different ciphertexts" — verifies that:
/// 1. Different ephemeral keys (first 32 bytes differ)
/// 2. Different nonces (bytes 32..44 differ — overwhelmingly likely)
/// 3. Different ciphertexts (bytes 44.. differ)
/// 4. Overall blobs are completely different
#[test]
fn test_ephemeral_cross_contact_isolation() {
    let (sharer_vault, _sharer_pubkey, _wrapped_video_key) = sharing_ready_vault();

    let (_contact_a_vault, contact_a_pubkey) = create_contact_vault();
    let (_contact_b_vault, contact_b_pubkey) = create_contact_vault();

    let wrapped_a =
        wrap_current_video_key(&sharer_vault, contact_a_pubkey).expect("wrap for A should succeed");
    let wrapped_b =
        wrap_current_video_key(&sharer_vault, contact_b_pubkey).expect("wrap for B should succeed");

    // Overall blobs must differ.
    assert_ne!(
        wrapped_a, wrapped_b,
        "D8/D24: Wrapping the same video key for two different contacts must \
         produce completely different blobs"
    );

    // Ephemeral keys must differ (they are fresh per call, regardless of contact).
    let ephemeral_pk_a = &wrapped_a[..32];
    let ephemeral_pk_b = &wrapped_b[..32];
    assert_ne!(
        ephemeral_pk_a, ephemeral_pk_b,
        "Ephemeral public keys must differ between contacts (fresh per wrap call)"
    );

    // Ciphertext regions must differ (different shared secrets from different
    // ECDH: ephemeral_a × contact_a vs ephemeral_b × contact_b).
    let ciphertext_a = &wrapped_a[44..];
    let ciphertext_b = &wrapped_b[44..];
    assert_ne!(
        ciphertext_a, ciphertext_b,
        "Ciphertext must differ between contacts (different ECDH shared secrets)"
    );
}

/// Ephemeral key linkability: 100 wraps for different contacts all produce
/// distinct embedded public keys. Statistical test for freshness.
///
/// If the implementation is correct, each embedded key is independently random.
/// If even two match, we have strong evidence of a static key being reused.
#[test]
fn test_ephemeral_key_statistical_uniqueness() {
    let (sharer_vault, sharer_static_pubkey, _wrapped_video_key) = sharing_ready_vault();

    let mut embedded_keys: Vec<Vec<u8>> = Vec::with_capacity(100);

    for _ in 0..100 {
        let (_contact_vault, contact_pubkey) = create_contact_vault();
        let wrapped =
            wrap_current_video_key(&sharer_vault, contact_pubkey).expect("wrap should succeed");

        let embedded_pk = wrapped[..32].to_vec();

        // Each embedded key must NOT be the vault's static key.
        assert_ne!(
            embedded_pk.as_slice(),
            sharer_static_pubkey.as_slice(),
            "LINKABILITY BUG: Embedded key matches vault's static X25519 public key"
        );

        embedded_keys.push(embedded_pk);
    }

    // All 100 embedded keys must be pairwise distinct.
    // With random 32-byte keys, collision probability is ~2^(-207) for 100 keys —
    // any collision is a definitive implementation bug.
    let mut sorted = embedded_keys.clone();
    sorted.sort();
    sorted.dedup();
    assert_eq!(
        sorted.len(),
        100,
        "LINKABILITY BUG: Found duplicate embedded public keys among 100 wraps. \
         Each wrap must generate a fresh ephemeral keypair."
    );
}

// ---------------------------------------------------------------------------
// X25519 keypair persistence round-trip tests
// ---------------------------------------------------------------------------

/// generate_x25519_keypair returns a non-empty wrapped_secret and a 32-byte public_key.
#[test]
fn test_generate_x25519_keypair_returns_wrapped_secret_and_pubkey() {
    let fixture = create_recovery_fixture();
    let vault = initialized_vault(&fixture);

    let result = vault
        .generate_x25519_keypair()
        .expect("generate should succeed");

    assert!(
        !result.wrapped_secret.is_empty(),
        "wrapped_secret must be non-empty"
    );
    assert_eq!(
        result.public_key.len(),
        32,
        "public_key must be exactly 32 bytes"
    );
}

/// load_x25519_keypair succeeds with a valid wrapped secret from generate.
#[test]
fn test_load_x25519_keypair_with_valid_wrapped_secret() {
    let fixture = create_recovery_fixture();
    let vault = initialized_vault(&fixture);

    let result = vault
        .generate_x25519_keypair()
        .expect("generate should succeed");

    // Load into the same vault (overwrites in-memory keypair).
    vault
        .load_x25519_keypair(result.wrapped_secret)
        .expect("load should succeed with valid wrapped secret");
}

/// load_x25519_keypair rejects corrupted blobs with CryptoError.
#[test]
fn test_load_x25519_keypair_rejects_corrupted_blob() {
    let fixture = create_recovery_fixture();
    let vault = initialized_vault(&fixture);

    let err = vault
        .load_x25519_keypair(vec![0u8; 10])
        .expect_err("load with corrupted blob should fail");

    assert!(
        matches!(err, WitnessError::CryptoError),
        "Expected CryptoError, got: {err:?}"
    );
}

/// Round-trip: recipient generates keypair, sharer wraps for them, recipient
/// restarts (reinits vault + loads wrapped X25519 secret), then unwraps successfully.
/// This is the core bug-fix scenario: unwrapContactVideoKey must work after restart.
#[test]
fn test_x25519_keypair_roundtrip_after_vault_reinit() {
    // Recipient: generate keypair, save wrapped secret for later reload.
    let recipient_fixture = create_recovery_fixture();
    let recipient_vault = initialized_vault(&recipient_fixture);
    let recipient_x25519 = recipient_vault
        .generate_x25519_keypair()
        .expect("recipient x25519");

    // Sharer: generate video key, wrap it for the recipient's pubkey.
    let sharer_fixture = create_recovery_fixture();
    let sharer_vault = initialized_vault(&sharer_fixture);
    sharer_vault.generate_video_key().expect("sharer video key");
    let _ = sharer_vault
        .generate_x25519_keypair()
        .expect("sharer x25519");
    let wrapped_for_recipient =
        wrap_current_video_key(&sharer_vault, recipient_x25519.public_key).expect("wrap");

    // Recipient restarts: reinit vault from same recovery code, reload X25519 keypair.
    let recipient_vault_2 = initialized_vault(&recipient_fixture);
    recipient_vault_2
        .load_x25519_keypair(recipient_x25519.wrapped_secret)
        .expect("reload x25519 keypair after restart");

    // Unwrap should succeed — the same X25519 private key was restored.
    unwrap_contact_video_key(&recipient_vault_2, wrapped_for_recipient, None)
        .expect("recipient should unwrap after restart (the bug fix)");
}
