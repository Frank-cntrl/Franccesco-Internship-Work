# Task #73: Handle Zero/Partial Chunks Gracefully

**Type:** Bug
**Priority:** P2
**Phase:** 1E (Playback)
**Source:** Staff Engineer Validation - Inbound Flow (2026-02-04)

---

## Description

When a video has 0 chunks (still recording) or missing chunks (partial upload), the playback experience is poor:
- Video appears in list even with 0 chunks
- Attempting to play shows error
- No indication to user that video is incomplete

---

## Current State

**VideoListActivity:** Shows all videos regardless of chunk count
**VideoPlayerActivity:** Throws exception if no chunks available

---

## Proposed Fix

1. **In video list:** Show upload status indicator
   - "Recording..." for in-progress
   - "Uploading X%" for partial
   - "Ready" for complete

2. **Disable playback** for videos with 0 chunks

3. **Allow playback** for partial videos with warning:
   - "This video is X% uploaded. Some parts may be missing."

---

## Success Criteria

- [ ] Videos with 0 chunks cannot be played (disabled in UI)
- [ ] Videos with partial chunks show warning before play
- [ ] Upload progress visible in video list
- [ ] No crashes when attempting to play incomplete video

---

## Definition of Done

- [ ] Add upload status to VideoInfo model
- [ ] Show status indicator in VideoListActivity
- [ ] Disable play button for 0-chunk videos
- [ ] Add confirmation dialog for partial videos
- [ ] Unit test: 0 chunks -> play button disabled
- [ ] Unit test: partial chunks -> warning shown
- [ ] Integration test: create recording, check list before upload completes
- [ ] Runtime test: record video, kill network, verify list shows partial status

---

## Dependencies

- **Blocked by:** None
- **Blocks:** None

---

## Files to Modify

- `witness-validation/app/src/main/java/com/witness/validation/viewer/VideoListActivity.kt`
- `witness-validation/app/src/main/java/com/witness/validation/viewer/model/VideoInfo.kt`
- `witness-validation/app/src/main/res/layout/item_video.xml`
- Add tests

---

## References

- Validation report: `docs/research/validation-inbound-flow.md`
- Section: "Edge Case Analysis"
