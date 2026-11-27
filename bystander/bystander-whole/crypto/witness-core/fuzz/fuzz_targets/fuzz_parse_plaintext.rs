//! Fuzz target: parse_plaintext with arbitrary bytes.
//!
//! The existing decrypt_chunk fuzz target feeds random bytes through AES-GCM
//! decryption, which means the fuzzer almost never reaches parse_plaintext
//! (random bytes fail GCM authentication). This target calls parse_plaintext
//! DIRECTLY with arbitrary bytes, exercising all length checks, version
//! validation, and u32 length field parsing without a crypto gate.
//!
//! The function must never panic on any input — only return clean Err variants
//! or a valid PlaintextParts. In particular, malicious u32::MAX length fields
//! must not cause OOM or index-out-of-bounds panics.

#![no_main]

use libfuzzer_sys::fuzz_target;

fuzz_target!(|data: &[u8]| {
    // Call parse_plaintext directly — should never panic on any input
    let _ = witness_core::chunk::parse_plaintext(data);
});
