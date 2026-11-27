//! Tests for plaintext composition — task 1.3a.
//!
//! ## Test Rationale: 1.3a — Plaintext composition + chunk key derivation
//!
//! This file tests the plaintext byte layout and signing input helper that form
//! the cross-platform wire format for Witness evidence chunks. The plaintext
//! layout is the format that gets encrypted into an EncryptedChunk — it MUST be
//! identical on Android and iOS, byte-for-byte.
//!
//! **Spec requirements tested (plaintext layout):**
//! - `compose_plaintext` produces correct version byte (0x01) at position 0
//!   -> `test_version_byte_is_0x01_at_position_0`
//! - `compose_plaintext` produces correct signature_len (4 bytes LE) at positions 1-4
//!   -> `test_signature_len_is_4_bytes_le`
//! - `compose_plaintext` places signature bytes at correct offset (position 5)
//!   -> `test_signature_at_correct_offset`
//! - `compose_plaintext` produces correct provenance_json_len (4 bytes LE) after signature
//!   -> `test_provenance_json_len_is_4_bytes_le`
//! - `compose_plaintext` places provenance_json at correct offset
//!   -> `test_provenance_json_at_correct_offset`
//! - `compose_plaintext` places video_bytes at the end
//!   -> `test_video_bytes_at_end`
//! - Total length = 1 + 4 + sig_len + 4 + json_len + video_len
//!   -> `test_total_length`
//! - `parse_plaintext` round-trips with `compose_plaintext` (original data recovered)
//!   -> `test_round_trip_compose_then_parse`
//! - `compute_signing_input` = json_len(4 LE) || provenance_json || video_bytes (C1 domain separation)
//!   -> `test_signing_input_has_json_length_prefix`
//!
//! **Cross-platform wire format tests (D13):**
//! - Known test vector: specific inputs produce exact expected byte sequence
//!   -> `test_cross_platform_test_vector`
//!   This is the CROSS-PLATFORM INTEROP guarantee. If this test fails, Android and
//!   iOS will disagree on plaintext encoding. Every byte is hand-computed.
//!
//! **Edge cases tested:**
//! - Empty signature (0 bytes) -> should work (signature_len = 0)
//!   -> `test_empty_signature`
//! - Empty provenance_json (0 bytes) -> should work
//!   -> `test_empty_provenance_json`
//! - Empty video_bytes (0 bytes) -> should work
//!   -> `test_empty_video_bytes`
//! - All three empty -> minimal valid plaintext (9 bytes: 1 + 4 + 0 + 4 + 0 + 0)
//!   -> `test_all_empty_minimal_plaintext`
//! - Large video_bytes (1MB) -> should work without panic or truncation
//!   -> `test_large_video_bytes`
//! - `parse_plaintext` with truncated data -> error
//!   -> `test_parse_truncated_data`
//! - `parse_plaintext` with wrong version byte -> error
//!   -> `test_parse_wrong_version_byte`
//! - `parse_plaintext` with signature_len exceeding remaining data -> error
//!   -> `test_parse_signature_len_exceeds_data`
//! - `parse_plaintext` with provenance_json_len exceeding remaining data -> error
//!   -> `test_parse_json_len_exceeds_data`
//! - `parse_plaintext` with empty input -> error
//!   -> `test_parse_empty_input`
//!
//! **Signing input tests (G4 + C1 domain separation):**
//! - `compute_signing_input` is json_len(4 LE) || provenance_json || video_bytes
//!   -> `test_signing_input_has_json_length_prefix`
//! - `compute_signing_input` with empty provenance -> json_len(0) || video_bytes
//!   -> `test_signing_input_empty_provenance`
//! - `compute_signing_input` with empty video -> json_len(N) || provenance_json
//!   -> `test_signing_input_empty_video`
//!
//! **Edge cases NOT tested (with justification):**
//! - Actual HKDF chunk key derivation: Already tested in `video_key_tests.rs`
//!   (task 1.2b) via `CryptoVault::derive_chunk_key`. Task 1.3a's chunk module
//!   may re-export or delegate to that function. No need to duplicate those tests.
//! - AES-256-GCM encryption/decryption of the plaintext: That is task 1.3b
//!   (`process_chunk` / `decrypt_chunk`). This file tests only the plaintext
//!   composition layer.
//! - Unicode in provenance_json: JSON is always UTF-8 bytes. The compose function
//!   takes `&[u8]`, not `&str`, so encoding is the caller's concern.
//! - Concurrent access: Not applicable — these are pure functions with no shared state.
//!
//! ## SPEC AMBIGUITY FLAG
//!
//! The tech plan says chunk key derivation is part of 1.3a, but `derive_chunk_key`
//! was already implemented in CryptoVault (task 1.2b). The chunk module may
//! re-export it or use it internally. The NEW code in 1.3a is the plaintext
//! composition (`compose_plaintext`, `parse_plaintext`, `compute_signing_input`).
//! Tests here focus on that new code. Chunk key derivation tests remain in
//! `video_key_tests.rs`.
//!
//! ## Expected Public API
//!
//! ```ignore
//! // In chunk.rs:
//! pub fn compose_plaintext(
//!     signature: &[u8],          // Ed25519 signature (64 bytes typically)
//!     provenance_json: &[u8],    // JSON bytes
//!     video_bytes: &[u8],        // Raw video data
//! ) -> Vec<u8>;                  // Assembled plaintext
//!
//! pub fn parse_plaintext(data: &[u8]) -> Result<PlaintextParts>;  // Inverse operation
//!
//! pub struct PlaintextParts {
//!     pub version: u8,
//!     pub signature: Vec<u8>,
//!     pub provenance_json: Vec<u8>,
//!     pub video_bytes: Vec<u8>,
//! }
//!
//! // Signing input helper (for G4 provenance signature):
//! pub fn compute_signing_input(provenance_json: &[u8], video_bytes: &[u8]) -> Vec<u8>;
//! ```
//!
//! ## Wire Format (D13)
//!
//! ```text
//! [version (1 byte, 0x01) | signature_len (4 bytes LE) | signature | provenance_json_len (4 bytes LE) | provenance_json | video_bytes]
//! ```
//!
//! - Version byte: always 0x01 for this format version (PRD R33)
//! - signature_len: u32 little-endian, length of the signature field
//! - provenance_json_len: u32 little-endian, length of the provenance JSON field
//! - video_bytes: NOT length-prefixed — occupies all remaining bytes after provenance_json
//!
//! ## G4 Two-Signature Model
//!
//! - Provenance signature: Ed25519 sign(provenance_json_bytes || video_bytes)
//!   The signing input is the CONTENT, not the plaintext container.
//! - Upload integrity: Content-SHA256 header (computed by native after encryption)
//!   Transport verification — separate from provenance. Not tested here.

use aes_gcm::{
    Aes256Gcm, Nonce,
    aead::{Aead, KeyInit},
};
use rand::RngCore;
use witness_core::WitnessError;
use witness_core::chunk::{
    self, EncryptedChunk, compose_plaintext, compute_signing_input, parse_plaintext,
};
use witness_core::vault::CryptoVault;

