# Witness Observability Guide

This document explains the comprehensive observability system implemented across the Witness codebase.

## Overview

The observability system provides:

1. **Structured Logging** - Consistent JSON log format with context (video_id, chunk_index, request_id)
2. **Metrics Collection** - Counters, gauges, and histograms for key operations
3. **Timing/Spans** - Duration tracking for all significant operations
4. **Error Categorization** - Typed errors with context for debugging
5. **Health Checks** - Endpoints and methods to verify system health

## Android App

### ObservabilityManager

The main entry point for all observability in the Android app.

```kotlin
val observability = ObservabilityManager.getInstance(context)

// Set context for operations
observability.setContext(
    videoId = "20260201-143052-a7b3-m0800",
    chunkIndex = 5,
    sessionId = "session-123"
)

// Log events
observability.logEvent(
    event = "chunk.created",
    data = mapOf("size_bytes" to 1024000)
)

// Record metrics
observability.incrementCounter("chunks.uploaded")
observability.recordHistogram("upload.duration_ms", 1500)
observability.setGauge("queue.depth", 3)

// Time operations
val spanId = observability.startSpan("encryption", mapOf("chunk_index" to 5))
// ... do work ...
val durationMs = observability.endSpan(spanId, SpanStatus.OK)

// Or use inline timing
val result = observability.measureOperation("crypto.encrypt") {
    encryptor.encrypt(data)
}

// Record errors
observability.recordError(
    category = ErrorCategory.ENCRYPTION_FAILURE,
    operation = "chunk.encrypt",
    error = exception
)
```

### Pre-built Event Methods

For common operations, use the pre-built event methods:

```kotlin
// Recording events
observability.recordRecordingStart(videoId, audioEnabled = true, crashResilient = true)
observability.recordRecordingStop(videoId, reason = "user_initiated", durationMs, chunksProduced)

// Chunk events
observability.recordChunkCreated(videoId, chunkIndex, sizeBytes, encodingMs, encryptionMs)
observability.recordChunkUploadStarted(videoId, chunkIndex, networkType)
observability.recordChunkUploadSuccess(videoId, chunkIndex, durationMs, sizeBytes, networkType, retryCount)
observability.recordChunkUploadFailure(videoId, chunkIndex, errorType, errorMessage, httpStatus, retryCount, willRetry)

// Network events
observability.recordNetworkStateChange(previousState, newState, networkType)
observability.recordNetworkRestored(pendingChunks)
observability.recordCaptivePortalDetected()
observability.recordHostileModeActivated(reason)
```

### UI Observability

Track user interactions and onboarding funnel:

```kotlin
// Screen views
UIObservability.recordScreenView(activity)

// Button taps with timing
UIObservability.recordButtonTap(activity, "record_button")
// ... action happens ...
UIObservability.recordActionComplete(activity, "record_button", success = true)

// Onboarding funnel
UIObservability.startOnboarding(activity)
UIObservability.recordOnboardingStep(activity, "PERMISSION_CAMERA", "granted")
UIObservability.completeOnboarding(activity, completed = true)

// Permissions
UIObservability.recordPermissionResult(activity, "CAMERA", granted = true)

// Error display
UIObservability.recordErrorDisplayed(activity, "NETWORK_ERROR", "No connection")
```

### Health Checks

Run health checks before recording:

```kotlin
val healthService = HealthCheckService(context)

// Quick check for critical components
val isReady = healthService.runQuickHealthCheck()

// Full diagnostic
val result = healthService.runFullHealthCheck()
Log.d(TAG, result.toSummary())
```

### Viewing Logs

Logs are written to:
- `[app_data]/logs/session_*.jsonl` - Per-session JSONL logs
- `[app_data]/observability/obs_*.jsonl` - Observability event logs

Pull logs from device:
```bash
adb shell run-as com.witness.validation ls files/logs/
adb shell run-as com.witness.validation cat files/logs/session_*.jsonl
adb shell run-as com.witness.validation cat files/observability/obs_*.jsonl
```

### Metrics Export

Export metrics programmatically:

