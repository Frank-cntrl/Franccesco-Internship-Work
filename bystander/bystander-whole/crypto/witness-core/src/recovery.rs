//! Recovery code encoding and decoding.
//!
//! 256-bit recovery code encoded as Crockford Base32 for human readability.
//! Recovery code is generated client-side, NEVER sent to server.
//! Used to encrypt/decrypt the library key backup blob.
//!
//! Crockford Base32: no ambiguous characters (0/O, 1/I/L), case-insensitive.
//!
//! Wire format for wrapped blobs: nonce(12) || ciphertext || auth_tag(16).
//! HKDF parameters (D27): salt = b"witness-recovery-code-v1",
//! info strings = b"reset-token" / b"blob-auth-token", output = 32 bytes.

use aes_gcm::{
    Aes256Gcm, Nonce,
    aead::{Aead, KeyInit},
};
use hkdf::Hkdf;
use rand::RngCore;
use sha2::Sha256;
use zeroize::Zeroizing;

use crate::{Result, WitnessError};

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/// Crockford Base32 data alphabet: 0-9 A-H J K M N P Q R S T V W X Y Z
/// Excludes: I, L, O, U
const CROCKFORD_ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/// Crockford Base32 check digit alphabet (37 symbols):
/// Data alphabet + * ~ $ = U
const CROCKFORD_CHECK_ALPHABET: &[u8; 37] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ*~$=U";

/// HKDF salt for recovery code derivations (D27).
const HKDF_SALT: &[u8] = b"witness-recovery-code-v1";

/// HKDF info string for reset_token derivation (D27).
const HKDF_INFO_RESET_TOKEN: &[u8] = b"reset-token";

/// HKDF info string for blob_auth_token derivation (D27).
const HKDF_INFO_BLOB_AUTH_TOKEN: &[u8] = b"blob-auth-token";

/// AES-256-GCM nonce size in bytes.
const NONCE_SIZE: usize = 12;

/// AES-256-GCM auth tag size in bytes.
const TAG_SIZE: usize = 16;

/// Number of raw bytes in a recovery code (256 bits).
const CODE_BYTES: usize = 32;

/// Number of Crockford Base32 data characters for 256 bits.
/// ceil(256 / 5) = 52
const DATA_CHARS: usize = 52;

/// Total characters in a recovery code: 52 data + 1 check digit.
const TOTAL_CHARS: usize = 53;

/// Group size for display formatting.
const GROUP_SIZE: usize = 4;

// ---------------------------------------------------------------------------
// Crockford Base32 encoding/decoding
// ---------------------------------------------------------------------------

/// Decode a single Crockford Base32 character to its 5-bit value.
///
/// Applies error-tolerant mapping: O/o -> 0, I/i/L/l -> 1.
/// Returns None for characters not in the Crockford alphabet.
fn decode_crockford_char(ch: char) -> Option<u8> {
    match ch.to_ascii_uppercase() {
        '0' | 'O' => Some(0),
        '1' | 'I' | 'L' => Some(1),
        '2' => Some(2),
        '3' => Some(3),
        '4' => Some(4),
        '5' => Some(5),
        '6' => Some(6),
        '7' => Some(7),
        '8' => Some(8),
        '9' => Some(9),
        'A' => Some(10),
        'B' => Some(11),
        'C' => Some(12),
        'D' => Some(13),
        'E' => Some(14),
        'F' => Some(15),
        'G' => Some(16),
        'H' => Some(17),
        'J' => Some(18),
        'K' => Some(19),
        'M' => Some(20),
        'N' => Some(21),
        'P' => Some(22),
        'Q' => Some(23),
        'R' => Some(24),
        'S' => Some(25),
        'T' => Some(26),
        'V' => Some(27),
        'W' => Some(28),
        'X' => Some(29),
        'Y' => Some(30),
        'Z' => Some(31),
        _ => None,
    }
}

