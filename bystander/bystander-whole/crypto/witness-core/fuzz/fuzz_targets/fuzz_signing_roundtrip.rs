//! Fuzz target: sign and verify with arbitrary payloads.
//!
//! Sets up a vault with a signing keypair, signs arbitrary messages, and
//! verifies the signatures. Tests that no message content causes a panic
//! in the signing or verification path. Also tests verify() with random
//! garbage signatures and public keys.

#![no_main]

use libfuzzer_sys::fuzz_target;
use witness_core::signing::{verify, SigningAlgorithm};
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
    vault
}

fuzz_target!(|data: &[u8]| {
    // Test verify() with random garbage — must never panic
    if data.len() >= 96 {
        let message = &data[..32];
        let sig = &data[32..96];
        let pubkey = &data[96..];
        let _ = verify(SigningAlgorithm::Ed25519, pubkey, message, sig);
        let _ = verify(SigningAlgorithm::EcdsaP256, pubkey, message, sig);
    }

    // Test sign with valid vault — must never panic on any message
    let vault = make_vault();
    let pubkey = vault.generate_signing_keypair().expect("signing keypair");
    if let Ok(signature) = vault.sign(data) {
        // Verify with the correct key — should succeed
        let _ = verify(SigningAlgorithm::Ed25519, &pubkey, data, &signature);
    }
});
