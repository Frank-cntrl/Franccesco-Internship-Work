# Persistent Upload Queue - Quick Reference Guide

## Overview

The persistent upload queue ensures chunk uploads survive app process death by storing pending uploads in a local Room database. When the app restarts, uploads resume automatically.

## Quick Start

### 1. Replace UploadManager with PersistentUploadManager

```kotlin
// In RecordingSession.kt (or wherever UploadManager is initialized)

// OLD:
private val uploadManager = UploadManager(
    baseUrl = uploadEndpoint,
    maxConcurrentUploads = 2,
    maxRetries = 10
)

// NEW:
private val uploadManager = PersistentUploadManager(
    context = context,  // Add context parameter
    baseUrl = uploadEndpoint,
    maxConcurrentUploads = 2,
    maxRetries = 10
)
```

### 2. Start the Upload Manager

```kotlin
// Initialize and resume pending uploads
lifecycleScope.launch {
    uploadManager.start()  // Now a suspend function
}
```

That's it! The API is otherwise identical.

## How It Works

### Upload Lifecycle

1. **Queue Chunk**: `uploadManager.queueChunk(file, metadata, metrics)`
   - Chunk metadata saved to database (status: PENDING)
   - Queued for upload (status: UPLOADING)

2. **Upload Success**:
   - Server confirms receipt
   - Status: COMPLETED
   - **Deleted immediately** from database

3. **Upload Failure**:
   - Retry count incremented
   - If retries < 10: Status → PENDING (retry later)
   - If retries ≥ 10: Status → FAILED (kept for 24 hours)

4. **App Killed Mid-Upload**:
   - On restart: UPLOADING jobs → PENDING
   - WorkManager resumes all PENDING jobs
   - Uploads continue from where they left off

### Database Schema

```kotlin
@Entity(tableName = "upload_jobs")
data class UploadJobEntity(
    val videoId: String,
    val chunkIndex: Int,
    val filePath: String,       // Path to encrypted chunk file
    val nonce: String,           // Encryption nonce (Base64)
    val hash: String,            // SHA-256 hash (Base64)
    val signature: String,       // Ed25519 signature (Base64)
    val sizeBytes: Int,
    val clientTimestamp: Long,
    val status: UploadStatus,    // PENDING, UPLOADING, COMPLETED, FAILED
    val retryCount: Int,
    val errorMessage: String?,
    val createdAt: Long,
    val lastAttemptAt: Long?,
    val completedAt: Long?
)
```

## Retention Policy

| Status    | Retention              | Reason                          |
|-----------|------------------------|---------------------------------|
| PENDING   | Until uploaded         | Active work                     |
| UPLOADING | Until success/failure  | Active work                     |
| COMPLETED | **Deleted immediately**| No need to keep                 |
| FAILED    | **24 hours**           | Time for debugging/network fix  |

Cleanup happens automatically on app startup.

## WorkManager Integration

### Automatic Resume

WorkManager ensures uploads resume after:
- App restart
- Device reboot
- Network reconnection

### Configuration

```kotlin
// In UploadWorker.kt
val constraints = Constraints.Builder()
    .setRequiredNetworkType(NetworkType.CONNECTED)  // Only run when online
    .build()
```

### Scheduling

Automatically scheduled on app startup in `WitnessApplication`:

```kotlin
override fun onCreate() {
    super.onCreate()
    initializeSentry()
    initializeDatabase()
    scheduleUploadResume()  // Schedules WorkManager task
}
```

## API Reference

### PersistentUploadManager

```kotlin
class PersistentUploadManager(
    context: Context,
    baseUrl: String,
    maxConcurrentUploads: Int = 2,
    maxRetries: Int = 10
)
```

#### Methods

```kotlin
// Start manager and resume pending uploads
suspend fun start()

// Queue a chunk for upload (persists to DB first)
suspend fun queueChunk(
    encryptedFile: File,
    metadata: ChunkMetadata,
    metricsBuilder: ChunkMetrics.Companion.Builder
)

// Update upload endpoint
fun updateEndpoint(url: String)

// Check endpoint health
suspend fun checkEndpoint(): Boolean

// Get pending chunk indices
fun getPendingChunks(): Set<Int>

// Check if chunk confirmed by server
fun isChunkConfirmed(chunkIndex: Int): Boolean

// Get all confirmed chunks
fun getConfirmedChunks(): Set<Int>

// Set network availability
fun setNetworkAvailable(available: Boolean)

// Stop the manager
fun stop()

// Wait for uploads to complete
suspend fun awaitCompletion(timeoutMs: Long = 60000): Boolean
```

