# Local Backup Feature Implementation

## Overview

This feature ensures that recorded evidence is never lost, even if uploads fail or the phone goes offline. Encrypted chunks are retained locally until the server explicitly confirms receipt.

## Problem Solved

**Before:** Chunks were encrypted, uploaded, and local files deleted after queuing. If upload failed permanently, evidence could be lost.

**After:** Chunks are saved locally AND uploaded. Local files are only deleted after explicit cloud confirmation. If offline, chunks queue locally and upload when connectivity restores.

## Architecture

### New Components

#### `LocalBackupManager.kt`
Location: `witness-validation/app/src/main/java/com/witness/validation/backup/LocalBackupManager.kt`

Responsibilities:
- Track per-chunk confirmation status (persisted to SharedPreferences, survives app restart)
- Manage pending directory for encrypted chunks
- Provide storage usage statistics and warnings
- Support user preference for keeping local copies after confirmation

Key classes:
- `ChunkBackupState` - State of a backed-up chunk
- `ChunkBackupMetadata` - Metadata for potential re-upload
- `ChunkStatus` - Enum: PENDING_UPLOAD, UPLOADED_PENDING_CONFIRMATION, CONFIRMED, UPLOAD_FAILED
- `StorageWarning` - Enum: LOW, CRITICAL

### Modified Components

#### `UploadManager.kt`
Changes:
- Added server confirmation tracking (`confirmedChunks` map)
- Added `onChunkConfirmed` callback - fires when server acknowledges receipt
- Added `onChunkFailed` callback - fires when upload fails permanently
- Added `isNetworkAvailable` flag - upload workers wait when offline
- Added `retryChunk()` method - re-queue failed chunks

#### `RecordingSession.kt`
Changes:
- Integrated `LocalBackupManager`
- Changed `encryptedDir` to `pendingDir` (managed by LocalBackupManager)
- Added network monitoring job for connectivity-aware uploads
- Added chunk sync status tracking (`ChunkSyncStatus` enum)
- Exposed new state flows:
  - `localStorageBytes` - Total local storage used
  - `pendingChunkCount` - Number of chunks not yet confirmed
  - `storageWarning` - Warning if storage low/critical
  - `chunkSyncStatus` - Map of chunk index to sync status
- Added methods:
  - `getUserKeepLocalCopies()` / `setUserKeepLocalCopies()`
  - `cleanupConfirmedChunks()`
  - `getLocalBackupManager()`

## Data Flow

1. **Segment complete** -> SegmentMuxer emits completed segment
2. **Encrypt** -> ChunkEncryptor encrypts to pending directory
3. **Register locally** -> LocalBackupManager.registerPendingChunk() (status: PENDING_UPLOAD)
4. **Queue upload** -> UploadManager.queueChunk() + LocalBackupManager.markUploaded() (status: UPLOADED_PENDING_CONFIRMATION)
5. **Wait for network** -> If offline, upload workers wait
6. **Upload attempt** -> ChunkUploader sends to server
7. **Server confirms** -> UploadManager.onChunkConfirmed fires
8. **Confirm locally** -> LocalBackupManager.markConfirmed() (status: CONFIRMED)
9. **Cleanup** -> If user hasn't opted to keep local copies, delete local file

## Retry Logic

When connectivity is restored:
1. NetworkMonitor detects network available
2. RecordingSession sets `uploadManager.isNetworkAvailable = true`
3. RecordingSession calls `retryPendingChunks()`
4. LocalBackupManager provides list of PENDING_UPLOAD and UPLOAD_FAILED chunks
5. Each chunk is re-queued via `uploadManager.retryChunk()`

## Storage Management

- Pending chunks stored in: `/witness-validation/pending/{videoId}/`
- Storage warnings at:
  - LOW: < 500MB free
  - CRITICAL: < 100MB free
- User can manually clean up confirmed chunks via `cleanupConfirmedChunks()`
- User can opt to keep local copies even after confirmation via `setUserKeepLocalCopies(true)`

## State Persistence

Chunk states are persisted to SharedPreferences (`witness_backup_state`):
- JSON map of `{videoId}:{chunkIndex}` -> `ChunkBackupState`
- Survives app restart
- Allows retry of pending uploads after app relaunch

## UI Integration Points

The following StateFlows are exposed for UI binding:

```kotlin
// From RecordingSession
val localStorageBytes: StateFlow<Long>
val pendingChunkCount: StateFlow<Int>
val storageWarning: StateFlow<StorageWarning?>
val chunkSyncStatus: StateFlow<Map<Int, ChunkSyncStatus>>
```

Example UI:
- Show "3 chunks pending" indicator during upload
- Show storage warning banner when low
- Show per-chunk status icons (local only, uploading, confirmed, failed)

## Files Changed

1. **New:** `backup/LocalBackupManager.kt`
2. **Modified:** `upload/UploadManager.kt`
3. **Modified:** `recording/RecordingSession.kt`

## Testing Notes

To test offline behavior:
1. Start recording
2. Enable airplane mode
3. Record for a few seconds
4. Stop recording
5. Verify chunks are saved locally (check pending directory)
6. Disable airplane mode
7. Verify chunks are uploaded and confirmed
8. Verify local files are deleted (unless user opted to keep)

To test storage warnings:
1. Fill device storage to < 500MB free
2. Start recording
3. Verify LOW warning is emitted
4. Continue filling to < 100MB
5. Verify CRITICAL warning is emitted
