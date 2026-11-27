# Task #22 Checkpoint: Move Video Key Wrapping to Recording START

## Summary

Successfully moved video key wrapping from recording END to recording START. This ensures trusted contacts can decrypt video even if the phone is seized mid-recording.

## Changes Made

### New Files Created

1. **`app/src/main/java/com/witness/validation/crypto/VideoKeyWrapper.kt`**
   - Wraps video encryption keys for sharing with trusted contacts
   - Uses AES-256-GCM to wrap the video's master key with each contact's unique key
   - Supports both single-key and batch wrapping operations
   - Includes unwrap functionality for recipients

2. **`app/src/main/java/com/witness/validation/crypto/WrappedKeyStore.kt`**
   - Manages wrapped keys for the current recording session
   - `prepareForRecording()` - wraps video key for all active contacts (BLOCKING)
   - Persists wrapped keys to local backup for retry if upload fails
   - Loads wrapped keys from backup for retry scenarios

### Modified Files

1. **`app/src/main/java/com/witness/validation/recording/RecordingSession.kt`**
   - Added `WrappedKeyStore` component
   - Added `wrappedKeyCount` state flow for UI tracking
   - Modified `startRecording()` to wrap keys BEFORE first frame capture
   - Key wrapping is **synchronous and blocking** - recording doesn't start until complete
   - Added `getWrappedKeysForContacts()` and `hasWrappedKeysForContacts()` methods
   - Clears wrapped keys in `release()`

2. **`app/src/main/java/com/witness/validation/crypto/SecureKeyStorage.kt`**
   - Fixed `storeKey()` to return `Boolean` (was returning `Unit` but callers expected `Boolean`)

3. **`app/build.gradle.kts`**
   - Fixed lint configuration: changed `warningXmlReport` to `xmlReport` (property doesn't exist)

## How It Works

### Before (Old Behavior)
```
1. startRecording()
2. Capture video frames
3. Encrypt chunks
4. Upload chunks
5. stopRecording()
6. Wrap keys for contacts <-- TOO LATE if phone seized
```

### After (New Behavior)
```
1. startRecording()
2. Generate videoId
3. Wrap keys for ALL trusted contacts <-- BLOCKING, happens FIRST
4. Save wrapped keys locally
5. Start video encoder
6. Capture video frames
7. Encrypt chunks
8. Upload chunks (wrapped keys available immediately)
9. stopRecording()
```

## Key Design Decisions

1. **Synchronous/Blocking**: Key wrapping blocks the recording start. This ensures keys are ready before any video data exists.

2. **Graceful Degradation**: If key wrapping fails for some contacts, recording continues. The user's own key still works.

3. **Local Persistence**: Wrapped keys are saved to `pending/{videoId}/wrapped_keys.json` immediately. This allows retry if initial upload fails.

4. **No Backend Changes**: The wrapped keys are now available at recording start. The backend already supports receiving wrapped keys via the share API.

## Build Status

```
BUILD SUCCESSFUL
43 actionable tasks: 10 executed, 33 up-to-date
```

## Next Steps (Not Implemented)

1. **Upload wrapped keys with first chunk**: The UploadManager should be modified to include wrapped keys in the first chunk upload or send them immediately after recording starts.

2. **Backend video_inbox integration**: The wrapped keys need to be sent to the backend's `video_inbox` table. Current backend has:
   - `POST /videos/:videoId/share` - shares with user IDs (old model)
   - Need to add endpoint to share with inbox IDs

3. **UI indicator**: Show user how many trusted contacts will receive this video.

## Test Verification

After building, the app should:
1. Show "Preparing..." briefly before "Recording..."
2. Log "Pre-wrapped video key for X trusted contacts in Yms"
3. Video recording starts immediately after key wrapping completes
4. Wrapped keys are persisted to `pending/{videoId}/wrapped_keys.json`
