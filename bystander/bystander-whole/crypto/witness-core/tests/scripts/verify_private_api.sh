#!/usr/bin/env bash
# verify_private_api.sh -- Negative boundary tests for task 1.7.
#
# Verifies that internal (pub(crate)) functions are NOT accessible from
# external code. Each test writes a small Rust program that attempts to
# call an internal function and verifies that compilation FAILS.
#
# These are the D5/D24 security invariants: raw key material must NEVER
# cross the FFI boundary. The pub(crate) visibility is the enforcement
# mechanism.
#
# Usage:
#   ./tests/scripts/verify_private_api.sh
#
# Exit codes:
#   0 = All internal functions are correctly inaccessible (good)
#   1 = One or more internal functions are accessible from outside the crate (bad)
#
# Expected behavior: ALL compilation attempts should FAIL.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CRATE_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
TEMP_DIR=$(mktemp -d)

# Cleanup on exit
trap 'rm -rf "$TEMP_DIR"' EXIT

PASS=0
FAIL=0
TOTAL=0

# Test function: write a Rust file, try to compile it, expect FAILURE.
# Arguments:
#   $1 = test name
#   $2 = Rust source code that should NOT compile
expect_compile_failure() {
    local test_name="$1"
    local source="$2"
    TOTAL=$((TOTAL + 1))

    local test_dir="$TEMP_DIR/$test_name"
    mkdir -p "$test_dir/src"

    # Write Cargo.toml for the test crate
    cat > "$test_dir/Cargo.toml" <<CARGO_EOF
[package]
name = "boundary-test-$test_name"
version = "0.1.0"
edition = "2024"

[dependencies]
witness-core = { path = "$CRATE_DIR" }
CARGO_EOF

    # Write the test source
    echo "$source" > "$test_dir/src/main.rs"

    # Try to compile -- we EXPECT this to fail
    if cargo build --manifest-path "$test_dir/Cargo.toml" 2>/dev/null; then
        echo "  FAIL: $test_name -- compiled successfully (should have failed)"
        FAIL=$((FAIL + 1))
    else
        echo "  PASS: $test_name -- correctly refused to compile"
        PASS=$((PASS + 1))
    fi
}

echo "===== Negative Boundary Tests: verify_private_api.sh ====="
echo ""
echo "Testing that internal (pub(crate)) functions are NOT accessible"
echo "from external code (D5/D24 enforcement)."
echo ""

# ---------------------------------------------------------------
# Test 1: vault.video_key_bytes() should be pub(crate)
# ---------------------------------------------------------------
expect_compile_failure "video_key_bytes" '
use witness_core::vault::CryptoVault;

fn main() {
    let vault = CryptoVault::new();
    // This should NOT compile: video_key_bytes is pub(crate)
    let _ = vault.video_key_bytes();
}
'

# ---------------------------------------------------------------
# Test 2: vault.x25519_keypair() should be pub(crate)
# ---------------------------------------------------------------
expect_compile_failure "x25519_keypair" '
use witness_core::vault::CryptoVault;

fn main() {
    let vault = CryptoVault::new();
    // This should NOT compile: x25519_keypair is pub(crate)
    let _ = vault.x25519_keypair();
}
'

# ---------------------------------------------------------------
# Test 3: vault.load_video_key_raw() should be pub(crate)
# ---------------------------------------------------------------
expect_compile_failure "load_video_key_raw" '
use witness_core::vault::CryptoVault;

fn main() {
    let mut vault = CryptoVault::new();
    // This should NOT compile: load_video_key_raw is pub(crate)
    vault.load_video_key_raw([0u8; 32]);
}
'

# ---------------------------------------------------------------
# Test 4: recovery::unwrap_with_recovery_code should be pub(crate) or private
#
# SPEC AMBIGUITY: This function is currently pub fn. The task description
# says it should be pub(crate) or private. If the SWE agent decides to
# keep it pub (because platforms need raw byte unwrap), this test should
# be updated to expect_compile_success and the function should be added
# to the UDL. Until then, this test documents the expectation.
# ---------------------------------------------------------------
expect_compile_failure "unwrap_with_recovery_code" '
use witness_core::recovery;

fn main() {
    // This should NOT compile if unwrap_with_recovery_code is pub(crate)
    let _ = recovery::unwrap_with_recovery_code(vec![0u8; 60], "code");
}
'

echo ""
echo "===== Results ====="
echo "Total: $TOTAL"
echo "Pass:  $PASS"
echo "Fail:  $FAIL"
echo ""

if [ "$FAIL" -gt 0 ]; then
    echo "RESULT: FAILED -- $FAIL internal function(s) are accessible from external code."
    echo ""
    echo "This means raw key material may cross the FFI boundary (D5/D24 violation)."
    echo "The SWE agent must change the listed functions to pub(crate) or private."
    exit 1
else
    echo "RESULT: PASSED -- All internal functions are correctly inaccessible."
    exit 0
fi
