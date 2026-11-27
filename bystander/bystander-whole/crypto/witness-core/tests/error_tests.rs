//! Tests for WitnessError enum — task 1.8.
//!
//! Validates that the error type exposed across FFI:
//! - Uses a single CryptoError variant for ALL crypto failures (prevents decryption oracle)
//! - Distinguishes vault lifecycle errors (not-initialized vs already-initialized)
//! - Separates InvalidRecoveryCode (safe — check digit, not crypto)
//! - Carries a reason string for InvalidInput
//! - Includes InternalError for unexpected failures

use witness_core::WitnessError;

/// CryptoError display message must be generic — no details about key, tag, padding, etc.
/// This is the core security invariant: all crypto failures look identical across FFI.
#[test]
fn crypto_error_display_is_generic() {
    let err = WitnessError::CryptoError;
    let msg = format!("{err}");
    // Must not contain words that would reveal the specific crypto failure mode.
    assert!(
        !msg.to_lowercase().contains("key"),
        "CryptoError display must not mention 'key': got '{msg}'"
    );
    assert!(
        !msg.to_lowercase().contains("tag"),
        "CryptoError display must not mention 'tag': got '{msg}'"
    );
    assert!(
        !msg.to_lowercase().contains("padding"),
        "CryptoError display must not mention 'padding': got '{msg}'"
    );
    assert!(
        !msg.to_lowercase().contains("nonce"),
        "CryptoError display must not mention 'nonce': got '{msg}'"
    );
    assert!(
        !msg.to_lowercase().contains("decrypt"),
        "CryptoError display must not mention 'decrypt': got '{msg}'"
    );
    // Sanity: it should still say *something* about crypto.
    assert!(
        msg.to_lowercase().contains("crypto") || msg.to_lowercase().contains("operation"),
        "CryptoError display should mention 'crypto' or 'operation': got '{msg}'"
    );
}

/// VaultNotInitialized and VaultAlreadyInitialized must be distinct variants.
/// This validates that vault lifecycle states are properly modeled.
#[test]
fn vault_not_initialized_and_already_initialized_are_distinct() {
    let not_init = WitnessError::VaultNotInitialized;
    let already_init = WitnessError::VaultAlreadyInitialized;

    let msg_not_init = format!("{not_init}");
    let msg_already_init = format!("{already_init}");

    // They must produce different display messages.
    assert_ne!(
        msg_not_init, msg_already_init,
        "VaultNotInitialized and VaultAlreadyInitialized must have different display messages"
    );

    // Each should convey its own semantics.
    assert!(
        msg_not_init.to_lowercase().contains("not")
            || msg_not_init.to_lowercase().contains("before"),
        "VaultNotInitialized display should indicate 'not initialized': got '{msg_not_init}'"
    );
    assert!(
        msg_already_init.to_lowercase().contains("already"),
        "VaultAlreadyInitialized display should indicate 'already': got '{msg_already_init}'"
    );
}

/// InvalidRecoveryCode must exist as a separate variant.
/// This is safe to distinguish from CryptoError because recovery code validation
/// is a check-digit operation, not a crypto oracle.
#[test]
fn invalid_recovery_code_exists_as_separate_variant() {
    let err = WitnessError::InvalidRecoveryCode;
    let msg = format!("{err}");

    assert!(
        msg.to_lowercase().contains("recovery"),
        "InvalidRecoveryCode display should mention 'recovery': got '{msg}'"
    );
}

/// InvalidInput must carry a reason string describing what was malformed.
#[test]
fn invalid_input_carries_reason_string() {
    let reason = "chunk_id must be non-empty".to_string();
    let err = WitnessError::InvalidInput(reason.clone());
    let msg = format!("{err}");

    assert!(
        msg.contains(&reason),
        "InvalidInput display must include the reason: got '{msg}'"
    );
}

/// InvalidInput with different reasons must produce different messages.
#[test]
fn invalid_input_different_reasons_different_messages() {
    let err_a = WitnessError::InvalidInput("field A is missing".to_string());
    let err_b = WitnessError::InvalidInput("field B is too long".to_string());

    assert_ne!(
        format!("{err_a}"),
        format!("{err_b}"),
        "Different InvalidInput reasons should produce different display messages"
    );
}

/// InternalError must exist and produce a generic message.
/// Internal errors should not leak implementation details.
#[test]
fn internal_error_exists_with_generic_message() {
    let err = WitnessError::InternalError;
    let msg = format!("{err}");

    assert!(
        !msg.is_empty(),
        "InternalError must produce a non-empty display message"
    );
    // Should not leak stack traces, file paths, or specific error details.
    assert!(
        !msg.contains('/') && !msg.contains('\\'),
        "InternalError display must not contain file paths: got '{msg}'"
    );
}

/// All variants must implement Debug (required for uniffi::Error derive).
#[test]
fn all_variants_implement_debug() {
    // If any variant fails to implement Debug, this test won't compile.
    let variants: Vec<Box<dyn std::fmt::Debug>> = vec![
        Box::new(WitnessError::CryptoError),
        Box::new(WitnessError::VaultNotInitialized),
        Box::new(WitnessError::VaultAlreadyInitialized),
        Box::new(WitnessError::InvalidRecoveryCode),
        Box::new(WitnessError::InvalidInput("test".to_string())),
        Box::new(WitnessError::InternalError),
    ];

    for v in &variants {
        let debug_repr = format!("{v:?}");
        assert!(!debug_repr.is_empty(), "Debug output must not be empty");
    }
}

/// The Result type alias should work with WitnessError.
#[test]
fn result_type_alias_works() {
    let ok: witness_core::Result<u32> = Ok(42);
    assert_eq!(ok.unwrap(), 42);

    let err: witness_core::Result<u32> = Err(WitnessError::CryptoError);
    assert!(err.is_err());
}
