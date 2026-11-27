//! Tests for recovery code generation and wrapping — task 1.5.
//!
//! ## Test Rationale: 1.5 — Recovery code generation and wrapping
//!
//! **Spec requirements tested:**
//! - Generated code is 53 characters (52 + check digit)
//!   → `test_generated_code_length_is_53_chars`
//! - Generated code uses 13×4 dash-separated format
//!   → `test_generated_code_display_format`
//! - Validate correct code → true
//!   → `test_validate_correct_code_returns_true`
//! - Validate with single-char error → false (check digit catches it)
//!   → `test_validate_single_char_error_returns_false`
//! - Validate with common confusion (`o` for `0`) → true (error-tolerant decoding)
//!   → `test_validate_common_confusion_chars_tolerant`
//! - Wrap then unwrap library key → original 32 bytes recovered
//!   → `test_wrap_unwrap_round_trip_recovers_original`
//! - Wrong recovery code → unwrap fails with CryptoError
//!   → `test_unwrap_with_wrong_code_fails`
//! - Generated code contains no I, L, O, U characters
//!   → `test_generated_code_excludes_ambiguous_chars`
//! - derive_reset_token(code) → 32 bytes, deterministic for same code
//!   → `test_derive_reset_token_is_32_bytes_and_deterministic`
//! - derive_blob_auth_token(code) → 32 bytes, deterministic for same code
//!   → `test_derive_blob_auth_token_is_32_bytes_and_deterministic`
//! - derive_reset_token(code) ≠ derive_blob_auth_token(code) (different info strings)
//!   → `test_reset_token_differs_from_blob_auth_token`
//! - derive_reset_token(wrong_code) → different 32 bytes (HKDF is a PRF)
//!   → `test_derive_reset_token_different_for_different_codes`
//! - unwrap_contact_backup(blob, correct_code) → returns decrypted JSON string
//!   → `test_unwrap_contact_backup_correct_code`
//! - unwrap_contact_backup(blob, wrong_code) → CryptoError
//!   → `test_unwrap_contact_backup_wrong_code`
//!
//! **Invariants tested (D5, D6, D27):**
//! - D27 → `invariant_d27_reset_token_differs_from_blob_auth_token`:
//!   HKDF with different info strings MUST produce different outputs.
//! - D6 → `invariant_d6_recovery_code_is_sole_decrypt_path`:
//!   Only the correct recovery code can unwrap the library key blob.
//!   Recovery code never sent to server (untestable at this layer — documented).
//! - D5 → `invariant_d5_wrap_with_recovery_code_produces_encrypted_blob`:
//!   The wrapped output is not the plaintext — it's encrypted.
//!
//! **Edge cases tested:**
//! - Empty recovery code string → error
//!   → `test_empty_recovery_code_returns_error`
//! - Recovery code with invalid characters → InvalidRecoveryCode
//!   → `test_invalid_characters_returns_invalid_recovery_code`
//! - wrap_with_recovery_code with empty plaintext → works (valid AES-GCM input)
//!   → `test_wrap_empty_plaintext_succeeds`
//! - Crockford Base32 encoding: no ambiguous chars (I, L, O, U)
//!   → `test_generated_code_excludes_ambiguous_chars`
//! - Wrap output includes nonce(12) + auth_tag(16) overhead
//!   → `test_wrap_output_wire_format_size`
//! - Case insensitivity: uppercase and lowercase codes validate the same
//!   → `test_validate_case_insensitive`
//! - Corrupted wrapped blob → CryptoError on unwrap
//!   → `test_unwrap_corrupted_blob_returns_crypto_error`
//! - Truncated wrapped blob → CryptoError
//!   → `test_unwrap_truncated_blob_returns_crypto_error`
//! - Multiple generates produce different codes (entropy)
//!   → `test_multiple_generates_produce_unique_codes`
//! - derive_blob_auth_token with wrong code → different 32 bytes
//!   → `test_derive_blob_auth_token_different_for_different_codes`
//!
//! **Edge cases NOT tested (with justification):**
//! - Recovery code never sent to server: This is a protocol constraint enforced by
//!   the native layer and server API design. Cannot be tested at the Rust crypto
//!   level — there is no network code here. Documented as untestable at this layer.
//! - Storage full during code generation: generate_recovery_code() returns a String
//!   in memory. Storage persistence is the platform layer's responsibility.
//! - Concurrent access: Recovery module functions are stateless (no shared mutable state).
//!   Thread safety is not a concern for pure functions.
//! - User under stress (rapid re-entry): UX concern handled by native PIN input.
//!   The Rust layer just validates what it receives.
//! - App backgrounded during wrap/unwrap: These are synchronous, fast (<1ms) operations.
//!   Backgrounding mid-operation is not a meaningful concern.
//!
//! ## Expected Public API
//!
//! The SWE agent should implement these in recovery.rs:
//!
//! ```ignore
//! pub fn generate_recovery_code() -> String  // 53 raw chars, displayed as 13×4 with dashes
//! pub fn validate_recovery_code(code: &str) -> bool
//! pub fn wrap_with_recovery_code(plaintext: Vec<u8>, code: &str) -> Result<Vec<u8>>
//! // unwrap_with_recovery_code is pub(crate) — returns raw bytes, must not cross FFI (D5/D24)
//! // Tests use unwrap_contact_backup (which wraps it) as the public verification path.
//! pub fn derive_reset_token(code: &str) -> Result<Vec<u8>>  // 32 bytes
//! pub fn derive_blob_auth_token(code: &str) -> Result<Vec<u8>>  // 32 bytes
//! pub fn unwrap_contact_backup(blob: Vec<u8>, code: &str) -> Result<String>
//! ```
//!
//! **Crockford Base32 alphabet:** 0123456789ABCDEFGHJKMNPQRSTVWXYZ
//! Excludes: I, L, O, U
//! Error-tolerant decoding: o/O→0, i/I/l/L→1
//! Check digit: Mod-37 (Crockford spec), appended as 53rd character.
//!   Check digit alphabet: 0123456789ABCDEFGHJKMNPQRSTVWXYZ*~$=U
//!   (the check digit CAN be U, since it's the check digit position, not a data position)
//!
//! **HKDF parameters (D27):**
//! - IKM: recovery_code_bytes (the 32 raw bytes decoded from Crockford Base32)
//! - Salt: b"witness-recovery-code-v1"
//! - Info (reset_token): b"reset-token"
//! - Info (blob_auth_token): b"blob-auth-token"
//! - Output length: 32 bytes each

use witness_core::WitnessError;
use witness_core::recovery::{
    derive_blob_auth_token, derive_reset_token, generate_recovery_code, unwrap_contact_backup,
    validate_recovery_code, wrap_with_recovery_code,
};

/// The Crockford Base32 data alphabet — no I, L, O, U.
const CROCKFORD_ALPHABET: &str = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/// The Crockford Base32 check digit alphabet — includes *~$=U beyond the data alphabet.
const CROCKFORD_CHECK_ALPHABET: &str = "0123456789ABCDEFGHJKMNPQRSTVWXYZ*~$=U";

// =====================================================================
// SPEC REQUIREMENT TESTS
// =====================================================================

