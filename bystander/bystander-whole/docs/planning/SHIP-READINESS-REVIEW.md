# Witness Ship-Readiness Review

**Date**: 2026-02-02
**Review Type**: Exec-level production readiness assessment
**Reviewer Persona**: CTO + Code Skeptic + Architect + Security Profile
**Codebase**: witness-validation (Android + Cloudflare Workers)

---

## Executive Summary

**Overall Status: NOT SHIPPABLE**

The current codebase is a **well-executed technical validation prototype** that proves the core thesis (real-time encrypted video upload during recording). However, it lacks critical infrastructure needed for a production product: authentication, user accounts, contact sharing, web viewer, storage limits, and tests.

**What works well:**
- Real-time chunked upload during recording ✅
- AES-256-GCM encryption with proper HKDF key derivation ✅
- Ed25519 signing for provenance/integrity ✅
- Concurrent upload with retry logic ✅
- Hash chain linking chunks (tamper detection) ✅
- Comprehensive telemetry/metrics ✅

**What's missing for production:**
- Authentication system (no user accounts)
- Contact invitation and sharing flow
- Web viewer for contacts
- Storage limits and quotas
- Key recovery mechanism
- Tests (zero test coverage)
- Error handling edge cases
- Rate limiting and abuse prevention

**Effort estimate to ship**: 4-6 weeks of focused development

---

## Architecture Review

### What Exists

```
┌─────────────────────────────────────────────────────────────────────┐
│                       ANDROID APP (33 Kotlin files)                 │
│                                                                     │
│  ┌──────────────┐   ┌──────────────┐   ┌──────────────────────┐    │
│  │ CameraManager│──▶│ VideoEncoder │──▶│    SegmentMuxer      │    │
│  │              │   │ AudioEncoder │   │ (fMP4 chunks, ~1 sec)│    │
│  └──────────────┘   └──────────────┘   └──────────┬───────────┘    │
│                                                    │                │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │                     RecordingSession                          │  │
│  │  • Orchestrates pipeline                                      │  │
│  │  • Manages state (recording, synced duration)                 │  │
│  │  • Hash chain for chunk linking                               │  │
│  └──────────────────────────────────────────────────────────────┘  │
│                                                    │                │
│  ┌──────────────┐   ┌──────────────┐   ┌──────────▼───────────┐    │
│  │  KeyManager  │──▶│ChunkEncryptor│──▶│   UploadManager      │    │
│  │  (HKDF, Ed25519)│ (AES-256-GCM) │   │ (2 concurrent, retry)│    │
│  └──────────────┘   └──────────────┘   └──────────┬───────────┘    │
│                                                    │                │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │  Telemetry: MetricsLogger, NetworkMonitor, ResourceMonitor   │  │
│  └──────────────────────────────────────────────────────────────┘  │
│                                                    │                │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │  Viewer: VideoListActivity, VideoPlayerActivity,             │  │
│  │          VideoReconstructor, DecryptingDataSource            │  │
│  └──────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────┼────────────────┘
                                                     │ HTTPS
                                                     ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    CLOUDFLARE WORKER (1 file, ~330 lines)           │
│                                                                     │
│  Routes:                                                            │
│  • GET  /health          - Health check                             │
│  • POST /upload          - Upload encrypted chunk                   │
│  • GET  /chunk/{id}/{n}  - Download chunk                          │
│  • GET  /list            - List all videos                          │
│  • GET  /list/{id}       - List chunks for video                   │
│                                                                     │
│  Storage: R2 bucket (encrypted blobs with metadata)                │
│  Database: NONE                                                     │
│  Auth: NONE                                                         │
└─────────────────────────────────────────────────────────────────────┘
```

### What's Missing

