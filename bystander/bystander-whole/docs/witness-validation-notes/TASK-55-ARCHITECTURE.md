# Task #55: Aggressive Retry Architecture

## Component Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                        RecordingSession                              │
│                                                                      │
│  ┌────────────────┐                    ┌──────────────────┐        │
│  │ NetworkMonitor │                    │ UploadManager    │        │
│  │                │                    │                  │        │
│  │ [StateFlow]    │─────network────▶  │ isNetworkAvail   │        │
│  │ networkState   │    state change    │                  │        │
│  └────────────────┘                    └──────────────────┘        │
│         │                                        ▲                   │
│         │ StateFlow.collect()                   │                   │
│         ▼                                        │                   │
│  ┌─────────────────────────────────────────────┴─────────┐         │
│  │ Network State Collector (Coroutine)                   │         │
│  │                                                        │         │
│  │ if (state == CONNECTED && prev != CONNECTED) {        │         │
│  │   uploadManager.onNetworkRestored()  // Wake workers  │         │
│  │   retryPendingChunks()               // Queue backup  │         │
│  │ }                                                      │         │
│  └────────────────────────────────────────────────────────┘         │
└─────────────────────────────────────────────────────────────────────┘
                                    │
                                    │ onNetworkRestored()
                                    ▼
┌─────────────────────────────────────────────────────────────────────┐
│                         UploadManager                                │
│                                                                      │
│  ┌──────────────────────────────────────────────────────┐          │
│  │ networkRestoredSignal: Channel<Unit>(CONFLATED)      │          │
│  └──────────────────────────────────────────────────────┘          │
│                             │                                        │
│                             │ trySend(Unit)                         │
│                             ▼                                        │
│  ┌──────────────────────────────────────────────────────┐          │
│  │  Worker 1 (Coroutine)    │    Worker 2 (Coroutine)   │          │
│  │                          │                            │          │
│  │  ┌─────────────────┐    │    ┌─────────────────┐    │          │
│  │  │ Upload Task     │    │    │ Upload Task     │    │          │
│  │  │ Chunk Index: 5  │    │    │ Chunk Index: 7  │    │          │
│  │  └─────────────────┘    │    └─────────────────┘    │          │
│  │          │               │            │               │          │
│  │          ▼               │            ▼               │          │
│  │  ┌─────────────────┐    │    ┌─────────────────┐    │          │
│  │  │ uploadWithRetry │    │    │ uploadWithRetry │    │          │
│  │  └─────────────────┘    │    └─────────────────┘    │          │
│  │          │               │            │               │          │
│  │     Upload failed        │       Upload failed        │          │
│  │     (network error)      │       (network error)      │          │
│  │          │               │            │               │          │
│  │          ▼               │            ▼               │          │
│  │  ┌─────────────────────────────────────────────┐     │          │
│  │  │ select {                                    │     │          │
│  │  │   onTimeout(backoffMs) {                    │     │          │
│  │  │     // Wait for full backoff (e.g. 16s)    │     │          │
│  │  │   }                                          │     │          │
│  │  │   networkRestoredSignal.onReceiveCatching { │     │          │
│  │  │     // Interrupted! Retry immediately       │     │          │
│  │  │   }                                          │     │          │
│  │  │ }                                            │     │          │
│  │  └─────────────────────────────────────────────┘     │          │
│  │          │                            │               │          │
│  │   (backoff interrupted)        (backoff interrupted) │          │
│  │          │                            │               │          │
│  │          ▼                            ▼               │          │
│  │  ┌─────────────────┐         ┌─────────────────┐    │          │
│  │  │ Retry upload    │         │ Retry upload    │    │          │
│  │  │ immediately     │         │ immediately     │    │          │
│  │  └─────────────────┘         └─────────────────┘    │          │
│  └──────────────────────────────────────────────────────┘          │
└─────────────────────────────────────────────────────────────────────┘
```

## Sequence Diagram: Network Restoration

```
NetworkMonitor    RecordingSession    UploadManager      Worker 1        Worker 2
     │                   │                  │                │               │
     │                   │                  │                │               │
     │  Network Lost     │                  │                │               │
     ├──────────────────▶│                  │                │               │
     │                   │ isNetworkAvail=  │                │               │
     │                   │     false        │                │               │
     │                   ├─────────────────▶│                │               │
     │                   │                  │                │               │
     │                   │                  │  Upload fails  │               │
     │                   │                  │◀───────────────┤               │
     │                   │                  │                │               │
     │                   │                  │                │ Upload fails  │
     │                   │                  │◀───────────────────────────────┤
     │                   │                  │                │               │
     │                   │                  │  Backoff: 16s  │               │
     │                   │                  │  (sleeping)    │               │
     │                   │                  │     ...        │               │
     │                   │                  │                │ Backoff: 8s   │
     │                   │                  │                │ (sleeping)    │
     │                   │                  │                │     ...       │
     │                   │                  │                │               │
     │  Network          │                  │                │               │
     │  Available        │                  │                │               │
     ├──────────────────▶│                  │                │               │
     │                   │                  │                │               │
     │                   │ if (prev !=      │                │               │
     │                   │   CONNECTED)     │                │               │
     │                   │                  │                │               │
     │                   │ onNetworkRestored()              │               │
     │                   ├─────────────────▶│                │               │
     │                   │                  │                │               │
     │                   │                  │ trySend(Unit)  │               │
     │                   │                  │ to channel     │               │
     │                   │                  │                │               │
     │                   │                  │  Wake up!      │               │
     │                   │                  │  (interrupted) │               │
     │                   │                  │◀───────────────┤               │
     │                   │                  │                │               │
     │                   │                  │                │  Wake up!     │
     │                   │                  │                │  (interrupted)│
     │                   │                  │◀───────────────────────────────┤
     │                   │                  │                │               │
     │                   │                  │  Retry upload  │               │
     │                   │                  │  immediately   │               │
     │                   │                  │     ───▶       │               │
     │                   │                  │                │               │
     │                   │                  │                │ Retry upload  │
     │                   │                  │                │ immediately   │
     │                   │                  │                │    ───▶       │
     │                   │                  │                │               │
     │                   │ retryPending     │                │               │
     │                   │ Chunks()         │                │               │
     │                   ├─────────────────▶│                │               │
     │                   │                  │                │               │
     │                   │                  │  Queue chunks  │               │
     │                   │                  │  from backup   │               │
     │                   │                  │     ───▶       │               │