/// Decode a Crockford Base32 check character to its mod-37 value.
///
/// The check digit alphabet extends the data alphabet with: * ~ $ = U
/// at positions 32, 33, 34, 35, 36.
fn decode_crockford_check_char(ch: char) -> Option<u8> {
    // Try data alphabet first
    if let Some(v) = decode_crockford_char(ch) {
        // But O and I/L are not valid *encoding* check chars in the extended set —
        // they are error-tolerant *input* aliases for 0 and 1. For check validation,
        // we accept them since users may type them.
        return Some(v);
    }
    match ch {
        '*' => Some(32),
        '~' => Some(33),
        '$' => Some(34),
        '=' => Some(35),
        // U is already handled by decode_crockford_char for data positions
        // (it maps to nothing for data), but for check positions it's value 36.
        'U' | 'u' => Some(36),
        _ => None,
    }
}

/// Encode 32 bytes into 52 Crockford Base32 data characters.
///
/// Processes bits left-to-right, 5 bits at a time.
/// 256 bits = 51.2 groups of 5, so 52 characters with 4 bits of padding.
fn encode_crockford(bytes: &[u8; CODE_BYTES]) -> String {
    let mut result = String::with_capacity(DATA_CHARS);

    // Convert bytes to a bit stream and extract 5 bits at a time.
    // Total bits: 256. Characters: ceil(256/5) = 52.
    // We need 52 * 5 = 260 bits, so 4 bits of zero-padding at the end.
    let mut bit_buffer: u64 = 0;
    let mut bits_in_buffer: u32 = 0;
    let mut byte_index = 0;

    for _ in 0..DATA_CHARS {
        // Ensure we have at least 5 bits in the buffer
        while bits_in_buffer < 5 {
            if byte_index < CODE_BYTES {
                bit_buffer = (bit_buffer << 8) | (bytes[byte_index] as u64);
                bits_in_buffer += 8;
                byte_index += 1;
            } else {
                // Pad with zeros at the end
                bit_buffer <<= 1;
                bits_in_buffer += 1;
            }
        }

        // Extract top 5 bits
        bits_in_buffer -= 5;
        let index = ((bit_buffer >> bits_in_buffer) & 0x1F) as usize;
        result.push(CROCKFORD_ALPHABET[index] as char);
    }

    result
}

/// Decode 52 Crockford Base32 data characters back to 32 bytes.
///
/// Returns None if any character is invalid or the string length is wrong.
fn decode_crockford(data: &str) -> Option<[u8; CODE_BYTES]> {
    if data.len() != DATA_CHARS {
        return None;
    }

    let mut bit_buffer: u64 = 0;
    let mut bits_in_buffer: u32 = 0;
    let mut result = [0u8; CODE_BYTES];
    let mut byte_index = 0;

    for ch in data.chars() {
        let value = decode_crockford_char(ch)? as u64;
        bit_buffer = (bit_buffer << 5) | value;
        bits_in_buffer += 5;

        while bits_in_buffer >= 8 && byte_index < CODE_BYTES {
            bits_in_buffer -= 8;
            result[byte_index] = ((bit_buffer >> bits_in_buffer) & 0xFF) as u8;
            byte_index += 1;
        }
    }

    // We should have consumed exactly 32 bytes
    if byte_index != CODE_BYTES {
        return None;
    }

    Some(result)
}

/// Compute the Crockford mod-37 check digit.
///
/// The check value is the numeric value of the encoded number mod 37.
/// For a 256-bit number, we compute: value mod 37 using the decoded byte values.
fn compute_check_digit(bytes: &[u8; CODE_BYTES]) -> u8 {
    // Compute the large number's value mod 37.
    // We process byte-by-byte: accumulator = (accumulator * 256 + byte) mod 37
    let mut remainder: u64 = 0;
    for &b in bytes.iter() {
        remainder = (remainder * 256 + b as u64) % 37;
    }
    remainder as u8
}

