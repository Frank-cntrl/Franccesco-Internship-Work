//! Fuzz target: ProvenanceData JSON serialization/deserialization.
//!
//! Feeds arbitrary bytes as JSON to ProvenanceData::from_json_bytes, and
//! tests round-trip through to_json_bytes → from_json_bytes. The functions
//! must never panic on any input.

#![no_main]

use libfuzzer_sys::fuzz_target;
use witness_core::chunk::ProvenanceData;

fuzz_target!(|data: &[u8]| {
    // Parse arbitrary bytes as provenance JSON — must never panic
    if let Ok(parsed) = ProvenanceData::from_json_bytes(data) {
        // If parsing succeeded, round-trip must also succeed
        let serialized = parsed.to_json_bytes().expect("serialization must succeed");
        let reparsed =
            ProvenanceData::from_json_bytes(&serialized).expect("round-trip must succeed");
        assert_eq!(parsed.session_id, reparsed.session_id);
        assert_eq!(parsed.chunk_index, reparsed.chunk_index);
        assert_eq!(parsed.gps_lat, reparsed.gps_lat);
        assert_eq!(parsed.gps_lon, reparsed.gps_lon);
    }
});
