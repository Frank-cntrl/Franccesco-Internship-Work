# Streaming Upload — Mobile ↔ AWS Contract

**Status:** draft
**Owner:** mobile (Claude) + infra (Franccesco)
**Depends on:** existing single-file upload (`POST /videos`, `GET /videos/{id}`)
**Goal:** upload video chunks to S3 as they're produced by `SegmentedRecorder`, instead of waiting until the user hits Stop.

---

## 1. Why

Current flow encrypts and PUTs the entire video as one S3 object after recording finishes. For a 30 s clip that's a 10–15 MB upload landing all at once after Stop. We want each ~2 s segment to start uploading the moment it lands on disk, so a 30 s recording is mostly already in S3 by the time Stop is pressed.

This also matches the threat model better: if the device is seized mid-recording, the chunks already in S3 are already encrypted and out of reach.

---

## 2. S3 Object Layout

For a video with id `<id>`:

```
videos/<id>/init.enc              # encrypted init segment (mp4 fragment header)
videos/<id>/chunks/000000.enc     # encrypted media segment 0
videos/<id>/chunks/000001.enc     # encrypted media segment 1
videos/<id>/chunks/...
videos/<id>/metadata.json         # recipients + wrapped CEK (cleartext json — keys inside are wrapped)
videos/<id>/finalized.json        # written by finalize endpoint; signals upload complete
```

Object keys are **deterministic**. The reader does not need a manifest: given `<id>` and `chunk_count` (from `finalized.json`), every key is computable.

The legacy single-file path (`videos/<id>/video.enc`, `videos/<id>/recipients.json`) stays untouched. New videos use the streaming layout. `_get_video` and `_list_videos` need to learn to recognise both.

---

## 3. API Contract

All routes live under the existing API Gateway base. The existing `POST /videos` is reused but its response shape changes (see 3.1). New routes are additive.

### 3.1 `POST /videos` (modified response)

**Request:** unchanged (no body).

**Response 200:**
```json
{
  "video_id": "f4b9...",
  "expires_at": "2026-05-05T12:34:56Z"
}
```

