# Task 49: First-Chunk Prioritization Implementation

## Status: COMPLETE

## Summary
Implemented first-chunk prioritization to ensure the initial 2-3 seconds of video evidence reaches the cloud as quickly as possible, even if the phone is seized mid-recording.

## Changes Made

### 1. ChunkUploader.kt - Added Priority Enum
**File**: `app/src/main/java/com/witness/validation/upload/ChunkUploader.kt`

- Added `UploadPriority` enum with `HIGH` and `NORMAL` values
- Added `priority` field to `ChunkMetadata` (defaults to `NORMAL`)
- First chunk will be marked as `HIGH` priority

```kotlin
enum class UploadPriority {
    /** First chunk of a recording - gets priority to prove evidence exists ASAP */
    HIGH,
    /** Normal priority for subsequent chunks */
    NORMAL
}
```

### 2. UploadManager.kt - Priority Queue Processing
**File**: `app/src/main/java/com/witness/validation/upload/UploadManager.kt`

- Split upload queue into two channels:
  - `priorityUploadChannel`: Unlimited capacity for HIGH priority chunks
  - `normalUploadChannel`: Bounded capacity (50) for NORMAL priority chunks
- Modified `processUploads()` to use Kotlin's `select` to check priority channel first
- Updated `queueChunk()` to route based on priority
- HIGH priority chunks bypass normal queue and get processed immediately

**Key Behavior**:
- When a HIGH priority chunk arrives, it jumps ahead of all NORMAL priority chunks
- Workers always check priority channel first using `select`
- This ensures first chunk uploads even if previous recordings have pending chunks

### 3. SegmentMuxer.kt - Variable First Chunk Duration
**File**: `app/src/main/java/com/witness/validation/recording/SegmentMuxer.kt`

- Added `firstChunkDurationMs` parameter (default: 2500ms = 2.5 seconds)
- Modified `shouldStartNewSegment()` to use shorter duration for first chunk (index 0)
- Subsequent chunks use normal 5-second duration

**Timing**:
- First chunk: 2.5 seconds (gets evidence to cloud faster)
- Subsequent chunks: 5 seconds (normal operation)

### 4. RecordingSession.kt - First Chunk Tracking
**File**: `app/src/main/java/com/witness/validation/recording/RecordingSession.kt`

- Added `firstChunkSecured` StateFlow to track when first chunk is confirmed
- Modified `processCompletedSegment()` to mark chunk 0 as `UploadPriority.HIGH`
- Updated `onChunkConfirmed` callback to set `firstChunkSecured = true` when chunk 0 is confirmed
- Added import for `UploadPriority`
- Reset `firstChunkSecured` to `false` at start of each recording

**Flow**:
1. Chunk 0 is created with HIGH priority
2. It jumps to front of upload queue
3. When server confirms receipt, `firstChunkSecured` becomes `true`
4. UI displays "Evidence Secured" indicator

### 5. MainActivity.kt - Evidence Secured UI
**File**: `app/src/main/java/com/witness/validation/MainActivity.kt`

- Added observer for `session.firstChunkSecured` StateFlow
- Shows/hides evidence secured indicator based on state

### 6. activity_main.xml - Evidence Secured Indicator
**File**: `app/src/main/res/layout/activity_main.xml`

- Added `tvEvidenceSecured` TextView with:
  - Green background (`@color/synced_green`)
  - Bold text: "✓ Evidence Secured"
  - Initially hidden, shown when first chunk is confirmed

## Critical Path Timeline

When user starts recording:

1. **T+0ms**: Recording starts
2. **T+2500ms**: First chunk completes (2.5 seconds)
3. **T+2500ms**: Chunk 0 encrypted and queued with HIGH priority
4. **T+2500ms**: Upload starts immediately (bypasses normal queue)
5. **T+~3000-4000ms**: First chunk confirmed by server
6. **T+~3000-4000ms**: UI shows "✓ Evidence Secured"

This means within ~3-4 seconds of recording start, there's proof the video existed - even if phone is seized immediately after.

## Why This Matters

**The Problem**: If police seize a phone 10 seconds into recording, but chunks are 5 seconds each and the first chunk hasn't finished uploading, there's no evidence.

**The Solution**:
- First chunk is only 2.5 seconds (half the time to create)
- First chunk gets HIGH priority (bypasses queue)
- UI confirms when evidence is secured

**Result**: Evidence exists in cloud within ~3-4 seconds instead of ~10+ seconds.

## Testing Notes

To verify implementation:
1. Start recording
2. Watch for "✓ Evidence Secured" indicator to appear within ~3-4 seconds
3. Check logs for "FIRST CHUNK SECURED" message
4. Verify chunk 0 is marked as HIGH priority in upload logs

## Next Steps

This implementation is complete and ready for testing. The priority queue system can be extended in the future for other use cases:
- Emergency triggers could mark all chunks as HIGH priority
- Location-based triggers (entering high-risk area)
- Time-based triggers (late night, early morning)
