//! Fuzz target: wrap_current_video_key with random public keys.
//!
//! Sets up a valid vault with a video key and X25519 keypair, then feeds
//! arbitrary bytes as the contact's public key. Tests that invalid public
//! keys never cause panics — only clean Err returns.

#![no_main]

use libfuzzer_sys::fuzz_target;
use witness_core::sharing::wrap_current_video_key;
use witness_core::vault::CryptoVault;

fn make_vault() -> CryptoVault {
    use aes_gcm::aead::{Aead, KeyInit};
    use aes_gcm::{Aes256Gcm, Nonce};

    let cache_key = [0xEE_u8; 32];
    let library_key = [0xFF_u8; 32];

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
        .expect("vault init");
    vault.generate_video_key().expect("video key");
    vault.generate_x25519_keypair().expect("x25519 keypair");
    vault
}

fuzz_target!(|data: &[u8]| {
    let vault = make_vault();

    // Feed arbitrary bytes as contact public key — must never panic
    let _ = wrap_current_video_key(&vault, data.to_vec());
});
