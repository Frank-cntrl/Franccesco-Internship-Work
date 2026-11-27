# Task #22: PIN Change Requires Current PIN Verification

**Type:** Security
**Priority:** P1
**Phase:** 1B (Security Setup)
**Status:** Pending

---

## Description

Changing the PIN does not require the user to enter their current PIN first. Anyone with temporary access to an unlocked phone can change the PIN and lock out the real user.

---

## Reproduction

1. Set up a PIN in the app
2. Go to Settings → Security → Change PIN
3. Observe what the app asks for

---

## Observed Behavior

The app immediately prompts for a new PIN without asking for the current PIN first. An attacker with brief access to an unlocked phone can change the PIN and lock out the legitimate user.

---

## Expected Behavior

The app should require the current PIN (or biometric if enabled) before allowing a PIN change. After 3 failed attempts, rate limiting or temporary lockout should apply.

---

## Context

Found during e2e testing. Standard security practice requires current credential verification before changing credentials.

---

## Success Criteria

- [ ] User must enter current PIN before setting new PIN
- [ ] Incorrect current PIN shows error, does not allow change
- [ ] After 3 failed attempts, appropriate rate limiting or lockout
- [ ] Biometric can substitute for current PIN (if biometric was set up)

---

## Definition of Done

PIN change flow requires authentication with current PIN (or biometric). Attacker with temporary phone access cannot change PIN without knowing current PIN.

---

## Dependencies

- **Blocked by:** None (could wait for #17 PIN model rethink, but this is a clear security fix)
- **Blocks:** None

---

## Notes

- Check PIN change UI in Settings
- May need to refactor if PIN verification isn't easily callable
- Consider: what if user forgot PIN? (separate recovery flow)
