# Task #59: Recording UX Polish

**Type:** Enhancement
**Priority:** P1
**Phase:** 1B
**Status:** In Progress

---

## Description

Polish the recording UX based on user feedback:
1. Remove redundant "Recording" label from top overlay (button already signals recording state)
2. Add haptic/visual feedback when holding stop button (currently requires 500ms hold with no feedback)

---

## Current Behavior

- **Top overlay**: Shows pulsing red indicator + "Recording" label + timer + sync status
- **Center button**: Red stop button
- **Stop action**: Requires 500ms hold, but NO feedback during hold

## Expected Behavior

- **Top overlay**: Timer + sync status only (remove redundant "Recording" label since button is red)
- **Stop button feedback**:
  - Haptic pulse when hold starts
  - Visual progress (button shrinks or ring fills during hold)
  - Haptic confirmation when stop triggers

---

## Files to Modify

- `witness-validation/app/src/main/res/layout/activity_home.xml` - Remove "Recording" label TextView
- `witness-validation/app/src/main/java/com/witness/validation/HomeActivity.kt` - Add hold feedback in `onRecordButtonPressed()` and release handling

---

## Success Criteria

- [ ] "Recording" label removed from top overlay
- [ ] Timer and sync status still visible at top
- [ ] Stop button provides haptic feedback when hold starts
- [ ] Stop button shows visual progress during 500ms hold
- [ ] Haptic confirmation when stop actually triggers
- [ ] Build passes: ./gradlew assembleDebug
- [ ] Tested on device

---

## Dependencies

- **Blocked by:** None
- **Blocks:** None
