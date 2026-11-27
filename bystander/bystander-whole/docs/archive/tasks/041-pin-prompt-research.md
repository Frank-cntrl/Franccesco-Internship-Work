# Task #41: Research PIN Prompt Standard Practices

**Type:** Research
**Priority:** P2
**Phase:** 1B (Security Setup)
**Status:** Pending

---

## Description

Research standard practices for when apps should prompt for PIN/biometric authentication. Informs both #22 (PIN change security) and #17 (PIN/biometric model rethink).

---

## Research Questions

1. **Session-based prompting**
   - If PIN entered once while foregrounded, prompt again for subsequent secure actions?
   - What defines a "session"? Foreground time? Explicit logout?

2. **Background/foreground transitions**
   - Prompt after app backgrounded and returned?
   - Prompt after lock screen?
   - Prompt after switching apps?
   - Time threshold (e.g., 30 seconds background = re-prompt)?

3. **Action-based prompting**
   - Which actions are "secure" and require PIN?
   - Change PIN, delete account, share video, export video?
   - View-only actions vs. destructive/sharing actions?

4. **Industry patterns**
   - Banking apps (high security)
   - Password managers (1Password, Bitwarden)
   - Messaging apps (Signal, WhatsApp)
   - What do privacy-focused apps do?

---

## User's Initial Lean

> "Require PIN for secure actions any time app leaves foreground"

Evaluate this against industry practice. Considerations:
- Security benefit vs. UX friction
- What counts as "leaves foreground"? (lock screen, app switch, notification pull-down?)
- Grace period? (2 seconds background shouldn't require re-auth)

---

## Success Criteria

- [ ] Document PIN prompting patterns from 3+ security-focused apps
- [ ] Define what "secure actions" means for Witness
- [ ] Define foreground/background thresholds
- [ ] Recommend approach with rationale
- [ ] Consider edge cases (incoming call, notification, etc.)

---

## Definition of Done

Research document with recommendation for Witness PIN prompting model.

---

## Dependencies

- **Blocked by:** None
- **Blocks:** #22 (PIN change security), #17 (PIN/biometric model rethink)

---

## Notes

- This is foundational to the security UX model
- Balance: too much prompting = users disable PIN entirely
- Too little prompting = false sense of security
- Consider: biometric as fast re-auth vs. PIN for sensitive changes
