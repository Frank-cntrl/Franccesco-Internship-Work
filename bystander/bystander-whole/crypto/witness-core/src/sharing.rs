//! X25519 key wrapping for trusted contacts (D8, D22, D24).
//!
//! Per-contact X25519 key wrapping: the sharer wraps their per-video key
//! to each contact's X25519 public key using ECDH + HKDF + AES-256-GCM.
//! The contact unwraps with their matching private key.
//!
//! Wire format of wrapped blob:
//! `sharer_pubkey(32) || nonce(12) || ciphertext(32) || auth_tag(16)` = 92 bytes.
//!
//! The sharer's public key is embedded so the contact can compute the same
//! ECDH shared secret without out-of-band key exchange.
//!
//! HKDF derivation:
//! - IKM: ECDH shared secret (X25519 DH)
//! - Salt: b"witness-sharing-v1"
//! - Info: b"video-key-wrap"
//! - Output: 32-byte AES-256-GCM wrapping key

use aes_gcm::{
    Aes256Gcm, Nonce,
    aead::{Aead, KeyInit},
};
use hkdf::Hkdf;
use rand::RngCore;
use rand::rngs::OsRng;
use sha2::Sha256;
use x25519_dalek::{PublicKey as X25519PublicKey, StaticSecret as X25519StaticSecret};
use zeroize::{Zeroize, Zeroizing};

use crate::vault::CryptoVault;
use crate::{Result, WitnessError};

/// AES-256-GCM nonce size in bytes.
const NONCE_SIZE: usize = 12;

/// X25519 public key size in bytes.
const X25519_PUBKEY_SIZE: usize = 32;

/// AES-256-GCM key size in bytes.
const KEY_SIZE: usize = 32;

/// Minimum wrapped blob size: sharer_pubkey(32) + nonce(12) + auth_tag(16) = 60 bytes.
/// With a 32-byte video key plaintext, total is 92 bytes.
const MIN_WRAPPED_SIZE: usize = X25519_PUBKEY_SIZE + NONCE_SIZE + 16;

/// HKDF salt for sharing key derivation.
const SHARING_HKDF_SALT: &[u8] = b"witness-sharing-v1";

/// HKDF info for video key wrapping.
const SHARING_HKDF_INFO: &[u8] = b"video-key-wrap";

/// HKDF info for per-inbox key derivation.
const INBOX_HKDF_INFO: &[u8] = b"witness-inbox-key";

/// Wrap the vault's current video key for a specific contact.
///
/// Performs:
/// 1. ECDH: `X25519(our_private, contact_pubkey)` to get shared secret
/// 2. HKDF-SHA256 to derive a 32-byte wrapping key
/// 3. AES-256-GCM encrypt the video key with a random nonce
///
/// Returns wire format: `sharer_pubkey(32) || nonce(12) || ciphertext(32) || auth_tag(16)` = 92 bytes.
///
/// The sharer's public key is included so the contact can compute the same
/// ECDH shared secret during unwrap without out-of-band key exchange.
///
/// # Errors
/// - `VaultNotInitialized` if the vault has no library key
/// - `CryptoError` if no video key is loaded,
///   or `contact_pubkey` is not exactly 32 bytes
pub fn wrap_current_video_key(vault: &CryptoVault, contact_pubkey: Vec<u8>) -> Result<Vec<u8>> {
    // Validate vault is initialized
    if !vault.is_initialized() {
        return Err(WitnessError::VaultNotInitialized);
    }

    // Validate contact pubkey length
    if contact_pubkey.len() != X25519_PUBKEY_SIZE {
        return Err(WitnessError::InvalidInput(format!(
            "contact public key must be {} bytes, got {}",
            X25519_PUBKEY_SIZE,
            contact_pubkey.len()
        )));
    }

    // Generate a FRESH ephemeral X25519 keypair for this wrap call.
    // The ephemeral private key is used for ECDH and discarded after this function.
    // The ephemeral public key is embedded in the blob so the contact can compute
    // the same ECDH shared secret during unwrap.
    // This eliminates sender linkability: each blob has a unique, unlinkable pubkey.
    let ephemeral_secret = X25519StaticSecret::random_from_rng(OsRng);
    let ephemeral_public = X25519PublicKey::from(&ephemeral_secret);

    // Get the video key from the vault (copies bytes to release lock)
    let video_key = vault
        .video_key_bytes()
        .ok_or_else(|| WitnessError::InvalidInput("no video key loaded".to_string()))?;

    // Parse contact public key
    let contact_pk_bytes: [u8; 32] = contact_pubkey
        .try_into()
        .map_err(|_| WitnessError::CryptoError)?;
    let contact_pk = X25519PublicKey::from(contact_pk_bytes);

    // ECDH: compute shared secret using ephemeral private key
    let shared_secret = ephemeral_secret.diffie_hellman(&contact_pk);

    // HKDF-SHA256: derive wrapping key
    let wrapping_key = derive_wrapping_key(shared_secret.as_bytes())?;

    // AES-256-GCM encrypt the video key
    let cipher =
        Aes256Gcm::new_from_slice(wrapping_key.as_ref()).map_err(|_| WitnessError::CryptoError)?;

    let mut nonce_bytes = [0u8; NONCE_SIZE];
    OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);

    let ciphertext_with_tag = cipher
        .encrypt(nonce, video_key.as_ref())
        .map_err(|_| WitnessError::CryptoError)?;

    // Build wire format: ephemeral_pubkey(32) || nonce(12) || ciphertext+tag
    let mut blob = Vec::with_capacity(X25519_PUBKEY_SIZE + NONCE_SIZE + ciphertext_with_tag.len());
    blob.extend_from_slice(ephemeral_public.as_bytes());
    blob.extend_from_slice(&nonce_bytes);
    blob.extend_from_slice(&ciphertext_with_tag);

    Ok(blob)
}

