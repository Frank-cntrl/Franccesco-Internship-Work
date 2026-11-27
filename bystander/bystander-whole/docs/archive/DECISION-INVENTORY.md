# Witness Decision Inventory

**Purpose:** Master index of all architectural, security, and product decisions. Any changes to these values require updating this inventory and explicit approval.

**Last Updated:** 2026-02-02
**Maintainer:** Architecture team

---

## Overview

This document serves as a single source of truth for all critical decisions made during Witness development. Every architectural parameter, security setting, product constraint, and rate limit is tracked here with:
- The chosen value
- The rationale (source document)
- The date of decision
- Who approved it (documented in source)
- Impact level (critical/high/medium/low)

**Rule:** Any change to a value marked **CRITICAL** or **HIGH** requires:
1. Updating this inventory
2. Explicit approval from the team
3. Documenting the change rationale in the source decision document

---

## Core Product Decisions

| Decision | Value | Category | Source Doc | Date | Approved By | Impact |
|----------|-------|----------|-----------|------|-------------|--------|
| **Product Name** | Witness (not Tribune) | Product/Brand | CLAUDE.md | 2026-02-02 | the team | High |
| **Core Value Prop** | Real-time encrypted video upload | Product | CLAUDE.md | 2026-02-02 | the team | Critical |
| **Target User #1** | Activists & protesters | Product | CLAUDE.md | 2026-02-02 | the team | High |
| **Target User #2** | Journalists in hostile environments | Product | CLAUDE.md | 2026-02-02 | the team | High |
| **Target User #3** | Immigrants documenting enforcement | Product | CLAUDE.md | 2026-02-02 | the team | High |
| **Mobile Platform Priority** | iOS first, then Android | Product/Tech | CLAUDE.md | 2026-02-02 | the team | High |
| **Backend Stack** | Cloudflare Workers + D1 + R2 | Tech | CLAUDE.md | 2026-02-02 | the team | Critical |

---

## Pricing & Tier Constraints

| Decision | Value | Category | Source Doc | Date | Approved By | Impact |
|----------|-------|----------|-----------|------|-------------|--------|
| **Free Tier - Storage Limit** | 2 GB hard cap | Business | CLAUDE.md | 2026-02-02 | the team | Critical |
| **Free Tier - Retention** | 7 days auto-delete | Business | CLAUDE.md | 2026-02-02 | the team | High |
| **Free Tier - Daily Upload Limit** | 2 GB/day max | Business | CLAUDE.md | 2026-02-02 | the team | High |
| **Free Tier - Max Users** | 10,000 hard cap | Business | CLAUDE.md | 2026-02-02 | the team | Critical |
| **Free Tier - Trusted Contacts** | 3 maximum (D21) | Business | DECISION-LOG.md | 2026-02-02 | the team | High |
| **Standard Tier - Storage** | 20 GB unlimited retention | Business | CLAUDE.md | 2026-02-02 | the team | High |
| **Standard Tier - Price** | $3/month | Business | CLAUDE.md | 2026-02-02 | the team | High |
| **Pro Tier - Storage** | 100 GB unlimited retention | Business | CLAUDE.md | 2026-02-02 | the team | High |
| **Pro Tier - Price** | $9/month | Business | CLAUDE.md | 2026-02-02 | the team | High |
| **Free Tier Conversion Target** | 1% free-to-paid | Business | CLAUDE.md | 2026-02-02 | the team | Medium |
| **Paid Tier Mix** | 95% Standard / 5% Pro | Business | CLAUDE.md | 2026-02-02 | the team | Medium |

---

## Encryption & Security Parameters

