#!/bin/bash
set -e

API="https://api.witness.video"
WEB="https://witness.video"

echo "=== Witness Production Smoke Tests ==="
echo ""

# 1. Backend health
echo -n "1. Backend health check... "
HEALTH=$(curl -s "$API/health")
if echo "$HEALTH" | grep -q '"status":"healthy"'; then
    echo "PASS"
else
    echo "FAIL"
    echo "   Response: $HEALTH"
    exit 1
fi

# 2. Web viewer serving
echo -n "2. Web viewer accessible... "
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$WEB/")
if [ "$STATUS" = "200" ]; then
    echo "PASS"
else
    echo "FAIL (HTTP $STATUS)"
    exit 1
fi

# 3. Auth endpoint responds (should 400 for empty body)
echo -n "3. Auth endpoint responds... "
STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/auth/register" -H "Content-Type: application/json" -d '{}')
if [ "$STATUS" = "400" ]; then
    echo "PASS"
else
    echo "FAIL (expected 400, got $STATUS)"
    exit 1
fi

# 4. Shares endpoint auth check (should 401)
echo -n "4. Shares endpoint requires auth... "
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$API/shares/mine")
if [ "$STATUS" = "401" ]; then
    echo "PASS"
else
    echo "FAIL (expected 401, got $STATUS)"
    exit 1
fi

# 5. Invalid share token (should 404)
echo -n "5. Invalid share token returns 404... "
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$API/shares/00000000-0000-4000-8000-000000000000/info")
if [ "$STATUS" = "404" ]; then
    echo "PASS"
else
    echo "FAIL (expected 404, got $STATUS)"
    exit 1
fi

echo ""
echo "=== All smoke tests passed ==="