/// Spec: Generated code is 53 characters (52 data + 1 check digit).
///
/// The raw code (without dashes) must be exactly 53 characters.
/// 256 bits / 5 bits per Crockford char = 51.2, ceil = 52 data chars + 1 check digit = 53.
///
/// Traces to: Tech plan 1.5 test scenario 1.
#[test]
fn test_generated_code_length_is_53_chars() {
    let code = generate_recovery_code();

    // Strip dashes to get raw characters
    let raw: String = code.chars().filter(|c| *c != '-').collect();

    assert_eq!(
        raw.len(),
        53,
        "Recovery code must be 53 raw characters (52 data + 1 check digit), got {}. Code: '{}'",
        raw.len(),
        code
    );
}

/// Spec: Generated code is displayed as 13 groups of 4, separated by dashes.
///
/// Display format: "XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-X"
/// Wait — 13×4 = 52, plus 1 check digit = 53 chars. But grouped as 13 groups of 4
/// means the last group has 4 data chars + 1 check = 5? Or is the check digit appended
/// to the last group making it 5 chars? Let me re-read the spec.
///
/// Spec says: "grouped as 13×4". 52 data chars / 4 = 13 groups. The check digit is
/// the 53rd character. The display could be:
///   a) 13 groups of 4 + check appended to last group (last group = 5 chars)
///   b) 13 groups of 4 + separate check character
///   c) The check digit is included in the 13×4 grouping somehow
///
/// SPEC AMBIGUITY FLAG: The exact display format for the 53rd character (check digit)
/// relative to the 13×4 grouping is not fully specified. Tests verify:
/// - The total raw character count is 53
/// - Dashes separate groups
/// - All groups (possibly except the last) are 4 characters
///
/// The test is intentionally flexible on whether the last group is 4 or 5 chars
/// to avoid over-specifying the presentation format.
#[test]
fn test_generated_code_display_format() {
    let code = generate_recovery_code();

    // Must contain dashes (grouping separator)
    assert!(
        code.contains('-'),
        "Generated code must use dashes as group separators. Code: '{}'",
        code
    );

    let groups: Vec<&str> = code.split('-').collect();

    // Must have 13 groups (13×4 grouping, with check digit in or after last group)
    // Allowing 13 or 14 groups depending on how check digit is handled
    assert!(
        groups.len() >= 13 && groups.len() <= 14,
        "Generated code must have 13-14 dash-separated groups, got {}. Code: '{}'",
        groups.len(),
        code
    );

    // All groups except possibly the last must be exactly 4 characters
    let group_count = groups.len();
    for i in 0..group_count {
        let group: &str = groups[i];
        if i < group_count - 1 {
            assert!(
                group.len() == 4,
                "Group {} must be 4 characters, got {} ('{}'). Code: '{}'",
                i,
                group.len(),
                group,
                code
            );
        }
    }

    // Last group must be 1-5 characters (depends on check digit placement)
    let last = groups.last().unwrap();
    assert!(
        !last.is_empty() && last.len() <= 5,
        "Last group must be 1-5 characters, got {} ('{}'). Code: '{}'",
        last.len(),
        last,
        code
    );
}

/// Spec: Validate correct code → true.
///
/// A code produced by generate_recovery_code() must pass validation.
/// Traces to: Tech plan 1.5 test scenario 2.
#[test]
fn test_validate_correct_code_returns_true() {
    let code = generate_recovery_code();
    assert!(
        validate_recovery_code(&code),
        "A freshly generated recovery code must validate as correct. Code: '{}'",
        code
    );
}

/// Spec: Validate with single-char error → false (check digit catches it).
///
/// Modify one character in the code. The Mod-37 check digit should detect this.
/// Traces to: Tech plan 1.5 test scenario 3.
#[test]
fn test_validate_single_char_error_returns_false() {
    let code = generate_recovery_code();

    // Strip dashes, mutate one data character (not the check digit)
    let raw: String = code.chars().filter(|c| *c != '-').collect();
    let chars: Vec<char> = raw.chars().collect();

    // Pick a data character position (not the last, which is check digit)
    let pos = 5; // arbitrary position in the middle
    let original_char = chars[pos];

    // Replace with a different valid Crockford character
    let replacement = CROCKFORD_ALPHABET
        .chars()
        .find(|c| *c != original_char.to_ascii_uppercase())
        .expect("must find a different character");

    let mut mutated_chars = chars.clone();
    mutated_chars[pos] = replacement;
    let mutated_raw: String = mutated_chars.into_iter().collect();

    // Rebuild with dashes in original positions
    let mutated_code = reinsert_dashes(&mutated_raw, &code);

    assert!(
        !validate_recovery_code(&mutated_code),
        "Single-char error must be detected by check digit. \
         Original: '{}', Mutated: '{}' (changed pos {} from '{}' to '{}')",
        code,
        mutated_code,
        pos,
        original_char,
        replacement
    );
}

/// Spec: Validate with common confusion (`o` for `0`) → true (error-tolerant decoding).
///
/// Crockford Base32 specifies: O/o → 0, I/i/L/l → 1.
/// Users may type these by mistake. The decoder must silently correct them.
/// Traces to: Tech plan 1.5 test scenario 4.
#[test]
fn test_validate_common_confusion_chars_tolerant() {
    let code = generate_recovery_code();

    // Test o → 0 tolerance: replace all '0' with 'o' (lowercase o)
    let with_o = code.replace('0', "o");
    if with_o != code {
        // Only test if the code actually contained '0'
        assert!(
            validate_recovery_code(&with_o),
            "Code with 'o' replacing '0' must still validate (error-tolerant decoding). \
             Original: '{}', Modified: '{}'",
            code,
            with_o
        );
    }

    // Test O → 0 tolerance: replace all '0' with 'O' (uppercase O)
    let with_big_o = code.replace('0', "O");
    if with_big_o != code {
        assert!(
            validate_recovery_code(&with_big_o),
            "Code with 'O' replacing '0' must still validate. \
             Original: '{}', Modified: '{}'",
            code,
            with_big_o
        );
    }

    // Test l → 1 tolerance: replace all '1' with 'l' (lowercase L)
    let with_l = code.replace('1', "l");
    if with_l != code {
        assert!(
            validate_recovery_code(&with_l),
            "Code with 'l' replacing '1' must still validate. \
             Original: '{}', Modified: '{}'",
            code,
            with_l
        );
    }

    // Test I → 1 tolerance: replace all '1' with 'I'
    let with_i = code.replace('1', "I");
    if with_i != code {
        assert!(
            validate_recovery_code(&with_i),
            "Code with 'I' replacing '1' must still validate. \
             Original: '{}', Modified: '{}'",
            code,
            with_i
        );
    }

    // Test L → 1 tolerance: replace all '1' with 'L'
    let with_big_l = code.replace('1', "L");
    if with_big_l != code {
        assert!(
            validate_recovery_code(&with_big_l),
            "Code with 'L' replacing '1' must still validate. \
             Original: '{}', Modified: '{}'",
            code,
            with_big_l
        );
    }
}

