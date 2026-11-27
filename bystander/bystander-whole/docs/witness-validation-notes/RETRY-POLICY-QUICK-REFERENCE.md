# Retry Policy Quick Reference

## What Changed

The upload retry system now has intelligent backoff with jitter instead of fixed delays.

## Key Files

| File | Purpose |
|------|---------|
| `RetryPolicy.kt` | **NEW** - Core retry logic and error classification |
| `ChunkUploader.kt` | **MODIFIED** - Error categorization and Retry-After parsing |
| `UploadManager.kt` | **MODIFIED** - Uses RetryPolicy, handles smart retries |

## Quick Facts

- **Max retries:** 10 attempts
- **Backoff schedule:** 1s, 2s, 4s, 8s, 16s, 32s (capped)
- **Jitter:** ±20% random variance on each delay
- **Rate limit aware:** Respects Retry-After header

## Decision Tree

```
Upload fails?
│
├─ Network error (IOException)?
│  └─ YES → Retry with backoff [1s, 2s, 4s, 8s, 16s, 32s]
│
├─ Server error (5xx)?
│  └─ YES → Retry with backoff [1s, 2s, 4s, 8s, 16s, 32s]
│
├─ Rate limited (429)?
│  ├─ Retry-After header present?
│  │  ├─ YES → Use Retry-After + jitter
│  │  └─ NO → Use backoff [1s, 2s, 4s, 8s, 16s, 32s]
│  └─ Retry
│
├─ Timeout (408)?
│  └─ YES → Retry with backoff [1s, 2s, 4s, 8s, 16s, 32s]
│
└─ Other error (4xx, etc.)?
   └─ NO RETRY → Fail immediately
```

## How to Use RetryPolicy

### Determining if Should Retry

```kotlin
val shouldRetry = RetryPolicy.shouldRetry(
    httpStatus = 503,
    errorType = RetryPolicy.ErrorType.SERVER_ERROR,
    attemptNumber = 2
)
// Returns: true
```

### Getting Backoff Delay

```kotlin
val delayMs = RetryPolicy.getBackoffDelayMs(
    attemptNumber = 1,  // 0-indexed, for 2nd retry
    retryAfterMs = null  // or from header
)
// Returns: ~2000ms with ±20% jitter
```

### Understanding Error Types

```kotlin
enum class ErrorType {
    NETWORK,      // IOException, timeout, connection refused
    SERVER_ERROR, // 5xx HTTP status
    RATE_LIMIT,   // 429 HTTP status
    CLIENT_ERROR, // 4xx HTTP status (non-408, non-429)
    UNKNOWN       // Unknown error type
}
```

## Logging Output

When starting recording, you'll see in logcat:

```
I/UploadManager: Starting upload manager with 2 concurrent uploads, queue capacity: 50
I/UploadManager: Retry policy: max 10 attempts with exponential backoff and jitter
D/UploadManager:
Exponential Backoff Schedule (with +/- 20% jitter):
- Attempt 1: ~1s
- Attempt 2: ~2s
- Attempt 3: ~4s
- Attempt 4: ~8s
- Attempt 5: ~16s
- Attempt 6+: ~32s (capped)
```

## Common Scenarios

### Scenario 1: Network Blip
```
Chunk upload fails → IOException
Action: Retry after 1s
Retry 1: Still failing
Action: Retry after 2s (±20% jitter)
Retry 2: Success
Result: Upload succeeds
```

### Scenario 2: Server Overloaded
```
Chunk upload fails → 503 Server Error
Action: Retry after 2s
Retry 1: Still 503
Action: Retry after 4s
Retry 2: Still 503
Action: Retry after 8s
...continues until attempt 10...
Result: Upload fails after max retries
```

### Scenario 3: Rate Limited
```
Chunk upload fails → 429 Too Many Requests
Response header: Retry-After: 60
Action: Retry after 60s (with jitter)
Retry 1: Success
Result: Upload succeeds
```

### Scenario 4: Bad Request
```
Chunk upload fails → 400 Bad Request
Action: No retry (immediate fail)
Result: Chunk marked as failed
Note: This suggests app bug, investigate logs
```

## Configuration

### Adjust Max Retries
```kotlin
val uploadManager = UploadManager(
    baseUrl = "...",
    maxRetries = 5  // Default is 10
)
```

### Adjust Backoff Schedule
Not easily configurable (by design) - edit `RetryPolicy.BACKOFF_DELAYS_MS` if needed:
```kotlin
private val BACKOFF_DELAYS_MS = listOf(1000L, 2000L, 4000L, 8000L, 16000L, 32000L)
```

## Testing Locally

To test retry behavior:

1. **Simulate network failure:**
   - Use Android Studio Network Profiler to throttle/disable network
   - Watch retries execute with exponential backoff

2. **Simulate server error:**
   - Mock upload endpoint to return 503
   - Verify retries with backoff

3. **Simulate rate limit:**
   - Mock upload endpoint to return 429 with Retry-After: 5
   - Verify retry uses 5s delay

4. **Check logs:**
   - Filter for "UploadManager", "RetryPolicy" tags
   - See detailed retry decisions and timings

## Troubleshooting

### High retry count?
- Check if server is returning 5xx errors
- Check network conditions
- Review logs for error patterns

### Uploads taking too long?
- Backoff delays are intentional (prevents server hammering)
- If legitimate, check server capacity
- Consider adjusting maxRetries to lower value

### Chunk uploaded but metrics show failure?
- Check if Retry-After is set very high
- Verify server is actually receiving the upload
- Check for client error codes (4xx) which fail immediately

## Related Code

### Entry Point
`HomeActivity.kt` → starts `RecordingSession` → creates `UploadManager`

### Error Logging
Watch for these log tags:
- `UploadManager` - Retry decisions
- `RetryPolicy` - Backoff calculations
- `ChunkUploader` - HTTP errors

### Integration Points
- `RecordingSession.kt` - Uses UploadManager
- `ChunkEncryptor.kt` - Creates chunks for upload
- `NetworkMonitor.kt` - Sets network availability flag
