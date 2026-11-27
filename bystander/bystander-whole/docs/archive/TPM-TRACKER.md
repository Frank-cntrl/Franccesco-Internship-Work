# Witness TPM Tracker

**Last updated:** 2026-02-02
**Purpose:** Enable session handoff. Decisions live in `DECISION-LOG.md`. Code is source of truth for implementation status.

---

## Decisions Needed (Blockers)

*No blockers. All alpha decisions locked.*

**Recently Locked:**
- D31: Device attestation + email fallback for abuse prevention

**Deferred (not blocking alpha):**
- D30: Billing approach (IAP / Stripe / crypto) — decide before paid tier launch

**Recently Decided:**
- D29: Email required for launch. No-email "Anonymous Mode" post-MVP.
- D4 (revised): Recovery passphrase primary, trusted contact escrow MVP, platform backup tertiary.

**Not blocking — can defer:**
- D15: Share link expiration (default 7 days works)
- D16: Contact removal key handling (revoke-only for MVP)
- D17: Thumbnail generation (placeholder works)
- D18: Screen lock during recording (prevent lock for MVP)

---

## Session Log

### Session 4 (2026-02-02)
Recovery research completed (Signal, WhatsApp, Proton, crypto wallets). Style guide created. 6 app bugs fixed. UX spec vs implementation comparison documented. APK rebuilding.

### Session 3 (2026-02-02)
Anonymous inbox architecture (D24-D28). Backend deployed. Exploring email-free identity — IAP for billing, device attestation for abuse. Open: D29-D31.

### Session 2 (2026-02-02)
UX feedback synthesis. Sharing model confirmed as pre-authorization (D6). Decisions D8-D14 locked.

### Session 1 (2026-02-02)
Full UX design, backend auth, local backup. Decisions D1-D6 locked.

---

## Key Outputs

| Category | File |
|----------|------|
| All decisions | `docs/DECISION-LOG.md` |
| UX design | `docs/ux-research/01-full-ux-design.md` |
| Sharing revision | `docs/ux-research/02-sharing-model-revision.md` |
| Auth architecture | `docs/architecture/auth-system.md` |
| PII protection | `docs/architecture/pii-protection.md` |
| Style guide | `docs/design/STYLE-GUIDE.md` |
| Recovery research | `research/key-recovery-comparison.md` |
| Agent personas | `docs/AGENT-PERSONAS.md` |
| Backend | `witness-validation/backend/` — deployed |
| Android app | `witness-validation/app/` — bug fixes applied, rebuilding |

---

## Protocol

**I decide without asking:** Technical implementation, research methodology, standard patterns, bug fixes.

**I ask before proceeding:** User-facing changes, feature scope, pricing, privacy/security tradeoffs.

**Source of truth:**
- Decisions → `DECISION-LOG.md`
- Implementation status → Code existence
- Open blockers → This tracker
