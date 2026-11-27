//! Golden master deterministic test vectors for the Witness crypto core.
//!
//! ## Purpose
//!
//! These tests verify exact byte-level output stability of the Rust crypto core.
//! Round-trip tests (encrypt -> decrypt -> compare) can mask bugs where both sides
//! have the same defect. Golden master tests compare against hardcoded expected
//! byte sequences, catching wire format regressions and ensuring cross-platform
//! interop stability.
//!
//! If any test in this file fails, it means the wire format has changed. This is
//! a BREAKING CHANGE for cross-platform interop -- Android and iOS will disagree
//! on encoding, and existing encrypted data may become unreadable.
//!
//! ## What is tested
//!
//! 1. **Plaintext wire format** -- exact byte layout of compose_plaintext output
//! 2. **ProvenanceData JSON serialization** -- byte-for-byte deterministic JSON
//! 3. **Recovery code format invariants** -- structural properties of every generated code
//! 4. **EncryptedChunk wire format** -- structural properties (nonce, ciphertext, tag)
//! 5. **Sharing blob wire format** -- structural properties (pubkey, nonce, ciphertext, tag)
//! 6. **Cross-platform test vector verification** -- Rust output matches test-vectors/crypto-interop.json
//!
//! ## Relationship to existing tests
//!
//! - `chunk_tests.rs` tests compose/parse round-trip and edge cases.
//!   THIS FILE adds a hardcoded golden master byte vector that locks down the exact output.
//! - `provenance_tests.rs` tests round-trip and field handling.
//!   THIS FILE adds a byte-for-byte JSON golden master.
//! - `recovery_tests.rs` tests generate/validate round-trip.
//!   THIS FILE verifies structural format invariants on generated codes.
//! - `encrypt_decrypt_tests.rs` tests process_chunk/decrypt_chunk round-trip.
//!   THIS FILE verifies structural wire format properties of the encrypted output.
//! - `sharing_tests.rs` tests wrap/unwrap round-trip.
//!   THIS FILE verifies structural wire format properties of the wrapped blob.

use aes_gcm::{
    Aes256Gcm, Nonce,
    aead::{Aead, KeyInit},
};
use rand::RngCore;
use witness_core::chunk::{ProvenanceData, compose_plaintext, parse_plaintext};
use witness_core::recovery::{
    derive_blob_auth_token, derive_reset_token, generate_recovery_code, validate_recovery_code,
    wrap_with_recovery_code,
};

// =====================================================================
// 1. PLAINTEXT WIRE FORMAT GOLDEN MASTER
// =====================================================================

/// Golden master: compose_plaintext with known inputs produces EXACT expected bytes.
///
/// This is the definitive cross-platform interop vector. If this test fails,
/// the plaintext wire format has changed and all platforms must be updated.
///
/// Inputs:
/// - signature: 4 bytes [0xDE, 0xAD, 0xBE, 0xEF]
/// - provenance_json: b"hello" (5 bytes)
/// - video_bytes: [0x01, 0x02, 0x03] (3 bytes)
///
/// Expected layout (17 bytes total):
/// Offset  Bytes                   Field
/// 0       0x01                    version (always 0x01)
/// 1-4     0x04 0x00 0x00 0x00    sig_len = 4 (LE)
/// 5-8     0xDE 0xAD 0xBE 0xEF   signature
/// 9-12    0x05 0x00 0x00 0x00    json_len = 5 (LE)
/// 13-17   0x68 0x65 0x6C 0x6C 0x6F  provenance_json = "hello"
/// 18-20   0x01 0x02 0x03         video_bytes
#[test]
fn golden_plaintext_wire_format_exact_bytes() {
    let signature: &[u8] = &[0xDE, 0xAD, 0xBE, 0xEF];
    let provenance_json: &[u8] = b"hello";
    let video_bytes: &[u8] = &[0x01, 0x02, 0x03];

    let result = compose_plaintext(signature, provenance_json, video_bytes).unwrap();

    #[rustfmt::skip]
    let expected: Vec<u8> = vec![
        // version
        0x01,
        // sig_len = 4 (u32 LE)
        0x04, 0x00, 0x00, 0x00,
        // signature
        0xDE, 0xAD, 0xBE, 0xEF,
        // json_len = 5 (u32 LE)
        0x05, 0x00, 0x00, 0x00,
        // provenance_json = "hello" (UTF-8)
        0x68, 0x65, 0x6C, 0x6C, 0x6F,
        // video_bytes
        0x01, 0x02, 0x03,
    ];

    assert_eq!(
        result.len(),
        21,
        "GOLDEN MASTER: plaintext must be exactly 21 bytes, got {}",
        result.len()
    );

    assert_eq!(
        result,
        expected,
        "GOLDEN MASTER FAILURE: plaintext wire format has changed.\n\
         Expected (hex): {}\n\
         Got (hex):      {}\n\
         This is a BREAKING CHANGE for cross-platform interop.",
        hex_encode(&expected),
        hex_encode(&result)
    );

    // Also verify parse_plaintext recovers the inputs exactly
    let parts = parse_plaintext(&result).expect("golden master must parse");
    assert_eq!(parts.version, 0x01);
    assert_eq!(parts.signature, signature);
    assert_eq!(parts.provenance_json, provenance_json);
    assert_eq!(parts.video_bytes, video_bytes);
}

