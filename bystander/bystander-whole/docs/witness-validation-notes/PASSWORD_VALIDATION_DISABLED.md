# Password Validation Temporarily Disabled for Internal Testing

**Date:** 2026-02-02
**Purpose:** Enable internal testing with simple passwords
**Status:** TEMPORARY - Re-enable before production release

---

## Summary

Password strength requirements have been temporarily disabled in both the Android app and backend to facilitate internal testing. All password validation logic remains in place but is bypassed via a feature flag.

---

## Changes Made

### 1. Android App - PasswordValidator.kt

**File:** `witness-validation/app/src/main/java/com/witness/validation/auth/PasswordValidator.kt`

**Changes:**
- Added `VALIDATION_ENABLED = false` constant at top of object
- Modified `validateLength()` to return `Valid` when `VALIDATION_ENABLED = false`
- Modified `checkBreached()` to return `Valid` when `VALIDATION_ENABLED = false`

**Current Behavior:**
- Accepts any password (including single character passwords)
- Does not check against HaveIBeenPwned database
- Does not enforce 15-character minimum

**To Re-enable:**
```kotlin
private const val VALIDATION_ENABLED = true
```

### 2. Backend - auth.ts

**File:** `witness-validation/backend/src/services/auth.ts`

**Changes:**
- Added `VALIDATION_ENABLED = false` constant before `validatePassword()`
- Modified `validatePassword()` to bypass length and common password checks when `VALIDATION_ENABLED = false`
- Still requires non-empty password (basic sanity check)

**Current Behavior:**
- Accepts any non-empty password
- Does not enforce 15-character minimum
- Does not check against common password list

**To Re-enable:**
```typescript
const VALIDATION_ENABLED = true;
```

---

## Build & Deployment Status

### Backend
✅ **Built:** `npm run build` - Success
✅ **Deployed:** `npm run deploy` - Success
🌐 **Endpoint:** https://YOUR_WORKERS_DEV.workers.dev
📦 **Version ID:** 3370bf4f-ebf4-4e9c-a27a-6f0a26cfdbb6

### Android App
✅ **Built:** `./gradlew.bat assembleDebug` - Success
📱 **APK Location:** `witness-validation/app/build/outputs/apk/debug/app-debug.apk`
📊 **APK Size:** 38 MB

---

## Testing Instructions

### 1. Install APK

**Option A: ADB Install**
```bash
adb install -r witness-validation/app/build/outputs/apk/debug/app-debug.apk
```

**Option B: Manual Install**
- Copy APK to device
- Enable "Install from Unknown Sources" in Settings
- Tap APK file to install

### 2. Smoke Test

1. **Launch App**
   - Open Witness app

2. **Test Signup**
   - Tap "Sign Up"
   - Email: `test@example.com`
   - Password: `1` (single character - should work now!)
   - Confirm Password: `1`
   - Tap "Sign Up"
   - **Expected:** Account created successfully

3. **Test Login**
   - Enter email: `test@example.com`
   - Enter password: `1`
   - Tap "Log In"
   - **Expected:** Login successful

4. **Verify Normal Flow**
   - Navigate to home screen
   - Verify app functions normally

---

## Original Requirements (Currently Bypassed)

### NIST 800-63B Password Requirements
- ✅ Minimum 15 characters (BYPASSED)
- ✅ Check against HaveIBeenPwned (BYPASSED)
- ✅ No composition rules (still true)
- ✅ All printable characters allowed (still true)

---

## Re-enabling Validation

### Before Production Release:

1. **Android App:**
   - Edit `witness-validation/app/src/main/java/com/witness/validation/auth/PasswordValidator.kt`
   - Change `private const val VALIDATION_ENABLED = false` to `true`
   - Rebuild: `./gradlew.bat assembleDebug` (or `assembleRelease` for production)

2. **Backend:**
   - Edit `witness-validation/backend/src/services/auth.ts`
   - Change `const VALIDATION_ENABLED = false;` to `true`
   - Deploy: `npm run deploy`

3. **Verify:**
   - Test signup with weak password (e.g., "test")
   - Should reject with "Password must be at least 15 characters"
   - Test with strong password (15+ chars)
   - Should check against HIBP and accept if not breached

---

## Security Notes

⚠️ **WARNING:** This configuration is for **internal testing only**.

- **Do NOT** deploy to production with validation disabled
- **Do NOT** create user accounts with weak passwords that you intend to keep
- **Do NOT** test with real credentials or sensitive data
- Test accounts created with weak passwords should be deleted before re-enabling validation

---

## Rollback

If you need to rollback to strict validation immediately:

### Backend (Emergency Rollback)
```bash
cd witness-validation/backend
# Edit auth.ts to set VALIDATION_ENABLED = true
npm run build
npm run deploy
```

### Android (Emergency Rollback)
```bash
cd witness-validation
# Edit PasswordValidator.kt to set VALIDATION_ENABLED = true
./gradlew.bat assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

---

## Files Modified

1. `witness-validation/app/src/main/java/com/witness/validation/auth/PasswordValidator.kt`
2. `witness-validation/backend/src/services/auth.ts`

---

## Next Steps

1. Install APK on test device
2. Run smoke tests with simple passwords
3. Perform internal testing
4. **Before production:** Re-enable validation in both files
5. **Before production:** Delete any test accounts with weak passwords
