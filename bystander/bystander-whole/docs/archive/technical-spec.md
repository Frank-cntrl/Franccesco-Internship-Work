# Witness Technical Specification

**Version:** 0.2 (MVP)
**Last Updated:** February 2026 (Rate limiting documentation added)
**Status:** Pre-development (Validation in progress)

> **Note:** Product renamed from Tribune to Witness. Some internal references may still say Tribune.

---

## 1. Product Overview

Tribune is a mobile application that provides real-time encrypted video upload during recording. Unlike iCloud or Google Photos (which only upload after recording completes), Tribune streams encrypted video chunks to the cloud while the user is still recording—ensuring evidence survives even if the phone is seized mid-recording.

### Core Value Proposition

> "Your video uploads while you record. Not after."

### Target Users

- Activists and protesters
- Journalists in hostile environments
- Immigrants concerned about enforcement encounters
- Anyone documenting encounters with authorities or disputes

---

## 2. Architecture Overview

### Design Principles

1. **Offline-first:** Recording never fails due to network issues
2. **Defense in depth:** Local + cloud storage in parallel
3. **E2E encryption:** We cannot see user content, even under subpoena
4. **Minimal metadata:** Collect only what's necessary to operate
5. **Simple infrastructure:** Prefer managed services over custom servers

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        MOBILE CLIENT                            │
│  ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐  │
│  │  Camera  │───▶│ Encoder  │───▶│  Local   │───▶│  Chunk   │  │
│  │  Input   │    │ (H.264)  │    │ Storage  │    │ Manager  │  │
│  └──────────┘    └──────────┘    └──────────┘    └────┬─────┘  │
│                                                       │        │
│  ┌──────────┐    ┌──────────┐    ┌──────────┐        │        │
│  │   Key    │───▶│ Encrypt  │◀───│  Upload  │◀───────┘        │
│  │  Store   │    │ (AES-GCM)│    │  Queue   │                  │
│  └──────────┘    └──────────┘    └────┬─────┘                  │
│                                       │                        │
└───────────────────────────────────────┼────────────────────────┘
                                        │ HTTPS
                                        ▼
┌───────────────────────────────────────────────────────────────┐
│                         BACKEND                                │
│  ┌──────────┐    ┌──────────┐    ┌──────────┐                 │
│  │   Auth   │    │  Share   │    │   Key    │                 │
│  │ Service  │    │ Manager  │    │ Escrow   │                 │
│  └──────────┘    └──────────┘    └──────────┘                 │
│                                                                │
│  ┌────────────────────────────────────────────┐               │
│  │           Cloudflare R2 Storage            │               │
│  │  (Encrypted blobs - we cannot decrypt)     │               │
│  └────────────────────────────────────────────┘               │
└───────────────────────────────────────────────────────────────┘
```

---

## 3. Recording Flow

### 3.1 Parallel Local + Cloud Architecture

Recording writes to local storage continuously while simultaneously uploading encrypted chunks to the cloud. This ensures resilience across all failure modes.

```
Camera 
   │
   ▼
Encoder (H.264, 1080p, ~10 Mbps)
   │
   ├───────────────────────────────┐
   ▼                               ▼
Local File                    Chunk Buffer
(continuous write)            (5-10 sec segments)
   │                               │
   │                               ▼
   │                          Encrypt Chunk
   │                          (AES-256-GCM)
   │                               │
   │                               ▼
   │                          Upload Queue
   │                               │
   │                               ▼
   │                          Cloud Storage
   │                               │
   ▼                               ▼