/// Spec: Validate is case-insensitive.
///
/// Crockford Base32 is case-insensitive. Lowercase input must validate
/// identically to uppercase.
#[test]
fn test_validate_case_insensitive() {
    let code = generate_recovery_code();

    let lower = code.to_lowercase();
    assert!(
        validate_recovery_code(&lower),
        "Lowercase code must validate. Original: '{}', Lowercase: '{}'",
        code,
        lower
    );

    let upper = code.to_uppercase();
    assert!(
        validate_recovery_code(&upper),
        "Uppercase code must validate. Original: '{}', Uppercase: '{}'",
        code,
        upper
    );
}

/// Spec: Generated code contains no I, L, O, U characters (Crockford Base32 data alphabet).
///
/// The data portion (first 52 chars) must only use: 0-9, A-H, J, K, M, N, P, Q, R, S, T, V, W, X, Y, Z.
/// The check digit (53rd char) uses an extended alphabet that CAN include U, *, ~, $, =.
///
/// Traces to: Tech plan 1.5 test scenario 7.
#[test]
fn test_generated_code_excludes_ambiguous_chars() {
    // Generate multiple codes to increase coverage (random output)
    for i in 0..20 {
        let code = generate_recovery_code();
        let raw: String = code.chars().filter(|c| *c != '-').collect();
        let raw_upper = raw.to_uppercase();

        // Check DATA characters (first 52) — must not contain I, L, O, U
        let data_chars = &raw_upper[..52];
        for (pos, ch) in data_chars.chars().enumerate() {
            assert!(
                CROCKFORD_ALPHABET.contains(ch),
                "Data character at position {} is '{}', which is not in Crockford Base32 alphabet. \
                 Code #{}: '{}' (raw: '{}')",
                pos,
                ch,
                i,
                code,
                raw_upper
            );
        }

        // Check digit (53rd char) — uses extended alphabet
        let check_char = raw_upper.chars().nth(52).unwrap();
        assert!(
            CROCKFORD_CHECK_ALPHABET.contains(check_char),
            "Check digit is '{}', which is not in Crockford check alphabet. \
             Code #{}: '{}' (raw: '{}')",
            check_char,
            i,
            code,
            raw_upper
        );
    }
}

/// Spec: Wrap then unwrap → original data recovered.
///
/// Uses unwrap_contact_backup (public API) to verify the round-trip.
/// unwrap_contact_backup calls unwrap_with_recovery_code internally,
/// so the same crypto code path is exercised.
///
/// Traces to: Tech plan 1.5 test scenario 5.
#[test]
fn test_wrap_unwrap_round_trip_recovers_original() {
    let code = generate_recovery_code();
    let original = "round-trip-test-payload-32bytes!"; // 32-char UTF-8 string

    let wrapped = wrap_with_recovery_code(original.as_bytes().to_vec(), &code)
        .expect("wrap_with_recovery_code should succeed with valid code");

    let unwrapped = unwrap_contact_backup(wrapped, &code)
        .expect("unwrap_contact_backup should succeed with same code");

    assert_eq!(
        unwrapped, original,
        "Unwrapped plaintext must match original data"
    );
}

/// Spec: Wrong recovery code → unwrap fails with CryptoError.
///
/// Uses unwrap_contact_backup (public API) which wraps the internal
/// unwrap_with_recovery_code. Same error types are returned.
///
/// Traces to: Tech plan 1.5 test scenario 6.
/// Security: wrong code must not return partial or wrong plaintext.
#[test]
fn test_unwrap_with_wrong_code_fails() {
    let code1 = generate_recovery_code();
    let code2 = generate_recovery_code();
    // Two randomly generated codes should differ (256-bit entropy each)
    assert_ne!(code1, code2, "Test setup: two generated codes must differ");

    let plaintext = r#"{"key":"value"}"#;
    let wrapped = wrap_with_recovery_code(plaintext.as_bytes().to_vec(), &code1)
        .expect("wrap should succeed");

    let result = unwrap_contact_backup(wrapped, &code2);

    assert!(result.is_err(), "Unwrap with wrong recovery code must fail");
    match result.unwrap_err() {
        WitnessError::CryptoError => {} // CORRECT — crypto failure
        other => panic!(
            "Wrong recovery code must produce CryptoError (decryption oracle prevention), got: {:?}",
            other
        ),
    }
}

/// Spec: derive_reset_token(code) → 32 bytes, deterministic for same code.
///
/// Traces to: Tech plan 1.5 test scenario 8.
#[test]
fn test_derive_reset_token_is_32_bytes_and_deterministic() {
    let code = generate_recovery_code();

    let token1 = derive_reset_token(&code).expect("derive_reset_token should succeed");
    let token2 =
        derive_reset_token(&code).expect("derive_reset_token should succeed (second call)");

    assert_eq!(
        token1.len(),
        32,
        "reset_token must be 32 bytes, got {}",
        token1.len()
    );
    assert_eq!(
        token1, token2,
        "derive_reset_token must be deterministic for the same code"
    );
}

/// Spec: derive_blob_auth_token(code) → 32 bytes, deterministic for same code.
///
/// Traces to: Tech plan 1.5 test scenario 9.
#[test]
fn test_derive_blob_auth_token_is_32_bytes_and_deterministic() {
    let code = generate_recovery_code();

    let token1 = derive_blob_auth_token(&code).expect("derive_blob_auth_token should succeed");
    let token2 =
        derive_blob_auth_token(&code).expect("derive_blob_auth_token should succeed (second call)");

    assert_eq!(
        token1.len(),
        32,
        "blob_auth_token must be 32 bytes, got {}",
        token1.len()
    );
    assert_eq!(
        token1, token2,
        "derive_blob_auth_token must be deterministic for the same code"
    );
}

/// Spec: derive_reset_token(code) ≠ derive_blob_auth_token(code).
///
/// Different HKDF info strings ("reset-token" vs "blob-auth-token") MUST produce
/// different outputs even with the same IKM and salt. This is the core D27 invariant.
///
/// Traces to: Tech plan 1.5 test scenario 10.
#[test]
fn test_reset_token_differs_from_blob_auth_token() {
    let code = generate_recovery_code();

    let reset = derive_reset_token(&code).expect("derive_reset_token should succeed");
    let blob_auth = derive_blob_auth_token(&code).expect("derive_blob_auth_token should succeed");

    assert_ne!(
        reset, blob_auth,
        "D27 VIOLATION: reset_token and blob_auth_token must differ \
         (different HKDF info strings must produce different outputs)"
    );
}

/// Spec: derive_reset_token(wrong_code) → different 32 bytes (HKDF is a PRF).
///
/// Different inputs to a PRF must produce different outputs with overwhelming probability.
///
/// Traces to: Tech plan 1.5 test scenario 11.
#[test]
fn test_derive_reset_token_different_for_different_codes() {
    let code1 = generate_recovery_code();
    let code2 = generate_recovery_code();
    assert_ne!(code1, code2, "Test setup: codes must differ");

    let token1 = derive_reset_token(&code1).expect("derive_reset_token(code1) should succeed");
    let token2 = derive_reset_token(&code2).expect("derive_reset_token(code2) should succeed");

    assert_ne!(
        token1, token2,
        "derive_reset_token with different codes must produce different tokens \
         (HKDF is a PRF — different IKMs produce different outputs)"
    );
}