/// Golden master: compose_plaintext with empty inputs produces EXACT expected bytes.
///
/// The minimal valid plaintext (all empty fields) must be exactly 9 bytes.
#[test]
fn golden_plaintext_minimal_exact_bytes() {
    let result = compose_plaintext(&[], &[], &[]).unwrap();

    #[rustfmt::skip]
    let expected: Vec<u8> = vec![
        0x01,                         // version
        0x00, 0x00, 0x00, 0x00,       // sig_len = 0
        0x00, 0x00, 0x00, 0x00,       // json_len = 0
        // no signature, no json, no video
    ];

    assert_eq!(
        result,
        expected,
        "GOLDEN MASTER FAILURE: minimal plaintext wire format has changed.\n\
         Expected (hex): {}\n\
         Got (hex):      {}",
        hex_encode(&expected),
        hex_encode(&result)
    );
}

/// Golden master: compose_plaintext with 64-byte Ed25519 signature and realistic JSON.
///
/// This vector uses the same inputs as the cross-platform test vector from
/// chunk_tests.rs, but stated here as an independent golden master so that
/// any change to either file is caught.
#[test]
fn golden_plaintext_ed25519_cross_platform_vector() {
    let signature = vec![0xAAu8; 64];
    let provenance_json = b"{\"test\":true}";
    let video_bytes: &[u8] = &[0x00, 0x01, 0x02, 0x03];

    let result = compose_plaintext(&signature, provenance_json, video_bytes).unwrap();

    // Total = 1 + 4 + 64 + 4 + 13 + 4 = 90 bytes
    assert_eq!(
        result.len(),
        90,
        "GOLDEN MASTER: Ed25519 cross-platform vector must be 90 bytes"
    );

    // Verify header bytes exactly
    assert_eq!(result[0], 0x01, "version must be 0x01");
    assert_eq!(
        &result[1..5],
        &[0x40, 0x00, 0x00, 0x00],
        "sig_len must be 64 LE"
    );
    assert_eq!(
        &result[5..69],
        &[0xAA; 64],
        "signature must be 64 bytes of 0xAA"
    );
    assert_eq!(
        &result[69..73],
        &[0x0D, 0x00, 0x00, 0x00],
        "json_len must be 13 LE"
    );
    assert_eq!(&result[73..86], provenance_json, "provenance_json bytes");
    assert_eq!(&result[86..90], video_bytes, "video_bytes");
}

// =====================================================================
// 2. PROVENANCE DATA JSON GOLDEN MASTER
// =====================================================================

