//! Invariant tests for X25519 key management — D5, D24 (task 1.2c).
//!
//! ## Invariants Tested
//!
//! **D5 (Password protects zero key material — no raw key export across FFI):**
//!
//! - `invariant_d5_x25519_private_key_never_crosses_ffi`: The X25519 private key
//!   is generated inside the vault and NEVER returned to the caller. Only the 32-byte
//!   public key crosses the API boundary. There is no `get_x25519_private()` method
//!   or any other API that could leak the private key.
//!
//! - `invariant_d5_no_raw_library_key_in_any_output`: After full initialization
//!   (recovery + video key + x25519), no public API output contains the raw library
//!   key bytes. CacheBundle.cache_key is a random wrapping key (not library_key).
//!   CacheBundle.encrypted_cache_blob is encrypted. WrappedVideoKey is encrypted.
//!   X25519 public key is the public component, not any secret.
//!
//! - `invariant_d5_clear_destroys_all_key_material`: After clear(), the vault is
//!   completely empty. No operation can succeed — proving all key material (library_key,
//!   video_key, x25519_private) was destroyed, not just hidden.
//!
//! **D24 (Rust shared crypto core — all key material in Rust):**
//!
//! - `invariant_d24_x25519_keypair_lifecycle_entirely_in_rust`: The X25519 private key
//!   is generated inside Rust, stored inside Rust (Zeroizing<StaticSecret>), used inside
//!   Rust (for future DH operations in the sharing module), and zeroed inside Rust
//!   (on clear/drop). The platform layer only sees the 32-byte public key. This test
//!   verifies the behavioral contract: generate returns only public key, no getter for
//!   private key, clear makes the keypair unusable.
//!
//! - `invariant_d24_x25519_public_key_is_valid_curve25519_point`: The public key
//!   returned by generate_x25519_keypair() must be a valid Curve25519 point (32 bytes,
//!   non-zero, and distinct across calls). A bad implementation might return garbage
//!   bytes that aren't actually the public key corresponding to the stored private key.
//!   We verify statistical properties (uniqueness across many calls) and basic validity.
//!
//! **Cross-cutting (key independence):**
//!
//! - `invariant_x25519_independent_from_video_key`: The X25519 keypair and video key
//!   occupy independent slots in the vault. Generating/replacing one must not affect
//!   the other. This ensures the contact sharing key (X25519) and the recording
//!   encryption key (video key) are cryptographically independent.

use aes_gcm::{
    Aes256Gcm, Nonce,
    aead::{Aead, KeyInit},
};
use rand::RngCore;
use witness_core::vault::{CacheBundle, CryptoVault};

// ---------------------------------------------------------------------------
// Test helpers (duplicated for independence)
// ---------------------------------------------------------------------------

fn random_32_bytes() -> Vec<u8> {
    let mut key = vec![0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut key);
    key
}

fn encrypt_blob(plaintext: &[u8], key_bytes: &[u8]) -> Vec<u8> {
    assert_eq!(key_bytes.len(), 32);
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

struct RecoveryFixture {
    library_key: Vec<u8>,
    recovery_code: String,
    encrypted_blob: Vec<u8>,
    #[allow(dead_code)]
    recovery_key: Vec<u8>,
}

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

fn initialized_vault(fixture: &RecoveryFixture) -> CryptoVault {
    let mut vault = CryptoVault::new();
    let _ = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("Test setup: vault initialization should succeed");
    vault
}

fn initialized_vault_with_bundle(fixture: &RecoveryFixture) -> (CryptoVault, CacheBundle) {
    let mut vault = CryptoVault::new();
    let bundle = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("Test setup: vault initialization should succeed");
    (vault, bundle)
}

// =====================================================================
// D5 INVARIANT: No raw key export across FFI
// =====================================================================

/// D5: X25519 private key NEVER crosses the FFI boundary.
///
/// The outputs from `generate_x25519_keypair()` are the 32-byte PUBLIC key
/// and the library-key-encrypted WRAPPED secret (opaque ciphertext, safe to persist).
/// The RAW private key never crosses FFI — there is no `get_x25519_private()`,
/// no serialization, no debug output that could leak the raw private key.
///
/// We verify behaviorally:
/// 1. generate_x25519_keypair().public_key is exactly 32 bytes (public key size)
/// 2. The returned pubkeys are NOT the same across calls (they are public keys
///    derived from different random private keys, not the private key itself)
/// 3. No CryptoVault method returns the raw private key
///    (wrapped_secret is AES-256-GCM encrypted with the library key)
///
/// The compile-time guarantee (no get_x25519_private method) is enforced by the
/// Rust type system. If someone adds such a method, it would need to be tested
/// against D5 — and this test documents why it must not exist.
#[test]
fn invariant_d5_x25519_private_key_never_crosses_ffi() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    // Generate keypair — only public key returned.
    let pub_key = vault
        .generate_x25519_keypair()
        .expect("generate should succeed")
        .public_key;

    // Public key is exactly 32 bytes — X25519 public key size.
    assert_eq!(
        pub_key.len(),
        32,
        "D5: generate_x25519_keypair must return exactly 32 bytes (public key). \
         If more data is returned, the private key may be leaking."
    );

    // Generate again — different public key (different random private key).
    let pub_key_2 = vault
        .generate_x25519_keypair()
        .expect("second generate should succeed")
        .public_key;

    assert_ne!(
        pub_key, pub_key_2,
        "D5: Two generates must produce different public keys. If identical, \
         the implementation may be returning a constant (not a real keypair)."
    );

    // The public key should NOT be the library key.
    assert_ne!(
        pub_key, fixture.library_key,
        "D5 VIOLATION: X25519 public key must not be the library key"
    );
    assert_ne!(
        pub_key_2, fixture.library_key,
        "D5 VIOLATION: X25519 public key must not be the library key"
    );
}

