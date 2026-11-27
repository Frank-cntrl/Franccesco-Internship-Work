# Task #57: Web Viewer Acceptance Test

**Type:** Verification
**Priority:** P0
**Phase:** 1W (Watcher Loop)
**Status:** Pending
**Parent Epic:** #43
**Owner:** the team

---

## Description

the team performs end-to-end acceptance test of web viewer. Task #43 epic not complete until this passes.

---

## Test Scenario

### Setup
1. the team has Android app installed with account
2. the team has entered display name

### Test Steps

1. **Add Trusted Contact**
   - Open Android app
   - Add new trusted contact
   - Get share link

2. **Share Video**
   - Record a test video
   - Share with the trusted contact

3. **Watcher Experience (different device/browser)**
   - Open share link in mobile browser
   - Register new account (or login if testing existing)
   - Verify email
   - See folder view with the team's name
   - Open video
   - Verify video plays correctly

4. **Verify Privacy**
   - Check that sharer name displays correctly
   - Confirm no plaintext name visible in network requests

---

## Acceptance Criteria

- [ ] Share link opens correctly
- [ ] Registration/login works
- [ ] Email verification works
- [ ] Sharer's display name shows correctly
- [ ] Video decrypts and plays
- [ ] Works on mobile browser
- [ ] No critical bugs or UX issues

---

## Outcome

- **PASS:** Task #43 epic complete
- **FAIL:** Document issues, return to relevant sub-task for fixes

---

## Dependencies

- **Blocked by:** #56 (Deploy)
- **Blocks:** None (final task in epic)
