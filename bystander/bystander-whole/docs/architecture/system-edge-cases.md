# System Edge Cases and Known Gaps

**Last updated:** 2026-02-06
**Purpose:** Canonical document for all edge cases, gaps, and limitations across the Witness system.

---

## How to Use This Document

**For agents:** Before implementing or validating any feature, check this document for known edge cases. After finding new gaps, document them here.

**For humans:** This is the single source of truth for "what doesn't work yet" and "what has known limitations."

**Structure:** Organized by feature/flow. Each section includes:
- Current behavior
- Known gaps
- Security considerations
- Links to enhancement tasks

---

## Table of Contents

1. [Sharing Flow](#1-sharing-flow)
2. [Authentication](#2-authentication)
3. [Recording](#3-recording)
4. [Upload & Storage](#4-upload--storage)
5. [Playback](#5-playback)
6. [Trusted Contacts](#6-trusted-contacts)
7. [Emergency Alerts](#7-emergency-alerts)
8. [Recovery](#8-recovery)

---

## 1. Sharing Flow

### 1.1 Protections in Place

| Protection | Implementation | Location |
|------------|----------------|----------|
| Single-user claim | `claimed_by_user_id` field + 409 on re-claim | `shares.ts:260-262` |
| Email verification | HMAC(secret, email) must match stored hash | `shares.ts:297-303` |
| Token unguessability | UUID v4 (122 bits entropy) | `shares.ts:186` |
| Timing-safe comparison | Constant-time string compare | `shares.ts:62-73` |
| Share revocation | `revoked_at` timestamp, checked on claim | `shares.ts:254-257` |

### 1.2 Known Gaps

#### Gap: Email Verification Service Not Integrated

**Current behavior:** Users can register and claim shares without verifying email ownership. The `email_verified` check is commented out.

**Why it works for now:** HMAC-based email verification at claim time ensures the share was created FOR that email. Attacker would need both the share token (UUID, unguessable) AND the intended recipient email.

**Risk:** If attacker intercepts share link containing recipient email, they could register with that email and claim.

**Enhancement:** Task #44 - Email verification service integration (P2)

---

#### Gap: Sharer Name Not Displayed (metadata_blob)

**Current behavior:** Web viewer shows "Share abc123" instead of sharer's name.

**Root cause:** `metadata_blob` column missing from `video_inbox_links` table. Backend ignores field, never returns it.

**Fix:** Task #79 - Add migration and wire up metadata_blob (P0)

---

#### Gap: Duplicate Share Tokens Allowed

**Current behavior:** No constraint prevents creating multiple share tokens for same inbox + recipient email.

**Impact:** Harmless - multiple tokens to same email are redundant. Email hash verification prevents wrong-user claims. Claiming is idempotent.

**Future consideration:** Add UI warning "You already shared with this email" in Android app.

---

#### Gap: No Automatic Notifications

**Current behavior:** Sharer must manually send invite link. No automatic email/SMS.

**Enhancement:** Task #30 - Notification system (requires email service)

---

#### Gap: Resend Invite is Manual

**Current behavior:** If user loses invite link, sharer must:
1. Revoke old token (DELETE /shares/:token)
2. Create new token (POST /shares)
3. Manually send new link

**Future enhancement:** "Resend Invite" button that auto-revokes and regenerates.

---

#### Gap: Share Scope Not Clear in UI

**Current behavior:** Share button is on the video player screen, implying per-video sharing. Actually grants access to entire video library (all videos, past and future).

**Risk:** User inadvertently shares more than intended.

**Fix:** Task #108 — Clarify share scope in UI (move to "Trusted Contacts" screen or add explicit scope copy).

---

#### Gap: Revocation is Server-Side Only

**Current behavior:** Revoking a share invalidates the credential for API access. But if the recipient already downloaded/decrypted content or saved the library key, revocation doesn't undo that.

**Design decision:** Acceptable for trusted contact model. Per-share keys (which would enable cryptographic revocation of future content) deferred to post-MVP. See `decisions-2026-02-06.md` Decision 7.

---

### 1.3 Security Considerations

**Email enumeration:** Mitigated - login returns same error for invalid email vs password. Share claiming doesn't reveal if email is registered.

**Token brute force:** Mitigated - UUID v4 = 122 bits entropy. Rate limiting available (when enabled).

**Claimed share visibility:** Safe - `GET /shares/mine` only returns shares claimed by current user. No API exposes other claimers.

**Library key model:** All share recipients hold the same library key (wrapped differently per share). Revocation is server-side only. See `decisions-2026-02-06.md` Decision 7.

---

## 2. Authentication

### 2.1 Protections in Place

| Protection | Implementation | Location |
|------------|----------------|----------|
| Password hashing | Argon2id | `auth.ts` |
| Token expiry | 15 min access, longer refresh | `auth.ts` |
| Timing-safe comparison | Same error for invalid email/password | `auth.ts:291` |
| Token rotation | Family-based refresh tokens | `auth.ts` |

### 2.2 Known Gaps

#### Gap: Email Verification Not Enforced

**Current behavior:** `email_verified` defaults to 0, never set to 1. Check is commented out.

**Enhancement:** Task #44 (P2)

---

#### Gap: No Rate Limiting on Auth (Production)

**Current behavior:** Rate limiting exists but may be disabled for testing.

**Pre-production:** Enable rate limiting before launch. See `docs/process/pre-production-checklist.md`

---

#### Gap: Logout Doesn't Await Server Revocation

**Current behavior:** Web viewer clears local tokens but doesn't wait for server to revoke refresh token.

**Risk:** Minor - refresh token could theoretically be reused in race condition window.

**Priority:** Low

---

### 2.3 Security Considerations

**Credential stuffing:** Mitigated by rate limiting (when enabled).

**Session hijacking:** Tokens in sessionStorage (not localStorage), cleared on tab close.

---

## 3. Recording

### 3.1 Known Gaps

#### Gap: Camera "Initializing" Can Get Stuck

**Current behavior:** On some devices (Samsung S9), camera preview can show "initializing" indefinitely.

**Workaround:** User can navigate away and return.

**Status:** Partial fix in 9b7b14d, needs more investigation.

---

#### Gap: No Recording Indicator in Status Bar

**Current behavior:** No system-level recording indicator when app is backgrounded.

**Risk:** User may forget they're recording.

**Priority:** P2

---

### 3.2 Security Considerations

**Key generation timing:** Video keys generated BEFORE first frame captured. If phone seized mid-recording, existing contacts can still decrypt.

---

## 4. Upload & Storage

### 4.1 Known Gaps

#### Gap: Upload Retry Has Limits

**Current behavior:** Chunks retry up to N times, then marked failed.

**Risk:** On very poor connections, some chunks may not upload.

**Mitigation:** Local backup manager preserves chunks for later retry.

---

#### Gap: registerVideo() Does Not Retry

**Current behavior:** registerVideo() (POST /videos) is called once in a fire-and-forget coroutine. If it fails (no internet at recording start), the server video ID is never created. Chunk uploads fail with 404 (no target). WorkManager retries chunks on restart but not video registration.

**Risk:** Recording starts without internet → video never registered → chunks queue forever with no server target.

**Fix:** Task #102 — registerVideo() retries on network restoration with same pattern as chunk uploads.

---

#### Gap: completeVideo() Only Fires in stopRecording()

**Current behavior:** If recording is interrupted (app killed, phone destroyed), completeVideo() never fires. Video status stays "uploading" and total_chunks stays null.

**Impact (current):** Video is invisible to share recipients — /access filters to status = 'complete'.

**Fix:** Task #102 — Remove completion gate. Show all videos with wrapped_library_key regardless of status. completeVideo() becomes a "recording finished" marker, not a viewing gate.

---

#### Gap: client_id Leaks Recording Time

**Current behavior:** client_id format is `20260201-143052-a7b3-m0800` — plaintext date, time, timezone stored in DB. Even after removing created_at, anyone with DB access knows exactly when the recording happened.

**Fix:** Task #101 — Change client_id to random identifier. It's only used as a key-lookup mapping.

---

#### Gap: Thumbnail Only Available on Complete Videos

**Current behavior (after #102):** Thumbnail is only set when completeVideo() fires (includes thumbnail in encrypted_metadata update).

**Impact:** Incomplete recordings (phone destroyed mid-stream) show GPS + timestamp in the share list but no thumbnail. Acceptable — critical data (location, time, decryption key) available from createVideo().

**Documented risk:** Not a gap to fix, accepted tradeoff for simplicity.

---

### 4.2 Security Considerations

**Encryption before upload:** Verified - plaintext never leaves device. See `validation-outbound-flow.md`.

**Ed25519 signature limitations:** Current signing key is app-generated. Proves consistency (same source signed all chunks) but NOT provenance (not yet hardware-attested). Tasks #104-106 address this pre-MVP.

---

## 5. Playback

### 5.1 Known Gaps

#### Gap: No Offline Playback

**Current behavior:** Videos stream from server. No download-for-offline.

**Priority:** P3 (future feature)

---

#### Gap: Web Viewer Has No Tests

**Current behavior:** Zero test coverage for web viewer.

**Fix:** Task #80 - Web viewer test suite (P0)

---

#### Gap: Incomplete Videos Not Viewable

**Current behavior:** Share recipients only see videos with status = 'complete'. Incomplete recordings (phone destroyed mid-stream) are invisible.

**Fix:** Task #102 — Remove completion gate. Show all videos regardless of status.

---

#### Gap: No Incomplete Video UX

**Current behavior (after #102):** Incomplete videos will appear in list but have no visual indicator.

**Fix:** Task #102 scope includes:
- Card: "Incomplete" badge
- Post-roll: "End of available footage" message
- 0-chunk videos: show metadata but no play button

---

### 5.2 Security Considerations

**Memory-only decryption:** Verified - decrypted video stays in memory (ArrayBuffer/Blob), never written to disk/localStorage.

---

## 6. Trusted Contacts

### 6.1 Known Gaps

#### Gap: No Contact Management UI (Web)

**Current behavior:** Web viewer can view shares but cannot manage contacts. Android only.

**Priority:** P3

---

#### Gap: Contact Deletion Doesn't Revoke Shares

**Current behavior:** Deleting a contact doesn't automatically revoke their share tokens.

**Risk:** Deleted contact may still have valid share links.

**Mitigation:** Sharer should manually revoke shares before deleting contact.

---

## 7. Emergency Alerts

### 7.1 Known Gaps

#### Gap: No Push Notifications

**Current behavior:** Emergency alerts logged on backend, but no FCM/APNS push to contacts.

**Enhancement:** Task #30 - Notification system

---

#### Gap: Location Optional

**Current behavior:** Location included only if permission granted. Alert works without it.

**Design decision:** Privacy-first - never require location.

---

## 8. Recovery

### 8.1 Known Gaps

#### Gap: Recovery Key UI Hidden

**Current behavior:** Recovery button sometimes not visible on certain devices.

**Status:** Deferred - see Task #9

---

#### Gap: Old Videos Lost After Password Reset

**Current behavior:** Password reset generates new keypair. Old videos encrypted with old key become inaccessible.

**Mitigation:** Trusted contacts with wrapped keys can still decrypt.

**Documentation:** Needs clear user warning in UI.

---

## Related Documents

- [Architecture Spec](../specs/architecture-overview.md) - System architecture (canonical)
- [Decisions Log](../specs/decisions-log.md) - Security decisions (canonical)
- [pre-production-checklist.md](../process/pre-production-checklist.md) - Items to enable before launch
- [validation-*.md](../research/) - Detailed validation findings

---

## Changelog

| Date | Change |
|------|--------|
| 2026-02-04 | Initial creation from sharing flow validation |
| 2026-02-06 | Added: registerVideo retry gap, completeVideo gate gap, client_id leak, thumbnail timing, share scope clarity, revocation limitation, incomplete video playback |
