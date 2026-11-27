# Task #49: Terms of Service & Privacy Policy

**Type:** Research
**Priority:** P1
**Phase:** 1W (Watcher Loop)
**Status:** Pending
**Parent Epic:** #43
**Owner:** Claude (TPM)

---

## Description

Draft Terms of Service and Privacy Policy for Witness web viewer. Required before Alpha launch.

---

## Documents Required

### 1. Terms of Service
- User responsibilities
- Acceptable use
- Account termination
- Disclaimers and limitations
- Dispute resolution

### 2. Privacy Policy
- What data we collect (minimal: email for auth)
- What data we DON'T collect (video content, sharer names, etc.)
- How encryption works (user-friendly explanation)
- Data retention
- User rights (deletion, export)
- Third-party services (Cloudflare, email provider)

---

## Key Points to Address

- **We cannot see video content** - E2E encryption
- **We cannot see sharer names** - encrypted client-side
- **We do see:** email addresses for authentication
- **Evidence use case** - language around legal use of footage
- **No content moderation** - we can't moderate what we can't see

---

## Deliverables

- [ ] Terms of Service draft
- [ ] Privacy Policy draft
- [ ] Final versions ready for web deployment

**Note:** Alpha launch can proceed with Claude-drafted documents. Flag for real attorney review before production/public launch.

---

## Success Criteria

- [ ] Both documents legally sound
- [ ] Privacy claims accurate to technical implementation
- [ ] Plain language understandable by users
- [ ] Ready to link from web viewer

---

## Definition of Done

Final documents approved, hosted at accessible URLs, linked from web viewer.

---

## Dependencies

- **Blocked by:** None (can start in parallel)
- **Blocks:** #55 (Web Viewer Deploy)
