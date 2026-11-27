# Task #40: Research Account Deletion Standard Practices

**Type:** Research
**Priority:** P2
**Phase:** 1B (Security Setup)
**Status:** Pending

---

## Description

Research how other companies (large and small) handle account deletion, particularly for apps with user-generated encrypted content. Inform our design decisions for account deletion feature.

---

## Research Questions

1. **User-initiated deletion**
   - Can users delete their own accounts? Through app or web?
   - What verification is required? (password, email confirmation, waiting period)
   - Is deletion immediate or delayed (e.g., 30-day grace period)?

2. **Data handling**
   - What happens to user content when account is deleted?
   - Is content permanently deleted, anonymized, or retained?
   - How is deletion verified (audit logs, confirmation)?

3. **Re-registration**
   - Can users re-register with the same email after deletion?
   - If yes, is it treated as a fresh account or linked to old data?
   - Cooling-off period before re-registration allowed?

4. **Legal/compliance**
   - GDPR "right to be forgotten" requirements
   - Data retention requirements (legal holds, etc.)
   - What documentation/transparency is required?

5. **Encrypted content specifically**
   - How do E2E encrypted services handle deletion?
   - Signal, ProtonMail, etc. - what's their approach?

---

## Companies to Research

**Large:**
- Google (account deletion flow)
- Apple (Apple ID deletion)
- Meta/Facebook/Instagram
- Signal (encrypted messaging)
- ProtonMail (encrypted email)

**Small/Startup:**
- Comparable privacy-focused apps
- Video storage services
- E2E encrypted services

---

## Success Criteria

- [ ] Document deletion flows from 3+ large companies
- [ ] Document deletion flows from 2+ small/privacy-focused companies
- [ ] Summarize common patterns and best practices
- [ ] Identify legal/compliance requirements (GDPR, CCPA)
- [ ] Recommend approach for Witness with rationale

---

## Definition of Done

Research document with findings and recommendation for Witness account deletion feature design.

---

## Dependencies

- **Blocked by:** None
- **Blocks:** #11 (informs whether re-registration scenario is valid)

---

## Notes

- This research informs Task #11 (videos after deletion)
- May also inform privacy dashboard design (#18)
- Consider: encrypted videos are useless without keys - does that change the calculus?
