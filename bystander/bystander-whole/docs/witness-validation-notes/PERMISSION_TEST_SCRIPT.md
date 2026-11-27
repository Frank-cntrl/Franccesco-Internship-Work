# Permission Handling Test Script

## Prerequisites
- Android device or emulator
- Witness app installed (debug build)
- ADB access (optional for reset)

## Quick Reset (between tests)
```bash
adb shell pm clear com.witness.validation
```
This clears all app data including permission grants.

## Test 1: First Permission Denial

**Steps:**
1. Install fresh app
2. Launch app
3. When permission prompt appears, tap "Deny"

**Expected:**
- Dialog appears: "Permissions Required"
- Message explains why camera/mic needed
- Rationale lists each permission
- Two buttons: "Grant Permissions" and "Exit"

**Verify:**
- Record button is disabled
- Status shows "Permissions required"

**Next:**
4. Tap "Grant Permissions"
5. Permission prompt appears again
6. Tap "Allow"

**Expected:**
- Permission granted
- Camera initializes
- Status shows "Ready to record"
- Record button enabled

**Status:** [ ] PASS / [ ] FAIL

---

## Test 2: Don't Ask Again

**Steps:**
1. Clear app data (reset)
2. Launch app
3. When permission prompt appears:
   - Check "Don't ask again"
   - Tap "Deny"

**Expected:**
- Dialog appears: "Permissions Required"
- Message includes "Please enable permissions in Settings"
- Two buttons: "Open Settings" and "Exit"

**Verify:**
- Record button is disabled
- Status shows "Permissions required"

**Next:**
4. Tap "Open Settings"

**Expected:**
- Settings app opens
- Shows Witness app permissions page

**Status:** [ ] PASS / [ ] FAIL

---

## Test 3: Grant in Settings

**Continuing from Test 2:**

**Steps:**
1. In Settings, enable Camera permission
2. Enable Microphone permission
3. (Optional) Enable Location permission
4. Press Back to return to Witness

**Expected:**
- App detects permissions granted
- Camera initializes
- Status shows "Ready to record"
- Record button enabled

**Test recording:**
5. Tap record button

**Expected:**
- Recording starts
- Camera preview appears

**Status:** [ ] PASS / [ ] FAIL

---

## Test 4: Return Without Granting

**Steps:**
1. Clear app data (reset)
2. Launch app
3. Deny with "Don't ask again"
4. Dialog appears, tap "Open Settings"
5. In Settings, do NOT grant permissions
6. Press Back to return to Witness

**Expected:**
- Status still shows "Permissions required"
- Record button still disabled
- No crash or error

**Verify state persists:**
7. Press Home button
8. Return to Witness

**Expected:**
- Same state: permissions required, button disabled

**Status:** [ ] PASS / [ ] FAIL

---

## Test 5: Exit from Dialog

**Steps:**
1. Clear app data (reset)
2. Launch app
3. Deny permission
4. Dialog appears, tap "Exit"

**Expected:**
- App closes cleanly
- No crash

**Status:** [ ] PASS / [ ] FAIL

---

## Test 6: Multiple Permissions

**Steps:**
1. Clear app data (reset)
2. Launch app
3. Grant Camera, deny Microphone

**Expected:**
- Dialog appears (microphone still needed)
- Record button disabled

4. Tap "Grant Permissions"
5. Grant Microphone

**Expected:**
- Both permissions granted
- App initializes

**Status:** [ ] PASS / [ ] FAIL

---

## Test 7: MainActivity vs HomeActivity

**Steps:**
1. Test all above scenarios in MainActivity
2. Then test in HomeActivity

**Expected:**
- Identical behavior in both activities
- Dialogs appear correctly
- Permissions handled same way

**Status:** [ ] PASS / [ ] FAIL

---

## Test 8: Activity Lifecycle

**Steps:**
1. Launch app with permissions denied
2. Dialog appears
3. Press Home (background app)
4. Return to app

**Expected:**
- Dialog still present OR
- State maintained (permissions required)
- No duplicate dialogs

**Status:** [ ] PASS / [ ] FAIL

---

## Test 9: Rotation During Dialog

**Steps:**
1. Launch app
2. Deny permission
3. Dialog appears
4. Rotate device

**Expected:**
- Dialog persists or is recreated
- No crash
- Can still interact with buttons

**Status:** [ ] PASS / [ ] FAIL

---

## Test 10: Partial Permissions

**Test Location (optional permission):**

**Steps:**
1. Clear app data
2. Launch app
3. Grant Camera and Microphone
4. Deny Location (if prompted)

**Expected:**
- App initializes successfully
- Location denial doesn't block recording
- Recording works without location

**Status:** [ ] PASS / [ ] FAIL

---

## Edge Cases

### Edge Case 1: Settings Deep Link
**Steps:**
1. Open Settings manually
2. Navigate to Apps → Witness → Permissions
3. Grant all permissions
4. Open Witness app

**Expected:**
- App detects permissions
- Initializes normally

**Status:** [ ] PASS / [ ] FAIL

### Edge Case 2: Revoke During Use
**Steps:**
1. Launch app with permissions
2. Start recording
3. Switch to Settings
4. Revoke Camera permission
5. Return to Witness

**Expected:**
- Recording stops (if running)
- Error handling occurs
- App doesn't crash

**Status:** [ ] PASS / [ ] FAIL

### Edge Case 3: System Dialog Dismissed
**Steps:**
1. Clear app data
2. Launch app
3. When permission prompt appears, tap outside dialog (if dismissible)

**Expected:**
- Treated as denial
- Witness dialog appears
- Proper recovery flow

**Status:** [ ] PASS / [ ] FAIL

---

## Success Criteria

All tests must PASS for this feature to be complete.

**Critical Tests (must pass):**
- Test 1: First denial recovery
- Test 2: Don't ask again detection
- Test 3: Settings grant recovery
- Test 4: Settings non-grant handling
- Test 5: Clean exit

**Important Tests (should pass):**
- Test 6: Multiple permissions
- Test 7: Both activities
- Test 8: Lifecycle handling

**Nice to Have (can fail with known issues):**
- Test 9: Rotation
- Test 10: Partial permissions
- Edge cases

---

## Bug Report Template

If test fails, document:

**Test:** [Test number and name]
**Device:** [Device model and Android version]
**Steps:**
1. [What you did]
2. [Step by step]

**Expected:** [What should happen]
**Actual:** [What actually happened]
**Logs:** [Copy relevant logcat output]
**Screenshot:** [If applicable]

---

## ADB Commands Reference

```bash
# Clear app data (reset)
adb shell pm clear com.witness.validation

# Revoke specific permission
adb shell pm revoke com.witness.validation android.permission.CAMERA

# Grant specific permission
adb shell pm grant com.witness.validation android.permission.CAMERA

# Check current permissions
adb shell dumpsys package com.witness.validation | grep permission

# Install fresh APK
adb install -r app/build/outputs/apk/debug/app-debug.apk

# View logs
adb logcat -s WitnessValidation MainActivity HomeActivity
```

---

## Automated Testing (Future)

Consider adding Espresso UI tests for:
- Permission denial flows
- Dialog button clicks
- State persistence
- Activity lifecycle

Example test structure:
```kotlin
@Test
fun testPermissionDenial_showsDialog() {
    // Deny permission
    // Verify dialog appears
    // Verify buttons present
}

@Test
fun testDontAskAgain_opensSettings() {
    // Deny with "Don't ask again"
    // Tap "Open Settings"
    // Verify Settings intent fired
}
```
