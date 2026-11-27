# Epic #43: Web Viewer MVP for Trusted Contacts

**Type:** Epic
**Priority:** P0
**Phase:** 1W (Watcher Loop)
**Status:** Pending

---

## Description

Build and deploy a working web viewer so trusted contacts (watchers) can view shared videos in their browser without installing the app.

**This is the critical path blocker.** The current workflow requires Android app for watchers, which is a non-starter.

---

## User Story

As a trusted contact, I receive a share link from someone I know. I click the link, see who shared it with me, and can view their video in my browser. No app install required.

---

## Sub-Tasks

| # | Task | Owner | Status | Blocked By |
|---|------|-------|--------|------------|
| 47 | Research Spike - Answer unknowns | Explore | Pending | - |
| 48 | Architecture Design - Key exchange, schema | Claude (TPM) | Pending | #47 |
| 49 | Terms of Service & Privacy Policy | Claude (TPM) | Pending | - |
| 58 | Witness Design System | Claude (TPM) | Pending | - |
| 50 | UX Design - Screen specs | Claude (TPM) | Pending | #58 |
| 44 | Email Verification | Backend | Pending | - |
| 51 | Android - Display Name Entry | Android | Pending | #48 |
| 52 | Android - Encrypt Display Name in Share | Android | Pending | #48, #51 |
| 53 | Backend - Web Authentication | Backend | Pending | #47, #48 |
| 54 | Backend - Share Token & Claiming | Backend | Pending | #48 |
| 55 | Web Viewer Frontend | Backend | Pending | #48, #50, #53, #54 |
| 56 | Deploy & Cross-Browser Testing | Backend | Pending | #49, #55 |
| 57 | the team Acceptance Test | the team | Pending | #56 |

### Dependency Graph
```
#47 Research ──┬──> #48 Architecture ──┬──> #51 Android Display Name ──> #52 Android Encrypt
               │                       │
               │                       ├──> #53 Backend Auth ──────────┐
               │                       │                               │
               │                       └──> #54 Backend Share ─────────┼──> #55 Frontend ──> #56 Deploy ──> #57 Accept
               │                                                       │         ↑
#49 Legal ─────┼───────────────────────────────────────────────────────┼─────────┘
               │                                                       │
#58 Design ────┼──> #50 UX Design ─────────────────────────────────────┘
               │
#44 Email ─────┘
```

---

## Requirements

### Must Have (MVP)
1. **Web viewer loads from share link** - Click link, prompted to login/register
2. **Authenticated access** - Recipient must have Witness account to view
3. **Watcher knows who shared** - Display sharer's name (first/last)
4. **Video plays in browser** - Decrypt and play without app
5. **Responsive design** - Works elegantly on mobile, tablet, and desktop
6. **Browser support (priority order):** Mobile Safari → Mobile Chrome → Desktop Chrome → Desktop Safari → Firefox
7. **End-to-end encryption maintained** - Key exchange via account, decryption client-side

### Access Control Design
- Share link prompts login/register (not anonymous access)
- Share tied to recipient's account, not just a link
- Sharer can revoke access anytime
- Link forwarding doesn't help without the account
- **Email verification:** See Task #44 (required before video access)

### Sharer Identity Design
- User enters display name on device (prompted on first share or onboarding)
- Optional: "Import from contacts" reads "Me" profile, user confirms
- Name stored **on device only** (privacy)
- When sharing, name encrypted and included with share data
- Recipient decrypts name along with video access
- We never see the name (aligns with privacy stance)
- On reinstall: user re-enters name (low friction, no recovery complexity)
- UX refinement tracked in Task #46 for Alpha feedback

### Also Required for Alpha
- **Password reset flow** - web users who forget password
- **Empty state messaging** - "No videos shared with you yet"
- **Basic error handling** - incomplete video, network failure
- **Codec compatibility** - validate Android output plays in target browsers
- **Legal basics** - Terms of service link, Privacy policy link
- **Rate limiting** - brute force login protection

### Edge Cases (Deferred)
- **Revocation while viewing** - let video play, error on next reload (no active kick-out)

### Nice to Have (Post-MVP)
- Download button for decrypted video
- Multiple video playback
- Push notifications when new video shared
- Desktop Safari support
- Firefox support

---

## Current State

**Exists:**
- Architecture doc: `docs/architecture/web-viewer-architecture.md`
- UI shell: `witness-validation/web-viewer/index.html`
- Crypto code: `witness-validation/web-viewer/viewer.js`
- Backend routes: `/inboxes/:id/videos`, `/inboxes/:id/videos/:vid/chunks`

**Unknown:**
- Is it deployed anywhere?
- Does the backend return sharer identity?
- End-to-end flow tested?

---

## Implementation Plan

