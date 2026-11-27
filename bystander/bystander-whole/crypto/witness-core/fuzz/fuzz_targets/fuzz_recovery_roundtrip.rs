//! Fuzz target: recovery code generate → validate → wrap → unwrap round-trip.
//!
//! Generates a recovery code, validates it, wraps arbitrary plaintext with it,
//! and unwraps. Verifies the full lifecycle never panics and round-trips correctly.
//! Also exercises encode_recovery_code_from_bytes with arbitrary 32-byte inputs.

#![no_main]

use libfuzzer_sys::fuzz_target;
use witness_core::recovery;

fuzz_target!(|data: &[u8]| {
    // Part 1: encode_recovery_code_from_bytes with arbitrary 32-byte input
    if data.len() >= 32 {
        let mut bytes = [0u8; 32];
        bytes.copy_from_slice(&data[..32]);
        let code = recovery::encode_recovery_code_from_bytes(&bytes);

        // Every encoded code must validate
        assert!(
            recovery::validate_recovery_code(&code),
            "encoded code must validate"
        );

        // Wrap/unwrap round-trip with the remaining fuzz data as plaintext
        let plaintext = data[32..].to_vec();
        let wrapped =
            recovery::wrap_with_recovery_code(plaintext.clone(), &code).expect("wrap must succeed");
        let unwrapped =
            recovery::unwrap_with_recovery_code(wrapped, &code).expect("unwrap must succeed");
        assert_eq!(unwrapped, plaintext, "round-trip must preserve plaintext");

        // HKDF derivations must succeed for valid codes
        let _ = recovery::derive_reset_token(&code).expect("reset_token must succeed");
        let _ = recovery::derive_blob_auth_token(&code).expect("blob_auth_token must succeed");
    }

    // Part 2: generate a fresh code and verify properties
    let fresh = recovery::generate_recovery_code();
    assert!(recovery::validate_recovery_code(&fresh));
});
