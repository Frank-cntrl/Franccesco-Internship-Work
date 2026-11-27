# Task #69: Cache Eviction Policy

**Type:** Enhancement
**Priority:** P1
**Phase:** 1E (Playback)
**Source:** Staff Engineer Validation - Inbound Flow (2026-02-04)

---

## Description

`SecureChunkCache` has no eviction policy. Without automatic cleanup (see #67), the cache will grow unbounded until device storage is full.

Need LRU (Least Recently Used) eviction when cache exceeds a configurable threshold.

---

## Current State

**File:** `SecureChunkCache.kt`
- Chunks stored in `{cacheDir}/witness-secure-cache/{videoId}/`
- No size tracking
- No eviction logic
- Relies on Android system cache cleanup (unreliable timing)

---

## Proposed Implementation

1. Track total cache size and per-video last access time
2. When cache exceeds threshold, evict oldest videos first
3. Configurable threshold (default: 500MB or 1GB)
4. Evict entire videos, not individual chunks (simpler, maintains playability)

```kotlin
class SecureChunkCache(...) {
    private val maxCacheSizeBytes: Long = 500 * 1024 * 1024  // 500MB default

    fun storeChunk(...) {
        // Store chunk
        // Update last access time for video
        // Check if eviction needed
        evictIfNeeded()
    }

    private fun evictIfNeeded() {
        while (getTotalCacheSize() > maxCacheSizeBytes) {
            val oldestVideo = getOldestAccessedVideo()
            clearVideoCache(oldestVideo)
        }
    }
}
```

---

## Success Criteria

- [ ] Cache size stays within configured limit
- [ ] Oldest accessed videos evicted first
- [ ] Recently viewed videos preserved
- [ ] Eviction doesn't corrupt remaining cache

---

## Definition of Done

- [ ] Add cache size tracking in SecureChunkCache
- [ ] Add last-access timestamp tracking per video
- [ ] Implement LRU eviction logic
- [ ] Make threshold configurable (default 500MB)
- [ ] Unit test: cache respects size limit
- [ ] Unit test: LRU order is correct
- [ ] Unit test: eviction removes entire video (not partial)
- [ ] Integration test: fill cache past limit, verify eviction
- [ ] Integration test: verify recently viewed videos NOT evicted
- [ ] Runtime test: monitor cache directory size over multiple playbacks

---

## Dependencies

- **Blocked by:** #67 (offline replay broken - must fix that first, otherwise no cache to evict)
- **Blocks:** None

---

## Files to Modify

- `witness-validation/app/src/main/java/com/witness/validation/viewer/cache/SecureChunkCache.kt`
- Add tests in `witness-validation/app/src/test/` and `androidTest/`

---

## References

- Validation report: `docs/research/validation-inbound-flow.md`
- Section: "Missing Verification Steps" - "Cache eviction policy not implemented"