#### Properties

```kotlin
val queueSize: StateFlow<Int>
val totalRetries: Int
val uploadedCount: Int
val failedCount: Int
```

## Database Access

### Direct Access (Advanced)

```kotlin
val database = WitnessDatabase.getInstance(context)
val uploadJobDao = database.uploadJobDao()

// Get all pending jobs
val pendingJobs = uploadJobDao.getPendingJobs()

// Get jobs for a specific video
val videoJobs = uploadJobDao.getJobsForVideo("videoId")

// Get count by status
val pendingCount = uploadJobDao.getCountByStatus(UploadStatus.PENDING)

// Observe pending count (for UI)
uploadJobDao.observePendingJobCount().collect { count ->
    // Update UI
}
```

### Database Location

- **Path**: `/data/data/com.witness.validation/databases/witness.db`
- **Encrypted**: No (metadata only, chunks already encrypted)
- **Size**: ~1KB per job

## Error Handling

### File Not Found

If encrypted chunk file is missing when resuming:

```kotlin
// Job marked as FAILED
// Error: "File not found"
// Logged: Log.w(TAG, "File not found for job...")
```

### Network Errors

```kotlin
// WorkManager retries with exponential backoff
// Job remains PENDING
// Next retry when network available
```

### Max Retries Exceeded

```kotlin
// After 10 attempts:
// Status → FAILED
// Error message stored in database
// Kept for 24 hours, then cleaned up
```

## Monitoring

### Logcat Tags

```
WitnessApplication - Database initialization, cleanup
PersistentUploadManager - Job persistence, resume
UploadWorker - Background upload work
UploadManager - Actual upload attempts
```

### Key Log Messages

```kotlin
// Startup
"Database initialized successfully"
"Scheduled upload resume work"
"Found N pending upload jobs to resume"

// Upload
"Persisted upload job videoId/chunkIndex to database"
"Successfully uploaded and removed job videoId/chunkIndex"
"Job videoId/chunkIndex failed after max retries"

// Cleanup
"Cleaned up N old failed upload jobs on startup"
"Reset N stale UPLOADING jobs to PENDING"
```

## Testing

### Test Process Death Recovery

```bash
# Start recording, then kill app
adb shell am force-stop com.witness.validation

# Check database
adb shell run-as com.witness.validation sqlite3 /data/data/com.witness.validation/databases/witness.db
sqlite> SELECT * FROM upload_jobs;

# Restart app
adb shell am start -n com.witness.validation/.MainActivity

# Check logs
adb logcat -s WitnessApplication PersistentUploadManager UploadWorker
```

### Test Retry Limit

```bash
# Disable network
adb shell svc wifi disable
adb shell svc data disable

# Queue chunks (will fail)
# Watch retry count in database

# After 10 retries, verify status = FAILED
adb shell run-as com.witness.validation sqlite3 /data/data/com.witness.validation/databases/witness.db
sqlite> SELECT chunk_index, retry_count, status FROM upload_jobs;
```

### Test Cleanup

```bash
# Check cleanup on next app launch
adb logcat -s WitnessApplication | grep "Cleaned up"
```

## Troubleshooting

### Uploads Not Resuming

1. Check database has pending jobs:
   ```bash
   adb shell run-as com.witness.validation sqlite3 /data/data/com.witness.validation/databases/witness.db "SELECT COUNT(*) FROM upload_jobs WHERE status IN ('PENDING', 'UPLOADING');"
   ```

2. Check WorkManager status:
   ```bash
   adb shell dumpsys jobscheduler | grep UploadWorker
   ```

3. Check network connectivity:
   - WorkManager requires NetworkType.CONNECTED
   - Won't run if offline

### Jobs Stuck in UPLOADING

