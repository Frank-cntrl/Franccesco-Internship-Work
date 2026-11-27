# Android Camera Library Evaluation

**Date:** 2026-02-05
**Purpose:** Evaluate camera library options for Witness app - a safety-critical evidence capture application
**Current Implementation:** Camera2 API with custom MediaCodec encoding pipeline

---

## Executive Summary

**Recommendation: Retain Camera2 API**

The Witness app has specialized requirements that make Camera2 the appropriate choice:

1. **Keyframe Control is Critical**: The app requires precise control over I-frame intervals (2-second boundaries) for chunk-based encryption. CameraX's Recorder abstraction does not expose keyframe interval configuration.

2. **Custom Encoding Pipeline**: Witness uses a custom MediaCodec pipeline with FragmentedMp4Writer for crash resilience. CameraX's VideoCapture use case does not support custom muxing.

3. **Working Implementation**: The current Camera2 implementation is functional and tested. Migration effort would be significant with no clear benefit.

4. **CameraX's Value Proposition Doesn't Apply**: CameraX excels at handling device quirks for common use cases. Witness's requirements (chunk-boundary encoding, foreground service, crash-resilient muxing) are outside CameraX's abstraction.

---

## Library Comparison Table

| Criteria | Camera2 API | CameraX | Fotoapparat | CameraKit | natario1/CameraView |
|----------|-------------|---------|-------------|-----------|---------------------|
| **Maintainer** | Google (Platform) | Google (Jetpack) | RedApparat (Abandoned) | CameraKit (Abandoned) | Natario (Abandoned) |
| **License** | Apache 2.0 | Apache 2.0 | Apache 2.0 | MIT | MIT |
| **Commercial Use** | Yes | Yes | Yes | Yes | Yes |
| **Min API Level** | 21 | 21 | Unknown | Unknown | 15 |
| **Last Update** | Ongoing (Platform) | Dec 2025 (1.5.0) | Mar 2019 (2.7.0) | Jan 2019 (beta3.11) | Oct 2021 (2.7.2) |
| **Video Recording** | Yes (manual) | Yes (VideoCapture) | Photo only | Limited | Yes |
| **Keyframe Control** | Yes (MediaCodec) | No | N/A | N/A | N/A |
| **Custom Surface** | Yes | Limited | No | No | No |
| **Device Quirk Handling** | Manual | Automatic (30+ quirks) | Some | Some | Some |
| **Lifecycle Management** | Manual | Automatic | Manual | Manual | Manual |
| **Witness Fit** | **Excellent** | Poor | N/A | N/A | N/A |

---

## Detailed Analysis

### 1. Camera2 API (Current Implementation)

**Overview:**
Camera2 is Android's native low-level camera API, providing direct hardware control. The Witness app currently uses Camera2 with a custom MediaCodec encoding pipeline.

**Strengths:**
- Full control over capture request parameters (FPS, stabilization, focus mode)
- Direct access to MediaCodec Surface for custom encoding
- Precise control over I-frame intervals via `KEY_I_FRAME_INTERVAL`
- Ability to request sync frames on-demand via `PARAMETER_KEY_REQUEST_SYNC_FRAME`
- Custom muxing (FragmentedMp4Writer for crash resilience)
- No abstraction overhead

**Weaknesses:**
- Device-specific quirks require manual handling
- More boilerplate code
- Lifecycle management is manual
- Steeper learning curve

**Current Witness Implementation Analysis:**

```kotlin
// CameraManager.kt - Uses Camera2 for capture
camera.createCaptureRequest(CameraDevice.TEMPLATE_RECORD).apply {
    set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, Range(30, 30))
    set(CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE, ON)
    set(CaptureRequest.CONTROL_AF_MODE, CONTINUOUS_VIDEO)
}

// VideoEncoder.kt - Custom MediaCodec with keyframe control
MediaFormat.createVideoFormat(MIME_TYPE, width, height).apply {
    setInteger(KEY_I_FRAME_INTERVAL, 2) // Critical: 2-second keyframe intervals
    setInteger(KEY_BIT_RATE, 10_000_000)
    setInteger(KEY_FRAME_RATE, 30)
}

// SegmentMuxer.kt - Custom chunk muxing
// Segments cut ONLY at keyframe boundaries for independent playback
// Uses FragmentedMp4Writer for crash resilience
```

