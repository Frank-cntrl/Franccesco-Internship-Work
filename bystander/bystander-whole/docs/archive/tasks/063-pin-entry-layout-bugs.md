# Task #63: PIN Entry Screen Layout Bugs

**Type:** Bug / UX
**Priority:** P1
**Phase:** 1B (Security Setup)
**Status:** Pending

---

## Description

PIN entry screen has multiple layout issues that make it difficult to use and look unprofessional.

---

## Issues Identified

### 1. PIN Dots Wrap
- The circular dots indicating entered PIN digits wrap to next line
- Should stay on single row
- Makes the UI look broken

### 2. "Attempts Remaining" Text Overlaps
- After failed attempts, the "X attempts remaining" text overlaps with the number pad
- Text should have proper spacing/positioning
- Currently illegible

### 3. Touch Input Recognition Issues
- Number pad buttons sometimes don't register taps correctly
- May be hit target size issue or touch detection offset
- User has to tap multiple times or tap in unexpected locations

---

## Reproduction Steps

1. Enable PIN protection
2. Lock the app and reopen
3. Try to enter PIN
4. **Observed:**
   - Dots wrap if too many
   - After failed attempt, "attempts remaining" overlaps numbers
   - Tapping numbers sometimes doesn't register

---

## Expected Behavior

- PIN dots stay in single centered row
- "Attempts remaining" text has proper spacing, no overlap
- Number pad buttons register taps reliably with proper hit targets (minimum 48dp)

---

## Files to Review

- `witness-validation/app/src/main/res/layout/activity_pin_entry.xml` (or similar)
- `witness-validation/app/src/main/java/com/witness/validation/auth/PinEntryActivity.kt` (or similar)

---

## Success Criteria

- [ ] PIN dots display in single row (up to 6+ digits)
- [ ] "Attempts remaining" text never overlaps other elements
- [ ] All number buttons register taps reliably
- [ ] Hit targets are minimum 48dp
- [ ] Layout works on various screen sizes
- [ ] Build passes

---

## Dependencies

- **Blocked by:** None
- **Blocks:** None

---

## Device Info

- Tested on: Samsung Galaxy S9 (SM-G960U), Android 10
