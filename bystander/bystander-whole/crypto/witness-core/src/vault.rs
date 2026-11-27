//! CryptoVault: opaque handle for all key material.
//!
//! Platform code holds only a handle (u64 via UniFFI). All key material
//! lives inside the vault, wrapped in Zeroizing<> for automatic cleanup.
//!
//! Implements the cache key bootstrap pattern:
//! - Platform provides cache_key (from Keystore/Keychain)
//! - Vault decrypts library_key from encrypted blob
//! - library_key wraps per-video keys
//!
//! See docs/research/2026-02-10-vault-bootstrap-research.md
//!
//! ## Interior mutability for UniFFI
//!
//! UniFFI wraps `interface` objects in `Arc<T>`, so all methods must take `&self`.
//! CryptoVault uses `Mutex<VaultInner>` internally to provide safe mutation
//! through shared references. This is the standard pattern for UniFFI objects
//! with mutable state (Signal, Bitwarden, Mozilla).

use std::fmt;
use std::sync::Mutex;

use aes_gcm::{
    Aes256Gcm, Nonce,
    aead::{Aead, KeyInit},
};
use ed25519_dalek::{Signer, SigningKey};
use hkdf::Hkdf;
use rand::RngCore;
use rand::rngs::OsRng;
use sha2::Sha256;
use x25519_dalek::{PublicKey as X25519PublicKey, StaticSecret as X25519StaticSecret};
use zeroize::Zeroizing;

use crate::{Result, WitnessError};

/// Minimum blob size: nonce(12) + auth_tag(16) = 28 bytes.
/// Any blob smaller than this cannot be a valid AES-256-GCM ciphertext.
const MIN_BLOB_SIZE: usize = 12 + 16;

/// AES-256-GCM nonce size in bytes.
const NONCE_SIZE: usize = 12;

/// AES-256-GCM key size in bytes.
const KEY_SIZE: usize = 32;

/// Bytes that are zeroized on drop. Crosses FFI boundary as plain `Vec<u8>`.
///
/// This solves the E0509 problem: UniFFI Records cannot have custom Drop impls
/// (fields get moved out during FFI conversion), but individual fields CAN have
/// their own Drop. `Zeroizing<Vec<u8>>` handles zeroing automatically.
pub struct SecretBytes(Zeroizing<Vec<u8>>);

impl SecretBytes {
    pub fn new(data: Vec<u8>) -> Self {
        Self(Zeroizing::new(data))
    }
}

impl std::ops::Deref for SecretBytes {
    type Target = [u8];
    fn deref(&self) -> &[u8] {
        &self.0
    }
}

impl fmt::Debug for SecretBytes {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "[REDACTED {} bytes]", self.0.len())
    }
}

impl PartialEq for SecretBytes {
    fn eq(&self, other: &Self) -> bool {
        *self.0 == *other.0
    }
}

impl PartialEq<[u8; 32]> for SecretBytes {
    fn eq(&self, other: &[u8; 32]) -> bool {
        self.0.as_slice() == other
    }
}

impl PartialEq<SecretBytes> for [u8; 32] {
    fn eq(&self, other: &SecretBytes) -> bool {
        self.as_slice() == other.0.as_slice()
    }
}

impl PartialEq<Vec<u8>> for SecretBytes {
    fn eq(&self, other: &Vec<u8>) -> bool {
        self.0.as_slice() == other.as_slice()
    }
}

impl PartialEq<SecretBytes> for Vec<u8> {
    fn eq(&self, other: &SecretBytes) -> bool {
        self.as_slice() == other.0.as_slice()
    }
}

uniffi::custom_type!(SecretBytes, Vec<u8>, {
    try_lift: |val| Ok(SecretBytes(Zeroizing::new(val))),
    lower: |obj| obj.0.to_vec(),
});

