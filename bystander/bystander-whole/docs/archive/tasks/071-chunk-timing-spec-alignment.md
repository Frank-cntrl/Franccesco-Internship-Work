# Task #71: Chunk Timing Spec Alignment

**Type:** Tech Debt
**Priority:** P2
**Phase:** 1D (Upload & Storage)
**Source:** Staff Engineer Validation - Outbound Flow (2026-02-04)

---

## Description

The technical spec and implementation have different chunk timing values. Need to either update the spec to match implementation or change implementation to match spec.

| Chunk | Spec (tech-spec.md §3.3) | Implementation (SegmentMuxer.kt) |
|-------|--------------------------|----------------------------------|
| First | 2-3 seconds | 2.5 seconds |
| Subsequent | 5-10 seconds | 2 seconds |

The implementation choice (2-second chunks) is actually reasonable - it aligns with keyframe interval and reduces data loss on seizure. But it doesn't match the spec.

---

## Recommendation

**Update spec to match implementation.** The 2-second chunk size has benefits:
- Aligns with 2-second keyframe interval (cleaner boundaries)
- Less data loss if phone seized (max 2 sec vs max 10 sec)
- More frequent sync status updates

Document the rationale in the spec.

---

## Current State

**Spec (`docs/specs/technical-spec.md` §3.3):**
```
First chunk: Upload as soon as 2-3 seconds of video is captured.
Subsequent chunks: 5-10 second intervals
```

**Implementation (`SegmentMuxer.kt:48-49`):**
```kotlin
private val targetSegmentDurationMs: Long = 2000,
private val firstChunkDurationMs: Long = 2500,
```

---

## Success Criteria

- [ ] Spec and implementation match
- [ ] Rationale for chunk timing documented
- [ ] No behavioral changes needed (just documentation)

---

## Definition of Done

- [ ] Update `docs/specs/technical-spec.md` §3.3 with actual values
- [ ] Add rationale explaining why 2-second chunks
- [ ] Review for any other spec sections that reference chunk timing
- [ ] No code changes needed (implementation is correct)

---

## Dependencies

- **Blocked by:** None
- **Blocks:** None

---

## Files to Modify

- `docs/specs/technical-spec.md`

---

## References

- Validation report: `docs/research/validation-outbound-flow.md`
- Section: "4.2 Encoding & Chunking"