| Decision | Value | Category | Source Doc | Date | Approved By | Impact |
|----------|-------|----------|-----------|------|-------------|--------|
| **Video Encryption** | AES-256-GCM | Security | CLAUDE.md | 2026-02-02 | the team | Critical |
| **Key Derivation Algorithm** | PBKDF2-SHA256 (Argon2id reserved) | Security | auth-system.md | 2026-02-02 | the team | Critical |
| **PBKDF2 Iterations** | 100,000 | Security | auth-system.md | 2026-02-02 | the team | Critical |
| **PBKDF2 Salt Length** | 32 bytes (256 bits) | Security | auth-system.md | 2026-02-02 | the team | High |
| **PBKDF2 Output Length** | 32 bytes (256 bits) | Security | auth-system.md | 2026-02-02 | the team | High |
| **JWT Access Token Lifetime** | 15 minutes | Security | auth-system.md | 2026-02-02 | the team | High |
| **JWT Refresh Token Lifetime** | 7 days | Security | auth-system.md | 2026-02-02 | the team | High |
| **Email Encryption** | AES-256-GCM at rest | Security | pii-protection.md | 2026-02-02 | the team | High |
| **Email Lookup** | HMAC-SHA256 (deterministic) | Security | pii-protection.md | 2026-02-02 | the team | High |
| **Password Hashing** | PBKDF2-SHA256, 100K iterations | Security | auth-system.md | 2026-02-02 | the team | Critical |
| **Chunk Encryption** | Per-chunk AES-256-GCM key | Security | CLAUDE.md | 2026-02-02 | the team | Critical |

---

## Video Recording & Streaming

| Decision | Value | Category | Source Doc | Date | Approved By | Impact |
|----------|-------|----------|-----------|------|-------------|--------|
| **Video Codec** | H.264 | Tech | CLAUDE.md | 2026-02-02 | the team | High |
| **Default Resolution** | 1080p | Tech | CLAUDE.md | 2026-02-02 | the team | Medium |
| **First Chunk Duration** | 2 seconds | Tech | CLAUDE.md | 2026-02-02 | the team | High |
| **Subsequent Chunk Duration** | 5-10 seconds | Tech | CLAUDE.md | 2026-02-02 | the team | High |
| **Chunk Strategy** | Adaptive sizing based on network (future) | Tech | CLAUDE.md | 2026-02-02 | the team | Medium |
| **Location Metadata Default** | ON (user can disable) (D10) | Product/Privacy | DECISION-LOG.md | 2026-02-02 | the team | High |
| **Delete Protection** | Account password required, no biometric bypass (D13) | Security/UX | DECISION-LOG.md | 2026-02-02 | the team | High |

---

## Trusted Contacts & Sharing

| Decision | Value | Category | Source Doc | Date | Approved By | Impact |
|----------|-------|----------|-----------|------|-------------|--------|
| **Primary Sharing Model** | Pre-sharing: contacts auto-get all recordings (D6) | Product | DECISION-LOG.md | 2026-02-02 | the team | Critical |
| **Emergency Trigger** | 3-second button hold to record + alert (D8) | UX | DECISION-LOG.md | 2026-02-02 | the team | High |
| **Contact Notification Frequency** | Emergency trigger only, not every recording (D9) | Product | DECISION-LOG.md | 2026-02-02 | the team | High |
| **Pending Contact Access** | Retroactive access when they accept (D19) | Product | DECISION-LOG.md | 2026-02-02 | the team | Medium |
| **Emergency Alert Delivery** | Push notification + SMS fallback (D20) | Product/Tech | DECISION-LOG.md | 2026-02-02 | the team | High |
| **Max Free Tier Contacts** | 3 trusted contacts (D21) | Business | DECISION-LOG.md | 2026-02-02 | the team | High |
| **Contacts Can Re-Share** | No (D22) | Security/Product | DECISION-LOG.md | 2026-02-02 | the team | High |
| **Invite Delivery Method** | User sends via OS share sheet (D25) | Security/UX | DECISION-LOG.md | 2026-02-02 | the team | Critical |
| **Inboxes Per Contact** | One inbox per contact (D26) | Architecture | DECISION-LOG.md | 2026-02-02 | the team | High |
| **Download Tracking** | Per inbox, not per identity (D27) | Privacy | DECISION-LOG.md | 2026-02-02 | the team | Medium |
| **Invite Expiration** | 7 days (D15 deferred, recommend MVP) | Security | TRUSTED-CONTACTS-SPEC.md | 2026-02-02 | the team | High |

