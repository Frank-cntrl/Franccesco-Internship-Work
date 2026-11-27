//! Chunk encryption and decryption.
//!
//! process_chunk: takes plaintext video chunk + provenance JSON,
//! produces EncryptedChunk = nonce(12) || ciphertext || auth_tag(16).
//!
//! Each chunk encrypted with a random per-video key (D28),
//! using AES-256-GCM (software AES fallback on non-AES-NI hardware).
//!
//! Signing input = json_len(4 LE) || provenance_json || video_bytes (D4/G4).

use aes_gcm::{
    Aes256Gcm, Nonce,
    aead::{Aead, KeyInit},
};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use zeroize::Zeroizing;

use crate::vault::CryptoVault;
use crate::{Result, WitnessError};

/// Current plaintext wire format version.
const PLAINTEXT_VERSION: u8 = 0x01;

/// Minimum valid plaintext size: version(1) + sig_len(4) + json_len(4) = 9 bytes.
const MIN_PLAINTEXT_SIZE: usize = 1 + 4 + 4;

/// Parsed fields from a plaintext wire format buffer.
///
/// Produced by [`parse_plaintext`]. Contains the version byte and all three
/// payload fields extracted from the wire format.
pub struct PlaintextParts {
    /// Wire format version (currently always 0x01).
    pub version: u8,
    /// Ed25519 signature bytes (typically 64 bytes).
    pub signature: Vec<u8>,
    /// Provenance metadata as JSON bytes.
    pub provenance_json: Vec<u8>,
    /// Raw video data.
    pub video_bytes: Vec<u8>,
}

/// Compose a plaintext buffer in the cross-platform wire format (D13).
///
/// Wire format:
/// ```text
/// [version(1) | sig_len(4 LE) | signature | json_len(4 LE) | provenance_json | video_bytes]
/// ```
///
/// - Version byte is always 0x01 (PRD R33).
/// - `sig_len` and `json_len` are u32 little-endian.
/// - `video_bytes` fills the remainder (no length prefix needed).
///
/// # Errors
/// Returns `InvalidInput` if `signature` or `provenance_json` exceed u32::MAX bytes,
/// which would cause the 4-byte length prefix to silently truncate.
pub fn compose_plaintext(
    signature: &[u8],
    provenance_json: &[u8],
    video_bytes: &[u8],
) -> Result<Vec<u8>> {
    let sig_len: u32 = signature.len().try_into().map_err(|_| {
        WitnessError::InvalidInput(format!(
            "signature length {} exceeds u32::MAX",
            signature.len()
        ))
    })?;
    let json_len: u32 = provenance_json.len().try_into().map_err(|_| {
        WitnessError::InvalidInput(format!(
            "provenance_json length {} exceeds u32::MAX",
            provenance_json.len()
        ))
    })?;

    let total = 1 + 4 + signature.len() + 4 + provenance_json.len() + video_bytes.len();
    let mut buf = Vec::with_capacity(total);

    buf.push(PLAINTEXT_VERSION);
    buf.extend_from_slice(&sig_len.to_le_bytes());
    buf.extend_from_slice(signature);
    buf.extend_from_slice(&json_len.to_le_bytes());
    buf.extend_from_slice(provenance_json);
    buf.extend_from_slice(video_bytes);

    Ok(buf)
}