/// Unwrap a contact-wrapped video key and load it into the vault.
///
/// The wrapped blob format is: `sharer_pubkey(32) || nonce(12) || ciphertext(32) || auth_tag(16)`.
///
/// Performs:
/// 1. Extract sharer's public key from the blob
/// 2. Select our private key: if `inbox_id` is Some, derive a per-inbox keypair;
///    otherwise use the root X25519 private key
/// 3. ECDH: `X25519(our_private, sharer_pubkey)` to get shared secret
/// 4. HKDF-SHA256 to derive the same wrapping key
/// 5. AES-256-GCM decrypt to recover the video key
/// 6. Load the video key into the vault
///
/// # Errors
/// - `VaultNotInitialized` if the vault has no library key
/// - `CryptoError` if no X25519 keypair is loaded, the blob is too short,
///   corrupted, or encrypted with a different key (wrong ECDH shared secret)
pub fn unwrap_contact_video_key(
    vault: &CryptoVault,
    wrapped_key: Vec<u8>,
    inbox_id: Option<String>,
) -> Result<()> {
    // Validate vault is initialized
    if !vault.is_initialized() {
        return Err(WitnessError::VaultNotInitialized);
    }

    // Validate minimum wrapped blob size
    if wrapped_key.len() < MIN_WRAPPED_SIZE {
        return Err(WitnessError::CryptoError);
    }

    // Get our X25519 keypair bytes from the vault (copies to release lock)
    let (root_secret_bytes, _root_public) = vault
        .x25519_keypair_bytes()
        .ok_or(WitnessError::CryptoError)?;

    // Extract sharer's public key from the blob (first 32 bytes)
    let sharer_pk_bytes: [u8; 32] = wrapped_key[..X25519_PUBKEY_SIZE]
        .try_into()
        .map_err(|_| WitnessError::CryptoError)?;
    let sharer_pk = X25519PublicKey::from(sharer_pk_bytes);

    // Select our private key based on inbox_id
    let shared_secret = match inbox_id {
        Some(ref id) => {
            // Derive per-inbox private key via HKDF from root secret
            let inbox_secret = derive_inbox_private_key_from_bytes(&root_secret_bytes, id)?;
            inbox_secret.diffie_hellman(&sharer_pk)
        }
        None => {
            // Use root X25519 private key
            let root_secret = X25519StaticSecret::from(*root_secret_bytes);
            root_secret.diffie_hellman(&sharer_pk)
        }
    };

    // HKDF-SHA256: derive wrapping key (same as wrap side)
    let wrapping_key = derive_wrapping_key(shared_secret.as_bytes())?;

    // Parse nonce and ciphertext from the blob
    let nonce_start = X25519_PUBKEY_SIZE;
    let nonce_end = nonce_start + NONCE_SIZE;
    let nonce = Nonce::from_slice(&wrapped_key[nonce_start..nonce_end]);
    let ciphertext_with_tag = &wrapped_key[nonce_end..];

    // AES-256-GCM decrypt the video key
    let cipher =
        Aes256Gcm::new_from_slice(wrapping_key.as_ref()).map_err(|_| WitnessError::CryptoError)?;

    // Wrap in Zeroizing so decrypted video key bytes are zeroed on drop (FN-4 review fix).
    let decrypted = Zeroizing::new(
        cipher
            .decrypt(nonce, ciphertext_with_tag)
            .map_err(|_| WitnessError::CryptoError)?,
    );

    // Validate decrypted video key is exactly 32 bytes and load into vault.
    // key_array is zeroed on drop via Zeroizing (FN-4 review fix).
    if decrypted.len() != KEY_SIZE {
        return Err(WitnessError::CryptoError);
    }
    let mut key_array = Zeroizing::new([0u8; KEY_SIZE]);
    key_array.copy_from_slice(&decrypted);
    vault.load_video_key_raw(key_array);

    Ok(())
}