Local Copy                   Cloud Copy
(survives app crash)         (survives phone seizure)
```

### 3.2 Chunk Lifecycle

Each chunk progresses through defined states:

| State | Description | Local File | Cloud |
|-------|-------------|------------|-------|
| `recording` | Currently being written | ✓ Growing | — |
| `pending` | Complete, queued for upload | ✓ Complete | — |
| `uploading` | Upload in progress | ✓ Complete | ⏳ |
| `synced` | Confirmed in cloud | ✓ Complete | ✓ |
| `purged` | Local deleted (optional) | — | ✓ |

### 3.3 Chunk Timing Strategy

**First chunk:** Upload as soon as 2-3 seconds of video is captured. Goal: get *something* to the cloud within 3 seconds of recording start.

**Subsequent chunks:** 5-10 second intervals, balancing:
- Shorter = less data loss if seized, but more overhead
- Longer = more efficient, but higher worst-case loss

**Adaptive chunking (future):** Adjust chunk size based on network conditions. Poor signal → smaller chunks (more likely to complete). Strong signal → larger chunks (more efficient).

### 3.4 Recording State Display

User sees real-time sync status:

```
┌─────────────────────────────┐
│  🔴 Recording    2:34       │
│  ☁️  Synced      2:20       │  ← 14 sec behind (normal)
│  ████████████░░  85%        │
└─────────────────────────────┘
```

Warning state (poor connection):

```
┌─────────────────────────────┐
│  🔴 Recording    2:34       │
│  ☁️  Synced      0:45  ⚠️   │  ← Waiting for connection
│  ███░░░░░░░░░░░  28%        │
└─────────────────────────────┘
```

---

## 4. Encryption Design

### 4.1 Key Hierarchy

```
User Password
     │
     ▼ (Argon2id)
Master Key (derived)
     │
     ├──▶ Video Key (per-recording, random)
     │         │
     │         ▼
     │    Chunk Keys (derived from Video Key + chunk index)
     │
     └──▶ Share Keys (per-recipient, wrapped)
```

### 4.2 Encryption Specifications

| Component | Algorithm | Notes |
|-----------|-----------|-------|
| Key derivation | Argon2id | Memory-hard, resistant to GPU attacks |
| Chunk encryption | AES-256-GCM | Authenticated encryption |
| Key wrapping | X25519 + XChaCha20-Poly1305 | For sharing with recipients |
| Random generation | Platform secure random | iOS: SecRandomCopyBytes, Android: SecureRandom |

### 4.3 Chunk Encryption Flow

```
1. Generate Video Key (random, per-recording)
2. For each chunk:
   a. Derive Chunk Key = HKDF(Video Key, chunk_index)
   b. Generate random 96-bit nonce
   c. Encrypt: ciphertext = AES-256-GCM(Chunk Key, nonce, plaintext)
   d. Upload: nonce || ciphertext
