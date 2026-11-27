# Task #74: Download Retry Logic

**Type:** Enhancement
**Priority:** P2
**Phase:** 1E (Playback)
**Source:** Staff Engineer Validation - Inbound Flow (2026-02-04)

---

## Description

When a chunk download fails during video preparation, the current implementation throws an exception and shows a toast. There's no automatic retry with backoff.

The upload path has robust retry logic (`UploadManager.kt:284-422`); the download path should have similar resilience.

---

## Current State

**File:** `VideoReconstructor.kt` and `ViewerApiClient.kt`
- Single attempt per chunk
- Failure throws exception
- User must manually retry (close and reopen video)

---

## Proposed Fix

Add retry logic similar to upload:
1. Exponential backoff (1s, 2s, 4s, max 30s)
2. Max 3 retries per chunk
3. Network restoration signal to interrupt backoff
4. Progress indicator during retry

```kotlin
suspend fun downloadChunkWithRetry(
    videoId: String,
    chunkIndex: Int,
    maxRetries: Int = 3
): ByteArray {
    var lastException: Exception? = null
    var delay = 1000L

    repeat(maxRetries) { attempt ->
        try {
            return downloadChunk(videoId, chunkIndex)
        } catch (e: IOException) {
            lastException = e
            if (attempt < maxRetries - 1) {
                delay(delay)
                delay = minOf(delay * 2, 30_000L)
            }
        }
    }
    throw lastException ?: IOException("Download failed")
}
```

---

## Success Criteria

- [ ] Transient failures automatically retried
- [ ] Exponential backoff between retries
- [ ] User sees retry progress indicator
- [ ] After max retries, clear error message

---

## Definition of Done

- [ ] Implement retry wrapper for chunk downloads
- [ ] Add progress callback for retry status
- [ ] Update UI to show "Retrying..." during backoff
- [ ] Unit test: mock failure then success, verify retry
- [ ] Unit test: verify backoff timing
- [ ] Unit test: max retries reached, verify exception
- [ ] Integration test: flaky network simulation
- [ ] Runtime test: throttle network, verify recovery

---

## Dependencies

- **Blocked by:** None
- **Blocks:** None

---

## Files to Modify

- `witness-validation/app/src/main/java/com/witness/validation/viewer/ViewerApiClient.kt`
- `witness-validation/app/src/main/java/com/witness/validation/viewer/VideoReconstructor.kt`
- Add tests

---

## References

- Validation report: `docs/research/validation-inbound-flow.md`
- Upload retry logic: `UploadManager.kt:284-422`
