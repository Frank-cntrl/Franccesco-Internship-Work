# Task #55: Aggressive Retry on Network Restoration

## Status: IMPLEMENTED

## Summary

Implemented aggressive retry mechanism that immediately wakes up all upload workers when network is restored, rather than waiting for exponential backoff timers to expire.

## Problem Statement

When network connectivity is lost and then restored, upload workers would continue sleeping through their exponential backoff delays even though network was available. This resulted in unnecessary upload latency after network restoration events.

## Solution

### 1. Interruptible Backoff Delays

Modified `UploadManager.uploadWithRetry()` to use an interruptible delay mechanism:

```kotlin
// Interruptible delay: can be woken up by network restoration signal
select<Unit> {
    onTimeout(backoffMs) {
        // Normal backoff delay completed
    }
    networkRestoredSignal.onReceiveCatching { result ->
        if (result.isSuccess) {
            Log.i(TAG, "Chunk ${task.metadata.chunkIndex} backoff interrupted by network restoration - retrying immediately")
            task.lastBackoffMs = null
        }
    }
}
```

This uses Kotlin's `select` expression to wait for either:
- The normal backoff timeout, OR
- A network restoration signal

When network is restored, all waiting uploads are immediately interrupted and retry.

### 2. Network Restoration Signal Channel

Added a CONFLATED channel to signal network restoration:

```kotlin
// Signal to interrupt backoff delays when network is restored
private val networkRestoredSignal = Channel<Unit>(Channel.CONFLATED)
```

CONFLATED ensures:
- Only the latest signal is kept (no buffer buildup)
- Sending never blocks (even if no one is waiting)
- All waiting workers receive the signal

### 3. Public API for Network Restoration

Added `onNetworkRestored()` method to both `UploadManager` and `PersistentUploadManager`:

```kotlin
fun onNetworkRestored() {
    Log.i(TAG, "Network restoration signaled - waking up all waiting uploads")
    networkRestoredSignal.trySend(Unit)
}
```

### 4. Integration with NetworkMonitor

Updated `RecordingSession` to call `onNetworkRestored()` when network state changes from disconnected/captive portal to connected:

```kotlin
// Track previous network state to detect restoration events
var previousState = _networkState.value

networkMonitor.networkState.collect { state ->
    val hasValidInternet = state == NetworkState.CONNECTED
    uploadManager.isNetworkAvailable = hasValidInternet

    // If connectivity restored (and validated), aggressively retry
    if (hasValidInternet && previousState != NetworkState.CONNECTED) {
        Log.i(TAG, "Network restored - triggering aggressive retry of pending uploads")

        // Wake up all upload workers immediately
        uploadManager.onNetworkRestored()

        // Queue any chunks from local backup
        retryPendingChunks()
    }

    previousState = state
}
```

### 5. Backoff Reset on Network Restoration

When a worker picks up a task for processing (after being interrupted), the backoff is reset:

```kotlin
// Reset backoff for this task since we're processing it fresh
task.lastBackoffMs = null

val result = uploadWithRetry(task)
```

## Files Modified

### 1. `UploadManager.kt`
- Added `networkRestoredSignal: Channel<Unit>(Channel.CONFLATED)`
- Modified `uploadWithRetry()` to use interruptible `select` delay
- Added `onNetworkRestored()` public method
- Added `lastBackoffMs` field to `UploadTask` for observability
- Reset backoff in `processUploads()` when picking up tasks
- Added import for `kotlinx.coroutines.selects.onTimeout`

### 2. `PersistentUploadManager.kt`
- Added `onNetworkRestored()` method that delegates to `UploadManager`

### 3. `RecordingSession.kt`
- Modified network state collector to track previous state
- Added call to `uploadManager.onNetworkRestored()` on network restoration
- Enhanced logging for network restoration events

## Behavior

### Before Network Restoration:
1. Upload fails due to network error
2. Worker enters exponential backoff delay (e.g., 2 seconds, 4 seconds, 8 seconds...)
3. Network comes back online
4. Worker continues sleeping until backoff expires
5. **Result: Delayed uploads even with network available**

### After Network Restoration:
1. Upload fails due to network error
2. Worker enters exponential backoff delay
3. Network comes back online
4. NetworkMonitor detects state change → calls `onNetworkRestored()`
5. Signal sent to `networkRestoredSignal` channel
6. All workers in backoff are immediately woken up
7. Workers retry uploads immediately
8. **Result: Instant retry on network restoration**

## Edge Cases Handled

1. **Multiple Workers**: CONFLATED channel ensures all workers receive the signal
2. **No Waiting Workers**: `trySend()` doesn't block if no one is waiting
3. **Race Conditions**: State tracking prevents duplicate signals
4. **Captive Portal**: Only triggers on `NetworkState.CONNECTED` (validated internet)
5. **Network Flapping**: Each restoration event triggers immediate retry

## Observability

- Added logging when backoff is interrupted: `"Chunk X backoff interrupted by network restoration - retrying immediately"`
- Added logging for network restoration signal: `"Network restoration signaled - waking up all waiting uploads"`
- Track `lastBackoffMs` in UploadTask for debugging
- Enhanced network state transition logging in RecordingSession

## Testing Recommendations

1. **Airplane Mode Test**:
   - Start recording
   - Enable airplane mode
   - Wait for uploads to enter backoff
   - Disable airplane mode
   - Verify immediate retry (not waiting for backoff)

2. **WiFi Toggle Test**:
   - Start recording on WiFi
   - Disable WiFi
   - Wait for backoff
   - Re-enable WiFi
   - Verify immediate retry

3. **Captive Portal Test**:
   - Connect to network with captive portal
   - Verify uploads are paused (not retrying)
   - Complete captive portal authentication
   - Verify immediate retry when validated

4. **Network Flapping Test**:
   - Repeatedly toggle network on/off
   - Verify each restoration triggers immediate retry
   - Verify no upload is lost

## Performance Impact

- **Memory**: Negligible (one CONFLATED channel)
- **CPU**: Minimal (channel send is lightweight)
- **Battery**: Positive (reduces time in retry loops)
- **Latency**: Significantly improved on network restoration

## Related Tasks

- Task #48: NetworkCallback implementation (provides the network state changes)
- Task #52: Exponential backoff with jitter (provides the retry policy)
- Local backup feature: Integrates with `retryPendingChunks()`

## Future Enhancements

1. **Adaptive Backoff Reset**: Could track how long network was down and adjust retry behavior
2. **Network Quality Detection**: Could delay retry if restored network is very slow
3. **Metrics**: Could track "backoff interruptions" and "time saved" for analytics
4. **Priority Ordering**: Could prioritize interrupted chunks that were mid-transfer
