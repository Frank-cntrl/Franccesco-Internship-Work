# Task #59 Checkpoint: Wire Video Key Wrapping to Trusted Contacts End-to-End

## Summary

Successfully wired the video key wrapping to trusted contacts end-to-end. This enables the full flow:
1. Record video on Android
2. Wrap video key for trusted contacts at recording START
3. Upload wrapped keys to server
4. Trusted contacts retrieve wrapped keys via inbox API
5. Web viewer decrypts video using unwrapped key

## Changes Made

### Backend: New `POST /videos/:videoId/share-inboxes` Endpoint

**File:** `backend/src/index.ts`

Added new endpoint that:
- Accepts array of `{ inbox_id, wrapped_key }` shares
- Creates inbox records on-the-fly if they don't exist (contact may not have registered yet)
- Upserts into `video_inbox` table (allows retry without duplicates)
- Returns per-inbox success/failure status

```typescript
// Request
POST /videos/{videoId}/share-inboxes
{
  "shares": [
    { "inbox_id": "uuid-1", "wrapped_key": "base64-wrapped-key-1" },
    { "inbox_id": "uuid-2", "wrapped_key": "base64-wrapped-key-2" }
  ]
}

// Response
{
  "video_id": "...",
  "shared_count": 2,
  "results": [
    { "inbox_id": "uuid-1", "status": "success" },
    { "inbox_id": "uuid-2", "status": "success" }
  ]
}
```

### Android: New `WrappedKeyUploader` Service

**File:** `app/src/main/java/com/witness/validation/contacts/WrappedKeyUploader.kt`

New service that:
- Takes wrapped keys from `WrappedKeyStore`
- Uploads them to `POST /videos/:videoId/share-inboxes`
- Uses authentication token from `TokenManager`
- Returns detailed result per inbox

### Android: RecordingSession Integration

**File:** `app/src/main/java/com/witness/validation/recording/RecordingSession.kt`

Modified to:
- Accept optional `authTokenProvider` parameter
- Create `WrappedKeyUploader` instance when auth is available
- Upload wrapped keys in background immediately after wrapping (non-blocking)
- Shutdown uploader on release

### Android: HomeActivity Integration

**File:** `app/src/main/java/com/witness/validation/HomeActivity.kt`

Modified to:
- Pass `tokenManager.getAccessToken()` as auth token provider to RecordingSession

### Fix: ChunkEncryptor Smart Cast

**File:** `app/src/main/java/com/witness/validation/crypto/ChunkEncryptor.kt`

Fixed unrelated compilation error with smart cast in closure.

## End-to-End Flow

```
                    RECORDING DEVICE                           SERVER                           WEB VIEWER
                    ================                           ======                           ==========

1. User creates trusted contact
   - Generate inbox_id (UUID)
   - Generate encryption_key (AES-256)
   - Store locally (encrypted)
   - Generate invite link: #inbox={id}&k={key}
        |
        v
2. User starts recording
   - Generate video_id
   - Generate video_key
   - Wrap video_key for each contact's key
   - Save wrapped keys locally
        |
        +-----> POST /videos/{id}/share-inboxes ------> Store in video_inbox table
        |       { shares: [{ inbox_id, wrapped_key }] }     (inbox_id, video_id, wrapped_key)
        v
3. Record/encrypt/upload video chunks normally
        |
        +-----> POST /videos/{id}/chunks/{n} -------> Store encrypted chunks in R2
        |
        v
4. Recording completes

                                                    5. Contact visits web viewer
                                                       - Extract inbox_id, key from URL fragment
                                                              |
                                                              v
                                              GET /inboxes/{inbox_id}/videos
                                                              |
                                                              v
                                                       Returns: { videos: [{ video_id, wrapped_key, ... }] }
                                                              |
                                                              v
                                                       6. Unwrap video key with inbox key
                                                              |
                                                              v
                                              GET /inboxes/{inbox_id}/videos/{video_id}/chunks
                                                              |
                                                              v
                                                       7. Download and decrypt chunks
                                                              |
                                                              v
                                                       8. Play video
```

## Build Status

```
BUILD SUCCESSFUL in 5s
43 actionable tasks: 10 executed, 33 up-to-date
```

## Privacy Model

The anonymous inbox system preserves privacy:

**What the server knows:**
- User A uploaded video V
- Video V was shared to inbox X, Y, Z
- Inbox X downloaded video V at time T

**What the server does NOT know:**
- Who owns inbox X, Y, Z
- Contact names or relationships
- Who User A shared with

**Under subpoena, we can reveal:**
- User A has an account
- User A uploaded N videos
- Videos were shared to inbox IDs

**We CANNOT reveal:**
- User A shared with Bob, Carol, Dave
- Who owns which inbox
- Contact identities

## Next Steps

1. **Test full flow manually:**
   - Create a trusted contact
   - Record a video
   - Verify wrapped keys are uploaded
   - Open web viewer with invite link
   - Verify video plays

2. **Add retry logic:**
   - If wrapped key upload fails, retry on network restore
   - Use locally saved wrapped keys for retry

3. **UI indicator:**
   - Show user how many contacts will receive this video
   - Show upload status of wrapped keys

## Files Changed

| File | Change |
|------|--------|
| `backend/src/index.ts` | Added `POST /videos/:videoId/share-inboxes` endpoint |
| `app/.../contacts/WrappedKeyUploader.kt` | New service for uploading wrapped keys |
| `app/.../recording/RecordingSession.kt` | Integrated WrappedKeyUploader |
| `app/.../HomeActivity.kt` | Pass auth token provider to RecordingSession |
| `app/.../crypto/ChunkEncryptor.kt` | Fixed smart cast compilation error |