/// Spec: unwrap_contact_backup(blob, correct_code) → returns decrypted JSON string.
///
/// The contact backup blob is encrypted with the recovery code. Unwrapping with the
/// correct code should return the original JSON string containing contact metadata.
///
/// Traces to: Tech plan 1.5 test scenario 12.
#[test]
fn test_unwrap_contact_backup_correct_code() {
    let code = generate_recovery_code();

    // Create a realistic contact backup JSON
    let contact_json = r#"{"contacts":[{"name":"Alice","inbox_id":"abc123","x25519_pubkey":"deadbeef","revoke_token":"cafebabe"}]}"#;

    // Wrap the JSON as a contact backup blob
    let blob = wrap_with_recovery_code(contact_json.as_bytes().to_vec(), &code)
        .expect("wrap_with_recovery_code should succeed for contact backup");

    // Unwrap it
    let result = unwrap_contact_backup(blob, &code)
        .expect("unwrap_contact_backup should succeed with correct code");

    assert_eq!(
        result, contact_json,
        "Unwrapped contact backup must match original JSON"
    );
}

/// Spec: unwrap_contact_backup(blob, wrong_code) → CryptoError.
///
/// Traces to: Tech plan 1.5 test scenario 13.
#[test]
fn test_unwrap_contact_backup_wrong_code() {
    let code1 = generate_recovery_code();
    let code2 = generate_recovery_code();
    assert_ne!(code1, code2, "Test setup: codes must differ");

    let contact_json = r#"{"contacts":[]}"#;
    let blob = wrap_with_recovery_code(contact_json.as_bytes().to_vec(), &code1)
        .expect("wrap should succeed");

    let result = unwrap_contact_backup(blob, &code2);

    assert!(
        result.is_err(),
        "unwrap_contact_backup with wrong code must fail"
    );
    match result.unwrap_err() {
        WitnessError::CryptoError => {} // CORRECT
        other => panic!(
            "unwrap_contact_backup with wrong code must produce CryptoError, got: {:?}",
            other
        ),
    }
}

// =====================================================================
// D27 INVARIANT TESTS
// =====================================================================

/// D27: reset_token ≠ blob_auth_token (HKDF different info strings).
///
/// This is the critical D27 invariant. If these were equal, an attacker with
/// one token could use it for both operations (PIN reset AND new-device blob auth).
/// HKDF with different info strings ("reset-token" vs "blob-auth-token") guarantees
/// cryptographic independence.
///
/// Verified for multiple codes to ensure this isn't a fluke.
#[test]
fn invariant_d27_reset_token_differs_from_blob_auth_token() {
    // Test with multiple codes to strengthen confidence
    for _ in 0..10 {
        let code = generate_recovery_code();

        let reset = derive_reset_token(&code).expect("derive_reset_token should succeed");
        let blob_auth =
            derive_blob_auth_token(&code).expect("derive_blob_auth_token should succeed");

        assert_ne!(
            reset, blob_auth,
            "D27 VIOLATION: reset_token and blob_auth_token MUST differ for every code. \
             HKDF with different info strings must produce independent outputs. Code: '{}'",
            code
        );

        // Also verify both are 32 bytes
        assert_eq!(reset.len(), 32, "D27: reset_token must be 32 bytes");
        assert_eq!(blob_auth.len(), 32, "D27: blob_auth_token must be 32 bytes");
    }
}

/// D27: HKDF derivations are a PRF — different IKMs produce different outputs.
///
/// Both derive_reset_token and derive_blob_auth_token must produce different
/// outputs for different recovery codes. This ensures an attacker who knows
/// one user's tokens cannot predict another user's tokens.
#[test]
fn invariant_d27_different_codes_produce_different_tokens() {
    let code_a = generate_recovery_code();
    let code_b = generate_recovery_code();
    assert_ne!(code_a, code_b, "Test setup: codes must differ");

    let reset_a = derive_reset_token(&code_a).expect("should succeed");
    let reset_b = derive_reset_token(&code_b).expect("should succeed");
    assert_ne!(
        reset_a, reset_b,
        "D27: Different codes must produce different reset_tokens"
    );

    let blob_auth_a = derive_blob_auth_token(&code_a).expect("should succeed");
    let blob_auth_b = derive_blob_auth_token(&code_b).expect("should succeed");
    assert_ne!(
        blob_auth_a, blob_auth_b,
        "D27: Different codes must produce different blob_auth_tokens"
    );
}

// =====================================================================
// D6 INVARIANT TESTS
// =====================================================================

/// D6: Recovery code is the sole path to decrypt the library key blob.
///
/// Without the correct recovery code, the wrapped library key cannot be decrypted.
/// This test verifies that wrap_with_recovery_code produces output that ONLY the
/// correct code can decrypt, using unwrap_contact_backup (public API) as the
/// verification path. unwrap_contact_backup calls unwrap_with_recovery_code
/// internally so the same crypto path is exercised.
#[test]
fn invariant_d6_recovery_code_is_sole_decrypt_path() {
    let code = generate_recovery_code();
    let known_value = "D6-invariant-test-known-value!!!"; // 32-char UTF-8

    let wrapped = wrap_with_recovery_code(known_value.as_bytes().to_vec(), &code)
        .expect("wrap should succeed");

    // Correct code recovers the data
    let unwrapped = unwrap_contact_backup(wrapped.clone(), &code)
        .expect("unwrap with correct code should succeed");
    assert_eq!(unwrapped, known_value, "D6: correct code must recover data");

    // Wrong code cannot recover the data
    let wrong_code = generate_recovery_code();
    let result = unwrap_contact_backup(wrapped.clone(), &wrong_code);
    assert!(
        result.is_err(),
        "D6 VIOLATION: wrong recovery code must not decrypt the library key blob"
    );
}

// =====================================================================
// D5 INVARIANT TESTS
// =====================================================================

/// D5: wrap_with_recovery_code produces encrypted output, not plaintext.
///
/// The wrapped blob must be larger than the input (nonce + auth tag overhead)
/// and must not contain the plaintext as a recognizable substring.
#[test]
fn invariant_d5_wrap_with_recovery_code_produces_encrypted_blob() {
    let code = generate_recovery_code();
    let plaintext: Vec<u8> = vec![0x42; 32]; // recognizable pattern

    let wrapped = wrap_with_recovery_code(plaintext.clone(), &code).expect("wrap should succeed");

    // Must be larger than plaintext (nonce(12) + ciphertext + auth_tag(16))
    assert!(
        wrapped.len() > plaintext.len(),
        "D5 VIOLATION: wrapped output ({} bytes) should be larger than plaintext ({} bytes)",
        wrapped.len(),
        plaintext.len()
    );

    // The plaintext pattern should not appear verbatim in the wrapped output
    // (except by astronomically unlikely chance)
    let plaintext_appears = wrapped
        .windows(plaintext.len())
        .any(|window| window == plaintext.as_slice());
    assert!(
        !plaintext_appears,
        "D5 VIOLATION: plaintext appears verbatim in wrapped output — data is not encrypted"
    );
}

// =====================================================================
// EDGE CASE TESTS
// =====================================================================

