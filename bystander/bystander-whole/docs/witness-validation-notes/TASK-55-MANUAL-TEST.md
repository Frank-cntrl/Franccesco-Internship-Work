# Task #55: Manual Test Plan for Aggressive Retry

## Objective
Verify that upload workers are immediately woken up when network is restored, rather than waiting for exponential backoff timers.

## Prerequisites
- Android device with Witness app installed
- Test server endpoint configured
- Access to device network controls (airplane mode, WiFi settings)
- ADB access for log monitoring

## Test 1: Airplane Mode Toggle

### Steps:
1. Start Witness recording
2. Wait for at least one chunk to upload successfully (observe first chunk confirmation)
3. Enable airplane mode on device
4. Wait 5-10 seconds (uploads should start failing)
5. Disable airplane mode
6. **Expected**: Uploads retry immediately (< 1 second)
7. **Not Expected**: Uploads wait for backoff timer (2-32 seconds)

### Success Criteria:
- Log shows: `"Network restored - triggering aggressive retry of pending uploads"`
- Log shows: `"Chunk X backoff interrupted by network restoration - retrying immediately"`
- Upload latency after network restoration < 1 second
- All chunks that were pending before network loss are uploaded

### Logs to Monitor:
```bash
adb logcat | grep -E "NetworkMonitor|UploadManager|RecordingSession"
```

Look for:
- `"Network lost"` when airplane mode enabled
- `"Network available"` when airplane mode disabled
- `"Network restored - triggering aggressive retry"`
- `"Chunk X backoff interrupted by network restoration"`
- `"Chunk X uploaded successfully"`

---

## Test 2: WiFi Disconnect/Reconnect

### Steps:
1. Start Witness recording on WiFi
2. Wait for first chunk upload confirmation
3. Disable WiFi in device settings
4. Wait 10 seconds (observe backoff in logs)
5. Re-enable WiFi
6. **Expected**: Immediate retry when WiFi reconnects

### Success Criteria:
- Same as Test 1
- Verify behavior is consistent across network types

---

## Test 3: Network Flapping (Rapid On/Off)

### Steps:
1. Start Witness recording
2. Toggle airplane mode on/off rapidly 5 times (2 seconds apart)
3. Leave airplane mode off
4. **Expected**: Each restoration triggers immediate retry
5. **Expected**: All chunks eventually upload successfully

### Success Criteria:
- Each network restoration event triggers `onNetworkRestored()` call
- No chunks are lost during flapping
- Final state: all chunks confirmed by server
- No excessive retry loops or crashes

---

## Test 4: Captive Portal Detection

### Steps:
1. Connect device to network with captive portal (e.g., coffee shop WiFi)
2. Start Witness recording (before authenticating captive portal)
3. **Expected**: Uploads paused (not retrying in loop)
4. Log shows: `"Captive portal detected - uploads paused"`
5. Complete captive portal authentication in browser
6. **Expected**: Immediate retry when network becomes validated
7. Log shows: `"Network restored - triggering aggressive retry"`

### Success Criteria:
- No retry loops while behind captive portal
- Immediate retry after captive portal authentication
- All chunks upload successfully after validation

---

## Test 5: Long Network Outage with Multiple Chunks

### Steps:
1. Start Witness recording
2. Wait for first chunk upload confirmation
3. Enable airplane mode
4. Continue recording for 30-60 seconds (creates multiple pending chunks)
5. Stop recording
6. Disable airplane mode
7. **Expected**: All pending chunks upload immediately

### Success Criteria:
- All chunks from recording session upload after network restoration
- Chunks upload in parallel (verify concurrent uploads)
- Local backup status shows chunks moving from PENDING to SYNCED
- No chunks stuck in PENDING state

### Metrics to Check:
- Time from network restoration to all chunks uploaded
- Number of chunks uploaded concurrently (should match `maxConcurrentUploads`)
- Final state: `pendingChunkCount = 0`, all chunks confirmed

---

## Test 6: Backoff Timing Verification

### Setup:
- Configure server to reject uploads (return 500 error)
- This forces uploads into exponential backoff

