#!/bin/bash
# build-xcframework.sh — Cross-compile witness-core for iOS and create xcframework
#
# Pattern from iOS platform spike (task 0.2b). Produces:
#   - witness_coreFFI.xcframework (containing static libraries for device + simulator)
#   - witness_core.swift (UniFFI-generated Swift bindings)
#
# CRITICAL: Framework bundle name MUST match the module name in the modulemap.
# UniFFI generates module name "witness_coreFFI", so the framework bundle is
# "witness_coreFFI.framework" (not "WitnessCoreFFI.framework"). The modulemap
# must use "framework module" not "module" (spike finding from 0.2b).
#
# Requirements:
#   - Rust toolchain with aarch64-apple-ios and aarch64-apple-ios-sim targets
#   - Xcode command line tools
#
# Usage:
#   ./build-xcframework.sh           # Build release
#   ./build-xcframework.sh debug     # Build debug (faster, for development)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
IOS_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
PROJECT_ROOT="$(cd "${IOS_DIR}/../.." && pwd)"
RUST_DIR="${PROJECT_ROOT}/rust"
MANIFEST="${RUST_DIR}/Cargo.toml"

# Framework and module name — MUST match UniFFI-generated module name
FFI_MODULE="witness_coreFFI"

# Output directories
BUILD_DIR="${IOS_DIR}/build"
FRAMEWORK_DIR="${BUILD_DIR}/${FFI_MODULE}.xcframework"
BINDINGS_DIR="${IOS_DIR}/Witness/Generated"

# Build profile
PROFILE="${1:-release}"
if [ "$PROFILE" = "debug" ]; then
    CARGO_PROFILE=""
    TARGET_SUBDIR="debug"
else
    CARGO_PROFILE="--release"
    TARGET_SUBDIR="release"
fi

echo "=== Building witness-core xcframework (${PROFILE}) ==="

# Step 1: Cross-compile Rust for iOS targets
echo "--- Step 1: Cross-compiling Rust ---"

echo "  Building for aarch64-apple-ios (device)..."
cargo build --manifest-path "${MANIFEST}" -p witness-core \
    --target aarch64-apple-ios ${CARGO_PROFILE}

echo "  Building for aarch64-apple-ios-sim (simulator)..."
cargo build --manifest-path "${MANIFEST}" -p witness-core \
    --target aarch64-apple-ios-sim ${CARGO_PROFILE}

# Step 2: Generate Swift bindings from the host .dylib
echo "--- Step 2: Generating Swift bindings ---"

# Build host library for bindgen (not cross-compiled)
echo "  Building host library for bindgen..."
cargo build --manifest-path "${MANIFEST}" -p witness-core ${CARGO_PROFILE}

HOST_LIB="${RUST_DIR}/target/${TARGET_SUBDIR}/libwitness_core.dylib"
if [ ! -f "${HOST_LIB}" ]; then
    echo "ERROR: Host library not found at ${HOST_LIB}"
    echo "  uniffi-bindgen must run against the host .dylib, not cross-compiled .a"
    exit 1
fi

echo "  Running uniffi-bindgen..."
# uniffi-bindgen requires cargo metadata, which needs Cargo.toml in cwd
(cd "${RUST_DIR}" && cargo run -p uniffi-bindgen -- \
    generate --library "${HOST_LIB}" --language swift --out-dir "${BUILD_DIR}/bindings")

# Step 3: Create framework bundles for each target
echo "--- Step 3: Creating framework bundles ---"

create_framework() {
    local TARGET="$1"
    # Framework bundle name MUST match module name for canImport() to work
    local FRAMEWORK_PATH="${BUILD_DIR}/${TARGET}/${FFI_MODULE}.framework"

    rm -rf "${FRAMEWORK_PATH}"
    mkdir -p "${FRAMEWORK_PATH}/Headers"
    mkdir -p "${FRAMEWORK_PATH}/Modules"

    # Copy static library — executable name matches framework bundle name
    cp "${RUST_DIR}/target/${TARGET}/${TARGET_SUBDIR}/libwitness_core.a" \
       "${FRAMEWORK_PATH}/${FFI_MODULE}"

    # Copy header
    cp "${BUILD_DIR}/bindings/${FFI_MODULE}.h" \
       "${FRAMEWORK_PATH}/Headers/${FFI_MODULE}.h"

    # Create modulemap with "framework module" (CRITICAL — spike finding)
    # UniFFI generates "module witness_coreFFI" but xcframework requires
    # "framework module witness_coreFFI" when inside a .framework bundle.
    cat > "${FRAMEWORK_PATH}/Modules/module.modulemap" << MODULEMAP
framework module ${FFI_MODULE} {
    umbrella header "${FFI_MODULE}.h"
    export *
    module * { export * }
}
MODULEMAP

    # Create Info.plist
    local SUPPORTED_PLATFORM
    if [ "$TARGET" = "aarch64-apple-ios" ]; then
        SUPPORTED_PLATFORM="iPhoneOS"
    else
        SUPPORTED_PLATFORM="iPhoneSimulator"
    fi

    cat > "${FRAMEWORK_PATH}/Info.plist" << PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleDevelopmentRegion</key>
    <string>en</string>
    <key>CFBundleExecutable</key>
    <string>${FFI_MODULE}</string>
    <key>CFBundleIdentifier</key>
    <string>org.witness.${FFI_MODULE}</string>
    <key>CFBundleInfoDictionaryVersion</key>
    <string>6.0</string>
    <key>CFBundleName</key>
    <string>${FFI_MODULE}</string>
    <key>CFBundlePackageType</key>
    <string>FMWK</string>
    <key>CFBundleShortVersionString</key>
    <string>0.1.0</string>
    <key>CFBundleVersion</key>
    <string>1</string>
    <key>MinimumOSVersion</key>
    <string>15.0</string>
    <key>CFBundleSupportedPlatforms</key>
    <array>
        <string>${SUPPORTED_PLATFORM}</string>
    </array>
</dict>
</plist>
PLIST

    echo "  Created framework for ${TARGET}"
}

create_framework "aarch64-apple-ios"
create_framework "aarch64-apple-ios-sim"

# Step 4: Create xcframework
echo "--- Step 4: Creating xcframework ---"

rm -rf "${FRAMEWORK_DIR}"
xcodebuild -create-xcframework \
    -framework "${BUILD_DIR}/aarch64-apple-ios/${FFI_MODULE}.framework" \
    -framework "${BUILD_DIR}/aarch64-apple-ios-sim/${FFI_MODULE}.framework" \
    -output "${FRAMEWORK_DIR}"

echo "  Created ${FRAMEWORK_DIR}"

# Step 5: Copy Swift bindings
echo "--- Step 5: Copying Swift bindings ---"

mkdir -p "${BINDINGS_DIR}"
cp "${BUILD_DIR}/bindings/witness_core.swift" "${BINDINGS_DIR}/witness_core.swift"

echo "  Copied Swift bindings to ${BINDINGS_DIR}/witness_core.swift"

# Summary
echo ""
echo "=== Build complete ==="
echo "  XCFramework: ${FRAMEWORK_DIR}"
echo "  Swift bindings: ${BINDINGS_DIR}/witness_core.swift"
echo ""
echo "  Add to Xcode project:"
echo "    1. Drag ${FFI_MODULE}.xcframework into Frameworks"
echo "    2. Add witness_core.swift to your target"
echo "    3. Ensure 'Embed & Sign' for the xcframework"