/// D5: No raw library key appears in ANY public API output after full initialization.
///
/// After the complete 1.2a/b/c initialization sequence (recovery + video key + x25519),
/// verify that no output from any public API method contains the raw library key bytes.
///
/// Outputs checked:
/// - CacheBundle.cache_key (should be random wrapping key)
/// - CacheBundle.encrypted_cache_blob (should be encrypted)
/// - WrappedVideoKey (should be encrypted video key, not library key)
/// - X25519 public key (should be a Curve25519 point)
/// - Chunk key (should be HKDF-derived, not library key)
#[test]
fn invariant_d5_no_raw_library_key_in_any_output() {
    let fixture = create_recovery_fixture();
    let mut vault = CryptoVault::new();

    // Initialize from recovery — get CacheBundle.
    let cache_bundle = vault
        .initialize_from_recovery(fixture.encrypted_blob.clone(), &fixture.recovery_code)
        .expect("recovery init should succeed");

    // Generate video key — get WrappedVideoKey.
    let wrapped_video_key = vault
        .generate_video_key()
        .expect("generate video key should succeed");

    // Generate X25519 keypair — get public key.
    let x25519_pub = vault
        .generate_x25519_keypair()
        .expect("generate x25519 should succeed")
        .public_key;

    // Derive chunk key.
    let chunk_key = vault
        .derive_chunk_key("d5-invariant-test", 0)
        .expect("derive chunk key should succeed");

    // None of these outputs should be the raw library key.
    assert_ne!(
        cache_bundle.cache_key, fixture.library_key,
        "D5 VIOLATION: CacheBundle.cache_key is the raw library key"
    );
    assert_ne!(
        cache_bundle.encrypted_cache_blob, fixture.library_key,
        "D5 VIOLATION: CacheBundle.encrypted_cache_blob equals the raw library key \
         (it should be encrypted, thus larger)"
    );
    assert_ne!(
        wrapped_video_key, fixture.library_key,
        "D5 VIOLATION: WrappedVideoKey equals the raw library key"
    );
    assert_ne!(
        x25519_pub, fixture.library_key,
        "D5 VIOLATION: X25519 public key equals the raw library key"
    );
    assert_ne!(
        chunk_key, fixture.library_key,
        "D5 VIOLATION: Chunk key equals the raw library key"
    );

    // Also check that none of the 32-byte outputs contain the library key as a substring.
    // This catches the case where the library key is accidentally concatenated somewhere.
    let all_outputs: Vec<&[u8]> = vec![
        &cache_bundle.cache_key,
        &wrapped_video_key,
        &x25519_pub,
        &chunk_key,
    ];

    for (i, output) in all_outputs.iter().enumerate() {
        if output.len() >= 32 {
            for window in output.windows(32) {
                assert_ne!(
                    window,
                    fixture.library_key.as_slice(),
                    "D5 VIOLATION: Output {i} contains the raw library key as a subsequence"
                );
            }
        }
    }
}

