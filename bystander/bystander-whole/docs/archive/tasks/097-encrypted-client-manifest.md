# Task #97: Encrypted Client Manifest for Video Metadata

## Status: BACKLOG

## Priority: P2 (Privacy Enhancement)

## Problem

Currently the server stores metadata about videos that it doesn't need to see:
- `created_at` - server timestamp when video registered
- `client_id` - contains recording timestamp and timezone (e.g., `20260204-193951-9ce8-m0500`)
- `completed_at` - when upload finished
- `total_chunks` - chunk count
- `status` - recording state

This metadata leaks:
- When user recorded (timing correlation)
- User's timezone (rough location)
- Recording patterns

## Solution

The app creates an encrypted manifest containing all UX metadata. Server stores it as an opaque blob.

### Server knows (after change):
```
user_id: "abc123"
videos: ["uuid1", "uuid2", "uuid3"]  <- random, no timestamps
manifest_blob: <encrypted bytes>     <- can't read
chunk_blobs: <encrypted bytes>       <- can't read
```

### Inside encrypted manifest (client only):
```json
{
  "version": 1,
  "videos": [
    {
      "id": "uuid1",
      "recordedAt": 1707012345000,
      "timezone": "America/Los_Angeles",
      "displayName": "Traffic stop on Main St",
      "chunkCount": 4,
      "durationMs": 45000,
      "hasGps": true,
      "hasProvenance": true
    }
  ]
}
```

### Flow:
1. Record video → generate random UUID (no timestamp in ID)
2. Finish recording → update local manifest, encrypt with user key, upload
3. Open Media Library → download manifest, decrypt, display list
4. Tap video → download chunks using UUID

## Schema Changes

### Remove from `videos` table:
- `client_id`
- `created_at`
- `completed_at`
- `status`
- `total_chunks`

### Keep in `videos` table:
- `id` (random UUID)
- `user_id` (for access control)

### Add new table:
```sql
CREATE TABLE user_manifests (
  user_id TEXT PRIMARY KEY,
  encrypted_blob BLOB NOT NULL,
  updated_at INTEGER NOT NULL
);
```

## Challenges

1. **Multi-device sync**: If user records on phone A and phone B, manifests diverge
   - Solution: Merge strategy on conflict (union of videos, latest metadata wins)

2. **Manifest corruption**: If manifest is lost, videos still exist but no metadata
   - Solution: Can reconstruct minimal manifest from video IDs + provenance data inside chunks

3. **Migration**: Existing videos have metadata in server DB
   - Solution: One-time migration that builds manifest from existing data, then removes server-side metadata

4. **Manifest size**: Could grow large with many videos
   - Solution: Pagination or lazy loading if needed

## Implementation Steps

1. [ ] Design manifest JSON schema
2. [ ] Create `user_manifests` table and API endpoints
3. [ ] Android: Local manifest storage and encryption
4. [ ] Android: Manifest sync on app open
5. [ ] Android: Update manifest after recording
6. [ ] Migration script for existing users
7. [ ] Remove unused columns from `videos` table
8. [ ] Update video list UI to use manifest data

## Security Considerations

- Manifest encrypted with key derived from user's master key
- Server cannot read manifest contents
- Manifest deletion = metadata loss (videos still playable, just no friendly names)

## Related

- Current video ID format: `RecordingSession.generateVideoId()`
- Current video list: `VideoListActivity`, `VideoInfo` model
- Provenance data inside chunks already contains timestamp/location
