# Backend Codebase System Audit

**Date:** 2026-02-07
**Source:** Phase 2 system audit - backend codebase
**Agent:** Claude Opus 4.6
**Files read:** 38 source files, schema, migrations, config, scripts

## New Gaps Found: 17

### CRITICAL (2)

**NEW-2: Emergency Alert Route is Dead Code**
- `src/routes/emergency.ts:72-79`
- SQL references tables/columns that don't exist: `video_inbox_links`, `i.inbox_id`, `i.active`, `i.deactivated_at`, `inbox_push_tokens`
- POST /emergency/alert will throw SQL error and return 500
- Notification service is also a stub (logs instead of sending)
- **The most safety-critical feature in the app does not work at all**

**NEW-13: IS_PRODUCTION = false Hardcoded**
- `src/config/environment.ts:30`
- Compile-time constant, not environment variable
- When false: password validation bypassed, rate limiting disabled, debug logging enabled
- Requires code change + redeploy to enable — no automated deployment gate
- **All security controls are off in the deployed code**

### HIGH (4)

**NEW-1: SHARING_SECRET Exposed to All Authenticated Users**
- `src/routes/shares.ts:83-102`
- GET /shares/config/secret returns the HMAC server secret
- Any authenticated user can compute HMAC-SHA256 of any email
- Anti-rainbow-table protection is completely negated

**NEW-4: No Resource Limits Anywhere**
- No limits on videos, chunks, shares, or library shares per user
- `storage_used_bytes` column exists but is never updated
- Single malicious user can impose unlimited infrastructure costs

**NEW-7: Library Share /access Leaks Owner Email**
- `src/routes/library-shares.ts:163-203`
- Returns `u.email as owner_name` to anyone with valid ShareCredential
- Violates zero-knowledge claims; email identifies the recorder

**NEW-12: Password Reset Doesn't Re-wrap Signing Key**
- `src/routes/auth.ts:885-912`
- Only `encrypted_private_key` (X25519) is updated, not `encrypted_signing_private_key` (Ed25519)
- After password reset, user cannot sign chunk uploads — uploading is silently broken

### MEDIUM (7)

**NEW-3:** /metrics endpoint unauthenticated and public
**NEW-5:** Race condition in refresh token rotation (non-atomic read-modify-write)
**NEW-6:** Inbox-based access has no rate limiting on chunk downloads
**NEW-9:** Two parallel sharing systems with no migration path (inbox-based + library-based + share-tokens)
**NEW-10:** Account manifests and library share tables missing from schema.sql (new deployments fail)
**NEW-11:** No chunk integrity verification on download (server doesn't re-verify R2 data)
**NEW-15:** No expiration cleanup for stale tokens, inboxes, shares, or abandoned uploads

### LOW (4)

**NEW-8:** Signup doesn't require invite code (beta gate bypassed for app users)
**NEW-14:** timingSafeEqual has early return on length mismatch
**NEW-16:** Library share claim accepts any string as token (no format validation)
**NEW-17:** Video details endpoint exposes R2 blob_key

## Confirmed Prior Audit Findings (9)

| # | Prior Gap | Code Confirmation |
|---|-----------|-------------------|
| C1 | Account deletion (UJ G1) | `shares` table has no ON DELETE CASCADE — library shares orphaned |
| C2 | Password reset (UJ G2) | Forgot-password creates token but never sends email (TODO comment) |
| C3 | Storage management (UJ G11) | `storage_used_bytes` defined but never updated anywhere |
| C4 | Email verification | Share claiming email check is commented out |
| C5 | Compromised server operator (Adv A2) | Server sees emails, password hashes, salts, sharing graph, HMAC secret |
| C6 | Law enforcement subpoena (Adv A1) | Waitlist stores plaintext PII; sharing graph queryable |
| C7 | Cloudflare dependency (Adv G6) | Entire backend = CF Worker + D1 + R2, no backup/failover |
| C8 | Brute force (Adv D12) | Rate limiting disabled (IS_PRODUCTION=false) and uses per-worker memory |
| C9 | DDoS (Adv X2) | 100MB chunk uploads, no per-user bandwidth throttle, no resource limits |

## Server Trust Boundary Analysis

**What server CAN see (plaintext):**
- User emails, password hashes, master key salts
- Video metadata (timestamps, sizes, status)
- Complete sharing graph (user -> inbox -> video)
- Waitlist PII (emails, org names, contact names)
- Library share owner relationships
- HMAC secret (exposed via API to all authenticated users)

**What server CANNOT see:**
- Video content (AES-256-GCM)
- Private keys (wrapped with master key)
- Contact names (device-only)
- Manifest contents (encrypted)
- Library share secrets (URL fragment only)

**Zero-knowledge claim accuracy:** The system is "zero-knowledge of video content" not full zero-knowledge. Server knows who, when, and relationships — just not video data.

## API Surface Issues

- 18+ endpoints not in OpenAPI spec
- Multiple endpoints with no authentication
- Most endpoints have no rate limiting
- Multiple input validation gaps (unbounded arrays, no max sizes)

## Key Architectural Themes

1. SHARING_SECRET exposure makes email hash protection theater
2. Emergency alert system is dead code
3. Two parallel sharing systems, different security models
4. Password change/reset breaks signing capability
5. No resource limits — single bad actor can bankrupt infrastructure
6. IS_PRODUCTION flag is a time bomb
