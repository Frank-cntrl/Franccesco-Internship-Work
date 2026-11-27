# Task #51: Dynamic Upload Timeout Implementation

## Summary

Implemented dynamic upload timeouts based on network conditions and chunk size to replace fixed timeouts that were either too short for slow networks or too long for fast ones.

## Implementation Details

### 1. Created NetworkSpeedTracker Class

**File**: `app/src/main/java/com/witness/validation/upload/NetworkSpeedTracker.kt`

**Features**:
- Tracks upload speed measurements from successful uploads
- Maintains rolling average of last 10 upload measurements
- Starts with conservative default (100 KB/s)
- Calculates dynamic timeout based on chunk size and estimated speed
- Enforces min/max timeout bounds (30 seconds to 5 minutes)

**Timeout Calculation**:
```kotlin
expected_time = chunk_size_bytes / estimated_speed_bytes_per_sec
buffered_time = expected_time * 2.5 + 10_seconds
final_timeout = max(30s, min(5min, buffered_time))
```

**Key Methods**:
- `recordUpload(sizeBytes: Long, durationMs: Long)` - Records successful upload for speed tracking
- `calculateTimeout(chunkSizeBytes: Long): Long` - Calculates dynamic timeout for given chunk size
- `getCurrentSpeedEstimate(): Long` - Returns current speed estimate in bytes/sec
- `reset()` - Resets tracker to default state

### 2. Modified ChunkUploader

**File**: `app/src/main/java/com/witness/validation/upload/ChunkUploader.kt`

**Changes**:
- Added `speedTracker: NetworkSpeedTracker` as constructor parameter
- Removed fixed `WRITE_TIMEOUT_SEC` and `READ_TIMEOUT_SEC` constants
- Creates new OkHttpClient per upload with dynamically calculated timeout
- Records upload speed after successful uploads
- Separated health check client from upload client (health checks use fixed timeout)

**Before**:
```kotlin
class ChunkUploader(private val baseUrl: String) {
    private val client = OkHttpClient.Builder()
        .writeTimeout(60L, TimeUnit.SECONDS)
        .readTimeout(30L, TimeUnit.SECONDS)
        .build()
}
```

**After**:
```kotlin
class ChunkUploader(
    private val baseUrl: String,
    private val speedTracker: NetworkSpeedTracker,
    ...
) {
    // Calculate timeout per upload
    val timeoutMs = speedTracker.calculateTimeout(chunkSizeBytes)
    val client = OkHttpClient.Builder()
        .writeTimeout(timeoutMs, TimeUnit.MILLISECONDS)
        .readTimeout(timeoutMs, TimeUnit.MILLISECONDS)
        .build()
}
```

### 3. Updated UploadManager

**File**: `app/src/main/java/com/witness/validation/upload/UploadManager.kt`

**Changes**:
- Created `NetworkSpeedTracker` instance
- Passes speed tracker to `ChunkUploader` constructor
- Speed tracker is shared across all uploads to build accurate speed estimate

### 4. Updated UploadWorker

**File**: `app/src/main/java/com/witness/validation/upload/UploadWorker.kt`

**Changes**:
- Creates `NetworkSpeedTracker` instance for background upload resumption
- Passes speed tracker to `ChunkUploader` constructor

## How It Works

1. **Cold Start**: Assumes conservative 100 KB/s upload speed
2. **Learning**: After each successful upload, records actual speed
3. **Adaptation**: Maintains rolling average of last 10 uploads
4. **Calculation**: For each new chunk:
   - Expected time = chunk_size / average_speed
   - Buffered time = expected_time * 2.5 + 10 seconds
   - Final timeout = bounded between 30s and 5min
5. **Feedback Loop**: Continues to refine estimates as more uploads complete

## Example Scenarios

### Fast Network (WiFi, ~5 MB/s)
- 1 MB chunk: Expected 200ms, Timeout ~11s (uses min 30s)
- 10 MB chunk: Expected 2s, Timeout ~15s (uses min 30s)
- 50 MB chunk: Expected 10s, Timeout ~35s

### Medium Network (LTE, ~500 KB/s)
- 1 MB chunk: Expected 2s, Timeout ~15s (uses min 30s)
- 10 MB chunk: Expected 20s, Timeout ~60s
- 50 MB chunk: Expected 100s, Timeout ~260s (4min 20s)

### Slow Network (3G, ~100 KB/s - default)
- 1 MB chunk: Expected 10s, Timeout ~35s
- 10 MB chunk: Expected 100s, Timeout ~260s (4min 20s)
- 50 MB chunk: Expected 500s, Timeout ~300s (5min, capped)

## Benefits

1. **Adapts to Network Conditions**: Automatically adjusts for fast WiFi vs slow cellular
2. **Reduces False Timeouts**: Slow networks get longer timeouts
3. **Reduces Wasted Time**: Fast networks don't wait unnecessarily long
4. **Self-Correcting**: Continuously improves estimates as uploads complete
5. **Safe Defaults**: Conservative initial assumption prevents early failures

## Files Modified

- **Created**: `upload/NetworkSpeedTracker.kt` (145 lines)
- **Modified**: `upload/ChunkUploader.kt` - Added dynamic timeout logic
- **Modified**: `upload/UploadManager.kt` - Added speed tracker instance
- **Modified**: `upload/UploadWorker.kt` - Added speed tracker for background uploads

## Testing Recommendations

1. **Unit Tests**: Test NetworkSpeedTracker calculation logic
2. **Integration Tests**: Verify timeout adjusts based on simulated speeds
3. **Field Testing**: Test on various network conditions (WiFi, LTE, 3G, 5G)
4. **Edge Cases**: Test with very large chunks, very slow networks

## Future Enhancements

1. **Network Type Awareness**: Use different default speeds for WiFi vs cellular
2. **Hostile Mode Integration**: Increase timeout buffer in hostile network mode
3. **Persistent Storage**: Save speed estimates across app restarts
4. **Per-Network-Type Tracking**: Maintain separate estimates for WiFi vs LTE vs 5G
5. **Progressive Timeout**: Start with shorter timeout, extend if needed mid-upload
