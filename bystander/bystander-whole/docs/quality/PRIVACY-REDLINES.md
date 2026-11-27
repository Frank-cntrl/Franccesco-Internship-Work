# Privacy Redlines: What We Cannot Collect

**Version:** 2.0
**Last updated:** 2026-02-02
**Status:** ACTIVE - All agents, all code, all telemetry MUST comply

---

## Purpose

This document defines **absolute constraints** on data collection, storage, and transmission. These are **redlines** - non-negotiable boundaries that protect user privacy and align with our mission.

**Who this is for:**
- Backend agents implementing APIs and storage
- Android agents implementing client features
- DevOps agents configuring infrastructure
- Security agents reviewing code
- Test agents defining test data
- Anyone writing code that touches user data

**The rule is simple:** If this document says "NEVER," there are no exceptions. If you think you need an exception, escalate to the user - do not implement.

---

## Section 1: Absolute Prohibitions

These are NEVER allowed. No exceptions. No "just this once." No "for debugging."

### 1.1 Data That Must NEVER Be Logged

| Data Type | Why It's Forbidden | What to Log Instead |
|-----------|-------------------|---------------------|
| Email addresses | Links activity to identity | `user_id` only (opaque UUID) |
| User IDs in telemetry | Creates behavioral profile | Aggregate counts only |
| IP addresses | Identifies location/ISP | Nothing, or daily-rotating hash for rate limiting only |
| Device identifiers (IMEI, IDFA, Android ID) | Persistent cross-app tracking | Device class bucket only |
| Phone numbers | Identifies user | Nothing |
| GPS coordinates | Tracks user location | Nothing (encrypted in video only) |
| Video/audio content | Core privacy promise | Size in bytes only |
| Encryption keys (any type) | Catastrophic security breach | `key_id` only (opaque reference) |
| Passwords or password hashes | Security breach | `auth_result: success/failure` only |
| Trusted contact relationships | Exposes social graph | `relationship_id` only |
| Recording timestamps with user context | Reveals when user recorded | Aggregate hour buckets only |
| File names or titles | May contain user info | `file_id` only |
| Stack traces with user data | Leaks PII in error reports | Sanitized traces (see Section 4) |

#### Violation Examples

```kotlin
// VIOLATION - logs email
logger.info("User logged in: ${user.email}")

// CORRECT
logger.info("User logged in: user_id=${user.id}")
```

```kotlin
// VIOLATION - logs location
logger.debug("Recording started at lat=${location.lat}, lon=${location.lon}")

// CORRECT
logger.debug("Recording started: recording_id=${recording.id}")
```

```typescript
// VIOLATION - logs IP address
console.log(`Request from ${request.headers.get('CF-Connecting-IP')}`);

// CORRECT
console.log(`Request received: method=${request.method}, path=${url.pathname}`);
```

### 1.2 Data That Must NEVER Be Stored Unencrypted

| Data Type | Required Protection | Storage Location |
|-----------|---------------------|------------------|
| Video content | AES-256-GCM (user-controlled key) | R2 (encrypted blobs) |
| Audio content | AES-256-GCM (user-controlled key) | R2 (encrypted blobs) |
| GPS coordinates | Encrypted inside video chunks | R2 |
| Recording timestamps | Encrypted inside video chunks | R2 |
| Email addresses | AES-256-GCM (server-side PII key) | D1 |
| Private keys | User-encrypted before storage | D1 (encrypted blob) |
| Trusted contact details | Reference by ID only; no names/emails exposed | D1 |
| User-generated titles/notes | Client-side encryption | R2 or D1 (encrypted) |

**The platform (Witness) must NEVER have the ability to decrypt video content.** This is architectural, not policy.

### 1.3 Data That Must NEVER Leave the Device

| Data Type | Why It Stays Local | Exception |
|-----------|-------------------|-----------|
| Device private key | Security foundation | NEVER - not even encrypted |
| Decrypted video content | E2E encryption model | Only to user's own display |
| Plaintext master content key | Security foundation | NEVER |
| Contact list | Privacy | Client-side only |
| Recording history (detailed) | Behavioral profiling | Aggregates only for sync status |
| User preferences | Privacy | Local storage only |
| Biometric data | Security | Keystore/Secure Enclave only |

---

## Section 2: PII Categories and Handling Rules

### 2.1 Category Definitions

#### Category A: User Identity (Highest Sensitivity)