3. Store Video Key locally (encrypted with Master Key)
4. Optionally escrow Video Key to cloud (encrypted, for recovery/sharing)
```

### 4.4 What We Store (and Can't See)

| Data | Stored | We Can Decrypt |
|------|--------|----------------|
| Encrypted video chunks | ✓ | ❌ |
| Video metadata (location, time) | ✓ (encrypted) | ❌ |
| Encrypted Video Keys | ✓ | ❌ |
| User email | ✓ | ✓ |
| Storage usage | ✓ | ✓ |
| Share recipient emails | ✓ | ✓ |
| Upload timestamps | ✓ | ✓ |

---

## 5. Offline & Resilience Behavior

### 5.1 Network Failure During Recording

| Event | Behavior |
|-------|----------|
| Signal lost | Recording continues locally; upload queue pauses |
| Signal returns | Queue resumes automatically |
| Signal never returns | Full video saved locally; uploads when WiFi available |
| Partial chunk uploaded | Retry from beginning of chunk |

### 5.2 App Crash / Force Quit

| Event | Behavior |
|-------|----------|
| App crashes mid-recording | Local file intact up to last write; recoverable |
| App crashes mid-upload | Chunk re-queued on next launch |
| Phone dies (battery) | Local file intact; pending uploads resume on charge |

### 5.3 Storage Management

**When local storage is full:**

1. Check for `synced` chunks (confirmed in cloud)
2. Auto-purge oldest synced chunks to free space
3. If no synced chunks available, warn user
4. Never delete un-synced data without explicit user action

**Storage states:**

```
Recording #47 — 2.3 GB total
├── chunk_001-010  ☁️ synced, local purged (0 MB local)
├── chunk_011-020  ☁️ synced, local cached (800 MB local)
├── chunk_021-023  ⏳ pending upload (240 MB local)
└── chunk_024      🔴 recording (growing)
```

---

## 6. Sharing Architecture

### 6.1 Sharing Model

**Registered recipients only.** No anonymous/public links.

Rationale:
- Anonymous links break E2E encryption model (key in URL = public)
- Anonymous viewing = content hosting = moderation liability
- We're a vault, not a video platform

### 6.2 Share Flow

```
1. User initiates share (selects video, enters recipient email)
2. Client generates Share Key for recipient
3. Client wraps Video Key with Share Key
4. Wrapped key uploaded to server, associated with recipient email
5. Recipient receives email invitation
6. Recipient registers/logs in
7. Server delivers wrapped key to recipient's client
8. Recipient's client unwraps Video Key with their credentials
9. Recipient can now decrypt and view video
```

### 6.3 Access Revocation

```
1. User revokes access for recipient
2. Server deletes wrapped key for that recipient
3. Recipient can no longer obtain Video Key
4. Previously downloaded content: cannot be revoked (inherent limitation)
```

### 6.4 Trusted Contacts (Dead Man's Switch)

Users can designate trusted contacts who automatically gain access if:
- User explicitly triggers emergency mode
- User doesn't check in within configured period (optional, future feature)

Implementation: Pre-wrapped keys stored server-side, released on trigger condition.

---

## 7. Infrastructure

### 7.1 Cloud Services

| Component | Service | Rationale |
|-----------|---------|-----------|
| Object storage | Cloudflare R2 | Free egress, S3-compatible, global |
| Auth | Cloudflare Workers + D1 | Serverless, low cost, global edge |
| Email | Resend or Postmark | Transactional email for invites |
| Payments | Stripe | Cards; BTCPay Server for crypto (later) |

### 7.2 Cost Model (per user per month)

Based on Cloudflare R2 pricing ($0.015/GB/month storage, free egress):

| User Type | Recording/Month | Storage (Month 6) | R2 Cost |
|-----------|-----------------|-------------------|---------|
| Activist (heavy) | 60-120 min | 32 GB | $0.48 |
| Occasional | 10-20 min | 4 GB | $0.06 |
| Rare/free tier | 0-5 min | 1.6 GB | $0.02 |

### 7.3 Pricing Tiers

| Tier | Price | Storage | Retention | Features |
|------|-------|---------|-----------|----------|
| Free | $0 | 2 GB | 7 days | Core recording, 3 trusted contacts |
| Standard | $3/mo | 20 GB | Unlimited | Unlimited contacts, emergency alerts |
| Pro | $9/mo | 100 GB | Unlimited | Priority upload, crypto payment option |

**Free tier constraints:**
- Hard cap: 10,000 users (can adjust based on conversion)
- Daily upload limit: 2 GB
- Storage: 2 GB hard cap (no circular buffer)
- Retention: 7 days auto-delete

---

## 8. Mobile Implementation

### 8.1 Platform Strategy

**Phase 1:** iOS (React Native or native Swift)
**Phase 2:** Android (shared RN codebase or native Kotlin)

iOS first because:
- Higher concentration of target demo in US
- More consistent hardware for video performance
- App Store review is slower (start early)

### 8.2 Key Libraries / Frameworks

| Function | iOS | Android |
|----------|-----|---------|
| Video capture | AVFoundation | CameraX |
| Encoding | VideoToolbox (H.264) | MediaCodec |
| Encryption | CryptoKit / libsodium | Tink / libsodium |
| Local DB | SQLite (chunk state) | SQLite |
| Networking | URLSession | OkHttp |
| Background upload | BGTaskScheduler | WorkManager |

### 8.3 Background Behavior

**iOS limitations:**
- Background upload requires BGTaskScheduler
- Limited background execution time (~30 sec)
- Strategy: Upload pending chunks in background tasks; resume on foreground

**Android:**
- More permissive background execution
- WorkManager for reliable background uploads
- Foreground service during active recording

---

## 9. API Rate Limiting

Rate limiting protects authentication endpoints from brute force attacks and abuse. All rate limits are applied per client IP address.

### 9.1 Rate Limit Endpoints

| Endpoint | Method | Limit | Window | What's Counted |
|----------|--------|-------|--------|-----------------|
| `/auth/signup` | POST | 3 requests | 1 hour | All signup attempts |
| `/auth/login` | POST | 5 failed attempts | 15 minutes | Only failed login attempts |
| `/auth/refresh` | POST | No limit | — | Token refresh (not rate limited) |
| `/auth/logout` | POST | No limit | — | Logout (not rate limited) |
| `/auth/change-password` | POST | No limit | — | Password change (requires valid token) |

**Note:** Login limit counts only *failed* attempts. Successful logins do not increment the counter and reset it.

### 9.2 Rate Limit Response (429 Too Many Requests)

When a client exceeds a rate limit, the server responds with HTTP 429 and includes headers to help clients implement smart retry logic:

```json
{
  "error": "Too many [signup|login] attempts. Please try again later.",
  "retry_after": 1234
}
```

**Response headers:**

| Header | Value | Description |
|--------|-------|-------------|
| `Retry-After` | Integer (seconds) | Time to wait before retrying (RFC 7231 compliant) |
| `X-RateLimit-Limit` | Integer | Maximum requests allowed in window |
| `X-RateLimit-Remaining` | Integer | Requests remaining in current window (0 when limited) |
| `X-RateLimit-Reset` | Unix timestamp | When the limit resets (seconds since epoch) |

**Example response headers:**
```
HTTP/1.1 429 Too Many Requests
Retry-After: 856
X-RateLimit-Limit: 5
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1704067234
Content-Type: application/json

