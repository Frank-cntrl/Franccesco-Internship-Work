# Hostile Network Mode - Quick Reference

## TL;DR

Automatically increases retry attempts from 10 to 25 when upload failure rate exceeds 50%. Shows orange "HOSTILE" badge in UI. Auto-disables when conditions improve.

## Key Numbers

| Metric | Value |
|--------|-------|
| Normal max retries | 10 |
| Hostile max retries | 25 |
| Activation threshold | 50% failure rate |
| Deactivation threshold | 20% failure rate |
| Detection window | Last 10 uploads |

## Visual Indicators

**UI Badge:**
- Location: Next to queue status
- Color: Orange background, black text
- Text: "HOSTILE"
- Visibility: Hidden unless hostile mode active

**Log Messages:**
```
UploadManager: HOSTILE NETWORK MODE ENABLED: Failure rate 50% (5/10)
UploadManager: HOSTILE NETWORK MODE DISABLED: Failure rate improved to 20% (2/10)
```

## Code Locations

### Configuration:
```kotlin
// UploadManager.kt
private const val HOSTILE_WINDOW_SIZE = 10
private const val HOSTILE_FAILURE_THRESHOLD = 0.5
private const val HOSTILE_AUTO_DISABLE_THRESHOLD = 0.2

// RetryPolicy.kt
private const val MAX_RETRIES_NORMAL = 10
private const val MAX_RETRIES_HOSTILE = 25
```

### State Access:
```kotlin
// RecordingSession
val hostileMode: StateFlow<Boolean>

// UploadManager
val hostileMode: StateFlow<Boolean>
fun getFailureRate(): Double
```

### Detection Logic:
```kotlin
// UploadManager.kt
private fun trackUploadResult(success: Boolean)
```

## Testing One-Liner

**Quick test with airplane mode:**
```
1. Start recording
2. Toggle airplane mode ON/OFF 5 times (10 seconds each)
3. Watch for orange "HOSTILE" badge
4. Leave airplane ON to recover
5. Watch badge disappear
```

## Logcat Commands

**See mode transitions:**
```bash
adb logcat | grep "HOSTILE NETWORK MODE"
```

**See retry counts:**
```bash
adb logcat UploadManager:D *:S | grep "attempt"
```

**See failure rates:**
```bash
adb logcat UploadManager:D *:S | grep "Failure rate"
```

## State Machine

```
┌─────────────┐
│ NORMAL MODE │  (max retries: 10)
│  (default)  │
└──────┬──────┘
       │
       │ failure rate >= 50%
       ▼
┌──────────────┐
│ HOSTILE MODE │  (max retries: 25)
└──────┬───────┘
       │
       │ failure rate <= 20%
       ▼
┌─────────────┐
│ NORMAL MODE │
└─────────────┘
```

## How It Works

1. **Track:** Last 10 upload results stored in rolling window
2. **Calculate:** Failure rate = failed uploads / total uploads
3. **Switch:** Enable at ≥50%, disable at ≤20%
4. **Retry:** Use mode-specific max retry count
5. **Display:** Show UI indicator when in hostile mode

## Why 50%/20% Thresholds?

- **50% activation:** Clearly hostile conditions, not just occasional failures
- **20% deactivation:** Ensures network is stable before reverting
- **30% hysteresis gap:** Prevents rapid mode switching

## Integration Points

### RecordingSession:
```kotlin
// Expose to UI
val hostileMode: StateFlow<Boolean> get() = uploadManager.hostileMode
```

### MainActivity:
```kotlin
// Observe and display
session.hostileMode.collect { isHostile ->
    binding.tvHostileModeIndicator.visibility =
        if (isHostile) View.VISIBLE else View.GONE
}
```

### UploadManager:
```kotlin
// Use in retry logic
val maxRetries = RetryPolicy.getMaxRetries(isHostile)
```

## Common Questions

**Q: Why not always use 25 retries?**
A: Wastes time/battery on good networks. Auto-adapts to conditions.

**Q: Why track only 10 results?**
A: Responsive to changing conditions. Longer window = slower adaptation.

**Q: Can users manually enable hostile mode?**
A: Not currently. Could add as future enhancement.

**Q: Does hostile mode use different backoff?**
A: No, only max attempts changes. Same 1s→2s→4s→8s→16s→32s schedule.

**Q: What about bandwidth-based detection?**
A: Not implemented yet. Currently only failure-rate based.

## Files Changed

```
witness-validation/app/src/main/java/com/witness/validation/
├── upload/
│   ├── RetryPolicy.kt          (added hostile mode constants)
│   └── UploadManager.kt         (detection + state)
├── recording/
│   └── RecordingSession.kt     (exposed state)
└── MainActivity.kt              (UI observer)

witness-validation/app/src/main/res/layout/
└── activity_main.xml            (UI indicator)
```

## Related Tasks

- Task #52: Exponential backoff implementation
- Task #47: Bounded upload queue
- Task #22: Captive portal detection
- Task #55: Network restoration signaling

## Production Monitoring

**Metrics to track:**
- Hostile mode activation frequency
- Average time in hostile mode
- Failure rates by network type
- Upload success rate with/without hostile mode

**Telemetry to add:**
```kotlin
sessionMetrics.hostileModeActivations++
sessionMetrics.timeInHostileMode += duration
```

## Performance Impact

- **Memory:** ~40 bytes (ArrayDeque of 10 booleans)
- **CPU:** O(10) calculation per upload (negligible)
- **Network:** No additional requests
- **Battery:** More retries = more battery use in hostile mode (expected)

## Edge Cases Handled

- ✅ Not enough samples (window < 10): No mode change
- ✅ Exactly 50%: Activates hostile mode
- ✅ Exactly 20%: Deactivates hostile mode
- ✅ Recording start/stop: State resets appropriately
- ✅ Network toggle: Mode adapts to new conditions

## Future Enhancements

1. Bandwidth-based detection (not just failures)
2. Manual override toggle
3. Telemetry/analytics integration
4. Adaptive thresholds based on history
5. Jammed network detection (all timeouts)

## Support

See full documentation:
- `TASK-53-HOSTILE-MODE-SUMMARY.md` - Complete implementation details
- `HOSTILE-MODE-TEST-GUIDE.md` - Testing procedures
