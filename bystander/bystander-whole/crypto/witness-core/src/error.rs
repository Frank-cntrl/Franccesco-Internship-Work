//! Error types for witness-core.
//!
//! Follows the Bitwarden pattern: opaque errors cross the FFI boundary,
//! detailed variants stay internal for debugging and logging.
//!
//! **Security invariant:** All crypto failures (wrong key, corrupted ciphertext,
//! tag mismatch, padding error) map to the SAME `CryptoError` variant across FFI.
//! Different error types for different crypto failure modes create a decryption oracle.
//! Internally in Rust, log the specific failure for debugging. Externally, it's all
//! `CryptoError`.

use thiserror::Error;

/// Top-level error type exposed via UniFFI.
///
/// This is the ONLY error type that crosses the FFI boundary. Variants are
/// intentionally broad — callers get category, not internals.
///
/// `flat_error` means foreign code sees variant name + Display string. This is
/// intentional: we do NOT want structured error data crossing FFI for crypto errors.
#[derive(uniffi::Error, Debug, Error)]
#[uniffi(flat_error)]
pub enum WitnessError {
    /// Single variant for ALL crypto failures. Prevents decryption oracle.
    /// Wrong key, corrupted ciphertext, tag mismatch, padding error — all map here.
    #[error("cryptographic operation failed")]
    CryptoError,

    /// Vault operations attempted before initialization.
    #[error("vault not initialized — call initialize first")]
    VaultNotInitialized,

    /// Double initialization attempt.
    #[error("vault already initialized")]
    VaultAlreadyInitialized,

    /// Recovery code check-digit validation failed.
    /// Safe to distinguish from CryptoError — this is a format check, not a crypto oracle.
    #[error("invalid recovery code")]
    InvalidRecoveryCode,

    /// Malformed arguments to a public API function.
    #[error("invalid input: {0}")]
    InvalidInput(String),

    /// Unexpected internal failure. Generic message — does not leak implementation details.
    #[error("internal error")]
    InternalError,
}

/// Internal result type used throughout the crate.
pub type Result<T> = std::result::Result<T, WitnessError>;