// =====================================================================
// SPEC REQUIREMENT TESTS — Plaintext Layout
// =====================================================================

/// Spec: compose_plaintext produces version byte 0x01 at position 0.
///
/// Traces to: Tech plan 1.3a — "Version byte per PRD R33."
/// Traces to: D13 wire format.
///
/// The version byte allows future format changes without breaking existing chunks.
/// It MUST be 0x01 for the current format.
#[test]
fn test_version_byte_is_0x01_at_position_0() {
    let signature = vec![0xBBu8; 64];
    let provenance_json = b"{\"key\":\"value\"}";
    let video_bytes = b"\x00\x01\x02";

    let plaintext = compose_plaintext(&signature, provenance_json, video_bytes).unwrap();

    assert_eq!(
        plaintext[0], 0x01,
        "Version byte at position 0 must be 0x01, got 0x{:02X}",
        plaintext[0]
    );
}

/// Spec: compose_plaintext produces correct signature_len as 4 bytes little-endian
/// at positions 1-4.
///
/// Traces to: D13 wire format.
///
/// The length prefix allows the parser to locate the signature field without
/// knowing its length in advance.
#[test]
fn test_signature_len_is_4_bytes_le() {
    let signature = vec![0xAAu8; 64]; // 64 bytes = 0x00000040 LE
    let provenance_json = b"{}";
    let video_bytes = b"\x00";

    let plaintext = compose_plaintext(&signature, provenance_json, video_bytes).unwrap();

    // signature_len at positions 1-4, little-endian: 64 = 0x40, 0x00, 0x00, 0x00
    let sig_len_bytes = &plaintext[1..5];
    let sig_len = u32::from_le_bytes([
        sig_len_bytes[0],
        sig_len_bytes[1],
        sig_len_bytes[2],
        sig_len_bytes[3],
    ]);

    assert_eq!(
        sig_len, 64,
        "signature_len must encode 64 as u32 LE at positions 1-4, got {sig_len}"
    );

    // Also verify the raw bytes
    assert_eq!(
        sig_len_bytes,
        &[0x40, 0x00, 0x00, 0x00],
        "Raw LE bytes for signature_len=64 must be [0x40, 0x00, 0x00, 0x00], got {:?}",
        sig_len_bytes
    );
}

/// Spec: compose_plaintext places signature bytes starting at position 5.
///
/// Traces to: D13 wire format — signature follows version(1) + sig_len(4).
#[test]
fn test_signature_at_correct_offset() {
    // Use a recognizable pattern: 64 bytes counting from 0x00 to 0x3F.
    let signature: Vec<u8> = (0x00u8..0x40).collect();
    assert_eq!(signature.len(), 64);

    let provenance_json = b"{}";
    let video_bytes = b"\xFF";

    let plaintext = compose_plaintext(&signature, provenance_json, video_bytes).unwrap();

    // Signature starts at offset 5 (after version(1) + sig_len(4))
    let sig_start = 5;
    let sig_end = sig_start + 64;
    assert_eq!(
        &plaintext[sig_start..sig_end],
        &signature[..],
        "Signature bytes must appear at offsets 5..69"
    );
}

/// Spec: compose_plaintext produces correct provenance_json_len as 4 bytes LE
/// immediately after the signature.
///
/// Traces to: D13 wire format.
#[test]
fn test_provenance_json_len_is_4_bytes_le() {
    let signature = vec![0xAAu8; 64];
    let provenance_json = b"{\"test\":true}"; // 13 bytes
    let video_bytes = b"\x00";

    let plaintext = compose_plaintext(&signature, provenance_json, video_bytes).unwrap();

    // provenance_json_len starts at offset: 1 + 4 + 64 = 69
    let json_len_start = 1 + 4 + 64;
    let json_len_bytes = &plaintext[json_len_start..json_len_start + 4];
    let json_len = u32::from_le_bytes([
        json_len_bytes[0],
        json_len_bytes[1],
        json_len_bytes[2],
        json_len_bytes[3],
    ]);

    assert_eq!(
        json_len, 13,
        "provenance_json_len must encode 13 as u32 LE, got {json_len}"
    );

    // Verify raw bytes: 13 = 0x0D, 0x00, 0x00, 0x00
    assert_eq!(
        json_len_bytes,
        &[0x0D, 0x00, 0x00, 0x00],
        "Raw LE bytes for json_len=13 must be [0x0D, 0x00, 0x00, 0x00], got {:?}",
        json_len_bytes
    );
}

/// Spec: compose_plaintext places provenance_json at correct offset after
/// version + sig_len + sig + json_len.
///
/// Traces to: D13 wire format.
#[test]
fn test_provenance_json_at_correct_offset() {
    let signature = vec![0xAAu8; 64];
    let provenance_json = b"{\"test\":true}";
    let video_bytes = b"\x00";

    let plaintext = compose_plaintext(&signature, provenance_json, video_bytes).unwrap();

    // provenance_json starts at: 1 + 4 + 64 + 4 = 73
    let json_start = 1 + 4 + 64 + 4;
    let json_end = json_start + 13;
    assert_eq!(
        &plaintext[json_start..json_end],
        provenance_json,
        "provenance_json must appear at offsets {json_start}..{json_end}"
    );
}

/// Spec: compose_plaintext places video_bytes at the end, after all preceding fields.
///
/// Traces to: D13 wire format — video_bytes is NOT length-prefixed; it occupies
/// all remaining bytes.
#[test]
fn test_video_bytes_at_end() {
    let signature = vec![0xAAu8; 64];
    let provenance_json = b"{\"test\":true}"; // 13 bytes
    let video_bytes = b"\x00\x01\x02\x03"; // 4 bytes

    let plaintext = compose_plaintext(&signature, provenance_json, video_bytes).unwrap();

    // video_bytes starts at: 1 + 4 + 64 + 4 + 13 = 86
    let video_start = 1 + 4 + 64 + 4 + 13;
    assert_eq!(
        &plaintext[video_start..],
        video_bytes,
        "video_bytes must occupy all remaining bytes starting at offset {video_start}"
    );

    // Also verify nothing follows video_bytes
    assert_eq!(
        plaintext.len(),
        video_start + video_bytes.len(),
        "Plaintext must end exactly after video_bytes"
    );
}

/// Spec: Total length = 1 + 4 + sig_len + 4 + json_len + video_len.
///
/// Traces to: D13 wire format.
#[test]
fn test_total_length() {
    let sig_len = 64;
    let json_len = 42;
    let video_len = 100;

    let signature = vec![0xCCu8; sig_len];
    let provenance_json = vec![0x20u8; json_len]; // spaces are valid JSON whitespace
    let video_bytes = vec![0xFFu8; video_len];

    let plaintext = compose_plaintext(&signature, &provenance_json, &video_bytes).unwrap();

    let expected_len = 1 + 4 + sig_len + 4 + json_len + video_len;
    assert_eq!(
        plaintext.len(),
        expected_len,
        "Total plaintext length must be 1 + 4 + {sig_len} + 4 + {json_len} + {video_len} = {expected_len}, got {}",
        plaintext.len()
    );
}