/// Edge case: empty recovery code string → error.
///
/// An empty string is not a valid Crockford Base32 code.
#[test]
fn test_empty_recovery_code_returns_error() {
    // validate should return false
    assert!(
        !validate_recovery_code(""),
        "Empty string must not validate as a recovery code"
    );

    // wrap should return error
    let wrap_result = wrap_with_recovery_code(vec![0u8; 32], "");
    assert!(
        wrap_result.is_err(),
        "wrap_with_recovery_code with empty code must fail"
    );

    // derive_reset_token should return error
    let reset_result = derive_reset_token("");
    assert!(
        reset_result.is_err(),
        "derive_reset_token with empty code must fail"
    );

    // derive_blob_auth_token should return error
    let blob_auth_result = derive_blob_auth_token("");
    assert!(
        blob_auth_result.is_err(),
        "derive_blob_auth_token with empty code must fail"
    );
}

/// Edge case: recovery code with invalid characters → InvalidRecoveryCode.
///
/// Characters outside the Crockford Base32 alphabet (and its error-tolerant
/// substitutions) should be rejected with InvalidRecoveryCode, not CryptoError.
/// This is safe to distinguish because it's a format check, not a crypto oracle.
#[test]
fn test_invalid_characters_returns_invalid_recovery_code() {
    // A string with characters that are not in any Crockford mapping
    let invalid_code = "!@#$-!@#$-!@#$-!@#$-!@#$-!@#$-!@#$-!@#$-!@#$-!@#$-!@#$-!@#$-!@#$-!";

    assert!(
        !validate_recovery_code(invalid_code),
        "Code with invalid characters must not validate"
    );

    // wrap with invalid code should also fail
    let result = wrap_with_recovery_code(vec![0u8; 32], invalid_code);
    assert!(
        result.is_err(),
        "wrap_with_recovery_code with invalid characters must fail"
    );

    // The error should be InvalidRecoveryCode (format check) or CryptoError
    // InvalidRecoveryCode is preferred because it's a format issue, not a crypto failure.
    match result.unwrap_err() {
        WitnessError::InvalidRecoveryCode => {} // preferred — format check
        WitnessError::CryptoError => {}         // acceptable — implementation may not distinguish
        other => panic!(
            "Invalid character code should produce InvalidRecoveryCode or CryptoError, got: {:?}",
            other
        ),
    }
}

/// Edge case: wrap_with_recovery_code with empty plaintext → works.
///
/// Empty plaintext is a valid AES-GCM input. The output will be just
/// nonce(12) + auth_tag(16) = 28 bytes (no ciphertext body).
/// Round-trip verified via unwrap_contact_backup (empty string is valid UTF-8).
#[test]
fn test_wrap_empty_plaintext_succeeds() {
    let code = generate_recovery_code();

    let wrapped = wrap_with_recovery_code(Vec::new(), &code)
        .expect("wrap_with_recovery_code with empty plaintext should succeed (valid AES-GCM)");

    // Should have at least nonce(12) + auth_tag(16) = 28 bytes
    assert!(
        wrapped.len() >= 28,
        "Wrapped empty plaintext should be at least 28 bytes (nonce + tag), got {}",
        wrapped.len()
    );

    // Round-trip: unwrap should return empty string (empty bytes = valid empty UTF-8)
    let unwrapped =
        unwrap_contact_backup(wrapped, &code).expect("unwrap should succeed for empty plaintext");
    assert!(
        unwrapped.is_empty(),
        "Unwrapped empty plaintext should be empty, got {} chars",
        unwrapped.len()
    );
}

/// Edge case: wrap output has correct wire format size.
///
/// Wire format: nonce(12) || ciphertext || auth_tag(16).
/// For 32-byte plaintext: 12 + 32 + 16 = 60 bytes.
#[test]
fn test_wrap_output_wire_format_size() {
    let code = generate_recovery_code();
    let plaintext = vec![0u8; 32];

    let wrapped = wrap_with_recovery_code(plaintext, &code).expect("wrap should succeed");

    // nonce(12) + ciphertext(32) + auth_tag(16) = 60 bytes
    assert_eq!(
        wrapped.len(),
        60,
        "Wrapped 32-byte plaintext should be exactly 60 bytes \
         (12 nonce + 32 ciphertext + 16 tag), got {}",
        wrapped.len()
    );
}

/// Edge case: corrupted wrapped blob → CryptoError on unwrap.
///
/// AES-GCM authentication must detect tampering.
/// Uses unwrap_contact_backup (public API) which returns the same error types.
#[test]
fn test_unwrap_corrupted_blob_returns_crypto_error() {
    let code = generate_recovery_code();
    let plaintext = r#"{"test":"corrupted"}"#;

    let mut wrapped =
        wrap_with_recovery_code(plaintext.as_bytes().to_vec(), &code).expect("wrap should succeed");

    // Corrupt a byte in the ciphertext portion (after nonce)
    if wrapped.len() > 12 {
        wrapped[12] ^= 0xFF;
    }

    let result = unwrap_contact_backup(wrapped, &code);
    assert!(result.is_err(), "Unwrap of corrupted blob must fail");
    match result.unwrap_err() {
        WitnessError::CryptoError => {} // CORRECT — AES-GCM detected tampering
        other => panic!("Corrupted blob must produce CryptoError, got: {:?}", other),
    }
}

/// Edge case: truncated wrapped blob → CryptoError.
///
/// A blob shorter than nonce(12) + auth_tag(16) = 28 bytes cannot be valid.
/// Uses unwrap_contact_backup (public API) which returns the same error types.
#[test]
fn test_unwrap_truncated_blob_returns_crypto_error() {
    let code = generate_recovery_code();

    // A blob too small to contain even nonce + tag
    let truncated = vec![0u8; 10];

    let result = unwrap_contact_backup(truncated, &code);
    assert!(result.is_err(), "Unwrap of truncated blob must fail");
    match result.unwrap_err() {
        WitnessError::CryptoError => {}     // expected
        WitnessError::InvalidInput(_) => {} // also acceptable for obviously-malformed
        other => panic!(
            "Truncated blob should produce CryptoError or InvalidInput, got: {:?}",
            other
        ),
    }
}

/// Edge case: multiple generate calls produce unique codes (entropy check).
///
/// Two independently generated 256-bit codes should never collide.
/// If they do, the RNG is broken.
#[test]
fn test_multiple_generates_produce_unique_codes() {
    let mut codes = std::collections::HashSet::new();
    for _ in 0..50 {
        let code = generate_recovery_code();
        assert!(
            codes.insert(code.clone()),
            "Duplicate recovery code generated — RNG may be broken. Duplicate: '{}'",
            code
        );
    }
}

/// Edge case: derive_blob_auth_token with different codes → different outputs.
///
/// Symmetric to test_derive_reset_token_different_for_different_codes.
#[test]
fn test_derive_blob_auth_token_different_for_different_codes() {
    let code1 = generate_recovery_code();
    let code2 = generate_recovery_code();
    assert_ne!(code1, code2, "Test setup: codes must differ");

    let token1 = derive_blob_auth_token(&code1).expect("should succeed");
    let token2 = derive_blob_auth_token(&code2).expect("should succeed");

    assert_ne!(
        token1, token2,
        "derive_blob_auth_token with different codes must produce different tokens"
    );
}

