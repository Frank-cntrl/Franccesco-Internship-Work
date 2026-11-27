#!/bin/bash
# Smoke test for the bystander-api API Gateway endpoints.
# Run with:  bash /Users/franccescopetta/Desktop/bystander/infra/aws/smoke_test.sh

BASE='https://e0re9qgumf.execute-api.us-east-1.amazonaws.com/v0'

echo '=== 1. POST /videos ==='
RESP=$(curl -s -X POST "$BASE/videos")
echo "$RESP"
VIDEO_ID=$(echo "$RESP" | python3 -c "import sys, json; print(json.load(sys.stdin)['video_id'])")
VIDEO_PUT_URL=$(echo "$RESP" | python3 -c "import sys, json; print(json.load(sys.stdin)['video_put_url'])")

echo
echo '=== 2. PUT a dummy file to video_put_url ==='
echo 'hello bystander' > /tmp/test.bin
curl -s -X PUT --data-binary @/tmp/test.bin -H "Content-Type: application/octet-stream" "$VIDEO_PUT_URL" -o /dev/null -w "HTTP %{http_code}\n"

echo
echo "=== 3. GET /videos/$VIDEO_ID ==="
curl -s "$BASE/videos/$VIDEO_ID"
echo

echo
echo '=== 4. GET /videos ==='
curl -s "$BASE/videos"
echo
