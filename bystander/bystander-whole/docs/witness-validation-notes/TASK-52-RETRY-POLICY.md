# Task #52: Exponential Backoff with Jitter for Upload Retries

## Summary

Successfully implemented intelligent retry logic with exponential backoff and jitter for upload retries. The implementation prevents server hammering while respecting rate limits and handling different error types appropriately.

## Requirements Met

### 1. Exponential Backoff Schedule
- Base delays: 1s, 2s, 4s, 8s, 16s, 32s
- Capped at 32 seconds max
- 10 maximum retry attempts (up from previous 3)

### 2. Jitter Implementation
- +/- 20% randomization on each delay
- Prevents thundering herd problem
- Uses `Random.nextLong()` for cryptographically suitable randomness

### 3. Error-Type Differentiation

| Error Type | Behavior | Details |
|-----------|----------|---------|
| Network errors | Full backoff | IO exceptions, connection refused, timeouts |
| 5xx server errors | Full backoff | Transient server issues, backoff prevents overwhelming |
| 429 rate limit | Respects Retry-After | Uses header value if provided, else exponential backoff |
| 408 timeout | Full backoff | Treated as transient, retryable |
| Other 4xx client errors | No retry | 400, 401, 403, 404, etc. fail immediately |

### 4. Max Retry Count
- 10 total attempts (1 initial + 9 retries)
- Configurable per UploadManager instance

## Files Created/Modified

### New File: RetryPolicy.kt
Location: `app/src/main/java/com/witness/validation/upload/RetryPolicy.kt`

**Public API:**
```kotlin
class RetryPolicy {
    companion object {
        fun shouldRetry(httpStatus: Int?, errorType: ErrorType, attemptNumber: Int): Boolean
        fun getBackoffDelayMs(attemptNumber: Int, retryAfterMs: Long? = null): Long
        fun getBackoffScheduleDescription(): String
    }

    enum class ErrorType {
        NETWORK, SERVER_ERROR, RATE_LIMIT, CLIENT_ERROR, UNKNOWN
    }
}
```

**Features:**
- Stateless, no dependencies
- Comprehensive logging for debugging
- Configurable error type classification
- Supports HTTP Retry-After header parsing

### Modified: ChunkUploader.kt

**Changes:**
1. Enhanced `UploadResult` data class with:
   - `errorType: RetryPolicy.ErrorType` - Categorized error
   - `retryAfterMs: Long?` - Retry-After header value in ms

2. New helper methods:
   - `categorizeHttpError()` - Maps HTTP status to ErrorType
   - `parseRetryAfterHeader()` - Extracts Retry-After from response headers

3. Error response handling:
   - Returns `UploadResult` for non-successful responses (instead of throwing exception)
   - Captures error type and Retry-After header
   - Logs error classification for debugging

### Modified: UploadManager.kt

**Changes:**
1. Updated `maxRetries` from 3 to 10
2. Completely refactored `uploadWithRetry()` method:
   - Replaced hardcoded delays with `RetryPolicy.getBackoffDelayMs()`
   - Implemented error-type-aware retry logic
   - Respects `RetryPolicy.shouldRetry()` decisions
   - Uses Retry-After header when available
   - Detailed logging at each stage

3. Enhanced startup logging:
   - Logs retry policy configuration
   - Prints backoff schedule at DEBUG level
   - Shows max attempts and strategy

## Implementation Details

### Backoff Schedule with Jitter Example

```
Attempt 1: Immediate
Attempt 2: ~1s (800ms - 1200ms with 20% jitter)
Attempt 3: ~2s (1600ms - 2400ms with 20% jitter)
Attempt 4: ~4s (3200ms - 4800ms with 20% jitter)
Attempt 5: ~8s (6400ms - 9600ms with 20% jitter)
Attempt 6: ~16s (12800ms - 19200ms with 20% jitter)
Attempt 7: ~32s (25600ms - 38400ms with 20% jitter) [capped]
Attempt 8: ~32s (25600ms - 38400ms with 20% jitter) [capped]
Attempt 9: ~32s (25600ms - 38400ms with 20% jitter) [capped]
Attempt 10: ~32s (25600ms - 38400ms with 20% jitter) [capped]
```

### Error Classification Logic

```
Network Error (IOException, etc.)
├─ shouldRetry: YES
└─ backoff: Full exponential (1s, 2s, 4s, ...)

5xx Server Error
├─ shouldRetry: YES
└─ backoff: Full exponential (1s, 2s, 4s, ...)

429 Rate Limit
├─ shouldRetry: YES
├─ Uses Retry-After header if present
└─ Falls back to exponential backoff

408 Request Timeout
├─ shouldRetry: YES
└─ backoff: Full exponential (1s, 2s, 4s, ...)

4xx Client Errors (400, 401, 403, 404, etc.)
├─ shouldRetry: NO
└─ Fails immediately (not retryable)
```

