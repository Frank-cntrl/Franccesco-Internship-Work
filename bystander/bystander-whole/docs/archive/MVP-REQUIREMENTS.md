# Witness MVP Requirements - Master List

**Created:** 2026-02-02
**Status:** Draft - Awaiting the team prioritization review

---

## Prioritization Key

| Priority | Meaning | Criteria |
|----------|---------|----------|
| **P0** | MVP Blocker | Cannot ship without this. Core value prop broken without it. |
| **P1** | Pre-Launch Critical | Security/data loss risk. Must fix before real users. |
| **P2** | Post-Validation | Polish, edge cases. Fix after demand validated. |
| **P3** | Future/Backlog | Nice to have, future features. |

---

## Source Legend

- **TS**: Technical Spec (technical-spec.md)
- **UX**: UX Design Doc (01-full-ux-design.md)
- **TC**: Trusted Contacts Spec
- **TASK**: Task tracker (#1-55)
- **STRESS**: Stress UX Principles doc
- **AUDIT**: Persona audit findings

---

## CATEGORY 1: Core Recording Flow

*"Your video uploads while you record. Not after."*

| ID | Requirement | Source | Initial Priority | Notes |
|----|-------------|--------|------------------|-------|
| R1.1 | One-tap recording from home screen | TS, UX | P0 | Core value prop |
| R1.2 | Real-time chunked upload during recording | TS | P0 | Core differentiator |
| R1.3 | Local + cloud parallel storage | TS | P0 | Resilience model |
| R1.4 | Recording continues when network lost | TS | P0 | Offline-first |
| R1.5 | Clear recording indicator (red, pulsing, 48dp+) | UX, STRESS | P0 | Stress UX |
| R1.6 | Sync status visible during recording | TS, UX | P0 | User certainty |
| R1.7 | Hold-to-stop (prevent accidental stop) | UX | P0 | Stress UX |
| R1.8 | Post-recording confirmation screen | UX | P0 | User certainty |
| R1.9 | First chunk uploads within 2-3 seconds | TS | P1 | TASK #49 - not implemented |
| R1.10 | Keyframe boundaries for independent chunk playback | AUDIT | P1 | TASK #44 - CRITICAL |
| R1.11 | Bounded upload queue with backpressure | AUDIT | P1 | TASK #45 - memory exhaustion risk |
| R1.12 | Stream encryption (not full chunk to memory) | AUDIT | P1 | TASK #46 - memory exhaustion risk |
| R1.13 | Recording indicator 48dp minimum | STRESS | P2 | TASK #26 |
| R1.14 | Debouncing on record button | AUDIT | P2 | TASK #40 |

---

## CATEGORY 2: Encryption & Security

*E2E encryption - we cannot see user content*

| ID | Requirement | Source | Initial Priority | Notes |
|----|-------------|--------|------------------|-------|
| R2.1 | AES-256-GCM chunk encryption | TS | P0 | Implemented |
| R2.2 | Per-recording video key (random) | TS | P0 | Implemented |
| R2.3 | HKDF for chunk key derivation | TS | P0 | Implemented |
| R2.4 | Keys stored in Android Keystore | TS | P0 | Implemented |
| R2.5 | Argon2id for password KDF | TS | P1 | TASK #21 - CRITICAL, using PBKDF2 |
| R2.6 | Password-derived master key | TS | P1 | TASK #32 - CRITICAL, not implemented |
| R2.7 | Synchronous key save before recording | AUDIT | P1 | TASK #37 - CRITICAL |
| R2.8 | X25519 key wrapping for contacts | TS, TC | P1 | TASK #27 - CRITICAL, not implemented |
| R2.9 | Backend verifies Ed25519 chunk signatures | AUDIT | P1 | TASK #30 |
| R2.10 | Password memory hygiene (clear after use) | AUDIT | P1 | TASK #19 |
| R2.11 | Remove GPS from plaintext logs | AUDIT | P1 | TASK #41 |

---

## CATEGORY 3: Authentication & Account

| ID | Requirement | Source | Initial Priority | Notes |
|----|-------------|--------|------------------|-------|
| R3.1 | Email/password signup | TS, UX | P0 | Implemented |
| R3.2 | Login flow | TS | P0 | Implemented |
| R3.3 | Session tokens (JWT) | TS | P0 | Implemented |
| R3.4 | Auth gate on protected screens | AUDIT | P0 | TASK #38 - missing |
| R3.5 | Password requirements (NIST 800-63B) | AUDIT | P0 | TASK #16 - completed |
| R3.6 | Rate limiting on auth endpoints | AUDIT | P1 | TASK #23 |
| R3.7 | Refresh token rotation | AUDIT | P1 | TASK #24 |
| R3.8 | Server password requirements match client | AUDIT | P1 | TASK #25 |
| R3.9 | Token refresh during long uploads | AUDIT | P2 | TASK #33 |
| R3.10 | Account deletion endpoint | TS, AUDIT | P1 | TASK #42 - CRITICAL for GDPR |

---

## CATEGORY 4: Trusted Contacts (Pre-Sharing)

*Contacts configured BEFORE emergency, auto-access to ALL recordings*

| ID | Requirement | Source | Initial Priority | Notes |
|----|-------------|--------|------------------|-------|
| R4.1 | Add trusted contact via invite link | TC | P0 | Core feature |
| R4.2 | Anonymous inbox architecture | TC | P0 | Privacy protection |
| R4.3 | Contact accepts invite, gets access | TC | P0 | |
| R4.4 | Video key wrapped for each contact at recording START | TC, AUDIT | P0 | TASK #22 - CRITICAL, currently at END |
| R4.5 | Contact can view all user's recordings | TC | P0 | |
| R4.6 | Remove contact (requires password) | TC | P0 | |
| R4.7 | Invite link expiration (7 days) | TC | P2 | |
| R4.8 | Contact status: Pending/Active | TC | P2 | |
| R4.9 | Free tier: 3 contacts max | TS, TC | P2 | |

---

## CATEGORY 5: Emergency Alert

| ID | Requirement | Source | Initial Priority | Notes |
|----|-------------|--------|------------------|-------|
| R5.1 | Hold-to-record (3 sec) triggers emergency mode | TC, UX | P0 | TASK #34 - FAKE currently |
| R5.2 | Push notification to all trusted contacts | TC | P0 | |
| R5.3 | SMS fallback if push fails | TC | P2 | Cost/privacy tradeoff |
| R5.4 | Emergency mode indicator on recording screen | TC, UX | P1 | |
| R5.5 | Location in emergency alert (if enabled) | TC | P2 | |

---

## CATEGORY 6: Network Handling

| ID | Requirement | Source | Initial Priority | Notes |
|----|-------------|--------|------------------|-------|
| R6.1 | Upload queue pauses when offline | TS | P0 | Implemented |
| R6.2 | Automatic retry when online | TS | P0 | Implemented |
| R6.3 | Captive portal detection | AUDIT | P1 | TASK #47 - CRITICAL, silent failure risk |
| R6.4 | NetworkCallback instead of polling | AUDIT | P1 | TASK #48 - 2s delay is too slow |
| R6.5 | Exponential backoff with jitter | AUDIT | P1 | TASK #52 |
| R6.6 | Increase retry count (>15s window) | AUDIT | P1 | TASK #53 |
| R6.7 | Aggressive retry on network restore | AUDIT | P1 | TASK #55 |
| R6.8 | Dynamic timeout based on network/chunk | AUDIT | P2 | TASK #51 |
| R6.9 | Respect metered networks/Data Saver | AUDIT | P2 | TASK #54 |

---

## CATEGORY 7: Storage & Library

| ID | Requirement | Source | Initial Priority | Notes |
|----|-------------|--------|------------------|-------|
| R7.1 | Video library (list recordings) | TS, UX | P0 | Implemented |
| R7.2 | Video playback | TS, UX | P0 | Implemented |
| R7.3 | Sync status per recording | UX | P0 | Implemented |
| R7.4 | Delete recording (requires confirmation) | UX | P0 | |
| R7.5 | Block recording when storage critically low | AUDIT | P1 | TASK #39 |
| R7.6 | Storage usage display | UX | P2 | TASK #12 - completed |
| R7.7 | Share button on video player | AUDIT | P1 | TASK #36 |

---

## CATEGORY 8: Onboarding

| ID | Requirement | Source | Initial Priority | Notes |
|----|-------------|--------|------------------|-------|
| R8.1 | Value proposition screen | UX | P0 | |
| R8.2 | Account creation | UX | P0 | Implemented |
| R8.3 | Permission requests (camera, mic, location) | UX | P0 | |
| R8.4 | Permission denial recovery path | AUDIT | P1 | TASK #35 - dead end currently |
| R8.5 | Encryption explanation | UX | P2 | Build trust |
| R8.6 | Trusted contact setup prompt | UX, TC | P0 | |
| R8.7 | Ready confirmation | UX | P1 | |

---

## CATEGORY 9: Recovery

| ID | Requirement | Source | Initial Priority | Notes |
|----|-------------|--------|------------------|-------|
| R9.1 | Login on new device | UX | P0 | |
| R9.2 | Password reset via email | UX | P0 | |
| R9.3 | Recovery key backup | TS, AUDIT | P1 | TASK #29 - CRITICAL |
| R9.4 | Restore recordings on new device | UX | P1 | |
| R9.5 | Revoke old device access | UX | P2 | |
| R9.6 | Contacts backup restore | TC | P2 | |

---

## CATEGORY 10: Web Viewer (for contacts)

| ID | Requirement | Source | Initial Priority | Notes |
|----|-------------|--------|------------------|-------|
| R10.1 | Web viewer with client-side decryption | TS, AUDIT | P1 | TASK #28 - CRITICAL |
| R10.2 | Chunk-by-chunk playback | TS | P1 | |
| R10.3 | No server-side decryption | TS | P0 | Security model |

---

## CATEGORY 11: Chunk Recovery & Reliability

| ID | Requirement | Source | Initial Priority | Notes |
|----|-------------|--------|------------------|-------|
| R11.1 | Partial chunk recovery (fMP4) | AUDIT | P2 | TASK #50 |
| R11.2 | Persist upload queue across process death | AUDIT | P1 | Queue lost on OOM kill |

---

## CATEGORY 12: UI/UX Polish

| ID | Requirement | Source | Initial Priority | Notes |
|----|-------------|--------|------------------|-------|
| R12.1 | Bottom navigation bar | UX | P0 | Implemented |
| R12.2 | Style guide implementation | UX | P2 | TASK #18 |
| R12.3 | Fix font files | AUDIT | P2 | TASK #20 |
| R12.4 | PIN protection for video access | UX | P3 | TASK #17 |
| R12.5 | Spanish language support | UX | P2 | Large user segment |

---

## CATEGORY 13: Privacy & Compliance

| ID | Requirement | Source | Initial Priority | Notes |
|----|-------------|--------|------------------|-------|
| R13.1 | "What we know about you" screen | UX | P1 | Transparency |
| R13.2 | Remove sharer email from /shared endpoint | AUDIT | P1 | TASK #43 |
| R13.3 | Export user data | UX | P2 | GDPR |

---

## CATEGORY 14: Payments (Post-Validation)

| ID | Requirement | Source | Initial Priority | Notes |
|----|-------------|--------|------------------|-------|
| R14.1 | Stripe integration | TS | P3 | Post-validation |
| R14.2 | Subscription management | TS | P3 | |
| R14.3 | Free tier limits enforcement | TS | P2 | 2GB, 7-day retention |

---

## Summary Statistics

| Priority | Count | Description |
|----------|-------|-------------|
| **P0** | ~25 | Core MVP - must work |
| **P1** | ~25 | Security/reliability - before real users |
| **P2** | ~15 | Polish - after validation |
| **P3** | ~5 | Future features |

---

## Critical Path Analysis

**Minimum for "core value prop works":**
1. One-tap recording with real-time upload (R1.1-R1.8)
2. E2E encryption working (R2.1-R2.4)
3. Auth working (R3.1-R3.5)
4. Basic trusted contacts (R4.1-R4.5)
5. Video library and playback (R7.1-R7.3)

**Highest risk items (P1s that could cause data loss/security issues):**
1. TASK #22: Key wrapping at END instead of START (contacts can't access if phone seized mid-recording)
2. TASK #21: Argon2id not implemented (weaker password protection)
3. TASK #34: Emergency alert is FAKE
4. TASK #47: Captive portal not detected (silent upload failure)
5. TASK #28: Web viewer not implemented (contacts can't actually view)

---

## Open Questions for the team

1. **P0 scope confirmation:** Does the P0 list match your mental model of MVP?

2. **Trusted contacts vs one-off sharing:** UX doc discusses both. Confirm: MVP = pre-sharing (trusted contacts only), post-MVP = one-off sharing?

3. **Emergency alert priority:** Currently P0 but FAKE. Is this MVP or can it be P1?

4. **Web viewer priority:** Contacts can't view without this. Is it MVP (P0) or can contacts wait (P1)?

5. **Payments:** Confirm P3 (post-validation)?

6. **Spanish language:** P2 or higher given target demographic?

---

*Awaiting the team review for priority adjustments.*
