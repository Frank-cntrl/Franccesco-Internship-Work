# Task #87: Graceful Recording Shutdown - Test Plan

## Test Environment
- **Device**: Android 10+ (API 29+) recommended
- **Build**: Debug APK from witness-validation
- **Network**: WiFi or cellular data connection

## Pre-Test Setup
1. Install the debug APK on test device
2. Grant all required permissions (camera, microphone, location, storage)
3. Configure upload endpoint (or use default)
4. Ensure device has adequate storage (at least 500MB free)

---

## Test Cases

### TC-001: User-Initiated Stop
**Objective**: Verify normal stop recording flow works correctly

**Steps**:
1. Launch app and initialize camera
2. Tap "Start Recording" button
3. Record for 10 seconds
4. Tap "Stop Recording" button

**Expected Results**:
- ✅ Recording stops immediately
- ✅ Final chunk is finalized and saved to disk
- ✅ Chunk appears in pending directory
- ✅ UploadManager queues chunk for upload
- ✅ Telemetry shows `recording_stop` event with `reason: user_initiated`
- ✅ Status message shows "Recording complete"

**Log Verification**:
```
grep "recording_stop" /path/to/logs
grep "reason.*user_initiated" /path/to/logs
grep "Final segment finalized successfully" /path/to/logs
```

---

### TC-002: App Backgrounded During Recording
**Objective**: Verify graceful shutdown when app is backgrounded

**Steps**:
1. Launch app and start recording
2. Record for 10 seconds
3. Press HOME button to background the app
4. Wait 5 seconds
5. Re-open app from recent apps

**Expected Results**:
- ✅ Recording stops when app is backgrounded
- ✅ Final chunk is saved to disk
- ✅ UploadCompletionService starts in foreground
- ✅ Notification appears: "Uploading video evidence"
- ✅ Telemetry shows `recording_stop` event with `reason: app_backgrounded`
- ✅ Pending chunks are uploaded in background
- ✅ Service stops after uploads complete

**Log Verification**:
```
logcat | grep "onStop called, isRecording=true"
logcat | grep "App backgrounded while recording"
logcat | grep "reason.*app_backgrounded"
logcat | grep "UploadCompletionService"
```

---

### TC-003: Screen Lock During Recording
**Objective**: Verify graceful shutdown when screen is locked

**Steps**:
1. Launch app and start recording
2. Record for 10 seconds
3. Press POWER button to lock screen
4. Wait 5 seconds
5. Unlock screen

**Expected Results**:
- ✅ Recording stops when screen locks
- ✅ Final chunk is saved to disk
- ✅ UploadCompletionService starts
- ✅ Notification appears even with screen locked
- ✅ Telemetry shows `recording_stop` event with `reason: screen_locked`
- ✅ Pending chunks are uploaded
- ✅ App resumes to "ready" state when unlocked

**Log Verification**:
```
logcat | grep "Screen locked while recording"
logcat | grep "reason.*screen_locked"
logcat | grep "ACTION_SCREEN_OFF"
```

---

### TC-004: Process Death (Low Memory)
**Objective**: Verify graceful shutdown when Android kills the process

**Steps**:
1. Enable "Don't keep activities" in Developer Options
2. Launch app and start recording
3. Record for 10 seconds
4. Open another app to trigger process death
5. Re-open Witness app

**Expected Results**:
- ✅ `onSaveInstanceState` is called before process death
- ✅ Recording stops with `reason: process_death`
- ✅ Final chunk is saved to disk (best effort)
- ✅ UploadCompletionService attempts to start
- ✅ On app restart, pending chunks are detected
- ✅ Pending chunks are re-queued for upload

**Log Verification**:
```
logcat | grep "Process death imminent"
logcat | grep "reason.*process_death"
logcat | grep "onSaveInstanceState"
```

**Note**: This test is best-effort since Android may kill the process before coroutines complete.

---

### TC-005: Force Stop App
**Objective**: Verify chunk survives when app is force-stopped

**Steps**:
1. Launch app and start recording
2. Record for 10 seconds
3. Go to Settings → Apps → Witness
4. Tap "Force Stop"
5. Re-launch app

**Expected Results**:
- ✅ `onStop` callback fires before force stop
- ✅ Final chunk is saved to disk
- ✅ On app restart, LocalBackupManager detects pending chunks
- ✅ Pending chunks appear in library with "pending upload" status
- ✅ Chunks are automatically re-queued for upload

**Verification**:
```bash
# Check pending chunks on device
adb shell ls /storage/emulated/0/Android/data/com.witness.validation/files/chunks/*/pending/
```

---

### TC-006: Network Interruption During Recording
**Objective**: Verify chunk is saved even if upload fails

