# Task #67: Offline Replay Broken by Cache Cleanup

**Type:** Bug
**Priority:** P0
**Phase:** 1E (Playback)
**Source:** Staff Engineer Validation - Inbound Flow (2026-02-04)

---

## Description

The design claims users can replay videos offline after initial viewing. However, `VideoPlayerActivity.onDestroy()` calls `reconstructor.cleanupCache(videoId)` which deletes all cached chunks when playback ends.

This means:
1. User watches video (chunks downloaded and cached)
2. User closes video player
3. `onDestroy()` clears the cache
4. User goes offline
5. User cannot replay video (chunks deleted)

---

## Reproduction

1. Install app on device with network
2. Login and view a video (chunks download)
3. Close the video player (return to library)
4. Enable airplane mode
5. Try to play the same video
6. **Observed:** Video fails to load (chunks not cached)
7. **Expected:** Video plays from cache

---

## Root Cause

**File:** `VideoPlayerActivity.kt:358`
```kotlin
override fun onDestroy() {
    super.onDestroy()
    player?.release()
    player = null
    reconstructor.cleanupCache(videoId)  // <-- This defeats offline replay
}
```

---

## Proposed Fix

Remove automatic cache cleanup on playback end. Instead:
1. Keep encrypted chunks in cache after playback
2. Implement LRU eviction when cache exceeds threshold (separate task #69)
3. Only delete cache when user explicitly deletes video OR on eviction

```kotlin
override fun onDestroy() {
    super.onDestroy()
    player?.release()
    player = null
    // Don't cleanup cache - needed for offline replay
    // reconstructor.cleanupCache(videoId)
}
```

---

## Success Criteria

- [ ] User can replay video offline after initial viewing
- [ ] Cache persists across app restarts
- [ ] Cache persists after activity destroyed
- [ ] No memory leaks from cached data

---

## Definition of Done

- [ ] Remove `cleanupCache()` call from `onDestroy()`
- [ ] Unit test: cache persists after VideoPlayerActivity destroyed
- [ ] Integration test: offline replay works
  1. Download video while online
  2. Close player
  3. Go offline
  4. Reopen video
  5. Verify plays from cache
- [ ] Runtime test on device: verify offline replay manually
- [ ] Verify no regression in online playback

---

## Dependencies

- **Blocked by:** None
- **Blocks:** None
- **Related:** #69 (cache eviction policy - without it, cache grows unbounded)

---

## Files to Modify

- `witness-validation/app/src/main/java/com/witness/validation/viewer/VideoPlayerActivity.kt`
- Add integration test in `witness-validation/app/src/androidTest/`

---

## References

- Validation report: `docs/research/validation-inbound-flow.md`
- Section: "Post-Playback State" and "Offline Replay"
