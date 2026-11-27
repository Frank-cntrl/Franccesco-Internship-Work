#!/usr/bin/env bash
# verify_bindings.sh -- Binding generation tests for task 1.7.
#
# Verifies that UniFFI generates Kotlin and Swift bindings from the .udl file,
# and that those bindings contain the expected public types while excluding
# internal types.
#
# This script is the RED test for task 1.7: it will FAIL until the SWE agent
# fills in the UDL file and sets up the binding generation pipeline.
#
# Prerequisites:
#   - The crate must build successfully (cargo build)
#   - A uniffi-bindgen binary must be available (either installed or built as
#     part of the project). The SWE agent decides how to provide this.
#
# Usage:
#   ./tests/scripts/verify_bindings.sh
#
# Exit codes:
#   0 = Bindings generated and contain all expected types, no internal types
#   1 = Binding generation failed, or types are missing/leaked

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CRATE_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
WORKSPACE_DIR="$(cd "$CRATE_DIR/.." && pwd)"
UDL_FILE="$CRATE_DIR/uniffi/witness_core.udl"
TEMP_DIR=$(mktemp -d)

# Cleanup on exit
trap 'rm -rf "$TEMP_DIR"' EXIT

PASS=0
FAIL=0
TOTAL=0

pass() {
    local test_name="$1"
    echo "  PASS: $test_name"
    PASS=$((PASS + 1))
    TOTAL=$((TOTAL + 1))
}

fail() {
    local test_name="$1"
    local detail="${2:-}"
    echo "  FAIL: $test_name${detail:+ -- $detail}"
    FAIL=$((FAIL + 1))
    TOTAL=$((TOTAL + 1))
}

echo "===== Binding Generation Tests: verify_bindings.sh ====="
echo ""

# ---------------------------------------------------------------
# Step 0: Build the library (required for binding generation)
# ---------------------------------------------------------------
echo "Building witness-core..."
if ! cargo build --manifest-path "$WORKSPACE_DIR/Cargo.toml" 2>"$TEMP_DIR/build_stderr.txt"; then
    echo "  FATAL: cargo build failed. Cannot generate bindings."
    cat "$TEMP_DIR/build_stderr.txt"
    exit 1
fi
echo "  Build succeeded."
echo ""

# ---------------------------------------------------------------
# Step 1: Locate the uniffi-bindgen binary
#
# The SWE agent must provide one of:
#   a) A uniffi-bindgen binary built as part of the project
#   b) A cargo run target (e.g., cargo run --bin uniffi-bindgen)
#
# We try several paths in order of preference.
# ---------------------------------------------------------------
echo "Locating uniffi-bindgen..."

BINDGEN_CMD=""

# Option A: Project-local binary
if [ -x "$WORKSPACE_DIR/target/debug/uniffi-bindgen" ]; then
    BINDGEN_CMD="$WORKSPACE_DIR/target/debug/uniffi-bindgen"
    echo "  Found: $BINDGEN_CMD"
fi

# Option B: Cargo workspace binary
if [ -z "$BINDGEN_CMD" ]; then
    if cargo build --manifest-path "$WORKSPACE_DIR/Cargo.toml" --bin uniffi-bindgen 2>/dev/null; then
        BINDGEN_CMD="$WORKSPACE_DIR/target/debug/uniffi-bindgen"
        echo "  Built from workspace: $BINDGEN_CMD"
    fi
fi

# Option C: System-installed uniffi-bindgen
if [ -z "$BINDGEN_CMD" ] && command -v uniffi-bindgen &>/dev/null; then
    BINDGEN_CMD="uniffi-bindgen"
    echo "  Found in PATH: $(which uniffi-bindgen)"
fi

if [ -z "$BINDGEN_CMD" ]; then
    echo ""
    echo "  FATAL: uniffi-bindgen not found."
    echo "  The SWE agent must provide a uniffi-bindgen binary as part of task 1.7."
    echo "  Typical approach: add a [[bin]] target to the workspace that calls"
    echo "  uniffi::uniffi_bindgen_main(), or add a uniffi-bindgen crate to the workspace."
    echo ""
    echo "  All binding generation tests will FAIL."
    FAIL=0
    TOTAL=0

    # Still run the checks so the failure count is clear
    fail "uniffi-bindgen available" "binary not found"
    fail "Kotlin bindings generated" "no bindgen"
    fail "Swift bindings generated" "no bindgen"
    fail "Kotlin contains CryptoVault" "no bindings"
    fail "Kotlin contains WitnessError" "no bindings"
    fail "Kotlin contains SigningAlgorithm" "no bindings"
    fail "Kotlin contains DecryptedChunk" "no bindings"
    fail "Kotlin contains CacheBundle" "no bindings"
    fail "Kotlin excludes video_key_bytes" "no bindings"
    fail "Kotlin excludes x25519_keypair" "no bindings"
    fail "Kotlin excludes load_video_key_raw" "no bindings"
    fail "Kotlin excludes unwrap_with_recovery_code" "no bindings"
    fail "Swift contains CryptoVault" "no bindings"
    fail "Swift contains WitnessError" "no bindings"
    fail "Swift contains SigningAlgorithm" "no bindings"
    fail "Swift excludes video_key_bytes" "no bindings"
    fail "Swift excludes x25519_keypair" "no bindings"
    fail "Swift excludes load_video_key_raw" "no bindings"

    echo ""
    echo "===== Results ====="
    echo "Total: $TOTAL"
    echo "Pass:  $PASS"
    echo "Fail:  $FAIL"
    echo ""
    echo "RESULT: FAILED -- uniffi-bindgen not available."
    exit 1
