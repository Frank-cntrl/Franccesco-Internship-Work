# Task #84: Video Retention and Deletion Warnings - Analysis

## Date: 2026-02-02

## Requirements
1. Videos MUST be retained locally even after cloud upload (user's phone is their backup)
2. Deletion must have clear warning about permanence
3. Consider: should deletion delete local + cloud, or just cloud?

---

## Current Implementation Analysis

### 1. Local Video Retention After Upload

**Status: CONFIGURABLE (defaulting to DELETE)**

**Code Evidence:**

In `LocalBackupManager.kt` (lines 145-163):
```kotlin
fun markConfirmed(videoId: String, chunkIndex: Int, deleteLocal: Boolean = true) {
    val key = makeKey(videoId, chunkIndex)
    synchronized(chunkStates) {
        chunkStates[key]?.let { state ->
            chunkStates[key] = state.copy(
                status = ChunkStatus.CONFIRMED,
                confirmedAt = System.currentTimeMillis()
            )
            persistState()

            // Delete local file if appropriate
            if (deleteLocal && !getUserKeepLocalCopies()) {
                deleteLocalChunk(state.localPath)
            }
        }
    }
    updateStorageStats()
    Log.d(TAG, "Marked confirmed: $videoId/$chunkIndex")
}
```

**Current Behavior:**
- Default: `deleteLocal = true` in method signature
- Check: `!getUserKeepLocalCopies()` - reads from SharedPreferences
- Default preference value: `false` (line 286: `prefs.getBoolean(KEY_USER_KEEP_LOCAL, false)`)
- **Result: By default, local chunks ARE DELETED after cloud confirmation**

**Call Site in RecordingSession.kt (line 254):**
```kotlin
uploadManager.onChunkConfirmed = { vid, chunkIndex ->
    // Mark chunk as confirmed in local backup manager
    localBackupManager.markConfirmed(vid, chunkIndex)  // Uses default deleteLocal=true
    updateChunkSyncStatus(chunkIndex, ChunkSyncStatus.CLOUD_CONFIRMED)
    // ...
}
```

**User Control:**
- Getter: `getUserKeepLocalCopies()` - exposed via RecordingSession (line 848)
- Setter: `setUserKeepLocalCopies(keep: Boolean)` - exposed via RecordingSession (line 853)
- **No UI for this setting exists** - checked SettingsActivity.kt, no toggle present

---

### 2. Deletion Warning

**Status: IMPLEMENTED ✓**

**Code Evidence:**

In `VideoPlayerActivity.kt` (lines 360-404):
```kotlin
private fun showDeleteConfirmationDialog() {
    if (isDeleting) return

    // Create password input layout
    val inputLayout = TextInputLayout(this).apply {
        boxBackgroundMode = TextInputLayout.BOX_BACKGROUND_OUTLINE
        hint = getString(R.string.delete_recording_password_hint)
        endIconMode = TextInputLayout.END_ICON_PASSWORD_TOGGLE
        setPadding(48, 32, 48, 0)
    }

    val passwordInput = TextInputEditText(inputLayout.context).apply {
        inputType = android.text.InputType.TYPE_CLASS_TEXT or
                   android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
    }
    inputLayout.addView(passwordInput)

    val dialog = MaterialAlertDialogBuilder(this, R.style.Theme_WitnessValidation_Dialog)
        .setTitle(R.string.delete_recording_title)
        .setMessage(R.string.delete_recording_message)
        .setView(inputLayout)
        .setPositiveButton(R.string.delete_button, null)
        .setNegativeButton(android.R.string.cancel, null)
        .create()
    // ...
}
```

**String Resources (strings.xml, lines 110-112):**
```xml
<string name="delete_recording_title">Delete Recording?</string>
<string name="delete_recording_message">This will permanently delete this recording from your phone and the cloud. This cannot be undone.</string>
<string name="delete_recording_password_hint">Enter your password to confirm</string>
```

**Features:**
- ✓ Clear warning message about permanent deletion
- ✓ States deletion affects both phone AND cloud
- ✓ Emphasizes "cannot be undone"
- ✓ Requires password confirmation (not biometric, per security requirements)
- ✓ Password verified via actual login attempt (lines 430-447)

---

### 3. Deletion Behavior (Local vs Cloud)

**Status: DELETES BOTH ✓**

**Code Evidence:**

In `VideoPlayerActivity.kt` `performDeletion()` method (lines 471-557):
```kotlin
private fun performDeletion() {
    // ...

    // 1. Delete from cloud
    val accessToken = tokenManager.getAccessToken()
    if (accessToken != null) {
        cloudDeleteSuccess = apiClient.deleteRecording(videoId, accessToken)
    }

    // 2. Delete local backup data (encrypted chunks on device)
    try {
        val localBackupManager = LocalBackupManager(this@VideoPlayerActivity)
        localBackupManager.deleteVideoData(videoId)
        localDeleteSuccess = true
    } catch (e: Exception) {
        Log.e(TAG, "Failed to delete local backup data", e)
    }

    // 3. Delete local encryption keys
    try {
        val secureKeyStorage = SecureKeyStorage(this@VideoPlayerActivity)
        secureKeyStorage.deleteKeys(videoId)
    } catch (e: Exception) {
        Log.e(TAG, "Failed to delete local keys", e)
    }

    // 4. Clean up secure cache
    try {
        reconstructor.cleanupCache(videoId)
    } catch (e: Exception) {
        Log.e(TAG, "Failed to clean up cache", e)
    }
    // ...
}
```

**Deletion Steps:**
1. ✓ Delete from cloud (via API)
2. ✓ Delete local encrypted chunks (via LocalBackupManager.deleteVideoData)
3. ✓ Delete local encryption keys (via SecureKeyStorage)
4. ✓ Clean up temporary playback cache

**No "cloud only" or "local only" deletion option** - it's all-or-nothing.

---

## Issues Identified

### CRITICAL Issue: Default Auto-Deletion After Upload

**Problem:**
- Videos are deleted locally after cloud confirmation by default
- User preference `getUserKeepLocalCopies()` defaults to `false`
- No UI setting to change this preference
- **This violates Task #84 requirement: "Videos MUST be retained locally even after cloud upload (user's phone is their backup)"**

**Impact:**
- Users lose their local backup copy automatically
- Phone is NOT serving as backup unless user manually changes hidden preference
- Contradicts the principle that "user's phone is their backup"

---

## Recommendations

### Option A: Change Default to Keep Local Copies (Recommended)

**Changes Required:**
1. Change default in `LocalBackupManager.kt` line 286:
   ```kotlin
   // OLD: return prefs.getBoolean(KEY_USER_KEEP_LOCAL, false)
   // NEW: return prefs.getBoolean(KEY_USER_KEEP_LOCAL, true)
   ```

2. Add UI setting in `SettingsActivity.kt` under Storage section:
   - Toggle: "Keep local copies after cloud backup"
   - Description: "Store encrypted videos on your phone even after cloud upload. Provides backup if cloud is unavailable."
   - Default: ON (checked)

3. Add user education during onboarding or first recording

**Rationale:**
- Aligns with "user's phone is their backup" principle
- Provides redundancy (cloud + local)
- User can opt-out if storage is limited
- Safer default for evidence preservation

### Option B: Keep Current Behavior But Add UI Control

**Changes Required:**
1. Add toggle in Settings (same as Option A #2)
2. Keep default as `false` (auto-delete after cloud confirmation)
3. Educate users that cloud is primary storage

**Rationale:**
- Reduces local storage usage by default
- Relies on cloud as source of truth
- Users with storage constraints benefit
- Still allows power users to enable local retention

---

## Decision Needed

**Which option aligns better with Witness's mission and CLAUDE.md principles?**

From `CLAUDE.md`:
> "Evidence matters because power lies. Body cams 'malfunction.' Reports contradict footage. Memory is challenged in court. The entire premise of Witness is that civilians need their own evidence because they won't be believed otherwise."

**Interpretation:**
- "Own evidence" suggests local control
- Redundancy (local + cloud) is safer than cloud-only
- If cloud is compromised/unavailable, local copy is last resort
- **Option A (retain by default) better aligns with mission**

However, practical concerns:
- Free tier: 2GB storage limit
- Users may run out of phone storage
- Need ability to manually clean up old recordings

**Hybrid Approach:**
1. Default: Keep local copies (Option A)
2. Add UI setting (both options)
3. Add manual cleanup option in UI: "Free up space - delete local copies of cloud-backed videos"
4. Show storage usage prominently
5. Warn when phone storage is critically low

---

## Testing Requirements (Once Fixed)

### Manual Tests:
1. Record a short video (10 seconds)
2. Verify chunks upload to cloud successfully
3. Check local storage - confirm encrypted chunks still exist
4. Enable "delete local copies" setting
5. Record another video
6. Verify local chunks are deleted after cloud confirmation
7. Test deletion flow - verify warning appears and both local + cloud are deleted

### Automated Tests:
1. Unit test: `LocalBackupManager.getUserKeepLocalCopies()` default value
2. Unit test: `markConfirmed()` behavior with keep=true vs keep=false
3. Integration test: End-to-end recording with local retention verification

---

## Conclusion

**Current State:**
1. ✓ Deletion warning: IMPLEMENTED CORRECTLY
2. ✓ Deletion behavior (local + cloud): IMPLEMENTED CORRECTLY
3. ✗ Local retention after upload: **WRONG DEFAULT** (auto-deletes instead of retaining)
4. ✗ No UI control for retention preference

**Action Required:**
1. Change default to retain local copies
2. Add UI toggle in Settings
3. Test with build: `./gradlew assembleDebug`
4. Verify behavior manually
5. Mark Task #84 complete

**Recommended Change:** Option A (Hybrid) - Retain by default with UI control and manual cleanup option.
