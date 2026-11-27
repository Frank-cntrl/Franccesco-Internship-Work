#![forbid(unsafe_code)]
//! Witness cryptographic core library.
//!
//! Internal modules have well-defined boundaries so they can become
//! separate crates if needed — without re-auditing security-critical code.
//!
//! ## UniFFI FFI boundary
//!
//! This crate exposes a cross-platform FFI interface via UniFFI 0.29.
//! Types are annotated with proc-macros (`#[derive(uniffi::Object)]`,
//! `#[derive(uniffi::Record)]`, `#[derive(uniffi::Enum)]`).
//!
//! CryptoVault methods that take `&str`/`&[u8]` are NOT directly exported.
//! Instead, `#[uniffi::export]` free functions in this file wrap them with
//! UniFFI-compatible signatures (`String`/`Vec<u8>`). This preserves both
//! a Rust-ergonomic API (for tests and in-crate use) and a clean FFI boundary.
//!
//! Binding generation: `uniffi-bindgen generate --library <path> --language <lang>`

pub mod chunk;
pub mod error;
pub mod recovery;
pub mod sharing;
pub mod signing;
pub mod vault;

pub use error::{Result, WitnessError};

uniffi::setup_scaffolding!();

// ---------------------------------------------------------------------------
// UniFFI-exported free functions
//
// These wrap the module-level functions with UniFFI-compatible signatures
// (Vec<u8>/String instead of &[u8]/&str). The original functions remain
// available with ergonomic Rust signatures for in-crate and test use.
// ---------------------------------------------------------------------------

// --- Vault method wrappers (exposed as free functions across FFI) ---

/// Initialize the vault from a recovery-code-encrypted blob.
/// FFI wrapper for [`CryptoVault::initialize_from_recovery`].
#[uniffi::export]
pub fn initialize_from_recovery(
    vault: &vault::CryptoVault,
    blob: Vec<u8>,
    recovery_code: String,
) -> Result<vault::CacheBundle> {
    vault.initialize_from_recovery(blob, &recovery_code)
}

/// Initialize the vault from a cached blob and cache key.
/// FFI wrapper for [`CryptoVault::initialize_from_cache`].
#[uniffi::export]
pub fn initialize_from_cache(
    vault: &vault::CryptoVault,
    cache_blob: Vec<u8>,
    cache_key: Vec<u8>,
) -> Result<()> {
    vault.initialize_from_cache(cache_blob, cache_key)
}

/// Generate a random video key, wrap it, and store it in the vault.
/// FFI wrapper for [`CryptoVault::generate_video_key`].
#[uniffi::export]
pub fn generate_video_key(vault: &vault::CryptoVault) -> Result<Vec<u8>> {
    vault.generate_video_key()
}

/// Load a previously wrapped video key into the vault.
/// FFI wrapper for [`CryptoVault::load_video_key`].
#[uniffi::export]
pub fn load_video_key(vault: &vault::CryptoVault, wrapped_key: Vec<u8>) -> Result<()> {
    vault.load_video_key(wrapped_key)
}

// NOTE: derive_chunk_key is intentionally NOT exported across FFI (C2 security fix).
// Chunk key derivation is an internal operation — only process_chunk/decrypt_chunk
// need it, and they run inside the Rust boundary. Exposing it would let a
// compromised app layer extract raw chunk keys.

/// Generate a random Ed25519 signing keypair and store it in the vault.
/// FFI wrapper for [`CryptoVault::generate_signing_keypair`].
#[uniffi::export]
pub fn generate_signing_keypair(vault: &vault::CryptoVault) -> Result<Vec<u8>> {
    vault.generate_signing_keypair()
}

/// Sign a message with the vault's Ed25519 signing key.
/// FFI wrapper for [`CryptoVault::sign`].
#[uniffi::export]
pub fn sign(vault: &vault::CryptoVault, message: Vec<u8>) -> Result<Vec<u8>> {
    vault.sign(&message)
}

/// Generate a random X25519 keypair, wrap the secret with the library key, and store it in the vault.
#[uniffi::export]
pub fn generate_x25519_keypair(vault: &vault::CryptoVault) -> Result<vault::X25519KeypairResult> {
    vault.generate_x25519_keypair()
}

/// Load a previously wrapped X25519 keypair into the vault.
#[uniffi::export]
pub fn load_x25519_keypair(vault: &vault::CryptoVault, wrapped_secret: Vec<u8>) -> Result<()> {
    vault.load_x25519_keypair(wrapped_secret)
}

