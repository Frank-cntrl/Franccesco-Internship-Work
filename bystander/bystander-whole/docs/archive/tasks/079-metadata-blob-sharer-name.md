# Task #79: Implement metadata_blob for Sharer Name Display

**Type:** Bug
**Priority:** P0
**Phase:** 1W (Watcher Loop)
**Blocks:** #57 (Acceptance Test)

## Problem

Web viewer shows "Share abc12345" instead of actual sharer names because the `metadata_blob` column is completely missing from the implementation.

**Found by:** Sharing Validation Agents A, C, D (2026-02-04)
**Reports:**
- docs/research/validation-sharer-outbound.md
- docs/research/validation-claim-view.md
- docs/research/validation-multi-share.md

## Root Cause

The design in `048-web-viewer-auth-design.md` specifies encrypted sharer name in metadata_blob, but:

1. **Database:** `video_inbox_links` table has no `metadata_blob` column
2. **Backend Write:** `POST /videos/:videoId/share-inboxes` ignores metadata_blob field
3. **Backend Read:** `GET /inboxes/:id/videos` doesn't return metadata_blob
4. **Android:** VideoMetadataEncryptor exists but isn't wired to share flow

The web viewer code already handles decryption - the data just never arrives.

## Success Criteria

- [ ] Database migration adds `metadata_blob TEXT` column to `video_inbox_links`
- [ ] Backend accepts metadata_blob in video sharing endpoint
- [ ] Backend returns metadata_blob in video list response
- [ ] Android encrypts and sends sharer display name when sharing
- [ ] Web viewer displays actual sharer name (not "Share abc...")

## Implementation

### 1. Database Migration

```sql
-- migrations/00X_add_metadata_blob.sql
ALTER TABLE video_inbox_links ADD COLUMN metadata_blob TEXT;
```

### 2. Backend Changes

**Write path** (`index.ts` around line 518):
```typescript
// Accept metadata_blob in request body
const { inbox_id, wrapped_key, metadata_blob } = body;

// Include in INSERT
INSERT INTO video_inbox_links (video_id, inbox_id, wrapped_key, metadata_blob, created_at)
VALUES (?, ?, ?, ?, ?)
```

**Read path** (`inbox.ts` around line 265):
```typescript
// Include metadata_blob in SELECT
SELECT vil.video_id, vil.wrapped_key, vil.metadata_blob, ...
```

### 3. Android Changes

Wire `VideoMetadataEncryptor` to the share flow:
- When creating share, encrypt display name with video key
- Include in API request to share-inboxes endpoint

### 4. No Web Viewer Changes

The web viewer already has code to decrypt and display metadata_blob - it just receives undefined currently.

## Testing

1. Share a video from Android
2. Claim share on web viewer
3. Verify sharer name displays correctly
4. Verify name decryption works (not just passed in plaintext)

## Dependencies

- Blocked by: none
- Blocks: #57 (the team Acceptance Test)
