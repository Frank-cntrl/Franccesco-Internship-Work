#!/bin/bash
set -e

API="https://api.witness.video"

# Determine script directory for relative path to secrets
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
SECRETS_FILE="$PROJECT_ROOT/secrets/test-account.json"

# Check if secrets file exists
if [ ! -f "$SECRETS_FILE" ]; then
    echo "ERROR: secrets/test-account.json not found"
    echo "       Expected at: $SECRETS_FILE"
    exit 1
fi

echo "=== Authenticated Smoke Tests ==="
echo ""

# Read credentials (requires jq, fall back to grep if not available)
if command -v jq &> /dev/null; then
    EMAIL=$(jq -r '.email' "$SECRETS_FILE")
    PASSWORD=$(jq -r '.password' "$SECRETS_FILE")
else
    EMAIL=$(grep -o '"email"[[:space:]]*:[[:space:]]*"[^"]*"' "$SECRETS_FILE" | cut -d'"' -f4)
    PASSWORD=$(grep -o '"password"[[:space:]]*:[[:space:]]*"[^"]*"' "$SECRETS_FILE" | cut -d'"' -f4)
fi

# Login to get token
echo -n "1. Login with test account... "
LOGIN_RESPONSE=$(curl -s -X POST "$API/auth/login" \
    -H "Content-Type: application/json" \
    -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}")

if echo "$LOGIN_RESPONSE" | grep -q "access_token"; then
    echo "PASS"
else
    echo "FAIL"
    echo "   Response: $LOGIN_RESPONSE"
    exit 1
fi

# Extract token
if command -v jq &> /dev/null; then
    TOKEN=$(echo "$LOGIN_RESPONSE" | jq -r '.access_token')
else
    TOKEN=$(echo "$LOGIN_RESPONSE" | grep -o '"access_token"[[:space:]]*:[[:space:]]*"[^"]*"' | cut -d'"' -f4)
fi

# Test authenticated endpoint
echo -n "2. Fetch shares with auth... "
SHARES_RESPONSE=$(curl -s "$API/shares/mine" -H "Authorization: Bearer $TOKEN")
if echo "$SHARES_RESPONSE" | grep -q '"shares"'; then
    echo "PASS"
else
    echo "FAIL"
    echo "   Response: $SHARES_RESPONSE"
    exit 1
fi

echo ""
echo "=== Authenticated smoke tests passed ==="