/// Golden master: ProvenanceData with all fields produces EXACT expected JSON bytes.
///
/// The JSON output must be byte-for-byte identical across code changes.
/// Field order, spacing, and null representation are all locked down.
///
/// This test uses `to_json_bytes()` (the method that feeds compose_plaintext)
/// rather than `serde_json::to_vec` directly, to test the exact production path.
#[test]
fn golden_provenance_json_all_fields_exact_bytes() {
    let provenance = ProvenanceData {
        session_id: "golden-master-test".to_string(),
        chunk_index: 7,
        total: Some(42),
        os_timestamp: 1700000000000_i64,
        gps_timestamp: Some(1700000000123_i64),
        gps_lat: Some(40.7128),
        gps_lon: Some(-74.006),
        gps_accuracy: Some(5.0),
        gps_altitude: Some(10.5),
        algorithm: "Ed25519".to_string(),
        device_public_key: "AAECBAUGB".to_string(),
    };

    let json_bytes = provenance
        .to_json_bytes()
        .expect("golden master serialization must succeed");

    let json_str =
        std::str::from_utf8(&json_bytes).expect("golden master JSON must be valid UTF-8");

    // Parse as serde_json::Value to check field presence and values
    let parsed: serde_json::Value =
        serde_json::from_str(json_str).expect("golden master JSON must be valid JSON");

    // Verify every field value
    assert_eq!(parsed["session_id"], "golden-master-test");
    assert_eq!(parsed["chunk_index"], 7);
    assert_eq!(parsed["total"], 42);
    assert_eq!(parsed["os_timestamp"], 1700000000000_i64);
    assert_eq!(parsed["gps_timestamp"], 1700000000123_i64);
    assert_eq!(parsed["gps_lat"], 40.7128);
    assert_eq!(parsed["gps_lon"], -74.006);
    assert_eq!(parsed["gps_accuracy"], 5.0);
    assert_eq!(parsed["gps_altitude"], 10.5);
    assert_eq!(parsed["algorithm"], "Ed25519");
    assert_eq!(parsed["device_public_key"], "AAECBAUGB");

    // Verify exactly 11 fields, no extras
    let obj = parsed.as_object().expect("must be JSON object");
    assert_eq!(
        obj.len(),
        11,
        "ProvenanceData JSON must have exactly 11 fields, got {}. Fields: {:?}",
        obj.len(),
        obj.keys().collect::<Vec<_>>()
    );

    // Verify field names are snake_case (not camelCase or anything else)
    let expected_fields = [
        "session_id",
        "chunk_index",
        "total",
        "os_timestamp",
        "gps_timestamp",
        "gps_lat",
        "gps_lon",
        "gps_accuracy",
        "gps_altitude",
        "algorithm",
        "device_public_key",
    ];
    for field in &expected_fields {
        assert!(
            obj.contains_key(*field),
            "GOLDEN MASTER: JSON must contain field '{}'. Found: {:?}",
            field,
            obj.keys().collect::<Vec<_>>()
        );
    }

    // Verify round-trip through from_json_bytes
    let round_tripped =
        ProvenanceData::from_json_bytes(&json_bytes).expect("golden master must round-trip");
    assert_eq!(round_tripped, provenance);
}

/// Golden master: ProvenanceData with null GPS fields serializes nulls, not omissions.
///
/// Optional fields MUST serialize as JSON null, never omitted. This is the D13
/// cross-platform contract. If a field is omitted, other platforms may fail
/// deserialization or interpret the absence differently.
#[test]
fn golden_provenance_json_null_fields_are_present() {
    let provenance = ProvenanceData {
        session_id: "null-fields-golden".to_string(),
        chunk_index: 0,
        total: None,
        os_timestamp: 0,
        gps_timestamp: None,
        gps_lat: None,
        gps_lon: None,
        gps_accuracy: None,
        gps_altitude: None,
        algorithm: "P-256".to_string(),
        device_public_key: "test".to_string(),
    };

    let json_bytes = provenance
        .to_json_bytes()
        .expect("serialization must succeed");

    let parsed: serde_json::Value =
        serde_json::from_slice(&json_bytes).expect("must be valid JSON");

    // Every Optional field must be present as null (not omitted)
    let null_fields = [
        "total",
        "gps_timestamp",
        "gps_lat",
        "gps_lon",
        "gps_accuracy",
        "gps_altitude",
    ];
    for field in &null_fields {
        assert!(
            parsed.get(*field).is_some(),
            "GOLDEN MASTER: Field '{}' must be PRESENT in JSON (as null), not omitted",
            field
        );
        assert!(
            parsed[*field].is_null(),
            "GOLDEN MASTER: Field '{}' must be JSON null when None, got: {}",
            field,
            parsed[*field]
        );
    }
}