/// Parse a plaintext buffer back into its component fields.
///
/// Inverse of [`compose_plaintext`]. Validates:
/// - Minimum size (at least 9 bytes: version + sig_len + json_len)
/// - Version byte == 0x01
/// - `sig_len` does not exceed remaining data
/// - `json_len` does not exceed remaining data after signature
///
/// Will NOT panic or OOM on malicious u32::MAX lengths — length checks
/// are performed against remaining buffer size before any allocation.
pub fn parse_plaintext(data: &[u8]) -> Result<PlaintextParts> {
    if data.len() < MIN_PLAINTEXT_SIZE {
        return Err(WitnessError::InvalidInput(format!(
            "plaintext too short: {} bytes, minimum is {}",
            data.len(),
            MIN_PLAINTEXT_SIZE,
        )));
    }

    let version = data[0];
    if version != PLAINTEXT_VERSION {
        return Err(WitnessError::InvalidInput(format!(
            "unsupported plaintext version: 0x{version:02X}, expected 0x{PLAINTEXT_VERSION:02X}",
        )));
    }

    let sig_len = u32::from_le_bytes([data[1], data[2], data[3], data[4]]) as usize;

    // Check that sig_len fits within remaining data (after version + sig_len header).
    // Remaining after reading version(1) + sig_len(4) = data[5..].
    // We still need at least sig_len + 4 (json_len header) bytes.
    let after_sig_len_header = 5; // offset where signature starts
    let remaining_after_header = data.len() - after_sig_len_header;

    if sig_len > remaining_after_header {
        return Err(WitnessError::InvalidInput(format!(
            "signature_len ({sig_len}) exceeds remaining data ({remaining_after_header} bytes)",
        )));
    }

    // Need sig_len bytes for signature + at least 4 bytes for json_len header.
    if remaining_after_header < sig_len + 4 {
        return Err(WitnessError::InvalidInput(format!(
            "not enough data for signature ({sig_len} bytes) plus json_len header (4 bytes); \
             only {remaining_after_header} bytes remain",
        )));
    }

    let sig_start = after_sig_len_header;
    let sig_end = sig_start + sig_len;
    let signature = data[sig_start..sig_end].to_vec();

    let json_len_start = sig_end;
    let json_len = u32::from_le_bytes([
        data[json_len_start],
        data[json_len_start + 1],
        data[json_len_start + 2],
        data[json_len_start + 3],
    ]) as usize;

    let json_start = json_len_start + 4;
    let remaining_after_json_header = data.len() - json_start;

    if json_len > remaining_after_json_header {
        return Err(WitnessError::InvalidInput(format!(
            "provenance_json_len ({json_len}) exceeds remaining data \
             ({remaining_after_json_header} bytes)",
        )));
    }

    let json_end = json_start + json_len;
    let provenance_json = data[json_start..json_end].to_vec();

    let video_bytes = data[json_end..].to_vec();

    Ok(PlaintextParts {
        version,
        signature,
        provenance_json,
        video_bytes,
    })
}

/// Compute the signing input for provenance signatures (G4).
///
/// Signing input = `json_len(4 LE) || provenance_json || video_bytes`.
///
/// The 4-byte little-endian JSON length prefix provides domain separation:
/// without it, an attacker could shift the boundary between provenance_json
/// and video_bytes while keeping the concatenation identical, producing a
/// valid signature over different provenance metadata. The length prefix
/// makes the boundary unambiguous.
///
/// This is the byte sequence that gets signed with the device's Ed25519 key.
/// The signing input attests to the CONTENT, not the container — it does
/// NOT include the version byte or signature from the plaintext wire format.
///
/// **Cross-platform contract:** All platforms (Rust, Android/Kotlin, iOS/Swift)
/// MUST produce identical signing input for the same provenance_json and
/// video_bytes. The json_len prefix is u32 little-endian.
pub fn compute_signing_input(provenance_json: &[u8], video_bytes: &[u8]) -> Result<Vec<u8>> {
    let json_len: u32 = provenance_json.len().try_into().map_err(|_| {
        WitnessError::InvalidInput(format!(
            "provenance_json length {} exceeds u32::MAX",
            provenance_json.len()
        ))
    })?;
    let mut input = Vec::with_capacity(4 + provenance_json.len() + video_bytes.len());
    input.extend_from_slice(&json_len.to_le_bytes());
    input.extend_from_slice(provenance_json);
    input.extend_from_slice(video_bytes);
    Ok(input)
}

// ---------------------------------------------------------------------------
// Encrypted chunk types and pipeline (task 1.3b)
// ---------------------------------------------------------------------------

/// AES-256-GCM nonce size in bytes.
const NONCE_SIZE: usize = 12;

/// AES-256-GCM auth tag size in bytes.
const AUTH_TAG_SIZE: usize = 16;

/// Minimum encrypted chunk size: nonce(12) + auth_tag(16) = 28 bytes.
/// Any chunk smaller than this cannot be valid AES-256-GCM ciphertext.
const MIN_ENCRYPTED_CHUNK_SIZE: usize = NONCE_SIZE + AUTH_TAG_SIZE;

/// An encrypted evidence chunk in wire format.
///
/// Wire format: `nonce(12) || ciphertext || auth_tag(16)`.
///
/// The ciphertext is the AES-256-GCM encryption of the plaintext wire format
/// (D13): `[version(1) | sig_len(4 LE) | signature | json_len(4 LE) | provenance_json | video_bytes]`.
///
/// **D28:** Each chunk is encrypted with a key derived from a random per-video key.
/// **G4:** The plaintext contains a signature over `provenance_json || video_bytes`.
#[derive(Debug, uniffi::Record)]
pub struct EncryptedChunk {
    /// The full encrypted wire format: nonce(12) || ciphertext || auth_tag(16).
    pub data: Vec<u8>,
}

