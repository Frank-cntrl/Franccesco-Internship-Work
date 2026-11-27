# Hostile Network Mode - Testing Guide

## Quick Start

Hostile mode automatically activates when upload failure rate exceeds 50%. This guide shows how to test it.

## What to Look For

### Visual Indicators:
1. **Orange "HOSTILE" badge** appears next to queue status
2. Only visible when hostile mode is active
3. Disappears automatically when conditions improve

### Log Messages:
```
UploadManager: HOSTILE NETWORK MODE ENABLED: Failure rate 50% (5/10)
UploadManager: Increasing max retries to 25

[Later...]
UploadManager: HOSTILE NETWORK MODE DISABLED: Failure rate improved to 10% (1/10)
UploadManager: Reverting to normal max retries: 10
```

### Retry Behavior:
- Normal mode: Gives up after 10 retries
- Hostile mode: Gives up after 25 retries

## Testing Methods

### Method 1: Airplane Mode Toggle (Easiest)

**Purpose:** Simulate intermittent connectivity

**Steps:**
1. Start recording
2. Wait for 2-3 chunks to upload successfully
3. Enable airplane mode for 10 seconds
4. Disable airplane mode
5. Repeat 4-5 times to trigger 50% failure rate
6. Watch for "HOSTILE" badge to appear
7. Leave airplane mode off
8. Watch badge disappear as uploads succeed

**Expected Results:**
- After ~5 failures in 10 attempts, hostile mode enables
- Badge appears in UI
- Logcat shows mode enabled message
- After network stabilizes, mode disables
- Badge disappears

### Method 2: Android Studio Network Throttling

**Purpose:** Simulate weak signal conditions

**Steps:**
1. Open Android Studio → Run → Edit Configurations
2. Set network throttling to "GPRS" or "Bad 3G"
3. Start recording
4. Half of chunks should fail to upload
5. Watch for hostile mode activation
6. Change throttling to "Full"
7. Watch for hostile mode deactivation

**Expected Results:**
- Slow upload speeds cause some timeouts
- Failure rate hits 50%
- Hostile mode activates
- When throttling removed, success rate improves
- Hostile mode deactivates

### Method 3: Distance from Router (Real World)

**Purpose:** Test with actual weak signal

**Steps:**
1. Start recording near WiFi router
2. Slowly walk away while recording
3. Get to edge of WiFi range (weak signal)
4. Some uploads will start failing
5. Watch for hostile mode activation
6. Walk back closer to router
7. Watch for hostile mode deactivation

**Expected Results:**
- Real-world weak signal behavior
- Authentic failure/success patterns
- Hostile mode activates at signal edge
- Hostile mode deactivates when signal improves

### Method 4: Network Kill (Advanced)

**Purpose:** Test complete network loss and recovery

**Tools:** adb + iptables (requires root)

**Steps:**
```bash
# Block all network traffic
adb shell su -c "iptables -A OUTPUT -j DROP"

# Wait 30 seconds for failures to accumulate

# Restore network
adb shell su -c "iptables -F OUTPUT"
```

**Expected Results:**
- All uploads fail during block
- Hostile mode activates immediately
- When network restored, uploads resume
- Hostile mode deactivates after success streak

## Verification Checklist

### Before Testing:
- [ ] App builds successfully
- [ ] Recording works without errors
- [ ] Uploads work on good network
- [ ] UI shows queue/retry stats correctly

### During Hostile Mode Testing:
- [ ] Failure rate calculation is correct (check logs)
- [ ] Mode activates at 50% threshold
- [ ] UI indicator appears when mode enabled
- [ ] Logs show "max retries to 25"
- [ ] Chunks get 25 retry attempts (check logs)

### After Mode Deactivation:
- [ ] Mode deactivates at 20% threshold
- [ ] UI indicator disappears
- [ ] Logs show "Reverting to normal max retries: 10"
- [ ] Subsequent chunks get 10 retry attempts

### Edge Cases:
- [ ] Mode doesn't activate on first few uploads (window not full)
- [ ] Mode doesn't flap rapidly (hysteresis works)
- [ ] Works correctly when recording starts/stops
- [ ] State persists across network changes

