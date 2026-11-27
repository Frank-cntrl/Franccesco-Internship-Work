# Task #43: Contact Share Clipboard Fallback

**Type:** Bug
**Priority:** P1
**Phase:** 1B (Security Setup)
**Status:** Pending

---

## Description

The contact invite flow fails silently on devices without messaging apps (SIM-less phones, emulators, WiFi-only tablets). The Android system share sheet shows "you'll be able to share with people here after you make contact in communication apps" but the app shows "invite sent" anyway.

---

## Reproduction

1. Use a device without messaging apps (no SIM, or uninstall SMS/messaging apps)
2. Go to Settings → Trusted Contacts → Add Contact
3. Select a contact from picker
4. Tap "Send Invite"
5. Observe Android's empty share sheet message
6. Dismiss the share sheet

---

## Observed Behavior

- Android shows system message about no communication apps
- User cannot actually send the invite
- App shows "invite sent" success message anyway (false positive)
- Contact is created but invite link was never delivered

---

## Expected Behavior

1. App detects when no apps can handle the share intent
2. Falls back to copying invite link to clipboard
3. Shows clear message: "Link copied to clipboard - paste it in any messaging app"
4. Only shows "invite sent" if share actually completed OR link was copied

---

## Technical Approach

From investigation (agent a4a7b28):

1. Before launching share intent, check: `packageManager.queryIntentActivities(shareIntent, 0)`
2. If empty: copy to clipboard and show toast
3. Reuse clipboard code from `RecoveryKeyDisplayActivity.kt` (lines 129-133)
4. Fix both `AddContactActivity.kt` and `TrustedContactsActivity.kt`

---

## Success Criteria

- [ ] App detects when no share targets available
- [ ] Falls back to clipboard copy with clear feedback
- [ ] No false "invite sent" messages
- [ ] Works on SIM-less devices and emulators
- [ ] Both AddContactActivity and TrustedContactsActivity fixed

---

## Definition of Done

Contact invite flow works on devices without messaging apps by falling back to clipboard copy with clear user feedback.

---

## Dependencies

- **Blocked by:** None
- **Blocks:** #14 completion (this is a fix for #14's edge case)

---

## Files to Modify

- `witness-validation/app/src/main/java/com/witness/validation/contacts/AddContactActivity.kt`
- `witness-validation/app/src/main/java/com/witness/validation/contacts/TrustedContactsActivity.kt`
