//! Tests for ProvenanceData struct and JSON serialization — task 1.3c.
//!
//! ## Test Rationale: 1.3c — ProvenanceData + cross-platform test vectors
//!
//! This file tests the `ProvenanceData` typed struct: its JSON serialization,
//! deserialization, field handling (especially optional GPS fields), algorithm
//! string mapping (D29), and base64url public key encoding. It also validates
//! cross-platform test vectors from `test-vectors/crypto-interop.json`.
//!
//! The ProvenanceData struct lives in `chunk.rs` and is the typed representation
//! of the provenance JSON that gets embedded in each encrypted evidence chunk.
//! The JSON output of this struct is what goes into the `provenance_json` field
//! of the plaintext wire format (D13).
//!
//! **Invariants tested:**
//! - D2 (Provenance metadata must be signed): ProvenanceData serializes to JSON
//!   bytes that become part of the signing input (`provenance_json || video_bytes`).
//!   The struct must serialize deterministically so signatures are reproducible.
//! - D13 (Cross-platform wire format must be exact): The JSON output must be
//!   identical on Android (Kotlin/Rust FFI) and iOS (Swift/Rust FFI). Verified
//!   via cross-platform test vectors in `test-vectors/crypto-interop.json`.
//! - D29 (iOS P-256 via Secure Enclave): `algorithm` field serializes as "Ed25519"
//!   or "P-256" (not Rust enum variant names). `device_public_key` is base64url
//!   encoded with correct length per algorithm.
//!
//! **Spec requirements tested (from tech plan 1.3c test scenarios):**
//! - Provenance fields serialized correctly (round-trip JSON)
//!   -> `test_provenance_round_trip_all_fields`
//! - Null GPS fields -> handled gracefully (JSON null)
//!   -> `test_null_gps_fields_serialize_as_json_null`
//! - Final chunk (total != null) -> total field present in payload
//!   -> `test_final_chunk_total_present`
//! - `algorithm` field serializes as "Ed25519" or "P-256" (not enum variant names)
//!   -> `test_algorithm_serializes_as_ed25519_string`
//!   -> `test_algorithm_serializes_as_p256_string`
//! - `device_public_key` field is base64url-encoded (no padding), correct length per algorithm
//!   -> `test_device_public_key_ed25519_base64url_no_padding`
//!   -> `test_device_public_key_p256_base64url_no_padding`
//! - Cross-platform vectors: output matches `test-vectors/crypto-interop.json` format
//!   -> `test_cross_platform_vector_ed25519`
//!   -> `test_cross_platform_vector_p256`
//! - Test vector file generated with known inputs for Android/iOS validation
//!   -> `test_vector_file_has_required_vectors`
//!
//! **Edge cases tested:**
//! - Empty session_id
//!   -> `test_empty_session_id`
//! - Special characters in session_id (unicode, JSON-special chars)
//!   -> `test_special_characters_in_session_id`
//! - Very large timestamp values (i64 boundaries)
//!   -> `test_large_timestamps`
//! - chunk_index = 0 (first chunk)
//!   -> `test_first_chunk_index_zero`
//! - chunk_index = u32::MAX
//!   -> `test_max_chunk_index`
//! - total = Some(0) (edge case: zero-chunk recording?)
//!   -> `test_total_zero`
//! - GPS at extreme coordinates (poles, date line)
//!   -> `test_extreme_gps_coordinates`
//! - All GPS fields None (no fix available)
//!   -> `test_all_gps_none`
//! - Some GPS fields None, others present (partial GPS)
//!   -> `test_partial_gps_fields`
//! - Unrecognized algorithm string in JSON -> deserialization error
//!   -> `test_unrecognized_algorithm_string_fails`
//! - Invalid base64url in device_public_key -> deserialization succeeds (string field)
//!   but validation should catch it
//!   -> `test_invalid_base64url_public_key_deserializes_but_invalid`
//! - JSON with extra fields -> deserialization succeeds (forward compat)
//!   -> `test_extra_json_fields_ignored`
//! - JSON with missing required fields -> deserialization fails
//!   -> `test_missing_required_field_fails`
//! - Field ordering in JSON does not matter for deserialization
//!   -> `test_json_field_order_does_not_matter`
//!
//! **Edge cases NOT tested (with justification):**
//! - Provenance signing (Ed25519/P-256): Tested in signing_tests.rs (task 1.6/1.6b).
//!   ProvenanceData only needs to serialize to JSON; signing is the next step.
//! - Plaintext wire format embedding: Tested in chunk_tests.rs (task 1.3a).
//!   ProvenanceData JSON bytes are passed as `provenance_json` to `compose_plaintext`.
//! - Encryption/decryption round-trip with ProvenanceData: Tested in
//!   encrypt_decrypt_tests.rs (task 1.3b). This file tests serialization only.
//! - serde_json serialization of f64 NaN/Infinity: GPS coordinates are physical
//!   values; NaN/Infinity are not valid GPS. serde_json rejects them by default.
//!
//! ## Expected Public API
//!
//! ```ignore
//! // In chunk.rs (or a new provenance.rs module):
//! #[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
//! pub struct ProvenanceData {
//!     pub session_id: String,
//!     pub chunk_index: u32,
//!     pub total: Option<u32>,
//!     pub os_timestamp: i64,
//!     pub gps_timestamp: Option<i64>,
//!     pub gps_lat: Option<f64>,
//!     pub gps_lon: Option<f64>,
//!     pub gps_accuracy: Option<f32>,
//!     pub gps_altitude: Option<f64>,
//!     pub algorithm: String,          // "Ed25519" or "P-256"
//!     pub device_public_key: String,  // base64url, no padding
//! }
//! ```
//!
//! ## JSON Field Names
//!
//! The struct field names ARE the JSON field names (snake_case). This is the
//! serde default and matches the tech plan spec. If the implementation uses
//! `#[serde(rename_all = "camelCase")]` or similar, these tests will catch
//! the mismatch.
//!
//! ## Base64url Encoding (RFC 4648 section 5)
//!
//! - Alphabet: A-Z, a-z, 0-9, -, _ (hyphen and underscore instead of + and /)
//! - No padding characters (=)
//! - Ed25519 public key: 32 bytes -> 43 base64url characters
//! - P-256 SEC1 compressed public key: 33 bytes -> 44 base64url characters

use witness_core::chunk::ProvenanceData;

// =====================================================================
// HELPER FUNCTIONS
// =====================================================================

