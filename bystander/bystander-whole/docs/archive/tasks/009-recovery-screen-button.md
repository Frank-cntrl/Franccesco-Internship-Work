# Task #9: Fix Recovery Screen Button Hidden by Android Nav Bar

**Type:** Bug
**Priority:** P1
**Phase:** 1B (Security Setup)
**Status:** Pending

---

## Description

The recovery screen's "Continue" button is covered by the Android OS navigation bar, blocking users from completing the recovery flow.

---

## Reproduction

1. Create new account or trigger recovery key display screen
2. Observe the "Continue" button at bottom of screen
3. Attempt to tap the Continue button

---

## Observed Behavior

- Continue button not visible - cannot scroll to reach it
- Yellow warning box content cuts off after "we cannot."
- Content (title + key display + warning box + checkbox + button) exceeds screen height
- Screen is NOT scrollable - no way to reach the button
- Previous fix attempt (WindowInsets padding) did not solve - content simply doesn't fit

---

## Expected Behavior

The Continue button should be fully visible and the entire screen content accessible (via scroll if needed).

---

## Context

Found during e2e testing on physical device. The recovery flow is critical - users must be able to save their recovery key or they risk losing access to all their evidence permanently.

**Root cause:** Layout content exceeds screen height and there is no ScrollView. WindowInsets fix alone is insufficient - the content itself overflows.

---

## Success Criteria

- [x] Recovery screen button reachable (scrollable)
- [ ] Button not obscured by Android nav bar (UX polish)
- [ ] Yellow warning text not cut off
- [ ] Tested on at least 2 different device configurations
- [ ] Recovery flow completable end-to-end

---

## Definition of Done

User can complete full recovery flow without UI elements being hidden. Build passes, tests pass.

---

## Dependencies

- **Blocked by:** None
- **Blocks:** #8 (Research recovery mechanisms)

---

## Notes

- Root cause: Content height exceeds screen, no scroll capability
- Previous attempt (commit 328d8e8) added WindowInsets padding but didn't fix overflow
- Fix needed: Wrap content in ScrollView (NestedScrollView for ConstraintLayout)
- Keep the Continue button pinned at bottom, scroll content above it
- Check `RecoveryKeyDisplayActivity` and `activity_recovery_key_display.xml`
- Test on small screen device where content overflows

---

## Acceptance Test History

**2026-02-03:** Failed acceptance test
- Commits c8866e5 (scrollable) and c8efe3e (maxWidth fix) attempted fix
- Warning text UI still has issues on device (Samsung S9)
- Deferring to fix later

**2026-02-03 (later):** Partial success
- Recovery screen button now reachable via scroll
- Nav bar still obscures button (UX issue, not blocking)
- Yellow warning section still cuts off text (visual bug)
- E2E recovery flow not yet validated
- **Status: Usable but not polished**