/// A decrypted evidence chunk with all fields extracted.
///
/// Produced by [`decrypt_chunk`]. Contains the three fields parsed from
/// the plaintext wire format (D13).
#[derive(Debug, uniffi::Record)]
pub struct DecryptedChunk {
    /// Raw video data.
    pub video_bytes: Vec<u8>,
    /// Provenance metadata as JSON bytes.
    pub provenance_json: Vec<u8>,
    /// Ed25519 signature bytes (typically 64 bytes).
    pub signature: Vec<u8>,
}

/// Encrypt a video chunk with provenance metadata and signature.
///
/// This is the main encryption entry point for the recording pipeline.
///
/// # Signing behavior (G4)
///
/// - `signature = None` and vault has Ed25519 key: computes `signing_input =
///   provenance_json || video_bytes`, signs internally, uses that signature.
/// - `signature = Some(sig)`: uses the provided external signature (e.g.,
///   from Android hardware keystore).
/// - `signature = None` and no signing key: returns error.
///
/// # Encryption
///
/// 1. Composes plaintext using [`compose_plaintext`] (D13 wire format).
/// 2. Derives chunk key via `vault.derive_chunk_key(video_id, chunk_index)`.
/// 3. Encrypts with AES-256-GCM using a random 96-bit nonce.
/// 4. Returns `EncryptedChunk` with wire format: `nonce(12) || ciphertext || auth_tag(16)`.
///
/// # Errors
/// - `VaultNotInitialized` if the vault has no library key
/// - `InvalidInput` if no video key is loaded
/// - `CryptoError` if signing fails (no keypair) or encryption fails
pub fn process_chunk(
    vault: &CryptoVault,
    video_id: &str,
    chunk_index: u32,
    video_bytes: &[u8],
    signature: Option<&[u8]>,
    provenance_json: &[u8],
) -> Result<EncryptedChunk> {
    // Step 1: Resolve signature (G4 two-signature model)
    let sig_bytes = match signature {
        Some(sig) => sig.to_vec(),
        None => {
            // Internal signing: signing_input = provenance_json || video_bytes
            let signing_input = compute_signing_input(provenance_json, video_bytes)?;
            // vault.sign_bytes() returns CryptoError if no keypair exists
            vault.sign(&signing_input)?
        }
    };

    // Step 2: Compose plaintext (D13 wire format)
    let plaintext = compose_plaintext(&sig_bytes, provenance_json, video_bytes)?;

    // Step 3: Derive chunk key from video key via HKDF
    // Wrapped in Zeroizing so chunk key is zeroed on drop (FN-2 review fix).
    let chunk_key = Zeroizing::new(vault.derive_chunk_key(video_id, chunk_index)?);

    // Step 4: Encrypt with AES-256-GCM (random 96-bit nonce)
    let cipher = Aes256Gcm::new_from_slice(&chunk_key).map_err(|_| WitnessError::CryptoError)?;

    let mut nonce_bytes = [0u8; NONCE_SIZE];
    rand::rngs::OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);

    let ciphertext_with_tag = cipher
        .encrypt(nonce, plaintext.as_ref())
        .map_err(|_| WitnessError::CryptoError)?;

    // Step 5: Assemble wire format: nonce(12) || ciphertext || auth_tag(16)
    let mut data = Vec::with_capacity(NONCE_SIZE + ciphertext_with_tag.len());
    data.extend_from_slice(&nonce_bytes);
    data.extend_from_slice(&ciphertext_with_tag);

    Ok(EncryptedChunk { data })
}