/// Data returned to platform code after `initialize_from_recovery`.
///
/// Contains the cache key (random ephemeral) and the library key encrypted
/// with that cache key. The platform persists both in Keystore/Keychain.
///
/// **Security invariant (D5, D24):** Neither field contains the raw library key.
/// `cache_key` is a random wrapping key. `encrypted_cache_blob` is the library
/// key encrypted with `cache_key` in wire format: nonce(12) || ciphertext || auth_tag(16).
#[derive(uniffi::Record)]
pub struct CacheBundle {
    /// Library key encrypted with `cache_key`. Wire format: nonce(12) || ciphertext || auth_tag(16).
    pub encrypted_cache_blob: Vec<u8>,
    /// Random 32-byte key used to encrypt the library key for local caching.
    /// This is NOT the library key — it is a wrapping key.
    /// Zeroized on drop via `SecretBytes`.
    pub cache_key: SecretBytes,
}

impl fmt::Debug for CacheBundle {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("CacheBundle")
            .field("cache_key", &self.cache_key)
            .field("encrypted_cache_blob", &self.encrypted_cache_blob)
            .finish()
    }
}

/// Result of generating an X25519 keypair.
///
/// Contains the wrapped secret (encrypted with library key, safe to persist)
/// and the 32-byte public key. Mirrors the wrap pattern used by `generate_video_key`.
#[derive(Debug, uniffi::Record)]
pub struct X25519KeypairResult {
    /// X25519 secret encrypted with the library key. Wire format: nonce(12) || ciphertext || auth_tag(16).
    pub wrapped_secret: Vec<u8>,
    /// 32-byte X25519 public key.
    pub public_key: Vec<u8>,
}

/// Inner state of the CryptoVault, protected by a Mutex.
///
/// All key material lives here, wrapped in `Zeroizing` for automatic
/// zeroing on drop.
struct VaultInner {
    /// The 32-byte library key, or None if the vault is uninitialized.
    library_key: Option<Zeroizing<[u8; 32]>>,

    /// The active 32-byte video key, or None if no video key is loaded.
    video_key: Option<Zeroizing<[u8; 32]>>,

    /// Ed25519 signing keypair, or None if no keypair has been generated.
    /// With the `zeroize` feature enabled on `ed25519-dalek`, `SigningKey`
    /// implements `ZeroizeOnDrop` — key material is automatically zeroed when dropped.
    signing_keypair: Option<SigningKey>,

    /// X25519 keypair for contact sharing (D24).
    x25519_keypair: Option<(Zeroizing<X25519StaticSecret>, X25519PublicKey)>,
}

/// Opaque crypto vault holding all key material.
///
/// Platform code holds only a handle. All key material lives inside this struct,
/// protected by a Mutex for thread-safe access via UniFFI's `Arc<T>` wrapping.
///
/// **Security invariant (D24):** The library key NEVER crosses the FFI boundary.
/// It is born inside Rust (decrypted from blob) and stays inside Rust.
#[derive(uniffi::Object)]
pub struct CryptoVault {
    inner: Mutex<VaultInner>,
}

impl Default for CryptoVault {
    fn default() -> Self {
        Self::new()
    }
}

/// UniFFI-exported methods: constructor and simple methods that don't need
/// type conversion (no &str or &[u8] parameters).
#[uniffi::export]
impl CryptoVault {
    /// Create a new, uninitialized vault.
    #[uniffi::constructor]
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(VaultInner {
                library_key: None,
                video_key: None,
                signing_keypair: None,
                x25519_keypair: None,
            }),
        }
    }

    /// Returns whether the vault holds a library key.
    pub fn is_initialized(&self) -> bool {
        let inner = self.inner.lock().expect("vault lock poisoned");
        inner.library_key.is_some()
    }

    /// Zero and drop all key material.
    pub fn clear(&self) {
        let mut inner = self.inner.lock().expect("vault lock poisoned");
        inner.library_key = None;
        inner.video_key = None;
        inner.signing_keypair = None;
        inner.x25519_keypair = None;
    }
}