```kotlin
val snapshot = observability.exportMetrics()
// snapshot contains:
// - counters: Map<String, Long>
// - gauges: Map<String, Long>
// - histograms: Map<String, HistogramStats> (with p50, p90, p95, p99)
// - health: HealthStatus
// - eventCounts: EventCounts
```

## Backend (Cloudflare Workers)

### Observability Middleware

The middleware is automatically applied to all requests:

```typescript
import { observabilityMiddleware } from './observability';

app.use('*', observabilityMiddleware());
```

### Using Logger and Metrics

```typescript
import { getLogger, getMetrics, events, timeOperation } from './observability';

app.post('/videos/:videoId/chunks/:chunkIndex', async (c) => {
  const logger = getLogger(c);
  const metrics = getMetrics(c);

  // Set additional context
  logger.setContext({ videoId, chunkIndex });

  // Log events
  logger.info('chunk.upload_start', { sizeBytes: body.byteLength });
  logger.warn('chunk.retry', { attempt: 3 });
  logger.error('chunk.failed', error, { httpStatus: 500 });

  // Record metrics
  metrics.increment('chunks.uploaded');
  metrics.recordValue('chunk.size_bytes', body.byteLength);

  // Time operations
  const { result, durationMs } = await timeOperation(
    'r2.put',
    metrics,
    logger,
    async () => bucket.put(key, body)
  );

  // Use pre-built event helpers
  events.chunkUploadComplete(logger, metrics, videoId, chunkIndex, sizeBytes, storageLatencyMs);
});
```

### Pre-built Events

```typescript
// Auth events
events.authSignup(logger, userId, hasPublicKey);
events.authLogin(logger, userId, success);
events.authLoginFailed(logger, reason);
events.authRefresh(logger, userId, success);
events.authTokenReuse(logger, userId, tokenFamily);

// Video events
events.videoCreate(logger, videoId, userId);
events.videoComplete(logger, videoId, totalChunks);
events.videoDelete(logger, videoId, chunksDeleted);
events.videoShare(logger, videoId, inboxCount);

// Chunk events
events.chunkUploadStart(logger, metrics, videoId, chunkIndex, sizeBytes);
events.chunkUploadComplete(logger, metrics, videoId, chunkIndex, sizeBytes, storageLatencyMs);
events.chunkUploadFailed(logger, metrics, videoId, chunkIndex, error);

// Database events
events.dbQuery(logger, metrics, operation, table, durationMs);
events.dbError(logger, operation, error);

// R2 Storage events
events.r2Upload(logger, metrics, key, sizeBytes, durationMs);
events.r2Download(logger, metrics, key, sizeBytes, durationMs);
events.r2Delete(logger, key);
events.r2Error(logger, operation, key, error);

// Emergency events
events.emergencyAlert(logger, userId, videoId, contactCount);
```

### Health Check Endpoint

```bash
# Get health status
curl https://api.witness.app/health

# Response
{
  "status": "healthy",
  "timestamp": 1706900000000,
  "service": "witness-backend",
  "checks": {
    "database": true,
    "storage": true,
    "auth": true
  }
}
```

### Metrics Endpoint

```bash
# Get request metrics
curl https://api.witness.app/metrics

# Response
{
  "timestamp": 1706900000000,
  "health": { ... },
  "request_metrics": {
    "counter.chunks.uploaded": 150,
    "histogram.chunk.size_bytes": {
      "count": 150,
      "min": 500000,
      "max": 2000000,
      "avg": 1200000,
      "p50": 1100000,
      "p95": 1800000,
      "p99": 1950000
    }
  },
  "service": "witness-backend",
  "version": "1.0.0"
}
```

### Viewing Logs

Backend logs are written as structured JSON to stdout and captured by Cloudflare Workers Logpush.

View logs in Cloudflare dashboard:
1. Go to Workers & Pages
2. Select witness-backend worker
3. Click "Logs" tab

Or use wrangler:
```bash
wrangler tail witness-backend --format json
```

## Key Metrics to Monitor