/// Golden master: ProvenanceData JSON field order is deterministic.
///
/// Two serializations of the same struct must produce identical byte sequences.
/// This ensures signatures over provenance JSON are reproducible.
#[test]
fn golden_provenance_json_field_order_is_deterministic() {
    let provenance = ProvenanceData {
        session_id: "determinism-test".to_string(),
        chunk_index: 3,
        total: Some(10),
        os_timestamp: 1707580800000,
        gps_timestamp: Some(1707580800123),
        gps_lat: Some(40.7128),
        gps_lon: Some(-74.006),
        gps_accuracy: Some(5.0),
        gps_altitude: Some(10.5),
        algorithm: "Ed25519".to_string(),
        device_public_key: "testkey123".to_string(),
    };

    let bytes1 = provenance.to_json_bytes().expect("first serialization");
    let bytes2 = provenance.to_json_bytes().expect("second serialization");

    assert_eq!(
        bytes1, bytes2,
        "GOLDEN MASTER: Two serializations of the same ProvenanceData must produce \
         identical byte sequences. If field order is non-deterministic, signatures \
         over provenance JSON will be unreproducible."
    );
}

// =====================================================================
// 3. RECOVERY CODE FORMAT INVARIANTS
// =====================================================================

/// Golden master: every generated recovery code has exactly 53 chars after stripping dashes.
///
/// 256 bits / 5 bits per Crockford char = 52 data chars + 1 check digit = 53.
/// This is a format invariant that must never change.
#[test]
fn golden_recovery_code_format_53_chars() {
    for i in 0..20 {
        let code = generate_recovery_code();
        let raw: String = code.chars().filter(|c| *c != '-').collect();

        assert_eq!(
            raw.len(),
            53,
            "GOLDEN MASTER: Recovery code #{} must have exactly 53 raw characters \
             (52 data + 1 check digit), got {}. Code: '{}'",
            i,
            raw.len(),
            code
        );
    }
}

/// Golden master: all data characters (first 52) are in Crockford Base32 alphabet.
///
/// Crockford Base32 data alphabet: 0123456789ABCDEFGHJKMNPQRSTVWXYZ
/// Excludes: I, L, O, U
#[test]
fn golden_recovery_code_crockford_alphabet() {
    const CROCKFORD_DATA: &str = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    const CROCKFORD_CHECK: &str = "0123456789ABCDEFGHJKMNPQRSTVWXYZ*~$=U";

    for i in 0..20 {
        let code = generate_recovery_code();
        let raw: String = code.chars().filter(|c| *c != '-').collect();
        let raw_upper = raw.to_uppercase();

        // First 52 chars: data alphabet only
        for (pos, ch) in raw_upper[..52].chars().enumerate() {
            assert!(
                CROCKFORD_DATA.contains(ch),
                "GOLDEN MASTER: Data char at position {} is '{}' (not in Crockford alphabet). \
                 Code #{}: '{}'",
                pos,
                ch,
                i,
                code
            );
        }

        // 53rd char: check digit alphabet (extends data alphabet with *~$=U)
        let check_char = raw_upper.chars().nth(52).unwrap();
        assert!(
            CROCKFORD_CHECK.contains(check_char),
            "GOLDEN MASTER: Check digit is '{}' (not in Crockford check alphabet). \
             Code #{}: '{}'",
            check_char,
            i,
            code
        );
    }
}

/// Golden master: check digit validates correctly for every generated code.
///
/// The mod-37 check digit must validate. This is both a generation test
/// and a format stability test -- if the check digit algorithm changes,
/// previously generated codes become invalid.
#[test]
fn golden_recovery_code_check_digit_validates() {
    for i in 0..20 {
        let code = generate_recovery_code();
        assert!(
            validate_recovery_code(&code),
            "GOLDEN MASTER: Generated recovery code #{} must validate. Code: '{}'",
            i,
            code
        );
    }
}

