#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
RUST_MANIFEST="$PROJECT_ROOT/rust/Cargo.toml"

# Load shared infrastructure helpers
source "$SCRIPT_DIR/lib/infra-check.sh"

echo "=== Witness verify.sh ==="
echo "Project root: $PROJECT_ROOT"
echo ""

# --- Layer 1: Build ---
echo "=== Layer 1: Build ==="
cargo build --manifest-path "$RUST_MANIFEST"
# ./gradlew assembleDebug --no-daemon  (when Android project exists)
# xcodebuild build                     (when iOS project exists)
echo "Layer 1: PASS"
echo ""

# --- Layer 2: Static Analysis ---
echo "=== Layer 2: Static Analysis ==="
cargo clippy --manifest-path "$RUST_MANIFEST" -- -D warnings
cargo audit --file "$PROJECT_ROOT/rust/Cargo.lock"
cargo fmt --manifest-path "$RUST_MANIFEST" --all -- --check
# ./gradlew lint --no-daemon            (when Android project exists)
# swiftlint lint                        (when iOS project exists)
# cd witness-validation/backend && npm run lint && npm run typecheck  (when backend CI active)

# Crypto core safety checks
"$SCRIPT_DIR/lib/check-forbid-unsafe.sh"
"$SCRIPT_DIR/lib/check-crypto-deps.sh"

echo "Layer 2: PASS"
echo ""

# --- Layer 3: Unit Tests ---
echo "=== Layer 3: Unit Tests ==="
cargo test --manifest-path "$RUST_MANIFEST"
# ./gradlew testDebugUnitTest --no-daemon  (when Android project exists)
# xcodebuild test                          (when iOS project exists)
# cd witness-validation/backend && npm test (when backend CI active)
echo "Layer 3: PASS"
echo ""

# --- Layer 4: Invariant Tests ---
echo "=== Layer 4: Invariant Tests ==="
cargo test --manifest-path "$RUST_MANIFEST" invariant 2>&1
echo "Layer 4: PASS"
echo ""

# --- Layer 5: Property Tests ---
# echo "=== Layer 5: Property Tests ==="
# cargo test --manifest-path "$RUST_MANIFEST" proptest  (runs separately, slower)
# cargo fuzz                                             (runs separately, not in every verify pass)

# --- Layer 6: Integration Tests ---
# echo "=== Layer 6: Integration Tests ==="
# Cross-platform test vectors
# FFI boundary tests
# API contract tests

echo "=== All layers passed ==="
