# Task #47: Web Viewer Research Spike

**Type:** Research
**Priority:** P0
**Phase:** 1W (Watcher Loop)
**Status:** Done
**Parent Epic:** #43
**Owner:** Explore persona

---

## Description

Answer unknowns before starting web viewer implementation. This spike de-risks the build.

---

## Questions to Answer

1. **Current deployment state**
   - Is web viewer deployed anywhere?
   - What URL?
   - What's working vs. broken?

2. **Backend capabilities**
   - Does `/inboxes/:id/videos` endpoint exist and work?
   - What does it return?
   - Does it support sharer identity?

3. **Existing code assessment**
   - How much of `web-viewer/viewer.js` is usable?
   - What's the gap between current (key-in-fragment) and target (authenticated)?

4. **Android video codec**
   - What codec/container does Android app produce?
   - Test playback in Mobile Safari, Mobile Chrome, Desktop Chrome
   - Any compatibility issues?

5. **Email service options**
   - SendGrid vs Resend vs other?
   - Pricing, ease of integration
   - Recommendation

---

## Deliverables

- [x] Written answers to all questions above → see `docs/research/047-web-viewer-research-findings.md`
- [x] Recommendation on reuse vs. rebuild for existing web viewer code → 80% reusable
- [x] Codec compatibility test results → H.264/AAC MP4, compatible with all browsers
- [x] Email service recommendation → Resend (simpler API, lower cost)

---

## Success Criteria

- [x] All unknowns resolved with documented answers
- [x] Clear path forward for implementation

---

## Definition of Done

Research complete, findings documented, ready to proceed with implementation tasks.

---

## Dependencies

- **Blocked by:** None
- **Blocks:** All other #43 sub-tasks