### Recording Flow
- `recording.started` - Count of recordings started
- `recording.stopped` - Count of recordings stopped
- `recording.duration_ms` - Histogram of recording durations
- `chunk.created` - Count of chunks created
- `chunk.encoding_ms` - Histogram of encoding time
- `chunk.encryption_ms` - Histogram of encryption time
- `chunk.size_bytes` - Histogram of chunk sizes

### Upload Flow
- `upload.started` - Count of upload attempts
- `upload.success` - Count of successful uploads
- `upload.failure` - Count of failed uploads
- `upload.duration_ms` - Histogram of upload durations
- `upload.throughput_bps` - Histogram of upload speeds
- `upload.queue_depth` - Gauge of current queue depth
- `upload.retries` - Count of retry attempts

### Network
- `network.state_change` - Count of network state transitions
- `network.restored` - Count of network restorations
- `network.captive_portal` - Count of captive portal detections
- `network.hostile_mode` - Count of hostile mode activations

### Errors
- `error.total` - Total error count
- `error.{category}` - Error count by category
- `upload.failure.{type}` - Upload failures by error type

### UI/UX
- `ui.screen_view` - Screen view count
- `ui.button_tap` - Button tap count
- `onboarding.started` - Onboarding starts
- `onboarding.completed` - Onboarding completions
- `onboarding.abandoned` - Onboarding abandonments
- `permission.granted` - Permissions granted
- `permission.denied` - Permissions denied

## Error Categories

### Android (ErrorCategory enum)
- `CAMERA_INIT` - Camera initialization failure
- `CAMERA_DISCONNECT` - Camera disconnected during recording
- `ENCODER_FAILURE` - Video/audio encoder failure
- `MUXER_FAILURE` - Muxer failure
- `STORAGE_FULL` - Storage full
- `STORAGE_WRITE` - Storage write failure
- `STORAGE_READ` - Storage read failure
- `ENCRYPTION_FAILURE` - Encryption failure
- `DECRYPTION_FAILURE` - Decryption failure
- `KEY_GENERATION` - Key generation failure
- `SIGNATURE_FAILURE` - Signature failure
- `NETWORK_TIMEOUT` - Network timeout
- `NETWORK_UNAVAILABLE` - Network unavailable
- `NETWORK_ERROR` - General network error
- `UPLOAD_FAILURE` - Upload failure
- `UPLOAD_REJECTED` - Upload rejected by server
- `UPLOAD_TIMEOUT` - Upload timeout
- `AUTH_EXPIRED` - Authentication expired
- `AUTH_INVALID` - Invalid authentication
- `AUTH_REFRESH_FAILED` - Token refresh failure

### Backend (ErrorCategory type)
- `AUTH_INVALID` - Invalid authentication
- `AUTH_EXPIRED` - Expired authentication
- `AUTH_MISSING` - Missing authentication
- `VALIDATION_ERROR` - Request validation error
- `NOT_FOUND` - Resource not found
- `RATE_LIMITED` - Rate limit exceeded
- `STORAGE_ERROR` - R2 storage error
- `DATABASE_ERROR` - D1 database error
- `CRYPTO_ERROR` - Cryptographic operation error
- `INTERNAL_ERROR` - Internal server error
- `CLIENT_ERROR` - Client-side error

## Privacy Considerations

All observability data adheres to PRIVACY-REDLINES.md:

- **No user IDs** in logs (use anonymized request IDs)
- **No emails or IP addresses** in any log output
- **No GPS coordinates** logged
- **Timestamps** are per-request only, not per-user
- **Error messages** are truncated to prevent PII leakage
- **Stack traces** are sanitized (function names and line numbers only)
- **Device info** is bucketed (flagship/mid_range/budget), not specific
- **OS version** is bucketed (android_12_plus/android_10_11/android_legacy)

## Future Enhancements

The observability system is designed for future export to external systems:

1. **DataDog/New Relic Integration** - Export metrics via API
2. **OpenTelemetry Support** - Standard tracing format
3. **Custom Dashboards** - Build monitoring dashboards
4. **Alerting** - Set up alerts on key metrics
5. **Anomaly Detection** - ML-based anomaly detection on metrics
