//! Fuzz target: encrypt a chunk (process_chunk) with random provenance JSON and video bytes.
//!
//! Sets up a valid vault with signing key and video key, then feeds arbitrary
//! bytes split into provenance_json and video_bytes. The function must never
//! panic — only return clean Err variants or a valid EncryptedChunk.

#![no_main]

use libfuzzer_sys::fuzz_target;
use witness_core::chunk::process_chunk;
use witness_core::vault::CryptoVault;

fn make_vault() -> CryptoVault {
    use aes_gcm::aead::{Aead, KeyInit};
    use aes_gcm::{Aes256Gcm, Nonce};

    let cache_key = [0xAA_u8; 32];
    let library_key = [0xBB_u8; 32];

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
    vault.generate_signing_keypair().expect("signing key");
    vault
}

fuzz_target!(|data: &[u8]| {
    let vault = make_vault();

    // Split fuzz input into provenance JSON and video bytes at midpoint
    let mid = data.len() / 2;
    let provenance_json = &data[..mid];
    let video_bytes = &data[mid..];

    let _ = process_chunk(
        &vault,
        "fuzz-video",
        0,
        video_bytes,
        None,
        provenance_json,
    );
});