/// Rust-ergonomic methods: these take &str, &[u8], etc. for convenient use
/// from Rust code and tests. They are NOT exported via UniFFI directly —
/// free functions in lib.rs wrap them for the FFI boundary.
impl CryptoVault {
    /// Initialize the vault from a recovery-code-encrypted blob.
    ///
    /// This is the SOLE path to bootstrap a library key from scratch (D6).
    /// The recovery code string is a Crockford Base32 encoded 256-bit key
    /// (52 data chars + 1 check digit, optionally dash-separated). It is decoded
    /// to get a 32-byte AES-256-GCM key, which decrypts the blob to recover
    /// the library key.
    ///
    /// On success, generates a random cache key, re-encrypts the library key with it,
    /// and returns a `CacheBundle` for the platform to persist.
    ///
    /// # Errors
    /// - `VaultAlreadyInitialized` if the vault already holds a key
    /// - `InvalidRecoveryCode` if the code is malformed or fails check digit validation
    /// - `CryptoError` if decryption fails (wrong code, corrupted blob, etc.)
    /// - `InvalidInput` if the blob is too small to be valid
    pub fn initialize_from_recovery(
        &self,
        blob: Vec<u8>,
        recovery_code: &str,
    ) -> Result<CacheBundle> {
        let mut inner = self.inner.lock().expect("vault lock poisoned");

        if inner.library_key.is_some() {
            return Err(WitnessError::VaultAlreadyInitialized);
        }

        if blob.len() < MIN_BLOB_SIZE {
            return Err(WitnessError::CryptoError);
        }

        // Decode Crockford Base32 recovery code to 32 raw bytes (M1 security fix).
        // decode_recovery_code validates format, length, and mod-37 check digit.
        let recovery_key_bytes =
            Zeroizing::new(crate::recovery::decode_recovery_code(recovery_code)?);

        let library_key = decrypt_blob_as_key(&blob, recovery_key_bytes.as_ref())?;

        let cache_key = generate_random_key();
        let encrypted_cache_blob = encrypt_blob(library_key.as_ref(), cache_key.as_ref())?;

        inner.library_key = Some(library_key);

        Ok(CacheBundle {
            encrypted_cache_blob,
            cache_key: SecretBytes::new(cache_key.to_vec()),
        })
    }

    /// Initialize the vault from a cached blob and cache key.
    ///
    /// Used on subsequent app launches. The platform retrieves the cache key
    /// from Keystore/Keychain and the encrypted blob from local storage.
    pub fn initialize_from_cache(&self, cache_blob: Vec<u8>, cache_key: Vec<u8>) -> Result<()> {
        let mut inner = self.inner.lock().expect("vault lock poisoned");

        if inner.library_key.is_some() {
            return Err(WitnessError::VaultAlreadyInitialized);
        }

        if cache_key.len() != KEY_SIZE {
            return Err(WitnessError::CryptoError);
        }
        if cache_blob.len() < MIN_BLOB_SIZE {
            return Err(WitnessError::CryptoError);
        }

        inner.library_key = Some(decrypt_blob_as_key(&cache_blob, &cache_key)?);

        Ok(())
    }

    /// Generate a random 32-byte video key, wrap it with the library key, and
    /// store it as the active video key.
    ///
    /// Returns the wrapped video key in wire format:
    /// nonce(12) || ciphertext(32) || auth_tag(16) = 60 bytes.
    pub fn generate_video_key(&self) -> Result<Vec<u8>> {
        let mut inner = self.inner.lock().expect("vault lock poisoned");

        let library_key = inner
            .library_key
            .as_ref()
            .ok_or(WitnessError::VaultNotInitialized)?;

        let video_key_raw = generate_random_key();
        let wrapped = encrypt_blob(video_key_raw.as_ref(), library_key.as_ref())?;
        inner.video_key = Some(video_key_raw);

        Ok(wrapped)
    }

    /// Load a previously wrapped video key into the vault.
    pub fn load_video_key(&self, wrapped_key: Vec<u8>) -> Result<()> {
        let mut inner = self.inner.lock().expect("vault lock poisoned");

        let library_key = inner
            .library_key
            .as_ref()
            .ok_or(WitnessError::VaultNotInitialized)?;

        if wrapped_key.len() < MIN_BLOB_SIZE {
            return Err(WitnessError::CryptoError);
        }

        inner.video_key = Some(decrypt_blob_as_key(&wrapped_key, library_key.as_ref())?);

        Ok(())
    }

