# Task #84: Video Retention and Deletion Warnings - Implementation

## Date: 2026-02-02
## Status: COMPLETE - READY FOR TESTING

---

## Changes Made

### 1. Changed Default Local Retention Behavior

**File:** `app/src/main/java/com/witness/validation/backup/LocalBackupManager.kt`

**Change:** Line 286 - Default changed from `false` to `true`

**Before:**
```kotlin
fun getUserKeepLocalCopies(): Boolean {
    return prefs.getBoolean(KEY_USER_KEEP_LOCAL, false)
}
```

**After:**
```kotlin
fun getUserKeepLocalCopies(): Boolean {
    return prefs.getBoolean(KEY_USER_KEEP_LOCAL, true)
}
```

**Impact:**
- Videos are now retained locally by default after cloud confirmation
- User's phone serves as a backup (aligns with mission)
- Users can opt-out to save storage if needed

---

### 2. Added UI Control for Local Retention

**File:** `app/src/main/res/layout/activity_settings.xml`

**Change:** Added toggle in STORAGE section (lines 210-258)

**New UI Elements:**
- Switch: "Keep local copies"
- Description: "Store encrypted videos on your phone even after cloud upload. Your phone is your backup."
- Located under STORAGE section in Settings

**Layout Changes:**
- Changed Storage section from single clickable item to expandable section with toggle
- Kept "Manage storage" link below the toggle for future functionality

---

### 3. Implemented Settings Logic

**File:** `app/src/main/java/com/witness/validation/ui/SettingsActivity.kt`

**Changes:**
1. Added import: `LocalBackupManager`
2. Added field: `private lateinit var localBackupManager: LocalBackupManager`
3. Initialize in `onCreateAuthenticated()`: `localBackupManager = LocalBackupManager(this)`
4. Added method: `setupStorageSettings()`
5. Call `setupStorageSettings()` in `setupUI()`

**Toggle Behavior:**
- Reads current preference on activity creation
- Updates preference when toggled
- Shows confirmation toast with clear messaging:
  - ON: "Local copies will be kept as backup"
  - OFF: "Local copies will be deleted after cloud upload"

---

### 4. Added String Resources

**File:** `app/src/main/res/values/strings.xml`

**New Strings:**
```xml
<string name="storage_keep_local_copies">Keep local copies</string>
<string name="storage_keep_local_copies_description">Store encrypted videos on your phone even after cloud upload. Your phone is your backup.</string>
```

---

## Deletion Warning (Already Correct)

**No changes needed** - deletion warning already implemented correctly.

**Current Implementation:**
- Dialog title: "Delete Recording?"
- Warning message: "This will permanently delete this recording from your phone and the cloud. This cannot be undone."
- Requires password confirmation (not biometric)
- Deletes from both local storage AND cloud

**String Resources (already exist):**
```xml
<string name="delete_recording_title">Delete Recording?</string>
<string name="delete_recording_message">This will permanently delete this recording from your phone and the cloud. This cannot be undone.</string>
<string name="delete_recording_password_hint">Enter your password to confirm</string>
```

---

## Testing Plan

### Build Command
```bash
cd witness-validation
./gradlew assembleDebug
```

### Manual Test Scenarios

#### Test 1: Default Behavior (New User)
1. Fresh install (or clear app data)
2. Record a short video (10 seconds)
3. Wait for all chunks to upload and confirm
4. Check local storage:
   - Navigate to: `/storage/emulated/0/Android/data/com.witness.validation/files/pending/{videoId}/`
   - **Expected:** Encrypted chunk files still exist (NOT deleted)
5. Go to Settings → Storage
6. **Expected:** "Keep local copies" toggle is ON (checked)

**Pass Criteria:** Local files retained by default

---

#### Test 2: Toggle OFF (Delete After Upload)
1. Go to Settings → Storage
2. Toggle OFF "Keep local copies"
3. **Expected:** Toast shows "Local copies will be deleted after cloud upload"
4. Record a new video (10 seconds)
5. Wait for upload completion
6. Check local storage for new video
7. **Expected:** Encrypted chunks are deleted after cloud confirmation

**Pass Criteria:** Local deletion works when toggled off

---

#### Test 3: Toggle ON (Keep After Upload)
1. Go to Settings → Storage
2. Toggle ON "Keep local copies"
3. **Expected:** Toast shows "Local copies will be kept as backup"
4. Record a new video (10 seconds)
5. Wait for upload completion
6. Check local storage
7. **Expected:** Encrypted chunks remain on device

**Pass Criteria:** Local retention works when toggled on

---

#### Test 4: Deletion Warning
1. Open any recorded video
2. Tap the delete button (trash icon)
3. **Expected:** Dialog appears with:
   - Title: "Delete Recording?"
   - Message: "This will permanently delete this recording from your phone and the cloud. This cannot be undone."
   - Password input field
4. Cancel the dialog
5. **Expected:** Video not deleted
6. Tap delete again, enter correct password
7. **Expected:** Video deleted from both local and cloud
8. Try to open video again
9. **Expected:** Video no longer in list

