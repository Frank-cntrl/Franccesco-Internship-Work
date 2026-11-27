# Task #76: Audio+Video Crash Resilience

**Type:** Enhancement
**Priority:** P3
**Phase:** 1C (Recording)
**Source:** Staff Engineer Validation - Outbound Flow (2026-02-04)

---

## Description

Video-only recording uses FragmentedMP4 which loses max 1 second on crash. Audio+video recording uses MediaMuxer which loses the entire current segment (up to 2.5 seconds) on crash.

This is a trade-off documented in the code, but could be improved.

---

## Current State

**File:** `SegmentMuxer.kt:25-31`
```kotlin
// Video-only: FragmentedMp4Writer - fragments every 1 second
// Audio+video: MediaMuxer - full segment lost on crash
```

**Fragment timing:** 1 second (`SegmentMuxer.kt:57-58`)

---

## Options

1. **Accept trade-off** - Document in user-facing docs that audio recording may lose more data on crash
2. **Investigate fMP4 with audio** - Some fMP4 implementations support audio tracks
3. **Dual-track approach** - Write audio separately with more frequent commits

---

## Recommendation

For P3, accept the trade-off and document it. Audio+video crash resilience is a nice-to-have, not critical. Users who need maximum resilience can use video-only mode.

---

## Success Criteria (if implementing)

- [ ] Audio+video crash loses max 1 second (same as video-only)
- [ ] Audio/video sync maintained
- [ ] No quality degradation

---

## Definition of Done (minimal - documentation only)

- [ ] Document trade-off in user guide
- [ ] Add in-app hint when selecting audio recording: "Note: crash recovery may lose up to 2.5 seconds with audio"

---

## Dependencies

- **Blocked by:** None
- **Blocks:** None

---

## Files to Modify (documentation approach)

- User documentation
- Recording settings UI (tooltip/hint)

---

## References

- Validation report: `docs/research/validation-outbound-flow.md`
- Section: "6.1 Crash Resilience Detail"
