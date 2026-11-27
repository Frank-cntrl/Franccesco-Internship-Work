# Task #101: Video Rotation Metadata

## Status: IN PROGRESS

## Problem

Videos recorded with phone held vertically play back "lying on their side" (rotated 90 degrees). The video content is correct but displayed with wrong orientation.

## Root Cause

The recording pipeline never sets rotation metadata in the MP4 file:
1. `VideoEncoder.kt` creates MediaFormat but never sets `MediaFormat.KEY_ROTATION`
2. Device orientation is not detected during recording
3. MP4 files are written without TKHD rotation transformation matrix
4. ExoPlayer (playback) correctly handles rotation metadata - but there's none to read

## Solution

1. Detect device rotation at recording start using `WindowManager.getDefaultDisplay().getRotation()`
2. Get camera sensor orientation from `CameraCharacteristics.SENSOR_ORIENTATION`
3. Calculate rotation: `(sensorOrientation - deviceRotation + 360) % 360`
4. Pass rotation to `VideoEncoder` and set `MediaFormat.KEY_ROTATION`
5. Muxer automatically includes rotation in MP4 TKHD box

## Files Changed

- `witness-validation/app/src/main/java/com/witness/validation/camera/VideoEncoder.kt`
  - Added `rotationDegrees` constructor parameter
  - Set `MediaFormat.KEY_ROTATION` in `initialize()`

- `witness-validation/app/src/main/java/com/witness/validation/recording/RecordingSession.kt`
  - Added `calculateVideoRotation()` method
  - Pass rotation to VideoEncoder

- `witness-validation/app/src/test/java/com/witness/validation/camera/VideoEncoderTest.kt`
  - Added 8 unit tests for rotation calculation

## Testing

- [ ] Build passes
- [ ] Unit tests pass
- [ ] Manual test: Record in portrait, verify playback is upright
- [ ] Manual test: Record in landscape, verify playback is correct

## Commits

- (pending) fix(android): add rotation metadata to recorded videos
