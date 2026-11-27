# Task #64: PIN Lockout Security - Pre-Alpha Required

**Type:** Security (Critical)
**Priority:** P0 (blocks alpha)
**Phase:** 1B (Security Setup)
**Status:** Pending

---

## Description

When PIN entry fails too many times, the app currently shows "restart the app" message. This is acceptable for testing but **MUST be replaced with proper security lockout before alpha**.

---

## Current Behavior

- User fails PIN entry multiple times
- App displays message to "restart the app"
- No actual lockout enforced
- Attacker can restart and try again indefinitely

---

## Required Behavior (Alpha-Blocking)

Standard PIN lockout security:

### Progressive Lockout
- 3 failed attempts: 30 second lockout
- 5 failed attempts: 5 minute lockout
- 7 failed attempts: 15 minute lockout
- 10 failed attempts: 1 hour lockout (or require account recovery)

### Lockout Must Be Enforced
- Lockout timer persisted to storage (survives app restart)
- Cannot bypass by force-closing app
- Cannot bypass by clearing app data (consider device binding)

### Optional Wipe Policy
- Consider: After X failed attempts, wipe local encryption keys
- This is nuclear option - user loses access to local data
- May be appropriate for high-security use case
- Requires clear user warning during PIN setup

---

## Security Rationale

Current behavior allows brute force:
- 4-digit PIN = 10,000 combinations
- At 1 attempt per second = ~3 hours to crack
- With restart = effectively unlimited attempts

With proper lockout:
- 10 attempts before 1-hour lockout
- 10,000 / 10 = 1,000 lockout cycles
- 1,000 hours = 41+ days minimum

---

## Files to Review

- `witness-validation/app/src/main/java/com/witness/validation/auth/PinManager.kt`
- `witness-validation/app/src/main/java/com/witness/validation/auth/PinEntryActivity.kt`
- SharedPreferences or encrypted storage for lockout state

---

## Success Criteria

- [ ] Lockout timer persists across app restarts
- [ ] Progressive lockout increases with failed attempts
- [ ] User shown clear countdown during lockout
- [ ] Cannot bypass by clearing app cache
- [ ] Lockout state encrypted/tamper-resistant
- [ ] Tests verify lockout behavior
- [ ] Security review before alpha

---

## Dependencies

- **Blocked by:** None
- **Blocks:** Alpha release

---

## Notes

This is a pre-alpha requirement. The current "restart app" behavior is a placeholder that was never meant to ship. Must be fixed before any external users.
