#!/bin/bash
# Full rebuild and deploy cycle for testing
# Usage: ./scripts/rebuild-and-deploy.sh
#
# Does:
# 1. Checks for connected device
# 2. Deletes test account (team@example.com)
# 3. Stops Gradle daemons (prevents file locks)
# 4. Builds the APK
# 5. Installs to connected device
#
# Fails fast on any error.

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
BACKEND_DIR="$PROJECT_DIR/witness-validation/backend"
APP_DIR="$PROJECT_DIR/witness-validation"
ADB="$LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe"

echo "=== Witness Rebuild & Deploy ==="
echo ""

# Check for connected device first
echo "[1/5] Checking for connected device..."
if ! "$ADB" devices | grep -q "device$"; then
    echo "ERROR: No device connected. Connect phone with USB debugging enabled."
    exit 1
fi
echo "Device found."

# Delete test account
echo ""
echo "[2/5] Deleting test account (team@example.com)..."
cd "$BACKEND_DIR"
npx wrangler d1 execute witness-db --remote --command "DELETE FROM users WHERE email='team@example.com';" || true
echo "Account deleted."

# Stop Gradle daemons to prevent file locks
echo ""
echo "[3/5] Stopping Gradle daemons..."
cd "$APP_DIR"
./gradlew --stop 2>/dev/null || true

# Build
echo ""
echo "[4/5] Building APK..."
./gradlew assembleDebug

# Install to device
echo ""
echo "[5/5] Installing to device..."
"$ADB" install -r "$APP_DIR/app/build/outputs/apk/debug/app-debug.apk"

echo ""
echo "=== Done! App installed and ready to test. ==="
