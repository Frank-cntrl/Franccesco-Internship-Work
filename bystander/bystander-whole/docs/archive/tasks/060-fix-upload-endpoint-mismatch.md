# Task #60: Fix Upload/List Endpoint Mismatch

**Type:** Bug (Critical)
**Priority:** P0
**Phase:** 1B
**Status:** Complete

---

## Description

Recordings don't appear in library due to endpoint mismatches between Android client and backend server.

---

## User-Visible Symptoms

1. **"Secured through 00:00"** - sync status never advances because chunks never upload
2. **"Recording saved" toast appears** - local save works, but nothing uploaded
3. **Empty library** - no recordings shown because backend has none
4. **No errors shown to user** - failures are silent

---

## Root Cause Analysis

### 1. Video List Endpoint Mismatch
- **Client calls:** `GET /list` (ViewerApiClient.kt:43)
- **Server has:** `GET /videos` (index.ts:327)
- **Result:** 404, empty library shown

### 2. Chunk Upload Endpoint Mismatch
- **Client calls:** `POST /upload` with multipart form (ChunkUploader.kt:145)
- **Server expects:** `POST /videos/:videoId/chunks/:chunkIndex` with raw binary (index.ts:108)
- **Result:** 404/400, chunks never upload

### 3. Missing Video Registration
- **Client:** Generates videoId locally, never calls `POST /videos`
- **Server:** Expects `POST /videos` before accepting chunks
- **Result:** Backend doesn't know video exists

### 4. Auth Header Mismatch
- **Client sends:** `X-API-Key`
- **Server expects:** `Authorization: Bearer <token>`

---

## Files to Fix

| File | Issue |
|------|-------|
| `viewer/ViewerApiClient.kt` | Change `/list` to `/videos`, add auth |
| `upload/ChunkUploader.kt` | Change `/upload` to `/videos/{id}/chunks/{index}`, raw binary, auth |
| `recording/RecordingSession.kt` | Add `POST /videos` call at recording start |

---

## Success Criteria

- [ ] Recording creates video on backend via `POST /videos`
- [ ] Chunks upload to correct endpoint with auth
- [ ] Library fetches from correct endpoint with auth
- [ ] Recordings appear in library after recording
- [ ] Build passes
- [ ] End-to-end test: Record → Stop → See in Library

---

## Dependencies

- **Blocked by:** None
- **Blocks:** All recording functionality
