# Task #68: Clear Keys After Playback

**Type:** Security
**Priority:** P1
**Phase:** 1E (Playback)
**Source:** Staff Engineer Validation - Inbound Flow (2026-02-04)

---

## Description

After video playback ends, `keyManager.clearKeys()` is not called. This leaves the video key lingering in memory longer than necessary, increasing the attack window for memory dump attacks.

The chunk keys are properly zeroed after each decrypt operation, but the video key (from which chunk keys are derived) stays in memory until the next video is played or the app is killed.

---

## Current State

**File:** `VideoPlayerActivity.kt:350-359`
```kotlin
override fun onDestroy() {
    super.onDestroy()
    player?.release()
    player = null
    reconstructor.cleanupCache(videoId)
    // Missing: reconstructor.keyManager.clearKeys()
}
```

**KeyManager has the method (`KeyManager.kt:198-203`):**
```kotlin
fun clearKeys() {
    videoKey?.fill(0)
    videoKey = null
    // ... clears other keys
}
```

---

## Proposed Fix

Call `clearKeys()` when playback ends:

```kotlin
override fun onDestroy() {
    super.onDestroy()
    player?.release()
    player = null
    reconstructor.keyManager.clearKeys()  // Add this
    // Note: Don't cleanup cache per #67
}
```

---

## Success Criteria

- [ ] Video key zeroed when playback activity destroyed
- [ ] No keys lingering in memory after playback
- [ ] Subsequent playback still works (keys re-derived from storage)

---

## Definition of Done

- [ ] Add `clearKeys()` call in `onDestroy()`
- [ ] Unit test: verify `clearKeys()` called when activity destroyed
- [ ] Unit test: verify video key ByteArray is zeroed
- [ ] Integration test: play video, close, play again - still works
- [ ] Runtime test: use memory profiler to verify no key data after close

---

## Dependencies

- **Blocked by:** None
- **Blocks:** None
- **Related:** #67 (both modify onDestroy, coordinate changes)

---

## Files to Modify

- `witness-validation/app/src/main/java/com/witness/validation/viewer/VideoPlayerActivity.kt`
- Add unit test in `witness-validation/app/src/test/`

---

## References

- Validation report: `docs/research/validation-inbound-flow.md`
- Section: "Post-Playback Security Check"
