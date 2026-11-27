#!/usr/bin/env bash
# Witness Crypto Core — Fuzz Status Check
#
# Shows current status of all fuzz targets: running/done, iterations,
# coverage, and any crash artifacts.
#
# Usage:
#   ./scripts/fuzz-status.sh           # Summary
#   ./scripts/fuzz-status.sh -v        # Verbose (last 5 log lines per target)
#
set -euo pipefail

VERBOSE="${1:-}"
FUZZ_DIR="$(git rev-parse --show-toplevel)/rust/witness-core/fuzz"
LOG_DIR="/tmp"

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

RUNNING=0
DONE=0
CRASHES=0

echo "=== Fuzz Status ==="
echo ""

for target in "${TARGETS[@]}"; do
    LOG="${LOG_DIR}/${target}.log"
    if [ ! -f "$LOG" ]; then
        echo "  ${target}: NO LOG (not started)"
        continue
    fi

    # Check if done
    if grep -q '^Done ' "$LOG" 2>/dev/null; then
        RUNS=$(grep '^Done ' "$LOG" | tail -1 | awk '{print $2}')
        TIME=$(grep '^Done ' "$LOG" | tail -1 | awk '{print $5}')
        echo "  ${target}: DONE — ${RUNS} runs in ${TIME}s"
        DONE=$((DONE + 1))
    elif pgrep -f "fuzz_targets/${target}" >/dev/null 2>&1; then
        LAST=$(grep -E '(pulse|NEW|REDUCE|INITED)' "$LOG" 2>/dev/null | tail -1)
        echo "  ${target}: RUNNING — ${LAST}"
        RUNNING=$((RUNNING + 1))
    else
        echo "  ${target}: STOPPED (check log for errors)"
    fi

    # Check for crash artifacts
    ARTIFACT_DIR="${FUZZ_DIR}/artifacts/${target}"
    if [ -d "$ARTIFACT_DIR" ]; then
        ARTIFACT_COUNT=$(find "$ARTIFACT_DIR" -type f 2>/dev/null | wc -l | tr -d ' ')
        if [ "$ARTIFACT_COUNT" -gt 0 ]; then
            echo "    *** ${ARTIFACT_COUNT} CRASH ARTIFACT(S) ***"
            CRASHES=$((CRASHES + ARTIFACT_COUNT))
        fi
    fi

    if [ "$VERBOSE" = "-v" ]; then
        echo "    --- last 3 lines ---"
        tail -3 "$LOG" 2>/dev/null | sed 's/^/    /'
        echo ""
    fi
done

echo ""
echo "=== Summary ==="
echo "  Running: ${RUNNING}"
echo "  Done:    ${DONE}"
echo "  Crashes: ${CRASHES}"

if [ "$CRASHES" -gt 0 ]; then
    echo ""
    echo "*** CRASHES FOUND — investigate artifacts in ${FUZZ_DIR}/artifacts/ ***"
    exit 1
fi
