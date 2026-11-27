import json
import os
import uuid
from datetime import datetime, timezone, timedelta

import boto3
from botocore.exceptions import ClientError

BUCKET = os.environ["BUCKET_NAME"]
URL_EXPIRY = int(os.environ.get("URL_EXPIRY_SECONDS", "900"))

s3 = boto3.client("s3", region_name="us-east-1")


def lambda_handler(event, context):
    try:
        route = event.get("routeKey", "")
        if route == "POST /videos":
            return _create_video()
        if route == "GET /videos/{video_id}":
            return _get_video(event["pathParameters"]["video_id"])
        if route == "GET /videos":
            return _list_videos()
        if route == "GET /videos/for/{pubkey}":
            return _list_videos_for_pubkey(event["pathParameters"]["pubkey"])
        # STREAMING: per-segment upload routes — see docs/specs/streaming-upload.md
        if route == "POST /videos/{video_id}/parts/init":
            return _mint_init_put(event["pathParameters"]["video_id"])
        if route == "POST /videos/{video_id}/parts/media":
            qs = event.get("queryStringParameters") or {}
            return _mint_media_puts(
                event["pathParameters"]["video_id"],
                int(qs.get("from", "0")),
                int(qs.get("count", "1")),
            )
        if route == "POST /videos/{video_id}/parts/metadata":
            return _mint_metadata_put(event["pathParameters"]["video_id"])
        if route == "POST /videos/{video_id}/finalize":
            body = json.loads(event.get("body") or "{}")
            return _finalize_video(event["pathParameters"]["video_id"], body)
        if route == "POST /videos/{video_id}/chunks-get":
            qs = event.get("queryStringParameters") or {}
            return _mint_media_gets(
                event["pathParameters"]["video_id"],
                int(qs.get("from", "0")),
                int(qs.get("count", "1")),
            )
        return _resp(404, {"error": f"unknown route: {route}"})
    except Exception as e:
        return _resp(500, {"error": str(e)})


def _create_video():
    video_id = uuid.uuid4().hex
    video_key = f"videos/{video_id}/video.enc"
    metadata_key = f"videos/{video_id}/recipients.json"

    video_put_url = s3.generate_presigned_url(
        ClientMethod="put_object",
        Params={
            "Bucket": BUCKET,
            "Key": video_key,
            "ContentType": "application/octet-stream",
        },
        ExpiresIn=URL_EXPIRY,
        HttpMethod="PUT",
    )
    metadata_put_url = s3.generate_presigned_url(
        ClientMethod="put_object",
        Params={
            "Bucket": BUCKET,
            "Key": metadata_key,
            "ContentType": "application/json",
        },
        ExpiresIn=URL_EXPIRY,
        HttpMethod="PUT",
    )

    return _resp(200, {
        "video_id": video_id,
        "video_put_url": video_put_url,
        "metadata_put_url": metadata_put_url,
        "expires_at": _expiry_iso(),
    })


def _get_video(video_id):
    # STREAMING: check for streaming layout first.
    finalized_key = _stream_finalized_key(video_id)
    init_key = _stream_init_key(video_id)
    stream_metadata_key = _stream_metadata_key(video_id)

    try:
        s3.head_object(Bucket=BUCKET, Key=init_key)
        is_streaming = True
    except ClientError:
        is_streaming = False

    if is_streaming:
        # Read finalized.json if present so the reader knows how many chunks.
        chunk_count = None
        finalized = False
        try:
            obj = s3.get_object(Bucket=BUCKET, Key=finalized_key)
            doc = json.loads(obj["Body"].read())
            chunk_count = doc.get("chunk_count")
            finalized = True
        except ClientError:
            pass

        return _resp(200, {
            "video_id": video_id,
            "init_get_url": _presign_get(init_key),
            "metadata_get_url": _presign_get(stream_metadata_key),
            "chunk_count": chunk_count,
            "finalized": finalized,
            "expires_at": _expiry_iso(),
        })

    # Legacy single-file layout.
    video_key = f"videos/{video_id}/video.enc"
    metadata_key = f"videos/{video_id}/recipients.json"

    try:
        s3.head_object(Bucket=BUCKET, Key=video_key)
    except ClientError as e:
        code = e.response.get("Error", {}).get("Code", "")
        if code in ("404", "NoSuchKey", "NotFound"):
            return _resp(404, {"error": "video not found"})
        raise

    video_get_url = _presign_get(video_key)
    metadata_get_url = _presign_get(metadata_key)

    return _resp(200, {
        "video_id": video_id,
        "video_get_url": video_get_url,
        "metadata_get_url": metadata_get_url,
        "expires_at": _expiry_iso(),
    })


def _list_videos():
    paginator = s3.get_paginator("list_objects_v2")
    pages = paginator.paginate(Bucket=BUCKET, Prefix="videos/", Delimiter="/")
    videos = []
    for page in pages:
        for cp in page.get("CommonPrefixes", []):
            prefix = cp["Prefix"]
            video_id = prefix.split("/")[1]
            try:
                head = s3.head_object(Bucket=BUCKET, Key=f"{prefix}video.enc")
                uploaded_at = head["LastModified"].isoformat()
            except ClientError:
                uploaded_at = None
            videos.append({"video_id": video_id, "uploaded_at": uploaded_at})
    return _resp(200, {"videos": videos})


