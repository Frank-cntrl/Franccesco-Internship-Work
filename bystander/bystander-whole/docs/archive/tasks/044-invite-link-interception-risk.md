# Task #44: Research Invite Link Interception Risk

**Type:** Security / Research
**Priority:** P1
**Phase:** 1B (Security Setup)
**Status:** Pending

---

## Description

Analyze the security risk if an invite link is intercepted (e.g., shared via email and email is compromised or content intercepted).

---

## Research Questions

1. **What's in the invite link?**
   - Inbox ID
   - X25519 private key (in URL fragment)
   - Key type

2. **What can an attacker do with a stolen invite link?**
   - Register the inbox before the legitimate recipient?
   - Access all future videos shared to that inbox?
   - Impersonate the trusted contact?

3. **Attack scenarios:**
   - Email interception (MITM, compromised email provider)
   - Email account hack (attacker reads sent emails)
   - SMS interception (if shared via SMS)
   - Shoulder surfing / screen capture

4. **What's the blast radius?**
   - Can attacker see past videos? Future videos?
   - Can original recipient still receive videos?
   - Does the sharer get notified of compromise?

5. **Mitigations (current and potential):**
   - Is the private key in URL fragment (never sent to server)?
   - One-time use links?
   - Link expiration?
   - Recipient confirmation flow?
   - Ability to revoke compromised contacts?

---

## Context

User shared invite via email. Questions:
- What if email content is intercepted?
- What if someone hacked user's email account?

This is a real threat model - email is not a secure channel.

---

## Success Criteria

- [ ] Document what data is in the invite link
- [ ] Analyze attacker capabilities with stolen link
- [ ] Assess blast radius (what's compromised)
- [ ] Identify current mitigations
- [ ] Recommend additional mitigations if needed
- [ ] Document in research file

---

## Dependencies

- **Blocked by:** None
- **Blocks:** Potentially informs contact revocation feature design

---

## Files to Review

- `InviteAcceptActivity.kt` - invite link parsing
- `AddContactActivity.kt` - invite link generation
- `docs/specs/TRUSTED-CONTACTS-SPEC.md`
- `docs/security/SECURITY.md`
