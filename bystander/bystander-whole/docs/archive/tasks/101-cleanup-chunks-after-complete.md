# Task #101: Clean Up Chunks Table After Video Completion

**Priority:** P3 (Low - Optimization)
**Status:** Open
**Created:** 2026-02-06

## Problem

The `chunks` table tracks uploaded chunks during video upload for:
- Resume capability (identify gaps if upload interrupted)
- Progress tracking

After `completeVideo()` is called, this data becomes redundant because:
1. `videos.total_chunks` stores the final count
2. Blob keys are deterministic: `${videoId}/chunk_${padded_num}.enc`
3. Gap detection is no longer needed (video is complete)

## Proposed Solution

After successful `completeVideo()`:
```sql
DELETE FROM chunks WHERE video_id = ?
```

This could be done:
- Synchronously in completeVideo handler (simplest)
- Asynchronously via scheduled cleanup job (if concerned about latency)

## Benefits

- Reduces database size over time
- No functional loss (blob keys computable from video ID + total_chunks)
- Cleaner data model

## Risks

- If we ever need chunk-level metadata (unlikely), it would be lost
- Minor: slightly slower completeVideo if done synchronously

## Definition of Done

- [ ] Backend deletes chunks rows after successful completeVideo
- [ ] Unit test confirms cleanup
- [ ] Verify no downstream code depends on chunks table for completed videos

## Notes

R2 deletion already uses prefix-based approach (`${videoId}/`), so this is purely about database cleanup.
