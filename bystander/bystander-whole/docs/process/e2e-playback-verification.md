# E2E Playback Verification Checklist

## How to Capture Logs

**Android (logcat):**
```bash
adb logcat -c && adb logcat | grep -E "(VideoPlayerActivity|VideoListActivity|ViewerApiClient|VideoReconstructor|DecryptingDataSource|ExoPlayer|RecordingSession)"
```

**Backend (Cloudflare):**
```bash
cd witness-validation/backend && npx wrangler tail
```

---

## Step-by-Step Verification

### 1. VIDEO LIST (when opening Media Library)

**Backend logs (wrangler tail):**
```
[GET /videos] userId=xxx, count=N
  video: id=16eeac5c..., total_chunks=3, status=uploading
  video: id=aefaf2d0..., total_chunks=9, status=uploading
```
✅ **PASS if:** `total_chunks` shows actual counts (not null, not 0 when chunks exist)

**Android logs:**
```
D/ViewerApiClient: Fetched N videos from backend
D/ViewerApiClient: DEBUG listVideos: server_id=xxx, client_id=xxx
D/VideoListActivity: Found N local keys: [...]
D/VideoListActivity: DEBUG video parse: id=16eeac5c..., chunkCount=3, rawTimestamp=1770250020534, parsedTimestamp=1770250020534, hasKey=true
```
✅ **PASS if:**
- `chunkCount` matches backend `total_chunks`
- `parsedTimestamp` equals `rawTimestamp` (Unix timestamp parsed correctly)
- `hasKey=true` for videos recorded on this device

---

### 2. VIDEO PLAYBACK INITIALIZATION (when tapping a video)

**Android logs:**
```
D/VideoPlayerActivity: DEBUG VideoPlayerActivity: received videoId=xxx, keyId=yyy
D/VideoPlayerActivity: DEBUG loadAndPlay: starting for videoId=xxx, keyId=yyy
D/VideoPlayerActivity: DEBUG loadAndPlay: calling prepareForPlayback
D/VideoReconstructor: DEBUG prepareForPlayback: videoId=xxx, keyId=yyy
D/VideoReconstructor: DEBUG prepareForPlayback: key loaded successfully for keyId=yyy
```
✅ **PASS if:** Key loaded successfully (not "FAILED - no key found")

---

### 3. CHUNK DOWNLOAD & CACHE

**Android logs:**
```
D/VideoReconstructor: Downloaded chunk 0: 5252986 bytes
D/VideoReconstructor: Chunk 0 cached securely (GPS:✓ Sensors:✗)
D/VideoReconstructor: Downloaded chunk 1: 4969439 bytes
D/VideoReconstructor: Chunk 1 cached securely (GPS:✗ Sensors:✗)
...
D/VideoPlayerActivity: DEBUG loadAndPlay: prepareForPlayback complete, chunkCount=N
```
✅ **PASS if:** All chunks downloaded and cached

---

### 4. PLAYER INITIALIZATION

**Android logs:**
```
D/VideoPlayerActivity: DEBUG loadAndPlay: hiding loading overlay, initializing player
D/VideoPlayerActivity: DEBUG initializePlayer: adding chunk 0 with uri=witness://chunk/xxx/0
D/VideoPlayerActivity: DEBUG initializePlayer: adding chunk 1 with uri=witness://chunk/xxx/1
...
D/VideoPlayerActivity: DEBUG loadAndPlay: player initialized with N chunks
```
✅ **PASS if:** All chunks added to player

---

### 5. EXOPLAYER STATE MACHINE

**Android logs:**
```
D/VideoPlayerActivity: DEBUG ExoPlayer state changed: BUFFERING
D/VideoPlayerActivity: DEBUG ExoPlayer state changed: READY
D/VideoPlayerActivity: DEBUG onStart: playWhenReady=false (user must tap play)
D/VideoPlayerActivity: DEBUG PlayerView visibility=0, width=XXX, height=YYY
```
✅ **PASS if:**
- State reaches READY (not stuck in BUFFERING or IDLE)
- PlayerView visibility=0 (VISIBLE)
- PlayerView width/height > 0

---

### 6. DECRYPTION (when play button tapped)

**Android logs:**
```
D/DecryptingDataSource: DEBUG open() called: chunk=0, video=xxx, uri=witness://chunk/xxx/0
D/DecryptingDataSource: DEBUG cache read: chunk=0, encryptedSize=5252986
D/DecryptingDataSource: DEBUG decryptChunk: chunk=0, encryptedSize=5252986
D/DecryptingDataSource: DEBUG decryptChunk: nonceSize=12, ciphertextSize=5252974
D/DecryptingDataSource: DEBUG decryptChunk: derived key for chunk 0
D/DecryptingDataSource: DEBUG decryptChunk: decrypted chunk 0, plaintextSize=5252958
D/DecryptingDataSource: DEBUG decryptChunk: first 8 bytes: 00 00 00 18 66 74 79 70
D/DecryptingDataSource: Opened chunk 0: 5252385 bytes decrypted
```
✅ **PASS if:**
- Cache read succeeds
- Decryption succeeds
- First 8 bytes contain `66 74 79 70` (ASCII "ftyp" = valid MP4)

---

### 7. VIDEO RENDERING (THE CRITICAL NEW LOGS)

**Android logs:**
```
I/VideoPlayerActivity: DEBUG Video size: 1920x1080, pixelRatio=1.0
D/VideoPlayerActivity: DEBUG Surface size: 1080x720
D/VideoPlayerActivity: DEBUG isPlaying changed: true
I/VideoPlayerActivity: DEBUG FIRST FRAME RENDERED - video is visually displaying
```
✅ **PASS if:**
- Video size > 0x0
- Surface size > 0x0
- isPlaying=true
- **FIRST FRAME RENDERED appears** ← This is the key indicator!

❌ **FAIL if:**
- `WARNING: Video size is 0x0` appears
- `WARNING: Surface size is 0x0` appears
- `FIRST FRAME RENDERED` never appears
- `ExoPlayer ERROR` appears

---

## Failure Diagnosis Guide

| Symptom | Likely Cause | Check |
|---------|-------------|-------|
| `chunkCount=0` in list | Backend not returning COALESCE result | Backend logs show `total_chunks=null`? |
| `hasKey=false` | Key not saved during recording | Was recording done on this device? |
| `FAILED - no key found` | Key lookup using wrong ID | Does keyId match client_id? |
| Stuck in BUFFERING | Download failed or slow network | Check "Downloaded chunk X" logs |
| READY but no FIRST FRAME | Surface/rendering issue | Check video/surface size logs |
| Video size 0x0 | Codec issue or corrupt data | Check "first 8 bytes" for ftyp |
| ExoPlayer ERROR | Various | Error message will specify |