// --- Signing ---

/// Verify a signature against a public key and message, dispatching on algorithm.
#[uniffi::export]
pub fn verify(
    algorithm: signing::SigningAlgorithm,
    public_key: Vec<u8>,
    message: Vec<u8>,
    signature: Vec<u8>,
) -> Result<bool> {
    signing::verify(algorithm, &public_key, &message, &signature)
}

// --- Recovery ---

/// Generate a new 256-bit recovery code as Crockford Base32.
#[uniffi::export]
pub fn generate_recovery_code() -> String {
    recovery::generate_recovery_code()
}

/// Validate a recovery code string.
#[uniffi::export]
pub fn validate_recovery_code(code: String) -> bool {
    recovery::validate_recovery_code(&code)
}

/// Encrypt plaintext with a recovery code using AES-256-GCM.
#[uniffi::export]
pub fn wrap_with_recovery_code(plaintext: Vec<u8>, code: String) -> Result<Vec<u8>> {
    recovery::wrap_with_recovery_code(plaintext, &code)
}

/// Decrypt a contact backup blob and return its contents as a UTF-8 string.
#[uniffi::export]
pub fn unwrap_contact_backup(blob: Vec<u8>, code: String) -> Result<String> {
    recovery::unwrap_contact_backup(blob, &code)
}

/// Derive a reset_token from a recovery code using HKDF-SHA256 (D27).
#[uniffi::export]
pub fn derive_reset_token(code: String) -> Result<Vec<u8>> {
    recovery::derive_reset_token(&code)
}

/// Derive a blob_auth_token from a recovery code using HKDF-SHA256 (D27).
#[uniffi::export]
pub fn derive_blob_auth_token(code: String) -> Result<Vec<u8>> {
    recovery::derive_blob_auth_token(&code)
}

// --- Chunk ---

/// Encrypt a video chunk with provenance metadata and signature.
#[uniffi::export]
pub fn process_chunk(
    vault: &vault::CryptoVault,
    video_id: String,
    chunk_index: u32,
    video_bytes: Vec<u8>,
    external_signature: Option<Vec<u8>>,
    provenance_json: Vec<u8>,
) -> Result<chunk::EncryptedChunk> {
    let sig_ref = external_signature.as_deref();
    chunk::process_chunk(
        vault,
        &video_id,
        chunk_index,
        &video_bytes,
        sig_ref,
        &provenance_json,
    )
}

/// Decrypt an encrypted evidence chunk and extract all fields.
#[uniffi::export]
pub fn decrypt_chunk(
    vault: &vault::CryptoVault,
    video_id: String,
    chunk_index: u32,
    encrypted: chunk::EncryptedChunk,
) -> Result<chunk::DecryptedChunk> {
    chunk::decrypt_chunk(vault, &video_id, chunk_index, &encrypted)
}

// --- Chunk utility ---

/// Compute the signing input (provenance_json || video_bytes) for chunk signing.
/// FFI wrapper for [`chunk::compute_signing_input`].
#[uniffi::export]
pub fn compute_signing_input(provenance_json: Vec<u8>, video_bytes: Vec<u8>) -> Result<Vec<u8>> {
    chunk::compute_signing_input(&provenance_json, &video_bytes)
}

// --- Sharing ---

/// Wrap the vault's current video key for a specific contact.
#[uniffi::export]
pub fn wrap_current_video_key(
    vault: &vault::CryptoVault,
    contact_pubkey: Vec<u8>,
) -> Result<Vec<u8>> {
    sharing::wrap_current_video_key(vault, contact_pubkey)
}

/// Unwrap a contact-wrapped video key and load it into the vault.
#[uniffi::export]
pub fn unwrap_contact_video_key(
    vault: &vault::CryptoVault,
    wrapped: Vec<u8>,
    inbox_id: Option<String>,
) -> Result<()> {
    sharing::unwrap_contact_video_key(vault, wrapped, inbox_id)
}

/// Derive a per-inbox X25519 keypair deterministically.
#[uniffi::export]
pub fn derive_inbox_x25519_keypair(
    vault: &vault::CryptoVault,
    inbox_id: String,
) -> Result<Vec<u8>> {
    sharing::derive_inbox_x25519_keypair(vault, &inbox_id)
}

#[cfg(test)]
mod tests {
    #[test]
    fn it_builds() {
        assert!(true);
    }
}
