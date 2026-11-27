# Witness Testing & Observability Audit

**Date:** 2026-02-02
**Auditor:** Claude (Opus 4.5)
**Scope:** All decisions, features, processes, and workflows in the Witness project

---

## Table of Contents

1. [Current State](#1-current-state)
2. [Gap Analysis](#2-gap-analysis)
3. [Recommended Metrics & Success Criteria](#3-recommended-metrics--success-criteria)
4. [Testing Strategy](#4-testing-strategy)
5. [Observability Strategy](#5-observability-strategy)
6. [Privacy-Safe Data Collection Principles](#6-privacy-safe-data-collection-principles)
7. [Implementation Priority](#7-implementation-priority)

---

## 1. Current State

### 1.1 What Exists Today

#### Telemetry Infrastructure (Android App)

The validation app has a solid telemetry foundation in `witness-validation/app/`:

| Component | Location | What It Does |
|-----------|----------|--------------|
| `MetricsLogger` | `telemetry/MetricsLogger.kt` | JSONL logger for chunk metrics and session data |
| `ChunkMetrics` | `telemetry/ChunkMetrics.kt` | Per-chunk timing at each pipeline stage |
| `SessionMetrics` | `telemetry/SessionMetrics.kt` | Session-level summary statistics |
| `NetworkMonitor` | `telemetry/NetworkMonitor.kt` | Network type and signal strength tracking |
| `ResourceMonitor` | `telemetry/ResourceMonitor.kt` | Memory, CPU, battery tracking |

**Metrics currently captured:**

- Per-chunk: encoding time, muxing time, encryption time (with granular breakdown), upload time, total latency
- Per-session: P50/P95/P99 latency, total chunks produced/uploaded/failed, retries, peak memory, battery drain
- Context: network type, signal strength, device model, OS version

**Output format:** JSONL files written to device storage, analyzed offline via `tools/analyze.py`

#### Backend (Cloudflare Workers)

| Component | Location | What It Does |
|-----------|----------|--------------|
| `index.ts` | `backend/src/index.ts` | Main entry point, handles uploads, videos, shares |
| `auth.ts` | `backend/src/services/auth.ts` | Password hashing, JWT generation |

**Current logging:**
- Basic `console.error` for unhandled errors
- No structured logging
- No metrics collection
- No request tracing

#### Analysis Tools

| Tool | Location | Purpose |
|------|----------|---------|
| `analyze.py` | `tools/analyze.py` | Parses JSONL logs, generates performance reports |
| `verify.py` | `tools/verify.py` | Decrypt and verify video chunks |
| `export_logs.sh` | `tools/export_logs.sh` | Pull logs from device via ADB |

### 1.2 Success Criteria Defined (From README.md)

The validation prototype has explicit success criteria:

| Metric | Target | Status |
|--------|--------|--------|
| Chunk upload latency (good LTE) | < 2 seconds | **Measured** via JSONL logs |
| Graceful degradation (poor signal) | Queue, retry, don't crash | **Observable** via retry counts |
| Sustained recording | 5+ minutes without falling behind | **Testable** via manual protocol |

### 1.3 Testing Protocol Defined (From README.md)

| Test | Network | Duration | Target |
|------|---------|----------|--------|
| Baseline | WiFi | 30s | P95 < 1s |
| Primary | LTE | 30s | P95 < 2s |
| Sustained | LTE | 5min | P95 < 2s |
| Degraded | Weak LTE | 30s | Graceful |
| Interrupt | Toggle airplane | - | Recovery |

**Note:** These are manual tests. No automated test suite exists.

---

## 2. Gap Analysis

### 2.1 Decisions Without Measurable Success Criteria

Reviewed all 29 decisions in `docs/archive/DECISION-LOG.md` (superseded by `docs/specs/decisions-log.md` with 23 decisions D1-D23). The following lack explicit success criteria:

| Decision | Gap | How to Measure |
|----------|-----|----------------|
| **D1: App-only viewing** | No success metric defined | Measure: contact install rate, time from invite to first video view |
| **D2: Visual identity** | No way to measure "trust" or "anxiety reduction" | User research: trust surveys, completion rates, abandonment points |
| **D3: Recording primacy** | Assumes "fastest to record" is measurable | Measure: time from app launch to first frame captured |
| **D4: Key recovery** | "~82% coverage" is stated but not tracked | Measure: actual backup success rate, recovery success rate |
| **D5: Backup detection/nudge** | No metric for acknowledgment effectiveness | Track: users who acknowledge, later recovery failures |
| **D6: Sharing model** | "No decisions during crisis" is assumption | Measure: share actions during vs. after recording |
| **D8: Emergency trigger** | "3 seconds" chosen without data | A/B test: hold duration vs. false positive rate |
| **D9: Notification frequency** | "Prevents spam" assumed | Measure: contact app open frequency, missed emergency rate |
| **D10: Location default ON** | "Most users benefit" assumed | Track: location permission grant rate, later disable rate |
| **D11: Permission timing** | "Reduces rejection" assumed | Track: permission grant rate per approach |
| **D13: Delete protection** | "Prevents coercion" is untestable | Proxy: delete abandonment rate, support tickets |
| **D14: Record-on-launch** | "Critical for emergency" assumed | Measure: widget/shortcut usage vs. standard launch |
| **D19: Retroactive access** | No way to know if users understand it | User research: comprehension test |
| **D20: Emergency alert delivery** | No delivery confirmation tracking | Track: push delivery rate, SMS delivery rate, time to open |
| **D21: Max 3 contacts** | "Covers typical use case" assumed | Track: contact count distribution, upgrade-related behavior |
| **D22: No re-sharing** | "User controls distribution" assumed | User research: re-share request frequency |
| **D23: Backup verification** | Implementation exists but no success metric | Track: verification pass rate, false negative rate |
| **D24-D28: Anonymous inboxes** | Architectural decisions, no user-facing metrics | Track: sharing flow completion rate |

### 2.2 Features Without Observability

#### Recording Flow
| Feature | Current Observability | Gap |
|---------|----------------------|-----|
| Camera initialization | None | No time-to-first-frame metric |
| Recording start | Log event exists | Not aggregated or alerted on |
| Chunk encryption | Timing captured | No server-side correlation |
| Upload progress | Client-side only | No server-side acknowledgment tracking |
| Recording stop | Log event exists | No graceful vs. crash distinction |

#### Upload Flow
| Feature | Current Observability | Gap |
|---------|----------------------|-----|
| Upload success rate | Counted in client logs | No server-side view |
| Retry behavior | Counted | No root cause analysis (why retry?) |
| Network transitions | Detected | Not correlated with upload failures |
| Confirmation latency | Not tracked | Time from upload to server confirmation |

#### Playback (Viewer)
| Feature | Current Observability | Gap |
|---------|----------------------|-----|
| Video list load time | None | No metrics |
| Chunk download success | None | No metrics |
| Decryption success | None | No metrics |
| Playback errors | None | No metrics |
| Buffering events | None | No metrics |
| Playback completion | None | No metrics |

#### Backend
| Feature | Current Observability | Gap |
|---------|----------------------|-----|
| Request latency | None | No P50/P95/P99 tracking |
| Error rates | console.error only | Not structured, not alerted |
| Auth failures | None | No rate tracking |
| Storage operations | None | No R2 latency tracking |
| Database operations | None | No D1 latency tracking |

### 2.3 Automated Testing Coverage

| Layer | Current State | Gap |
|-------|---------------|-----|
| **Android Unit Tests** | **NONE** | No test files found |
| **Android Integration Tests** | **NONE** | No instrumented tests |
| **Backend Unit Tests** | **NONE** | No test files found |
| **Backend Integration Tests** | **NONE** | No test configuration |
| **E2E Tests** | **NONE** | No automated E2E framework |
| **Device Farm** | **NONE** | Manual testing only |

**Critical finding:** Zero automated tests exist in the codebase.

### 2.4 UX Questions Without Tracking

From `docs/ux-research/01-full-ux-design.md` Section 8.2:

| Question | Stated Success Metric | Current Tracking |
|----------|----------------------|------------------|
| Users understand "secured" status | >90% correct interpretation | **NONE** |
| Recording start in <3s | Mean <3s, no user >5s | **NONE** |
| Users trust encryption explanation | >4/5 trust rating | **NONE** |
| Users know evidence is safe after recording | >90% correct | **NONE** |
| Hold-to-stop intuitive | No abandonment increase | **NONE** |
| Share flow clarity | >95% success rate | **NONE** |
| Recovery without help | >80% success rate | **NONE** |

---

## 3. Recommended Metrics & Success Criteria

### 3.1 Recording Flow Metrics

| Metric | Definition | Target | Alert Threshold |
|--------|------------|--------|-----------------|
| `recording.time_to_first_frame_ms` | App launch to first camera frame | P95 < 1000ms | >1500ms |
| `recording.start_success_rate` | Successful start / attempts | >99% | <98% |
| `chunk.encryption_time_ms` | Time to encrypt a chunk | P95 < 50ms | >100ms |
| `chunk.total_latency_ms` | First frame to cloud confirmation | P95 < 2000ms | >3000ms |
| `chunk.upload_success_rate` | Successful uploads / attempts | >95% | <90% |
| `chunk.retry_rate` | Chunks requiring retry / total | <10% | >20% |
| `recording.crash_rate` | Recordings ending in crash / total | <0.1% | >1% |
| `recording.duration_median_sec` | Median recording duration | Informational | - |

### 3.2 Upload Flow Metrics

| Metric | Definition | Target | Alert Threshold |
|--------|------------|--------|-----------------|
| `upload.queue_depth` | Pending chunks waiting for upload | P95 < 5 | >10 |
| `upload.confirmation_latency_ms` | Upload start to server confirmation | P95 < 500ms | >1000ms |
| `upload.failure_permanent_rate` | Chunks failed after all retries / total | <1% | >5% |
| `upload.network_transition_failures` | Failures during WiFi/LTE switch | <5% of transitions | >10% |
| `upload.resume_success_rate` | Successful resume after app background | >95% | <90% |

### 3.3 Playback Metrics

| Metric | Definition | Target | Alert Threshold |
|--------|------------|--------|-----------------|
| `playback.time_to_first_frame_ms` | Tap play to first frame | P95 < 2000ms | >3000ms |
| `playback.buffering_ratio` | Time buffering / total playback time | <5% | >10% |
| `playback.completion_rate` | Videos played to end / started | >80% | <60% |
| `playback.error_rate` | Playback errors / attempts | <2% | >5% |
| `playback.decryption_failure_rate` | Decryption errors / chunks fetched | <0.1% | >1% |

### 3.4 Backend Metrics

| Metric | Definition | Target | Alert Threshold |
|--------|------------|--------|-----------------|
| `api.request_latency_ms` | Total request handling time | P95 < 200ms | >500ms |
| `api.error_rate_5xx` | 5xx responses / total | <0.1% | >1% |
| `api.error_rate_4xx` | 4xx responses / total | <5% | >10% |
| `auth.failure_rate` | Failed logins / attempts | <20% | >50% (brute force?) |
| `storage.r2_latency_ms` | R2 operation latency | P95 < 100ms | >200ms |
| `storage.d1_latency_ms` | D1 query latency | P95 < 50ms | >100ms |
| `upload.chunks_per_minute` | Throughput metric | Informational | - |

### 3.5 Emergency Alert Metrics

| Metric | Definition | Target | Alert Threshold |
|--------|------------|--------|-----------------|
| `alert.trigger_to_delivery_ms` | User trigger to contact notification | P95 < 10000ms | >30000ms |
| `alert.push_delivery_rate` | Push notifications delivered / sent | >90% | <80% |
| `alert.sms_delivery_rate` | SMS delivered / sent | >95% | <90% |
| `alert.contact_open_rate` | Contacts who opened alert / total | >50% within 1hr | <30% |
| `alert.false_positive_rate` | Accidental triggers / total | <5% | >10% |

### 3.6 Decision-Specific Success Criteria

| Decision | Success Criterion | How to Measure |
|----------|------------------|----------------|
| D1: App-only viewing | >80% of invited contacts install app within 7 days | Invite -> install event tracking |
| D3: Recording primacy | P95 time to recording < 2s from home screen | In-app timing |
| D4: Key recovery | >95% recovery success for users with backup enabled | Recovery attempts tracked |
| D5: Backup nudge | >90% of users with disabled backup acknowledge warning | Acknowledgment event |
| D8: Emergency trigger | <5% false positive rate on 3s hold | Trigger events by duration |
| D10: Location default | >80% location permission grant rate | Permission events |
| D23: Backup verification | >99% verification pass rate | Verification events |

---

## 4. Testing Strategy

### 4.1 Unit Testing (Immediate)

#### Android (Kotlin + JUnit5 + MockK)

| Component | Priority | Test Cases |
|-----------|----------|------------|
| `ChunkEncryptor` | **Critical** | Encrypt/decrypt roundtrip, nonce uniqueness, signature verification |
| `KeyManager` | **Critical** | Key generation, derivation, session ID determinism |
| `SecureKeyStorage` | **Critical** | Store/retrieve, keystore integration mock |
| `ChunkMetrics` | High | Builder correctness, JSON serialization |
| `SessionMetrics` | High | Percentile calculation, stats computation |
| `LocalBackupManager` | High | State transitions, cleanup logic |
| `UploadManager` | High | Queue behavior, retry logic, cancellation |
| `NetworkMonitor` | Medium | Network type detection, signal parsing |

#### Backend (TypeScript + Vitest)

| Component | Priority | Test Cases |
|-----------|----------|------------|
| `auth.service` | **Critical** | Password hash/verify, timing-safe comparison, JWT signing |
| `auth.routes` | **Critical** | Register, login, refresh, validation errors |
| `index` handlers | High | Chunk upload validation, video lifecycle, access control |
| `inbox.routes` | High | Inbox creation, push token registration |

### 4.2 Integration Testing (Alpha)

#### Android

| Flow | Test Description |
|------|-----------------|
| Camera -> Encoder | Camera2 provides frames, encoder produces H.264 |
| Encoder -> Muxer | MediaCodec output muxes to valid MP4 |
| Muxer -> Encryptor | MP4 chunks encrypt/decrypt correctly |
| Encryptor -> Upload | Encrypted chunks upload with correct metadata |
| Upload -> LocalBackup | Failed uploads retained locally, retried on reconnect |

#### Backend

| Flow | Test Description |
|------|-----------------|
| Auth flow | Register -> Login -> Access token -> Refresh token |
| Upload flow | Create video -> Upload chunks -> Mark complete |
| Share flow | Add contact -> Share video -> Contact accesses |
| Delete flow | Delete video -> Chunks removed from R2 -> DB cleaned |

### 4.3 End-to-End Testing (Beta)

| Scenario | Description | Automation |
|----------|-------------|------------|
| Happy path | Record -> Upload -> View in library | Espresso + Wiremock |
| Offline recording | Record offline -> Reconnect -> Uploads complete | Espresso + network control |
| Emergency alert | Trigger alert -> Contact receives notification | Full stack test |
| Recovery | Uninstall -> Reinstall -> Recover keys -> Access videos | Manual initially |
| Sharing | Record -> Share with contact -> Contact views | Full stack test |

### 4.4 Device Farm Roadmap (Post-Beta)

| Phase | Scope | Devices |
|-------|-------|---------|
| Manual alpha | Internal team | 3-5 personal devices |
| Beta | Wider testing | Firebase Test Lab (free tier) |
| Pre-launch | Compatibility | AWS Device Farm or Firebase Spark |
| Post-launch | Regression | Automated runs on each release |

**Recommended device matrix:**

| Category | Devices |
|----------|---------|
| Flagship | Pixel 8, Samsung S24 |
| Mid-range | Pixel 6a, Samsung A54 |
| Budget | Samsung A14, Moto G Power |
| Old Android | Pixel 4a (Android 12) |

---

## 5. Observability Strategy

### 5.1 Client-Side Telemetry

#### Data Points to Collect

```
// Session-level (once per recording)
session_start {
  session_id: string (derived from encryption key, not PII)
  device_class: enum (flagship/mid/budget)
  os_version: string
  app_version: string
  network_type: enum (wifi/lte/5g/unknown)
  audio_enabled: boolean
}

session_end {
  session_id: string
  duration_sec: int
  status: enum (complete/interrupted/crashed)
  chunks_produced: int
  chunks_uploaded: int
  chunks_failed: int
  retries: int
  latency_p50_ms: int
  latency_p95_ms: int
  battery_drain_pct: float
}

// Chunk-level (aggregated, not per-chunk)
chunk_batch {
  session_id: string
  batch_size: int
  avg_encoding_ms: int
  avg_encryption_ms: int
  avg_upload_ms: int
  failures: int
  retries: int
}

// Events (sparse)
event {
  type: enum (error/warning/milestone)
  category: string
  detail: string (no PII)
  session_id: string
}
```

#### Collection Method

1. **Local-first:** All telemetry writes to local JSONL (existing pattern)
2. **Batch upload:** On app background or every 5 minutes, batch upload to `/telemetry` endpoint
3. **Opt-in analytics:** User can disable telemetry in settings (data stays local only)
4. **No PII in telemetry:** Session ID is cryptographically derived, not traceable to user

### 5.2 Server-Side Observability

#### Cloudflare Workers Analytics

Cloudflare provides built-in analytics for Workers. Additionally:

```typescript
// Add to each request handler
const requestStart = Date.now();
// ... handle request ...
const latencyMs = Date.now() - requestStart;

// Log structured event
console.log(JSON.stringify({
  type: 'request',
  path: c.req.path,
  method: c.req.method,
  status: response.status,
  latency_ms: latencyMs,
  user_id_hash: hashUserId(userId), // SHA-256 truncated
}));
```

#### Alerting

| Condition | Action |
|-----------|--------|
| Error rate > 1% for 5 min | Slack alert |
| P95 latency > 500ms for 5 min | Slack alert |
| Upload success rate < 90% for 10 min | Slack alert |
| Zero uploads for 30 min (during active hours) | Slack alert |

### 5.3 Dashboards

#### Operational Dashboard (Grafana/Cloudflare Analytics)

| Panel | Metric |
|-------|--------|
| Upload throughput | Chunks/minute over time |
| Upload latency | P50/P95/P99 over time |
| Error rate | 4xx/5xx rates over time |
| Active sessions | Unique session IDs in last 15 min |
| Storage growth | R2 storage bytes over time |

#### Quality Dashboard

| Panel | Metric |
|-------|--------|
| Recording completion | Complete vs. interrupted vs. crashed |
| Upload success funnel | Produced -> Uploaded -> Confirmed |
| Latency distribution | Histogram of chunk latencies |
| Retry distribution | Histogram of retries per session |
| Device breakdown | Sessions by device class |

---

## 6. Privacy-Safe Data Collection Principles

### 6.1 What We CAN Collect (Safely)

| Data | Privacy Risk | Justification |
|------|--------------|---------------|
| **Session ID (derived from encryption key)** | Low | Cannot be traced to user; cryptographically random per-video |
| **Device class** (flagship/mid/budget) | Low | Bucketed, not identifying |
| **OS version** | Low | Millions share same version |
| **App version** | Low | Same for all users on version |
| **Network type** | Low | Not location, just wifi/lte |
| **Timing metrics** (encoding, upload, etc.) | Low | Performance data, not behavior |
| **Error types** | Low | Technical errors, no content |
| **Chunk counts** | Low | Aggregate numbers only |
| **Battery drain** | Low | Device resource usage |

### 6.2 What We MUST NOT Collect

| Data | Risk | Alternative |
|------|------|-------------|
| **User ID** | High | Use session ID (per-video, not per-user) |
| **Email** | High | Never in telemetry (auth system only) |
| **IP address** | Medium-High | Do not log; Cloudflare anonymizes |
| **GPS location** | High | Encrypted in video, never in telemetry |
| **Recording timestamps** | Medium | Only relative timing (within session) |
| **Contact info** | High | Never in telemetry |
| **Video content** | Critical | Encrypted; we can't access anyway |
| **Error messages with PII** | Medium | Sanitize all error messages |
| **Device identifiers** | High | No IMEI, Android ID, etc. |

### 6.3 Aggregation Strategy

**Principle:** Collect granular data locally, aggregate before upload.

| Local Data | Uploaded As |
|------------|-------------|
| Per-chunk latency (500 data points) | Percentiles (P50/P95/P99) + histogram buckets |
| Per-chunk retries | Total retries + max retries |
| Per-second resource usage | Peak memory, average CPU |
| Individual errors | Error types + counts (no stack traces) |

### 6.4 User Control

| Control | Implementation |
|---------|----------------|
| **Opt-out telemetry** | Settings toggle; disables upload, keeps local logs |
| **View collected data** | Export JSONL logs from app |
| **Delete telemetry** | Local logs purged; server telemetry not linked to user |
| **Transparency** | "What we collect" screen in settings |

### 6.5 Data Retention

| Data | Retention | Justification |
|------|-----------|---------------|
| Telemetry (aggregated) | 90 days | Long enough for trend analysis |
| Error logs | 30 days | Debugging window |
| Request logs | Do not store | Privacy by design |

---

## 7. Implementation Priority

### 7.1 Alpha Phase (Immediate - Next 2 Weeks)

**Goal:** Basic confidence in core functionality

| Task | Priority | Effort | Dependencies |
|------|----------|--------|--------------|
| **Add unit tests for ChunkEncryptor** | Critical | 2 days | None |
| **Add unit tests for auth.service** | Critical | 1 day | None |
| **Add structured logging to backend** | High | 1 day | None |
| **Track recording start success rate** | High | 0.5 day | None |
| **Track chunk upload success rate** | High | 0.5 day | None |
| **Define success criteria for D3, D4, D5** | High | Review | None |
| **Add error tracking (Sentry or equivalent)** | High | 1 day | None |

### 7.2 Beta Phase (Weeks 3-6)

**Goal:** User-facing quality and UX validation

| Task | Priority | Effort | Dependencies |
|------|----------|--------|--------------|
| **Add integration tests for recording flow** | High | 3 days | Unit tests |
| **Add integration tests for auth flow** | High | 2 days | Unit tests |
| **Implement telemetry upload to server** | High | 2 days | Backend logging |
| **Build operational dashboard** | Medium | 2 days | Telemetry |
| **Track UX success metrics (8.2)** | High | 3 days | Telemetry |
| **Add playback metrics** | Medium | 2 days | Viewer implemented |
| **Set up alerting** | Medium | 1 day | Dashboard |
| **Manual device testing (5 devices)** | Medium | Ongoing | None |

### 7.3 MVP Phase (Weeks 7-10)

**Goal:** Production readiness

| Task | Priority | Effort | Dependencies |
|------|----------|--------|--------------|
| **Add E2E test for happy path** | High | 3 days | Integration tests |
| **Add E2E test for offline recording** | High | 2 days | E2E framework |
| **Track emergency alert delivery** | High | 2 days | Feature implemented |
| **Track sharing flow completion** | High | 1 day | Feature implemented |
| **Implement "What We Collect" transparency** | Medium | 1 day | Telemetry finalized |
| **Firebase Test Lab integration** | Medium | 2 days | E2E tests |
| **Load testing backend** | Medium | 2 days | Staging environment |

### 7.4 Post-MVP (Ongoing)

| Task | Priority | Frequency |
|------|----------|-----------|
| Review telemetry for anomalies | High | Weekly |
| Add tests for new features | High | Per feature |
| Device farm regression runs | Medium | Per release |
| User research for UX metrics | Medium | Monthly |
| Security audit | High | Before public launch |
| Performance regression tracking | Medium | Per release |

---

## Summary of Critical Gaps

### Zero Test Coverage
The project has **zero automated tests**. This is the most critical gap. A single bug in encryption or upload could compromise the core value proposition.

**Immediate action:** Add unit tests for `ChunkEncryptor`, `KeyManager`, and `auth.service` before any further development.

### No Server-Side Observability
The backend has no structured logging, no metrics, no alerting. If uploads fail, we have no visibility.

**Immediate action:** Add structured logging with request latency and error tracking.

### UX Success Criteria Not Tracked
Section 8.2 of the UX design defines success metrics that are not being measured anywhere.

**Immediate action:** Instrument the app to track time-to-record and upload success rate.

### Decisions Without Validation
Many architectural decisions (D1, D4, D5, D8, etc.) have assumptions that aren't being tested.

**Immediate action:** Define measurable success criteria and add instrumentation to validate.

---

## Appendix: File References

| Document | Path |
|----------|------|
| Decision Log | `docs/archive/DECISION-LOG.md` (superseded by `docs/specs/decisions-log.md`) |
| UX Design | `C:\Users\the team\ClaudeProjects\witness-project\docs\ux-research\01-full-ux-design.md` |
| Technical Spec | `C:\Users\the team\ClaudeProjects\witness-project\technical-spec.md` |
| Security Architecture | `C:\Users\the team\ClaudeProjects\witness-project\SECURITY.md` |
| Validation README | `C:\Users\the team\ClaudeProjects\witness-project\witness-validation\README.md` |
| MetricsLogger | `C:\Users\the team\ClaudeProjects\witness-project\witness-validation\app\src\main\java\com\witness\validation\telemetry\MetricsLogger.kt` |
| ChunkMetrics | `C:\Users\the team\ClaudeProjects\witness-project\witness-validation\app\src\main\java\com\witness\validation\telemetry\ChunkMetrics.kt` |
| Backend index | `C:\Users\the team\ClaudeProjects\witness-project\witness-validation\backend\src\index.ts` |
| Analysis tool | `C:\Users\the team\ClaudeProjects\witness-project\witness-validation\tools\analyze.py` |

---

*Last updated: 2026-02-02*
