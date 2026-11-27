# PRD vs Implementation Audit

**Date:** 2026-02-10
**Auditor:** Claude (TPM role)
**Scope:** Compare PRD (`docs/prd/2026-02-09-prototype-prd.md`), decisions log, architecture spec, and research findings against actual backend + Android implementation
**Method:** Exhaustive codebase exploration via 4 parallel agents + manual cross-reference of all docs

---

## Summary

**21 discrepancies found.** 7 are critical (would cause incorrect implementation if tech planning proceeds without resolving). 8 are high (create confusion or risk during implementation). 6 are informational (stale text, easy to fix).

The video pipeline — which the PRD marks as having open questions — is actually the most solid, battle-tested subsystem in the codebase. Meanwhile, several PRD requirements that read as settled are contradicted by locked decisions, actual code, or research findings.

---

## Resolutions (2026-02-10 — the team decisions)

| # | Issue | Resolution | Status |
|---|-------|-----------|--------|
| C1 | Push notifications (D23 vs R18) | **Push notifications are M2 scope.** Quick-start/flag UI may exist in M1 but notification delivery deferred to M2. Update R18 and D23 scope accordingly. | RESOLVED |
| C6 | API level (minSdk 28 vs PRD's 31) | **Keep API 28.** the team's test device is Galaxy S9 (API 29). Hardware Keystore Ed25519 is a future hardening step for API 31+ devices — additive, not required. With Rust vault, signing key stays in Rust memory regardless. PRD needs updating. | RESOLVED |
| H1 | Recovery code format | **Crockford Base32 accepted.** 52+1 chars, 13 groups of 4. Storage guidance: recommend password manager or trusted person. Explicitly warn against physical storage at home for at-risk users. | RESOLVED |
| H5 | Audio recording disabled | **Audio always on.** `audioEnabled = false` is a leftover debug flag. Fix during M1 implementation. | RESOLVED |

---

## CRITICAL — Must resolve before tech planning

### C1: Push notification contradiction (D23 vs R18) — RESOLVED

**PRD says NO push notifications:**
- Line 105 (Boundaries): "No push notifications. Contacts check the app manually."
- R18 (line 132): "Push notifications -- deferred to beta."

**D23 says push notifications are M1 scope:**
- D23 (LOCKED, M1): Quick-start widget sends push notification with location + "check in with them." In-recording flag sends same push.
- D23 accepted risk (line 924): "Push notifications require backend push infrastructure (FCM/APNs). This is deferred to post-prototype per R18 — M1 quick-start/flag notifications may need an interim mechanism."

**PRD Open Questions section (line 216) marks this as RESOLVED via D23**, directly contradicting the same PRD's Boundaries section and R18.

**Why this matters:** D23 is a locked M1 decision. R18 says push is out of scope. Both can't be true. Tech planning cannot sequence notification work without resolution.

**Resolution options:**
- (a) D23 notifications ARE in M1 scope. Remove R18, update Boundaries section. Tech plan must include push infrastructure or interim mechanism (SMS/Twilio).
- (b) D23 notifications are DEFERRED to M2/beta. Update D23 to remove M1 scope for push. Quick-start still records but doesn't notify.
- (c) Interim mechanism: D23 M1 notifications use SMS (Twilio). Push infrastructure built for M2.

---

### C2: D23 number collision

**Two completely different decisions share the ID "D23":**
- `docs/archive/DECISION-LOG.md` (old file, moved to archive 2026-02-10): **D23 = "Backup Verification Test"** (2026-02-02). Active verification of Keystore backup on setup + launch.
- `docs/specs/decisions-log.md` (canonical, line 890): **D23 = "Notification & Emergency Model"** (2026-02-10). Three-tier notification system.

The old DECISION-LOG.md had its own D1-D23 numbering that predates the architectural decisions. `docs/archive/DECISION-INVENTORY.md` referenced the old D23 (backup verification).

**Why this matters:** Anyone reading the old decision log would implement backup verification when they should be implementing notifications.

**Resolution:** RESOLVED — `docs/DECISION-LOG.md` and `docs/DECISION-INVENTORY.md` moved to `docs/archive/` (2026-02-10). All stale references in active docs updated to point to canonical `docs/specs/decisions-log.md`.

---

### C3: PRD assumes KMP — platform decision is OPEN

**9 references to KMP as the chosen approach in the PRD:**
- Line 90: "shared crypto core (KMP approach)"
- Line 125 (R11): "Cross-platform approach validated by KMP spike"
- Line 151: "KMP (Kotlin Multiplatform) is the cross-platform approach"
- Line 166: "KMP for cross-platform (pending spike)"
- Lines 185-186: KMP assumptions in Planning Assumptions table
- Line 197: KMP risk in Risks table
- Line 233: "Install JDK 17... Quick KMP compilation verification"

**Actual status:** Platform decision is OPEN. Rust emerged as the leading option after 2026-02-10 research (all 9 research items favor Rust). Spike ready to run but hasn't been executed.

**Why this matters:** If someone reads the PRD as canonical, they'd start KMP extraction. The PRD's entire cross-platform strategy section assumes KMP.

**Resolution:** After platform decision locks, do a full PRD update. For now, add a banner at the top of the PRD: "Platform assumption (KMP) is PENDING. See `docs/spikes/rust-core-evaluation/questions.md` for current status."

---

### C4: Android code implements D5=A (password wraps keys), PRD says D5=B (password wraps nothing)

**PRD + decisions (D5=B, LOCKED):** Password protects zero key material. Auth only.

**Android code (actual):**
- `SessionKeyHolder` — password → Argon2id → master key (held in memory)
- `SecureKeyStorage` — video keys, signing keys, and X25519 keys wrapped with master key
- `MasterKeyManager` — `wrapKeyWith(key, masterKey)` and `unwrapKeyWith(wrappedKey, masterKey)` using AES-GCM
- Password-derived master key unlocks ALL cryptographic material

This is D5=A behavior (password protects all key material), not D5=B (password protects nothing). The password hashing audit (line 28) notes `MasterKeyManager` is "DEAD CODE... slated for deletion" per D5=B, but `SessionKeyHolder` and `SecureKeyStorage` still use a password-derived master key for all key wrapping.

**Why this matters:** The entire key management architecture needs to change for D5=B. Recovery code becomes the sole key-wrapping secret. This is not a minor code change — it's a fundamental re-architecture of key storage.

**Resolution:** This is expected — the existing code predates D5=B. Tech plan must explicitly include the migration from D5=A → D5=B key storage architecture. Don't just note it; scope it.

---

### C5: Architecture spec says X25519 in hardware Keystore — research proves this impossible on API 31

**Architecture spec Appendix A (line 996):** "X25519... Storage: Android Keystore / StrongBox (hardware-bound, non-extractable)"

**Research R6 (confirmed):** X25519 NOT available in Android Keystore until API 33. iOS Secure Enclave only supports P-256, not X25519. Key agreement MUST happen in software.

**Rust spike design (already corrected):** "Key agreement happens in software Rust on both platforms. Only Ed25519 signatures (non-secret) cross FFI."

**Why this matters:** The architecture spec is the "canonical developer-facing architecture reference." If an implementer reads Appendix A and tries to put X25519 in Keystore on API 31, it will fail. The current Android code uses BouncyCastle for X25519 in software — which is correct — but the spec says otherwise.

**Resolution:** Update architecture spec Appendix A: X25519 is software-only (BouncyCastle or RustCrypto depending on platform decision). Only Ed25519 goes in hardware Keystore.

---

### C6: minSdk=28 in Android build vs PRD requirement of API 31

**PRD (line 175):** "Minimum Android API 31 (Android 12+). Ed25519 only — no ECDSA P-256 fallback for prototype."

**Architecture spec Appendix A (line 984):** "Ed25519 (API 31+) / ECDSA P-256 fallback (API 23-30)"

**Android build.gradle:** `minSdk=28`

**Android code:** Uses BouncyCastle for Ed25519 (works on all API levels), not Android Keystore Ed25519 (which requires API 31).

**Three-way conflict:** The PRD says API 31+ only. The arch spec says P-256 fallback for older devices. The code targets API 28. All three disagree.

**Why this matters:** If we target API 31 (PRD), we cut ~12% of Android devices. If we keep API 28 with BouncyCastle, Ed25519 works but isn't hardware-bound. The PRD's rationale for API 31 was hardware Keystore Ed25519 — but the code doesn't use Keystore for Ed25519 anyway.

**Resolution:** This is a real decision that needs to be made. Options:
- (a) API 31+, hardware Keystore Ed25519 (strongest, per PRD)
- (b) API 28+, BouncyCastle Ed25519 (current code, broadest reach, software signing)
- (c) API 31+ for prototype, revisit for beta based on M2 device data

---

### C7: Decision count is wrong everywhere

| Document | Claims | Actual |
|----------|--------|--------|
| PRD header (line 5) | "all 19 decisions locked" | 23 decisions exist |
| Architecture spec header | "all 19 decisions" | 23 decisions exist |
| CURRENT-STATE (line 49) | "Total decisions: 23" | Correct |
| Old DECISION-LOG.md | Has its own D1-D23 numbering | Completely different decisions |

The old `DECISION-LOG.md` predates the architecture sessions and has a parallel D1-D23 numbering scheme for pre-architecture decisions (JWT auth, PBKDF2 choice, etc.). The new `decisions-log.md` has D1-D23 for architecture decisions. **Two files, same D-numbers, different decisions.**

**Why this matters:** An implementer looking up "D23" will get backup verification (old) or notifications (new) depending on which file they open.

---

## HIGH — Should resolve before tech planning

### H1: Recovery code format — three different implementations

| Source | Format | Characters |
|--------|--------|-----------|
| PRD Open Questions (line 210) | "BIP39-style 24-word mnemonic or equivalent" | ~24 words |
| Architecture spec Appendix A (line 1004) | "TBD (BIP39-style 24-word mnemonic or equivalent encoding)" | ~24 words |
| Research Q1 recommendation | Crockford Base32, 52+1 chars, 13 groups of 4 | 53 characters |
| Android code (`RecoveryKeyManager`) | Base58, 44 characters | 44 characters |

**Why this matters:** Format affects the recovery UX, which is safety-critical. Research strongly argues against BIP39 (dangerous "reset" misconceptions per CHI 2025 study, 43% couldn't identify what a seed phrase is). The current Android code uses a fourth format not mentioned anywhere in docs.

**Resolution:** the team needs to review Q1 research and pick one format. Then PRD, spec, and code all align to it.

---

### H2: J4 (Share with contact) not updated for D22 (before-the-fact sharing)

**PRD J4 (line 30):** "Share with contact: Create invite (out-of-band link), contact claims inbox, wrap video keys to contact's pubkey, contact gains access"

**D22 (LOCKED, M1):** Before-the-fact sharing. Trusted contacts get automatic access to ALL recordings. No per-video action needed.

**PRD Open Questions (line 215) acknowledges this:** "J4 description needs updating — 'share with contact' becomes 'manage trusted contacts' (setup) + 'share specific video' (secondary). PRD body text revision pending after platform decision."

**Why this matters:** J4 is in the M1 acceptance criteria. An implementer reading the journey table would build per-video sharing as the primary flow, when D22 says it's secondary.

**Resolution:** Update J4 in the PRD journey table now (not after platform decision — D22 is platform-independent).

---

### H3: PIN implementation vs research recommendation

| Parameter | Android Code | Research Q4 | Gap |
|-----------|-------------|-------------|-----|
| Length | 4-6 digits (user choice) | 6-digit mandatory | Code allows weaker PINs |
| Blocklist | None | Top 2,000 blocked at creation | ~9% of human PINs fall in 10 guesses without it |
| Max attempts | 3, then app lock | 5 free + escalating lockout (1m, 5m, 15m, 30m, 1hr) + hard lockout at 10 | Code is more restrictive but less graduated |
| After lockout | App lock (unclear reset) | Recovery code + new PIN creation | Different reset mechanism |
| Server-side | Not implemented | Server-verified, rate-limited | Code is client-side only |

**Why this matters:** D20 says "server-verified PIN." The Android implementation is client-side only. The research shows the blocklist is more important than the PIN length. Without server verification, a modified app can bypass the PIN entirely.

**Resolution:** Tech plan must include server-side PIN verification (D20 is LOCKED, M1 scope). Current client-side implementation is a placeholder.

---

### H4: Emergency alert mechanism mismatch

**Android code:** Emergency alert triggered by 3-second hold on the record button (`EMERGENCY_HOLD_DURATION_MS = 3000L`). Sends to `/emergency/alert` endpoint.

**D23 (LOCKED, M1):** Three-tier model with a **quick-start widget** (separate from regular record) and an **in-recording flag button**. Quick-start = record + notify. Flag = notify during existing recording.

**Backend:** POST /emergency/alert endpoint exists but references non-existent tables (`video_inbox_links`, `inbox_push_tokens`). Returns 500.

**Why this matters:** The Android implementation conflates "emergency alert" with "long-press record button." D23 defines these as separate UI actions. The backend endpoint is broken. All three layers disagree.

**Resolution:** Tech plan must redesign the emergency flow per D23. The current 3-second hold mechanism may become the quick-start gesture, but the in-recording flag is a separate UI element.

---

### H5: Audio recording disabled by default

**Android code (`HomeActivity`):** `audioEnabled = false` by default. Audio encoding exists but is off.

**PRD:** Says nothing about audio being optional or disabled. R1 says "App records... video evidence." Every user journey assumes audio+video recording.

**Why this matters:** Video evidence without audio is significantly less useful. A DV survivor's recording of verbal threats is useless without audio. A traffic stop recording without the officer's commands is incomplete. This seems like a debug flag that stayed off.

**Resolution:** Confirm this is unintentional and flag for tech plan. Audio should be ON by default for M1.

---

### H6: Architecture spec still says "SRP/OPAQUE" — SRP is dead

**Architecture spec Section 14.14 (line 929):** "SRP/OPAQUE for Zero-Knowledge Password Auth — Timing TBD."

**Research Q7 (COMPLETE):** "Drop SRP from all docs — go directly to OPAQUE (RFC 9807)." Matthew Green: "you should not use SRP." PARASITE attack (CCS 2021). IETF CFRG chose OPAQUE over SRP.

**Why this matters:** If someone implements the spec as written, they might evaluate SRP. SRP has known attacks.

**Resolution:** Update architecture spec 14.14 to say "OPAQUE (RFC 9807)" — remove all SRP references.

---

### H7: Backend PBKDF2 fallback still active

**Decision:** Argon2id only, no PBKDF2 fallback, hard fail if Argon2id WASM unavailable.

**Backend code:** PBKDF2-SHA256 silent fallback is still active. New passwords get Argon2id, but if WASM init fails, PBKDF2 is silently used. Verification accepts both formats.

**Password hashing audit identifies 8 docs needing fixes.** None have been updated.

**Why this matters:** Silent fallback to a weaker algorithm is exactly the security anti-pattern the decision was meant to eliminate. The prototype will have a new database (no legacy hashes), so the PBKDF2 code path should be removed entirely.

**Resolution:** Remove PBKDF2 fallback from backend code. Update 8 docs per audit list. This is a straightforward code change.

---

### H8: Architecture spec Appendix A says "algorithm TBD" for password hashing

**Architecture spec (line 1012):** "Server-side hash (algorithm TBD -- current code uses PBKDF2-SHA256 but three documents claim three different algorithms; must be audited)"

**Audit result:** Argon2id, m=19456 KB, t=3, p=1. Decision locked.

**Resolution:** Fill in Appendix A with the resolved parameters.

---

## INFORMATIONAL — Easy fixes, low risk

### I1: JDK version conflict

- PRD line 233: "Install JDK 17" (`brew install openjdk@17`)
- CURRENT-STATE: "Install JDK 21"
- Rust spike: "JDK 21" (prerequisite)
- CI workflows (.disabled): JDK 17
- KMP spike: "JDK 17 required for AGP 8.3.0"
- Actual installed: JDK 21.0.10 (per spike.md line 51)

AGP 8.3.0 needs JDK 17+. JDK 21 is current LTS and satisfies this. PRD should say JDK 21.

---

### I2: Video pipeline is NOT an open question

**PRD Open Question (line 212):** "Chunk duration is 2 seconds, pending performance benchmarking."

**Reality:** The video pipeline is the most mature subsystem:
- 2-second segments with keyframe boundary enforcement (SEC-004)
- Crash-resilient fMP4 with 1-second fragments
- AES-256-GCM encryption with embedded provenance and hash chain (SEC-002)
- Ed25519 signature verification on server
- Hostile network detection with auto-adaptation
- Exponential backoff with jitter
- Priority upload channel for first chunk
- Local backup with state machine (PENDING → UPLOADED → CONFIRMED)
- Backpressure from upload queue to recording

The 2-second duration is already implemented and working. This is not pending — it's proven.

**Resolution:** Mark this open question as RESOLVED with current implementation data.

---

### I3: Invite link format mismatch

**Android code:** `witness://invite?inbox={id}&k={private_key_base64}&t=x25519`
**Research Q2 recommendation:** `https://witness.app/invite/<inbox_locator>#<base64url(claim_bundle)>` (fragment-based, never sent to server)

The Android code puts the private key in a query parameter (`k=`), which IS sent to servers and visible in logs. The research recommends fragment-based (`#`) which is never transmitted.

**Why this matters:** The current implementation leaks the claim credential to any server that processes the URL (Intent system, link preview fetchers, logging). Fragment-based is more secure for DV survivors sharing via messaging apps.

**Resolution:** Tech plan should adopt the fragment-based approach from Q2 research.

---

### I4: Storage quota discrepancy

- PRD: No storage quota mentioned
- Research Q6: 5 GB free tier recommended
- Various older docs: 2 GB or 5 GB
- Architecture spec: No quota mechanism implemented

**Resolution:** the team to decide during Q6 review. Not blocking.

---

### I5: Backend references D24-D28 that don't exist in decisions log

The backend agent's exploration found code comments and architectural references to "D24-D28: Anonymous inbox system." The canonical decisions log goes D1-D23. These appear to be from the old DECISION-LOG.md numbering or informal references.

**Resolution:** Any D24+ references should map to the actual cross-cutting decisions documented in the canonical decisions log.

---

### I6: Camera — back only, no zoom/flash

**PRD Open Question (line 221):** "Camera features during recording. Zoom, flash toggle, front/back camera switch. Which are M1 vs M2 vs deferred?"

**CURRENT-STATE (line 55):** Resolves this: "front/back camera M1, flash+zoom MVP"

**Android code:** Back camera only, no zoom, no flash, no front camera.

**Resolution:** Tech plan must include front camera for M1 per CURRENT-STATE. Zoom and flash deferred to MVP.

---

## Cross-reference: What the PRD gets RIGHT

For completeness, these PRD elements are well-aligned with implementation:

- **R1 (record, encrypt, sign, store locally):** Fully implemented and solid
- **R2 (upload when connectivity available):** Robust with hostile mode detection
- **R5 (review own videos):** ExoPlayer with on-the-fly decryption works
- **R12 (security baseline):** IS_PRODUCTION flag identified; known issue
- **R15 (provenance):** GPS, sensors, timestamps all captured and encrypted in chunks
- **R16 (three timestamps):** Client timestamp and server timestamp implemented; GPS timestamp at session start
- **M1 background behavior:** Screen lock stops recording, finalizes segment, continues uploading — matches PRD exactly
- **M1 crypto acceptance:** Test vectors exist for AES-GCM, Ed25519, X25519, Argon2id

---

## Recommended resolution order

1. **C1 (push notifications)** — Blocks tech plan sequencing. Need the team's decision.
2. **C2 (D23 collision)** — 5-minute fix. Mark old DECISION-LOG.md as superseded.
3. **C6 (API level)** — Blocks tech plan scope. Need the team's decision.
4. **C3 (KMP references)** — Add banner to PRD now. Full update after platform decision.
5. **C4 (D5=B key architecture)** — Expected. Tech plan must scope the migration.
6. **C5 (X25519 not in Keystore)** — Update spec Appendix A.
7. **C7 (decision count)** — Update PRD and spec headers.
8. **H1-H8** — Batch update during next doc cleanup session.
9. **I1-I6** — Fix inline during tech planning.

---

*This audit should be re-run after the platform decision locks and the PRD is updated.*
