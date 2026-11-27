# fMP4 Writer Specification for Crash-Resilient Recording

**Status**: RESEARCH COMPLETE - Awaiting implementation decision
**Last updated**: 2026-02-02
**Author**: Research task
**Related**: docs/prd/2026-02-09-prototype-prd.md, docs/specs/architecture-overview.md

---

## Executive Summary

**Problem**: Android's `MediaMuxer` writes the `moov` atom (critical metadata) at the END of the file. If the app crashes or the phone is seized mid-recording, the entire in-progress chunk is unplayable because the metadata needed to decode it is missing.

**Solution**: Fragmented MP4 (fMP4) writes each fragment's metadata (`moof`) immediately before its media data (`mdat`). With fMP4, a crash loses only the current fragment (~200ms of video), not the entire recording.

**Recommendation**: Use AndroidX Media3's `FragmentedMp4Muxer` as the primary approach. It's maintained by Google, battle-tested, and handles the complexity of fMP4 generation. Custom implementation should only be considered if Media3 proves inadequate.

---

## Table of Contents

1. [Why This Matters for Witness](#why-this-matters-for-witness)
2. [fMP4 Structure Explained](#fmp4-structure-explained)
3. [Android MediaCodec Output Format](#android-mediacodec-output-format)
4. [Implementation Approaches](#implementation-approaches)
5. [Recommended Approach: AndroidX Media3](#recommended-approach-androidx-media3)
6. [Alternative: Custom fMP4 Writer](#alternative-custom-fmp4-writer)
7. [NAL Unit Conversion Details](#nal-unit-conversion-details)
8. [Timing and GOP Alignment](#timing-and-gop-alignment)
9. [Risk Assessment](#risk-assessment)
10. [Decision Matrix](#decision-matrix)
11. [References](#references)

---

## Why This Matters for Witness

### The Core Problem

Witness's value proposition is: "Your video uploads while you record. Not after."

The current implementation chunks video during recording and uploads each chunk. But if the app crashes mid-chunk (before the chunk is finalized), that entire chunk is lost because `MediaMuxer` hasn't written the metadata yet.

### Data Loss Scenarios

| Scenario | Traditional MP4 (MediaMuxer) | Fragmented MP4 |
|----------|------------------------------|----------------|
| App crash mid-recording | Entire current chunk lost | Only ~200ms lost |
| Phone battery dies | Entire current chunk lost | Only ~200ms lost |
| Phone seized mid-recording | Entire current chunk lost | Only ~200ms lost |
| System kills app (memory) | Entire current chunk lost | Only ~200ms lost |

### Impact Calculation

With 5-10 second chunks (per ARCHITECTURE.md):
- **Traditional MP4**: Lose up to 10 seconds of critical footage
- **fMP4 (200ms fragments)**: Lose at most 200ms

For evidence documentation, those 5-10 seconds could be the most critical part of the encounter.

---

## fMP4 Structure Explained

### Traditional MP4 vs Fragmented MP4

**Traditional MP4 structure:**
```
[ftyp] - File type declaration
[mdat] - Media data (all video/audio samples)
[moov] - Movie metadata (WRITTEN AT END)
  └── [trak] - Track info
      └── [stbl] - Sample table (offsets, sizes, timestamps for ALL samples)
```

The `moov` box contains the sample table that tells the player where each frame is and how to decode it. Without `moov`, the file is unplayable.

**Fragmented MP4 structure:**
```
[ftyp] - File type declaration
[moov] - Movie metadata (WRITTEN AT START, minimal)
  └── [mvex] - Movie extends box (signals fragmentation)
[moof] - Movie fragment (metadata for this fragment)
  └── [mfhd] - Movie fragment header (sequence number)
  └── [traf] - Track fragment
      └── [tfhd] - Track fragment header
      └── [tfdt] - Track fragment decode time
      └── [trun] - Track fragment run (sample table for THIS fragment)
[mdat] - Media data for this fragment
[moof] - Next fragment...
[mdat] - Next fragment's data...
... repeats ...
```

### Key Insight

Each `[moof][mdat]` pair is self-contained. The `moof` contains all the metadata needed to decode the following `mdat`. If writing stops after a complete `[moof][mdat]` pair, everything up to that point is playable.

### What's in the moof Box

```
moof
├── mfhd (Movie Fragment Header)
│   └── sequence_number: 1, 2, 3...
└── traf (Track Fragment)
    ├── tfhd (Track Fragment Header)
    │   ├── track_ID
    │   ├── base_data_offset (where mdat starts)
    │   └── default_sample_flags
    ├── tfdt (Track Fragment Decode Time)
    │   └── baseMediaDecodeTime (timestamp for first sample)
    └── trun (Track Fragment Run)
        ├── sample_count
        ├── data_offset (offset into mdat)
        └── samples[] (for each frame)
            ├── sample_duration
            ├── sample_size
            ├── sample_flags (is_sync, etc.)
            └── sample_composition_time_offset (PTS - DTS)
```

---

## Android MediaCodec Output Format

### What MediaCodec Produces

Android's `MediaCodec` encoder outputs NAL units in **Annex B format**:
- NAL units are separated by start codes: `0x00 0x00 0x00 0x01` or `0x00 0x00 0x01`
- For HEVC (H.265), NAL unit types include:
  - VPS (Video Parameter Set): type 32
  - SPS (Sequence Parameter Set): type 33
  - PPS (Picture Parameter Set): type 34
  - IDR frames: type 19 (keyframes)
  - Non-IDR frames: type 1

### What MP4 Containers Expect

MP4 containers use **AVCC/HVCC format** (length-prefixed):
- Start codes are replaced by 4-byte length prefixes (big-endian)
- VPS/SPS/PPS are stored in the `hvcC` box (decoder configuration), not in the media data

### Conversion Required

```
Annex B (MediaCodec output):
[0x00 0x00 0x00 0x01] [NAL unit 1] [0x00 0x00 0x00 0x01] [NAL unit 2] ...

AVCC/HVCC (MP4 mdat):
[length1: 4 bytes] [NAL unit 1] [length2: 4 bytes] [NAL unit 2] ...
```

### Codec-Specific Data (CSD)

The first output buffer from `MediaCodec` has `BUFFER_FLAG_CODEC_CONFIG` set. This contains:
- For HEVC: VPS, SPS, PPS
- These must be extracted and stored in the `hvcC` box, not written to `mdat`

---

## Implementation Approaches

### Option 1: AndroidX Media3 FragmentedMp4Muxer (RECOMMENDED)

Google's official solution, part of the Media3 library (successor to ExoPlayer).

**Pros:**
- Maintained by Google
- Handles all fMP4 complexity
- Proper HEVC support
- Well-tested
- Regular updates

**Cons:**
- Requires Media3 dependency
- Fragment duration is configurable but tied to GOP (keyframe) intervals
- API changed in Media3 1.5.0 (January 2025)

**Estimated complexity**: LOW - Use existing library

### Option 2: mp4parser (Java)

Open-source Java library for MP4 manipulation.

**Pros:**
- Pure Java (no native code)
- Can create fragmented files

**Cons:**
- 9 years old, maintenance uncertain
- Reported crashes with some video formats
- Not specifically designed for real-time muxing
- May need significant adaptation

**Estimated complexity**: MEDIUM-HIGH

### Option 3: Custom fMP4 Writer (Kotlin)

Write our own minimal fMP4 muxer.

**Pros:**
- Full control
- No external dependencies
- Can optimize for our specific use case

**Cons:**
- Significant development time (2-4 weeks)
- Must handle edge cases ourselves
- Risk of subtle bugs in container format
- Must maintain as formats evolve

**Estimated complexity**: HIGH

### Option 4: minimp4 (C library via JNI)

Single-header C library with fMP4 support.

**Pros:**
- Lightweight
- Proven fMP4 support
- Sequential write mode available

**Cons:**
- Requires JNI bridge
- C code maintenance
- Platform-specific builds

**Estimated complexity**: MEDIUM

---

## Recommended Approach: AndroidX Media3

### Why Media3

1. **It's the official solution** - Google maintains it for exactly this use case
2. **It handles the hard parts** - NAL unit conversion, timing, box writing
3. **It's actively developed** - Media3 1.5.0 released January 2025
4. **It works with MediaCodec** - Designed for the Android encoding pipeline

### Integration Approach

```kotlin
// Add dependency
implementation("androidx.media3:media3-muxer:1.5.0")

// Basic usage
val outputFile = FileOutputStream(outputPath)
val muxer = FragmentedMp4Muxer.Builder(outputFile)
    .setFragmentDurationMs(500) // 500ms fragments for crash resilience
    .setSampleCopyingEnabled(false) // Avoid extra copies
    .build()

// Add track (returns track ID in Media3 1.5.0+)
val trackId = muxer.addTrack(mediaFormat)

// Write samples from MediaCodec
while (recording) {
    val outputIndex = codec.dequeueOutputBuffer(bufferInfo, TIMEOUT_US)
    if (outputIndex >= 0) {
        val buffer = codec.getOutputBuffer(outputIndex)
        muxer.writeSampleData(trackId, buffer, bufferInfo)
        codec.releaseOutputBuffer(outputIndex, false)
    }
}

// Close
muxer.close()
```

### Fragment Duration Considerations

The muxer creates fragments at keyframe boundaries. Setting `setFragmentDurationMs(500)` means:
- Muxer will try to create fragments every 500ms
- Actual fragments depend on keyframe positions
- If keyframes are every 2 seconds, fragments will be ~2 seconds

To get small fragments, configure the encoder:
```kotlin
mediaFormat.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1) // Keyframe every 1 second
```

For even smaller fragments (sub-second), use:
```kotlin
mediaFormat.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 0) // All intra (every frame is keyframe)
// WARNING: Much larger file size, may not be practical
```

### Realistic Fragment Sizes

| Keyframe Interval | Fragment Duration | Data Loss on Crash |
|-------------------|-------------------|-------------------|
| 2 seconds | ~2 seconds | Up to 2 seconds |
| 1 second | ~1 second | Up to 1 second |
| 0.5 seconds | ~500ms | Up to 500ms |
| All-intra | Per-frame | One frame |

**Recommendation**: 1-second keyframe interval is a good balance between crash resilience and file size.

---

## Alternative: Custom fMP4 Writer

If Media3 proves inadequate, here's what a custom implementation would require.

### Minimum Viable Implementation

1. **ftyp box writer** - File type declaration
2. **moov box writer** - Initial metadata with mvex (movie extends)
3. **moof box writer** - Per-fragment metadata
4. **mdat box writer** - Media data
5. **NAL unit converter** - Annex B to length-prefixed
6. **hvcC box builder** - Extract and store VPS/SPS/PPS

### Box Writing Basics

Each box has a simple structure:
```
[4 bytes: size] [4 bytes: type] [payload]
```

For boxes larger than 4GB:
```
[4 bytes: 0x00000001] [4 bytes: type] [8 bytes: size] [payload]
```

### Pseudocode for Custom Writer

```kotlin
class Fmp4Writer(private val output: OutputStream) {
    private var sequenceNumber = 0
    private var baseMediaDecodeTime = 0L

    fun writeHeader(vps: ByteArray, sps: ByteArray, pps: ByteArray) {
        writeFtyp()
        writeMoov(vps, sps, pps)  // Contains hvcC and mvex
    }

    fun writeFragment(samples: List<Sample>) {
        sequenceNumber++
        writeMoof(samples)
        writeMdat(samples)
        baseMediaDecodeTime += samples.sumOf { it.duration }
    }

    private fun writeMoof(samples: List<Sample>) {
        val moofPayload = ByteArrayOutputStream()
        writeMfhd(moofPayload, sequenceNumber)
        writeTraf(moofPayload, samples)

        writeBox(output, "moof", moofPayload.toByteArray())
    }

    private fun writeTraf(out: OutputStream, samples: List<Sample>) {
        val trafPayload = ByteArrayOutputStream()
        writeTfhd(trafPayload)
        writeTfdt(trafPayload, baseMediaDecodeTime)
        writeTrun(trafPayload, samples)

        writeBox(out, "traf", trafPayload.toByteArray())
    }

    // ... etc
}
```

### Estimated Development Time

| Component | Time Estimate |
|-----------|---------------|
| Box writing infrastructure | 2-3 days |
| NAL unit parsing/conversion | 2-3 days |
| moof/traf/trun generation | 3-4 days |
| moov/hvcC generation | 2-3 days |
| Testing and edge cases | 3-5 days |
| **Total** | **12-18 days** |

### Why This Is Hard

1. **Timing precision**: PTS/DTS calculations must be exact or video will stutter
2. **NAL unit handling**: Must correctly identify and handle all NAL unit types
3. **Box sizes**: Must calculate sizes correctly (some boxes reference others)
4. **Spec compliance**: Minor deviations can cause player incompatibility

---

## NAL Unit Conversion Details

### Parsing Annex B from MediaCodec

```kotlin
fun parseAnnexBNalUnits(buffer: ByteBuffer): List<NalUnit> {
    val nalUnits = mutableListOf<NalUnit>()
    val bytes = ByteArray(buffer.remaining())
    buffer.get(bytes)

    var i = 0
    while (i < bytes.size - 4) {
        // Find start code (0x00 0x00 0x00 0x01 or 0x00 0x00 0x01)
        if (bytes[i] == 0.toByte() && bytes[i+1] == 0.toByte()) {
            val startCodeLen = if (bytes[i+2] == 0.toByte() && bytes[i+3] == 1.toByte()) 4
                              else if (bytes[i+2] == 1.toByte()) 3
                              else { i++; continue }

            // Find next start code or end
            val nalStart = i + startCodeLen
            var nalEnd = findNextStartCode(bytes, nalStart)
            if (nalEnd == -1) nalEnd = bytes.size

            val nalData = bytes.copyOfRange(nalStart, nalEnd)
            nalUnits.add(NalUnit(nalData))
            i = nalEnd
        } else {
            i++
        }
    }
    return nalUnits
}
```

### Converting to Length-Prefixed

```kotlin
fun convertToLengthPrefixed(nalUnits: List<NalUnit>): ByteArray {
    val output = ByteArrayOutputStream()
    for (nal in nalUnits) {
        // Write 4-byte length (big-endian)
        val len = nal.data.size
        output.write((len shr 24) and 0xFF)
        output.write((len shr 16) and 0xFF)
        output.write((len shr 8) and 0xFF)
        output.write(len and 0xFF)
        // Write NAL unit data
        output.write(nal.data)
    }
    return output.toByteArray()
}
```

### HEVC NAL Unit Types

```kotlin
fun getHevcNalType(nalUnit: ByteArray): Int {
    // HEVC NAL header is 2 bytes
    // Type is in bits 1-6 of first byte
    return (nalUnit[0].toInt() shr 1) and 0x3F
}

const val HEVC_NAL_VPS = 32
const val HEVC_NAL_SPS = 33
const val HEVC_NAL_PPS = 34
const val HEVC_NAL_IDR = 19
const val HEVC_NAL_NON_IDR = 1
```

---

## Timing and GOP Alignment

### The Timing Problem

Video frames have two timestamps:
- **DTS (Decode Timestamp)**: When the frame should be decoded
- **PTS (Presentation Timestamp)**: When the frame should be displayed

For B-frames, PTS != DTS (frames are decoded out of display order).

### Sample Composition Time Offset

The `trun` box stores:
```
sample_composition_time_offset = PTS - DTS
```

This must be calculated correctly for each frame, or video will play out of sync.

### GOP (Group of Pictures) Structure

A GOP typically contains:
- **I-frame** (keyframe): Can be decoded independently
- **P-frames**: Reference previous frames
- **B-frames**: Reference past and future frames (optional)

For crash resilience, each fragment should start with an I-frame. This is why `FragmentedMp4Muxer` creates fragments at keyframe boundaries.

### MediaCodec Keyframe Configuration

```kotlin
val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_HEVC, width, height)
format.setInteger(MediaFormat.KEY_BIT_RATE, bitrate)
format.setInteger(MediaFormat.KEY_FRAME_RATE, 30)
format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1) // Keyframe every 1 second

// For fMP4 crash resilience, consider:
format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1) // Good balance
// Or for maximum resilience (larger files):
format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 0) // All keyframes
```

---

## Risk Assessment

### Using AndroidX Media3

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| API changes | Medium | Low | Pin version, test upgrades |
| Fragment duration not small enough | Low | Medium | Configure keyframe interval |
| Performance issues | Low | Medium | Profile on target devices |
| Incompatibility with some devices | Low | High | Test on range of devices |

### Custom Implementation

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Subtle spec violations | High | High | Extensive testing |
| Player compatibility issues | Medium | High | Test with many players |
| Timing bugs | Medium | High | Careful PTS/DTS handling |
| Maintenance burden | Certain | Medium | Accept as ongoing cost |
| Development time overrun | Medium | Medium | Phase implementation |

---

## Decision Matrix

| Criterion | Weight | Media3 | Custom | mp4parser | minimp4 |
|-----------|--------|--------|--------|-----------|---------|
| Development time | 25% | 5 | 1 | 2 | 3 |
| Reliability | 25% | 5 | 2 | 3 | 4 |
| Maintenance burden | 20% | 5 | 1 | 2 | 2 |
| Flexibility | 15% | 3 | 5 | 3 | 4 |
| Dependencies | 15% | 3 | 5 | 3 | 2 |
| **Weighted Score** | | **4.3** | **2.3** | **2.6** | **3.1** |

**Recommendation**: Use AndroidX Media3's `FragmentedMp4Muxer`.

---

## Implementation Plan

### Phase 1: Validate Media3 (1-2 days)

1. Add Media3 muxer dependency to project
2. Create minimal prototype that:
   - Records video with MediaCodec
   - Muxes to fMP4 with FragmentedMp4Muxer
   - Simulates crash (kill process mid-recording)
   - Verifies partial file is playable
3. Measure actual fragment sizes achieved

### Phase 2: Integration (2-3 days)

1. Replace MediaMuxer with FragmentedMp4Muxer in recording pipeline
2. Configure optimal keyframe interval (likely 1 second)
3. Ensure chunks are still uploadable units
4. Test upload/playback of partial recordings

### Phase 3: Testing (2 days)

1. Test on various Android versions (API 24+)
2. Test on different device manufacturers
3. Test crash scenarios
4. Verify playback in web viewer

### Fallback Plan

If Media3 proves inadequate:
1. Document specific shortcomings
2. Evaluate minimp4 via JNI as next option
3. Custom implementation only as last resort

---

## References

### Specifications

- [ISO/IEC 14496-12](https://www.iso.org/standard/68960.html) - ISO Base Media File Format
- [ISO/IEC 14496-15](https://www.iso.org/standard/83336.html) - Carriage of NAL Unit Structured Video
- [W3C ISO BMFF Byte Stream Format](https://www.w3.org/TR/mse-byte-stream-format-isobmff/)

### Libraries and Tools

- [AndroidX Media3 Muxer](https://developer.android.com/reference/kotlin/androidx/media3/muxer/FragmentedMp4Muxer)
- [minimp4](https://github.com/lieff/minimp4) - Single-header C library
- [mp4parser](https://github.com/sannies/mp4parser) - Java MP4 library
- [mp4ff](https://github.com/Eyevinn/mp4ff) - Go library (for reference)

### Articles and Explanations

- [OBS Studio Hybrid MP4](https://obsproject.com/blog/obs-studio-hybrid-mp4) - Excellent explanation of crash-resilient MP4
- [How Fragmented MP4 Works](https://www.simalabs.ai/resources/how-fragmented-mp4-works-for-adaptive-streaming)
- [MP4 File Structure Explained](https://www.simalabs.ai/resources/mp4-file-structure-explained-boxes-atoms-tracks)
- [Demystifying the MP4 Container](https://agama.tv/demystifying-the-mp4-container-format/)
- [HEVC Bitstream Formats](https://virinext.com/hevc-bitstream-formats-and-decoder-configuration-record/)
- [Android MediaCodec](https://bigflake.com/mediacodec/)

### Media3 Specific

- [Media3 Release Notes](https://developer.android.com/jetpack/androidx/releases/media3)
- [Media3 1.5.0 Announcement](https://android-developers.googleblog.com/2025/01/media3-150-whats-new.html)

---

## Appendix A: OBS Hybrid MP4 Approach

OBS Studio implements an interesting "Hybrid MP4" approach worth noting:

1. During recording, write as fragmented MP4 (crash resilient)
2. On successful completion, perform "soft remux":
   - Write complete `moov` at file end
   - Overwrite placeholder at start to make entire file look like one big `mdat`
   - Fragments are "hidden" inside what appears to be regular MP4

This provides:
- Crash resilience during recording (fMP4)
- Maximum compatibility for completed recordings (appears as regular MP4)

**For Witness**: This is less relevant since we're uploading chunks to cloud anyway. The fMP4 resilience during chunking is what matters, not the final file format.

---

## Appendix B: Chunk Size vs Fragment Size

**Important distinction:**

- **Chunk**: Our upload unit (5-10 seconds per ARCHITECTURE.md)
- **Fragment**: fMP4 moof+mdat pair (should be 200ms-1s for crash resilience)

A single uploadable chunk may contain multiple fMP4 fragments. If crash occurs:
- Lose any un-uploaded chunks entirely
- Lose only the partial fragment within the current chunk being written

For maximum resilience:
1. Small fMP4 fragments (1 second or less)
2. Fast chunk finalization (write complete chunks quickly)
3. Aggressive upload (upload chunks as soon as complete)

The fMP4 approach makes individual chunk files recoverable even if writing was interrupted.
