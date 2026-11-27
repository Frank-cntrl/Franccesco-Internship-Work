//! Fuzz target: wrap→unwrap sharing round-trip correctness oracle.
//!
//! Creates two vaults (sharer and contact), wraps the sharer's video key
//! for the contact's public key, then unwraps on the contact's vault.
//! Verifies correctness by encrypting a chunk on the sharer's vault and
//! decrypting it on the contact's vault (which now has the same video key).

#![no_main]

use libfuzzer_sys::fuzz_target;
use witness_core::chunk::{decrypt_chunk, process_chunk};
use witness_core::sharing::{unwrap_contact_video_key, wrap_current_video_key};
use witness_core::vault::CryptoVault;

fn make_vault(cache_key: [u8; 32], library_key: [u8; 32]) -> CryptoVault {
    use aes_gcm::aead::{Aead, KeyInit};
    use aes_gcm::{Aes256Gcm, Nonce};

    let cipher = Aes256Gcm::new_from_slice(&cache_key).unwrap();
    let nonce_bytes = [0x00_u8; 12];
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext = cipher.encrypt(nonce, library_key.as_ref()).unwrap();

    let mut cache_blob = Vec::with_capacity(12 + ciphertext.len());
    cache_blob.extend_from_slice(&nonce_bytes);
    cache_blob.extend_from_slice(&ciphertext);

    let vault = CryptoVault::new();
    vault
        .initialize_from_cache(cache_blob, cache_key.to_vec())
        .expect("vault init");
    vault
}

fuzz_target!(|data: &[u8]| {
    if data.len() < 2 {
        return;
    }

    // Sharer vault: generates video key and signing keypair
    let sharer = make_vault([0xAA; 32], [0xBB; 32]);
    sharer.generate_video_key().expect("sharer video key");
    sharer
        .generate_signing_keypair()
        .expect("sharer signing key");

    // Contact vault: generates X25519 keypair
    let contact = make_vault([0xCC; 32], [0xDD; 32]);
    let contact_pubkey = contact
        .generate_x25519_keypair()
        .expect("contact x25519 keypair")
        .public_key;

    // Wrap the sharer's video key for the contact
    let wrapped = wrap_current_video_key(&sharer, contact_pubkey).expect("wrap must succeed");

    // Unwrap on the contact's vault (root key, no inbox derivation)
    unwrap_contact_video_key(&contact, wrapped, None).expect("unwrap must succeed");

    // Correctness oracle: encrypt a chunk on sharer, decrypt on contact.
    // If the video key transferred correctly, both vaults derive the same chunk key.
    let video_id = "fuzz-sharing-test";
    let chunk_index = 0u32;

    // Use fuzz data as provenance + video content
    let split = (data[0] as usize) % (data.len() - 1) + 1;
    let provenance_json = &data[1..split];
    let video_bytes = &data[split..];

    let encrypted = process_chunk(
        &sharer,
        video_id,
        chunk_index,
        video_bytes,
        None,
        provenance_json,
    )
    .expect("encrypt must succeed");

    // Decrypt with contact's vault — must succeed if key transferred correctly
    let decrypted = decrypt_chunk(&contact, video_id, chunk_index, &encrypted)
        .expect("contact decrypt must succeed — video key should match");

    assert_eq!(decrypted.video_bytes, video_bytes, "video_bytes mismatch");
    assert_eq!(
        decrypted.provenance_json, provenance_json,
        "provenance_json mismatch"
    );
});