The old response fields `video_put_url` and `metadata_put_url` are **removed**. Mobile now requests presigned URLs explicitly via the routes below. (The server can keep returning them on this route during a transition window if you want backward compat; mobile won't read them.)

### 3.2 `POST /videos/{id}/parts/init`

Mints a single presigned PUT URL for the init segment. Called once per video, after the recorder emits its `init` segment event.

**Response 200:**
```json
{
  "put_url": "https://...",
  "expires_at": "..."
}
```

**Errors:** 404 if `video_id` doesn't exist (see §4 on existence).

### 3.3 `POST /videos/{id}/parts/media?from={n}&count={k}`

Mints a **batch** of presigned PUT URLs for media segments `n, n+1, …, n+k-1`. Mobile calls this in batches of ~10 to amortise the round-trip and overlap URL minting with PUTs.

**Query params:**
- `from`: integer ≥ 0, the first segment index in the batch
- `count`: integer 1..50, how many URLs to mint

**Response 200:**
```json
{
  "urls": [
    { "index": 0, "put_url": "https://...", "expires_at": "..." },
    { "index": 1, "put_url": "https://...", "expires_at": "..." },
    ...
  ]
}
```

The server does not track which indices have been minted vs. used. It just signs URLs for the requested range. If mobile re-requests an index (e.g., after an in-app retry that ran past URL expiry), the server happily mints a new one.

**Errors:** 400 if `count` out of range; 404 if video doesn't exist.

### 3.4 `POST /videos/{id}/parts/metadata`

Mints a presigned PUT URL for the recipients + wrapped-CEK metadata file. Mobile uploads this **once, immediately after `POST /videos`**, before any chunk goes up. This way a partial recording is still decryptable.

**Response 200:** same shape as 3.2.

### 3.5 `POST /videos/{id}/finalize`

Marks the video upload as complete. Body declares the final chunk count.

**Request:**
```json
{ "chunk_count": 14 }
```

**Server-side action:** writes `videos/<id>/finalized.json` with `{ "chunk_count": 14, "finalized_at": "..." }`. Optionally HEADs `videos/<id>/init.enc` and `videos/<id>/chunks/000013.enc` to sanity-check the upload finished. If a sanity HEAD fails, return 409 `not_all_chunks_present`; mobile then retries the missing chunks.

**Response 200:**
```json
{ "ok": true, "chunk_count": 14 }
```

### 3.6 `GET /videos/{id}` (modified response)

Returns presigned GET URLs for everything the reader needs.

**Response 200:**
```json
{
  "video_id": "...",
  "init_get_url": "...",
  "metadata_get_url": "...",
  "chunk_count": 14,
  "chunks_base_get_url": "https://bucket.s3.amazonaws.com/videos/<id>/chunks/",
  "finalized": true,
  "expires_at": "..."
}
```

`chunks_base_get_url` is unsigned — readers have to call a separate per-chunk presigned URL endpoint:

### 3.7 `POST /videos/{id}/chunks-get?from={n}&count={k}`

Mirror of 3.3 but for GET. Same batching idea. Returns presigned GET URLs.

(Alternative: bake all chunk GET URLs into the `GET /videos/{id}` response. For 14 chunks that's fine. For 150-chunk recordings the response gets fat — pagination via this route is cleaner.)

### 3.8 Backward compat — `_get_video` for legacy videos

Old videos (uploaded before this change) only have `videos/<id>/video.enc` and `videos/<id>/recipients.json`. `GET /videos/{id}` should detect that case (no `finalized.json`, no `init.enc`) and fall back to the old response shape with `video_get_url` + `metadata_get_url`. Mobile already knows how to handle that.

---

## 4. Existence & Authorization

Currently the API has no auth. Anyone with a `video_id` can do anything to it. That's fine for now (it matches the existing posture per `project_api_auth` memory) but we document it explicitly:

- The server **does not** verify that the caller owns `video_id` before minting URLs.
- The server **does not** reject re-uploads of a chunk index. Last write wins.
- A leaked `video_id` lets an attacker overwrite the encrypted blob — but they can't decrypt it (no CEK), and they can't impersonate the sender (not yet signing). So the worst they can do is corrupt the upload, not exfiltrate plaintext.

When auth lands, add a check: `video_id` is bound to a sender public key at `POST /videos` (record in `videos/<id>/owner.json` or DDB), and subsequent mint routes verify the request signature matches that pubkey.

For the existence check (404 in 3.2–3.5), the server can HEAD `videos/<id>/metadata.json` and return 404 if it's missing. That's after the metadata upload — between `POST /videos` and metadata upload there's a brief window where the prefix is empty. Either:
- (a) `POST /videos` writes a placeholder `videos/<id>/.created` object, and existence checks look at that, or
- (b) the server doesn't bother with existence checks; mint routes always succeed; bad `video_id` only fails at S3 read time.

I recommend (b). Cheaper, simpler, no real security cost in this no-auth posture.

---

## 5. Per-Segment Encryption Format

(Mobile-side detail — included here so AWS folks know what's in the bytes, but AWS does nothing with the content.)

- One Content Encryption Key (CEK) per video: 32 random bytes (AES-256), generated mobile-side at recording start.
- CEK is wrapped per recipient using the existing ECDH-HKDF-AES-GCM scheme from Track B. Output goes into `metadata.json`.
- Each segment (init or media) is encrypted **independently** with the same CEK, using AES-256-GCM with:
  - **Nonce:** 12 random bytes, prepended to the ciphertext
  - **AAD:** 8 bytes = `segment_index_be32 || is_init_byte || 0x00 0x00 0x00`
    (init has `is_init = 1` and uses index `0xFFFFFFFF` as a sentinel)
  - **Tag:** 16 bytes, appended

So a segment file on disk and in S3 is `nonce(12) || ciphertext(N) || tag(16)`.

Tampering, reordering, or substituting a segment fails AEAD verification at decrypt time, even if the attacker controls S3.

The existing chunked AES-GCM inside `CryptoCore.encryptFile` is **not** reused — that's an internal chunking format meant for one big file. Here we're chunking at a different level (the recording-segment level) and want each segment to be a self-contained AEAD blob for retry/parallelism.

---

## 6. Mobile-Side Flow (informational)

1. User taps Record.
2. Mobile generates CEK locally, wraps for `self` + `recovery` + extras.
3. `POST /videos` → `video_id`.
4. `POST /videos/{id}/parts/metadata` + PUT `metadata.json`. (Now decryptable even if recording crashes.)
5. Pre-mint URL batch: `POST /videos/{id}/parts/media?from=0&count=10`.
6. Camera produces segments. For each:
   - If `init`: `POST /videos/{id}/parts/init`, encrypt segment, PUT.
   - If media: pop a presigned URL from buffer, encrypt segment, PUT. When buffer < 5, refill in background.
7. User taps Stop. Recorder emits last segment. Wait for upload queue to drain (foreground UI shows "uploading remaining N chunks").
8. `POST /videos/{id}/finalize` with final `chunk_count`.

Failure modes:
- A PUT fails → retry with exponential backoff (3 attempts). On final failure, surface to user; recording is partially complete but `finalize` is not called.
- App is killed mid-recording → next launch, see if there's a pending upload (local state) and offer to resume / abandon.
- Network drops → uploads pause until reachable; queue keeps draining when network returns.

---

## 7. Reader Flow (informational)

1. `GET /videos/{id}` → `init_get_url`, `metadata_get_url`, `chunk_count`, `finalized`.
2. If `!finalized`, treat as incomplete (refuse playback or play whatever's there at user's option).
3. Download `metadata.json`, find recipient entry for this device, unwrap CEK.
4. Download `init.enc`, decrypt → write to local `init.mp4`.
5. For each `i ∈ [0, chunk_count)`: request batch of GET URLs, download `chunks/<i>.enc`, decrypt, append to local file.
6. Hand off the assembled local file to the player.

(This is the simplest reader. A streaming reader could decrypt chunks in parallel and feed an HLS-style playlist to AVPlayer; that's a v2.)

---

## 8. AWS Punch List (what Franccesco needs to do)

1. Update Lambda code in `infra/aws/lambda_function.py` (draft of changes is in that file, see `# STREAMING:` markers).
2. Add new routes to API Gateway (HTTP API):
   - `POST /videos/{video_id}/parts/init`
   - `POST /videos/{video_id}/parts/media`
   - `POST /videos/{video_id}/parts/metadata`
   - `POST /videos/{video_id}/finalize`
   - `POST /videos/{video_id}/chunks-get`
   All routes target the same Lambda integration as the existing routes.
3. **No new IAM needed.** Lambda already has S3 read/write on the bucket; new keys are under the same `videos/` prefix.
4. **No DynamoDB.** Finalization state lives in `videos/<id>/finalized.json` on S3.
5. **No bucket changes.** Same bucket, new key paths.
6. Optionally bump `URL_EXPIRY_SECONDS` if recordings can run longer than 15 minutes; presigned URLs minted at the start need to outlive the recording. Default 900 s = 15 min is fine for short evidence clips. For 30-min recordings bump to 3600.
7. Smoke test: extend `smoke_test.sh` to walk through the streaming flow end-to-end.

---

## 9. Open Questions

- **Background uploads when app is suspended.** Out of scope for v1. Mobile keeps the screen alive ("uploading…") until the queue drains.
- **Chunk size tuning.** 2 s segments × ~500 KB each is fine for short clips. For long-form recordings revisit.
- **Cleanup of abandoned videos.** Add an S3 lifecycle rule: objects under `videos/*/` with no `finalized.json` after 24 h get deleted. Cheap janitor for orphaned uploads. (Out of v1; tracked here so we don't forget.)
