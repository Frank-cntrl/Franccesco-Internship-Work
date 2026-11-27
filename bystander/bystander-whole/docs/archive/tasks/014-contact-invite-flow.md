# Task #14: Contact/Invite Flow UX Unclear

**Type:** Bug
**Priority:** P1
**Phase:** 1B (Security Setup)
**Status:** Pending

---

## Description

The contact/invite flow is confusing. Users don't understand what adding a contact does, what the contact will receive, or what access they'll have.

---

## Reproduction

1. Open app and navigate to Trusted Contacts
2. Tap "Add Contact" or equivalent
3. Enter a name for the contact (manual text entry)
4. Observe the popup/dialog that appears after name entry

---

## Observed Behavior

- Flow is completable by following prompts mechanically ("zombie mode")
- Users can add contacts without understanding what they're doing
- Familiar UI patterns (enter name, tap next) don't require reading content
- Affordances don't communicate what's actually happening
- No visual indication of what contact will receive or can access
- Privacy model (anonymous inbox) not conveyed through design

**Core problem:** Affordances don't communicate meaning. Users complete the flow without understanding because the UI doesn't show them what's happening - it relies on text they don't read.

**Additional problem:** No clear completion feedback. User can't tell if the flow succeeded or not.

---

## Expected Behavior

- Clear explanation before adding: "Your contact will receive a link to..."
- Explanation of what they can see: "They can only view videos you explicitly share"
- Explanation of privacy: "We don't store who your contacts are - only you know"
- Smooth completion of the flow with confirmation

---

## Context

Found during e2e testing. Contacts (watchers) are critical to Witness value prop - they receive your evidence if something happens. If users can't figure out how to add contacts, the safety net doesn't exist.

The watcher loop (#30-34) depends on contacts being set up correctly.

---

## Success Criteria

- [ ] Clear completion feedback - user knows it worked
- [ ] Streamlined flow - minimal steps, fast to complete
- [ ] Affordances communicate meaning - user understands without reading
- [ ] Visual design shows what contact will receive/can access
- [ ] Text explanations exist as fallback for those who read
- [ ] Privacy model conveyed through design (not just copy)
- [ ] Contact visible in contacts list after completion

---

## Definition of Done

New user can add a trusted contact without external guidance. The UI explains the privacy model (anonymous inbox, what's shared, etc.).

---

## Dependencies

- **Blocked by:** None
- **Blocks:** #30 (Notification system), entire watcher loop (1W1-1W4)

---

## Notes

- Check `TrustedContactsActivity.kt` and related UI
- May need onboarding/explanation screens
- Consider: what does the invite look like to the recipient?
- Privacy model: contacts use anonymous inboxes

**Enhancement idea:** Use device contact picker instead of manual name entry
- Primary: OS contact picker (familiar UX, pulls name automatically)
- Fallback: Manual entry for users who prefer not to grant contacts permission
- Privacy consideration: We never upload contacts, just use locally for display name