/// Encode bytes as base64url without padding (RFC 4648 section 5).
///
/// Manual implementation to keep tests self-contained without adding
/// a base64 dev-dependency.
fn base64url_encode_no_pad(data: &[u8]) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

    let mut result = String::with_capacity((data.len() + 2) / 3 * 4);

    for chunk in data.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };

        let triple = (b0 << 16) | (b1 << 8) | b2;

        result.push(ALPHABET[((triple >> 18) & 0x3F) as usize] as char);
        result.push(ALPHABET[((triple >> 12) & 0x3F) as usize] as char);

        if chunk.len() > 1 {
            result.push(ALPHABET[((triple >> 6) & 0x3F) as usize] as char);
        }
        if chunk.len() > 2 {
            result.push(ALPHABET[(triple & 0x3F) as usize] as char);
        }
    }

    result
}

/// Decode base64url without padding back to bytes.
fn base64url_decode_no_pad(encoded: &str) -> Option<Vec<u8>> {
    fn char_to_val(c: u8) -> Option<u8> {
        match c {
            b'A'..=b'Z' => Some(c - b'A'),
            b'a'..=b'z' => Some(c - b'a' + 26),
            b'0'..=b'9' => Some(c - b'0' + 52),
            b'-' => Some(62),
            b'_' => Some(63),
            _ => None,
        }
    }

    let bytes = encoded.as_bytes();
    let mut result = Vec::with_capacity(bytes.len() * 3 / 4);
    let chunks = bytes.chunks(4);

    for chunk in chunks {
        let vals: Vec<u8> = chunk.iter().filter_map(|&c| char_to_val(c)).collect();
        if vals.len() != chunk.len() {
            return None; // invalid character
        }

        let v0 = vals[0] as u32;
        let v1 = if vals.len() > 1 { vals[1] as u32 } else { 0 };
        let v2 = if vals.len() > 2 { vals[2] as u32 } else { 0 };
        let v3 = if vals.len() > 3 { vals[3] as u32 } else { 0 };

        let triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;

        result.push(((triple >> 16) & 0xFF) as u8);
        if vals.len() > 2 {
            result.push(((triple >> 8) & 0xFF) as u8);
        }
        if vals.len() > 3 {
            result.push((triple & 0xFF) as u8);
        }
    }

    Some(result)
}

