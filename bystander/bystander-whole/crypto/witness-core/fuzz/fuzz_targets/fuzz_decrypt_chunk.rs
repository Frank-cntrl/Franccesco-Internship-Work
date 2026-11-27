//! Fuzz target: decrypt_chunk with random bytes as encrypted chunk input.
//!
//! Sets up a valid vault with a library key and video key, then feeds
//! arbitrary bytes as the encrypted chunk data. The function must never
//! panic — only return clean Err variants.

#![no_main]

use libfuzzer_sys::fuzz_target;
use witness_core::chunk::{decrypt_chunk, EncryptedChunk};
use witness_core::vault::CryptoVault;

/// Create a vault initialized with a deterministic library key and video key.
///
/// Uses `initialize_from_cache` with a known cache key and a pre-built
/// encrypted blob containing a 32-byte library key. This is deterministic
/// so the fuzzer does not waste cycles on vault setup.
fn make_vault_with_video_key() -> CryptoVault {
    use aes_gcm::aead::{Aead, KeyInit};
    use aes_gcm::{Aes256Gcm, Nonce};

    // Fixed 32-byte cache key (deterministic for fuzzing)
    let cache_key = [0xAA_u8; 32];

    // Fixed 32-byte library key
    let library_key = [0xBB_u8; 32];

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

    // Generate a video key so decrypt_chunk has a key to derive from
    vault
        .generate_video_key()
        .expect("video key generation must succeed");

    vault
}

fuzz_target!(|data: &[u8]| {
    let vault = make_vault_with_video_key();

    // Feed arbitrary bytes as the encrypted chunk data.
    // This should NEVER panic — only return Err.
    let chunk = EncryptedChunk {
        data: data.to_vec(),
    };

    let _ = decrypt_chunk(&vault, "fuzz-video-id", 0, &chunk);
});