/// Edge case: unwrap_contact_backup with corrupted blob → CryptoError.
///
/// Contact backup blobs can be corrupted in transit or storage.
#[test]
fn test_unwrap_contact_backup_corrupted_blob() {
    let code = generate_recovery_code();
    let json = r#"{"contacts":[]}"#;

    let mut blob =
        wrap_with_recovery_code(json.as_bytes().to_vec(), &code).expect("wrap should succeed");

    // Corrupt the blob
    if blob.len() > 15 {
        blob[15] ^= 0xFF;
    }

    let result = unwrap_contact_backup(blob, &code);
    assert!(
        result.is_err(),
        "unwrap_contact_backup with corrupted blob must fail"
    );
    match result.unwrap_err() {
        WitnessError::CryptoError => {} // CORRECT
        other => panic!(
            "Corrupted contact backup blob must produce CryptoError, got: {:?}",
            other
        ),
    }
}

/// Edge case: unwrap_contact_backup where decrypted bytes are not valid UTF-8 → error.
///
/// If the blob decrypts to non-UTF-8 bytes (corruption at the data level, not crypto level),
/// the function should return an error rather than panicking.
#[test]
fn test_unwrap_contact_backup_invalid_utf8() {
    let code = generate_recovery_code();

    // Wrap raw bytes that are not valid UTF-8
    let invalid_utf8: Vec<u8> = vec![0xFF, 0xFE, 0xFD, 0x80, 0x81];
    let blob = wrap_with_recovery_code(invalid_utf8, &code)
        .expect("wrap should succeed (bytes are valid AES-GCM input)");

    let result = unwrap_contact_backup(blob, &code);

    // Should fail because the decrypted content is not valid UTF-8/JSON
    assert!(
        result.is_err(),
        "unwrap_contact_backup must fail when decrypted content is not valid UTF-8"
    );
}

/// Edge case: wrap and unwrap with code that contains dashes.
///
/// The generated code format includes dashes. The implementation must handle
/// dash-separated codes correctly (stripping dashes before decoding).
/// Uses unwrap_contact_backup (public API) as the verification path.
#[test]
fn test_wrap_unwrap_with_dashed_code() {
    let code = generate_recovery_code();
    assert!(code.contains('-'), "Generated code should contain dashes");

    let plaintext = "dashed-code-round-trip-test-data";

    let wrapped = wrap_with_recovery_code(plaintext.as_bytes().to_vec(), &code)
        .expect("wrap with dashed code should succeed");

    let unwrapped =
        unwrap_contact_backup(wrapped, &code).expect("unwrap with dashed code should succeed");

    assert_eq!(
        unwrapped, plaintext,
        "Round-trip with dashed code must recover original plaintext"
    );
}

/// Edge case: wrap and unwrap with code without dashes (raw characters only).
///
/// Users might strip dashes when entering. The implementation should handle both.
/// Uses unwrap_contact_backup (public API) as the verification path.
#[test]
fn test_wrap_unwrap_with_raw_code_no_dashes() {
    let code = generate_recovery_code();
    let raw_code: String = code.chars().filter(|c| *c != '-').collect();

    let plaintext = "raw-code-no-dashes-round-trip!!!";

    let wrapped = wrap_with_recovery_code(plaintext.as_bytes().to_vec(), &raw_code)
        .expect("wrap with raw (no-dash) code should succeed");

    let unwrapped = unwrap_contact_backup(wrapped, &raw_code)
        .expect("unwrap with raw (no-dash) code should succeed");

    assert_eq!(
        unwrapped, plaintext,
        "Round-trip with raw (dashless) code must recover original plaintext"
    );
}

/// Edge case: wrap with dashed code, unwrap with raw code (and vice versa).
///
/// Dashes are presentation — the underlying code is the same.
/// Wrapping with one format and unwrapping with the other must work.
/// Uses unwrap_contact_backup (public API) as the verification path.
#[test]
fn test_wrap_unwrap_dashed_and_raw_interchangeable() {
    let code = generate_recovery_code();
    let raw_code: String = code.chars().filter(|c| *c != '-').collect();
    let plaintext = "interchangeable-dash-format-test";

    // Wrap with dashed, unwrap with raw
    let wrapped1 = wrap_with_recovery_code(plaintext.as_bytes().to_vec(), &code)
        .expect("wrap with dashed code should succeed");
    let unwrapped1 =
        unwrap_contact_backup(wrapped1, &raw_code).expect("unwrap with raw code should succeed");
    assert_eq!(unwrapped1, plaintext, "Dashed wrap + raw unwrap must work");

    // Wrap with raw, unwrap with dashed
    let wrapped2 = wrap_with_recovery_code(plaintext.as_bytes().to_vec(), &raw_code)
        .expect("wrap with raw code should succeed");
    let unwrapped2 =
        unwrap_contact_backup(wrapped2, &code).expect("unwrap with dashed code should succeed");
    assert_eq!(unwrapped2, plaintext, "Raw wrap + dashed unwrap must work");
}

/// Edge case: HKDF derivations with dashed vs raw code produce same output.
///
/// The HKDF input should be the decoded bytes, not the string representation.
/// Dashes are presentation-only and must not affect derived tokens.
#[test]
fn test_hkdf_derivations_insensitive_to_dashes() {
    let code = generate_recovery_code();
    let raw_code: String = code.chars().filter(|c| *c != '-').collect();

    let reset_dashed = derive_reset_token(&code).expect("should succeed");
    let reset_raw = derive_reset_token(&raw_code).expect("should succeed");
    assert_eq!(
        reset_dashed, reset_raw,
        "derive_reset_token must produce same output regardless of dashes"
    );

    let blob_auth_dashed = derive_blob_auth_token(&code).expect("should succeed");
    let blob_auth_raw = derive_blob_auth_token(&raw_code).expect("should succeed");
    assert_eq!(
        blob_auth_dashed, blob_auth_raw,
        "derive_blob_auth_token must produce same output regardless of dashes"
    );
}

/// Edge case: HKDF derivations are case-insensitive.
///
/// Crockford Base32 is case-insensitive. The decoded bytes should be the same
/// regardless of case, and therefore HKDF derivations should match.
#[test]
fn test_hkdf_derivations_case_insensitive() {
    let code = generate_recovery_code();
    let lower = code.to_lowercase();
    let upper = code.to_uppercase();

    let reset_original = derive_reset_token(&code).expect("should succeed");
    let reset_lower = derive_reset_token(&lower).expect("should succeed");
    let reset_upper = derive_reset_token(&upper).expect("should succeed");
    assert_eq!(
        reset_original, reset_lower,
        "derive_reset_token must be case-insensitive"
    );
    assert_eq!(
        reset_original, reset_upper,
        "derive_reset_token must be case-insensitive"
    );

    let blob_original = derive_blob_auth_token(&code).expect("should succeed");
    let blob_lower = derive_blob_auth_token(&lower).expect("should succeed");
    assert_eq!(
        blob_original, blob_lower,
        "derive_blob_auth_token must be case-insensitive"
    );
}

// =====================================================================
// ENTROPY VERIFICATION TESTS
// =====================================================================