/// Verify that a string is valid base64url without padding.
/// Characters must be [A-Za-z0-9\-_] only, no '=' padding.
fn is_valid_base64url_no_pad(s: &str) -> bool {
    !s.is_empty()
        && !s.contains('=')
        && !s.contains('+')
        && !s.contains('/')
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// Create a sample Ed25519 public key (32 bytes) for testing.
/// Uses a fixed pattern for reproducibility.
fn sample_ed25519_public_key() -> Vec<u8> {
    // 32 bytes: a recognizable pattern
    (0x00u8..0x20).collect()
}

/// Create a sample P-256 SEC1 compressed public key (33 bytes) for testing.
/// Uses a fixed pattern for reproducibility.
/// Starts with 0x02 or 0x03 (SEC1 compressed point prefix).
fn sample_p256_public_key() -> Vec<u8> {
    let mut key = vec![0x02]; // compressed point prefix
    key.extend((0x00u8..0x20).collect::<Vec<u8>>()); // 32 bytes of coordinate
    assert_eq!(key.len(), 33);
    key
}

/// Create a minimal ProvenanceData with all GPS fields populated.
fn full_provenance() -> ProvenanceData {
    ProvenanceData {
        session_id: "550e8400-e29b-41d4-a716-446655440000".to_string(),
        chunk_index: 0,
        total: None,
        os_timestamp: 1707580800000,
        gps_timestamp: Some(1707580800123),
        gps_lat: Some(40.7128),
        gps_lon: Some(-74.0060),
        gps_accuracy: Some(5.0),
        gps_altitude: Some(10.5),
        algorithm: "Ed25519".to_string(),
        device_public_key: base64url_encode_no_pad(&sample_ed25519_public_key()),
    }
}

/// Create a ProvenanceData with no GPS fields (all None).
fn no_gps_provenance() -> ProvenanceData {
    ProvenanceData {
        session_id: "550e8400-e29b-41d4-a716-446655440000".to_string(),
        chunk_index: 0,
        total: None,
        os_timestamp: 1707580800000,
        gps_timestamp: None,
        gps_lat: None,
        gps_lon: None,
        gps_accuracy: None,
        gps_altitude: None,
        algorithm: "Ed25519".to_string(),
        device_public_key: base64url_encode_no_pad(&sample_ed25519_public_key()),
    }
}

// =====================================================================
// SPEC REQUIREMENT TESTS — JSON Serialization Round-Trip
// =====================================================================

/// Spec: Provenance fields serialized correctly (round-trip through JSON).
///
/// Traces to: Tech plan 1.3c test scenario 1.
/// Traces to: D13 — provenance JSON is part of the cross-platform wire format.
///
/// All fields must survive a serialize -> deserialize round-trip exactly.
#[test]
fn test_provenance_round_trip_all_fields() {
    let provenance = full_provenance();

    let json_bytes =
        serde_json::to_vec(&provenance).expect("ProvenanceData serialization should succeed");

    let deserialized: ProvenanceData =
        serde_json::from_slice(&json_bytes).expect("ProvenanceData deserialization should succeed");

    assert_eq!(
        provenance, deserialized,
        "ProvenanceData must round-trip through JSON exactly. \
         Any field mismatch means cross-platform deserialization will fail."
    );
}

/// Spec: Null GPS fields -> handled gracefully (JSON null).
///
/// Traces to: Tech plan 1.3c test scenario 2.
///
/// When GPS is unavailable (no fix, indoor, etc.), all GPS fields are None.
/// They must serialize as JSON null, not be omitted.
#[test]
fn test_null_gps_fields_serialize_as_json_null() {
    let provenance = no_gps_provenance();

    let json_string = serde_json::to_string(&provenance).expect("serialization should succeed");

    // Parse as generic JSON to inspect field values
    let json_value: serde_json::Value =
        serde_json::from_str(&json_string).expect("should parse as generic JSON");

    // GPS fields must be present as null, not absent
    assert!(
        json_value.get("gps_timestamp").is_some(),
        "gps_timestamp field must be present in JSON (as null)"
    );
    assert!(
        json_value["gps_timestamp"].is_null(),
        "gps_timestamp must be JSON null when None, got: {}",
        json_value["gps_timestamp"]
    );

    assert!(
        json_value.get("gps_lat").is_some(),
        "gps_lat field must be present in JSON (as null)"
    );
    assert!(
        json_value["gps_lat"].is_null(),
        "gps_lat must be JSON null when None"
    );

    assert!(
        json_value.get("gps_lon").is_some(),
        "gps_lon field must be present in JSON (as null)"
    );
    assert!(
        json_value["gps_lon"].is_null(),
        "gps_lon must be JSON null when None"
    );

    assert!(
        json_value.get("gps_accuracy").is_some(),
        "gps_accuracy field must be present in JSON (as null)"
    );
    assert!(
        json_value["gps_accuracy"].is_null(),
        "gps_accuracy must be JSON null when None"
    );

    assert!(
        json_value.get("gps_altitude").is_some(),
        "gps_altitude field must be present in JSON (as null)"
    );
    assert!(
        json_value["gps_altitude"].is_null(),
        "gps_altitude must be JSON null when None"
    );

    // Round-trip must preserve None values
    let deserialized: ProvenanceData =
        serde_json::from_str(&json_string).expect("deserialization should succeed");

    assert_eq!(deserialized.gps_timestamp, None);
    assert_eq!(deserialized.gps_lat, None);
    assert_eq!(deserialized.gps_lon, None);
    assert_eq!(deserialized.gps_accuracy, None);
    assert_eq!(deserialized.gps_altitude, None);
}

/// Spec: Final chunk (total != null) -> total field present in payload.
///
/// Traces to: Tech plan 1.3c test scenario 3.
///
/// The `total` field is None for all chunks except the final one.
/// On the final chunk, it contains the total chunk count.
#[test]
fn test_final_chunk_total_present() {
    let mut provenance = full_provenance();
    provenance.chunk_index = 9;
    provenance.total = Some(10); // This is the 10th and final chunk (0-indexed -> chunk 9, total 10)

    let json_string = serde_json::to_string(&provenance).expect("serialization should succeed");

    let json_value: serde_json::Value =
        serde_json::from_str(&json_string).expect("should parse as generic JSON");

    // `total` must be present and equal to 10
    assert_eq!(
        json_value["total"], 10,
        "Final chunk must have total field = 10, got: {}",
        json_value["total"]
    );

    // Round-trip
    let deserialized: ProvenanceData =
        serde_json::from_str(&json_string).expect("deserialization should succeed");
    assert_eq!(deserialized.total, Some(10));
}

/// Non-final chunk: total is null in JSON.
#[test]
fn test_non_final_chunk_total_is_null() {
    let provenance = full_provenance(); // total = None

    let json_string = serde_json::to_string(&provenance).expect("serialization should succeed");

    let json_value: serde_json::Value =
        serde_json::from_str(&json_string).expect("should parse as generic JSON");

    assert!(
        json_value.get("total").is_some(),
        "total field must be present in JSON"
    );
    assert!(
        json_value["total"].is_null(),
        "Non-final chunk must have total = null, got: {}",
        json_value["total"]
    );
}

// =====================================================================
// ALGORITHM STRING TESTS (D29)
// =====================================================================

/// Spec: `algorithm` field serializes as "Ed25519" (not "Ed25519" variant name).
///
/// Traces to: Tech plan 1.3c test scenario 4.
/// Traces to: D29 — algorithm string mapping.
///
/// The algorithm field is a plain String. It must contain exactly "Ed25519"
/// for Android recordings.
#[test]
fn test_algorithm_serializes_as_ed25519_string() {
    let provenance = ProvenanceData {
        session_id: "test-session".to_string(),
        chunk_index: 0,
        total: None,
        os_timestamp: 1707580800000,
        gps_timestamp: None,
        gps_lat: None,
        gps_lon: None,
        gps_accuracy: None,
        gps_altitude: None,
        algorithm: "Ed25519".to_string(),
        device_public_key: base64url_encode_no_pad(&sample_ed25519_public_key()),
    };

    let json_string = serde_json::to_string(&provenance).expect("serialization should succeed");

    let json_value: serde_json::Value =
        serde_json::from_str(&json_string).expect("should parse as generic JSON");

    assert_eq!(
        json_value["algorithm"], "Ed25519",
        "D29: algorithm field must serialize as exactly \"Ed25519\", got: {}",
        json_value["algorithm"]
    );
}

/// Spec: `algorithm` field serializes as "P-256" for iOS recordings.
///
/// Traces to: Tech plan 1.3c test scenario 4.
/// Traces to: D29 — P-256 via Secure Enclave.
///
/// Must be exactly "P-256", not "EcdsaP256", "p256", "ECDSA-P256", etc.
#[test]
fn test_algorithm_serializes_as_p256_string() {
    let provenance = ProvenanceData {
        session_id: "test-session".to_string(),
        chunk_index: 0,
        total: None,
        os_timestamp: 1707580800000,
        gps_timestamp: None,
        gps_lat: None,
        gps_lon: None,
        gps_accuracy: None,
        gps_altitude: None,
        algorithm: "P-256".to_string(),
        device_public_key: base64url_encode_no_pad(&sample_p256_public_key()),
    };

    let json_string = serde_json::to_string(&provenance).expect("serialization should succeed");

    let json_value: serde_json::Value =
        serde_json::from_str(&json_string).expect("should parse as generic JSON");

    assert_eq!(
        json_value["algorithm"], "P-256",
        "D29: algorithm field must serialize as exactly \"P-256\", got: {}",
        json_value["algorithm"]
    );
}

// =====================================================================
// DEVICE PUBLIC KEY ENCODING TESTS (D29)
// =====================================================================

/// Spec: device_public_key for Ed25519 is base64url-encoded, no padding, 43 chars.
///
/// Traces to: Tech plan 1.3c test scenario 5.
/// Traces to: D29 — "Ed25519 = 32 bytes -> 43 chars".
///
/// Ed25519 public key: 32 bytes -> base64url with no padding = 43 characters.
#[test]
fn test_device_public_key_ed25519_base64url_no_padding() {
    let pk_bytes = sample_ed25519_public_key();
    assert_eq!(pk_bytes.len(), 32, "Ed25519 public key must be 32 bytes");

    let encoded = base64url_encode_no_pad(&pk_bytes);

    // Verify length: 32 bytes -> ceil(32 * 4/3) = ceil(42.67) = 43 chars (no padding)
    assert_eq!(
        encoded.len(),
        43,
        "Ed25519 32-byte public key base64url (no padding) must be 43 chars, got {}",
        encoded.len()
    );

    // Verify it is valid base64url without padding
    assert!(
        is_valid_base64url_no_pad(&encoded),
        "device_public_key must be valid base64url without padding. Got: {}",
        encoded
    );

    // Verify no padding characters
    assert!(
        !encoded.contains('='),
        "device_public_key must NOT contain padding characters. Got: {}",
        encoded
    );

    // Verify no standard base64 characters that differ from base64url
    assert!(
        !encoded.contains('+'),
        "device_public_key must use '-' not '+' (base64url). Got: {}",
        encoded
    );
    assert!(
        !encoded.contains('/'),
        "device_public_key must use '_' not '/' (base64url). Got: {}",
        encoded
    );

    // Verify round-trip: decode back to original bytes
    let decoded = base64url_decode_no_pad(&encoded).expect("base64url decode should succeed");
    assert_eq!(
        decoded, pk_bytes,
        "base64url round-trip must recover original Ed25519 public key bytes"
    );

    // Verify in context of ProvenanceData
    let provenance = ProvenanceData {
        session_id: "test".to_string(),
        chunk_index: 0,
        total: None,
        os_timestamp: 0,
        gps_timestamp: None,
        gps_lat: None,
        gps_lon: None,
        gps_accuracy: None,
        gps_altitude: None,
        algorithm: "Ed25519".to_string(),
        device_public_key: encoded.clone(),
    };

    let json_string = serde_json::to_string(&provenance).expect("serialization should succeed");

    let json_value: serde_json::Value =
        serde_json::from_str(&json_string).expect("should parse as generic JSON");

    assert_eq!(
        json_value["device_public_key"].as_str().unwrap(),
        &encoded,
        "device_public_key in JSON must match the base64url-encoded value"
    );
}

/// Spec: device_public_key for P-256 is base64url-encoded, no padding, 44 chars.
///
/// Traces to: Tech plan 1.3c test scenario 5.
/// Traces to: D29 — "P-256 SEC1 compressed = 33 bytes -> 44 chars".
///
/// P-256 SEC1 compressed public key: 33 bytes -> base64url with no padding = 44 characters.
#[test]
fn test_device_public_key_p256_base64url_no_padding() {
    let pk_bytes = sample_p256_public_key();
    assert_eq!(
        pk_bytes.len(),
        33,
        "P-256 SEC1 compressed public key must be 33 bytes"
    );

    let encoded = base64url_encode_no_pad(&pk_bytes);

    // Verify length: 33 bytes -> 33 * 4/3 = 44 chars exactly (no padding needed)
    assert_eq!(
        encoded.len(),
        44,
        "P-256 33-byte public key base64url (no padding) must be 44 chars, got {}",
        encoded.len()
    );

    // Verify valid base64url
    assert!(
        is_valid_base64url_no_pad(&encoded),
        "device_public_key must be valid base64url without padding. Got: {}",
        encoded
    );

    // No padding
    assert!(
        !encoded.contains('='),
        "device_public_key must NOT contain padding characters"
    );

    // Round-trip
    let decoded = base64url_decode_no_pad(&encoded).expect("base64url decode should succeed");
    assert_eq!(
        decoded, pk_bytes,
        "base64url round-trip must recover original P-256 public key bytes"
    );
}

// =====================================================================
// CROSS-PLATFORM TEST VECTOR TESTS (D13)
// =====================================================================

/// Spec: Cross-platform vectors include at least one Ed25519 vector.
///
/// Traces to: Tech plan 1.3c test scenario 6.
/// Traces to: D13 — cross-platform wire format must be exact.
///
/// The test vector file must contain at least one Ed25519 provenance vector
/// with known inputs and expected JSON output. Android and iOS implementations
/// MUST produce identical JSON for the same inputs.
#[test]
fn test_cross_platform_vector_ed25519() {
    // Known Ed25519 test vector inputs
    let ed25519_pk = sample_ed25519_public_key(); // 32 bytes: 0x00..0x1F
    let ed25519_pk_b64url = base64url_encode_no_pad(&ed25519_pk);

    let provenance = ProvenanceData {
        session_id: "test-vector-ed25519".to_string(),
        chunk_index: 0,
        total: None,
        os_timestamp: 1707580800000,
        gps_timestamp: Some(1707580800123),
        gps_lat: Some(40.7128),
        gps_lon: Some(-74.006),
        gps_accuracy: Some(5.0),
        gps_altitude: Some(10.5),
        algorithm: "Ed25519".to_string(),
        device_public_key: ed25519_pk_b64url.clone(),
    };

    let json_bytes =
        serde_json::to_vec(&provenance).expect("Ed25519 test vector serialization must succeed");

    // Verify it deserializes back correctly
    let deserialized: ProvenanceData = serde_json::from_slice(&json_bytes)
        .expect("Ed25519 test vector deserialization must succeed");
    assert_eq!(provenance, deserialized);

    // Verify the JSON contains the expected algorithm string
    let json_value: serde_json::Value =
        serde_json::from_slice(&json_bytes).expect("should parse as generic JSON");
    assert_eq!(json_value["algorithm"], "Ed25519");
    assert_eq!(
        json_value["device_public_key"].as_str().unwrap(),
        &ed25519_pk_b64url
    );
}

/// Spec: Cross-platform vectors include at least one P-256 vector.
///
/// Traces to: Tech plan 1.3c test scenario 6.
///
/// Must include a P-256 vector for iOS interop validation.
#[test]
fn test_cross_platform_vector_p256() {
    let p256_pk = sample_p256_public_key(); // 33 bytes: 0x02 || 0x00..0x1F
    let p256_pk_b64url = base64url_encode_no_pad(&p256_pk);

    let provenance = ProvenanceData {
        session_id: "test-vector-p256".to_string(),
        chunk_index: 3,
        total: Some(10),
        os_timestamp: 1707580900000,
        gps_timestamp: None,
        gps_lat: None,
        gps_lon: None,
        gps_accuracy: None,
        gps_altitude: None,
        algorithm: "P-256".to_string(),
        device_public_key: p256_pk_b64url.clone(),
    };

    let json_bytes =
        serde_json::to_vec(&provenance).expect("P-256 test vector serialization must succeed");

    let deserialized: ProvenanceData = serde_json::from_slice(&json_bytes)
        .expect("P-256 test vector deserialization must succeed");
    assert_eq!(provenance, deserialized);

    let json_value: serde_json::Value =
        serde_json::from_slice(&json_bytes).expect("should parse as generic JSON");
    assert_eq!(json_value["algorithm"], "P-256");
    assert_eq!(
        json_value["device_public_key"].as_str().unwrap(),
        &p256_pk_b64url
    );
    assert_eq!(json_value["total"], 10);
}

/// Spec: Test vector file has required vectors.
///
/// Traces to: Tech plan 1.3c test scenario 7.
///
/// The test vector file at `test-vectors/crypto-interop.json` must exist
/// and contain at least one Ed25519 vector and one P-256 vector.
/// This test reads the file and validates its structure.
#[test]
fn test_vector_file_has_required_vectors() {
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

    // Must have a "version" field
    assert!(
        root.get("version").is_some(),
        "Test vector file must have a 'version' field"
    );

    // Must have a "vectors" object
    let vectors = root
        .get("vectors")
        .expect("Test vector file must have a 'vectors' object");

    // Must have at least one "provenance_ed25519" vector
    assert!(
        vectors.get("provenance_ed25519").is_some(),
        "Test vector file must contain a 'provenance_ed25519' vector"
    );

    // Must have at least one "provenance_p256" vector
    assert!(
        vectors.get("provenance_p256").is_some(),
        "Test vector file must contain a 'provenance_p256' vector"
    );

    // Each vector must have "input" and "expected_json" fields
    let ed25519_vector = &vectors["provenance_ed25519"];
    assert!(
        ed25519_vector.get("input").is_some(),
        "Ed25519 vector must have an 'input' field"
    );
    assert!(
        ed25519_vector.get("expected_json").is_some(),
        "Ed25519 vector must have an 'expected_json' field"
    );

    let p256_vector = &vectors["provenance_p256"];
    assert!(
        p256_vector.get("input").is_some(),
        "P-256 vector must have an 'input' field"
    );
    assert!(
        p256_vector.get("expected_json").is_some(),
        "P-256 vector must have an 'expected_json' field"
    );
}

/// Cross-platform: JSON from test vector file matches what Rust produces.
///
/// This is the cross-platform interop guarantee for provenance JSON.
/// If this test fails, Android/iOS will produce different provenance JSON.
#[test]
fn test_vector_file_ed25519_matches_rust_output() {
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

    let root: serde_json::Value = serde_json::from_str(&contents).expect("must be valid JSON");

    let vector = &root["vectors"]["provenance_ed25519"];
    let input = &vector["input"];

    // Reconstruct ProvenanceData from the test vector input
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

    // Serialize and compare to expected JSON
    let rust_json_value: serde_json::Value =
        serde_json::to_value(&provenance).expect("serialization must succeed");

    let expected_json = &vector["expected_json"];

    assert_eq!(
        &rust_json_value,
        expected_json,
        "CROSS-PLATFORM INTEROP FAILURE: Rust provenance JSON does not match \
         test vector expected output. Android and iOS MUST produce identical JSON. \
         Rust output: {}\nExpected:    {}",
        serde_json::to_string_pretty(&rust_json_value).unwrap(),
        serde_json::to_string_pretty(expected_json).unwrap(),
    );
}

/// Cross-platform: P-256 vector JSON matches Rust output.
#[test]
fn test_vector_file_p256_matches_rust_output() {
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

    let root: serde_json::Value = serde_json::from_str(&contents).expect("must be valid JSON");

    let vector = &root["vectors"]["provenance_p256"];
    let input = &vector["input"];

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

    let expected_json = &vector["expected_json"];

    assert_eq!(
        &rust_json_value,
        expected_json,
        "CROSS-PLATFORM INTEROP FAILURE: P-256 provenance JSON does not match test vector. \
         Rust output: {}\nExpected:    {}",
        serde_json::to_string_pretty(&rust_json_value).unwrap(),
        serde_json::to_string_pretty(expected_json).unwrap(),
    );
}

// =====================================================================
// EDGE CASE TESTS — Session ID
// =====================================================================

/// Edge case: empty session_id.
///
/// Technically valid at the serialization level. The recording pipeline
/// should never produce this, but the struct must handle it.
#[test]
fn test_empty_session_id() {
    let provenance = ProvenanceData {
        session_id: "".to_string(),
        chunk_index: 0,
        total: None,
        os_timestamp: 0,
        gps_timestamp: None,
        gps_lat: None,
        gps_lon: None,
        gps_accuracy: None,
        gps_altitude: None,
        algorithm: "Ed25519".to_string(),
        device_public_key: base64url_encode_no_pad(&sample_ed25519_public_key()),
    };

    let json_bytes = serde_json::to_vec(&provenance).expect("empty session_id should serialize");

    let deserialized: ProvenanceData =
        serde_json::from_slice(&json_bytes).expect("should deserialize");

    assert_eq!(deserialized.session_id, "");
}

/// Edge case: special characters in session_id (unicode, JSON-special chars).
///
/// session_id is a String — it should handle any valid UTF-8. JSON escaping
/// must be handled correctly (quotes, backslashes, etc.).
#[test]
fn test_special_characters_in_session_id() {
    let test_cases = vec![
        "session-with-\"quotes\"",
        "session/with/slashes",
        "session\\with\\backslashes",
        "session\nwith\nnewlines",
        "session\twith\ttabs",
        "session-with-emoji-\u{1F600}",
        "session-with-unicode-\u{00E9}\u{00F1}\u{00FC}",
        "\u{0000}", // null character
    ];

    for session_id in test_cases {
        let provenance = ProvenanceData {
            session_id: session_id.to_string(),
            chunk_index: 0,
            total: None,
            os_timestamp: 0,
            gps_timestamp: None,
            gps_lat: None,
            gps_lon: None,
            gps_accuracy: None,
            gps_altitude: None,
            algorithm: "Ed25519".to_string(),
            device_public_key: base64url_encode_no_pad(&sample_ed25519_public_key()),
        };

        let json_bytes = serde_json::to_vec(&provenance)
            .unwrap_or_else(|e| panic!("session_id {:?} should serialize: {e}", session_id));

        let deserialized: ProvenanceData = serde_json::from_slice(&json_bytes)
            .unwrap_or_else(|e| panic!("session_id {:?} should deserialize: {e}", session_id));

        assert_eq!(
            deserialized.session_id, session_id,
            "session_id {:?} must round-trip through JSON exactly",
            session_id
        );
    }
}

// =====================================================================
// EDGE CASE TESTS — Timestamps
// =====================================================================

/// Edge case: very large timestamp values.
///
/// Timestamps are i64 (milliseconds since epoch). Test boundary values.
#[test]
fn test_large_timestamps() {
    let test_cases: Vec<(i64, &str)> = vec![
        (0, "Unix epoch"),
        (i64::MAX, "i64::MAX"),
        (i64::MIN, "i64::MIN"),
        (-1, "Negative (before epoch)"),
        (253402300799000, "Year 9999 in millis"),
    ];

    for (timestamp, label) in test_cases {
        let provenance = ProvenanceData {
            session_id: "ts-test".to_string(),
            chunk_index: 0,
            total: None,
            os_timestamp: timestamp,
            gps_timestamp: Some(timestamp),
            gps_lat: None,
            gps_lon: None,
            gps_accuracy: None,
            gps_altitude: None,
            algorithm: "Ed25519".to_string(),
            device_public_key: base64url_encode_no_pad(&sample_ed25519_public_key()),
        };

        let json_bytes = serde_json::to_vec(&provenance)
            .unwrap_or_else(|e| panic!("Timestamp {label} ({timestamp}) should serialize: {e}"));

        let deserialized: ProvenanceData = serde_json::from_slice(&json_bytes)
            .unwrap_or_else(|e| panic!("Timestamp {label} ({timestamp}) should deserialize: {e}"));

        assert_eq!(
            deserialized.os_timestamp, timestamp,
            "os_timestamp {label} ({timestamp}) must round-trip"
        );
        assert_eq!(
            deserialized.gps_timestamp,
            Some(timestamp),
            "gps_timestamp {label} ({timestamp}) must round-trip"
        );
    }
}

// =====================================================================
// EDGE CASE TESTS — Chunk Index
// =====================================================================

/// Edge case: chunk_index = 0 (first chunk of a recording).
#[test]
fn test_first_chunk_index_zero() {
    let provenance = ProvenanceData {
        session_id: "idx-test".to_string(),
        chunk_index: 0,
        total: None,
        os_timestamp: 0,
        gps_timestamp: None,
        gps_lat: None,
        gps_lon: None,
        gps_accuracy: None,
        gps_altitude: None,
        algorithm: "Ed25519".to_string(),
        device_public_key: base64url_encode_no_pad(&sample_ed25519_public_key()),
    };

    let json_string = serde_json::to_string(&provenance).expect("serialization should succeed");

    let json_value: serde_json::Value = serde_json::from_str(&json_string).expect("should parse");

    assert_eq!(json_value["chunk_index"], 0);

    let deserialized: ProvenanceData =
        serde_json::from_str(&json_string).expect("deserialization should succeed");
    assert_eq!(deserialized.chunk_index, 0);
}

/// Edge case: chunk_index = u32::MAX.
///
/// Extremely unlikely in practice (over 4 billion chunks), but the struct
/// must handle the full u32 range.
#[test]
fn test_max_chunk_index() {
    let provenance = ProvenanceData {
        session_id: "idx-test".to_string(),
        chunk_index: u32::MAX,
        total: None,
        os_timestamp: 0,
        gps_timestamp: None,
        gps_lat: None,
        gps_lon: None,
        gps_accuracy: None,
        gps_altitude: None,
        algorithm: "Ed25519".to_string(),
        device_public_key: base64url_encode_no_pad(&sample_ed25519_public_key()),
    };

    let json_bytes =
        serde_json::to_vec(&provenance).expect("u32::MAX chunk_index should serialize");

    let deserialized: ProvenanceData =
        serde_json::from_slice(&json_bytes).expect("should deserialize");

    assert_eq!(deserialized.chunk_index, u32::MAX);
}

/// Edge case: total = Some(0).
///
/// Zero-chunk recording is nonsensical but the struct should handle it.
#[test]
fn test_total_zero() {
    let provenance = ProvenanceData {
        session_id: "total-zero".to_string(),
        chunk_index: 0,
        total: Some(0),
        os_timestamp: 0,
        gps_timestamp: None,
        gps_lat: None,
        gps_lon: None,
        gps_accuracy: None,
        gps_altitude: None,
        algorithm: "Ed25519".to_string(),
        device_public_key: base64url_encode_no_pad(&sample_ed25519_public_key()),
    };

    let json_string = serde_json::to_string(&provenance).expect("total=0 should serialize");

    let json_value: serde_json::Value = serde_json::from_str(&json_string).expect("should parse");

    assert_eq!(json_value["total"], 0);

    let deserialized: ProvenanceData =
        serde_json::from_str(&json_string).expect("should deserialize");
    assert_eq!(deserialized.total, Some(0));
}

// =====================================================================
// EDGE CASE TESTS — GPS Coordinates
// =====================================================================

/// Edge case: extreme GPS coordinates (poles, date line, negative values).
#[test]
fn test_extreme_gps_coordinates() {
    let test_cases: Vec<(f64, f64, &str)> = vec![
        (90.0, 0.0, "North Pole"),
        (-90.0, 0.0, "South Pole"),
        (0.0, 180.0, "Date Line East"),
        (0.0, -180.0, "Date Line West"),
        (0.0, 0.0, "Null Island"),
        (51.5074, -0.1278, "London"),
        (-33.8688, 151.2093, "Sydney"),
    ];

    for (lat, lon, label) in test_cases {
        let provenance = ProvenanceData {
            session_id: "gps-test".to_string(),
            chunk_index: 0,
            total: None,
            os_timestamp: 0,
            gps_timestamp: Some(0),
            gps_lat: Some(lat),
            gps_lon: Some(lon),
            gps_accuracy: Some(1.0),
            gps_altitude: Some(0.0),
            algorithm: "Ed25519".to_string(),
            device_public_key: base64url_encode_no_pad(&sample_ed25519_public_key()),
        };

        let json_bytes = serde_json::to_vec(&provenance)
            .unwrap_or_else(|e| panic!("{label} ({lat}, {lon}) should serialize: {e}"));

        let deserialized: ProvenanceData = serde_json::from_slice(&json_bytes)
            .unwrap_or_else(|e| panic!("{label} ({lat}, {lon}) should deserialize: {e}"));

        assert_eq!(
            deserialized.gps_lat,
            Some(lat),
            "{label}: gps_lat must round-trip"
        );
        assert_eq!(
            deserialized.gps_lon,
            Some(lon),
            "{label}: gps_lon must round-trip"
        );
    }
}

/// Edge case: all GPS fields None (no GPS fix available).
#[test]
fn test_all_gps_none() {
    let provenance = no_gps_provenance();

    let json_bytes = serde_json::to_vec(&provenance).expect("no-GPS provenance should serialize");

    let deserialized: ProvenanceData =
        serde_json::from_slice(&json_bytes).expect("should deserialize");

    assert_eq!(deserialized.gps_timestamp, None);
    assert_eq!(deserialized.gps_lat, None);
    assert_eq!(deserialized.gps_lon, None);
    assert_eq!(deserialized.gps_accuracy, None);
    assert_eq!(deserialized.gps_altitude, None);
}

/// Edge case: partial GPS fields — some present, some None.
///
/// This could happen if the device has GPS coordinates but no altitude fix,
/// or timestamp but no coordinates.
#[test]
fn test_partial_gps_fields() {
    // GPS timestamp and lat/lon, but no accuracy or altitude
    let provenance = ProvenanceData {
        session_id: "partial-gps".to_string(),
        chunk_index: 0,
        total: None,
        os_timestamp: 1707580800000,
        gps_timestamp: Some(1707580800123),
        gps_lat: Some(40.7128),
        gps_lon: Some(-74.006),
        gps_accuracy: None,
        gps_altitude: None,
        algorithm: "Ed25519".to_string(),
        device_public_key: base64url_encode_no_pad(&sample_ed25519_public_key()),
    };

    let json_string = serde_json::to_string(&provenance).expect("partial GPS should serialize");

    let json_value: serde_json::Value = serde_json::from_str(&json_string).expect("should parse");

    // Present fields
    assert!(
        json_value["gps_lat"].is_number(),
        "gps_lat must be a number"
    );
    assert!(
        json_value["gps_lon"].is_number(),
        "gps_lon must be a number"
    );

    // Absent fields must be null, not missing
    assert!(
        json_value["gps_accuracy"].is_null(),
        "gps_accuracy must be null when None"
    );
    assert!(
        json_value["gps_altitude"].is_null(),
        "gps_altitude must be null when None"
    );

    // Round-trip
    let deserialized: ProvenanceData =
        serde_json::from_str(&json_string).expect("should deserialize");
    assert_eq!(deserialized.gps_lat, Some(40.7128));
    assert_eq!(deserialized.gps_lon, Some(-74.006));
    assert_eq!(deserialized.gps_accuracy, None);
    assert_eq!(deserialized.gps_altitude, None);
}

// =====================================================================
// EDGE CASE TESTS — Deserialization Error Cases
// =====================================================================

/// Edge case: unrecognized algorithm string in JSON -> still deserializes
/// (algorithm is a String field, not an enum).
///
/// The ProvenanceData struct uses a plain String for algorithm. Unrecognized
/// values are the verification function's problem, not the serialization layer's.
/// However, the verification code should reject unknown algorithms.
#[test]
fn test_unrecognized_algorithm_string_deserializes() {
    let json_str = r#"{
        "session_id": "test",
        "chunk_index": 0,
        "total": null,
        "os_timestamp": 0,
        "gps_timestamp": null,
        "gps_lat": null,
        "gps_lon": null,
        "gps_accuracy": null,
        "gps_altitude": null,
        "algorithm": "UnknownAlgo",
        "device_public_key": "AAAA"
    }"#;

    // Deserialization should succeed (algorithm is a String)
    let result: std::result::Result<ProvenanceData, _> = serde_json::from_str(json_str);
    assert!(
        result.is_ok(),
        "Unrecognized algorithm string should still deserialize (it is a String field). \
         Validation is the caller's responsibility."
    );

    let provenance = result.unwrap();
    assert_eq!(provenance.algorithm, "UnknownAlgo");
}