/// Decrypt an encrypted evidence chunk and extract all fields.
///
/// Inverse of [`process_chunk`]. Derives the same chunk key, decrypts with
/// AES-256-GCM, and parses the plaintext wire format.
///
/// # Wire format
///
/// Input: `nonce(12) || ciphertext || auth_tag(16)`.
/// Decrypted plaintext: `[version(1) | sig_len(4 LE) | signature | json_len(4 LE) | provenance_json | video_bytes]`.
///
/// # Errors
/// - `VaultNotInitialized` if the vault has no library key
/// - `InvalidInput` if no video key is loaded, or data is too short
/// - `CryptoError` if decryption fails (wrong key, tampered data, etc.)
pub fn decrypt_chunk(
    vault: &CryptoVault,
    video_id: &str,
    chunk_index: u32,
    encrypted_chunk: &EncryptedChunk,
) -> Result<DecryptedChunk> {
    let data = &encrypted_chunk.data;

    // Validate minimum size
    if data.len() < MIN_ENCRYPTED_CHUNK_SIZE {
        return Err(WitnessError::InvalidInput(format!(
            "encrypted chunk too short: {} bytes, minimum is {}",
            data.len(),
            MIN_ENCRYPTED_CHUNK_SIZE,
        )));
    }

    // Step 1: Derive chunk key from video key via HKDF
    // Wrapped in Zeroizing so chunk key is zeroed on drop (FN-2 review fix).
    let chunk_key = Zeroizing::new(vault.derive_chunk_key(video_id, chunk_index)?);

    // Step 2: Extract nonce (first 12 bytes) and ciphertext+tag (rest)
    let nonce = Nonce::from_slice(&data[..NONCE_SIZE]);
    let ciphertext_with_tag = &data[NONCE_SIZE..];

    // Step 3: Decrypt with AES-256-GCM
    let cipher = Aes256Gcm::new_from_slice(&chunk_key).map_err(|_| WitnessError::CryptoError)?;

    let plaintext = cipher
        .decrypt(nonce, ciphertext_with_tag)
        .map_err(|_| WitnessError::CryptoError)?;

    // Step 4: Parse plaintext wire format (D13)
    let parts = parse_plaintext(&plaintext)?;

    Ok(DecryptedChunk {
        video_bytes: parts.video_bytes,
        provenance_json: parts.provenance_json,
        signature: parts.signature,
    })
}

// ---------------------------------------------------------------------------
// ProvenanceData typed struct (task 1.3c)
// ---------------------------------------------------------------------------

/// Typed representation of the provenance JSON embedded in each encrypted
/// evidence chunk.
///
/// Serialized as JSON inside the encrypted chunk's plaintext wire format (D13).
/// The JSON output of this struct is what goes into the `provenance_json` field
/// of [`compose_plaintext`].
///
/// ## Cross-platform contract (D13)
///
/// Every platform (Rust, Android/Kotlin, iOS/Swift) MUST produce identical JSON
/// for the same input values. Field names are snake_case (serde default). Optional
/// fields serialize as JSON `null`, never omitted.
///
/// ## Algorithm field (D29)
///
/// The `algorithm` field is a plain `String`, not an enum. Valid values are:
/// - `"Ed25519"` — Android recordings (software signing)
/// - `"P-256"` — iOS recordings (Secure Enclave)
///
/// Verification logic dispatches on this string value.
///
/// ## device_public_key encoding
///
/// Base64url-encoded, no padding (RFC 4648 section 5):
/// - Ed25519: 32 bytes -> 43 characters
/// - P-256 SEC1 compressed: 33 bytes -> 44 characters
///
/// Validation of the key material is the caller's responsibility.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ProvenanceData {
    /// Recording session identifier (UUID string).
    pub session_id: String,

    /// Zero-based index of this chunk within the recording session.
    pub chunk_index: u32,

    /// Total number of chunks in the session. `None` (JSON `null`) for all
    /// chunks except the final one.
    pub total: Option<u32>,

    /// Device OS timestamp in milliseconds since Unix epoch.
    pub os_timestamp: i64,

    /// GPS fix timestamp in milliseconds since Unix epoch, if available.
    pub gps_timestamp: Option<i64>,

    /// GPS latitude in decimal degrees, if available.
    pub gps_lat: Option<f64>,

    /// GPS longitude in decimal degrees, if available.
    pub gps_lon: Option<f64>,

    /// GPS horizontal accuracy in meters, if available.
    pub gps_accuracy: Option<f32>,

    /// GPS altitude in meters above WGS84 ellipsoid, if available.
    pub gps_altitude: Option<f64>,

    /// Signing algorithm identifier: `"Ed25519"` or `"P-256"` (D29).
    pub algorithm: String,

    /// Device public key, base64url-encoded without padding (RFC 4648 section 5).
    pub device_public_key: String,
}

impl ProvenanceData {
    /// Serialize this provenance metadata to JSON bytes.
    ///
    /// The returned bytes are valid UTF-8 JSON suitable for passing to
    /// [`compose_plaintext`] as the `provenance_json` argument, and for
    /// inclusion in the signing input (`provenance_json || video_bytes`).
    pub fn to_json_bytes(&self) -> Result<Vec<u8>> {
        serde_json::to_vec(self).map_err(|_| WitnessError::InternalError)
    }

    /// Deserialize provenance metadata from JSON bytes.
    ///
    /// Accepts any valid JSON that contains the required fields. Unknown
    /// fields are silently ignored (forward compatibility).
    pub fn from_json_bytes(bytes: &[u8]) -> Result<ProvenanceData> {
        serde_json::from_slice(bytes)
            .map_err(|_| WitnessError::InvalidInput("invalid provenance JSON".to_string()))
    }
}
