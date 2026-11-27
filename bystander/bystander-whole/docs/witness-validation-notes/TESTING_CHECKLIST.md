# Password Memory Hygiene - Testing Checklist

## Pre-Testing Setup

- [ ] Build the app successfully: `./gradlew assembleDebug`
- [ ] Install on device/emulator: `./gradlew installDebug`
- [ ] Clear app data to start fresh

---

## Test 1: Signup Flow (Happy Path)

### Steps
1. Launch app
2. Navigate to signup screen
3. Enter valid email (e.g., `test@example.com`)
4. Enter valid password (15+ characters, not breached)
5. Enter matching confirm password
6. Tap "Sign Up"

### Expected Results
- [ ] Password validation passes (15+ chars)
- [ ] Breach check completes
- [ ] Signup succeeds
- [ ] User logged in successfully
- [ ] Password fields cleared after submission

### Memory Hygiene Verification
- [ ] Check logcat: no password logged
- [ ] Password CharArray should be zeroed (requires debugger/memory inspector)

---

## Test 2: Signup Flow (Password Too Short)

### Steps
1. Launch app
2. Navigate to signup screen
3. Enter valid email
4. Enter short password (e.g., "short")
5. Tap "Sign Up"

### Expected Results
- [ ] Error shown: "Password must be at least 15 characters"
- [ ] Signup blocked
- [ ] Password field NOT cleared (user can edit)

### Memory Hygiene Verification
- [ ] Password cleared from CharArray after validation
- [ ] No password in logs

---

## Test 3: Signup Flow (Passwords Don't Match)

### Steps
1. Launch app
2. Navigate to signup screen
3. Enter valid email
4. Enter valid password (15+ chars)
5. Enter different confirm password
6. Tap "Sign Up"

### Expected Results
- [ ] Error shown: "Passwords don't match"
- [ ] Signup blocked
- [ ] Fields NOT cleared (user can edit)

### Memory Hygiene Verification
- [ ] Both password CharArrays zeroed after comparison
- [ ] No passwords in logs

---

## Test 4: Signup Flow (Breached Password)

### Steps
1. Launch app
2. Navigate to signup screen
3. Enter valid email
4. Enter known breached password (e.g., "passwordpassword123")
5. Enter matching confirm password
6. Tap "Sign Up"

### Expected Results
- [ ] Error shown: "This password has been found in data breaches"
- [ ] Signup blocked
- [ ] Password fields cleared for security

### Memory Hygiene Verification
- [ ] Password CharArray zeroed after breach check
- [ ] Only SHA-1 hash prefix sent to HIBP (not full password)
- [ ] No password in logs

---

## Test 5: Login Flow (Happy Path)

### Steps
1. Launch app (with existing account)
2. Navigate to login screen
3. Enter valid email
4. Enter correct password
5. Tap "Login"

### Expected Results
- [ ] Login succeeds
- [ ] Master key derived
- [ ] User keys loaded
- [ ] Navigates to home screen
- [ ] Password field cleared

### Memory Hygiene Verification
- [ ] Password CharArray zeroed after login
- [ ] No password in logs
- [ ] Master key stored in SessionKeyHolder (encrypted)

---

## Test 6: Login Flow (Wrong Password)

### Steps
1. Launch app
2. Navigate to login screen
3. Enter valid email
4. Enter incorrect password
5. Tap "Login"

### Expected Results
- [ ] Error shown: "Invalid email or password"
- [ ] Login blocked
- [ ] Password field cleared for security

### Memory Hygiene Verification
- [ ] Password CharArray zeroed after failed attempt
- [ ] No password in logs

---

## Test 7: Login Flow (Network Error)

### Steps
1. Enable airplane mode
2. Launch app
3. Navigate to login screen
4. Enter credentials
5. Tap "Login"

### Expected Results
- [ ] Error shown: "Network error. Check your connection."
- [ ] Login blocked
- [ ] Password field cleared

### Memory Hygiene Verification
- [ ] Password CharArray zeroed even on network error
- [ ] No password in logs

---

## Test 8: PIN Setup

### Steps
1. Login successfully
2. Navigate to Settings
3. Enable PIN protection
4. Enter 4-6 digit PIN
5. Confirm PIN

### Expected Results
- [ ] PIN setup succeeds
- [ ] PIN stored (hashed) in encrypted SharedPreferences
- [ ] PIN entry fields cleared

### Memory Hygiene Verification
- [ ] PIN StringBuilder cleared after setup
- [ ] Only SHA-256 hash stored, not plaintext PIN
- [ ] No PIN in logs

---

## Test 9: PIN Entry (Correct PIN)