{
  "error": "Too many failed login attempts. Please try again later.",
  "retry_after": 856
}
```

### 9.3 Rate Limit Reset Behavior

Rate limit windows are **time-based** and use sliding windows:

- **Window start:** When the first request is made from an IP
- **Window reset:** The window automatically expires and resets after the configured window duration passes
- **After reset:** The counter returns to 0 and the client can make new requests

**Example (Signup, 3 per hour):**
```
14:00:00 - IP 1.2.3.4 makes request #1 (window starts: 14:00:00 - 15:00:00)
14:05:00 - IP 1.2.3.4 makes request #2 (remaining: 1)
14:10:00 - IP 1.2.3.4 makes request #3 (remaining: 0)
14:12:00 - IP 1.2.3.4 makes request #4 → 429 (rate limited until 15:00:00)
15:00:01 - Window expires; counter resets to 0
15:00:15 - IP 1.2.3.4 makes request (window restarts)
```

### 9.4 Client Implementation Guide

**Mobile clients should:**

1. **Check headers before retrying:**
   ```typescript
   // When you get 429 response:
   const retryAfterSeconds = parseInt(response.headers['Retry-After']);
   const resetTime = parseInt(response.headers['X-RateLimit-Reset']) * 1000;

   // Wait until reset time (not just Retry-After)
   const waitMs = Math.max(0, resetTime - Date.now());
   setTimeout(() => retry(), waitMs);
   ```

2. **Respect X-RateLimit-Remaining:**
   ```typescript
   const remaining = parseInt(response.headers['X-RateLimit-Remaining']);
   if (remaining <= 1) {
     // Show warning UI: "You have X attempts left"
     showWarning(`${remaining} attempt remaining before lockout`);
   }
   ```

3. **Implement exponential backoff:**
   - First attempt fails: wait 1 second
   - Second attempt fails: wait 2 seconds
   - Third attempt fails: wait 4 seconds
   - Cap at Retry-After header value

4. **Don't retry synchronously:**
   Never spam the server with immediate retries. Always wait the full Retry-After duration.

### 9.5 Special Handling for Login

The login endpoint uses a **two-stage rate limiting** system to protect against brute force while allowing legitimate users to recover:

**Stage 1: Per-request rate limit**
- Checked before processing login
- Returns 429 if the IP is currently blocked

**Stage 2: Failed attempt tracking**
- Only incremented after password verification fails
- Not incremented for valid logins
- Resets on successful authentication

**Example:**
```
14:00:00 - IP 1.2.3.4 failed login #1 (attempt counter: 1)
14:01:00 - IP 1.2.3.4 failed login #2 (attempt counter: 2)
14:02:00 - IP 1.2.3.4 failed login #3 (attempt counter: 3)
14:03:00 - IP 1.2.3.4 failed login #4 (attempt counter: 4)
14:04:00 - IP 1.2.3.4 failed login #5 (attempt counter: 5)
14:05:00 - IP 1.2.3.4 attempts login #6 → 429 (locked for 10 min more)
```

This protects against:
- Dictionary attacks (trying common passwords)
- Credential stuffing (trying leaked email/password pairs)
- Automated brute force scripts

### 9.6 IP Detection

Rate limits are applied per source IP. The system checks for IP addresses in this order:

1. **Cloudflare CF header:** `cf-connecting-ip` (Cloudflare Workers header)
2. **X-Forwarded-For:** First IP in comma-separated list (proxy chains)
3. **X-Real-IP:** Last-hop IP (reverse proxy)
4. **Unknown:** Fallback (should not occur in Cloudflare Workers environment)

**Important for proxy setups:** If using reverse proxies or load balancers, ensure one of these headers is properly set. Otherwise all traffic may appear from the proxy's IP.

### 9.7 Storage & Memory Considerations

Rate limit data is stored in **in-memory key-value store** (per-worker instance):

- **Storage format:** `endpoint:ip` → `{count, resetAt}`
- **Memory cleanup:** Expired entries are removed every 5 minutes
- **Persistence:** Not persisted to database (by design - limits are per-worker)

**For multi-worker deployments:**

If deploying with multiple Cloudflare Workers instances, each instance maintains its own rate limit store. This means:

- **Advantage:** No database overhead or latency
- **Trade-off:** With N worker instances, effective limit is `configured_limit * N`
  - E.g., 3 instances × 5 failed attempts = 15 total possible failed logins before hitting all instances

**Migration path:** If this becomes an issue at scale, migrate rate limit data to D1:
```typescript
// Future: Store in D1 instead of memory
const entry = await env.WITNESS_DB
  .prepare(`
    SELECT count, resetAt FROM rate_limits
    WHERE key = ? AND resetAt > ?
  `)
  .bind(`${endpoint}:${ip}`, Date.now())
  .first();
