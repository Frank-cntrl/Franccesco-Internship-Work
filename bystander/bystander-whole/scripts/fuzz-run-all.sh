#!/usr/bin/env bash
# Witness Crypto Core — Run All Fuzz Targets
#
# Launches all 14 fuzz targets in parallel. Each runs for the specified
# duration (default: 24 hours). Logs to /tmp/fuzz_*.log. Crash artifacts
# saved to rust/witness-core/fuzz/artifacts/<target>/.
#
# Usage:
#   ./scripts/fuzz-run-all.sh              # 24 hours (default)
#   ./scripts/fuzz-run-all.sh 86400        # 24 hours (explicit)
#   ./scripts/fuzz-run-all.sh 604800       # 7 days
#   ./scripts/fuzz-run-all.sh 0            # Run forever (until killed)
#
set -euo pipefail

DURATION="${1:-86400}"
FUZZ_DIR="$(git rev-parse --show-toplevel)/rust/witness-core/fuzz"
LOG_DIR="/tmp"

cd "$FUZZ_DIR"

TARGETS=(
    fuzz_decrypt_chunk
    fuzz_validate_recovery_code
    fuzz_unwrap_contact_video_key
    fuzz_parse_plaintext
    fuzz_encrypt_chunk
    fuzz_compose_plaintext
    fuzz_recovery_roundtrip
    fuzz_wrap_contact_video_key
    fuzz_vault_cache_roundtrip
    fuzz_signing_roundtrip
    fuzz_provenance_json
    fuzz_derive_inbox_keypair
    fuzz_encrypt_decrypt_roundtrip
    fuzz_sharing_roundtrip
)

echo "Starting ${#TARGETS[@]} fuzz targets for ${DURATION}s each..."
echo "Logs: ${LOG_DIR}/fuzz_*.log"
echo "Crash artifacts: ${FUZZ_DIR}/artifacts/"
echo ""

PIDS=()
for target in "${TARGETS[@]}"; do
    if [ "$DURATION" -eq 0 ] 2>/dev/null; then
        # Run forever — no time limit
        cargo +nightly fuzz run "$target" > "${LOG_DIR}/${target}.log" 2>&1 &
    else
        cargo +nightly fuzz run "$target" -- -max_total_time="$DURATION" > "${LOG_DIR}/${target}.log" 2>&1 &
    fi
    PIDS+=($!)
    echo "  Started ${target} (PID $!)"
done

echo ""
echo "All ${#TARGETS[@]} targets launched."
echo ""
echo "Monitor:  ./scripts/fuzz-status.sh"
echo "Stop all: kill ${PIDS[*]}"
echo ""

# Save PIDs for status script
echo "${PIDS[*]}" > "${LOG_DIR}/fuzz_pids.txt"
echo "PIDs saved to ${LOG_DIR}/fuzz_pids.txt"
