#!/bin/bash
# Overnight fuzz run — 2 targets at a time, 12 hours each, low priority.
# Scheduled to run at 8pm. Logs to rust/witness-core/fuzz/fuzz-overnight.log

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
FUZZ_DIR="$PROJECT_ROOT/rust/witness-core/fuzz"
LOG="$FUZZ_DIR/fuzz-overnight.log"

echo "=== Overnight fuzz started: $(date) ===" | tee "$LOG"
echo "Running 2 targets in parallel, 12 hours each, nice -n 19" | tee -a "$LOG"

# Batch 1: parse_plaintext (highest value) + decrypt_chunk
echo "--- Batch 1: fuzz_parse_plaintext + fuzz_decrypt_chunk ---" | tee -a "$LOG"

nice -n 19 bash -c "cd '$FUZZ_DIR' && cargo +nightly fuzz run fuzz_parse_plaintext -- -max_total_time=43200 2>&1" >> "$LOG" 2>&1 &
PID1=$!

nice -n 19 bash -c "cd '$FUZZ_DIR' && cargo +nightly fuzz run fuzz_decrypt_chunk -- -max_total_time=43200 2>&1" >> "$LOG" 2>&1 &
PID2=$!

echo "Batch 1 PIDs: $PID1, $PID2" | tee -a "$LOG"
wait $PID1 $PID2
echo "Batch 1 complete: $(date)" | tee -a "$LOG"

# Batch 2: validate_recovery_code + unwrap_contact_video_key
echo "--- Batch 2: fuzz_validate_recovery_code + fuzz_unwrap_contact_video_key ---" | tee -a "$LOG"

nice -n 19 bash -c "cd '$FUZZ_DIR' && cargo +nightly fuzz run fuzz_validate_recovery_code -- -max_total_time=43200 2>&1" >> "$LOG" 2>&1 &
PID3=$!

nice -n 19 bash -c "cd '$FUZZ_DIR' && cargo +nightly fuzz run fuzz_unwrap_contact_video_key -- -max_total_time=43200 2>&1" >> "$LOG" 2>&1 &
PID4=$!

echo "Batch 2 PIDs: $PID3, $PID4" | tee -a "$LOG"
wait $PID3 $PID4
echo "Batch 2 complete: $(date)" | tee -a "$LOG"

echo "=== Overnight fuzz finished: $(date) ===" | tee -a "$LOG"
echo "Check results: $LOG"
echo "Check for crashes: ls $FUZZ_DIR/artifacts/*/"
