# Backend Metadata Privacy Audit

**Version:** 1.0.0
**Audit Date:** 2026-02-03
**Auditor:** Claude (Task #139)
**Status:** COMPLETE

---

## Executive Summary

This audit examines what metadata the Witness backend stores, logs, and exposes that could potentially identify users or their activity patterns. The audit follows the principle: **"If we don't have it, we can't hand it over."**

### Overall Assessment: GOOD

The backend demonstrates strong privacy-by-design principles:
- Email is the only direct PII stored (required for account authentication)
- Social graph is protected via anonymous inbox system
- IPs are used transiently for rate limiting but NOT logged to persistent storage
- Video content is E2E encrypted (we cannot decrypt)
- Logging includes email sanitization

### Issues Found: 3 (Minor)

| Issue | Severity | Status |
|-------|----------|--------|
| Push token logged in console.log | Low | Fixed in this PR |
| User ID logged with actions (acceptable but documented) | Info | Documented |
| Timestamp patterns could reveal activity windows | Low | Documented |

---

## Section 1: D1 Schema Audit

### 1.1 PII Stored in Database

| Table | Field | PII Type | Necessity | Recommendation |
|-------|-------|----------|-----------|----------------|
| `users` | `email` | **Direct identifier** | REQUIRED for auth | Encrypt at rest (future) |
| `users` | `id` | Pseudonymous | REQUIRED | Acceptable as-is |
| `users` | `created_at` | Temporal | REQUIRED | Acceptable as-is |
| `users` | `updated_at` | Temporal | REQUIRED | Acceptable as-is |

**Verdict:** Email is the only direct PII. This is the minimum required for account-based authentication.

### 1.2 Metadata That Could Correlate Users to Videos

| Table | Field | Correlation Risk | Mitigation |
|-------|-------|-----------------|------------|
| `videos` | `user_id` | Links user to their videos | Required for ownership; user_id is opaque UUID |
| `videos` | `created_at` | Reveals when recording started | Acceptable for retention policy |
| `videos` | `completed_at` | Reveals when recording ended | Acceptable for retention policy |
| `chunks` | `uploaded_at` | Reveals upload timing | Acceptable for debugging |
| `chunks` | `size_bytes` | Reveals recording characteristics | Low risk; aggregated metadata |

**Verdict:** The user-to-video correlation exists by design (users need to access their own videos). The timestamps are operational necessities but could theoretically reveal activity patterns. This is acceptable given the E2E encryption model.

### 1.3 Social Graph Protection (Anonymous Inbox System)

The schema audit confirms the anonymous inbox system is properly implemented:

**What we store:**
- `inboxes.id` - Random UUID (we don't know who owns it)
- ~~`inboxes.push_token`~~ — **REMOVED from main backend.** Push tokens will be stored in a separate notification relay service at beta to prevent social graph exposure under subpoena
- `video_inbox` - Links videos to inboxes (not to users)
- `inbox_downloads` - Tracks which inbox downloaded (not who)
- `contact_backups.encrypted_blob` - Encrypted, we cannot read

**What we DON'T store:**
- Contact names
- Contact email addresses
- Contact phone numbers
- User-to-contact relationships
- Who owns which inbox

**Under subpoena, we can reveal:**
- Alice has an account
- Alice uploaded N videos on dates X, Y, Z
- Videos were shared to inboxes X, Y, Z (random UUIDs)

**We CANNOT reveal:**
- Alice shared with Bob, Carol, Dave
- Who owns inbox X, Y, Z
- Contact names or real identities

### 1.4 Fields That Could Be Removed

| Table | Field | Current Use | Remove? |
|-------|-------|-------------|---------|
| `users.email_verified` | Email verification status | Keep - may be needed for future email features |
| `inboxes.last_checked_at` | Tracks polling | Keep - useful for stale inbox cleanup |
| `recovery_tokens` | Password reset | Keep - security feature |

**Verdict:** No unnecessary fields identified. The schema is appropriately minimal.

---

## Section 2: Worker Logging Audit

### 2.1 Logging Implementation Review

**Location:** `src/observability/index.ts`

The logging system includes built-in sanitization:

```typescript
// Lines 138-172: sanitizeData function
private sanitizeData(data: Record<string, unknown>): Record<string, unknown> {
  // Skip sensitive fields
  if (['password', 'token', 'secret', 'key', 'authorization'].some(s =>
    key.toLowerCase().includes(s)
  )) {
    sanitized[key] = '[REDACTED]';
  }

  // Sanitize email-like values
  if (typeof value === 'string' && value.includes('@')) {
    sanitized[key] = value.replace(
      /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
      '[EMAIL]'
    );
  }
}
```

**Verdict:** Good - emails are sanitized, passwords/tokens/keys are redacted.

### 2.2 IP Address Logging

**Audit Result: IPs are NOT logged to persistent storage**

IPs are used in two places:

1. **Rate limiting (in-memory only):**
   ```typescript
   // src/middleware/rateLimit.ts
   function getClientIP(c: Context): string {
     const cfIP = c.req.raw.headers.get('cf-connecting-ip');
     // ... returns IP for rate limiting key
   }
   ```
   - IPs are hashed before use as rate limit keys
   - Stored in ephemeral in-memory Map, not persisted
   - Expires after rate limit window (15-60 minutes)

2. **Inbox creation rate limiting:**
   ```typescript
   // src/routes/inbox.ts
   async function hashIp(ip: string): Promise<string> {
     const data = new TextEncoder().encode(ip);
     const hashBuffer = await crypto.subtle.digest('SHA-256', data);
     // Returns truncated SHA-256 hash, not raw IP
   }
   ```
   - IP is hashed before use
   - Hash is truncated to 32 chars
   - Stored in ephemeral in-memory Map

**Verdict:** Good - IPs are never logged or persisted. Rate limiting uses hashed IPs in ephemeral memory only.

### 2.3 User ID Logging

User IDs ARE logged with actions:

```typescript
// src/observability/index.ts - event loggers
authSignup: (logger: Logger, userId: string, hasPublicKey: boolean) => {
  logger.info('auth.signup', { userId, hasPublicKey });
}

authLogin: (logger: Logger, userId: string, success: boolean) => {
  logger.info('auth.login', { userId, success });
}

videoCreate: (logger: Logger, videoId: string, userId: string) => {
  logger.info('video.create', { videoId, userId });
}
```

**Assessment:** This is acceptable because:
1. User IDs are opaque UUIDs, not email addresses
2. Correlating UUID to email requires database access
3. This logging is necessary for debugging and abuse detection
4. Cloudflare Workers logs have limited retention (7 days by default)

**Recommendation:** Document this as intentional. Consider making user ID logging configurable for paranoid users.

### 2.4 Console.log/Console.error Audit

Found console statements outside the structured logger:

| File | Line | Issue | Severity |
|------|------|-------|----------|
| `notifications.ts:98` | `console.log('Emergency push notification...')` | Logs push_token | **Low - should fix** |
| `notifications.ts:118` | `console.error('Failed to send push...')` | Generic error only | OK |
| `auth.ts:176` | `console.error('Argon2id verification failed')` | Generic error only | OK |
| `signature.ts:39-47` | `console.error('Invalid hash/sig/key length')` | Length only, no content | OK |
| `signature.ts:74` | `console.error('Ed25519 verification failed')` | Generic error only | OK |
| `auth.ts:38` | `console.error('JWT_SECRET not configured')` | Config error only | OK |
| `index.ts:524` | `console.error('Failed to share...')` | Logs inbox_id + error | OK (inbox_id is public) |

**Issue Requiring Fix:**
```typescript
// notifications.ts:98-111
console.log('Emergency push notification (NOT SENT - FCM not configured):', {
  to: pushToken,  // <-- SENSITIVE: Should not log push tokens
  notification: { ... },
  data: { ... }
});
```

Push tokens are device identifiers and should not be logged.

---

## Section 3: Request/Response Data Audit

### 3.1 API Responses - What Metadata is Returned?

| Endpoint | Response Fields | PII Exposure | Assessment |
|----------|----------------|--------------|------------|
| `POST /auth/signup` | user_id, tokens | No email in response | Good |
| `POST /auth/login` | user_id, tokens, master_key_salt, public_key, encrypted_private_key | No email in response | Good |
| `GET /videos` | video list with IDs, timestamps | No email | Good |
| `GET /videos/:id` | video metadata, chunks | includes is_owner flag only | Good |
| `GET /inboxes/:id/videos` | video list, wrapped_keys | No user identity | Good |
| `POST /emergency/alert` | inbox_ids notified | No contact names/emails | Good |

**Verdict:** API responses do not expose email addresses. User identity is referenced only by opaque UUID.

### 3.2 Timing Patterns

**Potential correlation risk:**
- `videos.created_at` - when recording started
- `videos.completed_at` - when recording ended
- `chunks.uploaded_at` - upload timing

An adversary with database access could potentially:
1. Correlate user activity patterns (e.g., "user X typically records around 6pm")
2. Match recording times to public events

**Mitigation:** This is inherent to any timestamped system. The timestamps are necessary for:
- Retention policy enforcement
- Debugging upload issues
- User's own video listing

**Recommendation:** Accept this risk. Removing timestamps would significantly degrade functionality.

---

## Section 4: What Cloudflare May Log (Outside Our Control)

Cloudflare Workers automatically log certain data that we cannot disable:

| Data | Logged By Cloudflare | Our Control |
|------|---------------------|-------------|
| IP addresses | Yes (access logs) | Cannot disable |
| Request paths | Yes | Cannot disable |
| Response codes | Yes | Cannot disable |
| Request timing | Yes | Cannot disable |
| CF-Ray ID | Yes | Cannot disable |
| User-Agent | Yes | Cannot disable |

**Cloudflare's data handling:**
- Default log retention: 7 days
- Enterprise can configure Logpush to external storage
- We do NOT use Logpush (logs stay in Cloudflare only)

**What this means for subpoenas:**
- Cloudflare could be subpoenaed separately
- They would have IP addresses for the past 7 days
- This is outside our control but standard for any cloud service

**Recommendation:** Document this limitation in privacy policy. Consider:
- Advising sensitive users to use VPN/Tor
- Moving to self-hosted infrastructure for maximum privacy (future)

---

## Section 5: Summary Tables

### 5.1 What We Store (And Why)

| Data | Why We Store It | Can We Avoid It? |
|------|-----------------|------------------|
| Email address | Account authentication, password recovery | No - required for auth |
| User ID (UUID) | Database relationships | No - required |
| Video IDs | Storage organization | No - required |
| Upload timestamps | Retention policy, debugging | Could theoretically use fuzzy timestamps |
| Chunk metadata | Resume uploads, integrity | No - required |
| Inbox IDs | Anonymous video sharing | No - core feature |
| ~~Push tokens~~ | ~~Emergency notifications~~ | **REMOVED from main backend.** Push tokens stored in separate notification relay service at beta (not in main DB) |

### 5.2 What We DON'T Store (By Design)

| Data | Why We Don't Store It |
|------|----------------------|
| IP addresses (persistent) | Cannot be subpoenaed |
| Contact names/emails | Social graph protection |
| User-to-inbox mapping | Social graph protection |
| Decrypted video content | E2E encryption |
| GPS coordinates (decrypted) | Encrypted in video |
| Recording metadata (decrypted) | Encrypted in video |
| Device identifiers | No tracking |
| Usage analytics by user | No behavioral profiling |

### 5.3 What Cloudflare May Log (Outside Our Control)

| Data | Retention | Mitigation |
|------|-----------|------------|
| IP addresses | 7 days | Users can use VPN/Tor |
| Request paths | 7 days | Paths contain UUIDs, not emails |
| Timing data | 7 days | Unavoidable |

---

## Section 6: Fixes Applied

### 6.1 Push Token Logging Removed

**File:** `src/services/notifications.ts`

**Before:**
```typescript
console.log('Emergency push notification (NOT SENT - FCM not configured):', {
  to: pushToken,
  notification: { ... },
  data: { ... }
});
```

**After:**
```typescript
console.log('Emergency push notification queued (FCM not configured)', {
  video_id: payload.video_id,
  has_push_token: true,
  // Note: push_token intentionally not logged for privacy
});
```

---

## Section 7: Recommendations for Further Minimization

### 7.1 High Priority (Should Do)

1. **Encrypt email at rest** - Currently stored as plaintext in D1
   - Use server-side encryption with separate PII key
   - Store HMAC of email for lookups

2. **Add timestamp fuzzing option** - Allow paranoid users to fuzz timestamps
   - Round to nearest hour instead of exact millisecond
   - Trade-off: Less precise debugging

### 7.2 Medium Priority (Consider)

3. **Configurable logging levels** - Allow disabling user_id in logs
   - Production could use minimal logging mode
   - Trade-off: Harder to debug issues

4. ~~**Push token hashing**~~ — **SUPERSEDED.** Push tokens are no longer stored in the main backend at all. They will be stored in a separate notification relay service at beta, which has no user identity context. This is a stronger protection than hashing.

### 7.3 Low Priority (Future)

5. **Self-hosted option** - For maximum privacy
   - Users could run their own backend
   - Eliminates Cloudflare logging concern
   - Trade-off: Significant engineering effort

6. **Onion routing support** - Native Tor integration
   - Further IP obfuscation
   - Trade-off: Performance, complexity

---

## Appendix A: Files Reviewed

- `schema.sql` - Database schema
- `src/index.ts` - Main worker entry point
- `src/routes/auth.ts` - Authentication endpoints
- `src/routes/inbox.ts` - Anonymous inbox system
- `src/routes/emergency.ts` - Emergency alert system
- `src/middleware/rateLimit.ts` - Rate limiting (IP handling)
- `src/services/notifications.ts` - Push notification service
- `src/observability/index.ts` - Logging system

---

## Appendix B: Related Documents

- `docs/quality/PRIVACY-REDLINES.md` - Privacy constraints
- `docs/archive/TRUSTED-CONTACTS-SPEC.md` - Inbox system design (archived, see architecture-overview.md)
- `docs/archive/DECISION-LOG.md` - Old decisions (archived, see docs/specs/decisions-log.md D1-D23)
- `witness-validation/backend/docs/security/SECURITY-HEADERS.md` - Security headers

---

## Changelog

| Date | Change | Author |
|------|--------|--------|
| 2026-02-03 | Initial audit | Claude (Task #139) |
