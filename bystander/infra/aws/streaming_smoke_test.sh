#!/bin/bash
# Smoke test for the streaming-upload routes.
# Run with:  bash /Users/franccescopetta/Desktop/bystander/infra/aws/streaming_smoke_test.sh
#
# Walks through the full streaming flow:
#   POST /videos
#   POST /videos/{id}/parts/metadata + PUT metadata.json
#   POST /videos/{id}/parts/init     + PUT init.enc
#   POST /videos/{id}/parts/media?from=0&count=3 + PUT 3 chunks
#   POST /videos/{id}/finalize {chunk_count: 3}
#   GET  /videos/{id}                 (verifies streaming response shape)
#   POST /videos/{id}/chunks-get?from=0&count=3 + GET 3 chunks
#
# Bytes uploaded are placeholders, NOT real encrypted segments — the goal is
# to verify the AWS plumbing, not the crypto.

set -e

BASE='https://e0re9qgumf.execute-api.us-east-1.amazonaws.com/v0'

# ---- helpers ----
hr() { printf '\n=== %s ===\n' "$1"; }
jq_get() { python3 -c "import sys, json; print(json.load(sys.stdin)$1)"; }

# ---- 1. POST /videos ----
hr 'POST /videos'
RESP=$(curl -sS -X POST "$BASE/videos")
echo "$RESP"
VIDEO_ID=$(echo "$RESP" | jq_get "['video_id']")
echo "video_id = $VIDEO_ID"

# ---- 2. POST /videos/{id}/parts/metadata + PUT metadata ----
hr 'POST /videos/{id}/parts/metadata'
RESP=$(curl -sS -X POST "$BASE/videos/$VIDEO_ID/parts/metadata")
echo "$RESP"
META_PUT=$(echo "$RESP" | jq_get "['put_url']")

hr 'PUT metadata.json'
echo '{"version":1,"video_id":"'"$VIDEO_ID"'","sender_pubkey":"04deadbeef","aes_chunk_size":65536,"recipients":[]}' > /tmp/metadata.json
curl -sS -X PUT --data-binary @/tmp/metadata.json \
  -H "Content-Type: application/json" "$META_PUT" \
  -o /dev/null -w "HTTP %{http_code}\n"

# ---- 3. POST /videos/{id}/parts/init + PUT init.enc ----
hr 'POST /videos/{id}/parts/init'
RESP=$(curl -sS -X POST "$BASE/videos/$VIDEO_ID/parts/init")
echo "$RESP"
INIT_PUT=$(echo "$RESP" | jq_get "['put_url']")

hr 'PUT init.enc'
printf 'fake-init-segment' > /tmp/init.enc
curl -sS -X PUT --data-binary @/tmp/init.enc \
  -H "Content-Type: application/octet-stream" "$INIT_PUT" \
  -o /dev/null -w "HTTP %{http_code}\n"

# ---- 4. POST /videos/{id}/parts/media?from=0&count=3 + PUT 3 chunks ----
hr 'POST /videos/{id}/parts/media?from=0&count=3'
RESP=$(curl -sS -X POST "$BASE/videos/$VIDEO_ID/parts/media?from=0&count=3")
echo "$RESP"

for i in 0 1 2; do
  CHUNK_PUT=$(echo "$RESP" | python3 -c "import sys, json; d=json.load(sys.stdin); print([u for u in d['urls'] if u['index']==$i][0]['put_url'])")
  printf 'fake-chunk-%d' "$i" > /tmp/chunk_$i.enc
  printf 'PUT chunk %d ... ' "$i"
  curl -sS -X PUT --data-binary @/tmp/chunk_$i.enc \
    -H "Content-Type: application/octet-stream" "$CHUNK_PUT" \
    -o /dev/null -w "HTTP %{http_code}\n"
done

# ---- 5. POST /videos/{id}/finalize ----
hr 'POST /videos/{id}/finalize {chunk_count:3}'
curl -sS -X POST "$BASE/videos/$VIDEO_ID/finalize" \
  -H "Content-Type: application/json" \
  -d '{"chunk_count":3}'
echo

# ---- 6. GET /videos/{id} (streaming shape) ----
hr "GET /videos/$VIDEO_ID"
RESP=$(curl -sS "$BASE/videos/$VIDEO_ID")
echo "$RESP" | python3 -m json.tool

INIT_GET=$(echo "$RESP" | jq_get "['init_get_url']")
META_GET=$(echo "$RESP" | jq_get "['metadata_get_url']")
CHUNK_COUNT=$(echo "$RESP" | jq_get "['chunk_count']")
FINALIZED=$(echo "$RESP" | jq_get "['finalized']")
echo "chunk_count=$CHUNK_COUNT  finalized=$FINALIZED"

# ---- 7. Read back init + metadata ----
hr 'GET init.enc'
curl -sS "$INIT_GET" -o /tmp/init.dl -w "HTTP %{http_code}\n"
echo -n "  body: "; cat /tmp/init.dl; echo

hr 'GET metadata.json'
curl -sS "$META_GET" -o /tmp/metadata.dl -w "HTTP %{http_code}\n"
echo -n "  body: "; cat /tmp/metadata.dl; echo

# ---- 8. Read back chunks via batch GET ----
hr 'POST /videos/{id}/chunks-get?from=0&count=3'
RESP=$(curl -sS -X POST "$BASE/videos/$VIDEO_ID/chunks-get?from=0&count=3")
echo "$RESP" | python3 -m json.tool

for i in 0 1 2; do
  CHUNK_GET=$(echo "$RESP" | python3 -c "import sys, json; d=json.load(sys.stdin); print([u for u in d['urls'] if u['index']==$i][0]['get_url'])")
  printf 'GET chunk %d ... ' "$i"
  curl -sS "$CHUNK_GET" -o /tmp/chunk_$i.dl -w "HTTP %{http_code}  body=%{size_download}B\n"
done

hr 'DONE'
echo "video_id: $VIDEO_ID"
