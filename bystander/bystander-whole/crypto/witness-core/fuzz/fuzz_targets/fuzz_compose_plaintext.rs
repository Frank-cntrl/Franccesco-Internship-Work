//! Fuzz target: compose_plaintext with arbitrary signature, JSON, and video bytes.
//!
//! Exercises the wire format construction: version(1) || sig_len(4) || sig ||
//! json_len(4) || json || video. Tests that u32 length fields are correctly
//! written and that no combination of input sizes causes a panic or overflow.

#![no_main]

use libfuzzer_sys::fuzz_target;
use witness_core::chunk::{compose_plaintext, parse_plaintext};

fuzz_target!(|data: &[u8]| {
    if data.len() < 3 {
        return;
    }

    // Use first two bytes as split points to divide input into 3 parts
    let split1 = (data[0] as usize) % data.len().max(1);
    let split2 = split1 + (data[1] as usize) % (data.len() - split1).max(1);

    let signature = &data[2..2 + split1.min(data.len() - 2)];
    let json = &data[2 + split1.min(data.len() - 2)..2 + split2.min(data.len() - 2)];
    let video = &data[2 + split2.min(data.len() - 2)..];

    // compose_plaintext must never panic
    if let Ok(composed) = compose_plaintext(signature, json, video) {
        // If composition succeeded, parsing must also succeed (round-trip)
        let parsed = parse_plaintext(&composed).expect("round-trip must succeed");
        assert_eq!(parsed.signature, signature);
        assert_eq!(parsed.provenance_json, json);
        assert_eq!(parsed.video_bytes, video);
    }
});