---

## Key Recovery & Backup

| Decision | Value | Category | Source Doc | Date | Approved By | Impact |
|----------|-------|----------|-----------|------|-------------|--------|
| **Key Recovery - Primary** | User-generated 12+ word recovery passphrase (D4 Revised) | Security | DECISION-LOG.md | 2026-02-02 | the team | Critical |
| **Key Recovery - Secondary** | Trusted contact escrow (MVP, not post-MVP) (D4 Revised) | Security | DECISION-LOG.md | 2026-02-02 | the team | High |
| **Key Recovery - Tertiary** | Platform keystore backup (best-effort) (D4 Revised) | Security | DECISION-LOG.md | 2026-02-02 | the team | Medium |
| **Backup Verification Test** | Active verification on setup + each launch (D23) | Security/UX | DECISION-LOG.md | 2026-02-02 | the team | High |
| **Backup Verification Method** | Write/read test secret to Keystore (D23) | Security | DECISION-LOG.md | 2026-02-02 | the team | High |
| **Contact List Backup** | Encrypted backup to server (D28) | Architecture | DECISION-LOG.md | 2026-02-02 | the team | High |

---

## Authentication & Identity

| Decision | Value | Category | Source Doc | Date | Approved By | Impact |
|----------|-------|----------|-----------|------|-------------|--------|
| **Account Identifier** | Email address | Identity | DECISION-LOG.md (D29) | 2026-02-02 | the team | High |
| **Email Requirement** | Required for MVP (D29) | Identity | DECISION-LOG.md | 2026-02-02 | the team | High |
| **Email Verification** | Required (TBD implementation) | Identity | DECISION-LOG.md | 2026-02-02 | the team | Medium |
| **Burner Email Policy** | Acceptable, not verified | Identity/Privacy | DECISION-LOG.md (D29) | 2026-02-02 | the team | Medium |
| **Anonymous Email Mode** | Post-MVP option (D29) | Privacy | DECISION-LOG.md | 2026-02-02 | the team | Low |
| **Social Graph Storage** | Anonymous inboxes only - we don't store user→contact (D24) | Privacy/Security | DECISION-LOG.md | 2026-02-02 | the team | Critical |
| **Viewing Architecture** | App-only for beta, web viewer deferred (D1) | Product/Tech | DECISION-LOG.md | 2026-02-02 | the team | High |

---

## Permissions & Onboarding

| Decision | Value | Category | Source Doc | Date | Approved By | Impact |
|----------|-------|----------|-----------|------|-------------|--------|
| **Permission Request Timing** | Camera + mic + location in onboarding (D11) | UX/Security | DECISION-LOG.md | 2026-02-02 | the team | High |
| **Home Screen Design** | Record button dominant, small library link (D3) | UX | DECISION-LOG.md | 2026-02-02 | the team | High |
| **Record-on-Launch Widget** | Yes, MVP (D14) | UX | DECISION-LOG.md | 2026-02-02 | the team | Medium |

---

## Abuse Prevention & Rate Limits

| Decision | Value | Category | Source Doc | Date | Approved By | Impact |
|----------|-------|----------|-----------|------|-------------|--------|
| **Abuse Prevention - Primary** | Device attestation (iOS App Attest, Android Play Integrity) (D31) | Security | DECISION-LOG.md | 2026-02-02 | the team | Critical |
| **Abuse Prevention - Fallback** | Email verification (for rooted/custom ROM ~1-3%) (D31) | Security | DECISION-LOG.md | 2026-02-02 | the team | High |
| **Signup Rate Limit** | 5 signups per IP per day | Security | DECISION-LOG.md (D31) | 2026-02-02 | the team | High |
| **Login Rate Limit** | 5 attempts per 15 minutes per email | Security | auth-system.md | 2026-02-02 | the team | High |
| **Auth Signup Rate Limit** | 3 attempts per 1 hour per IP | Security | auth-system.md | 2026-02-02 | the team | High |
| **Auth Refresh Rate Limit** | 10 attempts per 1 minute per user | Security | auth-system.md | 2026-02-02 | the team | Medium |

