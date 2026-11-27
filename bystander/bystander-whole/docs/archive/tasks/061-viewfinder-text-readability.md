# Task #61: Improve Viewfinder Text Readability

**Type:** Bug / UX
**Priority:** P1
**Phase:** 1B
**Status:** Pending

---

## Description

Secondary text overlaid on the camera viewfinder is hard to read. Text needs better contrast/visibility against varying camera backgrounds.

---

## Reproduction Steps

1. Open app (camera viewfinder shows)
2. Look at instruction text below record button ("Tap to record", "Hold for emergency")
3. **Observed:** Text is hard to read against camera background
4. **Expected:** Text should be clearly readable regardless of what camera sees

---

## Current Behavior

- Text color: `@color/text_secondary` and `@color/text_tertiary`
- No text shadow or background
- Hard to read when camera shows bright or busy scenes

---

## Expected Behavior

Text should be readable in all conditions. Options:
1. Add semi-transparent dark background behind text
2. Add text shadow/outline
3. Use higher contrast colors
4. Combination of above

---

## Files to Modify

- `witness-validation/app/src/main/res/layout/activity_home.xml` - Add background or shadow to text views
- `witness-validation/app/src/main/res/values/styles.xml` - May need new text style

---

## Success Criteria

- [ ] Instruction text readable on bright backgrounds
- [ ] Instruction text readable on dark backgrounds
- [ ] Instruction text readable on busy/textured backgrounds
- [ ] Maintains visual design consistency
- [ ] Build passes

---

## Dependencies

- **Blocked by:** None
- **Blocks:** None