/// Spec: parse_plaintext round-trips with compose_plaintext — original data recovered.
///
/// Traces to: D13 — the format must be self-describing enough to parse unambiguously.
/// This is the fundamental correctness property: compose then parse recovers all fields.
#[test]
fn test_round_trip_compose_then_parse() {
    let signature = vec![0xBBu8; 64];
    let provenance_json = b"{\"timestamp\":1234567890}";
    let video_bytes = vec![0x00, 0x01, 0x02, 0x03, 0x04, 0x05];

    let plaintext = compose_plaintext(&signature, provenance_json, &video_bytes).unwrap();
    let parts = parse_plaintext(&plaintext).expect("parse should succeed on valid plaintext");

    assert_eq!(parts.version, 0x01, "Round-tripped version must be 0x01");
    assert_eq!(
        parts.signature, signature,
        "Round-tripped signature must match original"
    );
    assert_eq!(
        parts.provenance_json,
        provenance_json.to_vec(),
        "Round-tripped provenance_json must match original"
    );
    assert_eq!(
        parts.video_bytes, video_bytes,
        "Round-tripped video_bytes must match original"
    );
}

/// Spec: compute_signing_input = json_len(4 LE) || provenance_json || video_bytes.
///
/// Traces to: G4 — Ed25519 sign(signing_input)
/// Traces to: C1 security fix — domain separation via JSON length prefix
///
/// The 4-byte little-endian JSON length prefix prevents boundary-shifting attacks
/// where an attacker moves bytes between provenance_json and video_bytes while
/// keeping the concatenation identical.
#[test]
fn test_signing_input_has_json_length_prefix() {
    let provenance_json = b"{\"gps\":\"40.7,-74.0\"}";
    let video_bytes = b"\x00\x01\x02\x03\x04\x05\x06\x07";

    let signing_input = compute_signing_input(provenance_json, video_bytes).unwrap();

    // Expected: json_len(4 LE) || provenance_json || video_bytes
    let json_len = provenance_json.len() as u32;
    let mut expected = Vec::new();
    expected.extend_from_slice(&json_len.to_le_bytes());
    expected.extend_from_slice(provenance_json);
    expected.extend_from_slice(video_bytes);

    assert_eq!(
        signing_input, expected,
        "compute_signing_input must be json_len(4 LE) || provenance_json || video_bytes"
    );

    // Verify the length includes the 4-byte prefix.
    assert_eq!(
        signing_input.len(),
        4 + provenance_json.len() + video_bytes.len(),
        "signing_input length must be 4 + provenance_json.len() + video_bytes.len()"
    );

    // Verify the first 4 bytes are the JSON length as LE u32.
    assert_eq!(
        &signing_input[..4],
        &json_len.to_le_bytes(),
        "First 4 bytes must be json_len as little-endian u32"
    );
}

// =====================================================================
// CROSS-PLATFORM WIRE FORMAT TEST (D13)
// =====================================================================

/// Cross-platform interop test vector: specific inputs produce exact expected bytes.
///
/// Traces to: D13 — cross-platform wire format.
///
/// This is the MOST IMPORTANT test in this file. If this test fails, Android and
/// iOS will produce different plaintext encodings, and chunks from one platform
/// won't decrypt correctly on the other.
///
/// Test vector inputs (chosen to exercise all fields):
/// - signature: 64 bytes of 0xAA
/// - provenance_json: b'{"test":true}' (13 bytes)
/// - video_bytes: b'\x00\x01\x02\x03' (4 bytes)
///
/// Expected output (hand-computed, 90 bytes total):
/// ```text
/// Offset  Bytes                      Field
/// 0       0x01                       version
/// 1-4     0x40 0x00 0x00 0x00        signature_len = 64 (LE)
/// 5-68    0xAA x 64                  signature
/// 69-72   0x0D 0x00 0x00 0x00        provenance_json_len = 13 (LE)
/// 73-85   {"test":true}              provenance_json (UTF-8)
/// 86-89   0x00 0x01 0x02 0x03        video_bytes
/// ```
///
/// JSON byte values: { = 0x7B, " = 0x22, t = 0x74, e = 0x65, s = 0x73,
///                    t = 0x74, " = 0x22, : = 0x3A, t = 0x74, r = 0x72,
///                    u = 0x75, e = 0x65, } = 0x7D
#[test]
fn test_cross_platform_test_vector() {
    let signature = vec![0xAAu8; 64];
    let provenance_json = b"{\"test\":true}";
    let video_bytes: &[u8] = &[0x00, 0x01, 0x02, 0x03];

    let plaintext = compose_plaintext(&signature, provenance_json, video_bytes).unwrap();

    // --- Hand-computed expected byte sequence (90 bytes) ---

    #[rustfmt::skip]
    let expected: Vec<u8> = {
        let mut v = Vec::with_capacity(90);

        // Version byte (offset 0)
        v.push(0x01);

        // signature_len = 64 as u32 LE (offsets 1-4)
        v.extend_from_slice(&[0x40, 0x00, 0x00, 0x00]);

        // signature = 64 bytes of 0xAA (offsets 5-68)
        v.extend_from_slice(&[0xAA; 64]);

        // provenance_json_len = 13 as u32 LE (offsets 69-72)
        v.extend_from_slice(&[0x0D, 0x00, 0x00, 0x00]);

        // provenance_json = {"test":true} as UTF-8 bytes (offsets 73-85)
        // { = 0x7B, " = 0x22, t = 0x74, e = 0x65, s = 0x73, t = 0x74,
        // " = 0x22, : = 0x3A, t = 0x74, r = 0x72, u = 0x75, e = 0x65, } = 0x7D
        v.extend_from_slice(&[
            0x7B, 0x22, 0x74, 0x65, 0x73, 0x74, 0x22, 0x3A,
            0x74, 0x72, 0x75, 0x65, 0x7D,
        ]);

        // video_bytes (offsets 86-89)
        v.extend_from_slice(&[0x00, 0x01, 0x02, 0x03]);

        v
    };

    assert_eq!(
        expected.len(),
        90,
        "Test setup: expected vector must be 90 bytes, got {}",
        expected.len()
    );

    assert_eq!(
        plaintext.len(),
        expected.len(),
        "Plaintext length must match expected ({} bytes), got {} bytes",
        expected.len(),
        plaintext.len()
    );

    assert_eq!(
        plaintext,
        expected,
        "CROSS-PLATFORM INTEROP FAILURE: plaintext bytes do not match the expected \
         test vector. If this test fails, Android and iOS will produce incompatible \
         chunk encodings.\n\
         Expected (hex): {}\n\
         Got (hex):      {}",
        hex_encode(&expected),
        hex_encode(&plaintext)
    );
}

/// Hex-encode a byte slice for diagnostic output.
/// Using a manual implementation to avoid adding hex as a dev-dependency
/// just for test diagnostics (the crate already has `hex` in its main deps,
/// but this helper keeps the test self-contained).
fn hex_encode(bytes: &[u8]) -> String {
    bytes
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect::<Vec<_>>()
        .join("")
}

// =====================================================================
// EDGE CASE TESTS — Empty Inputs
// =====================================================================