---

## PII & Privacy

| Decision | Value | Category | Source Doc | Date | Approved By | Impact |
|----------|-------|----------|-----------|------|-------------|--------|
| **IP Address Logging** | NOT logged at application layer (pii-protection.md) | Privacy | pii-protection.md | 2026-02-02 | the team | High |
| **PII Encryption Key** | Cloudflare Workers secret, 256-bit | Security | pii-protection.md | 2026-02-02 | the team | Critical |
| **Email Lookup Key** | Cloudflare Workers secret, 256-bit | Security | pii-protection.md | 2026-02-02 | the team | Critical |
| **Auth Event Log Retention** | 30 days | Compliance | pii-protection.md | 2026-02-02 | the team | Medium |
| **Audit Log Retention** | 90 days | Compliance | pii-protection.md | 2026-02-02 | the team | Medium |
| **Account Soft Delete Period** | 30 days before hard delete | Compliance | pii-protection.md | 2026-02-02 | the team | High |
| **Backup Retention** | 30 days (Cloudflare D1 default) | Compliance | pii-protection.md | 2026-02-02 | the team | Medium |
| **D1 Backup Encryption** | Not encrypted (future enhancement) | Security | pii-protection.md | 2026-02-02 | the team | Low |

---

## Backend Infrastructure

| Decision | Value | Category | Source Doc | Date | Approved By | Impact |
|----------|-------|----------|-----------|------|-------------|--------|
| **Backend Framework** | Hono (T2) | Tech | DECISION-LOG.md | 2026-02-02 | the team | High |
| **Database** | Cloudflare D1 | Tech | CLAUDE.md | 2026-02-02 | the team | Critical |
| **Object Storage** | Cloudflare R2 | Tech | CLAUDE.md | 2026-02-02 | the team | Critical |
| **Session Strategy** | JWT (stateless) + D1 refresh tokens (T3) | Tech | DECISION-LOG.md | 2026-02-02 | the team | High |
| **Payment Provider** | Stripe | Tech | CLAUDE.md | 2026-02-02 | the team | High |
| **Email Service** | Resend or Postmark | Tech | CLAUDE.md | 2026-02-02 | the team | Medium |

---

## Network & Reliability Parameters

| Decision | Value | Category | Source File | Line | Date | Status | Impact |
|----------|-------|----------|-------------|------|------|--------|--------|
| **Max Upload Retries (Normal)** | 10 attempts | Reliability | RetryPolicy.kt | 31 | 2026-02-02 | Needs Decision | High |
| **Max Upload Retries (Hostile)** | 25 attempts | Reliability | RetryPolicy.kt | 32 | 2026-02-02 | Needs Decision | High |
| **Hostile Network Failure Threshold** | 50% failure rate | Reliability | UploadManager.kt | 43 | 2026-02-02 | Needs Decision | High |
| **Hostile Network Recovery Threshold** | 20% failure rate | Reliability | UploadManager.kt | 44 | 2026-02-02 | Needs Decision | High |
| **Upload Queue Capacity** | 50 chunks | Reliability | UploadManager.kt | 36 | 2026-02-02 | Needs Decision | High |
| **Upload Timeout Minimum** | 30 seconds | Reliability | NetworkSpeedTracker.kt | 34 | 2026-02-02 | Needs Decision | High |
| **Upload Timeout Maximum** | 5 minutes (300s) | Reliability | NetworkSpeedTracker.kt | 35 | 2026-02-02 | Needs Decision | High |
| **Proactive Token Refresh Window** | 5 minutes before expiry | Auth/Reliability | ChunkUploader.kt | 38 | 2026-02-02 | Needs Decision | High |
| **Minimum Token Refresh Interval** | 10 seconds | Auth/Security | TokenRefreshManager.kt | 55 | 2026-02-02 | Needs Decision | High |
| **Token Expiry Buffer** | 30 seconds | Auth/Security | TokenManager.kt | 144 | 2026-02-02 | Needs Decision | High |
| **Password Reset Token Expiry** | 15 minutes | Auth/Security | auth.ts | 528 | 2026-02-02 | Needs Decision | High |