fi

pass "uniffi-bindgen available"
echo ""

# uniffi-bindgen generate --library internally runs cargo metadata,
# which requires Cargo.toml in the working directory.
cd "$WORKSPACE_DIR"

# ---------------------------------------------------------------
# Step 2: Generate Kotlin bindings
# ---------------------------------------------------------------
echo "Generating Kotlin bindings..."

KOTLIN_OUT="$TEMP_DIR/kotlin"
mkdir -p "$KOTLIN_OUT"

LIBRARY_PATH="$WORKSPACE_DIR/target/debug/libwitness_core.dylib"
# On Linux, the extension would be .so
if [ ! -f "$LIBRARY_PATH" ]; then
    LIBRARY_PATH="$WORKSPACE_DIR/target/debug/libwitness_core.so"
fi

if $BINDGEN_CMD generate --library "$LIBRARY_PATH" --language kotlin --out-dir "$KOTLIN_OUT" 2>"$TEMP_DIR/kotlin_stderr.txt"; then
    pass "Kotlin bindings generated"
else
    fail "Kotlin bindings generated" "$(cat "$TEMP_DIR/kotlin_stderr.txt")"
fi

# ---------------------------------------------------------------
# Step 3: Generate Swift bindings
# ---------------------------------------------------------------
echo "Generating Swift bindings..."

SWIFT_OUT="$TEMP_DIR/swift"
mkdir -p "$SWIFT_OUT"

if $BINDGEN_CMD generate --library "$LIBRARY_PATH" --language swift --out-dir "$SWIFT_OUT" 2>"$TEMP_DIR/swift_stderr.txt"; then
    pass "Swift bindings generated"
else
    fail "Swift bindings generated" "$(cat "$TEMP_DIR/swift_stderr.txt")"
fi

echo ""

# ---------------------------------------------------------------
# Step 4: Check Kotlin bindings for expected types
# ---------------------------------------------------------------
echo "Checking Kotlin binding contents..."

# Find the generated Kotlin file
KOTLIN_FILE=$(find "$KOTLIN_OUT" -name "*.kt" | head -1)

if [ -z "$KOTLIN_FILE" ]; then
    fail "Kotlin file exists" "no .kt file found in $KOTLIN_OUT"
else
    echo "  Kotlin file: $KOTLIN_FILE"

    # Expected public types that MUST be in the Kotlin bindings
    EXPECTED_KOTLIN_TYPES=(
        "CryptoVault"
        "WitnessError"
        "SigningAlgorithm"
        "DecryptedChunk"
        "CacheBundle"
    )

    for type_name in "${EXPECTED_KOTLIN_TYPES[@]}"; do
        if grep -q "$type_name" "$KOTLIN_FILE"; then
            pass "Kotlin contains $type_name"
        else
            fail "Kotlin contains $type_name" "type not found in generated Kotlin bindings"
        fi
    done

    # Expected public functions that MUST be in the Kotlin bindings
    # (method names are converted to camelCase by UniFFI for Kotlin)
    EXPECTED_KOTLIN_FUNCTIONS=(
        "initializeFromRecovery"
        "initializeFromCache"
        "generateVideoKey"
        "loadVideoKey"
        "deriveChunkKey"
        "generateX25519Keypair"
        "generateSigningKeypair"
    )

    for func_name in "${EXPECTED_KOTLIN_FUNCTIONS[@]}"; do
        if grep -q "$func_name" "$KOTLIN_FILE"; then
            pass "Kotlin contains function $func_name"
        else
            fail "Kotlin contains function $func_name" "function not found in generated Kotlin bindings"
        fi
    done

    # Internal types that MUST NOT be in the Kotlin bindings (D5/D24)
    # Checks use camelCase — the public API surface that callers actually invoke.
    # Snake_case appears in UniFFI scaffolding (e.g., uniffi_witness_core_fn_func_generate_x25519_keypair)
    # but those are internal FFI plumbing, not user-callable functions.
    EXCLUDED_KOTLIN_NAMES=(
        "videoKeyBytes"
        "loadVideoKeyRaw"
        "unwrapWithRecoveryCode"
    )

    for internal_name in "${EXCLUDED_KOTLIN_NAMES[@]}"; do
        if grep -q "$internal_name" "$KOTLIN_FILE"; then
            fail "Kotlin excludes $internal_name" "internal function found in generated Kotlin bindings (D5/D24 violation)"
        else
            pass "Kotlin excludes $internal_name"
        fi
    done

    # Special case: x25519Keypair must not appear as a standalone function.
    # generateX25519Keypair and deriveInboxX25519Keypair are legitimate public wrappers.
    # We check that lowercase "x25519Keypair" doesn't appear (UniFFI public functions use uppercase X after prefix).
    if grep -q "x25519Keypair" "$KOTLIN_FILE"; then
        fail "Kotlin excludes x25519Keypair" "internal function found in generated Kotlin bindings (D5/D24 violation)"
    else
        pass "Kotlin excludes x25519Keypair"
    fi
