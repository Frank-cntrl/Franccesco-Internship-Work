#!/bin/bash
set -euo pipefail

# Phase-boundary QA gate — slow checks that run before PR creation.
# NOT called by verify.sh (which runs per-commit).
# Called by /iterative:implementation-wrapup before creating a PR.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/lib/infra-check.sh"

PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
RUST_MANIFEST="$PROJECT_ROOT/rust/Cargo.toml"
FUZZ_DIR="$PROJECT_ROOT/rust/witness-core/fuzz"

echo "=== QA Gate: Phase-boundary checks ==="
echo "Project root: $PROJECT_ROOT"
echo ""

GATE_PASS=true

# --- Mutation Testing ---
echo "=== Mutation Testing ==="
if require_tool "cargo-mutants" "cargo install cargo-mutants"; then
  echo "Running cargo mutants (timeout 120s per mutant)..."
  # Exclude lib.rs FFI wrappers (thin forwarding, tested by platform integration tests)
  # and uniffi-bindgen (build tool, not runtime crypto code)
  MUTANTS_OUTPUT=$(cargo mutants --manifest-path "$RUST_MANIFEST" --timeout 120 \
    --exclude-re "lib\.rs" --exclude-re "uniffi-bindgen" 2>&1) || true
  echo "$MUTANTS_OUTPUT"

  # Extract kill rate from output
  KILLED=$(echo "$MUTANTS_OUTPUT" | grep -oP '\d+ killed' | grep -oP '\d+' || echo "0")
  TOTAL=$(echo "$MUTANTS_OUTPUT" | grep -oP '\d+ mutants tested' | grep -oP '\d+' || echo "0")

  if [ "$TOTAL" -gt 0 ]; then
    KILL_RATE=$((KILLED * 100 / TOTAL))
    echo "Mutation kill rate: ${KILL_RATE}% ($KILLED/$TOTAL)"
    if [ "$KILL_RATE" -lt 80 ]; then
      echo "FAIL: Mutation kill rate ${KILL_RATE}% is below 80% threshold."
      GATE_PASS=false
    else
      echo "Mutation testing: PASS (${KILL_RATE}%)"
    fi
  else
    echo "WARNING: No mutants tested. Check cargo-mutants output."
  fi
else
  echo "SKIPPED: cargo-mutants not installed."
  GATE_PASS=false
fi
echo ""

# --- Fuzz Stability ---
echo "=== Fuzz Stability (60s per target) ==="
if require_tool "cargo-fuzz" "cargo install cargo-fuzz"; then
  if [ -d "$FUZZ_DIR" ]; then
    FUZZ_TARGETS=$(cd "$FUZZ_DIR" && cargo +nightly fuzz list 2>/dev/null || true)
    if [ -n "$FUZZ_TARGETS" ]; then
      while IFS= read -r target; do
        echo "Fuzzing: $target (60s)..."
        if (cd "$FUZZ_DIR" && cargo +nightly fuzz run "$target" -- -max_total_time=60 2>&1); then
          echo "  $target: PASS (no crashes in 60s)"
        else
          echo "  $target: FAIL (crash detected)"
          GATE_PASS=false
        fi
      done <<< "$FUZZ_TARGETS"
    else
      echo "WARNING: No fuzz targets found in $FUZZ_DIR"
    fi
  else
    echo "WARNING: Fuzz directory not found at $FUZZ_DIR"
  fi
else
  echo "SKIPPED: cargo-fuzz not installed."
  GATE_PASS=false
fi
echo ""

# --- Coverage Report (informational only) ---
echo "=== Coverage Report (informational) ==="
if require_tool "cargo-llvm-cov" "cargo install cargo-llvm-cov"; then
  echo "Generating coverage summary..."
  cargo llvm-cov --manifest-path "$RUST_MANIFEST" --summary-only 2>&1 || true
else
  echo "SKIPPED: cargo-llvm-cov not installed."
fi
echo ""

# --- Final verdict ---
if [ "$GATE_PASS" = true ]; then
  touch /tmp/witness-qa-gate-passed
  echo "=== QA Gate: PASS ==="
else
  echo "=== QA Gate: FAIL ==="
  exit 1
fi
