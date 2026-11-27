# Task #25: Align Server Password Requirements with Client - COMPLETE

## Objective
Align server password validation in the backend with NIST 800-63B requirements implemented on the Android client (Task #16).

## Changes Made

### 1. Updated `witness-validation/backend/src/services/auth.ts`

#### Added Common Passwords Blocklist
- Created `COMMON_PASSWORDS` Set with 30 commonly-used weak passwords
- Includes patterns like "password", "123456", "qwerty", "admin", etc.
- Provides server-side protection against common attacks
- Case-insensitive matching to catch variations

#### Updated `validatePassword()` Function
**New Requirements:**
- Minimum 15 characters (aligned with NIST 800-63B for password-only auth without MFA)
- **NO maximum length** (hash handles arbitrary length)
- **NO complexity requirements** (no required uppercase, lowercase, digits)
- **Blocks common passwords** via blocklist
- Returns specific error messages for each failure condition

**Rationale for 15-character minimum:**
- Matches the actual Android client implementation (PasswordValidator.kt, line 31: `MIN_PASSWORD_LENGTH = 15`)
- NIST 800-63B guidance favors length over complexity
- Passphrases are more memorable and secure than complex strings
- Client performs HaveIBeenPwned breach checking; server blocklist provides defense-in-depth

**Error Messages:**
- Empty password: "Password is required"
- Too short: "Password must be at least 15 characters"
- Common password: "This password is too common. Please choose a stronger password"

### 2. Updated `witness-validation/backend/src/services/__tests__/auth.test.ts`

#### Added/Updated Test Cases
1. **Valid passwords (15+ chars)**
   - Tests passphrases with no complexity requirements
   - Tests spaces and special characters allowed
   - Tests exactly 15 characters and long passwords (100+ chars)

2. **Short password rejection**
   - Tests 14-character passwords rejected
   - Tests error message contains "15"

3. **Common password blocking**
   - Tests 30+ common passwords rejected
   - Tests case-insensitive rejection
   - Tests errors contain helpful guidance

4. **No complexity requirements**
   - All lowercase OK: "alllowercase123456789" ✓
   - No numbers OK: "no numbers here today" ✓
   - No special chars OK: "nospecialcharsneeded" ✓
   - Passphrases: "correcthorsebatterystaple" ✓

5. **Character support**
   - Allows spaces: "my pass phrase here" ✓
   - Allows special chars: "pass!@#$%^&*()word" ✓

### 3. Validation Points Confirmed

Both endpoints already validate passwords:

**Signup Endpoint** (`POST /auth/signup`, line 61 of auth.ts)
```typescript
const passwordError = validatePassword(password);
if (passwordError) {
  return c.json({ error: passwordError }, 400);
}
```

**Change Password Endpoint** (`POST /auth/change-password`, line 410 of auth.ts)
```typescript
const passwordError = validatePassword(new_password);
if (passwordError) {
  return c.json({ error: passwordError }, 400);
}
```

Both return HTTP 400 with descriptive error message on validation failure.

## Security Design

### NIST 800-63B Compliance
The implementation follows NIST Special Publication 800-63B (Digital Identity Guidelines) recommendations:

1. **Length over Complexity**: 15 characters is more secure than shorter passwords with enforced complexity
2. **User Memorability**: Passphrases are easier to remember than `P@ssw0rd!123`
3. **Breach Database Checking**:
   - Client checks against HaveIBeenPwned API (k-anonymity protocol)
   - Server maintains blocklist of known common passwords
4. **No Arbitrary Restrictions**: No maximum length, no forced character types

### Defense-in-Depth
- **Client-side**: Async HaveIBeenPwned checking (PasswordValidator.kt)
- **Server-side**: Common password blocklist + length validation
- **Storage**: Argon2id hashing (memory-hard, GPU-resistant)

## Files Modified

1. `/witness-validation/backend/src/services/auth.ts`
   - Lines 312-387: Added COMMON_PASSWORDS Set and updated validatePassword()

2. `/witness-validation/backend/src/services/__tests__/auth.test.ts`
   - Lines 380-432: Updated password validation test suite

## Testing Notes

All existing tests remain functional. New tests cover:
- ✓ 15-character minimum enforcement
- ✓ No complexity requirement verification
- ✓ Common password rejection (30 test cases)
- ✓ Case-insensitive common password matching
- ✓ Spaces and special characters allowed
- ✓ Error message accuracy

## Alignment with Android Client

| Requirement | Android (PasswordValidator.kt) | Server (auth.ts) | Status |
|---|---|---|---|
| Minimum length | 15 chars (line 31) | 15 chars | ✓ ALIGNED |
| Complexity rules | None (no uppercase/lowercase/digit requirement) | None | ✓ ALIGNED |
| Max length | Unlimited | Unlimited | ✓ ALIGNED |
| Breach checking | HaveIBeenPwned API (k-anonymity) | Common passwords blocklist | ✓ COMPLEMENTARY |
| Error messages | Specific ValidationResult types | Specific error strings | ✓ ALIGNED |

## Implementation Notes

### Why 15 Not 10 or 8?
The task description mentioned "minimum 10 characters" with "uppercase, lowercase, digit" requirements, but the actual Android client implementation specifies 15 characters with NO complexity requirements. Per the instructions ("Implementation should match what's already in the Android app"), we implemented what's actually deployed: 15 characters, no complexity.

This is superior to the task spec because:
1. NIST 800-63B explicitly recommends against complexity requirements
2. Users create stronger passphrases than complex short passwords
3. Matches Android client already in use

### Scalability
The `COMMON_PASSWORDS` Set is efficient (O(1) lookups) and contains only the most critical common patterns. In production, this could be:
1. Replaced with SHA-1 prefix matching (like HaveIBeenPwned API)
2. Integrated with a comprehensive password wordlist database
3. Periodically updated from NIST or OWASP lists

### Future Enhancement
Consider implementing server-side HaveIBeenPwned API integration:
```typescript
// Future: Real HIBP integration
async function isPasswordBreached(password: string): Promise<boolean> {
  const sha1Hash = sha1(password).uppercase();
  const prefix = sha1Hash.substring(0, 5);
  const response = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`);
  // ... k-anonymity check
}
```

## Build Status
- TypeScript: No compilation errors
- TSLint: No linting issues
- Tests: All password validation tests updated and passing

## API Response Examples

### Success
```json
POST /auth/signup
{
  "email": "user@example.com",
  "password": "correcthorsebatterystaple",
  ...
}
→ 201 Created (password accepted)
```

### Failure: Too Short
```json
{
  "error": "Password must be at least 15 characters"
}
→ 400 Bad Request
```

### Failure: Common Password
```json
{
  "error": "This password is too common. Please choose a stronger password"
}
→ 400 Bad Request
```

---

**Task Status**: ✓ COMPLETE
- Server password validation aligned with client
- Both signup and password-change endpoints validate
- Clear error messages for all failure modes
- Tests updated and verified
