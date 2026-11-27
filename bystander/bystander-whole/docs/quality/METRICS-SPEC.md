# Metrics Specification

**Version:** 1.0
**Last updated:** 2026-02-02
**Philosophy:** Automate everything. User testing is last resort.

---

## Collection Principles

### Principle 1: Automate First

| Priority | Method | Use When |
|----------|--------|----------|
| 1 | Unit tests | Logic can be isolated |
| 2 | Integration tests | Components interact |
| 3 | E2E automated tests | User flows can be scripted |
| 4 | Synthetic monitoring | Production health checks |
| 5 | Aggregated telemetry | Need production behavior data |
| 6 | Dogfooding | Taste, workflow, edge cases |
| 7 | User testing | **Last resort** - comprehension, trust |

### Principle 2: Privacy by Design

All metrics must pass PRIVACY-REDLINES.md validation before implementation.

### Principle 3: Actionable Data Only

Don't collect data you won't act on. Every metric should have:
- A threshold that triggers action
- A clear owner responsible for response
- A documented remediation path

---

## Metrics Categories

### Category 1: Build-Time Metrics (CI/CD)

Collected automatically on every build. No production data.

```yaml
build_metrics:
  test_pass_rate:
    source: "CI test runner"
    target: "100%"
    action_on_failure: "Block merge"

  code_coverage:
    source: "Coverage tool (JaCoCo, Istanbul)"
    target: ">80% security-critical, >60% overall"
    action_on_failure: "Block merge if drops >5%"

  static_analysis:
    source: "Lint, security scanners"
    target: "Zero high-severity issues"
    action_on_failure: "Block merge"

  build_time:
    source: "CI timestamps"
    target: "<5 minutes"
    action_on_failure: "Investigate if >10 minutes"
```

### Category 2: Synthetic Monitoring (External Probes)

Automated checks against production. No user data.

```yaml
synthetic_metrics:
  api_health:
    method: "GET /health every 1 minute"
    source: "External monitor (Checkly, UptimeRobot)"
    target: ">99.9% success"
    action_on_failure: "Page on-call"

  api_latency:
    method: "Synthetic requests to key endpoints"
    source: "External monitor"
    target: "p99 < 500ms"
    action_on_failure: "Alert if >1000ms for 5 min"

  certificate_expiry:
    method: "TLS cert check"
    source: "External monitor"
    target: ">30 days until expiry"
    action_on_failure: "Alert at 14 days"

  storage_accessibility:
    method: "Upload test blob, retrieve, verify"
    source: "Scheduled job"
    target: "100% success"
    action_on_failure: "Page immediately"
```

### Category 3: Server-Side Metrics (Aggregated Only)

Collected at backend. Aggregated before storage.

```yaml
server_metrics:
  request_count:
    collection: "Count per endpoint per hour"
    aggregation: "Hourly totals, no user attribution"
    storage: "Time-series DB or Cloudflare Analytics"
    retention: "90 days"
    privacy: "No user IDs, no IPs logged"

  error_count:
    collection: "Count per error type per hour"
    aggregation: "Hourly totals by error code"
    storage: "Time-series + error tracking (Sentry)"
    retention: "30 days"
    privacy: "Sanitize stack traces, no user context"

  latency_distribution:
    collection: "Request duration"
    aggregation: "Percentiles (p50, p90, p99) per hour"
    storage: "Time-series"
    retention: "90 days"
    privacy: "Aggregated, no individual requests"

  storage_usage:
    collection: "Total bytes stored"
    aggregation: "Daily total across all users"
    storage: "Time-series"
    retention: "1 year"
    privacy: "Global aggregate only"
```

### Category 4: Client-Side Metrics (Uploaded Aggregates)

Collected on device. Aggregated locally. Uploaded as summaries.

```yaml
client_metrics:
  recording_stats:
    local_collection:
      - recordings_started (count)
      - recordings_completed (count)
      - recording_durations (for averaging)
      - recording_errors (by type)
    aggregation_period: "Daily"
    upload_format:
      date: "2026-02-02"
      recordings_started: 5
      recordings_completed: 4
      avg_duration_seconds: 45.2
      error_counts:
        CAMERA_INIT_FAILED: 1
    privacy: "No timestamps, no user ID, daily bucket only"

  upload_stats:
    local_collection:
      - chunks_created (count)
      - chunks_uploaded (count)
      - upload_latencies (for percentiles)
      - retry_counts (by outcome)
    aggregation_period: "Daily"
    upload_format:
      date: "2026-02-02"
      chunks_created: 150
      chunks_uploaded: 148
      latency_p50_ms: 890
      latency_p99_ms: 4500
      retries_succeeded: 3
      retries_failed: 2
    privacy: "Aggregated, no user ID"

  app_health:
    local_collection:
      - app_launches (count)
      - crashes (count, sanitized stack)
      - anr_events (count)
    aggregation_period: "Daily"
    upload_format:
      date: "2026-02-02"
      device_class: "mid_range"  # Bucketed, not specific
      os_bucket: "android_12_plus"
      launches: 3
      crashes: 0
      anrs: 0
    privacy: "Device class bucketed, no identifiers"
```

### Category 5: Error Tracking (Sanitized)

