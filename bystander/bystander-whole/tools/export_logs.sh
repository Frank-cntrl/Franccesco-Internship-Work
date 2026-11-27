#!/bin/bash
#
# Witness Validation - Log Export Script
#
# Pulls logs from Android device via ADB.
#
# Usage:
#   ./export_logs.sh                    # Pull all logs
#   ./export_logs.sh <session_name>     # Pull specific session
#

set -e

DEVICE_LOG_DIR="/sdcard/witness-validation/logs"
LOCAL_LOG_DIR="./logs"

# Create local log directory if needed
mkdir -p "$LOCAL_LOG_DIR"

echo "Checking for connected device..."
if ! adb devices | grep -q "device$"; then
    echo "Error: No Android device connected"
    echo "Make sure USB debugging is enabled and the device is connected"
    exit 1
fi

echo "Device found"
echo ""

if [ -n "$1" ]; then
    # Pull specific session
    SESSION="$1"
    echo "Pulling session: $SESSION"
    adb pull "${DEVICE_LOG_DIR}/${SESSION}.jsonl" "$LOCAL_LOG_DIR/" 2>/dev/null || echo "No .jsonl file found"
    adb pull "${DEVICE_LOG_DIR}/${SESSION}_meta.json" "$LOCAL_LOG_DIR/" 2>/dev/null || echo "No _meta.json file found"
else
    # Pull all logs
    echo "Pulling all logs from device..."
    echo "Source: $DEVICE_LOG_DIR"
    echo "Destination: $LOCAL_LOG_DIR"
    echo ""

    adb pull "$DEVICE_LOG_DIR/" "$LOCAL_LOG_DIR/"
fi

echo ""
echo "Done. Logs saved to: $LOCAL_LOG_DIR"
echo ""
echo "Available log files:"
ls -la "$LOCAL_LOG_DIR"/*.jsonl 2>/dev/null || echo "No JSONL files found"
