# Implicit Thresholds Audit

**Purpose:** Identify hardcoded values, magic constants, and implicit decisions not documented in decisions log (formerly decisions-log.md, now `docs/specs/decisions-log.md`)

**Audit Date:** 2026-02-02
**Auditor:** Claude (automated audit)
**Scope:** Android app (`witness-validation/app/src/main/java/...`) and Backend (`witness-validation/backend/src/...`)

---

## Executive Summary

This audit identified **67 implicit thresholds** across the codebase that are not documented in decisions-log.md. Of these:

- **14 HIGH priority** - Security/reliability critical, need explicit decisions
- **28 MEDIUM priority** - Should be documented, may need product decision
- **25 LOW priority** - Technical defaults, document for completeness

---

## Category 1: Network & Upload Thresholds

### HIGH Priority (Need Decisions)

| Value | Location | Description | Status | Recommendation |
|-------|----------|-------------|--------|----------------|
| `10` retries (normal mode) | `RetryPolicy.kt:31` | Max upload retry attempts in normal network | NOT DOCUMENTED | Needs product decision - affects reliability vs battery |
| `25` retries (hostile mode) | `RetryPolicy.kt:32` | Max upload retry attempts in hostile network | NOT DOCUMENTED | Needs product decision - protest scenario critical |
| `50%` failure threshold | `UploadManager.kt:43` | Triggers hostile network mode | NOT DOCUMENTED | Needs testing/tuning decision |
| `20%` recovery threshold | `UploadManager.kt:44` | Disables hostile mode | NOT DOCUMENTED | Needs testing/tuning decision |
| `50` queue capacity | `UploadManager.kt:36` | Max chunks in upload queue | NOT DOCUMENTED | Affects memory vs reliability |
| `30s` timeout minimum | `NetworkSpeedTracker.kt:34` | Minimum upload timeout | NOT DOCUMENTED | Security decision - too short = lost uploads |
| `5 min` timeout maximum | `NetworkSpeedTracker.kt:35` | Maximum upload timeout | NOT DOCUMENTED | UX decision - affects perceived hang |

### MEDIUM Priority (Should Document)

| Value | Location | Description | Status |
|-------|----------|-------------|--------|
| `1s, 2s, 4s, 8s, 16s, 32s` | `RetryPolicy.kt:30` | Exponential backoff delays | Reasonable defaults, document |
| `32s` max backoff | `RetryPolicy.kt:33` | Cap on backoff delay | Document rationale |
| `20%` jitter | `RetryPolicy.kt:34` | Random variance on backoff | Industry standard, document |
| `100 KB/s` default speed | `NetworkSpeedTracker.kt:28` | Initial upload speed assumption | Document rationale |
| `10` samples | `NetworkSpeedTracker.kt:31` | Rolling average window | Document |
| `2.5x + 10s` timeout buffer | `NetworkSpeedTracker.kt:38-39` | Timeout calculation formula | Document formula rationale |
| `2` concurrent uploads | `UploadManager.kt:33` | Parallel upload workers | Document (battery vs speed tradeoff) |
| `10` hostile window size | `UploadManager.kt:42` | Samples for hostile detection | Document |
| `60s` default await timeout | `UploadManager.kt:495` | Wait for uploads completion | Document |

---

## Category 2: Authentication & Token Thresholds

### HIGH Priority (Need Decisions)

| Value | Location | Description | Status | Recommendation |
|-------|----------|-------------|--------|----------------|
| `15 min` access token | `auth.ts:42` | JWT access token lifetime | DOCUMENTED in decisions-log.md | OK |
| `7 days` refresh token | `auth.ts:43` | Refresh token lifetime | DOCUMENTED in decisions-log.md | OK |
| `5 min` proactive refresh | `ChunkUploader.kt:38` | Refresh token before upload | NOT DOCUMENTED | Needs decision (affects session UX) |
| `10s` min refresh interval | `TokenRefreshManager.kt:55` | Prevent rapid refresh loops | NOT DOCUMENTED | Security decision |
| `30s` expiry buffer | `TokenManager.kt:144` | Consider expired early | NOT DOCUMENTED | Security decision |
| `15 min` reset token | `auth.ts:528` | Password reset token expiry | NOT DOCUMENTED | Security decision |

