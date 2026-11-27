# Task #72: Sync Status Accuracy

**Type:** Enhancement
**Priority:** P2
**Phase:** 1D (Upload & Storage)
**Source:** Staff Engineer Validation - Outbound Flow (2026-02-04)

---

## Description

The sync status UI shows an approximation based on chunk count, not actual confirmed uploads. This can be misleading during poor network conditions.

---

## Current State

**File:** `RecordingSession.kt:817`
```kotlin
_syncedDurationMs.value = (chunkIndex + 1) * 2000L  // 2-second chunks
```

This calculates synced duration from chunk index, assuming each chunk is exactly 2 seconds and all prior chunks are confirmed.

**Problem:** If upload of chunk 3 is still in progress when chunk 5 completes, the UI might show "Synced: 10 sec" even though only chunks 0, 1, 2, 4, 5 are confirmed and chunk 3 is still uploading.

---

## Proposed Fix

Track actual confirmed duration from server responses:

```kotlin
// On upload confirmation callback
fun onChunkConfirmed(chunkIndex: Int) {
    confirmedChunks.add(chunkIndex)

    // Find contiguous confirmed range from start
    var contiguousDuration = 0L
    var i = 0
    while (confirmedChunks.contains(i)) {
        contiguousDuration += getChunkDuration(i)
        i++
    }
    _syncedDurationMs.value = contiguousDuration
}
```

This ensures sync status only shows duration that is **guaranteed** to be in the cloud, with no gaps.

---

## Success Criteria

- [ ] Sync status reflects actual confirmed uploads
- [ ] Gaps in upload sequence are handled (don't count past gap)
- [ ] UI updates in real-time as confirmations arrive

---

## Definition of Done

- [ ] Modify sync status calculation to use confirmed chunks
- [ ] Handle non-contiguous confirmations correctly
- [ ] Unit test: confirm chunks out of order, verify correct duration
- [ ] Unit test: gap in confirmations, verify duration stops at gap
- [ ] Integration test: simulate slow network, verify accurate display
- [ ] Runtime test: record with poor network, verify sync status matches reality

---

## Dependencies

- **Blocked by:** None
- **Blocks:** None

---

## Files to Modify

- `witness-validation/app/src/main/java/com/witness/validation/recording/RecordingSession.kt`
- Add tests in `witness-validation/app/src/test/`

---

## References

- Validation report: `docs/research/validation-outbound-flow.md`
- Section: "4.7 Sync Status UI"