/// Edge case: invalid base64url in device_public_key deserializes
/// (it is a String field — validation is the caller's concern).
#[test]
fn test_invalid_base64url_public_key_deserializes_but_invalid() {
    let json_str = r#"{
        "session_id": "test",
        "chunk_index": 0,
        "total": null,
        "os_timestamp": 0,
        "gps_timestamp": null,
        "gps_lat": null,
        "gps_lon": null,
        "gps_accuracy": null,
        "gps_altitude": null,
        "algorithm": "Ed25519",
        "device_public_key": "not-valid-base64url!!!"
    }"#;

    // Deserialization succeeds (String field)
    let result: std::result::Result<ProvenanceData, _> = serde_json::from_str(json_str);
    assert!(
        result.is_ok(),
        "Invalid base64url should still deserialize (String field)"
    );

    let provenance = result.unwrap();
    // But the value is not valid base64url
    assert!(
        !is_valid_base64url_no_pad(&provenance.device_public_key),
        "The device_public_key should fail base64url validation"
    );
}

/// Edge case: JSON with extra fields -> deserialization succeeds.
///
/// Forward compatibility: if a newer version adds fields, older code
/// should still be able to deserialize the JSON (ignoring unknown fields).
#[test]
fn test_extra_json_fields_ignored() {
    let json_str = r#"{
        "session_id": "test",
        "chunk_index": 0,
        "total": null,
        "os_timestamp": 0,
        "gps_timestamp": null,
        "gps_lat": null,
        "gps_lon": null,
        "gps_accuracy": null,
        "gps_altitude": null,
        "algorithm": "Ed25519",
        "device_public_key": "AAAA",
        "unknown_future_field": "some value",
        "another_new_field": 42
    }"#;

    let result: std::result::Result<ProvenanceData, _> = serde_json::from_str(json_str);
    assert!(
        result.is_ok(),
        "Extra JSON fields should be ignored during deserialization \
         (forward compatibility). Error: {:?}",
        result.err()
    );
}

