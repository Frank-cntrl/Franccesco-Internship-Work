# Task #50: Web Viewer UX Design

**Type:** Research
**Priority:** P0
**Phase:** 1W (Watcher Loop)
**Status:** Done
**Parent Epic:** #43
**Owner:** Claude (TPM)

---

## Description

Design the user experience and create wireframes for the web viewer. Mobile-first, responsive.

---

## Screens to Design

### 1. Share Link Landing
- Unauthenticated state
- Clear call to action: Login or Register
- Explanation of what Witness is (brief)

### 2. Registration Flow
- Email + password entry
- Privacy/security explanation
- "What happens next" (email verification)

### 3. Login Flow
- Email + password
- "Forgot password" link
- Error states

### 4. Email Verification
- "Check your email" screen
- Resend option
- Success state after verification

### 5. Password Reset Flow
- Request reset
- Email sent confirmation
- New password entry

### 6. Main View (Folder/Inbox List)
- List of sharers by display name
- Video count per sharer
- Empty state: "No videos shared with you yet"

### 7. Sharer Detail (Video List)
- Videos from one sharer
- Thumbnails or list view
- Date/time of each video

### 8. Video Player
- Full-screen capable
- Loading/decryption progress
- Playback controls
- Back navigation

### 9. Error States
- Network failure
- Video unavailable
- Session expired

---

## Design Requirements

- **Mobile-first** - Primary use case is phone
- **Responsive** - Works on tablet and desktop
- **Dark theme** - Match existing Witness branding
- **Accessible** - Basic a11y compliance
- **Simple** - Minimal cognitive load for stressed users

---

## Deliverables

- [x] Written screen specs for all screens (markdown, not Figma)
- [x] ASCII/text wireframes for key layouts
- [x] Responsive breakpoints defined (mobile/tablet/desktop)
- [x] Empty states and error states documented
- [x] User flow diagrams
- [x] Component inventory (buttons, inputs, cards, etc.)

**Output:** `docs/design/050-web-viewer-ux-spec.md`

---

## Success Criteria

- [x] All user flows covered
- [x] Mobile and desktop layouts defined
- [ ] Approved by the team

---

## Definition of Done

Wireframes complete, reviewed, ready to hand off to implementation.

---

## Dependencies

- **Blocked by:** #58 (Witness Design System)
- **Blocks:** #55 (Web Viewer Frontend)