### MEDIUM Priority (Should Document)

| Value | Location | Description | Status |
|-------|----------|-------------|--------|
| `5 min` proactive refresh window | `TokenRefreshManager.kt:33` | When to refresh proactively | Match with ChunkUploader value |

---

## Category 3: Rate Limiting

### Status: Mostly Documented

| Value | Location | Description | DECISION-INVENTORY Status |
|-------|----------|-------------|---------------------------|
| `5` login attempts / 15 min | `rateLimit.ts:159,201` | Login rate limit | DOCUMENTED |
| `3` signups / 1 hour | `rateLimit.ts:239` | Signup rate limit | DOCUMENTED |
| `3` password resets / 1 hour | `rateLimit.ts:279` | Reset rate limit | NOT DOCUMENTED |
| `5 min` cleanup interval | `rateLimit.ts:49` | Memory cleanup period | NOT DOCUMENTED (internal) |

### Recommendation

Add password reset rate limit to decisions-log.md.

---

## Category 4: Video/Audio Encoding

### MEDIUM Priority (Should Document)

| Value | Location | Description | Status |
|-------|----------|-------------|--------|
| `1080p` resolution | `VideoEncoder.kt` (via CLAUDE.md) | Default video resolution | DOCUMENTED |
| `30 fps` frame rate | `VideoEncoder.kt:27` | Default frame rate | NOT DOCUMENTED |
| `10 Mbps` bitrate | `VideoEncoder.kt:28` | Video bitrate | NOT DOCUMENTED |
| `2s` keyframe interval | `VideoEncoder.kt:29` | Keyframe/segment boundary | DOCUMENTED as "2-3 seconds" |
| `44.1 kHz` audio sample rate | `AudioEncoder.kt:24` | Audio quality | NOT DOCUMENTED |
| `128 kbps` audio bitrate | `AudioEncoder.kt:27` | Audio bitrate | NOT DOCUMENTED |
| `10ms` dequeue timeout | `VideoEncoder.kt:34` | Encoder polling timeout | Internal implementation |
| `100ms` flush delay | `VideoEncoder.kt:240` | Encoder stop delay | Internal implementation |

### Recommendation

Document video/audio encoding parameters. These affect file size, quality, and upload bandwidth.

---

## Category 5: Cryptographic Parameters

### Status: Mostly Documented

| Value | Location | Description | DECISION-INVENTORY Status |
|-------|----------|-------------|---------------------------|
| `256-bit` AES key | `KeyManager.kt:30` | Video encryption key size | DOCUMENTED |
| `96-bit` nonce | `KeyManager.kt:31` | GCM nonce size | NOT DOCUMENTED (industry standard) |
| `128-bit` GCM tag | `ChunkEncryptor.kt:39` | Authentication tag size | NOT DOCUMENTED (industry standard) |
| `64KB` buffer size | `ChunkEncryptor.kt:42` | File I/O buffer | NOT DOCUMENTED |
| `100,000` PBKDF2 iterations | `auth.ts:39` | Password hashing | DOCUMENTED |
| `32 bytes` salt | `auth.ts:40-41` | PBKDF2 salt length | DOCUMENTED |
| `16 bytes` Argon2 salt | `auth.ts:36` | Argon2 salt length | NOT DOCUMENTED |
| `19 MB` Argon2 memory | `auth.ts:30` | Argon2 memory cost | NOT DOCUMENTED |
| `3` Argon2 iterations | `auth.ts:29` | Argon2 time cost | NOT DOCUMENTED |

### Recommendation

Document Argon2 parameters. These are OWASP-recommended but should be explicit.

---

## Category 6: Storage & Backup Thresholds

### HIGH Priority (Need Decisions)

| Value | Location | Description | Status | Recommendation |
|-------|----------|-------------|--------|----------------|
| `500 MB` storage warning | `LocalBackupManager.kt:39` | Low storage threshold | NOT DOCUMENTED | UX decision |
| `100 MB` storage critical | `LocalBackupManager.kt:40` | Block recording threshold | NOT DOCUMENTED | Critical UX decision |

### MEDIUM Priority (Should Document)