fi

echo ""

# ---------------------------------------------------------------
# Step 5: Check Swift bindings for expected types
# ---------------------------------------------------------------
echo "Checking Swift binding contents..."

SWIFT_FILE=$(find "$SWIFT_OUT" -name "*.swift" | head -1)

if [ -z "$SWIFT_FILE" ]; then
    fail "Swift file exists" "no .swift file found in $SWIFT_OUT"
else
    echo "  Swift file: $SWIFT_FILE"

    # Expected public types that MUST be in the Swift bindings
    EXPECTED_SWIFT_TYPES=(
        "CryptoVault"
        "WitnessError"
        "SigningAlgorithm"
        "DecryptedChunk"
        "CacheBundle"
    )

    for type_name in "${EXPECTED_SWIFT_TYPES[@]}"; do
        if grep -q "$type_name" "$SWIFT_FILE"; then
            pass "Swift contains $type_name"
        else
            fail "Swift contains $type_name" "type not found in generated Swift bindings"
        fi
    done

    # Expected public functions (Swift uses camelCase too)
    EXPECTED_SWIFT_FUNCTIONS=(
        "initializeFromRecovery"
        "initializeFromCache"
        "generateVideoKey"
        "loadVideoKey"
        "deriveChunkKey"
        "generateX25519Keypair"
        "generateSigningKeypair"
    )

    for func_name in "${EXPECTED_SWIFT_FUNCTIONS[@]}"; do
        if grep -q "$func_name" "$SWIFT_FILE"; then
            pass "Swift contains function $func_name"
        else
            fail "Swift contains function $func_name" "function not found in generated Swift bindings"
        fi
    done

    # Internal types that MUST NOT be in the Swift bindings (D5/D24)
    # Same rationale as Kotlin: camelCase checks for the public API surface.
    EXCLUDED_SWIFT_NAMES=(
        "videoKeyBytes"
        "loadVideoKeyRaw"
        "unwrapWithRecoveryCode"
    )

    for internal_name in "${EXCLUDED_SWIFT_NAMES[@]}"; do
        if grep -q "$internal_name" "$SWIFT_FILE"; then
            fail "Swift excludes $internal_name" "internal function found in generated Swift bindings (D5/D24 violation)"
        else
            pass "Swift excludes $internal_name"
        fi
    done

    # Special case: x25519Keypair must not appear as a standalone function.
    if grep -q "x25519Keypair" "$SWIFT_FILE"; then
        fail "Swift excludes x25519Keypair" "internal function found in generated Swift bindings (D5/D24 violation)"
    else
        pass "Swift excludes x25519Keypair"
    fi
fi

echo ""

# ---------------------------------------------------------------
# Results
# ---------------------------------------------------------------
echo "===== Results ====="
echo "Total: $TOTAL"
echo "Pass:  $PASS"
echo "Fail:  $FAIL"
echo ""

if [ "$FAIL" -gt 0 ]; then
    echo "RESULT: FAILED -- $FAIL check(s) did not pass."
    echo ""
    echo "The SWE agent must:"
    echo "  1. Define the UDL file with all public types and functions"
    echo "  2. Set up uniffi-bindgen to generate Kotlin and Swift bindings"
    echo "  3. Ensure internal types do NOT appear in generated bindings"
    exit 1
else
    echo "RESULT: PASSED -- All binding generation checks pass."
    exit 0
fi
