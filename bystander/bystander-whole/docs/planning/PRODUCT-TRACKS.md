# Witness Product Tracks

**Last updated**: 2026-01-29

---

## Overview

Three related products to help people protect themselves during encounters with authorities:

| Product | Core value | Target user | Status |
|---------|------------|-------------|--------|
| **Alert** | Family knows where you are | Immigrants, anyone at risk | **Building now** |
| **Video** | Footage survives phone seizure | Anyone recording authorities | Specced, not built |
| **Doc Storage** | Secure access to proof of identity | Immigrants, naturalized citizens | Concept |

---

## Track 1: Alert (ACTIVE)

**Problem:** When someone is detained, family often doesn't know where they are or what happened.

**Validated evidence:**
- 66.5% have belongings retained upon detention (American Immigration Council, n=1,162)
- 92.1% of phones never returned
- No proactive notification to families
- ICE locator takes 24-72 hours, requires A-number, 52% transferred between facilities
- Families find out via bystanders/social media, not official channels

**Solution:** One-tap alert sends location and message to trusted contacts.

**Key features:**
- Pre-configured contacts (up to 5 people)
- Pre-written message + live GPS location
- Multiple triggers (app button, widget, Siri)
- "I'm Okay" follow-up with passcode verification
- Works via iMessage/SMS (phone-native)

**Architecture decision:** Phone-native SMS (not server-sent)
- Optimizes for adoption over security
- Zero friction for contacts (no app needed)
- Accepted risk: contact numbers visible if phone seized
- Acceptable for family contacts; revisit for activist networks

**Status:**
- Spec archived (../archive/ALERT-APP-SPEC.md) — product concept pivoted
- **Building now** (separate Claude instance on Mac)
- First user: mother-in-law

**Complexity:** Low-Medium - iOS app, no backend needed

---

## Track 2: Video

**Problem:** iCloud/Google Photos upload AFTER recording stops. If phone is seized mid-recording, nothing has uploaded.

**Validated evidence:**
- Phones are seized (policy + documented cases)
- 92.1% of phones not returned
- Bystander video contradicts official narratives (Renee Good, Alex Pretti shootings)
- Videos have PR value but "sparse evidence of court victories"

**Solution:** Real-time chunked upload during recording. First chunks upload within seconds.

**Key features:**
- Real-time encrypted upload during recording
- E2E encryption (we can't see content)
- Trusted contacts get access
- Cryptographic signing for authenticity (deferred for prototype)

**Technical decisions made:**
- HEVC codec (30-40% smaller than H.264)
- 1 second chunks (hypothesis, needs testing)
- CBR bitrate-first encoding
- Audio-up fallback ladder (hypothesis)
- Native app playback only (HEVC patent issues with browsers)

**Status:**
- Architecture spec: ../specs/architecture-overview.md (canonical)
- Decisions log: ../specs/decisions-log.md (canonical)
- Not built - building Alert first

**Complexity:** High - requires custom camera, chunked upload, cloud infrastructure

**Relationship to Alert:** Video infrastructure (user accounts, contact management, push notifications) could enable secure alerts in v2.

---

## Track 3: Doc Storage

**Problem:** Driver's license is NOT accepted by ICE as proof of citizenship. People need passport or naturalization certificate accessible, but camera roll isn't secure enough.

**Solution:** Secure vault for identity documents with quick access.

**Key features:**
- Store <5 photos (passport, naturalization cert, etc.)
- PIN + encryption (Keychain + CryptoKit)
- Quick access shortcut
- Not dependent on camera roll security settings

**Status:**
- Concept only
- Could combine with Alert app

**Complexity:** Low-Medium - small feature, proven security patterns

---

## Competitive Landscape

### Alert Apps (Active)

| App | Developer | Key Difference |
|-----|-----------|----------------|
| **ReadyNow!** | Human Rights First | Launched Jan 2026, NILRA lawyer connection, 6 languages |
| **ALMA** | SALEF | Launched Nov 2025, GPS tracking of detainee, doc storage |

Both use phone-native SMS, same approach we're taking.

### Alert Apps (Dead)

| App | What Happened | Lesson |
|-----|---------------|--------|
| **Notifica** | Discontinued Feb 2025 | Org pivoted |
| **ICEBlock** | Removed by Apple/Google Oct 2025 | "Tracking" framing fatal; 1M users, still killed |

**Key lesson:** Apps framed as "alert family" survive. Apps framed as "track ICE" get killed.

---

## Validation Status

| Question | Status | Evidence |
|----------|--------|----------|
| Do phones get seized? | **Validated** | ICE policy + 66.5% retention rate |
| Are phones returned? | **Validated (no)** | 92.1% of phones never returned |
| Does family find out? | **Validated (no)** | No proactive notification; 24-72hr locator delay |
| Does video matter? | **Validated** | Contradicted official narratives in shootings |
| Does real-time upload matter? | **Validated** | If phone seized, evidence gone without it |
| Would people use this? | **Partially validated** | ReadyNow/ALMA have users; our outreach pending |
| Would people pay? | **Deferred** | Not focusing on this yet |

---

## Combined MVP: Mother-in-Law

First user: the team's mother-in-law (naturalized citizen, uses iMessage)

**Her needs:**
- Alert family (spouse, daughter, son-in-law) if stopped
- Show passport quickly if asked for proof
- Simple, works under stress

**MVP scope:**
- Alert via iMessage (building now)
- Secure passport photo storage (later, could add to same app)
- Home screen shortcuts
- No video (too complex for MVP)

---

## Next Steps

| Step | Status |
|------|--------|
| Build Alert app MVP | **In progress** (Mac) |
| Test with mother-in-law | Next |
| Monitor Reddit/org outreach | Ongoing |
| Doc Storage spec | After Alert works |
| Video prototype | After Alert validated |

---

## Strategic Decisions

| Decision | Rationale |
|----------|-----------|
| Alert before Video | Simpler, faster to ship, validates core need |
| Phone-native SMS | Adoption > security for v1 |
| No backend for Alert MVP | Ship fast, no infrastructure delay |
| Family contacts first | Contact protection not needed for family |
| Video infrastructure later | Could enable secure alerts in v2 |