/// Normalize a recovery code string: strip dashes, convert to uppercase,
/// apply error-tolerant character mappings.
///
/// Returns the normalized string (uppercase, no dashes) or None if empty.
fn normalize_code(code: &str) -> Option<String> {
    let stripped: String = code.chars().filter(|c| *c != '-').collect();
    if stripped.is_empty() {
        return None;
    }
    // Convert to uppercase for consistent processing
    Some(stripped.to_uppercase())
}

/// Decode a recovery code string to 32 raw bytes.
///
/// Strips dashes, normalizes case, validates length and check digit.
/// Returns InvalidRecoveryCode for format errors, never CryptoError
/// (format checks are safe to distinguish from crypto failures).
pub(crate) fn decode_recovery_code(code: &str) -> Result<[u8; CODE_BYTES]> {
    let normalized = normalize_code(code).ok_or(WitnessError::InvalidRecoveryCode)?;

    // Use char count, not byte length — multi-byte UTF-8 chars would cause
    // byte length to match while char count is fewer, leading to index panics.
    // All valid Crockford Base32 characters are ASCII (1 byte each), so for valid
    // codes byte length == char count, but we must handle malformed input safely.
    if normalized.chars().count() != TOTAL_CHARS {
        return Err(WitnessError::InvalidRecoveryCode);
    }

    // Since we verified char count == TOTAL_CHARS, but multi-byte chars mean
    // byte slicing at DATA_CHARS could split a char boundary. Use only ASCII-safe
    // checks: if the string is not pure ASCII, it cannot be valid Crockford Base32.
    if !normalized.is_ascii() {
        return Err(WitnessError::InvalidRecoveryCode);
    }

    // Safe to byte-slice: all chars are ASCII (1 byte each)
    let data_str = &normalized[..DATA_CHARS];
    let check_char = normalized.as_bytes()[DATA_CHARS] as char;

    // Validate all data characters are in the Crockford alphabet
    for ch in data_str.chars() {
        if decode_crockford_char(ch).is_none() {
            return Err(WitnessError::InvalidRecoveryCode);
        }
    }

    // Decode the data characters to bytes
    let bytes = decode_crockford(data_str).ok_or(WitnessError::InvalidRecoveryCode)?;

    // Validate check digit
    let expected_check = compute_check_digit(&bytes);
    let actual_check =
        decode_crockford_check_char(check_char).ok_or(WitnessError::InvalidRecoveryCode)?;

    if expected_check != actual_check {
        return Err(WitnessError::InvalidRecoveryCode);
    }

    Ok(bytes)
}

