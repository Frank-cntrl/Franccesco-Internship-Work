# Task #51: Android - Display Name Entry

**Type:** Feature
**Priority:** P0
**Phase:** 1W (Watcher Loop)
**Status:** Pending
**Parent Epic:** #43
**Owner:** Android persona

---

## Description

Add display name entry to Android app. This is the name contacts will see as "Shared by: {name}".

---

## Requirements

1. **Prompt for display name**
   - Trigger: First time user tries to share, OR during onboarding
   - UI: Simple text field with explanation
   - Copy: "What name should your contacts see when you share?"

2. **Optional "Import from Contacts"**
   - Button to read from "Me" profile (ContactsContract.Profile)
   - Requires READ_CONTACTS permission (already needed for contact picker)
   - Pre-fill field, user confirms before saving

3. **Store on device only**
   - Save to EncryptedSharedPreferences
   - Never send to server in plaintext

4. **Settings access**
   - Add to Settings screen: "Display Name"
   - User can change anytime

---

## Implementation

- New screen or dialog for display name entry
- Integration with contact picker flow (read "Me" profile)
- Storage in EncryptedSharedPreferences
- Settings entry point

---

## Success Criteria

- [ ] User prompted for display name on first share
- [ ] "Import from Contacts" reads "Me" profile
- [ ] Name stored in EncryptedSharedPreferences
- [ ] Can change name in Settings
- [ ] Name never sent to server (verified)

---

## Definition of Done

Display name entry working, tested, committed. Ready for encryption integration (#52).

---

## Dependencies

- **Blocked by:** #48 (Architecture Design)
- **Blocks:** #52 (Android - Encrypt Display Name)
