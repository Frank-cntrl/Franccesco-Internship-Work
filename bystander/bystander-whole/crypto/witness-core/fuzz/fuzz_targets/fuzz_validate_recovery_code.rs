//! Fuzz target: validate_recovery_code with random strings.
//!
//! Feeds arbitrary bytes (interpreted as UTF-8 lossy) to the recovery code
//! validation function. The function must never panic — only return true/false.
//! Also exercises the HKDF derivation paths to ensure they handle arbitrary
//! recovery code strings without panicking.

#![no_main]

use libfuzzer_sys::fuzz_target;
use witness_core::recovery;

fuzz_target!(|data: &[u8]| {
    // Interpret raw bytes as a string (lossy: invalid UTF-8 becomes replacement chars)
    let input = String::from_utf8_lossy(data);

    // validate_recovery_code: must never panic, returns bool
    let _valid = recovery::validate_recovery_code(&input);

    // Also exercise the wrapping/unwrapping paths with arbitrary code strings.
    // These should return Err(InvalidRecoveryCode) for bad codes, never panic.
    let _ = recovery::wrap_with_recovery_code(vec![0x42; 32], &input);
    let _ = recovery::unwrap_with_recovery_code(vec![0x42; 64], &input);

    // Exercise HKDF derivation paths — should return Err(InvalidRecoveryCode)
    // for malformed codes, never panic.
    let _ = recovery::derive_reset_token(&input);
    let _ = recovery::derive_blob_auth_token(&input);
});