/// Format a 53-character raw code as 13 dash-separated groups.
///
/// 52 data chars + 1 check digit = 53 chars total.
/// Display: 12 groups of 4 + 1 group of 5 (last 4 data + check digit) = 13 groups.
fn format_display(raw: &str) -> String {
    debug_assert_eq!(raw.len(), TOTAL_CHARS);

    // 53 chars = 12 groups of 4 + 1 final group of 5 (last 4 data + check digit).
    // All Crockford chars are ASCII, so byte indices align with char boundaries.
    let mut groups: Vec<&str> = Vec::with_capacity(13);
    let mut i = 0;
    while i < raw.len() {
        let remaining = raw.len() - i;
        // If remaining chars would produce a short final group, merge them
        // into this group instead: take remaining rather than GROUP_SIZE.
        let size = if remaining <= GROUP_SIZE + 1 {
            remaining
        } else {
            GROUP_SIZE
        };
        groups.push(&raw[i..i + size]);
        i += size;
    }
    groups.join("-")
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/// Generate a new 256-bit recovery code as Crockford Base32.
///
/// Returns a string in display format: 13 dash-separated groups.
/// The raw code is 53 characters: 52 data + 1 mod-37 check digit.
///
/// The recovery code is generated from 32 bytes of OS random data.
/// It MUST be displayed to the user exactly once during onboarding and
/// NEVER sent to the server (D6).
pub fn generate_recovery_code() -> String {
    let mut bytes = Zeroizing::new([0u8; CODE_BYTES]);
    rand::rngs::OsRng.fill_bytes(bytes.as_mut());
    encode_recovery_code_from_bytes(&bytes)
}

/// Validate a recovery code string.
///
/// Returns true if the code:
/// - Has exactly 53 characters after stripping dashes
/// - Uses only valid Crockford Base32 characters (with error-tolerant decoding)
/// - Passes the mod-37 check digit validation
///
/// Case-insensitive. Dashes are stripped. O -> 0, I/L -> 1.
pub fn validate_recovery_code(code: &str) -> bool {
    decode_recovery_code(code).is_ok()
}

/// Encrypt plaintext with a recovery code using AES-256-GCM.
///
/// The recovery code is decoded to 32 bytes and used directly as the
/// AES-256-GCM key. Wire format: nonce(12) || ciphertext || auth_tag(16).
///
/// # Errors
/// - `InvalidRecoveryCode` if the code is malformed
/// - `CryptoError` if encryption fails
pub fn wrap_with_recovery_code(plaintext: Vec<u8>, code: &str) -> Result<Vec<u8>> {
    let key_bytes = Zeroizing::new(decode_recovery_code(code)?);

    let cipher =
        Aes256Gcm::new_from_slice(key_bytes.as_ref()).map_err(|_| WitnessError::CryptoError)?;

    let mut nonce_bytes = [0u8; NONCE_SIZE];
    rand::rngs::OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);

    let ciphertext_with_tag = cipher
        .encrypt(nonce, plaintext.as_ref())
        .map_err(|_| WitnessError::CryptoError)?;

    let mut blob = Vec::with_capacity(NONCE_SIZE + ciphertext_with_tag.len());
    blob.extend_from_slice(&nonce_bytes);
    blob.extend_from_slice(&ciphertext_with_tag);
    Ok(blob)
}

/// Decrypt a blob encrypted with a recovery code.
///
/// Expects wire format: `nonce(12) || ciphertext || auth_tag(16)`.
/// The recovery code is decoded to 32 bytes and used as the AES-256-GCM key.
///
/// Returns raw decrypted bytes (typically the 32-byte library key).
///
/// **Visibility:** `pub(crate)` in production builds, `pub` when the
/// `test-internals` feature is active (for integration tests only).
/// Raw key bytes MUST NOT cross the FFI boundary (D5). Platform code uses
/// [`crate::vault::CryptoVault::initialize_from_recovery`] instead.
///
/// `verify_private_api.sh` validates this is inaccessible from external
/// crates (without the feature flag) as defense-in-depth for D5.
///
/// # Errors
/// - `InvalidRecoveryCode` if the code is malformed
/// - `CryptoError` if decryption fails (wrong code, corrupted blob, truncated)
#[cfg(not(feature = "test-internals"))]
pub(crate) fn unwrap_with_recovery_code(ciphertext: Vec<u8>, code: &str) -> Result<Vec<u8>> {
    unwrap_with_recovery_code_inner(ciphertext, code)
}

/// See non-`test-internals` doc-comment above.
#[cfg(feature = "test-internals")]
pub fn unwrap_with_recovery_code(ciphertext: Vec<u8>, code: &str) -> Result<Vec<u8>> {
    unwrap_with_recovery_code_inner(ciphertext, code)
}

/// Shared implementation for [`unwrap_with_recovery_code`].
fn unwrap_with_recovery_code_inner(ciphertext: Vec<u8>, code: &str) -> Result<Vec<u8>> {
    let key_bytes = Zeroizing::new(decode_recovery_code(code)?);

    // Minimum blob size: nonce(12) + auth_tag(16) = 28 bytes
    if ciphertext.len() < NONCE_SIZE + TAG_SIZE {
        return Err(WitnessError::CryptoError);
    }

    let cipher =
        Aes256Gcm::new_from_slice(key_bytes.as_ref()).map_err(|_| WitnessError::CryptoError)?;

    let nonce = Nonce::from_slice(&ciphertext[..NONCE_SIZE]);
    let ciphertext_with_tag = &ciphertext[NONCE_SIZE..];

    cipher
        .decrypt(nonce, ciphertext_with_tag)
        .map_err(|_| WitnessError::CryptoError)
}