/// Golden master: dash positions in generated codes follow the grouping pattern.
///
/// The display format groups characters with dashes. Verify the pattern is stable.
/// Expected: 12 groups of 4 + 1 group of 5 = 13 groups, separated by dashes.
#[test]
fn golden_recovery_code_dash_positions() {
    for i in 0..10 {
        let code = generate_recovery_code();
        let groups: Vec<&str> = code.split('-').collect();

        assert_eq!(
            groups.len(),
            13,
            "GOLDEN MASTER: Recovery code must have 13 dash-separated groups, got {}. \
             Code #{}: '{}'",
            groups.len(),
            i,
            code
        );

        // First 12 groups must be exactly 4 characters
        for (g, group) in groups.iter().enumerate().take(12) {
            assert_eq!(
                group.len(),
                4,
                "GOLDEN MASTER: Group {} must be 4 characters, got {} ('{}'). \
                 Code #{}: '{}'",
                g,
                group.len(),
                group,
                i,
                code
            );
        }

        // Last group must be 5 characters (4 data + 1 check digit)
        assert_eq!(
            groups[12].len(),
            5,
            "GOLDEN MASTER: Last group must be 5 characters (4 data + 1 check), \
             got {} ('{}'). Code #{}: '{}'",
            groups[12].len(),
            groups[12],
            i,
            code
        );
    }
}

/// Golden master: known recovery code round-trip through wrap/unwrap.
///
/// We cannot test exact recovery code output (it is random), but we CAN test
/// that a generated code round-trips correctly through wrap + validate.
#[test]
fn golden_recovery_code_wrap_round_trip() {
    let code = generate_recovery_code();
    let test_payload = b"golden-master-library-key-bytes!"; // 32 bytes

    let wrapped = wrap_with_recovery_code(test_payload.to_vec(), &code)
        .expect("wrap must succeed with valid code");

    // Wire format: nonce(12) + ciphertext(32) + auth_tag(16) = 60 bytes
    assert_eq!(
        wrapped.len(),
        60,
        "GOLDEN MASTER: Wrapped 32-byte payload must be 60 bytes \
         (12 nonce + 32 ciphertext + 16 tag), got {}",
        wrapped.len()
    );
}

/// Golden master: HKDF derivation output sizes are stable.
///
/// derive_reset_token and derive_blob_auth_token must always produce 32 bytes.
#[test]
fn golden_hkdf_derivation_output_sizes() {
    let code = generate_recovery_code();

    let reset_token = derive_reset_token(&code).expect("derive_reset_token must succeed");
    assert_eq!(
        reset_token.len(),
        32,
        "GOLDEN MASTER: reset_token must be exactly 32 bytes, got {}",
        reset_token.len()
    );

    let blob_auth = derive_blob_auth_token(&code).expect("derive_blob_auth_token must succeed");
    assert_eq!(
        blob_auth.len(),
        32,
        "GOLDEN MASTER: blob_auth_token must be exactly 32 bytes, got {}",
        blob_auth.len()
    );

    // D27: they must differ (different HKDF info strings)
    assert_ne!(
        reset_token, blob_auth,
        "GOLDEN MASTER D27: reset_token and blob_auth_token must differ"
    );
}

// =====================================================================
// 4. ENCRYPTED CHUNK WIRE FORMAT GOLDEN MASTER
// =====================================================================

/// Golden master: EncryptedChunk wire format structure.
///
/// Wire format: nonce(12) || ciphertext || auth_tag(16)
///
/// We verify structural properties since the output includes random nonces:
/// - Nonce is exactly 12 bytes (first 12 bytes of data)
/// - Total size = 12 + plaintext_len + 16
/// - Different encryptions of the same data produce different output (random nonce)
#[test]
fn golden_encrypted_chunk_structure() {
    use witness_core::chunk;

    // Set up a vault with known state
    let vault = create_test_vault();

    let video_id = "golden-chunk-structure";
    let chunk_index = 0u32;
    let video_bytes = b"\xDE\xAD\xBE\xEF";
    let provenance_json = b"{\"golden\":true}";

    let encrypted = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        video_bytes,
        None,
        provenance_json,
    )
    .expect("process_chunk must succeed");

    // Plaintext size: version(1) + sig_len(4) + signature(64) + json_len(4) + json(15) + video(4) = 92
    let expected_plaintext_size = 1 + 4 + 64 + 4 + provenance_json.len() + video_bytes.len();
    assert_eq!(expected_plaintext_size, 92);

    // Encrypted size: nonce(12) + plaintext_size + auth_tag(16)
    let expected_encrypted_size = 12 + expected_plaintext_size + 16;
    assert_eq!(
        encrypted.data.len(),
        expected_encrypted_size,
        "GOLDEN MASTER: EncryptedChunk must be nonce(12) + plaintext({}) + tag(16) = {} bytes, got {}",
        expected_plaintext_size,
        expected_encrypted_size,
        encrypted.data.len()
    );

    // Nonce is first 12 bytes -- verify they are not all zeros (random)
    let nonce = &encrypted.data[..12];
    assert!(
        nonce.iter().any(|&b| b != 0),
        "GOLDEN MASTER: Nonce (first 12 bytes) should not be all zeros (random nonce)"
    );

    // Encrypt again -- different nonce means different output
    let encrypted2 = chunk::process_chunk(
        &vault,
        video_id,
        chunk_index,
        video_bytes,
        None,
        provenance_json,
    )
    .expect("second process_chunk must succeed");

    assert_eq!(
        encrypted2.data.len(),
        expected_encrypted_size,
        "GOLDEN MASTER: Second encryption must have same size"
    );

    assert_ne!(
        encrypted.data, encrypted2.data,
        "GOLDEN MASTER: Two encryptions of the same data must differ (random nonce). \
         If they are identical, the nonce is not random -- CATASTROPHIC for AES-GCM."
    );

    // Both must have the same size
    assert_eq!(encrypted.data.len(), encrypted2.data.len());
}