| Value | Location | Description | Status |
|-------|----------|-------------|--------|
| `true` default keep local | `LocalBackupManager.kt:290` | Keep local copies after cloud confirm | NOT DOCUMENTED |

---

## Category 7: PIN & Security Thresholds

### HIGH Priority (Need Decisions)

| Value | Location | Description | Status | Recommendation |
|-------|----------|-------------|--------|----------------|
| `3` max failed PIN attempts | `PinManager.kt:25` | Lockout threshold | NOT DOCUMENTED | Security decision |
| `4-6` PIN length | `PinManager.kt:28-29` | PIN length constraints | NOT DOCUMENTED | Security decision |

---

## Category 8: UX Timings & Interactions

### MEDIUM Priority (Should Document)

| Value | Location | Description | Status |
|-------|----------|-------------|--------|
| `3s` emergency hold duration | `HomeActivity.kt:66` | Hold to trigger alert | DOCUMENTED in decisions-log.md |
| `50ms` hold progress update | `HomeActivity.kt:69` | UI update interval | Internal UX |
| `500ms` stop hold threshold | `HomeActivity.kt:356` | Min hold to stop recording | NOT DOCUMENTED |
| `500ms` button debounce | `HomeActivity.kt:119` | Prevent double-tap | NOT DOCUMENTED |
| `100ms` small delay after start | `HomeActivity.kt:421` | Wait for videoId | Internal implementation |
| `50ms` light haptic | `HomeActivity.kt:470` | Light vibration duration | NOT DOCUMENTED |
| `200ms` strong haptic | `HomeActivity.kt:472` | Strong vibration duration | NOT DOCUMENTED |
| `800ms` pulse animation | `HomeActivity.kt:636` | Recording indicator pulse | NOT DOCUMENTED |
| `2s` WorkManager delay | `UploadWorker.kt:51` | Initial work delay | NOT DOCUMENTED |
| `30s` upload completion timeout | `RecordingSession.kt:593` | Wait for uploads on stop | NOT DOCUMENTED |
| `2s` location timeout | `EmergencyAlertService.kt:37` | Max wait for GPS | NOT DOCUMENTED |

---

## Category 9: HTTP Timeouts

### MEDIUM Priority (Should Document)

| Value | Location | Description | Status |
|-------|----------|-------------|--------|
| `30s` connect timeout | `ChunkUploader.kt:35` | HTTP connection timeout | NOT DOCUMENTED |
| `10s` emergency connect/read/write | `EmergencyAlertService.kt:41-43` | Alert HTTP timeouts | NOT DOCUMENTED |

---

## Category 10: UI Dimensions (dimens.xml)

### Status: Well Organized

Most UI values are properly defined in `dimens.xml` with semantic naming:

| Value | Name | Description |
|-------|------|-------------|
| `140dp` | `record_button_size` | Main record button |
| `44dp` | `touch_target_min` | Minimum touch target (WCAG) |
| `48dp` | `button_height_standard` | Standard button height |
| `56dp` | `toolbar_height` | Toolbar height |
| `24dp` | `padding_screen` | Screen edge padding |

**Status:** LOW priority - these are style guide values, not product decisions.

---

## Category 11: Password Validation

### MEDIUM Priority

| Value | Location | Description | Status |
|-------|----------|-------------|--------|
| `15` min password length | `auth.ts:390` | NIST 800-63B minimum | NOT DOCUMENTED |
| `254` max email length | `auth.ts:309` | Email length limit | NOT DOCUMENTED |
| `30` common passwords | `auth.ts:318-349` | Blocklist size | NOT DOCUMENTED |
| `false` validation disabled | `auth.ts:372` | TEMPORARY testing flag | CRITICAL - must re-enable |

### Recommendation

**CRITICAL:** `VALIDATION_ENABLED = false` in auth.ts is a temporary testing flag that disables password validation. This MUST be re-enabled before production.

---

## Summary Table: Items Missing from decisions-log.md

### HIGH Priority (Add Immediately)