/// Edge case: empty signature (0 bytes) should work.
///
/// A 0-length signature is valid at the wire format level. Whether it makes
/// cryptographic sense is the caller's concern — the plaintext composition
/// function should handle it without error.
#[test]
fn test_empty_signature() {
    let signature: &[u8] = &[];
    let provenance_json = b"{\"key\":\"value\"}";
    let video_bytes = b"\x00\x01";

    let plaintext = compose_plaintext(signature, provenance_json, video_bytes).unwrap();

    // Verify structure
    assert_eq!(plaintext[0], 0x01, "Version byte must be 0x01");

    // signature_len should be 0
    let sig_len = u32::from_le_bytes([plaintext[1], plaintext[2], plaintext[3], plaintext[4]]);
    assert_eq!(sig_len, 0, "signature_len must be 0 for empty signature");

    // provenance_json_len should follow immediately at offset 5 (skipping 0 sig bytes)
    let json_len_start = 5; // 1 (version) + 4 (sig_len) + 0 (sig)
    let json_len = u32::from_le_bytes([
        plaintext[json_len_start],
        plaintext[json_len_start + 1],
        plaintext[json_len_start + 2],
        plaintext[json_len_start + 3],
    ]);
    assert_eq!(json_len as usize, provenance_json.len());

    // Round-trip should recover original data
    let parts = parse_plaintext(&plaintext).expect("parse should succeed with empty signature");
    assert!(
        parts.signature.is_empty(),
        "Recovered signature must be empty"
    );
    assert_eq!(parts.provenance_json, provenance_json.to_vec());
    assert_eq!(parts.video_bytes, video_bytes.to_vec());
}

/// Edge case: empty provenance_json (0 bytes) should work.
///
/// Unlikely in practice (provenance always has at least timestamp + GPS),
/// but the format must handle it.
#[test]
fn test_empty_provenance_json() {
    let signature = vec![0xAAu8; 64];
    let provenance_json: &[u8] = &[];
    let video_bytes = b"\x00\x01\x02";

    let plaintext = compose_plaintext(&signature, provenance_json, video_bytes).unwrap();

    // Verify json_len is 0
    let json_len_start = 1 + 4 + 64; // version + sig_len + sig
    let json_len = u32::from_le_bytes([
        plaintext[json_len_start],
        plaintext[json_len_start + 1],
        plaintext[json_len_start + 2],
        plaintext[json_len_start + 3],
    ]);
    assert_eq!(json_len, 0, "provenance_json_len must be 0 for empty JSON");

    // video_bytes should follow immediately
    let video_start = json_len_start + 4; // json_len + 0 json bytes
    assert_eq!(
        &plaintext[video_start..],
        video_bytes,
        "video_bytes must follow empty provenance_json"
    );

    // Round-trip
    let parts = parse_plaintext(&plaintext).expect("parse should succeed with empty provenance");
    assert!(parts.provenance_json.is_empty());
    assert_eq!(parts.video_bytes, video_bytes.to_vec());
}

/// Edge case: empty video_bytes (0 bytes) should work.
///
/// Could happen if a chunk contains only provenance metadata and no video data
/// (edge case in chunking logic).
#[test]
fn test_empty_video_bytes() {
    let signature = vec![0xAAu8; 64];
    let provenance_json = b"{\"test\":true}";
    let video_bytes: &[u8] = &[];

    let plaintext = compose_plaintext(&signature, provenance_json, video_bytes).unwrap();

    // Total length: 1 + 4 + 64 + 4 + 13 + 0 = 86
    assert_eq!(
        plaintext.len(),
        1 + 4 + 64 + 4 + 13,
        "Plaintext with empty video_bytes should have no trailing bytes"
    );

    // Round-trip
    let parts = parse_plaintext(&plaintext).expect("parse should succeed with empty video");
    assert!(parts.video_bytes.is_empty());
    assert_eq!(parts.provenance_json, provenance_json.to_vec());
}

/// Edge case: all three inputs empty -> minimal valid plaintext.
///
/// The absolute minimum valid plaintext: version(1) + sig_len(4) + json_len(4) = 9 bytes.
/// No signature, no JSON, no video.
#[test]
fn test_all_empty_minimal_plaintext() {
    let plaintext = compose_plaintext(&[], &[], &[]).unwrap();

    // Minimum size: 1 (version) + 4 (sig_len=0) + 4 (json_len=0) = 9 bytes
    assert_eq!(
        plaintext.len(),
        9,
        "Minimal plaintext (all empty) must be exactly 9 bytes, got {}",
        plaintext.len()
    );

    // Verify structure
    assert_eq!(plaintext[0], 0x01, "Version byte");
    assert_eq!(
        &plaintext[1..5],
        &[0x00, 0x00, 0x00, 0x00],
        "sig_len must be 0"
    );
    assert_eq!(
        &plaintext[5..9],
        &[0x00, 0x00, 0x00, 0x00],
        "json_len must be 0"
    );

    // Round-trip
    let parts = parse_plaintext(&plaintext).expect("parse should succeed on minimal plaintext");
    assert_eq!(parts.version, 0x01);
    assert!(parts.signature.is_empty());
    assert!(parts.provenance_json.is_empty());
    assert!(parts.video_bytes.is_empty());
}

/// Edge case: large video_bytes (1 MB) should work without panic or truncation.
///
/// Real video chunks will be hundreds of KB to several MB. The compose function
/// must handle large payloads.
#[test]
fn test_large_video_bytes() {
    let signature = vec![0xAAu8; 64];
    let provenance_json = b"{\"large\":true}";
    let video_bytes = vec![0xFFu8; 1_000_000]; // 1 MB

    let plaintext = compose_plaintext(&signature, provenance_json, &video_bytes).unwrap();

    let expected_len = 1 + 4 + 64 + 4 + provenance_json.len() + 1_000_000;
    assert_eq!(
        plaintext.len(),
        expected_len,
        "Plaintext with 1MB video must have correct total length"
    );

    // Round-trip to verify no truncation
    let parts = parse_plaintext(&plaintext).expect("parse should handle 1MB video");
    assert_eq!(
        parts.video_bytes.len(),
        1_000_000,
        "Round-tripped video_bytes must be exactly 1MB"
    );
    assert!(
        parts.video_bytes.iter().all(|&b| b == 0xFF),
        "Round-tripped video_bytes must preserve content"
    );
}

// =====================================================================
// EDGE CASE TESTS — parse_plaintext Error Cases
// =====================================================================

/// Edge case: parse_plaintext with truncated data -> error.
///
/// Data shorter than the minimum header (9 bytes) cannot contain all required fields.
#[test]
fn test_parse_truncated_data() {
    // 5 bytes: has version + sig_len but nothing else
    let truncated = vec![0x01, 0x00, 0x00, 0x00, 0x00];

    let result = parse_plaintext(&truncated);

    assert!(
        result.is_err(),
        "parse_plaintext with truncated data (5 bytes) must fail"
    );
}