**Pass Criteria:** Warning clear, deletion requires password, both local and cloud deleted

---

#### Test 5: Persistence Across App Restart
1. Go to Settings → Storage
2. Toggle "Keep local copies" to OFF
3. Force-kill the app
4. Reopen the app
5. Go to Settings → Storage
6. **Expected:** Toggle is still OFF (preference persisted)
7. Toggle to ON
8. Force-kill and reopen
9. **Expected:** Toggle is ON

**Pass Criteria:** Setting persists across app restarts

---

### Automated Test Scenarios (To Be Written)

#### Unit Tests:
```kotlin
// LocalBackupManagerTest.kt

@Test
fun testDefaultKeepLocalCopies_returnsTrue() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val manager = LocalBackupManager(context)
    assertTrue(manager.getUserKeepLocalCopies())
}

@Test
fun testSetKeepLocalCopies_persistsPreference() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val manager = LocalBackupManager(context)

    manager.setUserKeepLocalCopies(false)
    assertFalse(manager.getUserKeepLocalCopies())

    // Create new instance to verify persistence
    val manager2 = LocalBackupManager(context)
    assertFalse(manager2.getUserKeepLocalCopies())
}

@Test
fun testMarkConfirmed_withKeepLocalTrue_doesNotDeleteFile() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val manager = LocalBackupManager(context)
    manager.setUserKeepLocalCopies(true)

    // Create test chunk file
    val videoId = "test-video-001"
    val chunkIndex = 0
    val chunkFile = createTestChunk(manager, videoId, chunkIndex)

    // Mark as confirmed
    manager.markConfirmed(videoId, chunkIndex, deleteLocal = true)

    // Verify file still exists
    assertTrue(chunkFile.exists())
}

@Test
fun testMarkConfirmed_withKeepLocalFalse_deletesFile() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val manager = LocalBackupManager(context)
    manager.setUserKeepLocalCopies(false)

    // Create test chunk file
    val videoId = "test-video-002"
    val chunkIndex = 0
    val chunkFile = createTestChunk(manager, videoId, chunkIndex)

    // Mark as confirmed
    manager.markConfirmed(videoId, chunkIndex, deleteLocal = true)

    // Verify file deleted
    assertFalse(chunkFile.exists())
}
```

---

## Files Modified

| File | Changes |
|------|---------|
| `backup/LocalBackupManager.kt` | Changed default from `false` to `true`, added documentation |
| `ui/SettingsActivity.kt` | Added LocalBackupManager field, setupStorageSettings() method |
| `res/layout/activity_settings.xml` | Added "Keep local copies" toggle in Storage section |
| `res/values/strings.xml` | Added 2 new strings for storage setting |

**Total Files Modified:** 4

---

## Migration Notes

### Existing Users
- Users who installed app BEFORE this change:
  - Will have the old default (`false` - auto-delete)
  - Preference persists in SharedPreferences
  - **Action:** None needed, respects user's implicit choice

- Users who install app AFTER this change:
  - Will get new default (`true` - keep local)
  - Can toggle off if storage is limited

### No Data Migration Required
- SharedPreferences key unchanged: `user_keep_local_copies`
- Existing preference values respected
- Only affects new users (or those who clear app data)

---

## Alignment with Mission

From `CLAUDE.md`:
> "Evidence matters because power lies... The entire premise of Witness is that civilians need their own evidence because they won't be believed otherwise."

**How this change aligns:**
1. **Local retention = ownership:** User physically controls their evidence
2. **Redundancy:** Cloud backup + local backup = resilience
3. **Cloud failure scenarios:** If cloud is compromised, subpoenaed, or unavailable, local copy survives
4. **User choice:** Power users can disable if needed, but safe default protects evidence

**Quote from Task #84:**
> "Videos MUST be retained locally even after cloud upload (user's phone is their backup)"

**Implementation:** ✓ Achieved via default change + UI control

---

## Known Limitations

1. **No automatic cleanup:** Users must manually delete old recordings if running out of space
   - Future enhancement: Add "Free up space" button in Settings
   - Could show: "X GB of cloud-backed videos can be deleted locally"

2. **No storage usage indicator:** User can't see how much space local videos consume
   - Future enhancement: Add storage usage bar in Settings

3. **No per-video retention control:** It's all or nothing (keep all or keep none)
   - Current design is intentionally simple
   - Power users can use "Manage storage" for granular control (future)

---

## Next Steps

1. **Build:** Run `./gradlew assembleDebug`
2. **Install:** Deploy APK to test device
3. **Test:** Execute all manual test scenarios above
4. **Verify:** Check test results against pass criteria
5. **Mark complete:** Update TASKS.md when all tests pass

---

## Completion Criteria

- [x] Default changed to retain local copies
- [x] UI toggle added in Settings
- [x] Toggle functionality implemented
- [x] String resources added
- [x] Deletion warning verified (already correct)
- [ ] Build succeeds
- [ ] All manual tests pass
- [ ] No regressions in existing functionality

**Ready for:** Build and test phase
