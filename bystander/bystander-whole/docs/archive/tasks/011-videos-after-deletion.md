# Task #11: Videos Shown in List After Account Deletion

**Type:** Bug
**Priority:** P1
**Phase:** 1D (Upload & Storage)
**Status:** Pending

---

## Description

After deleting an account or individual videos, deleted videos still appear in the library list. Local state and server state are out of sync.

---

## Reproduction

1. Create account with email X, record and upload videos
2. Delete account
3. Create new account with same email X
4. Open Library screen

---

## Observed Behavior

Videos from the deleted account appear in the new account's library list. Tapping on a video shows a black screen (no crash, no error message). The new account has no decryption keys for the old videos, so playback fails silently.

---

## Expected Behavior

New account should have empty library. Old videos should either:
- Be purged when account is deleted, OR
- Not be associated with the new account (different user ID)

---

## Context

Found during e2e testing. Account was deleted via manual backend operation (not through app UI). Unclear what happened to video records during that deletion.

**Key question:** Is this a real user scenario, or an artifact of manual backend manipulation?

- If app has "delete account" feature → this needs fixing
- If app has no delete account feature → may be invalid test case
- Either way: need to define expected behavior for account deletion

The playback feature (#12) may be related (black screen = decryption failure).

---

## Success Criteria

- [ ] **First: Analyze if this is a real scenario**
  - How was account deleted? (manual backend SQL vs. app flow)
  - What happened to videos during that deletion?
  - Can users delete accounts through the app? If not, is this a valid test case?
- [ ] If valid scenario: After account deletion, video list is empty
- [ ] If valid scenario: Re-registration with same email starts fresh (no orphan videos)
- [ ] Local database cleared on logout/account deletion
- [ ] Document expected behavior for account deletion + video cleanup

---

## Definition of Done

Video list accurately reflects server state. Deletions are reflected immediately in UI without requiring app restart.

---

## Dependencies

- **Blocked by:** None
- **Blocks:** #12 (Media player black screen - may be related)

---

## Notes

- **Root cause hypotheses:**
  1. Videos associated by email instead of user_id on server
  2. Account deletion doesn't purge video associations
  3. Local database persists across logout/re-registration
  4. Video list fetched before new encryption keys established
- Check `VideoListActivity.kt` and local database
- Check server-side: how are videos associated with accounts?
- Check: does account deletion trigger video cleanup?
- Black screen = decryption failure (no keys for old videos)