/// Edge case: parse_plaintext with wrong version byte -> error.
///
/// Only version 0x01 is supported. Any other version byte must be rejected
/// to prevent misinterpretation of the data.
#[test]
fn test_parse_wrong_version_byte() {
    // Build a valid-length plaintext but with wrong version byte
    let mut data = vec![0x02]; // wrong version: 0x02 instead of 0x01
    data.extend_from_slice(&[0x00, 0x00, 0x00, 0x00]); // sig_len = 0
    data.extend_from_slice(&[0x00, 0x00, 0x00, 0x00]); // json_len = 0
    // No signature, no JSON, no video — but version is wrong

    let result = parse_plaintext(&data);

    assert!(
        result.is_err(),
        "parse_plaintext with version byte 0x02 must fail"
    );
}

/// Edge case: parse_plaintext with version byte 0x00 -> error.
///
/// Version 0x00 is not a valid format version. Tests the lower boundary.
#[test]
fn test_parse_version_byte_0x00() {
    let mut data = vec![0x00]; // version 0x00
    data.extend_from_slice(&[0x00, 0x00, 0x00, 0x00]); // sig_len = 0
    data.extend_from_slice(&[0x00, 0x00, 0x00, 0x00]); // json_len = 0

    let result = parse_plaintext(&data);

    assert!(
        result.is_err(),
        "parse_plaintext with version byte 0x00 must fail"
    );
}

/// Edge case: parse_plaintext with signature_len exceeding remaining data -> error.
///
/// A malicious or corrupted payload could have a signature_len larger than the
/// remaining bytes. The parser must detect this and fail, not read out of bounds.
#[test]
fn test_parse_signature_len_exceeds_data() {
    let mut data = vec![0x01]; // version
    // sig_len = 1000, but we only have 4 more bytes total
    data.extend_from_slice(&1000u32.to_le_bytes()); // sig_len = 1000
    data.extend_from_slice(&[0x00, 0x00, 0x00, 0x00]); // json_len = 0 (these will be "consumed" as sig)

    let result = parse_plaintext(&data);

    assert!(
        result.is_err(),
        "parse_plaintext with signature_len (1000) exceeding remaining data must fail"
    );
}

/// Edge case: parse_plaintext with provenance_json_len exceeding remaining data -> error.
///
/// The signature_len is valid, but the json_len claims more bytes than remain
/// after the signature.
#[test]
fn test_parse_json_len_exceeds_data() {
    let mut data = vec![0x01]; // version
    data.extend_from_slice(&0u32.to_le_bytes()); // sig_len = 0 (no signature)
    // json_len = 500, but there are 0 bytes remaining after this header
    data.extend_from_slice(&500u32.to_le_bytes()); // json_len = 500

    let result = parse_plaintext(&data);

    assert!(
        result.is_err(),
        "parse_plaintext with provenance_json_len (500) exceeding remaining data must fail"
    );
}

/// Edge case: parse_plaintext with empty input -> error.
///
/// Cannot even read the version byte.
#[test]
fn test_parse_empty_input() {
    let result = parse_plaintext(&[]);

    assert!(
        result.is_err(),
        "parse_plaintext with empty input must fail"
    );
}

/// Edge case: parse_plaintext with only version byte (1 byte) -> error.
///
/// Has the version byte but not enough for sig_len.
#[test]
fn test_parse_only_version_byte() {
    let result = parse_plaintext(&[0x01]);

    assert!(
        result.is_err(),
        "parse_plaintext with only 1 byte (version only) must fail"
    );
}

/// Edge case: parse_plaintext with exactly 8 bytes (missing 1 byte of json_len) -> error.
///
/// Has version(1) + sig_len(4) + 3 bytes of json_len — not enough.
#[test]
fn test_parse_almost_minimum() {
    // 8 bytes: version + sig_len(0) + 3 bytes (incomplete json_len)
    let data = vec![0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00];

    let result = parse_plaintext(&data);

    assert!(
        result.is_err(),
        "parse_plaintext with 8 bytes (incomplete header) must fail"
    );
}

/// Edge case: parse_plaintext with u32::MAX as signature_len -> error (not OOM/panic).
///
/// A malicious payload could claim a signature_len of 4GB. The parser must
/// reject this without attempting to allocate 4GB of memory.
#[test]
fn test_parse_signature_len_u32_max() {
    let mut data = vec![0x01]; // version
    data.extend_from_slice(&u32::MAX.to_le_bytes()); // sig_len = 0xFFFFFFFF
    // Only 4 more bytes available (for json_len), not 4GB
    data.extend_from_slice(&[0x00, 0x00, 0x00, 0x00]);

    let result = parse_plaintext(&data);

    assert!(
        result.is_err(),
        "parse_plaintext with signature_len = u32::MAX must fail, not OOM"
    );
}

/// Edge case: parse_plaintext with u32::MAX as json_len -> error (not OOM/panic).
///
/// Same as above but for the provenance_json_len field.
#[test]
fn test_parse_json_len_u32_max() {
    let mut data = vec![0x01]; // version
    data.extend_from_slice(&0u32.to_le_bytes()); // sig_len = 0
    data.extend_from_slice(&u32::MAX.to_le_bytes()); // json_len = 0xFFFFFFFF

    let result = parse_plaintext(&data);

    assert!(
        result.is_err(),
        "parse_plaintext with json_len = u32::MAX must fail, not OOM"
    );
}

// =====================================================================
// SIGNING INPUT TESTS (G4)
// =====================================================================

/// G4: compute_signing_input with empty provenance -> json_len(0) || video_bytes.
///
/// If there's no provenance JSON, the signing input still has the 4-byte
/// length prefix (value 0) followed by video bytes.
#[test]
fn test_signing_input_empty_provenance() {
    let provenance_json: &[u8] = &[];
    let video_bytes = b"\x00\x01\x02\x03";

    let signing_input = compute_signing_input(provenance_json, video_bytes).unwrap();

    // json_len = 0 as u32 LE = [0, 0, 0, 0]
    let mut expected = vec![0u8, 0, 0, 0];
    expected.extend_from_slice(video_bytes);

    assert_eq!(
        signing_input, expected,
        "With empty provenance, signing_input must be json_len(0) || video_bytes"
    );
    assert_eq!(signing_input.len(), 4 + video_bytes.len());
}

/// G4: compute_signing_input with empty video -> json_len(N) || provenance_json.
///
/// If there's no video data, the signing input is the length prefix + provenance JSON.
#[test]
fn test_signing_input_empty_video() {
    let provenance_json = b"{\"timestamp\":1234567890}";
    let video_bytes: &[u8] = &[];

    let signing_input = compute_signing_input(provenance_json, video_bytes).unwrap();

    let json_len = provenance_json.len() as u32;
    let mut expected = Vec::new();
    expected.extend_from_slice(&json_len.to_le_bytes());
    expected.extend_from_slice(provenance_json);

    assert_eq!(
        signing_input, expected,
        "With empty video, signing_input must be json_len || provenance_json"
    );
    assert_eq!(signing_input.len(), 4 + provenance_json.len());
}

/// G4: compute_signing_input with both empty -> just the 4-byte length prefix (0).
///
/// Even with no provenance and no video, the signing input contains the
/// json_len prefix (4 zero bytes).
#[test]
fn test_signing_input_both_empty() {
    let signing_input = compute_signing_input(&[], &[]).unwrap();

    assert_eq!(
        signing_input,
        vec![0u8, 0, 0, 0],
        "With both empty, signing_input must be json_len(0) = [0,0,0,0]"
    );
    assert_eq!(signing_input.len(), 4);
}

