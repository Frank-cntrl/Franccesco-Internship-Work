# Task #55: Web Viewer Frontend

**Type:** Feature
**Priority:** P0
**Phase:** 1W (Watcher Loop)
**Status:** Done
**Parent Epic:** #43
**Owner:** Backend persona

---

## Description

Build the web viewer frontend: registration, login, folder view, video player with decryption.

---

## Screens (per UX design #50)

1. **Landing / Auth**
   - Login form
   - Registration form
   - Password reset request

2. **Email Verification**
   - "Check your email" state
   - Resend option

3. **Folder View**
   - List sharers by decrypted display name
   - Video count per sharer
   - Empty state

4. **Video List**
   - Videos from selected sharer
   - Date/time display

5. **Video Player**
   - Decryption progress
   - Playback controls
   - Error handling

---

## Technical Requirements

### Encryption
- Web Crypto API for all crypto operations
- HKDF for chunk key derivation
- AES-GCM for decryption
- Keys in memory only (not localStorage)

### Responsive Design
- Mobile-first
- Breakpoints for tablet/desktop
- Touch-friendly on mobile

### Security
- Strict CSP headers
- No inline scripts
- Input validation

### Browser Support
- Mobile Safari (critical)
- Mobile Chrome (critical)
- Desktop Chrome
- Desktop Edge

### Integration Testing (Before Full Build)
**Checkpoint:** Before building full UI, verify encryption interop works:
1. Use test vectors from #48 to verify Web Crypto decryption matches Android encryption
2. Verify display name decryption with sample encrypted blob
3. Verify video chunk decryption with sample data
4. This MUST pass before proceeding to full frontend build

---

## Success Criteria

- [ ] Registration/login flows work
- [ ] Folder view shows sharers by name
- [ ] Videos organized correctly
- [ ] Video decrypts and plays
- [ ] Responsive on mobile/tablet/desktop
- [ ] Works on target browsers
- [ ] Empty states and error handling
- [ ] Debug logging with global flag

---

## Definition of Done

Frontend complete, integrated with backend, all success criteria met. Ready for deploy.

---

## Dependencies

- **Blocked by:** #48 (Architecture), #50 (UX Design), #53 (Backend Auth), #54 (Share Claiming)
- **Blocks:** #56 (Deploy)