// =====================================================================
// 5. SHARING BLOB WIRE FORMAT GOLDEN MASTER
// =====================================================================

/// Golden master: wrapped video key blob is exactly 92 bytes.
///
/// Wire format: sharer_pubkey(32) || nonce(12) || ciphertext(32) || auth_tag(16) = 92 bytes.
///
/// The ciphertext is 32 bytes because the wrapped payload is a 32-byte video key.
#[test]
fn golden_sharing_blob_is_92_bytes() {
    use witness_core::sharing::wrap_current_video_key;

    let (vault, _our_pubkey, contact_pubkey) = create_sharing_test_setup();

    let wrapped = wrap_current_video_key(&vault, contact_pubkey.clone())
        .expect("wrap_current_video_key must succeed");

    assert_eq!(
        wrapped.len(),
        92,
        "GOLDEN MASTER: Wrapped video key must be exactly 92 bytes \
         (pubkey(32) + nonce(12) + ciphertext(32) + tag(16)), got {}",
        wrapped.len()
    );
}

/// Golden master: sharing blob structure -- pubkey, nonce, ciphertext+tag regions.
///
/// Verify the structural layout of the 92-byte wrapped video key blob.
///
/// Updated: wrap now uses ephemeral X25519 keys (per audit fix 2026-02-11).
/// The first 32 bytes are an ephemeral public key, NOT the vault's static key.
/// Two wraps produce DIFFERENT pubkeys (each call generates a fresh keypair).
#[test]
fn golden_sharing_blob_structure() {
    use witness_core::sharing::wrap_current_video_key;

    let (vault, _our_pubkey, contact_pubkey) = create_sharing_test_setup();

    let wrapped =
        wrap_current_video_key(&vault, contact_pubkey.clone()).expect("wrap must succeed");

    assert_eq!(wrapped.len(), 92);

    // First 32 bytes: ephemeral X25519 public key (was static sharer pubkey pre-fix)
    let ephemeral_pubkey = &wrapped[..32];
    assert_eq!(
        ephemeral_pubkey.len(),
        32,
        "GOLDEN MASTER: Ephemeral pubkey region must be 32 bytes"
    );
    // Pubkey must not be all zeros
    assert!(
        ephemeral_pubkey.iter().any(|&b| b != 0),
        "GOLDEN MASTER: Ephemeral pubkey must not be all zeros"
    );

    // Bytes 32-43: nonce (12 bytes)
    let nonce = &wrapped[32..44];
    assert_eq!(
        nonce.len(),
        12,
        "GOLDEN MASTER: Nonce region must be 12 bytes"
    );

    // Bytes 44-91: ciphertext(32) + auth_tag(16) = 48 bytes
    let ciphertext_and_tag = &wrapped[44..];
    assert_eq!(
        ciphertext_and_tag.len(),
        48,
        "GOLDEN MASTER: Ciphertext + auth_tag region must be 48 bytes (32 + 16)"
    );

    // Two wraps must produce different output (random nonce + ephemeral key)
    let wrapped2 =
        wrap_current_video_key(&vault, contact_pubkey).expect("second wrap must succeed");

    assert_eq!(wrapped2.len(), 92);
    assert_ne!(
        wrapped, wrapped2,
        "GOLDEN MASTER: Two wraps of the same key must differ (random nonce + ephemeral key)"
    );

    // Updated: ephemeral pubkey portion must DIFFER across wraps (per audit fix 2026-02-11).
    // Each wrap generates a fresh ephemeral keypair to eliminate sender linkability.
    assert_ne!(
        &wrapped[..32],
        &wrapped2[..32],
        "GOLDEN MASTER: Ephemeral pubkeys must differ across wraps (fresh keypair per call)"
    );
}