```
┌─────────────────────────────────────────────────────────────────────┐
│                      REQUIRED FOR PRODUCTION                        │
│                                                                     │
│  ┌──────────────┐   ┌──────────────┐   ┌──────────────────────┐    │
│  │   Auth       │   │   Contacts   │   │     Sharing          │    │
│  │  • Signup    │   │  • Invites   │   │  • Key wrapping      │    │
│  │  • Login     │   │  • Accept    │   │  • Access control    │    │
│  │  • Sessions  │   │  • Revoke    │   │  • Recipient decrypt │    │
│  └──────────────┘   └──────────────┘   └──────────────────────┘    │
│                                                                     │
│  ┌──────────────┐   ┌──────────────┐   ┌──────────────────────┐    │
│  │   D1 DB      │   │   Quotas     │   │    Web Viewer        │    │
│  │  • users     │   │  • Per-user  │   │  • Contact login     │    │
│  │  • contacts  │   │  • Rate limit│   │  • Video playback    │    │
│  │  • videos    │   │  • Abuse     │   │  • In-browser decrypt│    │
│  │  • shares    │   │    prevention│   │                      │    │
│  └──────────────┘   └──────────────┘   └──────────────────────┘    │
│                                                                     │
│  ┌──────────────┐   ┌──────────────┐   ┌──────────────────────┐    │
│  │   Tests      │   │ Key Recovery │   │    iOS App           │    │
│  │  • Unit      │   │  • Backup    │   │  (or keep Android)   │    │
│  │  • Integration│  │  • Restore   │   │                      │    │
│  │  • E2E       │   │              │   │                      │    │
│  └──────────────┘   └──────────────┘   └──────────────────────┘    │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Code Review: Security Assessment

### CRITICAL Issues

| Issue | Location | Severity | Description |
|-------|----------|----------|-------------|
| **SEC-001: No Authentication** | Backend `index.ts` | CRITICAL | Anyone can upload to any videoId. No user verification. |
| **SEC-002: Plaintext videoKey logging risk** | `KeyManager.kt:154` | HIGH | `getVideoKeyBase64()` could leak if logged. Audit all call sites. |
| **SEC-003: No rate limiting** | Backend `index.ts` | HIGH | No protection against upload spam/DoS. |
| **SEC-004: CORS allows all origins** | Backend `index.ts:39` | MEDIUM | `Access-Control-Allow-Origin: *` should be restricted in production. |

### Security: What's Implemented Correctly ✅

| Component | Implementation | Notes |
|-----------|----------------|-------|
| AES-256-GCM | `ChunkEncryptor.kt` | Correct: unique nonce per chunk, proper tag handling |
| HKDF | `KeyManager.kt:214-256` | Correct: RFC 5869 compliant Extract-then-Expand |
| Ed25519 | `KeyManager.kt` via BouncyCastle | Correct: standard library usage |
| Nonce generation | `KeyManager.kt:134` | Correct: SecureRandom |
| Key zeroing | `KeyManager.kt:198-203`, `ChunkEncryptor.kt:132` | Good: sensitive data cleared |
| Hash chain | `RecordingSession.kt:129-131` | Good: chunks cryptographically linked |

### Security: What's Missing ❌

| Missing | Impact | Priority |
|---------|--------|----------|
| No Argon2id for passwords | Required for user auth | P0 (when auth added) |
| No key recovery | Lost phone = lost access | P1 |
| No encrypted key backup | Keys exist only on device | P1 |
| No signature verification in backend | Backend doesn't verify Ed25519 signatures | P2 |

---

## Code Review: Streaming/Performance Assessment

### What Works Well ✅

| Component | Implementation | Assessment |
|-----------|----------------|------------|
| Concurrent upload | `UploadManager.kt` (2 workers) | Good: parallel uploads with supervisor job |
| Retry with backoff | `UploadManager.kt:150-189` | Good: exponential backoff (1s, 2s, 4s, 8s) |
| Chunk timing | `RecordingSession.kt:51` | Good: 500ms keyframe interval for small chunks |
| Upload queue | Channel-based with ConcurrentHashMap | Good: async, non-blocking |
| Progress tracking | StateFlow for UI updates | Good: reactive |

### Performance Concerns ⚠️

| Issue | Location | Impact | Recommendation |
|-------|----------|--------|----------------|
| File read into memory | `ChunkEncryptor.kt:88` | OOM on large chunks | Stream encryption instead of `readBytes()` |
| No chunk size limit | `RecordingSession.kt` | Memory pressure | Cap chunk size at ~5MB |
| No upload backpressure | `UploadManager.kt` | Queue grows unbounded | Add queue depth limit, pause recording if behind |
| Blocking on awaitCompletion | `RecordingSession.kt:401` | UI could freeze | Should be non-blocking with callback |

### Missing Streaming Tests ❌

| Test | Priority | Description |
|------|----------|-------------|
| 5-minute sustained recording | P0 | Verify no memory leak, frame drops |
| Network interruption recovery | P0 | Airplane mode toggle mid-recording |
| Low bandwidth simulation | P1 | 3G/edge network behavior |
| Memory pressure | P1 | Background apps competing |

---

## Code Review: Android-Specific Issues

### Issues Found

| Issue | Location | Severity | Fix |
|-------|----------|----------|-----|
| `GlobalScope` usage | None found ✅ | - | Good: uses scoped coroutines |
| Lifecycle leaks | Not obvious issues | - | Needs runtime testing |
| Missing null checks | Various | LOW | Kotlin nullability mostly handles this |
| Hardcoded endpoint | `MainActivity.kt` likely | MEDIUM | Should be configurable |

### Missing Android Components

| Component | Purpose | Priority |
|-----------|---------|----------|
| **Foreground Service** | Continue recording when app backgrounded | P0 |
| **WorkManager integration** | Reliable background upload | P1 |
| **Notification channel** | Recording indicator | P0 |
| **Permission handling** | Camera, mic, storage runtime checks | P0 |

---

## Code Review: Backend Issues

### Current Backend (index.ts)

**Lines of code**: ~330
**Structure**: Single file, all routes inline
**Database**: None
**Auth**: None

### Issues

| Issue | Severity | Description |
|-------|----------|-------------|
| No authentication | CRITICAL | Anyone can upload |
| No database | CRITICAL | Can't track users, shares, quotas |
| No input validation | HIGH | Metadata parsed without validation |
| No rate limiting | HIGH | No abuse prevention |
| Single file | MEDIUM | Will become unmaintainable |
| No error types | LOW | Generic error messages |

### Backend Rewrite Required

The current backend is a minimal validation stub. For production, need:

1. **Route structure**: Separate files for auth, videos, contacts, shares
2. **D1 database**: Schema per ../specs/architecture-overview.md
3. **Auth middleware**: JWT sessions, password hashing (Argon2id)
4. **Input validation**: Zod schemas for all endpoints
5. **Rate limiting**: Per-IP and per-user limits
6. **Signature verification**: Verify Ed25519 signatures on upload

---

## Test Coverage

**Current test coverage: 0%**

No test files found in the codebase. This is a critical gap.

### Required Test Categories

| Category | Priority | Examples |
|----------|----------|----------|
| **Crypto unit tests** | P0 | Encrypt/decrypt roundtrip, HKDF test vectors, signature verify |
| **Upload integration** | P0 | Mock server, retry behavior, queue management |
| **Recording pipeline** | P1 | Chunk generation timing, muxer output format |
| **Auth flows** | P0 | Signup, login, session expiry (when implemented) |
| **E2E flow** | P1 | Record → upload → download → decrypt → playback |

---

## Gap Analysis: Spec vs. Implementation

### PRD Requirements (formerly ../specs/MVP-BUILD-SPEC.md, now docs/prd/2026-02-09-prototype-prd.md)

| Requirement | Implemented | Notes |
|-------------|-------------|-------|
| Real-time chunked upload | ✅ Yes | Working well |
| AES-256-GCM encryption | ✅ Yes | Correctly implemented |
| Local + cloud parallel | ⚠️ Partial | Uploads, but local cleanup unclear |
| User signup/login | ❌ No | No auth system |
| Contact invites | ❌ No | Not implemented |
| Key wrapping for contacts | ❌ No | Not implemented |
| Web viewer | ❌ No | Not implemented |
| Stripe payments | ❌ No | Not implemented |
| Storage quotas | ❌ No | Not implemented |
| PIN for deletion | ❌ No | Not implemented |

### Architecture Spec Requirements (formerly ../architecture/ARCHITECTURE.md, now docs/specs/architecture-overview.md)

| Requirement | Implemented | Notes |
|-------------|-------------|-------|
| Anonymous storage tokens | ❌ No | Not in MVP scope anyway |
| Device attestation | ❌ No | Not in MVP scope |
| Metadata index | ❌ No | Not in MVP scope |
| Dead man's switch | ❌ No | Post-MVP |

---

## Prioritized Task List

### Phase 1: Security Foundations (Week 1)

| Task | Owner | Description |
|------|-------|-------------|
| **Add D1 database** | Backend | Create schema per ../specs/architecture-overview.md |
| **Implement auth** | Backend | Signup, login, session management with Argon2id |
| **Add auth middleware** | Backend | Protect all routes except /health |
| **Restrict CORS** | Backend | Allow only production domains |
| **Add crypto tests** | Test Engineer | Encrypt/decrypt roundtrip, test vectors |

### Phase 2: Sharing Infrastructure (Week 2)

| Task | Owner | Description |
|------|-------|-------------|
| **Contact invites** | Backend + Android | Create invite, accept invite flow |
| **Key wrapping** | Android | X25519 + XChaCha20-Poly1305 for contacts |
| **Shares endpoint** | Backend | Store wrapped keys per contact |
| **Update Android** | Android | Add contact management UI |

### Phase 3: Contact Access (Week 3)

| Task | Owner | Description |
|------|-------|-------------|
| **Web viewer** | Frontend | Login, video list, playback with decrypt |
| **Download flow** | Backend | Get chunks, verify access |
| **Browser decryption** | Frontend | libsodium.js + WebCrypto |

### Phase 4: Hardening (Week 4)

| Task | Owner | Description |
|------|-------|-------------|
| **Rate limiting** | Backend | Per-IP and per-user limits |
| **Storage quotas** | Backend | 5GB limit, reject over quota |
| **Input validation** | Backend | Zod schemas for all endpoints |
| **Error handling** | Android + Backend | Graceful degradation |
| **Integration tests** | Test Engineer | Full upload/download flow |

### Phase 5: Polish (Week 5-6)

| Task | Owner | Description |
|------|-------|-------------|
| **Foreground service** | Android | Recording notification |
| **PIN for deletion** | Android | Secure delete confirmation |
| **Key recovery** | Android + Backend | Encrypted backup to user's cloud |
| **E2E tests** | Test Engineer | Full user journey |
| **Performance tests** | Test Engineer | 30-min recording, memory profiling |
| **Security review** | External | Penetration test, crypto audit |

---

## Gaps in Approach Requiring Further Analysis

| Gap | Questions to Answer | Who |
|-----|---------------------|-----|
| **Key recovery** | iCloud/Google Drive integration specifics? Passphrase UX? | Architect + UX |
| **iOS vs Android** | Stick with Android or pivot to iOS? Mac dev environment constraints. | Product |
| **Signature verification** | Should backend verify Ed25519 signatures? Performance impact? | Architect |
| **Chunk size optimization** | What's optimal for typical LTE? Need field testing. | Performance |
| **Streaming encryption** | Current impl loads chunks into memory. Stream for large chunks? | Implementer |
| **Background upload** | WorkManager vs Foreground Service tradeoffs? | Android Architect |
| **TestFlight/Play Store** | App store compliance for recording apps? | Product + Legal |

---

## Recommendations

### Immediate Actions

1. **Add authentication** — This is the critical blocker. Without auth, the backend is an open storage bucket.

2. **Add basic tests** — At minimum: crypto roundtrip, HKDF test vectors, upload/retry behavior.

3. **Restrict CORS** — Change from `*` to specific origins immediately.

### Before Shipping

1. **External security review** — The crypto implementation looks correct, but needs expert verification.

2. **Performance profiling** — 30-minute recording tests on real devices with real networks.

3. **Legal review** — Recording app compliance, CSAM policy, jurisdiction.

### Architecture Decisions Needed

1. **Keep Android or add iOS?** — Current work is Android-only. MVP spec says iOS first. Need decision.

2. **Key recovery approach** — iCloud Keychain vs Google Drive backup vs manual export?

3. **Signature verification** — Backend currently ignores signatures. Should it verify?

---

## Conclusion

The witness-validation prototype successfully validates the core technical thesis: real-time encrypted video upload during recording is feasible and performant on Android with Cloudflare Workers.

However, significant work remains to transform this into a shippable product:

- **Auth + sharing** is the critical path — without it, there's no user-facing product
- **Tests** are completely missing — risky for a security-critical app
- **Backend needs rewrite** — current stub is not production-ready

Estimated timeline to MVP: **4-6 weeks** with focused effort.

The prototype is a solid foundation. The crypto is correctly implemented. The pipeline architecture is sound. What's needed now is the product infrastructure around it.
