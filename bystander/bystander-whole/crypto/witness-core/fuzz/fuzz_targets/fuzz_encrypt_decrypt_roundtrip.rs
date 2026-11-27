//! Fuzz target: encrypt→decrypt round-trip correctness oracle.
//!
//! Encrypts a chunk with arbitrary provenance JSON and video bytes, then
//! decrypts it and verifies the round-trip preserves all fields. Catches
//! complementary bugs where encrypt and decrypt are wrong in matching ways.

#![no_main]

use libfuzzer_sys::fuzz_target;
use witness_core::chunk::{decrypt_chunk, process_chunk};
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
    if data.len() < 2 {
        return;
    }

    let vault = make_vault();

    // Use first byte as split point for provenance_json vs video_bytes
    let split = (data[0] as usize) % (data.len() - 1) + 1;
    let provenance_json = &data[1..split];
    let video_bytes = &data[split..];

    let video_id = "fuzz-roundtrip";
    let chunk_index = 0u32;

    // Encrypt
    let encrypted = match process_chunk(
        &vault,
        video_id,
        chunk_index,
        video_bytes,
        None,
        provenance_json,
    ) {
        Ok(enc) => enc,
        Err(_) => return,
    };

    // Decrypt — must succeed since we just encrypted with the same vault/keys
    let decrypted =
        decrypt_chunk(&vault, video_id, chunk_index, &encrypted).expect("decrypt must succeed");

    // Round-trip correctness: fields must match
    assert_eq!(
        decrypted.provenance_json, provenance_json,
        "provenance_json mismatch"
    );
    assert_eq!(decrypted.video_bytes, video_bytes, "video_bytes mismatch");
    // Signature was generated internally — just verify it's non-empty
    assert!(!decrypted.signature.is_empty(), "signature must be present");
});