    /// Derive a chunk encryption key from the active video key.
    ///
    /// The intermediate HKDF output is wrapped in `Zeroizing` so it is
    /// automatically zeroed when this function returns.
    pub fn derive_chunk_key(&self, video_id: &str, chunk_index: u32) -> Result<Vec<u8>> {
        let inner = self.inner.lock().expect("vault lock poisoned");

        if inner.library_key.is_none() {
            return Err(WitnessError::VaultNotInitialized);
        }

        let video_key = inner
            .video_key
            .as_ref()
            .ok_or_else(|| WitnessError::InvalidInput("no video key loaded".to_string()))?;

        let hk = Hkdf::<Sha256>::new(Some(video_id.as_bytes()), video_key.as_ref());

        let info = format!("witness-chunk-{chunk_index}");
        let mut okm = Zeroizing::new([0u8; KEY_SIZE]);
        hk.expand(info.as_bytes(), okm.as_mut())
            .map_err(|_| WitnessError::CryptoError)?;

        Ok(okm.to_vec())
    }

    /// Generate a random Ed25519 signing keypair and store it in the vault.
    ///
    /// Returns the 32-byte public key. The private key stays inside the vault.
    pub fn generate_signing_keypair(&self) -> Result<Vec<u8>> {
        let mut inner = self.inner.lock().expect("vault lock poisoned");

        if inner.library_key.is_none() {
            return Err(WitnessError::VaultNotInitialized);
        }

        let signing_key = SigningKey::generate(&mut OsRng);
        let public_key_bytes = signing_key.verifying_key().to_bytes().to_vec();
        inner.signing_keypair = Some(signing_key);

        Ok(public_key_bytes)
    }

    /// Sign a message with the vault's Ed25519 signing key.
    ///
    /// Returns a 64-byte Ed25519 signature.
    pub fn sign(&self, message: &[u8]) -> Result<Vec<u8>> {
        let inner = self.inner.lock().expect("vault lock poisoned");

        if inner.library_key.is_none() {
            return Err(WitnessError::VaultNotInitialized);
        }

        let signing_key = inner
            .signing_keypair
            .as_ref()
            .ok_or(WitnessError::CryptoError)?;

        let signature = signing_key.sign(message);
        Ok(signature.to_bytes().to_vec())
    }

    /// Generate a random X25519 keypair and store it in the vault.
    ///
    /// Returns the wrapped secret (encrypted with library key) and 32-byte public key.
    /// The caller must persist the wrapped secret so it can be reloaded via
    /// `load_x25519_keypair` after app restart. The private key stays inside the vault.
    pub fn generate_x25519_keypair(&self) -> Result<X25519KeypairResult> {
        let mut inner = self.inner.lock().expect("vault lock poisoned");

        let library_key = inner
            .library_key
            .as_ref()
            .ok_or(WitnessError::VaultNotInitialized)?;

        let secret = X25519StaticSecret::random_from_rng(OsRng);
        let public = X25519PublicKey::from(&secret);
        let public_bytes = public.as_bytes().to_vec();
        let wrapped_secret = encrypt_blob(&secret.to_bytes(), library_key.as_ref())?;
        inner.x25519_keypair = Some((Zeroizing::new(secret), public));

        Ok(X25519KeypairResult {
            wrapped_secret,
            public_key: public_bytes,
        })
    }

    /// Load a previously wrapped X25519 keypair into the vault.
    ///
    /// Mirrors `load_video_key`: decrypts the wrapped secret with the library key,
    /// recomputes the public key, and stores both in vault memory.
    pub fn load_x25519_keypair(&self, wrapped_secret: Vec<u8>) -> Result<()> {
        let mut inner = self.inner.lock().expect("vault lock poisoned");

        let library_key = inner
            .library_key
            .as_ref()
            .ok_or(WitnessError::VaultNotInitialized)?;

        if wrapped_secret.len() < MIN_BLOB_SIZE {
            return Err(WitnessError::CryptoError);
        }

        let secret_bytes = decrypt_blob_as_key(&wrapped_secret, library_key.as_ref())?;
        let secret = X25519StaticSecret::from(*secret_bytes);
        let public = X25519PublicKey::from(&secret);
        inner.x25519_keypair = Some((Zeroizing::new(secret), public));

        Ok(())
    }