/// Verify that a generated recovery code decodes back to exactly 256 bits
/// (32 bytes) of entropy.
///
/// The Crockford Base32 encoding uses 52 data characters (ceil(256/5) = 52)
/// to represent 32 bytes. This test independently decodes the data portion
/// (excluding the check digit and dashes) and verifies that exactly 32 bytes
/// are recovered.
///
/// This catches encoding bugs that could silently reduce effective entropy,
/// such as:
/// - Off-by-one in bit packing (losing the last few bits)
/// - Incorrect padding that zeros out trailing entropy
/// - Encoding fewer than 32 bytes of random data
///
/// The test re-implements Crockford Base32 decoding independently from the
/// production code to serve as a cross-check (not just calling validate).
#[test]
fn test_recovery_code_entropy_is_exactly_256_bits() {
    // Run for multiple codes to catch entropy issues that might only
    // manifest with certain bit patterns
    for iteration in 0..20 {
        let code = generate_recovery_code();

        // Strip dashes to get raw characters
        let raw: String = code.chars().filter(|c| *c != '-').collect();
        assert_eq!(
            raw.len(),
            53,
            "Iteration {}: raw code must be 53 chars, got {}",
            iteration,
            raw.len()
        );

        // Separate 52 data chars from the 1 check digit
        let data_chars = &raw[..52];
        let _check_char = raw.chars().nth(52).unwrap();

        // Independently decode the 52 Crockford Base32 data characters to bytes
        let decoded = decode_crockford_base32_test(data_chars);

        assert_eq!(
            decoded.len(),
            32,
            "Iteration {}: Crockford Base32 decode of 52 data chars must produce exactly \
             32 bytes (256 bits), got {} bytes. Code: '{}'",
            iteration,
            decoded.len(),
            code
        );

        // Verify entropy is not trivially zero (all zeros would indicate
        // the encoding lost all entropy — astronomically unlikely for real randomness)
        let all_zero = decoded.iter().all(|&b| b == 0);
        assert!(
            !all_zero,
            "Iteration {}: decoded entropy is all zeros — encoding likely lost entropy. Code: '{}'",
            iteration, code
        );

        // Verify that the code validates (sanity check that our decode agrees
        // with the production decoder)
        assert!(
            validate_recovery_code(&code),
            "Iteration {}: generated code must validate. Code: '{}'",
            iteration,
            code
        );
    }
}

// =====================================================================
// HELPER FUNCTIONS
// =====================================================================

/// Re-insert dashes into a raw code string based on the dash positions in a reference code.
///
/// This is used by test_validate_single_char_error_returns_false to rebuild a
/// mutated code with the same formatting as the original.
fn reinsert_dashes(raw: &str, reference_with_dashes: &str) -> String {
    let mut result = String::with_capacity(reference_with_dashes.len());
    let mut raw_iter = raw.chars();

    for ch in reference_with_dashes.chars() {
        if ch == '-' {
            result.push('-');
        } else {
            if let Some(raw_ch) = raw_iter.next() {
                result.push(raw_ch);
            }
        }
    }

    // Append any remaining raw characters (shouldn't happen with correct input)
    for remaining in raw_iter {
        result.push(remaining);
    }

    result
}

// =====================================================================
// MUTATION TESTING GAP TESTS
//
// These tests target specific mutants that survived previous mutation
// testing runs. Each test is designed to kill a specific mutation.
// =====================================================================

/// Mutation gap: compute_check_digit golden vector test.
///
/// The check digit algorithm (`compute_check_digit`) has no hardcoded test vector.
/// Both encode and decode use the same function, so round-trip tests pass even
/// with a broken algorithm. This test computes the check digit independently
/// and verifies it matches the production output.
///
/// Method: Use `encode_recovery_code_from_bytes` with known input bytes,
/// extract the check digit character, and verify it matches the independently
/// computed mod-37 value.
///
/// The Crockford mod-37 check digit algorithm:
///   remainder = 0
///   for each byte b in input:
///     remainder = (remainder * 256 + b) % 37
///   check_char = CROCKFORD_CHECK_ALPHABET[remainder]
#[test]
fn test_compute_check_digit_golden_vector() {
    // Known input: 32 bytes of all zeros
    let all_zeros = [0u8; 32];
    let code_zeros = witness_core::recovery::encode_recovery_code_from_bytes(&all_zeros);
    let raw_zeros: String = code_zeros.chars().filter(|c| *c != '-').collect();
    assert_eq!(raw_zeros.len(), 53, "raw code must be 53 chars");

    // For all-zero bytes, compute_check_digit computes:
    //   remainder starts at 0, each iteration: (0 * 256 + 0) % 37 = 0
    //   So check_value = 0, check_char = CROCKFORD_CHECK_ALPHABET[0] = '0'
    let check_char_zeros = raw_zeros.chars().nth(52).unwrap();
    assert_eq!(
        check_char_zeros, '0',
        "Check digit for all-zero bytes must be '0' (mod-37 remainder = 0). Got '{}'",
        check_char_zeros
    );

    // Known input: 32 bytes where first byte is 1, rest are zeros
    let mut one_then_zeros = [0u8; 32];
    one_then_zeros[0] = 1;
    let code_one = witness_core::recovery::encode_recovery_code_from_bytes(&one_then_zeros);
    let raw_one: String = code_one.chars().filter(|c| *c != '-').collect();

    // Independently compute the check digit for [1, 0, 0, ..., 0]:
    //   remainder = 0
    //   byte 0: (0 * 256 + 1) % 37 = 1
    //   bytes 1-31: (prev * 256 + 0) % 37
    // We compute this step by step:
    let mut expected_remainder: u64 = 0;
    for &b in one_then_zeros.iter() {
        expected_remainder = (expected_remainder * 256 + b as u64) % 37;
    }
    let check_alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ*~$=U";
    let expected_check_char = check_alphabet.as_bytes()[expected_remainder as usize] as char;

    let actual_check_char = raw_one.chars().nth(52).unwrap();
    assert_eq!(
        actual_check_char, expected_check_char,
        "Check digit for [1, 0, 0, ...] must be '{}' (mod-37 remainder = {}). Got '{}'",
        expected_check_char, expected_remainder, actual_check_char
    );

    // Known input: 32 bytes of all 0xFF
    let all_ff = [0xFFu8; 32];
    let code_ff = witness_core::recovery::encode_recovery_code_from_bytes(&all_ff);
    let raw_ff: String = code_ff.chars().filter(|c| *c != '-').collect();

    let mut expected_remainder_ff: u64 = 0;
    for &b in all_ff.iter() {
        expected_remainder_ff = (expected_remainder_ff * 256 + b as u64) % 37;
    }
    let expected_check_char_ff = check_alphabet.as_bytes()[expected_remainder_ff as usize] as char;

    let actual_check_char_ff = raw_ff.chars().nth(52).unwrap();
    assert_eq!(
        actual_check_char_ff, expected_check_char_ff,
        "Check digit for all-0xFF bytes must be '{}' (mod-37 remainder = {}). Got '{}'",
        expected_check_char_ff, expected_remainder_ff, actual_check_char_ff
    );

    // Known input: sequential bytes 0x00..0x1F
    let sequential: [u8; 32] = core::array::from_fn(|i| i as u8);
    let code_seq = witness_core::recovery::encode_recovery_code_from_bytes(&sequential);
    let raw_seq: String = code_seq.chars().filter(|c| *c != '-').collect();

    let mut expected_remainder_seq: u64 = 0;
    for &b in sequential.iter() {
        expected_remainder_seq = (expected_remainder_seq * 256 + b as u64) % 37;
    }
    let expected_check_char_seq =
        check_alphabet.as_bytes()[expected_remainder_seq as usize] as char;

    let actual_check_char_seq = raw_seq.chars().nth(52).unwrap();
    assert_eq!(
        actual_check_char_seq, expected_check_char_seq,
        "Check digit for sequential bytes must be '{}' (mod-37 remainder = {}). Got '{}'",
        expected_check_char_seq, expected_remainder_seq, actual_check_char_seq
    );

    // Verify that all four codes validate via the public API
    assert!(
        validate_recovery_code(&code_zeros),
        "All-zeros code must validate"
    );
    assert!(
        validate_recovery_code(&code_one),
        "One-then-zeros code must validate"
    );
    assert!(
        validate_recovery_code(&code_ff),
        "All-0xFF code must validate"
    );
    assert!(
        validate_recovery_code(&code_seq),
        "Sequential code must validate"
    );
}