# GET /videos/for/{pubkey} - dev only. Scans every video's recipients.json
# and returns those where the given pubkey is a recipient.
# Production would use a database index, not bucket scan.
def _list_videos_for_pubkey(pubkey):
    pubkey = (pubkey or "").lower()
    if len(pubkey) != 130 or not pubkey.startswith("04"):
        return _resp(400, {"error": "pubkey must be 130 lowercase hex chars starting with 04"})

    paginator = s3.get_paginator("list_objects_v2")
    pages = paginator.paginate(Bucket=BUCKET, Prefix="videos/", Delimiter="/")
    matches = []
    for page in pages:
        for cp in page.get("CommonPrefixes", []):
            prefix = cp["Prefix"]
            video_id = prefix.split("/")[1]
            metadata_key = f"{prefix}recipients.json"
            try:
                obj = s3.get_object(Bucket=BUCKET, Key=metadata_key)
                meta = json.loads(obj["Body"].read())
            except ClientError:
                continue
            recipients = meta.get("recipients", []) or []
            sender_pubkey = (meta.get("sender_pubkey") or "").lower()
            is_recipient = any(
                (r.get("recipient_pubkey") or "").lower() == pubkey
                for r in recipients
            )
            if not is_recipient:
                continue
            uploaded_at = obj.get("LastModified")
            matches.append({
                "video_id": video_id,
                "uploaded_at": uploaded_at.isoformat() if uploaded_at else None,
                "sender_pubkey": sender_pubkey,
                "is_self": sender_pubkey == pubkey,
            })
    matches.sort(key=lambda v: v["uploaded_at"] or "", reverse=True)
    return _resp(200, {"videos": matches})


# STREAMING: ----------------------------------------------------------------

# S3 key helpers for the streaming layout. The legacy single-file layout uses
# videos/<id>/video.enc + videos/<id>/recipients.json; the streaming layout
# uses init.enc + chunks/NNNNNN.enc + metadata.json + finalized.json.
def _stream_init_key(video_id):     return f"videos/{video_id}/init.enc"
def _stream_chunk_key(video_id, i): return f"videos/{video_id}/chunks/{i:06d}.enc"
def _stream_metadata_key(video_id): return f"videos/{video_id}/metadata.json"
def _stream_finalized_key(video_id): return f"videos/{video_id}/finalized.json"

MAX_BATCH = 50


def _presign_put(key, content_type):
    return s3.generate_presigned_url(
        ClientMethod="put_object",
        Params={"Bucket": BUCKET, "Key": key, "ContentType": content_type},
        ExpiresIn=URL_EXPIRY,
        HttpMethod="PUT",
    )


def _presign_get(key):
    return s3.generate_presigned_url(
        ClientMethod="get_object",
        Params={"Bucket": BUCKET, "Key": key},
        ExpiresIn=URL_EXPIRY,
        HttpMethod="GET",
    )


def _mint_init_put(video_id):
    return _resp(200, {
        "put_url": _presign_put(_stream_init_key(video_id), "application/octet-stream"),
        "expires_at": _expiry_iso(),
    })


def _mint_metadata_put(video_id):
    return _resp(200, {
        "put_url": _presign_put(_stream_metadata_key(video_id), "application/json"),
        "expires_at": _expiry_iso(),
    })


def _mint_media_puts(video_id, start, count):
    if count < 1 or count > MAX_BATCH:
        return _resp(400, {"error": f"count must be 1..{MAX_BATCH}"})
    if start < 0:
        return _resp(400, {"error": "from must be >= 0"})
    urls = []
    for i in range(start, start + count):
        urls.append({
            "index": i,
            "put_url": _presign_put(_stream_chunk_key(video_id, i), "application/octet-stream"),
            "expires_at": _expiry_iso(),
        })
    return _resp(200, {"urls": urls})


def _mint_media_gets(video_id, start, count):
    if count < 1 or count > MAX_BATCH:
        return _resp(400, {"error": f"count must be 1..{MAX_BATCH}"})
    if start < 0:
        return _resp(400, {"error": "from must be >= 0"})
    urls = []
    for i in range(start, start + count):
        urls.append({
            "index": i,
            "get_url": _presign_get(_stream_chunk_key(video_id, i)),
            "expires_at": _expiry_iso(),
        })
    return _resp(200, {"urls": urls})


def _finalize_video(video_id, body):
    chunk_count = body.get("chunk_count")
    if not isinstance(chunk_count, int) or chunk_count < 0:
        return _resp(400, {"error": "chunk_count must be a non-negative integer"})

    # Sanity HEADs: init must exist; if chunk_count > 0 the last chunk must too.
    try:
        s3.head_object(Bucket=BUCKET, Key=_stream_init_key(video_id))
    except ClientError:
        return _resp(409, {"error": "init segment missing"})
    if chunk_count > 0:
        try:
            s3.head_object(Bucket=BUCKET, Key=_stream_chunk_key(video_id, chunk_count - 1))
        except ClientError:
            return _resp(409, {"error": f"chunk {chunk_count - 1} missing"})

    finalized_doc = {
        "chunk_count": chunk_count,
        "finalized_at": datetime.now(timezone.utc).isoformat(),
    }
    s3.put_object(
        Bucket=BUCKET,
        Key=_stream_finalized_key(video_id),
        Body=json.dumps(finalized_doc).encode("utf-8"),
        ContentType="application/json",
    )
    return _resp(200, {"ok": True, "chunk_count": chunk_count})


# STREAMING: end ------------------------------------------------------------


def _expiry_iso():
    return (datetime.now(timezone.utc) + timedelta(seconds=URL_EXPIRY)).isoformat()


def _resp(status, body):
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body),
    }