### Steps:
1. Start recording with failing server
2. Observe backoff progression in logs:
   - Attempt 1: 2 seconds
   - Attempt 2: 4 seconds
   - Attempt 3: 8 seconds
   - etc.
3. During a long backoff (e.g., 16 or 32 seconds), toggle airplane mode
4. **Expected**: Backoff interrupted, immediate retry
5. Log shows: `"Chunk X backoff interrupted by network restoration - retrying immediately"`

### Success Criteria:
- Backoff is truly interrupted (not waiting full duration)
- Retry happens < 1 second after network restoration
- Worker doesn't skip the retry (chunk still gets attempted)

---

## Regression Tests

### Test R1: Normal Upload Path (No Network Issues)
- Start recording with stable network
- Verify uploads work normally
- Verify no unexpected retries or interruptions

### Test R2: First Chunk Priority
- Verify first chunk still gets HIGH priority
- Verify first chunk uploads before other chunks
- Verify priority queue not affected by network restoration logic

### Test R3: Upload Queue Backpressure
- Record with very slow network
- Verify queue backpressure still works
- Verify recording pauses when queue is full
- Verify network restoration doesn't break backpressure

---

## Log Analysis

### Key Log Lines to Look For:

#### Network State Changes:
```
NetworkMonitor: Network available
NetworkMonitor: Network lost
NetworkMonitor: Network capabilities changed
NetworkMonitor: Captive portal detected
```

#### Upload Manager:
```
UploadManager: Network restoration signaled - waking up all waiting uploads
UploadManager: Chunk X backoff interrupted by network restoration - retrying immediately
UploadManager: Retrying chunk X after Yms (attempt Z/10)
UploadManager: Chunk X uploaded successfully on attempt Y
```

#### Recording Session:
```
RecordingSession: Network restored - triggering aggressive retry of pending uploads
RecordingSession: Network validated - retrying pending chunks
RecordingSession: Retrying N pending chunks
```

---

## Performance Metrics

### Before (Without Aggressive Retry):
- Network outage: 10 seconds
- Backoff state when network restored: 16 seconds remaining
- **Total latency**: 10 + 16 = 26 seconds

### After (With Aggressive Retry):
- Network outage: 10 seconds
- Immediate retry on restoration: < 1 second
- **Total latency**: 10 + 1 = 11 seconds
- **Improvement**: 15 seconds saved (57% faster)

### Metrics to Collect:
1. Time from network restoration to first retry attempt
2. Time from network restoration to all chunks uploaded
3. Number of chunks successfully interrupted from backoff
4. Total time saved per network restoration event

---

## Edge Cases to Test

1. **Network restored during first upload attempt** (no backoff yet)
   - Should not cause issues (signal ignored if not waiting)

2. **Multiple network restorations during same backoff**
   - Should only interrupt once (CONFLATED channel)

3. **Network restored during successful upload**
   - Should not interfere with upload in progress

4. **Network restored when no chunks are pending**
   - Should be safe no-op

5. **App killed during network outage**
   - On restart, should resume pending uploads immediately

---

## Troubleshooting

### If uploads don't retry immediately:
1. Check logs for network state transitions
2. Verify `isNetworkAvailable` flag is updated
3. Check if captive portal is detected
4. Verify upload workers are actually in backoff (not paused for other reason)

### If uploads retry too aggressively:
1. Check for network flapping (rapid on/off)
2. Verify CONFLATED channel behavior (should only keep latest signal)
3. Check for duplicate network state callbacks

### If chunks are lost:
1. Verify local backup is tracking chunks correctly
2. Check `retryPendingChunks()` is called
3. Verify database persistence layer

---

## Acceptance Criteria

- [ ] Test 1 passes: Airplane mode toggle triggers immediate retry
- [ ] Test 2 passes: WiFi toggle triggers immediate retry
- [ ] Test 3 passes: Network flapping doesn't lose chunks
- [ ] Test 4 passes: Captive portal detection works correctly
- [ ] Test 5 passes: Multiple pending chunks upload after restoration
- [ ] Test 6 passes: Backoff is truly interrupted (timing verified)
- [ ] All regression tests pass
- [ ] No crashes or memory leaks
- [ ] Logs show expected behavior
- [ ] Performance improvement verified (50%+ faster upload on restoration)
