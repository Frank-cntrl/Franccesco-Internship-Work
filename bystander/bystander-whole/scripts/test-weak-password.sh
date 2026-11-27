#!/bin/bash

# Test weak password acceptance with validation disabled
# This should succeed if validation is properly disabled

API_URL="https://YOUR_WORKERS_DEV.workers.dev"
EMAIL="test-weak-pw-$(date +%s)@example.com"
PASSWORD="1"  # Single character - should fail with validation enabled

echo "Testing password validation bypass..."
echo "API: $API_URL"
echo "Email: $EMAIL"
echo "Password: $PASSWORD (1 character - would normally fail)"
echo ""

response=$(curl -s -w "\nHTTP_CODE:%{http_code}" -X POST "$API_URL/auth/signup" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}")

http_code=$(echo "$response" | grep "HTTP_CODE:" | cut -d: -f2)
body=$(echo "$response" | sed '/HTTP_CODE:/d')

echo "Response Code: $http_code"
echo "Response Body:"
echo "$body" | jq . 2>/dev/null || echo "$body"
echo ""

if [ "$http_code" = "201" ]; then
    echo "✅ SUCCESS: Weak password accepted (validation disabled)"
    echo ""
    echo "User created with:"
    echo "  Email: $EMAIL"
    echo "  Password: $PASSWORD"
    echo ""
    echo "⚠️  REMEMBER: This is for testing only. Re-enable validation before production!"
    exit 0
else
    echo "❌ FAILED: Weak password rejected"
    echo ""
    echo "This likely means:"
    echo "  1. Validation is still enabled (check VALIDATION_ENABLED flag)"
    echo "  2. Backend deployment failed"
    echo "  3. API is unreachable"
    exit 1
fi