    // -------------------------------------------------------------------
    // Internal accessors for sibling modules (pub(crate) only)
    // -------------------------------------------------------------------

    /// Return a copy of the raw video key bytes, if loaded.
    /// **pub(crate) only** — D5, D24.
    /// Returns `Zeroizing` to ensure callers' copies are zeroed on drop.
    pub(crate) fn video_key_bytes(&self) -> Option<Zeroizing<[u8; 32]>> {
        let inner = self.inner.lock().expect("vault lock poisoned");
        inner.video_key.as_ref().map(|k| Zeroizing::new(**k))
    }

    /// Return the X25519 secret bytes and public key, if generated.
    /// **pub(crate) only** — D5, D24.
    /// Returns `Zeroizing` for the secret bytes to ensure callers' copies are zeroed on drop.
    pub(crate) fn x25519_keypair_bytes(&self) -> Option<(Zeroizing<[u8; 32]>, X25519PublicKey)> {
        let inner = self.inner.lock().expect("vault lock poisoned");
        inner
            .x25519_keypair
            .as_ref()
            .map(|(secret, public)| (Zeroizing::new(secret.to_bytes()), *public))
    }

    /// Load a raw 32-byte video key into the vault.
    /// **pub(crate) only** — used by sharing module.
    pub(crate) fn load_video_key_raw(&self, raw_key: Zeroizing<[u8; 32]>) {
        let mut inner = self.inner.lock().expect("vault lock poisoned");
        inner.video_key = Some(raw_key);
    }
}

// ---------------------------------------------------------------------------
// Internal crypto helpers
// ---------------------------------------------------------------------------

fn decrypt_blob(blob: &[u8], key: &[u8]) -> Result<Zeroizing<Vec<u8>>> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| WitnessError::CryptoError)?;
    let nonce = Nonce::from_slice(&blob[..NONCE_SIZE]);
    let ciphertext_with_tag = &blob[NONCE_SIZE..];
    let plaintext = cipher
        .decrypt(nonce, ciphertext_with_tag)
        .map_err(|_| WitnessError::CryptoError)?;
    Ok(Zeroizing::new(plaintext))
}

/// Decrypt a blob and validate the result is exactly KEY_SIZE bytes.
///
/// Combines decrypt_blob + length check + copy into a fixed-size array.
/// Used by initialize_from_recovery, initialize_from_cache, and load_video_key.
fn decrypt_blob_as_key(blob: &[u8], key: &[u8]) -> Result<Zeroizing<[u8; KEY_SIZE]>> {
    let decrypted = decrypt_blob(blob, key)?;
    if decrypted.len() != KEY_SIZE {
        return Err(WitnessError::CryptoError);
    }
    let mut key_array = Zeroizing::new([0u8; KEY_SIZE]);
    key_array.copy_from_slice(&decrypted);
    Ok(key_array)
}

fn encrypt_blob(plaintext: &[u8], key: &[u8]) -> Result<Vec<u8>> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| WitnessError::CryptoError)?;
    let mut nonce_bytes = [0u8; NONCE_SIZE];
    rand::rngs::OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext_with_tag = cipher
        .encrypt(nonce, plaintext)
        .map_err(|_| WitnessError::CryptoError)?;
    let mut blob = Vec::with_capacity(NONCE_SIZE + ciphertext_with_tag.len());
    blob.extend_from_slice(&nonce_bytes);
    blob.extend_from_slice(&ciphertext_with_tag);
    Ok(blob)
}

fn generate_random_key() -> Zeroizing<[u8; KEY_SIZE]> {
    let mut key = Zeroizing::new([0u8; KEY_SIZE]);
    rand::rngs::OsRng.fill_bytes(key.as_mut());
    key
}
