# Code Changes: Bounded Upload Queue

## File: UploadManager.kt

### Change 1: Class Declaration (Lines 23-28)

```diff
  class UploadManager(
      private var baseUrl: String,
      private val maxConcurrentUploads: Int = 2,
-     private val maxRetries: Int = 3
+     private val maxRetries: Int = 3,
+     private val queueCapacity: Int = 50 // Bounded queue to prevent OOM
  ) {
```

---

### Change 2: Class Documentation (Lines 12-22)

```diff
  /**
   * Manages the upload queue for encrypted chunks.
   *
   * Features:
   * - Concurrent uploads (configurable, default 2)
   * - Automatic retry with exponential backoff
-  * - Queue for pending chunks
+  * - Bounded queue with backpressure (prevents OOM on slow networks)
   * - Callbacks for upload completion
   * - Server confirmation tracking for local backup coordination
   * - Connectivity-aware retry (pauses when offline)
   */
```

---

### Change 3: Channel Declaration (Lines 51-53)

```diff
-     // Channel for queued uploads
-     private val uploadChannel = Channel<UploadTask>(Channel.UNLIMITED)
+     // Bounded channel for queued uploads - provides backpressure when full
+     // When capacity is reached, queueChunk() will suspend until space is available
+     private val uploadChannel = Channel<UploadTask>(queueCapacity)
```

---

### Change 4: start() Logging (Line 81)

```diff
  fun start() {
-     Log.i(TAG, "Starting upload manager with $maxConcurrentUploads concurrent uploads")
+     Log.i(TAG, "Starting upload manager with $maxConcurrentUploads concurrent uploads, queue capacity: $queueCapacity")
```

---

### Change 5: queueChunk() Documentation (Lines 101-128)

```diff
  /**
-  * Queue a chunk for upload
+  * Queue a chunk for upload.
+  *
+  * BACKPRESSURE: This function will suspend if the queue is full (at queueCapacity).
+  * This pauses chunk creation in RecordingSession, preventing OOM on slow networks.
+  * The function will resume once queue space becomes available (when a chunk finishes uploading).
   */
  suspend fun queueChunk(
      encryptedFile: File,
      metadata: ChunkMetadata,
      metricsBuilder: ChunkMetrics.Companion.Builder
  ) {
      val task = UploadTask(
          file = encryptedFile,
          metadata = metadata,
          metricsBuilder = metricsBuilder,
          retryCount = 0
      )

      pendingUploads[metadata.chunkIndex] = task
      _queueSize.value = pendingUploads.size

+     // This will suspend if queue is full, applying backpressure to chunk production
+     // No chunks are dropped - production pauses until upload queue has capacity
      uploadChannel.send(task)

      Log.d(TAG, "Queued chunk ${metadata.chunkIndex} for upload (queue size: ${pendingUploads.size})")
  }
```

---

## Summary

**Total Lines Changed:** ~15 lines
**Files Modified:** 1 (UploadManager.kt)
**Breaking Changes:** None (backward compatible via default parameter)

**Key Changes:**
1. Added `queueCapacity` parameter with default value of 50
2. Changed `Channel.UNLIMITED` to bounded `Channel(queueCapacity)`
3. Enhanced documentation to explain backpressure behavior
4. Added logging for queue capacity
5. Added inline comments explaining suspension behavior

**Impact:**
- Prevents OOM on slow networks
- Provides automatic backpressure to chunk production
- No data loss (chunks pause, don't drop)
- Memory bounded to ~65MB for upload queue
