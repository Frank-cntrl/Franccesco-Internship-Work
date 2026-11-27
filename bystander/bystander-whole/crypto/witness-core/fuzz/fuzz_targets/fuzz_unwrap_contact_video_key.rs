//! Fuzz target: unwrap_contact_video_key with random bytes as wrapped key.
//!
//! Sets up a valid vault with a library key and X25519 keypair, then feeds
//! arbitrary bytes as the wrapped key blob. The function must never panic —
//! only return clean Err variants.

#![no_main]

use libfuzzer_sys::fuzz_target;
use witness_core::sharing::unwrap_contact_video_key;
use witness_core::vault::CryptoVault;

/// Create a vault initialized with a deterministic library key and X25519 keypair.
///
/// Uses `initialize_from_cache` with a known cache key and a pre-built
/// encrypted blob containing a 32-byte library key. Generates an X25519
/// keypair so `unwrap_contact_video_key` can attempt ECDH.
fn make_vault_with_x25519() -> CryptoVault {
    use aes_gcm::aead::{Aead, KeyInit};
    use aes_gcm::{Aes256Gcm, Nonce};

    // Fixed 32-byte cache key (deterministic for fuzzing)
    let cache_key = [0xCC_u8; 32];

    // Fixed 32-byte library key
    let library_key = [0xDD_u8; 32];

    // Encrypt library key with cache key (wire format: nonce(12) || ciphertext || auth_tag(16))
    let cipher = Aes256Gcm::new_from_slice(&cache_key).unwrap();
    let nonce_bytes = [0x00_u8; 12];
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext = cipher.encrypt(nonce, library_key.as_ref()).unwrap();

    let mut cache_blob = Vec::with_capacity(12 + ciphertext.len());
    cache_blob.extend_from_slice(&nonce_bytes);
    cache_blob.extend_from_slice(&ciphertext);

    let mut vault = CryptoVault::new();
    vault
        .initialize_from_cache(cache_blob, cache_key.to_vec())
        .expect("vault init must succeed with valid inputs");

    // Generate X25519 keypair so unwrap has a private key for ECDH
    vault
        .generate_x25519_keypair()
        .expect("x25519 keypair generation must succeed");

    vault
}

fuzz_target!(|data: &[u8]| {
    let mut vault = make_vault_with_x25519();

    // Feed arbitrary bytes as the wrapped key blob.
    // This should NEVER panic — only return Err.
    let _ = unwrap_contact_video_key(&mut vault, data.to_vec(), None);

    // Also try with an inbox_id to exercise the per-inbox derivation path
    let _ = unwrap_contact_video_key(&mut vault, data.to_vec(), Some("fuzz-inbox".to_string()));
});