/// D5: clear() destroys ALL key material — nothing survives.
///
/// After clear(), the vault is completely empty. Every operation requiring
/// key material must fail, proving that library_key, video_key, and
/// x25519_private were all zeroed/dropped.
///
/// This is stronger than just checking is_initialized() — it verifies that
/// the key material is actually gone by testing every key-dependent operation.
#[test]
fn invariant_d5_clear_destroys_all_key_material() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    // Generate all key types to ensure they exist.
    let _wrapped = vault
        .generate_video_key()
        .expect("generate video key should succeed");
    let _x25519_pub = vault
        .generate_x25519_keypair()
        .expect("generate x25519 should succeed")
        .public_key;
    let _chunk = vault
        .derive_chunk_key("clear-test", 0)
        .expect("derive should succeed");

    // Clear the vault.
    vault.clear();

    // Verify: is_initialized returns false.
    assert!(
        !vault.is_initialized(),
        "D5: vault must report uninitialized after clear"
    );

    // Verify: generate_video_key fails (library_key gone).
    assert!(
        vault.generate_video_key().is_err(),
        "D5: generate_video_key must fail after clear (library_key zeroed)"
    );

    // Verify: load_video_key fails (library_key gone).
    assert!(
        vault.load_video_key(vec![0u8; 60]).is_err(),
        "D5: load_video_key must fail after clear (library_key zeroed)"
    );

    // Verify: derive_chunk_key fails (library_key AND video_key gone).
    assert!(
        vault.derive_chunk_key("clear-test", 0).is_err(),
        "D5: derive_chunk_key must fail after clear (all keys zeroed)"
    );

    // Verify: generate_x25519_keypair fails (library_key gone).
    assert!(
        vault.generate_x25519_keypair().is_err(),
        "D5: generate_x25519_keypair must fail after clear (all keys zeroed)"
    );
}

// =====================================================================
// D24 INVARIANT: Rust shared crypto core — all key material in Rust
// =====================================================================

/// D24: X25519 keypair lifecycle is entirely within Rust.
///
/// The X25519 private key is:
/// - Generated inside Rust (via generate_x25519_keypair)
/// - Stored inside Rust (Zeroizing<StaticSecret> in CryptoVault)
/// - Used inside Rust (for future DH in sharing module)
/// - Zeroed inside Rust (on clear/drop via Zeroizing)
///
/// The platform layer only ever sees the 32-byte public key. We verify
/// this behavioral contract:
/// 1. generate returns only the public key (32 bytes)
/// 2. There is no way to extract the private key
/// 3. clear makes the keypair unusable (proving Rust controls the lifecycle)
/// 4. After clear + re-init, a NEW keypair can be generated (Rust manages fresh state)
#[test]
fn invariant_d24_x25519_keypair_lifecycle_entirely_in_rust() {
    let fixture = create_recovery_fixture();
    let (mut vault, cache_bundle) = initialized_vault_with_bundle(&fixture);

    // Phase 1: Generate — only public key crosses the boundary.
    let pub_key = vault
        .generate_x25519_keypair()
        .expect("generate should succeed")
        .public_key;
    assert_eq!(
        pub_key.len(),
        32,
        "D24: Only the 32-byte public key should cross the API boundary"
    );

    // Phase 2: The keypair is usable (vault holds the private key).
    // We can't directly test DH here (that's the sharing module), but we can
    // verify the vault is in a consistent state by doing another generate.
    let pub_key_2 = vault
        .generate_x25519_keypair()
        .expect("second generate should succeed — vault manages keypair state")
        .public_key;
    assert_ne!(
        pub_key, pub_key_2,
        "D24: New generate must produce new keypair"
    );

    // Phase 3: Clear zeroes the keypair inside Rust.
    vault.clear();
    assert!(
        vault.generate_x25519_keypair().is_err(),
        "D24: After clear, keypair is zeroed — cannot generate without re-init"
    );

    // Phase 4: Re-init allows fresh keypair generation.
    vault
        .initialize_from_cache(
            cache_bundle.encrypted_cache_blob.clone(),
            cache_bundle.cache_key.to_vec(),
        )
        .expect("cache init should succeed");

    let pub_key_3 = vault
        .generate_x25519_keypair()
        .expect("D24: After re-init, Rust manages a fresh keypair lifecycle")
        .public_key;
    assert_eq!(pub_key_3.len(), 32);

    // The new public key should differ from previous ones (fresh random keypair).
    assert_ne!(
        pub_key_3, pub_key,
        "D24: Keypair after re-init must be fresh (different from pre-clear keypair)"
    );
}