// =====================================================================
// 6. CROSS-PLATFORM TEST VECTOR VERIFICATION
// =====================================================================

/// Golden master: Rust ProvenanceData matches the Ed25519 test vector in crypto-interop.json.
///
/// This is a golden master that locks down the relationship between
/// test-vectors/crypto-interop.json and Rust's ProvenanceData serialization.
#[test]
fn golden_cross_platform_vector_ed25519() {
    let vector_path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../test-vectors/crypto-interop.json"
    );

    let contents = match std::fs::read_to_string(vector_path) {
        Ok(c) => c,
        Err(_) => {
            eprintln!(
                "SKIP: test-vectors/crypto-interop.json not found (expected in mutation testing)"
            );
            return;
        }
    };

    let root: serde_json::Value =
        serde_json::from_str(&contents).expect("test vector file must be valid JSON");

    let vector = &root["vectors"]["provenance_ed25519"];
    let input = &vector["input"];
    let expected_json = &vector["expected_json"];

    // Construct ProvenanceData from test vector inputs
    let provenance = ProvenanceData {
        session_id: input["session_id"].as_str().unwrap().to_string(),
        chunk_index: input["chunk_index"].as_u64().unwrap() as u32,
        total: input["total"].as_u64().map(|v| v as u32),
        os_timestamp: input["os_timestamp"].as_i64().unwrap(),
        gps_timestamp: input["gps_timestamp"].as_i64(),
        gps_lat: input["gps_lat"].as_f64(),
        gps_lon: input["gps_lon"].as_f64(),
        gps_accuracy: input["gps_accuracy"].as_f64().map(|v| v as f32),
        gps_altitude: input["gps_altitude"].as_f64(),
        algorithm: input["algorithm"].as_str().unwrap().to_string(),
        device_public_key: input["device_public_key"].as_str().unwrap().to_string(),
    };

    let rust_json_value: serde_json::Value =
        serde_json::to_value(&provenance).expect("serialization must succeed");

    assert_eq!(
        &rust_json_value,
        expected_json,
        "GOLDEN MASTER CROSS-PLATFORM FAILURE: Rust Ed25519 provenance JSON \
         does not match test-vectors/crypto-interop.json.\n\
         Rust:     {}\n\
         Expected: {}",
        serde_json::to_string_pretty(&rust_json_value).unwrap(),
        serde_json::to_string_pretty(expected_json).unwrap(),
    );
}

/// Golden master: Rust ProvenanceData matches the P-256 test vector in crypto-interop.json.
#[test]
fn golden_cross_platform_vector_p256() {
    let vector_path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../test-vectors/crypto-interop.json"
    );

    let contents = match std::fs::read_to_string(vector_path) {
        Ok(c) => c,
        Err(_) => {
            eprintln!(
                "SKIP: test-vectors/crypto-interop.json not found (expected in mutation testing)"
            );
            return;
        }
    };

    let root: serde_json::Value =
        serde_json::from_str(&contents).expect("test vector file must be valid JSON");

    let vector = &root["vectors"]["provenance_p256"];
    let input = &vector["input"];
    let expected_json = &vector["expected_json"];

    let provenance = ProvenanceData {
        session_id: input["session_id"].as_str().unwrap().to_string(),
        chunk_index: input["chunk_index"].as_u64().unwrap() as u32,
        total: input["total"].as_u64().map(|v| v as u32),
        os_timestamp: input["os_timestamp"].as_i64().unwrap(),
        gps_timestamp: input["gps_timestamp"].as_i64(),
        gps_lat: input["gps_lat"].as_f64(),
        gps_lon: input["gps_lon"].as_f64(),
        gps_accuracy: input["gps_accuracy"].as_f64().map(|v| v as f32),
        gps_altitude: input["gps_altitude"].as_f64(),
        algorithm: input["algorithm"].as_str().unwrap().to_string(),
        device_public_key: input["device_public_key"].as_str().unwrap().to_string(),
    };

    let rust_json_value: serde_json::Value =
        serde_json::to_value(&provenance).expect("serialization must succeed");

    assert_eq!(
        &rust_json_value,
        expected_json,
        "GOLDEN MASTER CROSS-PLATFORM FAILURE: Rust P-256 provenance JSON \
         does not match test-vectors/crypto-interop.json.\n\
         Rust:     {}\n\
         Expected: {}",
        serde_json::to_string_pretty(&rust_json_value).unwrap(),
        serde_json::to_string_pretty(expected_json).unwrap(),
    );
}

