# PIN Protection - Quick Reference Guide

## What is PIN Protection?

PIN protection adds an extra security layer to your video library. When enabled, users must enter a 4-6 digit PIN code (or use biometric authentication) before they can view recorded videos.

## Key Features

- **4-6 digit PIN** - Flexible length for user preference
- **Biometric alternative** - Use fingerprint or face unlock instead of PIN
- **Failed attempt lockout** - 3 attempts max, then app must restart
- **Secure storage** - PIN hashed with SHA-256, stored in Android Keystore
- **No bypass** - Back button disabled, activity lifecycle protected

## User Flow

### Enabling PIN Protection

```
Settings Screen
   ↓
Toggle "PIN Protection" ON
   ↓
Redirected to PIN Setup
   ↓
Enter 4-6 digit PIN
   ↓
Confirm PIN (must match)
   ↓
Return to Settings (PIN enabled)
```

### Accessing Videos with PIN

```
Home Screen
   ↓
Tap "View Recordings"
   ↓
[If PIN enabled] → PIN Entry Screen
   ↓
Enter PIN or use Biometric
   ↓
[Success] → Video List
[Failure] → Try again (up to 3 times)
[3 Failures] → App locked (restart required)
```

### Changing PIN

```
Settings Screen
   ↓
Tap "Change PIN"
   ↓
Enter Current PIN
   ↓
Enter New PIN
   ↓
Confirm New PIN
   ↓
PIN Changed
```

### Disabling PIN

```
Settings Screen
   ↓
Toggle "PIN Protection" OFF
   ↓
Confirm in dialog
   ↓
PIN Protection Disabled
```

## Security Model

### PIN Storage
- PIN is **never** stored in plaintext
- SHA-256 hash computed before storage
- Stored in EncryptedSharedPreferences
- Backed by Android Keystore (hardware-backed if available)
- Never logged or transmitted to backend

### Failed Attempts
- Maximum **3 attempts** before lockout
- Counter persists across activity restarts
- Counter resets on app restart (full app close/reopen)
- Remaining attempts shown to user

### Bypass Prevention
- Back button blocked in PIN entry screen
- PIN verification runs before video list initialization
- Activity flags prevent task switching bypass
- Biometric prompt requires strong authentication

## Architecture

### Class Diagram
```
PinManager
  ├── setPin(pin: String)
  ├── verifyPin(pin: String)
  ├── changePin(current: String, new: String)
  ├── disablePin()
  ├── setBiometricEnabled(enabled: Boolean)
  ├── isLocked()
  └── resetLock()

PinEntryActivity
  ├── Number pad (0-9)
  ├── Backspace button
  ├── Biometric button
  └── Cancel button

PinSetupActivity
  ├── Enter PIN
  ├── Confirm PIN
  └── Validation

VideoListActivity
  └── Check PIN → PinEntryActivity (if enabled)

SettingsActivity
  ├── PIN Protection toggle
  ├── Set/Change PIN button
  └── Biometric toggle
```

### Data Flow

#### PIN Setup
```
User → PinSetupActivity
   ↓
Enter PIN → Validate (4-6 digits)
   ↓
Confirm PIN → Match check
   ↓
PinManager.setPin() → Hash PIN
   ↓
EncryptedSharedPreferences → Store hash
   ↓
Return to Settings
```

#### PIN Verification
```
User → VideoListActivity
   ↓
Check PinManager.isPinEnabled()
   ↓
[If enabled] → PinEntryActivity
   ↓
Enter PIN → PinManager.verifyPin()
   ↓
Hash PIN → Compare with stored hash
   ↓
[Match] → Proceed to VideoListActivity
[No Match] → Increment failure count
   ↓
[3 Failures] → Lock app
```

## Configuration

### Constants (PinManager)

```kotlin
const val MIN_PIN_LENGTH = 4
const val MAX_PIN_LENGTH = 6
const val MAX_FAILED_ATTEMPTS = 3
```

To modify:
1. Change constants in `PinManager.kt`
2. Update UI text in layout files
3. Rebuild app

### Storage Keys

```kotlin
private const val PREFS_FILE_NAME = "witness_pin_prefs"
private const val KEY_PIN_HASH = "pin_hash"
private const val KEY_PIN_ENABLED = "pin_enabled"
private const val KEY_BIOMETRIC_ENABLED = "biometric_enabled"
private const val KEY_FAILED_ATTEMPTS = "failed_attempts"
private const val KEY_LOCK_TIMESTAMP = "lock_timestamp"
```

## Testing

### Manual Test Cases

1. **Setup Flow**
   - [ ] Set 4-digit PIN
   - [ ] Set 6-digit PIN
   - [ ] Reject 3-digit PIN
   - [ ] Reject 7-digit PIN
   - [ ] Reject non-numeric input
   - [ ] Reject mismatched confirmation

2. **Verification Flow**
   - [ ] Correct PIN unlocks
   - [ ] Incorrect PIN shows error
   - [ ] Remaining attempts displayed
   - [ ] 3rd failure locks app
   - [ ] App restart resets lock

3. **Biometric Flow**
   - [ ] Enable biometric in settings
   - [ ] Biometric button visible
   - [ ] Fingerprint unlocks
   - [ ] Face unlock works
   - [ ] Failed biometric allows PIN retry

