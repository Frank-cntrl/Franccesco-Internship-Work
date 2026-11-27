#!/bin/bash
set -euo pipefail

# Belt-and-suspenders check: verify #![forbid(unsafe_code)] is present in lib.rs.
# The compiler enforces the attribute, but this catches if someone removes it.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/infra-check.sh"

PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
LIB_RS="$PROJECT_ROOT/rust/witness-core/src/lib.rs"

check_file_exists "$LIB_RS" "Rust crate lib.rs"

if ! grep -q '#!\[forbid(unsafe_code)\]' "$LIB_RS"; then
  echo "FAIL: #![forbid(unsafe_code)] not found in $LIB_RS"
  echo "This attribute must be present to prevent unsafe code in the crypto core."
  exit 1
fi

echo "check-forbid-unsafe: PASS"