**Steps**:
1. Enable Airplane Mode
2. Launch app and start recording
3. Record for 10 seconds
4. Stop recording (user-initiated)
5. Disable Airplane Mode

**Expected Results**:
- ✅ Recording stops normally
- ✅ Chunk is saved to local storage
- ✅ Upload fails (no network)
- ✅ Chunk remains in pending directory
- ✅ When network is restored, upload automatically retries
- ✅ Chunk moves from "pending" to "confirmed" status

---

### TC-007: Multiple Interrupt Scenarios
**Objective**: Verify behavior across multiple interrupt types

**Steps**:
1. Start recording
2. After 5 seconds, lock screen
3. After 5 seconds, unlock screen
4. After 5 seconds, press home button
5. Re-open app

**Expected Results**:
- ✅ First interrupt (screen lock) stops recording
- ✅ Chunk is finalized and saved
- ✅ Second interrupt (backgrounding) has no effect (not recording)
- ✅ App resumes to ready state
- ✅ Only one `recording_stop` event is logged

---

## Chunk Integrity Verification

After each test, verify chunk integrity:

```bash
# List all chunks for a video
adb shell ls -lh /storage/emulated/0/Android/data/com.witness.validation/files/chunks/{video_id}/pending/

# Pull a chunk to verify it's valid
adb pull /storage/emulated/0/Android/data/com.witness.validation/files/chunks/{video_id}/pending/chunk_0.enc

# Check file size (should be > 0 bytes)
ls -lh chunk_0.enc
```

---

## Telemetry Verification

All tests should log telemetry events. Verify using:

```bash
# View all recording_stop events
adb shell cat /storage/emulated/0/Android/data/com.witness.validation/files/logs/{session_id}.log | grep "recording_stop"

# Expected output format:
# {"event": "recording_stop", "reason": "user_initiated", "video_id": "20260201-143052-a7b3-m0800", "timestamp": 1706789452123}
# {"event": "recording_stop", "reason": "app_backgrounded", "video_id": "20260201-143052-a7b3-m0800", "timestamp": 1706789452123}
# {"event": "recording_stop", "reason": "screen_locked", "video_id": "20260201-143052-a7b3-m0800", "timestamp": 1706789452123}
# {"event": "recording_stop", "reason": "process_death", "video_id": "20260201-143052-a7b3-m0800", "timestamp": 1706789452123}
```

---

## Success Criteria

For the implementation to be considered complete, ALL of the following must pass:

1. ✅ TC-001: User-initiated stop works correctly
2. ✅ TC-002: App backgrounding saves chunk
3. ✅ TC-003: Screen lock saves chunk
4. ⚠️ TC-004: Process death saves chunk (best effort)
5. ✅ TC-005: Force stop saves chunk
6. ✅ TC-006: Network interruption handled
7. ✅ TC-007: Multiple interrupts handled

### Chunk Integrity Checks:
- ✅ All chunks have size > 0 bytes
- ✅ All chunks are encrypted (.enc extension)
- ✅ All chunks have corresponding metadata in LocalBackupManager

### Telemetry Checks:
- ✅ All stop events log the correct reason
- ✅ No errors in segmentMuxer.finalize()
- ✅ No exceptions during encoder stop

---

## Known Limitations

1. **Process Death (TC-004)**: Best-effort only. Android may kill the process before the coroutine completes. In this case, the last few frames may be lost, but the previous chunk will have been saved.

2. **Network Timing**: If upload fails repeatedly, chunks remain in pending directory indefinitely. This is expected behavior - LocalBackupManager will retry on next app launch.

3. **Screen Lock Delay**: There may be a ~100-500ms delay between screen lock and recording stop while the broadcast receiver processes the intent.

---

## Regression Testing

After confirming all test cases pass, run the following regression tests:

1. **Normal Recording Flow**: Start, record 30 seconds, stop normally
2. **Long Recording**: Record for 5+ minutes to verify multi-chunk behavior
3. **Quick Start/Stop**: Rapid start/stop cycles to test debouncing
4. **Chunk Upload**: Verify uploaded chunks can be downloaded and decrypted

---

## Debugging Tips

If tests fail:

1. **Check logs first**: `adb logcat | grep RecordingSession`
2. **Verify permissions**: Ensure camera, audio, storage permissions granted
3. **Check storage**: Ensure device has adequate free space
4. **Inspect chunk files**: Use `adb pull` to examine chunk contents
5. **Monitor upload service**: `adb logcat | grep UploadCompletionService`

---

## Sign-Off

Test execution date: __________

Tester: __________

Results:
- [ ] All test cases passed
- [ ] All telemetry verified
- [ ] All chunk integrity checks passed
- [ ] Ready for production

Notes:
_________________________________________
_________________________________________
_________________________________________