4. **Change PIN**
   - [ ] Current PIN verified
   - [ ] New PIN validated
   - [ ] Confirmation required
   - [ ] Changed PIN works

5. **Disable PIN**
   - [ ] Confirmation dialog shown
   - [ ] PIN removed successfully
   - [ ] Videos accessible without PIN
   - [ ] Settings UI updated

6. **Edge Cases**
   - [ ] Back button blocked
   - [ ] Task switcher blocked
   - [ ] Activity recreation preserved
   - [ ] App backgrounding preserved

### Automated Test Cases

```kotlin
@Test
fun testPinValidation() {
    val pinManager = PinManager(context)

    assertTrue(pinManager.isValidPin("1234"))  // 4 digits
    assertTrue(pinManager.isValidPin("123456")) // 6 digits
    assertFalse(pinManager.isValidPin("123"))   // Too short
    assertFalse(pinManager.isValidPin("1234567")) // Too long
    assertFalse(pinManager.isValidPin("12ab"))  // Non-numeric
}

@Test
fun testPinVerification() {
    val pinManager = PinManager(context)

    pinManager.setPin("1234")
    assertTrue(pinManager.verifyPin("1234"))
    assertFalse(pinManager.verifyPin("4321"))
}

@Test
fun testFailedAttempts() {
    val pinManager = PinManager(context)

    pinManager.setPin("1234")

    pinManager.verifyPin("0000") // Attempt 1
    assertEquals(2, pinManager.getRemainingAttempts())

    pinManager.verifyPin("0000") // Attempt 2
    assertEquals(1, pinManager.getRemainingAttempts())

    pinManager.verifyPin("0000") // Attempt 3
    assertTrue(pinManager.isLocked())
}
```

## Troubleshooting

### PIN Not Working

**Symptom:** Correct PIN rejected
**Possible Causes:**
- PIN changed in another session
- Keystore corruption
- EncryptedSharedPreferences reset

**Solution:**
1. Check logs for hash mismatch
2. Clear app data (Settings → Apps → Witness → Clear Data)
3. Set up PIN again

### App Locked After Failed Attempts

**Symptom:** Cannot enter PIN
**Expected Behavior:** This is correct - app requires restart

**Solution:**
1. Force close app (swipe away from recent apps)
2. Reopen app
3. Lock will be reset
4. Try PIN again

### Biometric Not Available

**Symptom:** Biometric button disabled
**Possible Causes:**
- Device doesn't support biometric
- Biometric not enrolled
- Security patch disabled feature

**Solution:**
1. Check Settings → Security → Biometric
2. Enroll fingerprint/face
3. Toggle biometric in Witness settings

## Implementation Notes

### Why SHA-256 for PIN Hashing?

PINs are typically short (4-6 digits), making them vulnerable to brute force. We use SHA-256 because:
1. Fast enough for mobile (no noticeable delay)
2. Sufficient for local storage (not network transmission)
3. Combined with Keystore encryption (double protection)
4. Lockout after 3 attempts prevents brute force

For enhanced security in future versions, consider:
- Argon2 or PBKDF2 (slower hashing)
- Salt per PIN (prevents rainbow tables)
- Biometric as primary, PIN as backup

### Why Reset on App Restart?

After 3 failed attempts, the app locks. We reset on app restart because:
1. **Physical device access required** - User must have physical access to restart app
2. **Balance security vs UX** - Permanent lockout is too harsh
3. **No remote brute force** - Attacker can't script attempts without physical access
4. **Simple recovery** - No need for account recovery flow

Alternative approaches:
- Time-based lockout (unlock after 30 minutes)
- Admin unlock via backend
- Device admin wipe after N failures

## Future Enhancements

### Potential Additions

1. **Pattern Lock** - Alternative to numeric PIN
2. **Time-Based Lockout** - Temporary lock instead of app restart
3. **PIN Complexity Rules** - No repeating digits, sequences
4. **Emergency Bypass Code** - One-time use backup code
5. **Remote Lock** - Lock from web dashboard
6. **Auto-Lock Timeout** - Lock after N minutes of inactivity
7. **PIN Expiry** - Force PIN change every N days

### Integration Ideas

1. **Per-Video PIN** - Different PIN for different videos
2. **Shared Access PIN** - Give contacts temporary PIN
3. **PIN for Deletion** - Require PIN to delete videos
4. **PIN for Settings** - Protect settings changes
5. **PIN for Emergency Alert** - Verify before sending

## Security Considerations

### Threat Model

**What PIN Protection Defends Against:**
- ✅ Casual snooping (friend/family picks up phone)
- ✅ Lost/stolen device (attacker has limited time)
- ✅ Shoulder surfing (biometric as alternative)

**What PIN Protection Does NOT Defend Against:**
- ❌ Advanced forensic tools (Keystore extraction)
- ❌ Rooted devices (Keystore bypass)
- ❌ Physical coercion (user forced to unlock)
- ❌ Malware with root access

### Recommendations

1. **Use strong PIN** - Avoid 1234, 0000, birth year
2. **Enable biometric** - Harder to shoulder surf
3. **Lock phone** - Device lock is first line of defense
4. **Encrypt device** - Full disk encryption recommended
5. **Keep app updated** - Security patches important

### Privacy Notes

- PIN hash never leaves device
- No analytics on PIN usage
- Failed attempts not logged remotely
- Biometric data stays in secure enclave
- No telemetry on lock/unlock events