```

## Data Flow: Backoff Interruption

### 1. Worker Enters Backoff State

```kotlin
// Worker fails upload and calculates backoff
val backoffMs = RetryPolicy.getBackoffDelayMs(attemptNumber)
// backoffMs = 16000 (16 seconds for attempt 4)

// Store backoff for observability
task.lastBackoffMs = backoffMs
```

### 2. Worker Waits Using Select Expression

```kotlin
select<Unit> {
    // Path A: Wait full backoff duration
    onTimeout(backoffMs) {
        // 16 seconds elapse, then retry
    }

    // Path B: Interrupted by network restoration
    networkRestoredSignal.onReceiveCatching { result ->
        if (result.isSuccess) {
            // Network restored! Exit early
            Log.i(TAG, "Chunk X backoff interrupted")
            task.lastBackoffMs = null
        }
    }
}
// Select waits for whichever happens first
```

### 3. Network Restoration Signal Sent

```kotlin
// In RecordingSession, when network state changes
if (hasValidInternet && previousState != NetworkState.CONNECTED) {
    uploadManager.onNetworkRestored()
    // ↓
    networkRestoredSignal.trySend(Unit)
    // ↓
    // All workers in select() receive signal and exit early
}
```

### 4. Workers Resume Immediately

```kotlin
// After select completes (via Path B), continue to next iteration
while (attemptNumber < maxRetries) {
    try {
        // Retry upload immediately (no additional delay)
        val result = uploader.uploadChunk(task.file, task.metadata)

        if (result.success) {
            // Success! Reset backoff
            task.lastBackoffMs = null
            return result
        }
    }
    // ...
}
```

## Key Design Decisions

### 1. CONFLATED Channel
**Why**: Ensures only the latest signal is kept. If network restoration happens multiple times while workers are processing, they only see the most recent signal.

**Alternative Considered**: Unbounded channel
- **Rejected**: Could accumulate signals if network flaps rapidly
- **Problem**: Memory growth over time

### 2. trySend() vs send()
**Why**: Non-blocking send. If no workers are waiting, signal is discarded without blocking.

**Alternative Considered**: Regular send()
- **Rejected**: Would block if channel is full or no receivers
- **Problem**: Could deadlock or slow down network callback

### 3. State Tracking (previousState)
**Why**: Only trigger on state *transitions*, not every state update.

**Without This**: Would call `onNetworkRestored()` repeatedly while connected
- **Problem**: Unnecessary channel sends and log spam

### 4. Reset Backoff on Interruption
**Why**: When network is restored, treat it as a fresh retry context.

**Alternative Considered**: Keep backoff counter
- **Rejected**: Would still wait for remaining backoff on next failure
- **Problem**: Defeats purpose of immediate retry

### 5. Separate Signal + Queue Retry
**Why**: Two-phase approach:
1. Wake up workers currently in backoff (signal)
2. Queue chunks from local backup that aren't already pending (queue)

**Rationale**: Workers may not have all chunks in memory, local backup tracks persistent state

## Edge Case Handling

### Case 1: Network Restored During Active Upload
**Behavior**: Signal is sent but ignored by workers not in select()
- **Safe**: CONFLATED channel drops signal if not consumed
- **Correct**: Worker will check network state on next iteration

### Case 2: Multiple Workers Wake Simultaneously
**Behavior**: All workers receive signal and resume concurrently
- **Safe**: Each worker has its own task from queue
- **Correct**: Upload concurrency is bounded by channel capacity

### Case 3: Network Restoration with Empty Queue
**Behavior**: Signal sent, but no workers are waiting
- **Safe**: trySend() returns false, no blocking
- **Correct**: Next upload will start normally

### Case 4: Rapid Network Flapping
**Behavior**: Multiple signals sent in quick succession
- **Safe**: CONFLATED channel keeps only latest signal
- **Correct**: Each restoration event triggers retry (as intended)

### Case 5: Worker Cancelled During Backoff
**Behavior**: CancellationException propagates through select
- **Safe**: Select expression supports cancellation
- **Correct**: Worker cleanup happens normally

## Performance Characteristics

### Memory Overhead
- **Channel**: ~48 bytes (one CONFLATED channel)
- **Per Task**: 8 bytes (`lastBackoffMs: Long?`)
- **Total**: < 100 bytes for feature

### CPU Overhead
- **Channel Send**: O(1), ~100ns
- **Select Expression**: O(1), ~200ns per clause
- **State Comparison**: O(1), ~50ns
- **Total**: < 1μs per network state change

### Latency Improvement
- **Without Feature**: Wait full backoff (2-32 seconds)
- **With Feature**: < 100ms to interrupt and retry
- **Typical Savings**: 5-15 seconds per restoration event

## Testing Strategy

### Unit Tests (Recommended)
1. Test select expression with mock channel
2. Test signal send when no receivers
3. Test multiple workers receive signal
4. Test backoff reset after interruption

### Integration Tests (Required)
1. Test end-to-end network restoration flow
2. Test with real NetworkMonitor callbacks
3. Test with multiple pending chunks
4. Test with network flapping scenario

### Manual Tests (Critical)
See `TASK-55-MANUAL-TEST.md` for detailed test plan

## Future Enhancements

### 1. Priority-Based Interruption
Wake up high-priority chunks first, then normal priority

### 2. Adaptive Backoff Reset
If network was only down briefly, reset backoff completely.
If network was down for extended period, use partial backoff reduction.

### 3. Network Quality Awareness
If restored network is very slow (< 100 Kbps), delay retry to avoid immediate re-failure

### 4. Metrics Collection
Track:
- Number of interruptions per session
- Time saved by interruptions
- Success rate of interrupted retries

### 5. Configurable Interruption
Add config flag to disable interruption for testing or debugging

## Related Documentation

- `TASK-48-ARCHITECTURE.md`: NetworkMonitor implementation
- `RETRY-POLICY-QUICK-REFERENCE.md`: Exponential backoff policy
- `CAPTIVE_PORTAL_DETECTION.md`: Captive portal handling
- Local backup feature docs: Persistent chunk tracking