**Why Camera2 is Right for Witness:**
- Keyframe interval control is **essential** for chunk-based encryption
- Custom FragmentedMp4Writer enables crash-resilient recording
- No CameraX API exists for these requirements

---

### 2. CameraX (Jetpack Library)

**Overview:**
CameraX is Google's recommended high-level camera library, built on top of Camera2. It provides a consistent API across devices with automatic quirk handling.

**Strengths:**
- Automatic device compatibility (30+ quirks handled)
- Lifecycle-aware (binds to LifecycleOwner)
- Simplified API with use cases (Preview, ImageCapture, VideoCapture)
- Active development (1.5.0 released Nov 2025)
- Feature Group API for guaranteed feature combinations
- Jetpack Compose integration (CameraXViewfinder)
- Microsoft Lens reported 10% faster capture, 30% higher preview FPS on some devices

**Weaknesses:**
- **No keyframe interval control** - Encoding parameters are not configurable
- **No custom muxer support** - Cannot use FragmentedMp4Writer
- **No Surface access** - Cannot feed custom MediaCodec
- Codec/container format not configurable ("eventually video codec and container format are not currently configurable")
- Abstraction prevents low-level optimizations

**CameraX 1.5 Features (Nov 2025):**
- Slow-motion video (120/240 fps capture)
- Feature Group API for stable feature combinations
- HDR (HLG), 60 fps, Preview Stabilization
- RAW capture
- Compose-native CameraXViewfinder

**Why CameraX is NOT Right for Witness:**

| Witness Requirement | Camera2 | CameraX |
|---------------------|---------|---------|
| 2-second keyframe intervals | `KEY_I_FRAME_INTERVAL = 2` | Not configurable |
| Chunk boundary enforcement | Custom SegmentMuxer | Not possible |
| Crash-resilient muxing | FragmentedMp4Writer | MediaMuxer only |
| Real-time encoding to Surface | `createInputSurface()` | Abstracted away |
| Request sync frame on demand | `PARAMETER_KEY_REQUEST_SYNC_FRAME` | Not exposed |