### Steps
1. Enable PIN protection
2. Navigate to video library (PIN required)
3. Enter correct PIN

### Expected Results
- [ ] PIN verified
- [ ] Access granted to library
- [ ] PIN field cleared

### Memory Hygiene Verification
- [ ] PIN StringBuilder cleared after verification
- [ ] No PIN in logs

---

## Test 10: PIN Entry (Wrong PIN)

### Steps
1. Enable PIN protection
2. Navigate to video library
3. Enter incorrect PIN

### Expected Results
- [ ] Error: "Incorrect PIN. X attempts remaining."
- [ ] Access denied
- [ ] PIN field cleared
- [ ] Shake animation on PIN dots

### Memory Hygiene Verification
- [ ] PIN StringBuilder cleared after failed attempt
- [ ] No PIN in logs

---

## Test 11: PIN Lockout

### Steps
1. Enable PIN protection
2. Navigate to video library
3. Enter wrong PIN 3 times

### Expected Results
- [ ] Error: "Too many failed attempts. Please restart the app."
- [ ] Number pad disabled
- [ ] Biometric button disabled
- [ ] App locked until restart

### Memory Hygiene Verification
- [ ] PIN StringBuilder cleared after each attempt
- [ ] No PINs in logs

---

## Test 12: Activity Destruction During Login

### Steps
1. Navigate to login screen
2. Enter credentials
3. Tap "Login"
4. IMMEDIATELY press home button (background app)
5. Swipe up to kill app from recents

### Expected Results
- [ ] App gracefully handles destruction
- [ ] No crash

### Memory Hygiene Verification
- [ ] onDestroy() called
- [ ] Password CharArray zeroed in finally block
- [ ] CancellationException caught and cleaned up

---

## Test 13: Password Change (Future Test)

**Note**: Password change functionality exists in AuthService but no UI yet.

### Steps (when UI implemented)
1. Login successfully
2. Navigate to settings
3. Select "Change Password"
4. Enter current password
5. Enter new password (15+ chars)
6. Confirm new password
7. Submit

### Expected Results
- [ ] Current password verified
- [ ] New master key derived
- [ ] Private key re-wrapped with new master key
- [ ] Password changed successfully
- [ ] All password fields cleared

### Memory Hygiene Verification
- [ ] All password CharArrays zeroed
- [ ] Old master key cleared
- [ ] New master key stored in SessionKeyHolder
- [ ] No passwords in logs

---

## Logcat Verification (All Tests)

### Commands
```bash
# Clear logcat
adb logcat -c

# Watch logcat during test
adb logcat | grep -i "witness"

# Search for password leaks (should find NONE)
adb logcat | grep -i "password"
adb logcat | grep -i "pin"
```

### What to Look For
- ✅ "Login successful", "Signup successful" status messages
- ✅ "Master key derived" status messages
- ❌ NO actual password values
- ❌ NO actual PIN values
- ❌ NO token values (refresh/access tokens)
- ❌ NO email addresses

---

## Memory Inspector (Advanced)

### Android Studio Profiler
1. Run app with debugger attached
2. Open Memory Profiler
3. Perform login/signup
4. Capture heap dump after operation completes
5. Search for String instances containing test password

### Expected Results
- [ ] No password String instances found (or minimal/transient)
- [ ] Password field Editable cleared
- [ ] CharArray instances zeroed (all '\0')

---

## Code Review Checklist

- [ ] All password parameters are `CharArray` not `String`
- [ ] All password CharArrays have `fill('\u0000')` after use
- [ ] All password operations in try-finally blocks
- [ ] All activities have onDestroy() cleanup
- [ ] No `Log.d()` calls with password/PIN values
- [ ] EditText fields cleared with `text?.clear()`
- [ ] PinManager uses SHA-256 hash, not plaintext
- [ ] Byte arrays zeroed after crypto operations

---

## Performance Testing

### Argon2 Derivation Time
1. Login with existing account
2. Check logcat for "Master key derived in Xms"

### Expected Results
- [ ] Derivation time < 3000ms on modern device
- [ ] Derivation time < 5000ms on older device
- [ ] No ANR (Application Not Responding)

---

## Regression Testing

### Ensure Existing Functionality Still Works
- [ ] Onboarding flow
- [ ] Video recording
- [ ] Video playback
- [ ] Trusted contacts
- [ ] Network settings
- [ ] Logout

---

## Sign-Off

- [ ] All tests passed
- [ ] No passwords in logs
- [ ] No crashes
- [ ] No ANRs
- [ ] Memory hygiene verified
- [ ] Code review completed

**Tested by**: _______________
**Date**: _______________
**Device**: _______________
**Android Version**: _______________
**Build**: _______________
