# Architecture Documentation Consolidation — Requirements

**Created:** CTO Session 3 (2026-02-09)
**Task:** Create single consolidated architecture spec (Option B). Mark old docs SUPERSEDED. Archive, don't delete.

---

## Output

One new architecture spec document organized by component. Replaces ~10 superseded docs as the canonical architecture reference. The decisions log remains the decision journal; this spec is the developer-facing implementation reference.

## Source: Decisions Log

`docs/specs/decisions-log.md` is the source of truth for all 19 decisions + cross-cutting decisions from Sessions 1-3. The new spec translates these into implementable architecture.

**Session 3 additions (not yet in CURRENT-STATE.md):**
- D6 updated: two separate recovery blobs (library key + contact backup)
- Cross-cutting: Social Graph Protection — Inbox Architecture (combined anon sender + anon receiver, capability-based revocation, claim protocol, push_token isolation, scaffolding approach)

## Content to Pull Forward from Superseded Docs

### From SECURITY-MODEL.md
1. **Code file references** — user journey flows have implementation file paths (e.g., `CryptoManager.kt` line numbers). Extract file mappings, discard the flows (they describe old password-derived key architecture). Rewrite flows against decided architecture.
2. **Feature-to-architecture map** — 20 features with code locations and status. Update status against decided architecture, include map.
3. **Data location matrix** — what data lives where, can server read it. Rebuild entirely against D5=B, D8, new inbox architecture, push_token isolation. Core to zero-knowledge claim.
4. **Zero-knowledge boundaries** — what server provably cannot know. Rewrite against decided architecture. Must now include: server cannot identify inbox creators, server cannot join push_token to user identity, server cannot produce social graph.
5. **Chunk encryption envelope** — AES-256-GCM nonce, ciphertext, auth tag. Merge with D13 signed payload structure. Envelope is still valid; plaintext payload is replaced by D13.

### From pii-protection.md
6. **PII inventory table** — what's collected, encryption status, retention, legal basis. Update: remove PBKDF2/encrypted_private_key references, add GPS coordinates, device attestation, push_token (in inboxes table only). Note push_token is NOT linked to user identity.
7. **"Data we do NOT collect" table** — include as-is. Likely still accurate.

### From ARCHITECTURE.md
8. **Problem definitions** — why framing for each component (evidence survival, storage abuse, content protection, sender-recipient unlinkability). Include as the "why" sections. Problems unchanged; solutions changed.
9. **Anonymous storage tokens** — flag as "alternative approach considered, not adopted." Note that combined anon sender + anon receiver achieves the social graph goal with less constraint. Archive concept for future reference.
10. **Chunk duration** — CONFLICT: TECHNICAL-DECISIONS.md says 1s, ARCHITECTURE.md says 2-3s first / 5-10s subsequent, current code (per C2PA spike) uses 2s. Reconcile in new spec. This is a performance/evidence-quality tradeoff not addressed in CTO sessions. Flag as open question.

### From system-edge-cases.md
11. **Edge case catalog** — organized edge cases by feature with current behavior, gaps, security considerations. Pull forward the QUESTIONS, rewrite answers against decided architecture. These are what break in production.

### From situational-discovery.md
12. **Situational discovery constraint** — "architecturally unable to reveal user-to-video mapping." Future feature but constrains current architecture. Include as "don't paint yourself into a corner" note. Current architecture maintains user→video mapping for user's own library; this is a known future tension.

### From TECHNICAL-DECISIONS.md + decisions-2026-02-06.md
13. **~15 valid prior decisions** not revisited in CTO sessions. Include in a "prior decisions" section. Key ones:
    - HEVC codec, CBR bitrate, audio-up fallback, single encode, native playback (media decisions)
    - Cloudflare R2 storage, Workers+D1 backend
    - Library key at registration, wrapped_library_key at createVideo() (resilience)
    - Incomplete videos viewable, remove created_at from API/randomize client_id
    - Versioned JSON metadata schema, GPS observability metric
    - Alert app decisions (iMessage, PIN — separate product, still valid)
    - **Conflict:** Old Decision 5 approved dual signing (inner+outer). CTO Session 2 decided plaintext only (D2/D13). Mark old decision as superseded.

## Docs to Mark SUPERSEDED

Add `[SUPERSEDED]` to title. Add pointer to new spec. Do NOT delete — archive in place.

- `docs/archive/ARCHITECTURE.md` (moved to archive 2026-02-10)
- `docs/archive/SECURITY-MODEL.md` (moved to archive 2026-02-10)
- `docs/archive/KEY-RECOVERY-ARCHITECTURE.md` (moved to archive 2026-02-10)
- `docs/archive/TECHNICAL-DECISIONS.md` (moved to archive 2026-02-10)
- `docs/archive/decisions-2026-02-06.md` (moved to archive 2026-02-10)
- `docs/archive/pii-protection.md` (moved to archive 2026-02-10)

## Docs to Review for Relevance

- `docs/architecture/system-edge-cases.md` — likely superseded but edge case catalog is valuable
- `docs/architecture/situational-discovery.md` — future feature, keep as separate doc or fold constraint into new spec

## New Spec Structure (proposed, from CTO Session 2)

Organized by component, ~10 sections. Exact structure TBD by implementer but should cover:
1. Problem definitions (from ARCHITECTURE.md)
2. Key hierarchy and lifecycle (D17, D5, D3)
3. Evidence and provenance (D1, D2, D13, D14, D4)
4. Sharing and inbox architecture (D8, D11, social graph protection)
5. Recovery (D6, D7, D10)
6. Transport and security (D16)
7. Data lifecycle (D18)
8. Logging and observability (D15)
9. Data location matrix and zero-knowledge boundaries
10. Prior decisions (pulled forward)
11. Future constraints (situational discovery, deferred items)

## Attorney Questions (accumulated, all sessions)

Include in new spec or maintain as separate tracked list:

1. Is platform credential manager data accessible under warrant?
2. Migration legal obligations for existing password-wrapped key blobs?
3. Must per-user prospective logging (Tier 2) exist before pen register order?
4. Warrant canary — should we publish one?
5. Post-deletion metadata buffer duration (30 days provisional)?
6. Preservation hold + deletion conflict under gag order?
7. Is manual preservation hold sufficient for beta?
8. Is documented manual NCMEC process sufficient for beta?
9. COPPA strategy — age gate sufficient?
10. Is Tier 2 legally required to be pre-built?
11. Can a court compel adding authentication to an unauthenticated endpoint? (NEW — Session 3)
12. Warrant canary as compelled-logging defense — legal status? (NEW — Session 3)