**Rationale Notes (to be filled after review):**
- Hostile mode thresholds (50%/20%): Critical for protest scenarios where network is unreliable or jammed. Needs field testing to validate these trigger points.
- Upload retries (10/25): Higher retries in hostile mode prioritize evidence preservation over battery. Tradeoff needs explicit approval.
- Upload timeouts (30s-5min): Balance between giving slow uploads time vs. not hanging indefinitely. 5min max may feel like app is frozen.
- Token refresh (5min proactive, 10s minimum): Prevents auth failures during recording. Values need security review.
- Password reset (15min): Short enough to limit abuse, long enough for email delivery delays.

---

## Encoding Parameters

| Decision | Value | Category | Source File | Line | Date | Status | Impact |
|----------|-------|----------|-------------|------|------|--------|--------|
| **Video Bitrate** | 10 Mbps | Encoding | VideoEncoder.kt | 28 | 2026-02-02 | Documented (CLAUDE.md reference) | Medium |
| **Video Frame Rate** | 30 fps | Encoding | VideoEncoder.kt | 27 | 2026-02-02 | Needs Documentation | Medium |
| **Keyframe Interval** | 2 seconds | Encoding | VideoEncoder.kt | 29 | 2026-02-02 | Documented (aligns with chunk boundary) | High |
| **Audio Sample Rate** | 44.1 kHz | Encoding | AudioEncoder.kt | 24 | 2026-02-02 | Needs Documentation | Medium |
| **Audio Bitrate** | 128 kbps | Encoding | AudioEncoder.kt | 27 | 2026-02-02 | Needs Documentation | Medium |

**Rationale Notes:**
- Keyframe interval (2s): Aligns with first chunk duration for clean segment boundaries. Enables seeking in viewers.
- Bitrates: Balance quality (evidence must be usable) vs. upload speed (real-time streaming requires reasonable file sizes).

---

## UX Timings

| Decision | Value | Category | Source File | Line | Date | Status | Impact |
|----------|-------|----------|-------------|------|------|--------|--------|
| **Emergency Hold Duration** | 3 seconds | UX/Safety | HomeActivity.kt | 66 | 2026-02-02 | Documented (DECISION-LOG D8) | High |
| **Stop Recording Hold Threshold** | 500ms | UX | HomeActivity.kt | 356 | 2026-02-02 | Needs Decision | Medium |
| **Button Debounce Period** | 500ms | UX | HomeActivity.kt | 119 | 2026-02-02 | Needs Decision | Medium |
| **Light Haptic Duration** | 50ms | UX | HomeActivity.kt | 470 | 2026-02-02 | Needs Documentation | Low |
| **Strong Haptic Duration** | 200ms | UX | HomeActivity.kt | 472 | 2026-02-02 | Needs Documentation | Low |
| **Recording Pulse Animation** | 800ms | UX | HomeActivity.kt | 636 | 2026-02-02 | Needs Documentation | Low |
| **Upload Completion Timeout** | 30 seconds | UX/Reliability | RecordingSession.kt | 593 | 2026-02-02 | Needs Decision | Medium |
| **Location Timeout** | 2 seconds | UX/Emergency | EmergencyAlertService.kt | 37 | 2026-02-02 | Needs Decision | Medium |

**Rationale Notes:**
- Stop recording threshold (500ms): Prevents accidental stops. May need adjustment based on user testing.
- Upload completion timeout (30s): How long to wait for uploads when stopping recording. Critical for evidence preservation.

---

## Storage Thresholds

