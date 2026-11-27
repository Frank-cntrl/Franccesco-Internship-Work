//! Fuzz target: derive_inbox_x25519_keypair with arbitrary inbox IDs.
//!
//! Sets up a vault with an X25519 keypair, then feeds arbitrary strings as
//! inbox_id. Tests that the HKDF derivation (which uses inbox_id as salt)
//! never panics on any input — including empty strings, null bytes, very
//! long strings, and non-ASCII UTF-8.

#![no_main]

use libfuzzer_sys::fuzz_target;
use witness_core::sharing::derive_inbox_x25519_keypair;
use witness_core::vault::CryptoVault;

fn make_vault() -> CryptoVault {
    use aes_gcm::aead::{Aead, KeyInit};
    use aes_gcm::{Aes256Gcm, Nonce};

    let cache_key = [0x11_u8; 32];
    let library_key = [0x22_u8; 32];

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
    vault.generate_x25519_keypair().expect("x25519 keypair");
    vault
}

fuzz_target!(|data: &[u8]| {
    let vault = make_vault();

    // Interpret fuzz bytes as a UTF-8 string (lossy)
    let inbox_id = String::from_utf8_lossy(data);

    // derive_inbox_x25519_keypair must never panic — only return Ok or Err
    let _ = derive_inbox_x25519_keypair(&vault, &inbox_id);
});