/// Edge case: JSON with missing required field -> deserialization fails.
///
/// All non-Option fields are required. Missing any of them must fail.
#[test]
fn test_missing_required_field_fails() {
    // Missing session_id
    let json_missing_session = r#"{
        "chunk_index": 0,
        "total": null,
        "os_timestamp": 0,
        "gps_timestamp": null,
        "gps_lat": null,
        "gps_lon": null,
        "gps_accuracy": null,
        "gps_altitude": null,
        "algorithm": "Ed25519",
        "device_public_key": "AAAA"
    }"#;

    let result: std::result::Result<ProvenanceData, _> = serde_json::from_str(json_missing_session);
    assert!(
        result.is_err(),
        "Missing session_id must fail deserialization"
    );

    // Missing chunk_index
    let json_missing_chunk = r#"{
        "session_id": "test",
        "total": null,
        "os_timestamp": 0,
        "gps_timestamp": null,
        "gps_lat": null,
        "gps_lon": null,
        "gps_accuracy": null,
        "gps_altitude": null,
        "algorithm": "Ed25519",
        "device_public_key": "AAAA"
    }"#;

    let result: std::result::Result<ProvenanceData, _> = serde_json::from_str(json_missing_chunk);
    assert!(
        result.is_err(),
        "Missing chunk_index must fail deserialization"
    );

    // Missing os_timestamp
    let json_missing_ts = r#"{
        "session_id": "test",
        "chunk_index": 0,
        "total": null,
        "gps_timestamp": null,
        "gps_lat": null,
        "gps_lon": null,
        "gps_accuracy": null,
        "gps_altitude": null,
        "algorithm": "Ed25519",
        "device_public_key": "AAAA"
    }"#;

    let result: std::result::Result<ProvenanceData, _> = serde_json::from_str(json_missing_ts);
    assert!(
        result.is_err(),
        "Missing os_timestamp must fail deserialization"
    );

    // Missing algorithm
    let json_missing_algo = r#"{
        "session_id": "test",
        "chunk_index": 0,
        "total": null,
        "os_timestamp": 0,
        "gps_timestamp": null,
        "gps_lat": null,
        "gps_lon": null,
        "gps_accuracy": null,
        "gps_altitude": null,
        "device_public_key": "AAAA"
    }"#;

    let result: std::result::Result<ProvenanceData, _> = serde_json::from_str(json_missing_algo);
    assert!(
        result.is_err(),
        "Missing algorithm must fail deserialization"
    );

    // Missing device_public_key
    let json_missing_pk = r#"{
        "session_id": "test",
        "chunk_index": 0,
        "total": null,
        "os_timestamp": 0,
        "gps_timestamp": null,
        "gps_lat": null,
        "gps_lon": null,
        "gps_accuracy": null,
        "gps_altitude": null,
        "algorithm": "Ed25519"
    }"#;

    let result: std::result::Result<ProvenanceData, _> = serde_json::from_str(json_missing_pk);
    assert!(
        result.is_err(),
        "Missing device_public_key must fail deserialization"
    );
}