This is normal if app was killed mid-upload. On next startup:
- Stale UPLOADING jobs → PENDING
- WorkManager resumes them

### Database Growing Too Large

Check for accumulation of FAILED jobs:
```bash
adb shell run-as com.witness.validation sqlite3 /data/data/com.witness.validation/databases/witness.db "SELECT COUNT(*), status FROM upload_jobs GROUP BY status;"
```

If many old FAILED jobs:
- Cleanup runs on app startup (24-hour retention)
- Manually trigger: `uploadJobDao.deleteOldFailedJobs(cutoffTimestamp)`

## Migration Guide

### From UploadManager to PersistentUploadManager

#### Before:
```kotlin
class RecordingSession(
    private val context: Context,
    private val uploadEndpoint: String
) {
    private val uploadManager = UploadManager(
        baseUrl = uploadEndpoint,
        maxConcurrentUploads = 2
    )

    fun start() {
        uploadManager.start()  // Synchronous
    }
}
```

#### After:
```kotlin
class RecordingSession(
    private val context: Context,
    private val uploadEndpoint: String
) {
    private val uploadManager = PersistentUploadManager(
        context = context,  // NEW: Add context
        baseUrl = uploadEndpoint,
        maxConcurrentUploads = 2,
        maxRetries = 10  // NEW: Explicit retry limit
    )

    suspend fun start() {  // NEW: Now suspend
        uploadManager.start()
    }
}
```

### Backward Compatibility

**Good news**: The API is 99% compatible!

**Changes needed**:
1. Add `context` parameter to constructor
2. Make `start()` a suspend function
3. Add `maxRetries` parameter (optional, defaults to 10)

**No changes needed**:
- `queueChunk()` - Same signature
- `stop()` - Same signature
- `checkEndpoint()` - Same signature
- All other methods - Same signatures

## Performance

### Database Size

```
10 pending jobs:   ~10 KB
100 pending jobs:  ~100 KB
1000 pending jobs: ~1 MB
```

Typical: <50 KB (few pending jobs at a time)

### Memory Impact

- Minimal: Room uses efficient caching
- Jobs loaded on-demand
- No in-memory queue duplication

### Battery Impact

- WorkManager respects Doze mode
- Network constraint prevents wasteful wakeups
- Exponential backoff prevents aggressive retries

## Security

### Data Stored

- **Encrypted chunk file path**: Not sensitive (file itself encrypted)
- **Nonce, hash, signature**: Cryptographic metadata (not sensitive)
- **Video ID**: Internal identifier (not PII)

### Encryption

- Database: Not encrypted (metadata only, not sensitive)
- Chunks: Already encrypted with AES-256-GCM
- Storage: App-private directory (not accessible by other apps)

## FAQs

### Q: What happens if the encrypted file is deleted?
**A**: Job marked as FAILED with error "File not found". Logged for debugging.

### Q: Can I manually retry a failed upload?
**A**: Yes, call `uploadManager.retryChunk(file, metadata, metrics)` (but automatic retry is preferred).

### Q: How do I know when all uploads are complete?
**A**: Use `uploadManager.awaitCompletion(timeoutMs)` or observe `uploadManager.queueSize`.

### Q: What if I need to cancel all pending uploads?
**A**: Call `uploadJobDao.deleteByIds(ids)` to remove jobs from database, then `uploadManager.stop()`.

### Q: Can I customize the retention period?
**A**: Yes, modify `FAILED_JOB_RETENTION_MS` in `PersistentUploadManager.kt` (currently 24 hours).

### Q: How do I add database indexes?
**A**: Update `UploadJobEntity` with `@Entity` indices parameter:
```kotlin
@Entity(
    tableName = "upload_jobs",
    indices = [
        Index(value = ["video_id"]),
        Index(value = ["status"]),
        Index(value = ["video_id", "chunk_index"], unique = true)
    ]
)
```

## Summary

**Before**: Uploads lost on app death
**After**: Uploads survive app death, device reboot, network loss

**Key Benefits**:
- ✅ No lost evidence
- ✅ Automatic resume
- ✅ Robust retry logic
- ✅ Minimal overhead
- ✅ Easy integration

**Drop-in replacement** with minor API changes for critical reliability improvement.
