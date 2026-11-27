# Task #62: Fix Stop Recording Feedback Color

**Type:** Bug / UX
**Priority:** P1
**Phase:** 1B
**Status:** Pending

---

## Description

When holding to stop recording, the visual feedback uses yellow coloration which doesn't match Witness brand/style. Should use consistent color palette.

---

## Reproduction Steps

1. Start recording
2. Hold the stop button for 500ms
3. **Observed:** Yellow color feedback during hold
4. **Expected:** Color should match Witness design system (likely red or the existing button color)

---

## Current Behavior

- Stop hold feedback uses yellow/amber color
- Doesn't match Witness red (#DC2626) brand color
- Feels inconsistent with rest of UI

---

## Expected Behavior

- Use Witness red or a variation for stop feedback
- Or use white/neutral if red is too alarming
- Must be consistent with design system

---

## Design Context

Witness uses:
- Primary red: #DC2626 (witness_red)
- Background dark: #121212
- Status indicators: green for good, red for recording

For "stopping" action, consider:
- Red progress ring (matches recording state)
- White progress ring (neutral, visible)
- NOT yellow (no precedent in design system)

---

## Files to Modify

- `witness-validation/app/src/main/res/drawable/hold_progress_ring.xml` - Check/update color
- `witness-validation/app/src/main/java/com/witness/validation/HomeActivity.kt` - If color set programmatically

---

## Success Criteria

- [ ] Stop hold feedback uses consistent brand color
- [ ] Visually distinct from emergency alert feedback (if different)
- [ ] Build passes

---

## Dependencies

- **Blocked by:** None
- **Blocks:** None
