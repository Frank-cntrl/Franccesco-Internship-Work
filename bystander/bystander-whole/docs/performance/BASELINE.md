# Performance Baseline

This document defines performance targets and profiling procedures for the Witness Android app.

## Performance Targets

### Startup Time

| Metric | Target | Critical Threshold |
|--------|--------|-------------------|
| Cold start | <2 seconds | 3 seconds |
| Warm start | <500ms | 1 second |

**Cold start**: App launched from scratch (process not in memory).
**Warm start**: App brought to foreground (process in memory, Activity recreated).

### Recording Performance

| Metric | Target | Notes |
|--------|--------|-------|
| Memory during recording | <150 MB | Excludes OS camera buffers |
| Time to first chunk uploaded | <5 seconds | On stable connection |
| Chunk encryption latency | <100ms | Per 5-10 second chunk |
| UI responsiveness during recording | 60 FPS | No dropped frames |

### Battery

| Scenario | Target | Measurement Method |
|----------|--------|-------------------|
| 10 min recording (screen on) | <10% battery drain | Android Battery Historian |
| 1 hour idle (background) | <1% battery drain | Battery stats over 1 hour |

## Debug Tooling

### LeakCanary (Memory Leaks)

LeakCanary is automatically enabled in debug builds. No code changes needed.

**What it detects:**
- Activity leaks
- Fragment leaks
- ViewModel leaks
- View leaks
- Service leaks

**How to use:**
1. Run the app in debug mode
2. Navigate through screens, start/stop recording
3. LeakCanary shows a notification when it detects a leak
4. Tap notification to see leak trace

**Common leak patterns to watch for:**
- Recording callbacks holding Activity references
- Coroutine scopes not cancelled
- Static references to Context

### StrictMode (Main Thread Violations)

StrictMode is automatically enabled in debug builds.

**What it detects:**
- Disk reads on main thread
- Disk writes on main thread
- Network operations on main thread
- Leaked Closeable objects
- Leaked SQLite objects

**How to check violations:**
1. Run the app in debug mode
2. Check Logcat for "StrictMode" tag
3. Look for policy violation messages

**Example Logcat filter:**
```
StrictMode | D/StrictMode
```

## Profiling with Android Studio

### CPU Profiler

1. Open Android Studio
2. Run > Profile 'app' (or click "Profile" button)
3. Select CPU profiler
4. Record during critical operations:
   - App startup
   - Recording start
   - Chunk encryption
   - Upload operations

**Focus areas:**
- `RecordingSession.startRecording()` - should complete <500ms
- `ChunkEncryptor.encrypt()` - should complete <100ms per chunk
- `UploadManager.uploadChunk()` - should not block main thread

### Memory Profiler

1. Open Android Studio
2. Run > Profile 'app'
3. Select Memory profiler
4. Monitor heap during:
   - Recording session
   - Background upload
   - Video playback

**Targets:**
- Heap should not grow unbounded during recording
- Native memory for camera should stay stable
- No memory spikes during chunk finalization

### Network Profiler

1. Open Android Studio
2. Run > Profile 'app'
3. Select Network profiler
4. Monitor during:
   - Chunk uploads
   - Retry operations

**What to verify:**
- Chunks upload in order
- Retries use exponential backoff
- No duplicate uploads

## Baseline Measurements

Record baseline measurements here when profiling on reference devices.

### Galaxy S9 (Reference Device)

| Metric | Measurement | Date | Notes |
|--------|-------------|------|-------|
| Cold start | TBD | - | - |
| Warm start | TBD | - | - |
| Memory (recording) | TBD | - | - |
| Battery (10 min) | TBD | - | - |

### Pixel 6a (Reference Device)

| Metric | Measurement | Date | Notes |
|--------|-------------|------|-------|
| Cold start | TBD | - | - |
| Warm start | TBD | - | - |
| Memory (recording) | TBD | - | - |
| Battery (10 min) | TBD | - | - |

## Regression Testing

Before each release:

1. **Startup time**: Use `adb shell am start-activity` with `-W` flag
   ```bash
   adb shell am start-activity -W -n com.witness.validation/.MainActivity
   ```
   Check `TotalTime` in output.

2. **Memory baseline**: Use Android Studio Memory Profiler
   - Record 30 seconds of video
   - Check heap does not exceed 150 MB

3. **Battery check**: Use Battery Historian
   - Record 10 minutes
   - Verify <10% drain

## Known Issues

Track known performance issues here:

| Issue | Impact | Status | Workaround |
|-------|--------|--------|------------|
| None documented yet | - | - | - |

## References

- [Android Performance Patterns](https://developer.android.com/topic/performance)
- [LeakCanary Documentation](https://square.github.io/leakcanary/)
- [Android Profiler](https://developer.android.com/studio/profile/android-profiler)
- [Battery Historian](https://developer.android.com/topic/performance/power/battery-historian)