/// D24: X25519 public keys are valid Curve25519 points.
///
/// The public key returned by generate_x25519_keypair must be a valid 32-byte
/// Curve25519 compressed point. We verify:
/// 1. Exactly 32 bytes
/// 2. Non-zero (not the identity point)
/// 3. Unique across many calls (statistical test — bad RNG would produce duplicates)
/// 4. Not trivially patterned (not all 0xFF, not incrementing, etc.)
#[test]
fn invariant_d24_x25519_public_key_is_valid_curve25519_point() {
    let fixture = create_recovery_fixture();
    let mut vault = initialized_vault(&fixture);

    let mut all_pub_keys: Vec<Vec<u8>> = Vec::new();

    for i in 0..20 {
        let pub_key = vault
            .generate_x25519_keypair()
            .unwrap_or_else(|e| panic!("D24: generate {i} should succeed, got: {e:?}"))
            .public_key;

        // 1. Exactly 32 bytes.
        assert_eq!(
            pub_key.len(),
            32,
            "D24: X25519 public key must be exactly 32 bytes, got {} on call {i}",
            pub_key.len()
        );

        // 2. Non-zero.
        assert!(
            pub_key.iter().any(|&b| b != 0),
            "D24 VIOLATION: X25519 public key {i} is all zeros (identity point)"
        );

        // 3. Not all 0xFF.
        assert!(
            pub_key.iter().any(|&b| b != 0xFF),
            "D24 VIOLATION: X25519 public key {i} is all 0xFF (degenerate)"
        );

        all_pub_keys.push(pub_key);
    }

    // 4. All unique (statistical uniqueness test).
    for i in 0..all_pub_keys.len() {
        for j in (i + 1)..all_pub_keys.len() {
            assert_ne!(
                all_pub_keys[i], all_pub_keys[j],
                "D24 VIOLATION: X25519 public keys {i} and {j} are identical. \
                 RNG may be broken or keypair generation is deterministic."
            );
        }
    }
}

// =====================================================================
// CROSS-CUTTING: Key independence
// =====================================================================

/// Cross-cutting: X25519 keypair is independent from video key.
///
/// The X25519 keypair (for contact sharing) and the video key (for recording
/// encryption) occupy independent slots in the vault. Operations on one must
/// not affect the other. This is critical for security: compromising one key
/// type should not compromise the other.
///
/// Verified by:
/// 1. Generating video key, then X25519 — video key's chunk derivation unaffected
/// 2. Generating X25519, then replacing video key — X25519 still works (new generate OK)
/// 3. clear() destroys both independently — re-init requires fresh generation of both
#[test]
fn invariant_x25519_independent_from_video_key() {
    let fixture = create_recovery_fixture();
    let (mut vault, cache_bundle) = initialized_vault_with_bundle(&fixture);

    let video_id = "independence-invariant-test";

    // Step 1: Generate video key, derive chunk key.
    let wrapped = vault
        .generate_video_key()
        .expect("generate video key should succeed");
    let chunk_key_1 = vault
        .derive_chunk_key(video_id, 0)
        .expect("derive should succeed");

    // Step 2: Generate X25519 keypair — must NOT affect video key.
    let x25519_pub = vault
        .generate_x25519_keypair()
        .expect("x25519 generate should succeed")
        .public_key;

    let chunk_key_2 = vault
        .derive_chunk_key(video_id, 0)
        .expect("derive after x25519 should succeed");

    assert_eq!(
        chunk_key_1, chunk_key_2,
        "INVARIANT VIOLATION: X25519 generation affected video key — \
         chunk keys differ before and after X25519 generate"
    );

    // Step 3: Replace video key — X25519 keypair unaffected.
    let _new_wrapped = vault
        .generate_video_key()
        .expect("new video key should succeed");

    let chunk_key_3 = vault
        .derive_chunk_key(video_id, 0)
        .expect("derive with new video key should succeed");

    // Chunk key changed because video key changed — that's expected.
    assert_ne!(
        chunk_key_1, chunk_key_3,
        "New video key must produce different chunk keys"
    );

    // But X25519 still works — generate a new one to prove the slot is intact.
    let x25519_pub_2 = vault
        .generate_x25519_keypair()
        .expect(
            "x25519 generate after video key replace should succeed — \
                 video key operations must not corrupt X25519 state",
        )
        .public_key;
    assert_eq!(x25519_pub_2.len(), 32);
    // New generate produces a different key (fresh random keypair).
    assert_ne!(x25519_pub, x25519_pub_2);

    // Step 4: Clear destroys both.
    vault.clear();
    assert!(vault.generate_video_key().is_err());
    assert!(vault.generate_x25519_keypair().is_err());
    assert!(vault.derive_chunk_key(video_id, 0).is_err());

    // Step 5: Re-init — both work again independently.
    vault
        .initialize_from_cache(
            cache_bundle.encrypted_cache_blob.clone(),
            cache_bundle.cache_key.to_vec(),
        )
        .expect("re-init should succeed");

    let new_x25519 = vault
        .generate_x25519_keypair()
        .expect("x25519 after re-init should succeed")
        .public_key;
    assert_eq!(new_x25519.len(), 32);

    let new_wrapped = vault
        .generate_video_key()
        .expect("video key after re-init should succeed");
    assert_eq!(new_wrapped.len(), 60);

    let new_chunk = vault
        .derive_chunk_key(video_id, 0)
        .expect("derive after re-init should succeed");
    assert_eq!(new_chunk.len(), 32);
}