/// G4: compute_signing_input includes json_len prefix but does NOT include
/// version byte or signature length — it is NOT the full plaintext format.
///
/// The signing input format is: json_len(4 LE) || provenance_json || video_bytes.
/// This is distinct from the plaintext wire format which has version, sig_len,
/// signature, and json_len fields.
#[test]
fn test_signing_input_has_no_plaintext_framing() {
    let provenance_json = b"{\"key\":\"val\"}";
    let video_bytes = b"\xDE\xAD\xBE\xEF";

    let signing_input = compute_signing_input(provenance_json, video_bytes).unwrap();

    // Signing input length = 4 (json_len prefix) + provenance + video
    assert_eq!(
        signing_input.len(),
        4 + provenance_json.len() + video_bytes.len(),
        "Signing input must be 4 + len(provenance) + len(video)"
    );

    // Signing input must NOT match plaintext format length
    // (which would be 1 + 4 + sig_len + 4 + provenance + video)
    assert_ne!(
        signing_input.len(),
        1 + 4 + 64 + 4 + provenance_json.len() + video_bytes.len(),
        "Signing input length must NOT match plaintext format length — no version/sig fields"
    );

    // First 4 bytes must be json_len as u32 LE, not a version byte
    let json_len = provenance_json.len() as u32;
    assert_eq!(
        &signing_input[..4],
        &json_len.to_le_bytes(),
        "First 4 bytes must be json_len prefix, not version byte"
    );

    // Bytes after the prefix must be the provenance JSON
    assert_eq!(
        signing_input[4], provenance_json[0],
        "Byte at offset 4 must be first byte of provenance_json"
    );
}

// =====================================================================
// ADDITIONAL ROUND-TRIP TESTS
// =====================================================================

/// Round-trip with various signature sizes, not just 64 bytes.
///
/// While Ed25519 signatures are always 64 bytes, the wire format uses a
/// length prefix, so it should handle other sizes correctly. This future-proofs
/// against algorithm changes (e.g., post-quantum signatures may be larger).
#[test]
fn test_round_trip_various_signature_sizes() {
    let test_cases: Vec<usize> = vec![0, 1, 32, 64, 128, 256, 1024];

    for sig_size in test_cases {
        let signature = vec![0xBBu8; sig_size];
        let provenance_json = b"{\"sig_size_test\":true}";
        let video_bytes = b"\x00\x01\x02\x03";

        let plaintext = compose_plaintext(&signature, provenance_json, video_bytes).unwrap();
        let parts = parse_plaintext(&plaintext)
            .unwrap_or_else(|e| panic!("Round-trip failed for signature size {sig_size}: {e:?}"));

        assert_eq!(
            parts.signature, signature,
            "Round-trip signature mismatch for size {sig_size}"
        );
        assert_eq!(
            parts.provenance_json,
            provenance_json.to_vec(),
            "Round-trip provenance mismatch for sig size {sig_size}"
        );
        assert_eq!(
            parts.video_bytes,
            video_bytes.to_vec(),
            "Round-trip video mismatch for sig size {sig_size}"
        );
    }
}

/// Round-trip with various provenance JSON sizes.
#[test]
fn test_round_trip_various_json_sizes() {
    let test_cases: Vec<usize> = vec![0, 1, 13, 100, 1000, 10000];

    for json_size in test_cases {
        let signature = vec![0xAAu8; 64];
        let provenance_json = vec![0x20u8; json_size]; // spaces (valid JSON whitespace)
        let video_bytes = b"\x00\x01";

        let plaintext = compose_plaintext(&signature, &provenance_json, video_bytes).unwrap();
        let parts = parse_plaintext(&plaintext)
            .unwrap_or_else(|e| panic!("Round-trip failed for JSON size {json_size}: {e:?}"));

        assert_eq!(
            parts.provenance_json, provenance_json,
            "Round-trip provenance mismatch for size {json_size}"
        );
    }
}

/// The signing input test vector must match the cross-platform format.
///
/// Using the same inputs as the cross-platform test: the signing input for those
/// specific provenance_json and video_bytes must be json_len(4 LE) || json || video.
#[test]
fn test_signing_input_matches_cross_platform_content() {
    let provenance_json = b"{\"test\":true}";
    let video_bytes: &[u8] = &[0x00, 0x01, 0x02, 0x03];

    let signing_input = compute_signing_input(provenance_json, video_bytes).unwrap();

    // Expected: 4 (json_len prefix) + 13 bytes of JSON + 4 bytes of video = 21 bytes
    assert_eq!(signing_input.len(), 4 + 13 + 4);

    // First 4 bytes = json_len (13) as u32 LE
    assert_eq!(&signing_input[..4], &13u32.to_le_bytes());

    // Next 13 bytes = provenance_json
    assert_eq!(&signing_input[4..17], provenance_json);

    // Last 4 bytes = video_bytes
    assert_eq!(&signing_input[17..], video_bytes);
}

// =====================================================================
// MUTATION-KILLING BOUNDARY TESTS
//
// These tests target 5 specific mutations in parse_plaintext (chunk.rs)
// and decrypt_chunk (chunk.rs) that cargo-mutants found surviving. Each
// test constructs hand-crafted byte arrays hitting the exact boundary
// condition so the test FAILS if the mutation is applied.
// =====================================================================

// ---------------------------------------------------------------------------
// Helpers for gap 5 (decrypt_chunk needs an initialized vault)
// ---------------------------------------------------------------------------

/// Generate a random 32-byte key.
fn random_32_bytes() -> Vec<u8> {
    let mut key = vec![0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut key);
    key
}

/// Encrypt `plaintext` with `key_bytes` (32 bytes) using AES-256-GCM.
/// Returns wire format: nonce(12) || ciphertext || auth_tag(16).
fn encrypt_blob(plaintext: &[u8], key_bytes: &[u8]) -> Vec<u8> {
    assert_eq!(key_bytes.len(), 32, "Key must be 32 bytes");
    let cipher = Aes256Gcm::new_from_slice(key_bytes).expect("valid key length");

    let mut nonce_bytes = [0u8; 12];
    rand::rngs::OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);

    let ciphertext_with_tag = cipher.encrypt(nonce, plaintext).expect("encryption failed");

    let mut blob = Vec::with_capacity(12 + ciphertext_with_tag.len());
    blob.extend_from_slice(&nonce_bytes);
    blob.extend_from_slice(&ciphertext_with_tag);
    blob
}

/// Create an initialized vault with a video key loaded.
fn create_vault_with_video_key() -> CryptoVault {
    let library_key = random_32_bytes();
    let recovery_key = random_32_bytes();
    let encrypted_blob = encrypt_blob(&library_key, &recovery_key);
    let recovery_code = witness_core::recovery::encode_recovery_code_from_bytes(
        &<[u8; 32]>::try_from(recovery_key.as_slice()).unwrap(),
    );

    let vault = CryptoVault::new();
    vault
        .initialize_from_recovery(encrypted_blob, &recovery_code)
        .expect("vault initialization should succeed");
    let _wrapped = vault
        .generate_video_key()
        .expect("generate_video_key should succeed");
    vault
}