/// Derive a reset_token from a recovery code using HKDF-SHA256 (D27).
///
/// Parameters:
/// - IKM: 32 bytes decoded from the recovery code
/// - Salt: b"witness-recovery-code-v1"
/// - Info: b"reset-token"
/// - Output: 32 bytes
///
/// The server stores hash(reset_token). During PIN lockout recovery,
/// the client sends reset_token to prove knowledge of the recovery code
/// without revealing the code itself.
///
/// # Errors
/// - `InvalidRecoveryCode` if the code is malformed
/// - `CryptoError` if HKDF fails (should not happen with valid inputs)
pub fn derive_reset_token(code: &str) -> Result<Vec<u8>> {
    hkdf_derive(code, HKDF_INFO_RESET_TOKEN)
}

/// Derive a blob_auth_token from a recovery code using HKDF-SHA256 (D27).
///
/// Parameters:
/// - IKM: 32 bytes decoded from the recovery code
/// - Salt: b"witness-recovery-code-v1"
/// - Info: b"blob-auth-token"
/// - Output: 32 bytes
///
/// Used for new-device recovery: the client sends blob_auth_token to
/// authenticate its request to download the encrypted backup blob.
///
/// # Errors
/// - `InvalidRecoveryCode` if the code is malformed
/// - `CryptoError` if HKDF fails
pub fn derive_blob_auth_token(code: &str) -> Result<Vec<u8>> {
    hkdf_derive(code, HKDF_INFO_BLOB_AUTH_TOKEN)
}

/// Decrypt a contact backup blob and return its contents as a UTF-8 string.
///
/// The blob is encrypted with the recovery code using AES-256-GCM
/// (same format as wrap_with_recovery_code). The decrypted bytes are
/// interpreted as UTF-8 (expected to be JSON).
///
/// # Errors
/// - `InvalidRecoveryCode` if the code is malformed
/// - `CryptoError` if decryption fails
/// - `InternalError` if decrypted bytes are not valid UTF-8
pub fn unwrap_contact_backup(blob: Vec<u8>, code: &str) -> Result<String> {
    let decrypted = unwrap_with_recovery_code(blob, code)?;
    String::from_utf8(decrypted).map_err(|_| WitnessError::InternalError)
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/// Encode 32 raw bytes into a Crockford Base32 recovery code string.
///
/// Returns the formatted display string (13 dash-separated groups, 52 data + 1 check digit).
/// This is the inverse of [`decode_recovery_code`].
///
/// Unlike [`generate_recovery_code`] (which uses random bytes), this function
/// encodes caller-provided bytes. Useful for deterministic test fixtures and
/// for re-encoding a known key. No security-sensitive operations are performed.
pub fn encode_recovery_code_from_bytes(bytes: &[u8; CODE_BYTES]) -> String {
    let data = encode_crockford(bytes);
    let check_value = compute_check_digit(bytes);
    let check_char = CROCKFORD_CHECK_ALPHABET[check_value as usize] as char;
    let raw = format!("{}{}", data, check_char);
    format_display(&raw)
}

/// HKDF-SHA256 derivation with the recovery code as IKM.
fn hkdf_derive(code: &str, info: &[u8]) -> Result<Vec<u8>> {
    let ikm = Zeroizing::new(decode_recovery_code(code)?);

    let hk = Hkdf::<Sha256>::new(Some(HKDF_SALT), ikm.as_ref());
    let mut output = vec![0u8; 32];
    hk.expand(info, &mut output)
        .map_err(|_| WitnessError::CryptoError)?;

    Ok(output)
}