## Logcat Filters

### See All Hostile Mode Activity:
```bash
adb logcat | grep -i "hostile"
```

### See Mode Transitions:
```bash
adb logcat | grep "HOSTILE NETWORK MODE"
```

### See Retry Attempts:
```bash
adb logcat UploadManager:D *:S | grep "attempt"
```

### See Failure Tracking:
```bash
adb logcat UploadManager:D *:S | grep "Failure rate"
```

## Understanding the Algorithm

### Rolling Window:
- Tracks last 10 upload results
- Each result is boolean: success (true) or failure (false)
- Window slides forward with each upload completion

### Thresholds:
- **Enable:** >= 50% failures (5 out of 10)
- **Disable:** <= 20% failures (2 out of 10)
- **Hysteresis gap:** 30% prevents rapid mode switching

### Example Sequence:

```
Results:     [S S S S S S S S S S]  Failure Rate: 0%   Mode: NORMAL
Results:     [S S S S S F F F F F]  Failure Rate: 50%  Mode: HOSTILE (activated)
Results:     [F F F F F F F F F F]  Failure Rate: 100% Mode: HOSTILE (stays)
Results:     [F F F F S S S S S S]  Failure Rate: 50%  Mode: HOSTILE (stays - above 20%)
Results:     [S S S S S S S S S F]  Failure Rate: 10%  Mode: NORMAL (deactivated)
```

S = Success, F = Failure

## Troubleshooting

### Badge Never Appears:
- **Cause:** Not enough failures
- **Fix:** Use airplane mode toggle more aggressively
- **Check:** Logcat for actual failure rate

### Badge Never Disappears:
- **Cause:** Network still unreliable
- **Fix:** Ensure stable connection
- **Check:** Logcat for "Failure rate improved" message

### Rapid Mode Switching:
- **Cause:** Should not happen (hysteresis prevents this)
- **Fix:** Bug - check logs for threshold calculations
- **Report:** This is unexpected behavior

### Build Errors:
- **Cause:** Missing StateFlow import or binding issue
- **Fix:** Ensure all files saved, rebuild
- **Check:** Error messages for specific missing symbols

## Success Criteria

✅ **Hostile mode feature is working correctly when:**

1. Mode activates automatically at 50% failure rate
2. UI indicator appears when mode active
3. Logs show increased retry count (25)
4. Mode deactivates at 20% failure rate
5. UI indicator disappears when mode inactive
6. No crashes or errors during mode transitions
7. Behavior is consistent across multiple test runs

## Performance Notes

### Expected Behavior:
- **Normal conditions:** Mode stays off, 10 retries
- **Weak signal:** Mode activates, 25 retries
- **Recovered network:** Mode deactivates, back to 10 retries

### Not Expected:
- Mode flapping every few seconds
- Mode stuck in hostile state on good network
- Crashes when mode transitions
- UI indicator glitching

## Real-World Scenarios

### Protest/Rally:
- Thousands of phones compete for bandwidth
- Cell towers overloaded
- Expect: Hostile mode activates frequently
- Result: Evidence more likely to upload despite congestion

### Subway/Underground:
- Signal lost in tunnels
- Signal restored at stations
- Expect: Mode activates in tunnels, deactivates at stations
- Result: Uploads continue when signal brief

### Rural Area:
- Weak signal strength
- Slow upload speeds
- Expect: Some timeouts trigger hostile mode
- Result: More retries compensate for weak signal

### Police Encounter:
- Possible signal jamming or interference
- High failure rate
- Expect: Hostile mode activates immediately
- Result: Maximum retry persistence for critical evidence

## Next Steps After Testing

1. **Document Results:** Note failure rates that trigger mode
2. **Tune Thresholds:** If needed, adjust 50%/20% thresholds
3. **Add Telemetry:** Track mode activation frequency
4. **User Feedback:** Gather feedback on UI indicator
5. **Production Testing:** Test in actual hostile environments

## Additional Resources

- Implementation: `TASK-53-HOSTILE-MODE-SUMMARY.md`
- Retry Policy: `TASK-52-RETRY-POLICY.md`
- Network Monitoring: `CAPTIVE_PORTAL_DETECTION.md`
