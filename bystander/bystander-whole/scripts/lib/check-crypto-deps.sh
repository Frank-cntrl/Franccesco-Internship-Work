#!/bin/bash
set -euo pipefail

# Verify all direct dependencies of the Rust workspace are on the approved allowlist.
# Unlisted dependencies fail the build — adding a new crate requires updating the
# protected allowlist (which requires the team approval via guard-files hook).

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/infra-check.sh"

PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
ALLOWLIST="$PROJECT_ROOT/scripts/crypto-allowlist.txt"
RUST_MANIFEST="$PROJECT_ROOT/rust/Cargo.toml"

check_file_exists "$ALLOWLIST" "crypto dependency allowlist"
require_tool "cargo" "Install Rust: https://rustup.rs"
require_tool "jq" "brew install jq"

# Extract direct dependency names from workspace metadata (no transitive deps)
DEPS=$(cargo metadata --manifest-path "$RUST_MANIFEST" --format-version 1 --no-deps 2>/dev/null \
  | jq -r '.packages[].dependencies[].name' \
  | sort -u)

# Load allowlist (strip comments and blank lines)
ALLOWED=$(grep -v '^#' "$ALLOWLIST" | grep -v '^$' | sort -u)

# Find any deps not in allowlist
FAIL=false
while IFS= read -r dep; do
  if [ -z "$dep" ]; then
    continue
  fi
  if ! echo "$ALLOWED" | grep -qx "$dep"; then
    if [ "$FAIL" = false ]; then
      echo "FAIL: Unlisted dependencies found in Rust workspace:"
      FAIL=true
    fi
    echo "  - $dep"
  fi
done <<< "$DEPS"

if [ "$FAIL" = true ]; then
  echo ""
  echo "Add to scripts/crypto-allowlist.txt (requires the team approval — file is protected)."
  exit 1
fi

echo "check-crypto-deps: PASS"
