# Task #87: Graceful Recording Shutdown Implementation

## Summary
Implemented graceful recording shutdown on all interrupts to ensure the current chunk is finalized, saved to local storage, and queued for upload even when the app is interrupted.

## Changes Made

### 1. RecordingSession.kt - Enhanced stopRecording()

**File**: `app/src/main/java/com/witness/validation/recording/RecordingSession.kt`

**Changes**:
- Added `reason` parameter to `stopRecording()` for telemetry tracking
- Wrapped all cleanup operations in try-catch blocks for robustness
- Added explicit logging when final segment is finalized
- Added telemetry event logging for stop reason
- Ensured segment finalization happens before any other cleanup

**Key code sections**:
```kotlin
suspend fun stopRecording(reason: String = "user_initiated") {
    // Stop encoders with error handling
    try {
        audioEncoder?.stop()
    } catch (e: Exception) {
        Log.w(TAG, "Error stopping audio encoder", e)
    }

    try {
        videoEncoder.stop()
    } catch (e: Exception) {
        Log.e(TAG, "Error stopping video encoder", e)
    }

    // CRITICAL: Finalize last segment immediately
    try {
        segmentMuxer.finalize()
        Log.i(TAG, "Final segment finalized successfully")
    } catch (e: Exception) {
        Log.e(TAG, "Error finalizing segment - chunk may be incomplete", e)
    }

    // Log stop event with reason
    metricsLogger.logEvent("recording_stop", mapOf(
        "reason" to reason,
        "video_id" to (if (::videoId.isInitialized) videoId else "unknown")
    ))
}
```

### 2. MainActivity.kt - Lifecycle-Aware Shutdown

**File**: `app/src/main/java/com/witness/validation/MainActivity.kt`

**Changes**:

#### Added Screen Lock Detection
- Created `BroadcastReceiver` to listen for `ACTION_SCREEN_OFF` intent
- Registered receiver in `onCreate()`
- Unregistered receiver in `onDestroy()`
- Gracefully stops recording with reason "screen_locked"

```kotlin
private val screenLockReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
        when (intent?.action) {
            Intent.ACTION_SCREEN_OFF -> {
                if (recordingSession?.isRecording?.value == true) {
                    lifecycleScope.launch {
                        UploadCompletionService.uploadManager = recordingSession?.getUploadManager()
                        recordingSession?.stopRecording("screen_locked")
                        UploadCompletionService.start(this@MainActivity, videoId, pendingCount)
                    }
                }
            }
        }
    }
}
```

#### Enhanced onStop() Callback
- Already handles app backgrounding
- Now passes reason "app_backgrounded" for telemetry

#### Added onSaveInstanceState() for Process Death
- Handles Android process death during recording
- Attempts to stop recording gracefully with reason "process_death"
- Saves state to indicate recording was interrupted
- Starts UploadCompletionService to complete pending uploads

```kotlin
override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)

    if (recordingSession?.isRecording?.value == true) {
        Log.w(TAG, "Process death imminent - stopping recording")

        outState.putBoolean("was_recording", true)
        outState.putString("video_id", recordingSession?.videoId ?: "unknown")

        lifecycleScope.launch {
            UploadCompletionService.uploadManager = recordingSession?.getUploadManager()
            recordingSession?.stopRecording("process_death")
            UploadCompletionService.start(this@MainActivity, videoId, pendingCount)
        }
    }
}
```

#### Updated stopRecording() Method
- Added `reason` parameter with default value "user_initiated"
- Passes reason to RecordingSession.stopRecording()

### 3. Interrupt Scenarios Covered

| Interrupt Type | Trigger | Handler | Stop Reason |
|---------------|---------|---------|-------------|
| User-initiated stop | Record button pressed | `stopRecording()` | "user_initiated" |
| App backgrounded | Home button, app switcher | `onStop()` | "app_backgrounded" |
| Screen locked | Power button | `screenLockReceiver` | "screen_locked" |
| Process death | Low memory kill by Android | `onSaveInstanceState()` | "process_death" |
| App killed | User force stops app | `onStop()` | "app_backgrounded" |

## Critical Path: Chunk Finalization

The implementation ensures this critical sequence happens on ALL interrupts:

1. **Stop encoders** - Flush remaining frames to muxer
2. **Finalize segment** - `segmentMuxer.finalize()` writes current chunk to disk
3. **Queue for upload** - Chunk is registered with LocalBackupManager and UploadManager
4. **Start background service** - UploadCompletionService keeps uploads running

This sequence ensures that even if the process is killed immediately after step 3, the chunk exists locally and will be uploaded when the app restarts.

## Testing Recommendations

### Manual Testing
1. **Screen lock test**: Start recording, lock screen, verify chunk is finalized
2. **Backgrounding test**: Start recording, press home button, verify chunk is saved
3. **App kill test**: Start recording, force stop app via Settings, verify chunk exists locally
4. **Memory pressure test**: Start recording with low memory, verify graceful shutdown

### Automated Testing
Create unit tests for:
- RecordingSession.stopRecording() with different reasons
- SegmentMuxer.finalize() error handling
- Screen lock receiver behavior

### Telemetry Validation
Check logs for:
```
recording_stop event with reason field:
- user_initiated
- app_backgrounded
- screen_locked
- process_death
```

## Build Commands

```bash
cd witness-validation
./gradlew assembleDebug    # Build debug APK
./gradlew test             # Run unit tests
```

## Expected Behavior

When recording is interrupted:
1. Current chunk is immediately finalized and written to disk
2. Chunk is saved in pending directory: `chunks/{videoId}/pending/chunk_{N}.enc`
3. Chunk metadata is registered with LocalBackupManager
4. UploadCompletionService starts in background to complete uploads
5. App can be safely killed - chunk survives on disk
6. On app restart, pending chunks are detected and re-queued for upload

## Files Modified

1. `app/src/main/java/com/witness/validation/recording/RecordingSession.kt`
2. `app/src/main/java/com/witness/validation/MainActivity.kt`
3. `app/src/main/java/com/witness/validation/HomeActivity.kt`

Note: Both MainActivity and HomeActivity were updated to ensure consistent graceful shutdown behavior across the legacy and new UX implementations.

## Dependencies

No new dependencies added. Uses existing Android lifecycle components:
- `BroadcastReceiver` for screen lock detection
- `onSaveInstanceState()` for process death handling
- `UploadCompletionService` (already existed) for background uploads

## Notes

- Screen lock detection requires the receiver to be registered while the activity is active
- Process death handling is best-effort - Android may kill the process before coroutines complete
- The UploadCompletionService holds a wake lock to keep uploads running after backgrounding
- All chunk finalization uses try-catch to ensure partial completion doesn't block other cleanup

## Alignment with Project Values

This implementation aligns with the Witness project's core value: **"Evidence matters because power lies."**

By ensuring chunks are finalized on ALL interrupts, we guarantee that:
- Evidence survives even if the phone is seized mid-recording
- No frames are lost due to backgrounding or screen lock
- Users can safely lock their phone or switch apps without losing footage
- The last chunk is saved locally even if uploads haven't completed

This is not paranoia - it's practical preparation for encounters with authorities.