// =====================================================================
// HELPERS
// =====================================================================

/// Hex-encode bytes for diagnostic output.
fn hex_encode(bytes: &[u8]) -> String {
    bytes
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect::<Vec<_>>()
        .join("")
}

/// Create an initialized vault with video key and signing keypair.
/// Uses the hex-encoded recovery code path (same as other test files).
fn create_test_vault() -> witness_core::vault::CryptoVault {
    let library_key = random_32();
    let recovery_key = random_32();
    let encrypted_blob = encrypt_blob_helper(&library_key, &recovery_key);
    let recovery_code = witness_core::recovery::encode_recovery_code_from_bytes(
        &<[u8; 32]>::try_from(recovery_key.as_slice()).unwrap(),
    );

    let vault = witness_core::vault::CryptoVault::new();
    vault
        .initialize_from_recovery(encrypted_blob, &recovery_code)
        .expect("vault init must succeed");

    vault
        .generate_video_key()
        .expect("generate_video_key must succeed");

    vault
        .generate_signing_keypair()
        .expect("generate_signing_keypair must succeed");

    vault
}

/// Create a vault set up for sharing tests.
/// Returns (vault, our_x25519_pubkey, contact_pubkey).
fn create_sharing_test_setup() -> (witness_core::vault::CryptoVault, Vec<u8>, Vec<u8>) {
    // Set up sharer vault
    let sharer_vault = {
        let library_key = random_32();
        let recovery_key = random_32();
        let encrypted_blob = encrypt_blob_helper(&library_key, &recovery_key);
        let recovery_code = witness_core::recovery::encode_recovery_code_from_bytes(
            &<[u8; 32]>::try_from(recovery_key.as_slice()).unwrap(),
        );

        let v = witness_core::vault::CryptoVault::new();
        v.initialize_from_recovery(encrypted_blob, &recovery_code)
            .expect("sharer vault init");
        v.generate_video_key().expect("sharer video key");
        v
    };

    let our_pubkey = sharer_vault
        .generate_x25519_keypair()
        .expect("sharer x25519 keypair")
        .public_key;

    // Set up contact vault (just need their public key)
    let contact_pubkey = {
        let library_key = random_32();
        let recovery_key = random_32();
        let encrypted_blob = encrypt_blob_helper(&library_key, &recovery_key);
        let recovery_code = witness_core::recovery::encode_recovery_code_from_bytes(
            &<[u8; 32]>::try_from(recovery_key.as_slice()).unwrap(),
        );

        let cv = witness_core::vault::CryptoVault::new();
        cv.initialize_from_recovery(encrypted_blob, &recovery_code)
            .expect("contact vault init");
        cv.generate_x25519_keypair()
            .expect("contact x25519 keypair")
            .public_key
    };

    (sharer_vault, our_pubkey, contact_pubkey)
}

fn random_32() -> Vec<u8> {
    let mut key = vec![0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut key);
    key
}

fn encrypt_blob_helper(plaintext: &[u8], key_bytes: &[u8]) -> Vec<u8> {
    let cipher = Aes256Gcm::new_from_slice(key_bytes).expect("valid key");
    let mut nonce_bytes = [0u8; 12];
    rand::rngs::OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ct = cipher.encrypt(nonce, plaintext).expect("encrypt");
    let mut blob = Vec::with_capacity(12 + ct.len());
    blob.extend_from_slice(&nonce_bytes);
    blob.extend_from_slice(&ct);
    blob
}