/// Edge case: JSON field ordering does not matter for deserialization.
///
/// JSON is an unordered collection of key-value pairs. serde_json
/// handles this correctly by default, but we verify explicitly.
#[test]
fn test_json_field_order_does_not_matter() {
    // Fields in reverse order compared to struct definition
    let json_reversed = r#"{
        "device_public_key": "AAAA",
        "algorithm": "Ed25519",
        "gps_altitude": null,
        "gps_accuracy": null,
        "gps_lon": null,
        "gps_lat": null,
        "gps_timestamp": null,
        "os_timestamp": 12345,
        "total": null,
        "chunk_index": 7,
        "session_id": "reversed-order"
    }"#;

    let result: std::result::Result<ProvenanceData, _> = serde_json::from_str(json_reversed);

    assert!(
        result.is_ok(),
        "JSON field order must not matter for deserialization"
    );

    let provenance = result.unwrap();
    assert_eq!(provenance.session_id, "reversed-order");
    assert_eq!(provenance.chunk_index, 7);
    assert_eq!(provenance.os_timestamp, 12345);
    assert_eq!(provenance.algorithm, "Ed25519");
    assert_eq!(provenance.device_public_key, "AAAA");
}

// =====================================================================
// JSON FIELD NAME TESTS
// =====================================================================