| Data | Examples | Handling |
|------|----------|----------|
| Direct identifiers | Email, phone, name | Encrypt at rest, never log |
| Account credentials | Password hash, recovery codes | Encrypt at rest, never log |
| Biometric identifiers | Fingerprint hash, face ID | Device-only, never transmitted |

#### Category B: Device Identifiers

| Data | Examples | Handling |
|------|----------|----------|
| Persistent IDs | IMEI, Android ID, IDFA | NEVER collect |
| Semi-persistent IDs | App installation ID | Acceptable for crash grouping (not analytics) |
| Session IDs | Ephemeral tokens | OK if rotated frequently |

#### Category C: Location Data

| Data | Examples | Handling |
|------|----------|----------|
| Precise location | GPS coordinates | Encrypted in video metadata only |
| Approximate location | City, region | NEVER derive or store |
| Network location | WiFi SSID, cell tower | NEVER collect |
| IP-based location | Country/city from IP | NEVER log or store |

#### Category D: Content Data

| Data | Examples | Handling |
|------|----------|----------|
| Video/audio | Recording content | E2E encrypted, we cannot see |
| User-generated text | Titles, notes, descriptions | E2E encrypted |
| Thumbnails | Video previews | E2E encrypted or not generated |
| Metadata | Duration, resolution | E2E encrypted in chunk |

#### Category E: Behavioral Data

| Data | Examples | Handling |
|------|----------|----------|
| Usage patterns | Feature usage, session length | Aggregate only, no user attribution |
| Timing patterns | When app used, recording times | Aggregate hour buckets only |
| Action sequences | What user did in what order | NEVER collect |
| Social graph | Who shares with whom | Relationship IDs only, no mapping |

### 2.2 PII Decision Matrix

When deciding what to collect, use this matrix:

```
Can this data identify a specific user?
    |
    +-- YES --> Is it required for core functionality?
    |               |
    |               +-- YES --> Encrypt at rest, minimize retention
    |               |
    |               +-- NO --> DO NOT COLLECT
    |
    +-- NO --> Can it be combined with other data to identify a user?
                    |
                    +-- YES --> Treat as PII (encrypt, minimize)
                    |
                    +-- NO --> OK to collect (with aggregation)
```

---

## Section 3: Telemetry and Analytics Rules

### 3.1 What CAN Be Collected

Only aggregate, non-attributable metrics:

```yaml
# ALLOWED - aggregate metrics, no user link

recording_success_rate:
  type: percentage
  aggregation: all_users
  granularity: daily
  example: "94.2% of recordings completed successfully"
  user_attribution: false

chunk_upload_latency:
  type: percentiles
  buckets: [p50, p90, p99]
  aggregation: all_users
  example: "p50: 890ms, p90: 2100ms"
  user_attribution: false

error_distribution:
  type: histogram
  aggregation: all_users
  example: "NETWORK_TIMEOUT: 45%, DISK_FULL: 12%"
  user_attribution: false

device_class_distribution:
  type: histogram
  buckets: [flagship, mid_range, budget]
  aggregation: all_users
  user_attribution: false
```

### 3.2 What CANNOT Be Collected

```yaml
# FORBIDDEN - user-attributable metrics

user_recording_count:
  why_forbidden: "Links recording behavior to user identity"

user_feature_usage:
  why_forbidden: "Behavioral profiling"

user_session_duration:
  why_forbidden: "Engagement tracking"

user_error_history:
  why_forbidden: "Links errors to user identity"

user_upload_times:
  why_forbidden: "Reveals when user records"
```

### 3.3 Anonymization Requirements

If data must be collected at user level before aggregation:

1. **No persistent identifiers** - Use ephemeral session IDs only
2. **Client-side aggregation** - Aggregate before upload
3. **Differential privacy** - Add noise if population < 100
4. **Retention limit** - Delete raw data within 24 hours of aggregation

```kotlin
// CORRECT - client-side aggregation before upload
val dailyStats = DailyStats(
    recordingsStarted = localDb.countTodaysRecordings(), // Count, not list
    avgDuration = localDb.averageDuration(),             // Aggregate
    successRate = localDb.successRate()                  // Percentage
)
analytics.uploadAggregate(dailyStats)  // No user ID attached

// FORBIDDEN - uploading individual events
analytics.track("recording_started", mapOf(
    "user_id" to user.id,        // FORBIDDEN
    "timestamp" to timestamp,     // FORBIDDEN with user context
    "duration" to duration        // FORBIDDEN with user context
))
```

### 3.4 Session ID Requirements

Session IDs must be:
- Ephemeral (rotate at least daily)
- Not linkable across sessions
- Not derived from stable device identifiers