**References:**
- [CameraX vs Camera2 Comparison](https://medium.com/@seungbae2/camera2-vs-camerax-a-comparison-of-android-camera-apis-5db2b5ff302e)
- [CameraX 1.5 Announcement](https://android-developers.googleblog.com/2025/11/introducing-camerax-15-powerful-video.html)
- [Choose a Camera Library](https://developer.android.com/media/camera/choose-camera-library)
- [CameraX Video Capture Architecture](https://developer.android.com/media/camera/camerax/video-capture)

---

### 3. Third-Party Libraries

#### 3.1 Fotoapparat (RedApparat)

**Status:** Abandoned (last release: March 2019)
**License:** Apache 2.0
**Camera API:** Abstracts over Camera1 and Camera2

**Assessment:** Not viable. No updates in 5+ years. Photo-focused, no video recording support. Project effectively dead.

**Reference:** [GitHub - RedApparat/Fotoapparat](https://github.com/RedApparat/Fotoapparat)

---

#### 3.2 CameraKit (CameraKit/camerakit-android)

**Status:** Abandoned (last release: January 2019)
**License:** MIT
**Video Support:** v0.13.4 has video, v1.0.0-beta3 does not

**Assessment:** Not viable. No updates in 5+ years. Video feature regression in later versions. Project abandoned.

**Reference:** [GitHub - CameraKit/camerakit-android](https://github.com/CameraKit/camerakit-android)

---

#### 3.3 CameraView (natario1/CameraView)

**Status:** Abandoned (last release: October 2021)
**License:** MIT
**Min API:** 15
**Camera API:** Camera1 or Camera2 selectable

**Assessment:** Not viable. No updates in 3+ years. While it has video recording, it doesn't provide the low-level control needed for chunk-based encoding.

**Reference:** [GitHub - natario1/CameraView](https://github.com/natario1/CameraView)

---

### 4. Commercial SDKs

#### 4.1 Banuba Camera SDK

**License:** Commercial (per-month, per-platform pricing)
**Focus:** AR effects, filters, video editing

**Assessment:** Not relevant. Banuba's value proposition is AR/filter features, not low-level video capture. Witness needs encoding control, not AR effects.

**Reference:** [Banuba Camera SDK](https://www.banuba.com/camera-sdk)

---

## Licensing Summary

All viable options are commercially safe:

| Library | License | Commercial Use | Attribution Required | Copyleft |
|---------|---------|----------------|---------------------|----------|
| Camera2 | Apache 2.0 | Yes | Yes (in NOTICE) | No |
| CameraX | Apache 2.0 | Yes | Yes (in NOTICE) | No |
| Fotoapparat | Apache 2.0 | Yes | Yes | No |
| CameraKit | MIT | Yes | Yes | No |
| CameraView | MIT | Yes | Yes | No |

**Note:** Apache 2.0 and MIT are permissive licenses that allow commercial use without source disclosure. Apache 2.0 requires including the copyright notice and license text, plus a NOTICE file if modifications are distributed.

---

## Performance Characteristics

### Camera2 (Current)

Based on current Witness implementation:
- **Preview startup:** Device-dependent, manual initialization
- **Memory:** Direct control, no abstraction overhead
- **CPU:** Encoding on dedicated thread, efficient Surface-based pipeline
- **Battery:** Hardware encoder via MediaCodec

### CameraX

Based on Google documentation and developer reports:
- **Preview startup:** Can be optimized with camera limiter
- **Memory:** Additional abstraction layer overhead
- **CPU:** Similar (uses Camera2 internally)
- **Battery:** Similar (same hardware encoder)
- **Quirk handling:** Automatic fixes for Samsung S7, S22, Xiaomi Poco X3 NFC, etc.

**Key Finding:** Performance differences are marginal. CameraX adds abstraction overhead but provides automatic device compatibility. For Witness, the functional limitations (no keyframe control) outweigh performance considerations.

---

## Migration Assessment

### Camera2 to CameraX Migration

**Effort:** High (2-4 weeks)
**Risk:** High
**Benefit:** Low

**Why:**

1. **Core Architecture Change Required**
   - CameraX VideoCapture cannot feed a custom MediaCodec Surface
   - Would need to abandon custom encoding pipeline entirely
   - SegmentMuxer and FragmentedMp4Writer would be unused

2. **Loss of Critical Features**
   - No keyframe interval control (breaks chunk independence)
   - No sync frame request capability
   - No custom muxer support (no crash resilience)

3. **What Migration Would Look Like**

   Current (Camera2):
   ```kotlin
   // Custom control
   cameraManager.startSession(previewSurface, mediaCodecSurface)
   encoder.requestKeyFrame() // On chunk boundary
   segmentMuxer.writeVideoSample(data, bufferInfo)
   ```

   CameraX (hypothetical):
   ```kotlin
   // Abstracted - no Surface access
   val videoCapture = VideoCapture.withOutput(recorder)
   cameraProvider.bindToLifecycle(lifecycle, selector, preview, videoCapture)
   recording = videoCapture.output.prepareRecording(...)
   // No keyframe control
   // No custom muxer
   // No chunk boundaries
   ```

4. **Verdict:** Migration would require fundamental architecture changes and would **lose critical functionality** that makes Witness evidence legally defensible (independently playable chunks).

---

## Specific Witness Requirements Analysis

### Requirement 1: 2-Second Chunk Boundaries with Keyframes

**Purpose:** Each chunk must be independently playable for evidentiary value.

| Library | Support | Notes |
|---------|---------|-------|
| Camera2 + MediaCodec | **Yes** | `KEY_I_FRAME_INTERVAL = 2` + `PARAMETER_KEY_REQUEST_SYNC_FRAME` |
| CameraX Recorder | **No** | "Codec and container format are not configurable" |

### Requirement 2: Real-Time Encoding to Surface

**Purpose:** Feed camera frames directly to MediaCodec for efficient encoding.

| Library | Support | Notes |
|---------|---------|-------|
| Camera2 | **Yes** | `addTarget(encoderSurface)` |
| CameraX | **No** | Surface is internal to VideoCapture use case |

### Requirement 3: Crash-Resilient Muxing (FragmentedMp4Writer)

**Purpose:** Ensure video is playable even if app crashes mid-recording.

| Library | Support | Notes |
|---------|---------|-------|
| Camera2 + Custom | **Yes** | SegmentMuxer uses FragmentedMp4Writer |
| CameraX Recorder | **No** | Uses internal MediaMuxer, moov atom at end |

### Requirement 4: Foreground Service Integration

**Purpose:** Continue recording when app is backgrounded.

| Library | Support | Notes |
|---------|---------|-------|
| Camera2 | **Yes** | Manual integration, full control |
| CameraX | **Yes** | Lifecycle-aware, but may conflict with foreground service lifecycle |

### Requirement 5: Process Death Recovery

**Purpose:** Gracefully handle system killing the app.

| Library | Support | Notes |
|---------|---------|-------|
| Camera2 | **Manual** | App handles via RecordingSession state |
| CameraX | **Automatic** | Recording stops when lifecycle destroyed, but no recovery mechanism |

### Requirement 6: WYSIWYG Preview

**Purpose:** Preview shows exactly what's being recorded.

| Library | Support | Notes |
|---------|---------|-------|
| Camera2 | **Yes** | Same Surface configuration for preview and encoder |
| CameraX | **Yes** | PreviewView shows capture output |

---

## Recommendation for Witness App

### Decision: Retain Camera2 API

**Rationale:**

1. **CameraX Cannot Meet Core Requirements**
   - No keyframe interval configuration
   - No custom muxer support
   - No Surface access for custom encoding

2. **Current Implementation Works**
   - Camera2 + MediaCodec pipeline is functional
   - FragmentedMp4Writer provides crash resilience
   - SegmentMuxer enforces keyframe boundaries

3. **Migration Risk Outweighs Benefit**
   - Would lose evidentiary integrity (chunk independence)
   - Would lose crash resilience
   - No compelling performance benefit

4. **Device Quirks Are Manageable**
   - CameraX's quirk database is useful but not essential
   - Most quirks affect edge cases (Samsung S7 JPEG padding, etc.)
   - Can add device-specific workarounds as needed

### Future Considerations

1. **Monitor CameraX Development**
   - If Google adds encoding configuration APIs, re-evaluate
   - If VideoCapture gains custom Surface support, re-evaluate

2. **Consider Hybrid Approach**
   - Use CameraX for Preview use case (better quirk handling)
   - Use Camera2 + MediaCodec for recording
   - Complexity may outweigh benefits

3. **Device-Specific Quirks**
   - Document any device issues encountered
   - Consider adding quirk database for common problems
   - Test on diverse device set before releases

---

## Appendix: Current Implementation Files

- `witness-validation/app/src/main/java/com/witness/validation/camera/CameraManager.kt` - Camera2 session management
- `witness-validation/app/src/main/java/com/witness/validation/camera/VideoEncoder.kt` - MediaCodec H.264 encoder with keyframe control
- `witness-validation/app/src/main/java/com/witness/validation/camera/AudioEncoder.kt` - MediaCodec AAC encoder
- `witness-validation/app/src/main/java/com/witness/validation/recording/SegmentMuxer.kt` - Chunk muxing with keyframe boundary enforcement
- `witness-validation/app/src/main/java/com/witness/validation/media/FragmentedMp4Writer.kt` - Crash-resilient fMP4 muxer

---

## Sources

- [Camera2 vs CameraX: A Comparison of Android Camera APIs](https://medium.com/@seungbae2/camera2-vs-camerax-a-comparison-of-android-camera-apis-5db2b5ff302e)
- [Introducing CameraX 1.5: Powerful Video Recording](https://android-developers.googleblog.com/2025/11/introducing-camerax-15-powerful-video.html)
- [Choose a Camera Library - Android Developers](https://developer.android.com/media/camera/choose-camera-library)
- [CameraX Video Capture Architecture](https://developer.android.com/media/camera/camerax/video-capture)
- [CameraX: a glimpse into the past, present, and future](https://medium.com/androiddevelopers/camerax-a-glimpse-into-the-past-present-and-future-19e22d8d2748)
- [Better Device Compatibility with CameraX](https://android-developers.googleblog.com/2022/10/better-device-compatibility-with-camerax.html)
- [CameraX Devices](https://developer.android.com/media/camera/camerax/devices)
- [GitHub - RedApparat/Fotoapparat](https://github.com/RedApparat/Fotoapparat)
- [GitHub - CameraKit/camerakit-android](https://github.com/CameraKit/camerakit-android)
- [GitHub - natario1/CameraView](https://github.com/natario1/CameraView)
- [Banuba Camera SDK](https://www.banuba.com/camera-sdk)
- [MediaCodec Keyframe Control](https://github.com/google/grafika/issues/20)
- [CameraX Configuration Options](https://developer.android.com/media/camera/camerax/configuration)