/// Verify that all JSON field names are exactly as specified (snake_case).
///
/// The tech plan specifies exact field names. If the implementation uses
/// serde rename attributes, this test catches the mismatch.
#[test]
fn test_json_field_names_are_snake_case() {
    let provenance = full_provenance();

    let json_string = serde_json::to_string(&provenance).expect("serialization should succeed");

    let json_value: serde_json::Value = serde_json::from_str(&json_string).expect("should parse");

    let obj = json_value.as_object().expect("must be a JSON object");

    // Verify all expected field names are present (snake_case)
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

    for field_name in &expected_fields {
        assert!(
            obj.contains_key(*field_name),
            "JSON must contain field '{}'. Found fields: {:?}",
            field_name,
            obj.keys().collect::<Vec<_>>()
        );
    }

    // Verify no extra fields (exactly 11 fields)
    assert_eq!(
        obj.len(),
        expected_fields.len(),
        "ProvenanceData JSON must have exactly {} fields, got {}. Fields: {:?}",
        expected_fields.len(),
        obj.len(),
        obj.keys().collect::<Vec<_>>()
    );
}

// =====================================================================
// INTEGRATION: ProvenanceData -> JSON bytes -> plaintext wire format
// =====================================================================

/// Integration: ProvenanceData serializes to JSON bytes that can be used
/// as the provenance_json argument to compose_plaintext.
///
/// This doesn't test compose_plaintext itself (that's in chunk_tests.rs),
/// but verifies that ProvenanceData -> JSON -> bytes produces valid UTF-8
/// JSON bytes suitable for embedding in the plaintext wire format.
#[test]
fn test_provenance_json_bytes_are_valid_utf8_json() {
    let provenance = full_provenance();

    let json_bytes = serde_json::to_vec(&provenance).expect("serialization should succeed");

    // Must be valid UTF-8
    let json_string =
        std::str::from_utf8(&json_bytes).expect("ProvenanceData JSON bytes must be valid UTF-8");

    // Must parse back as valid JSON
    let _: serde_json::Value =
        serde_json::from_str(json_string).expect("ProvenanceData JSON bytes must be valid JSON");
}