```kotlin
// CORRECT - ephemeral, derived from encryption key rotation
val sessionId = sha256(currentEncryptionKey + date).take(8)

// FORBIDDEN - persistent identifier
val sessionId = device.androidId  // Stable across sessions
val sessionId = installation.id   // Stable until reinstall
```

---

## Section 4: Error Handling Privacy

### 4.1 What Can Appear in Error Messages

| Allowed | Forbidden |
|---------|-----------|
| Error codes (`ERR_UPLOAD_FAILED`) | User email |
| Generic descriptions | User ID |
| Non-sensitive parameters (chunk_index) | IP address |
| Timestamp (without user context) | File names |
| Stack frame locations | User content |

### 4.2 Stack Trace Sanitization

Before logging or transmitting any stack trace:

```kotlin
// REQUIRED: Sanitize stack traces before logging
fun sanitizeStackTrace(trace: String): String {
    return trace
        // Remove file paths that might contain usernames
        .replace(Regex("/Users/[^/]+/"), "/Users/[REDACTED]/")
        .replace(Regex("/home/[^/]+/"), "/home/[REDACTED]/")
        .replace(Regex("C:\\\\Users\\\\[^\\\\]+\\\\"), "C:\\Users\\[REDACTED]\\")
        // Remove any email-like patterns
        .replace(Regex("[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}"), "[EMAIL_REDACTED]")
        // Remove any string that looks like a key
        .replace(Regex("[A-Za-z0-9+/]{32,}={0,2}"), "[KEY_REDACTED]")
        // Remove parameter values
        .replace(Regex("password=[^&\\s]+"), "password=[REDACTED]")
        .replace(Regex("token=[^&\\s]+"), "token=[REDACTED]")
        .replace(Regex("key=[^&\\s]+"), "key=[REDACTED]")
}
```

### 4.3 Error Logging Examples

```kotlin
// VIOLATION - includes user data
catch (e: UploadException) {
    logger.error("Upload failed for user ${user.email} at ${location}: ${e.message}")
}

// CORRECT - sanitized
catch (e: UploadException) {
    logger.error("Upload failed: chunk_id=${chunk.id}, error_code=${e.code}")
}
```

```typescript
// VIOLATION - exposes path with potential username
console.error(`File not found: ${filePath}`);

// CORRECT
console.error(`File not found: file_id=${fileId}`);
```

### 4.4 Crash Reporting Constraints

When sending crash reports to external services (if ever):

| Data | Allowed | Notes |
|------|---------|-------|
| Sanitized stack trace | Yes | After sanitization per 4.2 |
| Error code/type | Yes | Enum values only |
| Device class bucket | Yes | flagship/mid_range/budget |
| OS version bucket | Yes | android_12_plus, not "12.1.3" |
| App version | Yes | Semver only |
| User ID | NO | Never send |
| Session recording | NO | Never capture |
| Screenshots | NO | May contain content |
| Device ID | NO | Use ephemeral crash_instance_id |

---

## Section 5: Encryption Requirements

### 5.1 What Must Be E2E Encrypted (User-Controlled Keys)

These use keys that Witness (the platform) never has access to:

