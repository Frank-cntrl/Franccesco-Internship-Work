# Task #46: Refine Display Name UX During Alpha

**Type:** Enhancement
**Priority:** P2
**Phase:** 2 (Alpha Polish)
**Status:** Pending

---

## Description

The display name (what contacts see as "shared by") is stored on device only for privacy. This is the right approach, but may have UX friction that reduces follow-through.

During Alpha, gather feedback and refine the flow to maximize completion while maintaining privacy.

---

## Current Approach (MVP)

1. User enters display name when first sharing (or during onboarding)
2. Name stored on device only
3. Encrypted and included with each share
4. On reinstall, user re-enters name
5. We never see the name (privacy preserved)

---

## Potential UX Issues to Monitor

- Do users complete the name entry, or abandon?
- Is re-entering name on reinstall frustrating?
- Do users understand why we're asking?
- Is the "import from contacts" helper useful or confusing?

---

## Possible Refinements

1. **Better prompting:** Explain why name matters ("Your mom will see this when you share")
2. **Inline during share:** Ask for name as part of first share, not separate step
3. **Recovery payload:** Optionally include display name in recovery backup
4. **Smart defaults:** Pre-fill from "Me" profile but always confirm
5. **Skip option:** Allow sharing without name? (shows "Someone shared with you")

---

## Success Criteria

- [ ] Alpha users successfully complete display name entry (>90%)
- [ ] User feedback collected on the flow
- [ ] Refinements implemented if needed
- [ ] Privacy stance maintained

---

## Dependencies

- **Blocked by:** #43 (Web Viewer MVP) - need Alpha users first
- **Blocks:** None

---

## Notes

A great tool nobody uses is not a great tool. Balance privacy with usability. Gather real user feedback before over-engineering.