```

### 9.8 Monitoring & Debugging

**For operations teams:**

- Monitor 429 response rates by endpoint
- High 429 rates on login → possible credential stuffing attack
- High 429 rates on signup → possible spam or account enumeration

**For developers:**

Debug helpers are available in the rateLimit module:

```typescript
import { getRateLimitStatus, clearRateLimit } from '../middleware/rateLimit';

// Check current status for an IP
const status = getRateLimitStatus('signup', '1.2.3.4');
console.log(`Count: ${status?.count}, Resets at: ${new Date(status?.resetAt)}`);

// Clear a limit (for testing or manual override)
clearRateLimit('signup', '1.2.3.4');
```

---

## 10. Security Considerations

### 10.1 Threat Model

| Threat | Mitigation |
|--------|------------|
| Phone seized mid-recording | Real-time chunked upload; synced chunks survive |
| Phone seized after recording | E2E encryption; attacker gets encrypted blobs |
| Government subpoenas Tribune | We produce encrypted blobs we can't decrypt |
| Government demands user list | We have emails; content remains encrypted |
| Man-in-the-middle | TLS + certificate pinning |
| Malicious app update | Code signing; reproducible builds (future) |
| User forgets password | Optional recovery key; trusted contact recovery |
| Brute force attacks | Rate limiting on auth endpoints (see Section 9) |

### 10.2 What We Cannot Protect Against

| Threat | Why |
|--------|-----|
| Device compromise (malware) | Malware can capture video before encryption |
| User coerced to unlock | Encryption doesn't help if user provides password |
| Apple/Google know app is installed | App store distribution = download records exist |
| Sophisticated nation-state | Rubber hose cryptanalysis, device exploits |

### 10.3 Honest User Communication

Users should understand:
- We know they use Tribune (email, storage usage, share recipients)
- Apple/Google know they downloaded the app
- We cannot see video content
- If subpoenaed, we provide account metadata but not content

---

## 11. MVP Scope

### 11.1 MVP Features (Week 1-4)

- [ ] One-tap recording with real-time upload
- [ ] Local + cloud parallel storage
- [ ] E2E encryption (AES-256-GCM)
- [ ] Basic auth (email/password)
- [ ] Video library (list recordings, playback)
- [ ] Sync status indicator
- [ ] Single share (one recipient)
- [ ] Stripe payments (Standard/Pro tiers)
- [ ] Rate limiting on auth endpoints (already implemented)

### 11.2 Post-MVP Features (Month 2-3)

- [ ] Trusted contacts (multiple)
- [ ] Emergency alerts
- [ ] Android app
- [ ] Web viewer for recipients
- [ ] Crypto payments (BTCPay)
- [ ] Background upload improvements

### 11.3 Future Features (Month 4+)

- [ ] Automatic check-in / dead man's switch
- [ ] Location metadata (encrypted)
- [ ] Attorney network integration
- [ ] "Know your rights" content
- [ ] Secure document vault (non-video)

---

## 12. Open Questions

### Technical

1. **Chunk size optimization:** Start with 5 seconds; instrument and tune based on real-world network data
2. **Video codec:** H.264 for compatibility vs. H.265 for size. H.264 for MVP.
3. **Audio:** AAC, synced with video chunks
4. **Metadata encryption:** Encrypt location/time with video, or separate?
5. **Rate limiting scalability:** At what user scale should we migrate rate limits from memory to D1?

### Product

1. **Free tier abuse:** Rate limiting helps; consider phone verification for next phase
2. **Recovery UX:** If user forgets password with no recovery key, data is lost. Acceptable?
3. **Retention policy:** Auto-delete after N days on free tier. 30 days enough?

### Legal

1. **CSAM liability:** E2E encryption means we can't scan. Legal exposure?
2. **Jurisdiction:** US incorporation vs. privacy-friendly jurisdiction?
3. **Warrant canary:** Useful? Legal in our jurisdiction?

---

## 13. Development Timeline

| Week | Milestone |
|------|-----------|
| 0 | Validation experiment (landing page, Stripe checkout) |
| 1 | Project setup, auth, basic recording |
| 2 | Chunked upload, encryption, sync status |
| 3 | Video library, playback, sharing |
| 4 | Payments, polish, TestFlight |
| 5-6 | Beta testing, bug fixes |
| 7-8 | App Store submission, launch |

**Total time to App Store:** ~8 weeks from validation complete

---

## Appendix A: API Endpoints (Draft)

```
POST   /auth/register          Create account
POST   /auth/login             Get session token
POST   /auth/logout            Invalidate session