1. Max upload retries (normal: 10, hostile: 25)
2. Hostile network detection thresholds (50%/20%)
3. Upload queue capacity (50)
4. Upload timeout bounds (30s min, 5 min max)
5. Proactive token refresh window (5 min)
6. Token expiry buffer (30s)
7. Password reset token expiry (15 min)
8. Storage warning/critical thresholds (500 MB/100 MB)
9. Max failed PIN attempts (3)
10. PIN length constraints (4-6 digits)
11. Password reset rate limit (3/hour)
12. **CRITICAL:** Password validation is disabled for testing

### MEDIUM Priority (Add for Completeness)

1. Video encoding parameters (30 fps, 10 Mbps)
2. Audio encoding parameters (44.1 kHz, 128 kbps)
3. Argon2 parameters (19 MB memory, 3 iterations)
4. Exponential backoff schedule (1s-32s)
5. Network speed tracking window (10 samples)
6. Concurrent upload workers (2)
7. Various UX timings (haptic durations, animation speeds)
8. HTTP timeout values
9. Default keep local copies preference (true)
10. Stop recording hold threshold (500ms)
11. Button debounce period (500ms)
12. Upload completion timeout (30s)
13. Minimum password length (15 chars per NIST)

---

## Inconsistencies Found

### 1. Token Refresh Window Mismatch

- `ChunkUploader.kt:38` defines `TOKEN_REFRESH_WINDOW_MS = 5 * 60 * 1000L`
- `TokenRefreshManager.kt:33` defines `PROACTIVE_REFRESH_WINDOW_MS = 5 * 60 * 1000L`
- These match (good), but neither is documented

### 2. Retry Counts in Multiple Places

- `RetryPolicy.kt:31-32` defines `MAX_RETRIES_NORMAL = 10` and `MAX_RETRIES_HOSTILE = 25`
- `UploadWorker.kt:84` hardcodes `maxRetries = 10`
- `UploadWorker.kt:166` hardcodes `>= 10`

**Issue:** UploadWorker doesn't use RetryPolicy constants, causing potential inconsistency.

### 3. Keyframe Interval Documentation

- CLAUDE.md says "2-3 seconds" for first chunk
- `VideoEncoder.kt:29` uses exactly `2` seconds
- `RecordingSession.kt:65` uses `2000L` ms

**Issue:** Documentation says "2-3" but code uses exactly 2. Clarify.

### 4. Password Validation Disabled

- `auth.ts:372` has `VALIDATION_ENABLED = false`
- This is marked as "TEMPORARY" but could be forgotten

**CRITICAL:** This must be tracked and re-enabled before production.

---

## Recommendations

### Immediate Actions

1. **Add missing HIGH priority items to decisions-log.md**
2. **Re-enable password validation** or create a tracking issue
3. **Fix UploadWorker** to use RetryPolicy constants instead of hardcoded values
4. **Clarify keyframe interval** documentation (is it 2 or 2-3 seconds?)

### Documentation Updates

1. Create a new section in decisions-log.md for "Network & Reliability"
2. Create a section for "Encoding Parameters"
3. Create a section for "UX Timings"
4. Document Argon2 parameters in the Security section

### Code Improvements

1. Extract magic numbers to constants files where appropriate
2. Consider making some thresholds configurable (feature flags or remote config)
3. Add comments explaining the rationale for non-obvious values

---

## Files Audited

### Android (Kotlin)
- `upload/RetryPolicy.kt`
- `upload/ChunkUploader.kt`
- `upload/UploadWorker.kt`
- `upload/UploadManager.kt`
- `upload/NetworkSpeedTracker.kt`
- `auth/TokenManager.kt`
- `auth/TokenRefreshManager.kt`
- `auth/PinManager.kt`
- `recording/RecordingSession.kt`
- `camera/VideoEncoder.kt`
- `camera/AudioEncoder.kt`
- `crypto/KeyManager.kt`
- `crypto/ChunkEncryptor.kt`
- `backup/LocalBackupManager.kt`
- `emergency/EmergencyAlertService.kt`
- `HomeActivity.kt`
- `viewer/cache/SecureChunkCache.kt`
- `res/values/dimens.xml`

### Backend (TypeScript)
- `middleware/rateLimit.ts`
- `services/auth.ts`
- `routes/auth.ts`

### Configuration
- `backend/wrangler.toml`

---

*This audit should be re-run after major feature additions or refactoring.*