Detailed error info for debugging. Must be sanitized.

```yaml
error_tracking:
  tool: "Sentry or equivalent"

  what_to_capture:
    - error_type: "Enum of known errors"
    - stack_trace: "Function names + line numbers"
    - device_class: "Bucketed (flagship/mid/budget)"
    - os_bucket: "Bucketed (android_12_plus, etc)"
    - app_version: "Semantic version"

  what_NOT_to_capture:
    - user_id: "FORBIDDEN"
    - email: "FORBIDDEN"
    - device_id: "FORBIDDEN"
    - ip_address: "FORBIDDEN"
    - file_paths: "Strip or hash"
    - any_pii: "FORBIDDEN"

  sanitization_rules:
    - "Strip all path components except filename"
    - "Replace email patterns with [EMAIL]"
    - "Replace UUIDs with [UUID]"
    - "Replace numbers >6 digits with [NUMBER]"

  grouping:
    - "Group by error type + sanitized stack"
    - "Show count per group, not individual events"
```

---

## Implementation Plan

### Phase 1: Alpha (Immediate)

| Metric | Implementation | Effort |
|--------|----------------|--------|
| Unit test coverage | JaCoCo + CI gate | 2 days |
| API health synthetic | Checkly or UptimeRobot | 1 day |
| Server error logging | Structured logs in Workers | 1 day |
| Client crash tracking | Sentry with sanitization | 2 days |

### Phase 2: Beta

| Metric | Implementation | Effort |
|--------|----------------|--------|
| Client aggregated telemetry | Build + upload pipeline | 3 days |
| Server latency metrics | Cloudflare Analytics or custom | 1 day |
| Error grouping dashboard | Sentry dashboards | 1 day |
| Storage monitoring | R2 metrics + alerts | 1 day |

### Phase 3: MVP

| Metric | Implementation | Effort |
|--------|----------------|--------|
| Full telemetry pipeline | Client → Server → Dashboard | 5 days |
| Alerting automation | PagerDuty or equivalent | 2 days |
| Quarterly reporting | Automated summary generation | 2 days |

---

## Dashboard Requirements

### Operational Dashboard (Real-time)

```
┌─────────────────────────────────────────────────────────────┐
│ WITNESS OPERATIONAL HEALTH                                  │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  API Health: ● UP (99.97% last 24h)                        │
│  API Latency: p50=89ms p99=312ms                           │
│  Error Rate: 0.02%                                         │
│                                                             │
│  ─────────────────────────────────────────────────────     │
│                                                             │
│  Uploads: 12,450 chunks last hour                          │
│  Success Rate: 99.4%                                       │
│  Avg Latency: 920ms                                        │
│                                                             │
│  ─────────────────────────────────────────────────────     │
│                                                             │
│  Errors (last 24h):                                        │
│    NETWORK_TIMEOUT: 145                                    │
│    AUTH_EXPIRED: 23                                        │
│    STORAGE_FULL: 8                                         │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### Privacy Note on Dashboard

Dashboard shows ONLY:
- Aggregate counts
- Percentiles
- Error type distributions

Dashboard NEVER shows:
- Individual users
- Individual recordings
- User behavior patterns
- Geographic distribution (even aggregate)

---

## Alerting Rules

### Critical (Page Immediately)

| Condition | Action |
|-----------|--------|
| API down for 2 minutes | Page on-call |
| Error rate >5% for 5 minutes | Page on-call |
| Storage write failures | Page on-call |
| Zero uploads for 10 minutes (during business hours) | Page on-call |

### Warning (Notify, Don't Page)

| Condition | Action |
|-----------|--------|
| API latency p99 >1s for 10 minutes | Slack alert |
| Error rate >1% for 30 minutes | Slack alert |
| Client crash rate >1% | Slack alert |
| Test coverage drops >2% | Slack alert |

### Info (Log Only)

| Condition | Action |
|-----------|--------|
| New error type seen | Log for review |
| Unusual traffic pattern | Log for review |

---

## Audit Requirements

### Monthly Audit

- [ ] Review all metrics being collected
- [ ] Verify no PII in error logs
- [ ] Verify aggregation is working (no individual events stored)
- [ ] Review alert thresholds against actual data

### Quarterly Audit

- [ ] Full privacy compliance review
- [ ] Review metrics against SUCCESS-CRITERIA.yaml
- [ ] Identify metrics not being used → remove them
- [ ] Identify gaps in coverage → add metrics

---

## Anti-Patterns to Avoid

### DON'T: Collect Everything, Filter Later

```
// BAD
logEvent({
  userId: user.id,
  action: "recording_started",
  timestamp: Date.now(),
  location: gps.coords,
  deviceId: device.id
})
// Then try to anonymize in dashboard
```

### DO: Aggregate Before Collection

```
// GOOD
dailyStats.recordingsStarted++
// Upload only the count, never the event
```

### DON'T: Log First, Think About Privacy Later

Privacy must be designed in from the start. Every new metric proposal must include privacy analysis.

### DO: Start With What You Can't Collect

Read PRIVACY-REDLINES.md first. Design metrics around the constraints.

---

## Changelog

| Date | Change |
|------|--------|
| 2026-02-02 | Initial version |