GET    /recordings             List user's recordings
POST   /recordings             Create new recording record
GET    /recordings/:id         Get recording metadata
DELETE /recordings/:id         Delete recording

POST   /recordings/:id/chunks  Upload encrypted chunk
GET    /recordings/:id/chunks  List chunks (for playback)
GET    /chunks/:id             Download encrypted chunk

POST   /shares                 Create share invitation
GET    /shares                 List shares (sent and received)
DELETE /shares/:id             Revoke share

GET    /account                Get account info
PUT    /account                Update account
DELETE /account                Delete account and all data
```

---

## Appendix B: Encrypted Chunk Format

```
┌────────────────────────────────────────┐
│  Magic bytes (4)    "TRIB"             │
│  Version (1)        0x01               │
│  Chunk index (4)    uint32 BE          │
│  Nonce (12)         random             │
│  Ciphertext (var)   AES-256-GCM        │
│  Auth tag (16)      GCM tag            │
└────────────────────────────────────────┘
```

Total overhead: 37 bytes per chunk (negligible for video)

---

## Appendix C: References

- Cloudflare R2 Pricing: https://developers.cloudflare.com/r2/pricing/
- Signal Protocol: https://signal.org/docs/
- Argon2: https://github.com/P-H-C/phc-winner-argon2
- AES-GCM: NIST SP 800-38D
- iOS Background Execution: https://developer.apple.com/documentation/backgroundtasks