/// Derive a per-inbox X25519 keypair deterministically.
///
/// Uses HKDF-SHA256:
/// - IKM: root X25519 private key bytes
/// - Salt: `inbox_id.as_bytes()` (UTF-8)
/// - Info: `b"witness-inbox-key"`
/// - Output: 32 bytes, clamped to a valid X25519 scalar
///
/// Returns the 32-byte derived public key. The derived private key is
/// computed internally and never exposed.
///
/// This enables unlinkability: different inboxes produce different public
/// keys, so the server cannot correlate a contact's inboxes across sharers.
///
/// # Errors
/// - `VaultNotInitialized` if the vault has no library key
/// - `CryptoError` if no X25519 keypair is loaded or HKDF expansion fails
pub fn derive_inbox_x25519_keypair(vault: &CryptoVault, inbox_id: &str) -> Result<Vec<u8>> {
    // Validate vault is initialized
    if !vault.is_initialized() {
        return Err(WitnessError::VaultNotInitialized);
    }

    // Get root X25519 keypair bytes (copies to release lock)
    let (root_secret_bytes, _root_public) = vault
        .x25519_keypair_bytes()
        .ok_or(WitnessError::CryptoError)?;

    // Derive per-inbox private key
    let inbox_secret = derive_inbox_private_key_from_bytes(&root_secret_bytes, inbox_id)?;

    // Compute public key from derived private key
    let inbox_public = X25519PublicKey::from(&inbox_secret);

    Ok(inbox_public.as_bytes().to_vec())
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/// Derive the AES-256-GCM wrapping key from an ECDH shared secret.
///
/// HKDF-SHA256(ikm=shared_secret, salt=b"witness-sharing-v1", info=b"video-key-wrap")
fn derive_wrapping_key(shared_secret: &[u8]) -> Result<Zeroizing<[u8; KEY_SIZE]>> {
    let hk = Hkdf::<Sha256>::new(Some(SHARING_HKDF_SALT), shared_secret);

    let mut okm = Zeroizing::new([0u8; KEY_SIZE]);
    hk.expand(SHARING_HKDF_INFO, okm.as_mut())
        .map_err(|_| WitnessError::CryptoError)?;

    Ok(okm)
}

/// Derive a per-inbox X25519 private key from root secret bytes.
///
/// HKDF-SHA256(ikm=root_secret_bytes, salt=inbox_id.as_bytes(), info=b"witness-inbox-key")
///
/// The 32-byte output is used directly as a `StaticSecret`. The x25519-dalek
/// crate applies clamping internally when performing DH operations.
fn derive_inbox_private_key_from_bytes(
    root_secret_bytes: &[u8; 32],
    inbox_id: &str,
) -> Result<X25519StaticSecret> {
    let hk = Hkdf::<Sha256>::new(Some(inbox_id.as_bytes()), root_secret_bytes);

    let mut okm = [0u8; KEY_SIZE];
    hk.expand(INBOX_HKDF_INFO, &mut okm)
        .map_err(|_| WitnessError::CryptoError)?;

    // Construct a StaticSecret from the derived bytes.
    // x25519-dalek applies clamping during DH operations.
    let inbox_secret = X25519StaticSecret::from(okm);

    // Zero the intermediate key material using volatile writes
    // (Zeroize::zeroize prevents compiler from optimizing away the zeroing)
    okm.zeroize();

    Ok(inbox_secret)
}