| Decision | Value | Category | Source File | Line | Date | Status | Impact |
|----------|-------|----------|-------------|------|------|--------|--------|
| **Storage Warning Threshold** | 500 MB | UX/Storage | LocalBackupManager.kt | 39 | 2026-02-02 | Needs Decision | High |
| **Storage Critical Threshold** | 100 MB | UX/Storage | LocalBackupManager.kt | 40 | 2026-02-02 | Needs Decision | High |

**Rationale Notes:**
- Warning at 500 MB: User notification to free space. Must be high enough to record one meaningful video.
- Critical at 100 MB: Block recording to prevent data loss. At 10 Mbps, this is ~80 seconds of video.

---

## PIN & Local Security

| Decision | Value | Category | Source File | Line | Date | Status | Impact |
|----------|-------|----------|-------------|------|------|--------|--------|
| **Max Failed PIN Attempts** | 3 attempts | Security | PinManager.kt | 25 | 2026-02-02 | Needs Decision | High |
| **PIN Length Minimum** | 4 digits | Security | PinManager.kt | 28 | 2026-02-02 | Needs Decision | High |
| **PIN Length Maximum** | 6 digits | Security | PinManager.kt | 29 | 2026-02-02 | Needs Decision | High |

**Rationale Notes:**
- 3 attempts before lockout: Standard security practice. Must balance protection against lockout frustration in emergency scenarios.
- 4-6 digit PIN: Balances memorability vs. security. 4 digits is 10,000 combinations; 6 is 1,000,000.

---

## Hosting & Deployment

| Decision | Value | Category | Source Doc | Date | Approved By | Impact |
|----------|-------|----------|-----------|------|-------------|--------|
| **Platform** | Cloudflare Workers (serverless) | Tech | CLAUDE.md | 2026-02-02 | the team | Critical |
| **R2 Storage Cost** | $0.015/GB/month | Business | CLAUDE.md | 2026-02-02 | the team | Medium |
| **R2 Egress Cost** | Free | Business | CLAUDE.md | 2026-02-02 | the team | Medium |
| **R2 Ingress Cost** | Free | Business | CLAUDE.md | 2026-02-02 | the team | Medium |
| **Workers Cost** | $0.30/M requests after 10M free | Business | CLAUDE.md | 2026-02-02 | the team | Medium |
| **D1 Write Cost** | $0.75/M writes | Business | CLAUDE.md | 2026-02-02 | the team | Medium |

---

## UX & Visual Design

| Decision | Value | Category | Source Doc | Date | Approved By | Impact |
|----------|-------|----------|-----------|------|-------------|--------|
| **Visual Identity Tone** | Calm, premium, elegant with confident undertones (D2) | UX/Brand | DECISION-LOG.md | 2026-02-02 | the team | Medium |
| **Recording is Primary** | Home screen optimization for record (D3) | UX | DECISION-LOG.md | 2026-02-02 | the team | High |

---

## Deferred Decisions (Post-MVP)

These decisions are explicitly deferred and will be revisited:

| ID | Decision | Deferred To | Reason | Source |
|----|----------|-------------|--------|--------|
| D15 | Share link expiration details | Post-MVP | Default 7 days is working; extend options later | DECISION-LOG.md |
| D17 | Thumbnail generation | Post-MVP | Generate on-device only for now | DECISION-LOG.md |
| D18 | Screen lock during recording | MVP | Prevent lock during recording (simpler) | DECISION-LOG.md |
| — | No-email "Anonymous Mode" | Post-MVP | Launch with email, add privacy option later | DECISION-LOG.md (D29) |
| — | Web viewer for contacts | Post-launch | App-only sufficient for beta | DECISION-LOG.md (D1) |
| — | Contact removal key regeneration | Post-MVP | Revoke-only is simpler; downloaded videos can't be revoked | DECISION-LOG.md |
| — | Contact groups | Post-MVP | Single contact adds complexity | TRUSTED-CONTACTS-SPEC.md |
| — | Hidden contacts (DV safety) | Post-MVP | Requires DV advocacy org consultation | TRUSTED-CONTACTS-SPEC.md |
| — | Trusted contact escrow | MVP moved to MVP | Now MVP (D4 Revised) | DECISION-LOG.md |

