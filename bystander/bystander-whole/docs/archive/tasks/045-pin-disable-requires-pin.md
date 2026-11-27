# Task #45: PIN Disable Should Require Current PIN

**Type:** Bug
**Priority:** P1
**Phase:** 1B (Security Setup)
**Status:** Pending

---

## Description

When a user disables PIN protection in Settings, they should be required to enter their current PIN first. Currently, PIN can be disabled without verification, which defeats the security purpose.

---

## Reproduction Steps

1. Enable PIN protection in Settings
2. Set a PIN
3. Go back to Settings
4. Toggle PIN protection OFF
5. **Observed:** PIN is disabled immediately without verification
6. **Expected:** App should prompt for current PIN before allowing disable

---

## Context

Task #22 implemented PIN CHANGE requiring current PIN. However, PIN DISABLE was not included in that scope. This is a security gap - an attacker with brief physical access could disable PIN protection without knowing the PIN.

---

## Security Rationale

PIN protection exists to prevent unauthorized access. If PIN can be disabled without knowing the PIN, an attacker could:
1. Get brief physical access to unlocked phone
2. Open Witness app
3. Disable PIN
4. Return phone
5. Access app freely later

---

## Success Criteria

- [ ] Disabling PIN in Settings prompts for current PIN first
- [ ] Incorrect PIN prevents disable
- [ ] Correct PIN allows disable
- [ ] Tests verify this behavior
- [ ] Build passes: ./gradlew assembleDebug
- [ ] Tests pass: ./gradlew testDebugUnitTest

---

## Dependencies

- **Blocked by:** None
- **Blocks:** None

---

## Files to Review

- `witness-validation/app/src/main/java/com/witness/validation/ui/SettingsActivity.kt`
- `witness-validation/app/src/main/java/com/witness/validation/auth/PinManager.kt`

---

## Related

- Task #22: PIN Change Requires Current PIN (completed)
- Task #41: Research PIN Security Patterns