### Phase 1: Backend Auth & Infrastructure
1. **Web registration endpoint** - email + password, returns JWT
2. **Web login endpoint** - email + password, returns JWT
3. **Email verification flow** - send verification email, verify endpoint (Task #44)
4. **Password reset flow** - forgot password, reset with token
5. **Rate limiting** - login/registration brute force protection
6. **Share token consumption** - mark claimed, prevent reuse by others

### Phase 2: Web Viewer Core
1. **Registration/Login UI** - forms, validation, error handling
2. **Folder view UI** - list sharers by decrypted display name
3. **Video list UI** - videos under each sharer folder
4. **Video player** - decrypt and play via Web Crypto API
5. **Responsive design** - mobile-first, works on tablet/desktop

### Phase 3: Encryption & Security
1. **Key storage** - Web Crypto API, memory only (not localStorage)
2. **Metadata decryption** - decrypt sharer name client-side
3. **Video chunk decryption** - HKDF key derivation, AES-GCM decrypt
4. **CSP headers** - strict content security policy
5. **Secure session management** - JWT handling, expiry

### Phase 4: Polish & Deploy
1. **Empty states** - "No videos shared yet" messaging
2. **Error handling** - network failure, incomplete video, session timeout
3. **Legal links** - Terms of service, Privacy policy
4. **Codec validation** - verify Android output plays in target browsers
5. **Deploy to Cloudflare Pages** - configure CORS, headers
6. **Cross-browser testing** - Mobile Safari, Mobile Chrome, Desktop Chrome

### Phase 5: Verification
1. **End-to-end test on real devices**
   - iPhone Safari
   - Android Chrome
   - Desktop Chrome
   - Desktop Edge (should work if Chrome works)
2. **Security review** - verify keys never leave browser, CSP working

---

## Success Criteria

### Authentication & Access Control
- [ ] Web registration flow works (email + password)
- [ ] Web login flow works
- [ ] Share token consumed on claim (cannot be reused by others)
- [ ] Authenticated user can access shared videos
- [ ] Unauthenticated users prompted to register/login

### UI & Navigation
- [ ] Folder view showing sharers by display name
- [ ] Videos organized under sharer folders
- [ ] Responsive design works on mobile, tablet, desktop
- [ ] Navigation between folders and videos

### Encryption & Security
- [ ] All metadata decrypted in browser using shared keys
- [ ] Sharer display name decrypted client-side (we never see it)
- [ ] Shared keys stored securely (Web Crypto API standards)
- [ ] Keys in memory only, not localStorage
- [ ] Video decrypts and plays in browser

### Browser Support (Priority Order)
1. [ ] Mobile Safari (iPhone) - critical
2. [ ] Mobile Chrome (Android) - critical
3. [ ] Desktop Chrome (PC/Mac) - 65% market share
4. [ ] Desktop Edge - free if Chrome works (same Chromium engine)

**Likely works (Chromium-based, verify if time permits):**
- Samsung Internet (~4-6% mobile) - should work if Chrome works

**Deferred (low market share):**
- Desktop Safari (~8%) - skip for Alpha
- Firefox mobile (<1%) and desktop (~6%) - skip for Alpha

### Core Flow
- [ ] Share link opens in browser without error
- [ ] No app install required for watcher

### Alpha Requirements
- [ ] Password reset flow works
- [ ] Empty state shows clear messaging
- [ ] Error handling for incomplete video / network failure
- [ ] Android video codec plays in all target browsers
- [ ] Terms of service and Privacy policy links present
- [ ] Rate limiting on login/registration

### Testing
- [ ] Unit tests created and passing (crypto, auth, key handling)
- [ ] E2E tests created and passing (registration → login → view video flow)
- [ ] Tests added to CI pipeline

### Observability (Low Priority)
- [ ] KPIs defined (e.g., registration completion rate, video play success rate)
- [ ] KPI tracking implemented (privacy-preserving, no PII)

### Logging
- [ ] Debug/test logging implemented throughout
- [ ] Global flag to enable/disable logging
- [ ] Flag set to ENABLED for Alpha

---

## Definition of Done

All success criteria above met, plus:

1. **Tests Passing:** Unit and E2E tests in CI, all green
2. **Code Deployed:** Web viewer live on production URL
3. **Cross-browser Verified:** Agent tested on Mobile Safari, Mobile Chrome, Desktop Chrome
4. **Security Review:** Keys never leave browser, CSP working, rate limiting active
5. **the team Acceptance Test:** the team performs E2E flow:
   - Add trusted contact in Android app
   - Record and share video with that contact
   - Contact (or the team on different device) opens link in mobile browser
   - Sees sharer's name, plays video successfully
   - **Task not complete until the team accepts**

---

## Dependencies

- **Blocked by:** #44 (email verification) for secure access
- **Blocks:** Full watcher loop testing, user validation

**Note:** Web viewer can be built in parallel with #44, but secure access requires email verification.

---

## Notes

This is the critical path. Without this, we cannot demonstrate the core value prop to users or validate with real trusted contacts.