// ---------------------------------------------------------------------------
// Gap 1: chunk.rs:101
//   Original: remaining_after_header = data.len() - after_sig_len_header
//   Mutation: remaining_after_header = data.len() + after_sig_len_header
//
// With the mutation, remaining is inflated by 10 (from N-5 to N+5), making
// the sig_len bounds check on line 103 almost useless. We construct data
// where sig_len is ONE MORE than the actual remaining bytes. The original
// code catches it; the mutant's inflated remaining lets it through, causing
// a panic on out-of-bounds slice access.
// ---------------------------------------------------------------------------

/// Mutation kill: line 101 subtraction vs addition of after_sig_len_header.
///
/// Wire format: version(1) + sig_len(4, value=5) + 4 payload bytes = 9 total.
/// Actual remaining after header = 9 - 5 = 4.
/// sig_len = 5 exceeds actual remaining (4) by 1.
///
/// Original: remaining = 4, sig_len(5) > 4 -> true -> Err. CORRECT.
/// Mutant:   remaining = 14, sig_len(5) > 14 -> false -> continues -> panics
///           on data[5..10] (buffer is only 9 bytes). KILLED.
#[test]
fn test_mutation_gap1_sig_len_remaining_subtraction_vs_addition() {
    // Hand-crafted: version=0x01, sig_len=5 (LE), then only 4 payload bytes.
    let data: Vec<u8> = vec![
        0x01, // version
        0x05, 0x00, 0x00, 0x00, // sig_len = 5 (u32 LE)
        0xAA, 0xAA, 0xAA, 0xAA, // 4 bytes of payload (but sig_len claims 5)
    ];
    assert_eq!(data.len(), 9, "test setup: data must be exactly 9 bytes");

    let result = parse_plaintext(&data);

    assert!(
        result.is_err(),
        "parse_plaintext must reject sig_len(5) when only 4 bytes remain after header. \
         If this passes, the remaining_after_header computation is wrong (mutation gap 1)."
    );

    // Verify it's the specific error from line 103 (sig_len exceeds remaining).
    match result {
        Err(WitnessError::InvalidInput(ref msg))
            if msg.contains("signature_len (5)") && msg.contains("exceeds remaining") =>
        {
            // CORRECT: caught by the sig_len > remaining check (line 103).
        }
        Err(other) => panic!("Expected InvalidInput with sig_len bounds message, got: {other:?}"),
        Ok(_) => panic!("Expected error but got Ok"),
    }
}

// ---------------------------------------------------------------------------
// Gap 2: chunk.rs:103
//   Original: if sig_len > remaining_after_header
//   Mutation: if sig_len >= remaining_after_header  (off-by-one)
//
// When sig_len EXACTLY equals remaining_after_header, the original `>`
// check passes (false), and execution continues to line 110 which catches
// the error with a DIFFERENT message. The `>=` mutant catches it at line 103
// with the "exceeds remaining" message.
//
// Test: sig_len == remaining. Check that the error message comes from
// line 110 ("not enough data for signature"), not line 103.
// ---------------------------------------------------------------------------

/// Mutation kill: line 103 `>` vs `>=` — sig_len equals remaining exactly.
///
/// Wire format: version(1) + sig_len(4, value=4) + 4 bytes of sig = 9 total.
/// remaining_after_header = 9 - 5 = 4. sig_len = 4 (exactly equal).
///
/// Original (`>`): 4 > 4 -> false -> falls through to line 110.
///   Line 110: 4 < (4 + 4) -> true -> Err("not enough data for signature
///   (4 bytes) plus json_len header (4 bytes)").
///
/// Mutant (`>=`): 4 >= 4 -> true -> Err("signature_len (4) exceeds remaining
///   data (4 bytes)") at line 103. DIFFERENT error message. KILLED.
#[test]
fn test_mutation_gap2_sig_len_equals_remaining_off_by_one() {
    // Hand-crafted: version=0x01, sig_len=4, then exactly 4 bytes (all consumed
    // by signature, no room for json_len header).
    let data: Vec<u8> = vec![
        0x01, // version
        0x04, 0x00, 0x00, 0x00, // sig_len = 4 (u32 LE)
        0xBB, 0xBB, 0xBB, 0xBB, // 4 bytes of signature (fills all remaining)
    ];
    assert_eq!(data.len(), 9, "test setup: data must be exactly 9 bytes");

    let result = parse_plaintext(&data);

    assert!(
        result.is_err(),
        "parse_plaintext must reject when sig_len consumes all remaining bytes \
         (no room for json_len header)"
    );

    // The original code reaches line 110 (not line 103) because sig_len == remaining
    // passes the `>` check. The error message must be the line 110 message.
    // With the `>=` mutant, it would be the line 103 message instead.
    match result {
        Err(WitnessError::InvalidInput(ref msg))
            if msg.contains("not enough data for signature")
                && msg.contains("plus json_len header") =>
        {
            // CORRECT: caught by line 110 (sig + json_len header check), not line 103.
        }
        Err(other) => panic!("Expected InvalidInput from line 110 check, got: {other:?}"),
        Ok(_) => panic!("Expected error but got Ok"),
    }
}

// ---------------------------------------------------------------------------
// Gap 3: chunk.rs:103
//   Original: if sig_len > remaining_after_header
//   Mutation: if sig_len == remaining_after_header
//
// With `==`, the check only fires when sig_len EXACTLY matches remaining.
// When sig_len is much LARGER than remaining (but not equal), the `==` check
// is false, and execution falls through to line 110.
//
// Test: sig_len much larger than remaining. Check that the error message
// comes from line 103 ("exceeds remaining"), not line 110.
// ---------------------------------------------------------------------------

/// Mutation kill: line 103 `>` vs `==` — sig_len much larger than remaining.
///
/// Wire format: version(1) + sig_len(4, value=100) + 4 bytes = 9 total.
/// remaining_after_header = 9 - 5 = 4. sig_len = 100 (far exceeds 4).
///
/// Original (`>`): 100 > 4 -> true -> Err("signature_len (100) exceeds
///   remaining data (4 bytes)") at line 103.
///
/// Mutant (`==`): 100 == 4 -> false -> falls through to line 110:
///   4 < 104 -> true -> Err("not enough data for signature (100 bytes)
///   plus json_len header"). DIFFERENT error message. KILLED.
#[test]
fn test_mutation_gap3_sig_len_much_larger_gt_vs_eq() {
    // Hand-crafted: version=0x01, sig_len=100, then only 4 bytes of payload.
    let data: Vec<u8> = vec![
        0x01, // version
        0x64, 0x00, 0x00, 0x00, // sig_len = 100 (u32 LE: 0x64 = 100)
        0xCC, 0xCC, 0xCC, 0xCC, // 4 bytes of payload (sig_len claims 100)
    ];
    assert_eq!(data.len(), 9, "test setup: data must be exactly 9 bytes");

    let result = parse_plaintext(&data);

    assert!(
        result.is_err(),
        "parse_plaintext must reject sig_len(100) when only 4 bytes remain"
    );

    // The original code catches this at line 103 with "exceeds remaining".
    // The `==` mutant would let it through to line 110 with a different message.
    match result {
        Err(WitnessError::InvalidInput(ref msg))
            if msg.contains("signature_len (100)") && msg.contains("exceeds remaining") =>
        {
            // CORRECT: caught at line 103 (sig_len > remaining check).
        }
        Err(other) => panic!("Expected InvalidInput from line 103 sig_len check, got: {other:?}"),
        Ok(_) => panic!("Expected error but got Ok"),
    }
}