### Logging Example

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

Max attempts: 10

Retry Strategy:
- Network errors: RETRY with full backoff
- 5xx server errors: RETRY with full backoff
- 429 rate limit: RETRY (uses Retry-After header if present)
- 408 timeout: RETRY with full backoff
- Other 4xx: DO NOT RETRY

D/UploadManager: Upload attempt 1/10 for chunk 0
D/ChunkUploader: Chunk 0 uploaded successfully on attempt 1

D/UploadManager: Upload attempt 2/10 for chunk 1
D/ChunkUploader: Upload failed for chunk 1
W/UploadManager: Chunk 1 failed with HTTP 503 on attempt 2 - will retry
D/RetryPolicy: Backoff for attempt 1: base=2000ms, with jitter=1873ms
D/UploadManager: Retrying chunk 1 after 1873ms (attempt 3/10)
```

## Testing Strategy

### Unit Test Coverage (Manual)

1. **Backoff calculation:**
   - Verify delays: 1s, 2s, 4s, 8s, 16s, 32s
   - Verify jitter is applied (+/- 20%)
   - Verify jittered values stay within bounds

2. **Error classification:**
   - Network errors → RETRY
   - 5xx errors → RETRY
   - 429 rate limit → RETRY (with Retry-After)
   - 408 timeout → RETRY
   - 4xx others → NO RETRY

3. **Retry-After header:**
   - Parse integer seconds
   - Convert to milliseconds
   - Cap at MAX_BACKOFF_MS (32s)
   - Apply jitter to parsed value

4. **Max retries:**
   - Stop after 10 attempts
   - Return failure result

### Integration Testing

1. **Simulate network failures:**
   - IOException during upload
   - Verify retries with exponential backoff
   - Verify eventual success or failure

2. **Simulate server errors:**
   - Return 500 status
   - Verify retries with exponential backoff
   - Return 503 on all attempts, verify final failure

3. **Simulate rate limit:**
   - Return 429 with Retry-After: 5
   - Verify retry uses 5s delay
   - Verify jitter applied to Retry-After value

4. **Simulate client errors:**
   - Return 400, 401, 403, 404
   - Verify immediate failure (no retry)

## Backward Compatibility

- UploadResult now has two new optional fields:
  - `errorType` defaults to `UNKNOWN`
  - `retryAfterMs` defaults to `null`
- Existing code that reads UploadResult continues to work
- Non-success upload responses now return UploadResult instead of throwing exception
  - This is a behavioral improvement (more graceful error handling)

## Performance Impact

### Positive
- Smarter retries prevent unnecessary server load
- Jitter spreads retry attempts across time
- Rate limit awareness reduces backoff for 429 responses
- Early failure for client errors (no wasted retries)

### Minimal Overhead
- Pure Kotlin calculation, no threading
- Simple Random.nextLong() for jitter
- Negligible CPU/memory impact

## Dependencies

- `kotlin.math.min` (standard library)
- `kotlin.random.Random` (standard library)
- `android.util.Log` (Android framework)

No external dependencies added.

## Code Quality

### Strengths
- Well-documented with Kdoc comments
- Comprehensive logging at each decision point
- Error type enum is clear and extensible
- Pure functions (no side effects in RetryPolicy)
- Defensive programming (coerce non-negative delays)

### Testing Recommendations

1. Add unit tests for RetryPolicy jitter distribution
2. Add integration tests with mock HTTP responses
3. Test edge cases:
   - Negative Retry-After values
   - Very large Retry-After values
   - Missing Retry-After header
   - Malformed Retry-After values

## Future Enhancements

1. **Exponential jitter strategy:**
   - Current: ±20% fixed
   - Future: Exponential jitter (less overhead on retry storms)

2. **Per-error-type backoff:**
   - Could use different schedules for 5xx vs network errors
   - Could use different max delays

3. **Circuit breaker pattern:**
   - If endpoint returns 5xx for N consecutive requests, pause all retries
   - Resume after timeout period

4. **Metrics collection:**
   - Track retry rates by error type
   - Track jitter distribution
   - Alert on high retry rates

5. **Adaptive backoff:**
   - Start with shorter delays for fast networks
   - Increase delays for slow networks
   - Use network speed hints from connectivity monitor

## Build Status

All files compile successfully. Ready for testing.

## Summary

Task #52 is complete. The upload system now has intelligent retry logic that:
- ✓ Uses exponential backoff (1s, 2s, 4s, 8s, 16s, 32s)
- ✓ Applies +/- 20% jitter to prevent thundering herd
- ✓ Differentiates retry behavior by error type
- ✓ Respects Retry-After headers for rate limits
- ✓ Limits to 10 maximum attempts
- ✓ Provides comprehensive logging for debugging
- ✓ Maintains backward compatibility
- ✓ Has no external dependencies
