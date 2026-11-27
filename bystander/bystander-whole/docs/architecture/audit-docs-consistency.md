# Documentation Consistency Audit

**Date:** 2026-02-07
**Source:** Phase 2 system audit - documentation cross-reference
**Agent:** Claude Opus 4.6
**Files read:** 40+ files across both repositories

## Contradictions Between Documents: 14

### CRITICAL (7)

**C1: Recovery Mechanism — Three Incompatible Models**
Six documents describe four different recovery architectures (recovery passphrase, social recovery + Block Store only, device public key, password-derived master key). After D5/D7/D10 are decided, every document must be updated or marked SUPERSEDED.

**C2: Identity Model — "No User Database" vs. Email+Password Accounts**
ARCHITECTURE.md (archived) and VIDEO-THESIS.md (archived): "No traditional accounts," "No user database." Actual implementation: traditional email+password accounts with user IDs linked to videos.

**C7: Password Hashing — bcrypt vs. Argon2id vs. PBKDF2**
Privacy policy claims bcrypt. SECURITY.md (archived) claims Argon2id. Actual implementation now Argon2id (m=19456, t=3, p=1). PBKDF2 fallback removed.

**C8: Sharing Architecture — Three Coexisting Models**
Per-contact AES-256 via inboxes, X25519 re-encryption, and library key model all described in different docs. Library sharing gives contacts ONE key for ALL videos, contradicting per-video wrapping in SECURITY.md.

**C10: Server Knowledge — "Cannot Link Users to Videos" vs. videos.user_id**
ARCHITECTURE.md: "Cannot enumerate user's videos." Database: `videos.user_id` column. Subpoena response matrix is factually incorrect. SECURITY.md: "No owner_id columns." Reality: `shares.owner_id` exists.

**N1: SECURITY.md Describes a Different Architecture**
Claims Argon2id (it's PBKDF2), X25519 only (library key also exists), "no owner_id columns" (shares.owner_id exists), device attestation (not implemented), RFC 3161 timestamps (not implemented).

**N2: ARCHITECTURE.md and VIDEO-THESIS.md Describe a Product Never Built**
No user database, decoupled metadata, discovery system, dead-man's switch, no email — none of this was built. Current implementation is fundamentally different.

### HIGH (3)

**C9:** Email required and verified vs. ARCHITECTURE.md (archived) saying "Email: No"
**C11:** PRIVACY-REDLINES.md says "Contact list must never leave device" vs. DECISION-LOG (archived) D28 says "encrypted backup to server"
**C12:** Privacy policy says "We do not request location permissions" vs. D10 says location ON by default, GPS in chunks

### MODERATE (4)

**C3:** Storage cap 2GB vs 5GB across docs
**C4:** iOS-first specs but Android actually built
**C5:** Invite expiration 48 hours vs 7 days
**C14:** LIBRARY-SHARING-IMPLEMENTATION uses Node.js Buffer but says Workers don't have Buffer

### LOW (2)

**C6:** Contact limit 3 vs 5
**C13:** Chunk size strategy inconsistent

## Legal Blockers (3)

**L1: Privacy Policy Contains Multiple False Statements (CRITICAL)**
- Claims bcrypt (actually PBKDF2)
- Claims no location permissions (actually GPS in chunks, D10 ON by default)
- Missing disclosures: emergency alerts, recovery mechanism, device attestation, contact backup
- Must fix before any public release

**L3: Account Deletion Not Implemented (CRITICAL)**
- Both app stores require it. GDPR Article 17 requires it.
- Research exists but no spec, no task, no timeline.

**L4: No User Report/Block Mechanism (HIGH)**
- Both app stores require it. No implementation, no spec, no task.

## Unmitigated Risks (7)

| # | Risk | Severity | Status |
|---|------|----------|--------|
| R1 | Single library key = total compromise on contact breach | CRITICAL | Unmitigated, deferred |
| R2 | PBKDF2 brute-forceable on server | HIGH | Known, no resolution path |
| R3 | Video key wrapping at END not START (crash = permanent loss) | CRITICAL | Task #102 blocked on architecture |
| R4 | Subpoena response matrix factually incorrect | CRITICAL | Must be rewritten |
| R5 | All 10 security tickets empty | HIGH | No security risk tracking |
| R6 | 0% test coverage for security-critical code | HIGH | Known |
| R7 | No certificate pinning | HIGH | Not in any spec or task |

## Business/Planning Implications (5)

**P1:** "Building the wrong thing" risk — only 1 user interview, need 5-8. LEARNING-PLAN Stage 0 unresolved.
**P2:** Cost model assumes 2GB free tier, MVP spec says 5GB — 2.5x cost difference
**P3:** Conversion benchmarks assume 7-day retention, DECISION-INVENTORY says 30 days
**P4:** iOS alert app and Android video app share no infrastructure
**P5:** Pricing tiers reference web viewer but beta is app-only

## Root Cause

Aspirational architecture docs were written first. A prototype took a different path. Aspirational docs were never updated. Legal docs reference aspirational architecture. New specs describe actual architecture. Old specs reference even older architecture (iOS-first).

**No single document accurately describes the current system.**

## Documents Requiring Update After D1-D14

| Document | Action |
|----------|--------|
| ARCHITECTURE.md | Rewrite to match actual + decisions |
| VIDEO-THESIS.md | Mark SUPERSEDED or rewrite |
| SECURITY.md | **ARCHIVED** (2026-02-10) |
| privacy-policy.md | Correct false statements, add disclosures — **STILL TODO** |
| terms-of-service.md | Remove web viewer if app-only — **STILL TODO** |
| DECISION-LOG.md | **ARCHIVED** (2026-02-10) |
| DECISION-INVENTORY.md | **ARCHIVED** (2026-02-10) |
| MVP-REQUIREMENTS.md | **ARCHIVED** (2026-02-10) |
| PRIVACY-REDLINES.md | Reconcile with current decisions — **STILL TODO** |
| technical-spec.md | **ARCHIVED** (2026-02-10) |
| MVP-BUILD-SPEC.md | **ARCHIVED** (2026-02-10) |