// ---------------------------------------------------------------------------
// Gap 4: chunk.rs:130
//   Original: remaining_after_json_header = data.len() - json_start
//   Mutation: remaining_after_json_header = data.len() + json_start
//
// Same pattern as gap 1 but for the json_len bounds check. With the mutation,
// remaining is inflated, making the json_len check almost useless.
//
// We construct data where:
// - sig_len = 0 (valid, zero-length signature)
// - json_len = 1 (claims 1 byte of JSON)
// - No bytes remain after json_len header (data ends at json_start)
//
// The original computes remaining = 0, catches json_len(1) > 0.
// The mutant computes remaining = data.len() + json_start (huge), lets it pass.
// ---------------------------------------------------------------------------

/// Mutation kill: line 130 subtraction vs addition of json_start.
///
/// Wire format: version(1) + sig_len(4, value=0) + json_len(4, value=1) = 9 total.
/// sig_len=0, so sig occupies 0 bytes. json_len_start = 5, json_len = 1.
/// json_start = 5 + 4 = 9.
/// Actual remaining = data.len() - json_start = 9 - 9 = 0. json_len=1 > 0 -> error.
///
/// Original: remaining = 0, 1 > 0 -> true -> Err. CORRECT.
/// Mutant:   remaining = 9 + 9 = 18, 1 > 18 -> false -> continues -> panics
///           on data[9..10] (buffer is only 9 bytes). KILLED.
#[test]
fn test_mutation_gap4_json_len_remaining_subtraction_vs_addition() {
    // Hand-crafted: version=0x01, sig_len=0, json_len=1, then NO more bytes.
    let data: Vec<u8> = vec![
        0x01, // version
        0x00, 0x00, 0x00, 0x00, // sig_len = 0 (u32 LE)
        0x01, 0x00, 0x00,
        0x00, // json_len = 1 (u32 LE)
              // NO more bytes — json_len claims 1 byte but nothing remains
    ];
    assert_eq!(data.len(), 9, "test setup: data must be exactly 9 bytes");

    let result = parse_plaintext(&data);

    assert!(
        result.is_err(),
        "parse_plaintext must reject json_len(1) when 0 bytes remain after json header. \
         If this passes, the remaining_after_json_header computation is wrong (mutation gap 4)."
    );

    // Verify it's the specific json_len bounds error from line 132.
    match result {
        Err(WitnessError::InvalidInput(ref msg))
            if msg.contains("provenance_json_len (1)") && msg.contains("exceeds remaining") =>
        {
            // CORRECT: caught by the json_len > remaining check (line 132).
        }
        Err(other) => panic!("Expected InvalidInput with json_len bounds message, got: {other:?}"),
        Ok(_) => panic!("Expected error but got Ok"),
    }
}

// ---------------------------------------------------------------------------
// Gap 5: chunk.rs:301
//   Original: if data.len() < MIN_ENCRYPTED_CHUNK_SIZE
//   Mutation: if data.len() <= MIN_ENCRYPTED_CHUNK_SIZE
//
// MIN_ENCRYPTED_CHUNK_SIZE = 28 (nonce(12) + auth_tag(16)). An encrypted
// chunk of exactly 28 bytes contains zero ciphertext — unusual but structurally
// valid for the size check (AES-GCM can encrypt a zero-length plaintext).
//
// Original: 28 < 28 -> false -> passes size check -> proceeds to decrypt
//   (fails at AES-GCM because the data is garbage -> CryptoError).
// Mutant:   28 <= 28 -> true -> returns InvalidInput("encrypted chunk too
//   short: 28 bytes, minimum is 28"). DIFFERENT error type. KILLED.
// ---------------------------------------------------------------------------

/// Mutation kill: line 301 `<` vs `<=` — data exactly at MIN_ENCRYPTED_CHUNK_SIZE.
///
/// Constructs an EncryptedChunk of exactly 28 bytes (nonce + auth_tag, zero
/// ciphertext). This passes the size check in the original code but would be
/// rejected by the `<=` mutant.
///
/// The 28-byte chunk will fail AES-GCM decryption (garbage key/nonce) with
/// CryptoError, NOT InvalidInput. With the mutant, it would be rejected as
/// "too short" with InvalidInput before decryption is even attempted.
#[test]
fn test_mutation_gap5_min_encrypted_chunk_size_boundary() {
    let vault = create_vault_with_video_key();

    // Exactly MIN_ENCRYPTED_CHUNK_SIZE = 28 bytes of zeros.
    // This is: 12 bytes "nonce" + 16 bytes "auth_tag" + 0 bytes ciphertext.
    let exactly_min = EncryptedChunk {
        data: vec![0u8; 28],
    };
    assert_eq!(
        exactly_min.data.len(),
        28,
        "test setup: chunk must be exactly 28 bytes (MIN_ENCRYPTED_CHUNK_SIZE)"
    );

    let result = chunk::decrypt_chunk(&vault, "gap5-test-video", 0, &exactly_min);

    // Must be an error (garbage data can't decrypt), but NOT the "too short" error.
    assert!(
        result.is_err(),
        "28-byte garbage chunk must fail decryption"
    );

    match &result.unwrap_err() {
        WitnessError::CryptoError => {
            // CORRECT: The size check passed (28 is not < 28), and AES-GCM
            // decryption failed because the data is garbage. This is the expected
            // behavior with the original code.
        }
        WitnessError::InvalidInput(msg) if msg.contains("too short") => {
            panic!(
                "MUTATION DETECTED: Got InvalidInput('too short') for a 28-byte chunk. \
                 The original code uses `<` (28 < 28 = false, passes). \
                 The `<=` mutant uses `<=` (28 <= 28 = true, rejects). \
                 Got: {msg}"
            );
        }
        other => panic!("Expected CryptoError (AES-GCM failure on garbage data), got: {other:?}"),
    }

    // Also verify that 27 bytes (one below minimum) DOES get the "too short" error,
    // confirming the boundary is correct.
    let below_min = EncryptedChunk {
        data: vec![0u8; 27],
    };
    let below_result = chunk::decrypt_chunk(&vault, "gap5-test-video", 0, &below_min);
    assert!(below_result.is_err(), "27-byte chunk must fail");
    match &below_result.unwrap_err() {
        WitnessError::InvalidInput(msg) => {
            assert!(
                msg.contains("too short"),
                "27-byte chunk must be rejected as 'too short', got: {msg}"
            );
        }
        other => panic!("Expected InvalidInput('too short') for 27-byte chunk, got: {other:?}"),
    }
}
