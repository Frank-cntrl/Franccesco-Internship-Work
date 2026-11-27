//! Dual-algorithm signature verification (D29).
//!
//! Supports both Ed25519 (Android) and P-256 ECDSA (iOS Secure Enclave).
//! Signs plaintext content before encryption (D4/G4).
//! Signing input = json_len(4-byte LE u32) || provenance_json || video_bytes (C1).
//!
//! Ed25519: One per-user keypair generated in Rust, hardware-bound where available.
//! P-256: Keys generated in iOS Secure Enclave; Rust only VERIFIES.
//!
//! On device loss, new key generated — old recordings remain
//! verifiable with old public key stored in recording metadata (D3).

use ed25519_dalek::{Signature as Ed25519Signature, VerifyingKey as Ed25519VerifyingKey};

use crate::{Result, WitnessError};

/// Identifies the signing algorithm used to produce a signature.
///
/// Provenance metadata includes an `algorithm` field ("Ed25519" or "P-256")
/// that maps to this enum for verification dispatch (D29).
///
/// - `Ed25519` — Android devices, software signing in Rust.
/// - `EcdsaP256` — iOS devices, hardware signing in Secure Enclave.
#[derive(Debug, Clone, Copy, PartialEq, Eq, uniffi::Enum)]
pub enum SigningAlgorithm {
    /// Ed25519 (RFC 8032). Used by Android. 32-byte public key, 64-byte signature.
    Ed25519,
    /// P-256 ECDSA. Used by iOS Secure Enclave. 33-byte SEC1 compressed public key,
    /// DER-encoded signature (variable length, typically 70-72 bytes).
    EcdsaP256,
}

/// Verify a signature against a public key and message, dispatching on algorithm.
///
/// This is a standalone function (no vault needed) because verification uses
/// only the public key, which is freely shareable. Anyone with the public key
/// can verify signatures — this is the whole point of signing for evidence (D1).
///
/// # Returns
/// - `Ok(true)` if the signature is valid for the given public key and message.
/// - `Ok(false)` if the inputs are well-formed but the signature does not match.
/// - `Err(CryptoError)` if the public key or signature bytes are malformed
///   (wrong length, not a valid curve point, invalid DER encoding, etc.).
///
/// # Arguments
/// - `algorithm` — which signing algorithm to use for verification dispatch
/// - `public_key` — Ed25519: 32-byte key. P-256: 33-byte SEC1 compressed key.
/// - `message` — arbitrary byte slice (the signed content)
/// - `signature` — Ed25519: 64-byte signature. P-256: DER-encoded ECDSA signature.
pub fn verify(
    algorithm: SigningAlgorithm,
    public_key: &[u8],
    message: &[u8],
    signature: &[u8],
) -> Result<bool> {
    match algorithm {
        SigningAlgorithm::Ed25519 => verify_ed25519(public_key, message, signature),
        SigningAlgorithm::EcdsaP256 => verify_p256(public_key, message, signature),
    }
}

/// Ed25519 verification (unchanged from task 1.6).
///
/// - 32-byte public key
/// - 64-byte fixed signature
/// - Uses `verify_strict` (cofactored verification, recommended mode)
fn verify_ed25519(public_key: &[u8], message: &[u8], signature: &[u8]) -> Result<bool> {
    // Validate public key length
    let pk_bytes: [u8; 32] = public_key
        .try_into()
        .map_err(|_| WitnessError::CryptoError)?;

    // Construct VerifyingKey from bytes (validates it's a valid curve point)
    let verifying_key =
        Ed25519VerifyingKey::from_bytes(&pk_bytes).map_err(|_| WitnessError::CryptoError)?;

    // Validate signature length
    let sig_bytes: [u8; 64] = signature
        .try_into()
        .map_err(|_| WitnessError::CryptoError)?;

    let sig = Ed25519Signature::from_bytes(&sig_bytes);

    // verify_strict checks both the signature equation AND that the public key
    // is not a small-order point (cofactored verification). This is the
    // recommended verification mode for Ed25519.
    match verifying_key.verify_strict(message, &sig) {
        Ok(()) => Ok(true),
        Err(_) => Ok(false),
    }
}

/// P-256 ECDSA verification (D29 — iOS Secure Enclave).
///
/// - 33-byte SEC1 compressed public key (as exported by iOS Secure Enclave)
/// - DER-encoded signature (variable length, typically 70-72 bytes)
/// - Uses the `p256` crate with `ecdsa` for signature parsing
fn verify_p256(public_key: &[u8], message: &[u8], signature: &[u8]) -> Result<bool> {
    use ecdsa::signature::Verifier;
    use p256::EncodedPoint;
    use p256::ecdsa::{Signature as P256Signature, VerifyingKey as P256VerifyingKey};

    // Parse the SEC1-encoded public key (compressed: 33 bytes, uncompressed: 65 bytes)
    let encoded_point =
        EncodedPoint::from_bytes(public_key).map_err(|_| WitnessError::CryptoError)?;

    let verifying_key = P256VerifyingKey::from_encoded_point(&encoded_point)
        .map_err(|_| WitnessError::CryptoError)?;

    // Parse the DER-encoded signature
    let sig = P256Signature::from_der(signature).map_err(|_| WitnessError::CryptoError)?;

    // Verify the signature
    match verifying_key.verify(message, &sig) {
        Ok(()) => Ok(true),
        Err(_) => Ok(false),
    }
}
