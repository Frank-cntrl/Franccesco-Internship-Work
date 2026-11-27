#!/usr/bin/env bash
# Witness Crypto Core — Fuzz Setup for Dedicated Machine
#
# Run this on a fresh machine (Linux or macOS) to set up continuous fuzzing.
# Tested on: Ubuntu 22.04+ / Fedora 38+ / macOS 13+
#
# Hardware: AMD 3700X (8c/16t), 32GB RAM, or similar.
# Each fuzz target uses ~500MB RAM. 14 targets = ~7GB total.
#
# Usage:
#   chmod +x scripts/fuzz-setup.sh
#   ./scripts/fuzz-setup.sh          # Install deps + build
#   ./scripts/fuzz-run-all.sh        # Start all 11 targets (24h default)
#   ./scripts/fuzz-status.sh         # Check progress
#
set -euo pipefail

echo "=== Step 1: Verify Rust toolchain ==="
if ! command -v rustup &>/dev/null; then
    echo "Installing Rust..."
    curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
    source "$HOME/.cargo/env"
fi

echo "Installing nightly toolchain (required for cargo-fuzz)..."
rustup install nightly
rustup +nightly component add llvm-tools-preview

echo "=== Step 2: Install cargo-fuzz ==="
if ! cargo fuzz --version &>/dev/null 2>&1; then
    cargo install cargo-fuzz
fi
echo "cargo-fuzz $(cargo fuzz --version)"

echo "=== Step 3: Build all fuzz targets ==="
cd "$(git rev-parse --show-toplevel)/rust/witness-core/fuzz"
cargo +nightly fuzz build

echo ""
echo "=== Setup complete ==="
echo "Fuzz targets built:"
cargo +nightly fuzz list
echo ""
echo "Next: run ./scripts/fuzz-run-all.sh to start fuzzing"