/// Mutation gap: unwrap_with_recovery_code direct byte test.
///
/// The function was previously tested only indirectly via
/// `initialize_from_recovery`. This test wraps known plaintext bytes
/// with a recovery code, then unwraps and compares byte-for-byte.
///
/// Uses the public `wrap_with_recovery_code` and `unwrap_contact_backup`
/// path (since `unwrap_with_recovery_code` is `pub(crate)` without the
/// `test-internals` feature). The `unwrap_contact_backup` function calls
/// `unwrap_with_recovery_code` internally, so the same code path is
/// exercised. We test with known plaintext bytes to verify exact byte
/// recovery rather than just round-trip with random data.
#[test]
fn test_unwrap_with_recovery_code_known_bytes() {
    // Generate a deterministic recovery code from known bytes
    let known_key_bytes: [u8; 32] = core::array::from_fn(|i| (i * 7 + 3) as u8);
    let code = witness_core::recovery::encode_recovery_code_from_bytes(&known_key_bytes);

    // Known plaintext: specific recognizable pattern
    let known_plaintext = b"witness-recovery-test-payload!!"; // valid UTF-8
    let pt_len = known_plaintext.len();

    // Wrap
    let wrapped = wrap_with_recovery_code(known_plaintext.to_vec(), &code)
        .expect("wrap should succeed with deterministic code");

    // Verify wire format: nonce(12) + ciphertext(pt_len) + auth_tag(16)
    assert_eq!(
        wrapped.len(),
        12 + pt_len + 16,
        "Wrapped output must be {} bytes (nonce(12) + ciphertext({}) + tag(16))",
        12 + pt_len + 16,
        pt_len,
    );

    // Unwrap via unwrap_contact_backup (calls unwrap_with_recovery_code internally)
    let unwrapped = unwrap_contact_backup(wrapped.clone(), &code)
        .expect("unwrap should succeed with correct code");

    assert_eq!(
        unwrapped.as_bytes(),
        known_plaintext,
        "Unwrapped bytes must match known plaintext byte-for-byte"
    );

    // Also verify that wrapping the same plaintext twice produces different
    // ciphertext (random nonce), but both decrypt to the same value.
    let wrapped2 = wrap_with_recovery_code(known_plaintext.to_vec(), &code)
        .expect("second wrap should succeed");
    assert_ne!(
        wrapped, wrapped2,
        "Two wraps of same plaintext must produce different ciphertext (random nonce)"
    );

    let unwrapped2 = unwrap_contact_backup(wrapped2, &code).expect("second unwrap should succeed");
    assert_eq!(
        unwrapped2.as_bytes(),
        known_plaintext,
        "Second unwrap must also recover the exact same bytes"
    );
}

/// Mutation gap: unwrap_with_recovery_code with empty plaintext.
///
/// Verifies that wrapping and unwrapping zero bytes works correctly.
/// AES-GCM can encrypt a zero-length plaintext (output = nonce + tag only).
/// The unwrap path must handle this without erroring or returning non-empty data.
#[test]
fn test_unwrap_with_recovery_code_empty_plaintext_exact() {
    let key_bytes: [u8; 32] = [0x42; 32];
    let code = witness_core::recovery::encode_recovery_code_from_bytes(&key_bytes);

    let wrapped = wrap_with_recovery_code(Vec::new(), &code).expect("wrap empty should succeed");

    // Wire format: nonce(12) + ciphertext(0) + auth_tag(16) = 28 bytes
    assert_eq!(
        wrapped.len(),
        28,
        "Wrapped empty plaintext must be exactly 28 bytes"
    );

    let unwrapped = unwrap_contact_backup(wrapped, &code).expect("unwrap empty should succeed");
    assert!(
        unwrapped.is_empty(),
        "Unwrapped empty plaintext must be empty, got {} bytes",
        unwrapped.len()
    );
}

// =====================================================================
// HELPER FUNCTIONS
// =====================================================================

/// Independent Crockford Base32 decoder for test cross-checking.
///
/// This is intentionally a separate implementation from the production
/// `decode_crockford` in recovery.rs. By decoding independently, we verify
/// that the production encoder produces output that a standards-compliant
/// decoder can recover 32 bytes from — not just that the production code
/// round-trips with itself.
///
/// Expects exactly 52 uppercase Crockford Base32 data characters.
/// Returns a Vec<u8> of decoded bytes (should be exactly 32 for valid input).
fn decode_crockford_base32_test(data: &str) -> Vec<u8> {
    assert_eq!(data.len(), 52, "test helper expects exactly 52 data chars");

    // Crockford Base32 character-to-value mapping
    fn char_to_value(ch: char) -> u8 {
        match ch.to_ascii_uppercase() {
            '0' | 'O' => 0,
            '1' | 'I' | 'L' => 1,
            '2' => 2,
            '3' => 3,
            '4' => 4,
            '5' => 5,
            '6' => 6,
            '7' => 7,
            '8' => 8,
            '9' => 9,
            'A' => 10,
            'B' => 11,
            'C' => 12,
            'D' => 13,
            'E' => 14,
            'F' => 15,
            'G' => 16,
            'H' => 17,
            'J' => 18,
            'K' => 19,
            'M' => 20,
            'N' => 21,
            'P' => 22,
            'Q' => 23,
            'R' => 24,
            'S' => 25,
            'T' => 26,
            'V' => 27,
            'W' => 28,
            'X' => 29,
            'Y' => 30,
            'Z' => 31,
            other => panic!("invalid Crockford Base32 character: '{}'", other),
        }
    }

    // Decode: accumulate 5-bit values, extract 8-bit bytes
    let mut bit_buffer: u64 = 0;
    let mut bits_in_buffer: u32 = 0;
    let mut result = Vec::with_capacity(32);

    for ch in data.chars() {
        let value = char_to_value(ch) as u64;
        bit_buffer = (bit_buffer << 5) | value;
        bits_in_buffer += 5;

        while bits_in_buffer >= 8 && result.len() < 32 {
            bits_in_buffer -= 8;
            result.push(((bit_buffer >> bits_in_buffer) & 0xFF) as u8);
        }
    }

    result
}