| Data | Algorithm | Key Source |
|------|-----------|------------|
| Video chunks | AES-256-GCM | Per-video key (user's master key hierarchy) |
| Audio content | AES-256-GCM | Same as video |
| GPS/location | AES-256-GCM | Encrypted inside chunk |
| Recording timestamps | AES-256-GCM | Encrypted inside chunk |
| User-generated metadata | AES-256-GCM | User's master key |

**The platform CANNOT see this data, by design, not by policy.**

### 5.2 What the Platform Encrypts (Server-Side Keys)

These use keys that Witness controls, for operational purposes:

| Data | Algorithm | Key Source |
|------|-----------|------------|
| Email addresses | AES-256-GCM | Server-side PII_ENCRYPTION_KEY |
| Email lookup hash | HMAC-SHA256 | Server-side EMAIL_LOOKUP_KEY |

**The platform CAN decrypt this data if compelled, but only these specific fields.**

### 5.3 What the Platform Can See (Plaintext)

Strictly limited to operational necessity:

| Data | Why Visible | Privacy Impact |
|------|-------------|----------------|
| User ID (UUID) | Foreign keys | Opaque, meaningless without email |
| Encrypted blob sizes | Storage limits | Low (no content info) |
| Upload timestamps | Retention policy | When, not what or who (without email) |
| Public keys | Enable encryption | Useless without private key |
| Subscription tier | Billing | Low sensitivity |
| API request timestamps | Abuse prevention | 30-day retention |

---

## Section 6: Third-Party Constraints

### 6.1 What Can Be Sent to Sentry/Error Tracking (If Used)

**Current status:** We do NOT use Sentry or external error tracking in MVP.

**If ever implemented:**

| Data | Allowed | Notes |
|------|---------|-------|
| Sanitized stack traces | Yes | Per Section 4.2 |
| Error codes | Yes | Enum values |
| Device class bucket | Yes | Not specific model |
| OS version bucket | Yes | Not specific version |
| App version | Yes | Semver |
| User ID | NO | NEVER |
| User email | NO | NEVER |
| Device ID | NO | NEVER |
| Screenshots | NO | NEVER |
| Session replay | NO | NEVER |
| Custom user data | NO | NEVER |

**Sentry configuration if used:**

```typescript
// REQUIRED Sentry configuration
Sentry.init({
  beforeSend(event) {
    // Strip all user context
    delete event.user;

    // Sanitize all stack frames
    if (event.exception?.values) {
      event.exception.values.forEach(exc => {
        exc.stacktrace?.frames?.forEach(frame => {
          frame.filename = sanitizePath(frame.filename);
          frame.abs_path = sanitizePath(frame.abs_path);
        });
      });
    }

    // Remove any breadcrumbs with user data
    event.breadcrumbs = event.breadcrumbs?.filter(
      b => !containsPII(b.message) && !containsPII(b.data)
    );

    return event;
  },
  // Never send user context
  autoSessionTracking: false,
  sendDefaultPii: false,
});
```

### 6.2 What Can Be Sent to Cloud Storage (R2)

| Data | Form | Notes |
|------|------|-------|
| Video chunks | Encrypted blobs | We cannot decrypt |
| Metadata | Encrypted inside blobs | We cannot see |
| Blob size | Plaintext | Operational necessity |
| Upload timestamp | Plaintext | Retention policy |
| Chunk sequence number | Plaintext | Reassembly |
| Content hash (signature) | Plaintext | Integrity verification |

**R2 access logging:** Cloudflare may log access. We do not access these logs except for active abuse investigation.

### 6.3 What Can Be Sent to Analytics (If Used)

**Current status:** We do NOT use external analytics in MVP.

**If ever implemented:**

| Data | Allowed | Notes |
|------|---------|-------|
| Aggregate metrics | Yes | Per Section 3.1 |
| Event counts | Yes | No user attribution |
| Error rates | Yes | Aggregate only |
| User ID | NO | NEVER |
| Device ID | NO | NEVER |
| IP address | NO | NEVER |
| Individual events with timestamps | NO | Enables profiling |

### 6.4 API Request/Response Privacy

| Direction | Data | Allowed | Notes |
|-----------|------|---------|-------|
| Request → Server | Auth token | Yes | Short-lived, opaque |
| Request → Server | User ID | Yes | In auth context only |
| Request → Server | Encrypted blobs | Yes | We can't read them |
| Response → Client | User's own data | Yes | Authenticated |
| Response → Client | Other users' data | NO | Never, except shared content |
| Logs | Request bodies | NO | May contain PII |
| Logs | Response bodies | NO | May contain PII |
| Logs | Request/response metadata | Yes | Method, status, timing |

---

## Section 7: Implementation Checklist

### 7.1 Before Adding Any Telemetry

- [ ] Can this data be linked to a specific user? → If yes, FORBIDDEN
- [ ] Does this reveal what the user recorded? → If yes, FORBIDDEN
- [ ] Does this reveal who the user communicates with? → If yes, FORBIDDEN
- [ ] Does this reveal when/where the user was? → If yes, FORBIDDEN (unless aggregated)
- [ ] Could an adversary with server access identify a user? → If yes, FORBIDDEN
- [ ] Could a subpoena for this data harm a user? → If yes, FORBIDDEN or aggregate-only

### 7.2 Before Adding Any Logging

- [ ] Does the log statement contain email, phone, or name? → Remove
- [ ] Does the log statement contain location data? → Remove
- [ ] Does the log statement contain user content? → Remove
- [ ] Does the log statement contain file paths? → Sanitize or remove
- [ ] Does the log statement contain key material? → Remove (use key_id)
- [ ] Does the log statement contain stack traces? → Sanitize per Section 4.2

### 7.3 Before Adding Any API Endpoint

- [ ] Does the endpoint expose other users' data? → Require proper authorization
- [ ] Does the response include more data than necessary? → Minimize
- [ ] Are request bodies logged? → Remove logging or sanitize
- [ ] Could this endpoint be used to enumerate users? → Add rate limiting
- [ ] Does this endpoint leak timing information? → Add constant-time responses for auth

### 7.4 Before Adding Any Database Field

- [ ] Is this PII? → Encrypt at rest
- [ ] Is this required for core functionality? → If no, don't add
- [ ] What's the retention period? → Document and implement cleanup
- [ ] Who can access this field? → Document and implement access control

---

## Section 8: Agent-Specific Guidance

### 8.1 Backend Agents (Cloudflare Workers)

**When implementing endpoints:**
- Never log request bodies or IP addresses
- Use parameterized queries (also for security, but prevents logging SQL with user data)
- Return minimal data in responses
- Use user_id, never email, in internal references

**When implementing storage:**
- D1: Encrypt PII fields (email) before storage
- R2: Only store encrypted blobs; metadata is plaintext but minimal
- Never store decryption keys alongside encrypted data

### 8.2 Android Agents

**When implementing recording:**
- Never log GPS coordinates, even for debugging
- Never log encryption keys, even partially
- Local files should be encrypted at rest

**When implementing telemetry:**
- Aggregate on device before upload
- No user ID or device ID in telemetry
- Session IDs must be ephemeral

**When implementing error handling:**
- Sanitize all stack traces
- Never include user data in crash reports
- Use error codes, not descriptive messages with user context

### 8.3 DevOps Agents

**When configuring infrastructure:**
- Disable request body logging
- Disable IP address logging at application layer
- Configure Cloudflare to NOT log to external services we control
- Set appropriate retention periods (30 days for operational logs)

**When setting up monitoring:**
- Alert on error rates, not individual errors
- Dashboard metrics must be aggregate
- No user ID or email in alert messages

### 8.4 Security Agents

**When reviewing code:**
- Check all log statements for PII
- Verify encryption is used for all PII storage
- Confirm keys are not logged, even in error cases
- Verify stack trace sanitization

**When reviewing architecture:**
- Confirm E2E encryption design is maintained
- Verify platform cannot access user content keys
- Check that new features don't create new PII exposure

---

## Section 9: Subpoena Resistance

### 9.1 Design Principle

**We cannot hand over data we don't have.**

This is architectural:
- Video content: E2E encrypted with user-controlled keys. We cannot decrypt.
- Location data: Encrypted inside video chunks. We cannot see.
- Social graph: We see relationship IDs, not who shares with whom.
- IP addresses: We don't log them.

### 9.2 What We Would Provide (If Subpoenaed)

| Data | Notes |
|------|-------|
| Email address (encrypted, we can decrypt) | Account identification |
| Account creation date | Plaintext |
| Subscription history | Plaintext |
| Storage used | Plaintext |
| Upload timestamps | When blobs arrived |
| Encrypted video blobs | **Useless without user's keys** |
| Device public keys | Useless without private key |

### 9.3 What We Cannot Provide

| Data | Why |
|------|-----|
| Video content | We don't have decryption keys |
| GPS/location | Encrypted inside blobs |
| Recording timestamps | Encrypted inside blobs |
| Who shares with whom | We only see relationship IDs |
| IP addresses | We don't log them |
| Usage patterns by user | We don't track by user |

---

## Section 10: Enforcement

### 10.1 Code Review Requirement

All PRs that add or modify:
- Logging statements
- Telemetry/analytics
- Database fields
- API responses
- Third-party integrations

**MUST explicitly confirm compliance with this document.**

### 10.2 Automated Checks (Future)

Lint rules to detect:
- Logging patterns containing common PII fields (email, phone, etc.)
- Direct device ID access (android_id, IMEI, etc.)
- IP address access in application code
- Key material in string operations

### 10.3 Violation Response

If a privacy violation is discovered:
1. Immediately remove the violating code
2. Audit logs/storage for any leaked data
3. Delete any leaked PII from logs/storage
4. Document the incident
5. Update this document if a new pattern was discovered

---

## Changelog

| Date | Change | Author |
|------|--------|--------|
| 2026-02-02 | v2.0: Major expansion - added error handling, third-party constraints, agent guidance, PII categories | Claude |
| 2026-02-02 | v1.0: Initial version | Claude |

---

*This document is a constraint, not a wishlist. When in doubt, don't collect.*

*Remember: Our users are recording encounters with authorities. Their privacy is not a feature - it's the foundation of their safety.*