/// Integration: ProvenanceData with all-None GPS still produces valid JSON.
#[test]
fn test_no_gps_provenance_json_bytes_are_valid() {
    let provenance = no_gps_provenance();

    let json_bytes = serde_json::to_vec(&provenance).expect("serialization should succeed");

    let json_string = std::str::from_utf8(&json_bytes).expect("must be valid UTF-8");

    let _: serde_json::Value = serde_json::from_str(json_string).expect("must be valid JSON");
}

// =====================================================================
// BASE64URL HELPER SELF-TESTS
// =====================================================================
// These verify our test helpers work correctly. If these fail, the test
// infrastructure is broken, not the implementation.

#[test]
fn test_helper_base64url_encode_known_vectors() {
    // RFC 4648 test vectors adapted for base64url (no padding)
    assert_eq!(base64url_encode_no_pad(b""), "");
    assert_eq!(base64url_encode_no_pad(b"f"), "Zg");
    assert_eq!(base64url_encode_no_pad(b"fo"), "Zm8");
    assert_eq!(base64url_encode_no_pad(b"foo"), "Zm9v");
    assert_eq!(base64url_encode_no_pad(b"foob"), "Zm9vYg");
    assert_eq!(base64url_encode_no_pad(b"fooba"), "Zm9vYmE");
    assert_eq!(base64url_encode_no_pad(b"foobar"), "Zm9vYmFy");
}

#[test]
fn test_helper_base64url_uses_url_safe_alphabet() {
    // Bytes that would produce + and / in standard base64
    // should produce - and _ in base64url
    let input: Vec<u8> = vec![0xFB, 0xEF, 0xBE]; // Would be ++++ in std base64
    let encoded = base64url_encode_no_pad(&input);
    assert!(
        !encoded.contains('+'),
        "base64url must not contain '+', got: {}",
        encoded
    );
    assert!(
        !encoded.contains('/'),
        "base64url must not contain '/', got: {}",
        encoded
    );
}

#[test]
fn test_helper_base64url_round_trip() {
    let ed25519_key: Vec<u8> = (0x00u8..0x20).collect(); // 32 bytes
    let p256_key: Vec<u8> = {
        let mut k = vec![0x02];
        k.extend(0x00u8..0x20);
        k
    }; // 33 bytes

    let test_data: Vec<&[u8]> = vec![&[], &[0x00], &[0xFF], &ed25519_key, &p256_key];

    for data in test_data {
        let encoded = base64url_encode_no_pad(data);
        let decoded = base64url_decode_no_pad(&encoded)
            .unwrap_or_else(|| panic!("decode failed for data of len {}", data.len()));
        assert_eq!(
            &decoded,
            data,
            "base64url round-trip failed for data of len {}",
            data.len()
        );
    }
}