---

## Financial Projections (Reference)

| Metric | Value | Source | Notes |
|--------|-------|--------|-------|
| **10K Users - Free Tier** | 9,900 users | CLAUDE.md | Conservative model |
| **10K Users - Paid Tier** | 100 users (1% conversion) | CLAUDE.md | Conservative model |
| **10K Users - Monthly Revenue** | ~$330/mo | CLAUDE.md | 95% Standard ($285) + 5% Pro ($45) |
| **10K Users - Monthly Cost** | ~$300/mo | CLAUDE.md | Cloudflare R2/Workers/D1 |
| **10K Users - Monthly Margin** | +$30/mo | CLAUDE.md | Breakeven at scale |
| **100K Users - Worst Case Storage** | 200 TB = $3,000/mo | CLAUDE.md | Viral scenario |
| **100K Users - Revenue (2% conversion)** | $3,300/mo | CLAUDE.md | Profitable even at scale |
| **Free Tier Sponsor Model** | $36/year per user | CLAUDE.md | ACLU/EFF funding |

---

## Change Control Process

### For CRITICAL Decisions

**If you need to change a CRITICAL value:**

1. **Document the change request** in a new decision document or update to DECISION-LOG.md
2. **Include:**
   - What value is changing (old → new)
   - Why it's changing (technical, business, security)
   - Impact analysis (what breaks, what improves)
   - Implementation plan
3. **Get explicit approval from the team** before implementing
4. **Update this inventory** with the new value and date
5. **Notify the team** via commit message + documentation

### For HIGH Decisions

Same process as CRITICAL, but the team may delegate approval to tech lead depending on nature.

### For MEDIUM Decisions

Can be changed with team consensus and documentation, but update this inventory.

### For LOW Decisions

Can be changed with documentation; update inventory at end of sprint.

---

## Compliance Checklist

This inventory satisfies:

- [x] **CLAUDE.md § Communication & Collaboration #5** — "Persist feedback to the right place"
- [x] **CLAUDE.md § Working Style** — "Decisions locked before implementation"
- [x] **CLAUDE.md § Feature Development SOP** — "Lock decisions before implementing"
- [x] **Project Values § 4** — "Evidence matters; document everything"

---

## Related Documents

- `docs/DECISION-LOG.md` — Full reasoning and alternatives for each decision
- `docs/architecture/auth-system.md` — Authentication parameters
- `docs/architecture/pii-protection.md` — Privacy & security details
- `docs/specs/TRUSTED-CONTACTS-SPEC.md` — Feature-specific decisions
- `CLAUDE.md` — Project context and working principles
- `docs/MVP-REQUIREMENTS.md` — MVP scope and technical requirements

---

## How to Use This Inventory

### When Starting a Task

1. **Check this inventory** for any values you'll be working with
2. **If not listed**, add it with reasoning (MEDIUM impact by default)
3. **If CRITICAL/HIGH and missing**, escalate to the team

### When Making Architectural Decisions

1. **Document the decision** in the appropriate source doc (DECISION-LOG.md for cross-cutting, feature spec for local)
2. **Add the decision here** in the relevant section
3. **Note the impact level** (critical/high/medium/low)
4. **Get approval** before implementing (esp. CRITICAL/HIGH)

### When Reviewing Code

1. **Check this inventory** for any hardcoded values
2. **Ensure they match this list** (or update if they've changed)
3. **Flag mismatches** as tech debt or bugs

### When Onboarding New Team Members

1. **Share this document first** — It's the executive summary
2. **Then reference specific decision docs** for deep dives
3. **Highlight CRITICAL decisions** so they understand what moves require approval

---

*This document is the authoritative source for all active architectural decisions in Witness.*
*Last audit: 2026-02-02*
*Next review: TBD (recommend quarterly or before each major milestone)*
