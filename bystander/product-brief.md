# Witness — Product Brief

> Canonical product description and positioning. Last updated: 2026-02-17.
> Sources: witness-strategy-brief.docx (v0.2), problem-space.md, PRODUCT-TRACKS.md, validation.md

---

## Mission

Help people capture and preserve the truth, so justice has a fair chance.

## Vision

A world where truth can't be erased, and justice doesn't depend on who has power in the moment.

---

## Who We Serve

### The People in the Moment

**Immigrants and targeted communities** who face encounters with enforcement and have no guarantee their side of the story survives. Their phones are confiscated. Their footage is deleted. Their families are left searching for information that doesn't exist because the footage was destroyed at the point of contact.

**Observers and bystanders** who witness something wrong and hit record, but whose video sits on a device that can be seized, lost, or subpoenaed — and whose footage, even if it survives, arrives in the world as an unauthenticated file that anyone can dismiss.

**People speaking truth to power** who exercise their First Amendment rights and discover that the act of documenting authority has itself become a reason to be targeted. Journalists, activists, legal observers, and ordinary people who record because someone should — and who need the footage to survive even if they can't.

### What They Need

They don't need an app. They need a guarantee: that when they hit record, the footage is already safe. That it can't be erased by taking their phone. That it can't be dismissed as fabricated. That it reaches people who can help — an attorney, a family member, an organization — without them having to do anything else in the worst moment of their life.

**The job to be done:** When an encounter turns bad, I need help, and the help needs documentation.

---

## The Product

Witness turns a phone into a forensic documentation tool. One tap and your video is already safe, in the hands of people who can help.

### Core Promise — Four Capabilities

| Capability | What It Does | Status |
|------------|-------------|--------|
| **Capture** | Cryptographic integrity from frame one | Specced |
| **Preserve** | Real-time encrypted upload that survives device seizure | Specced |
| **Route** | Automatic notification and access to trusted contacts | Building |
| **Verify** | C2PA provenance proving time, place, device, and integrity | Specced |

### Positioning Decision (2026-02-17)

**Lead framing:** Footage survival (Framing A). "Your video uploads while you record. Not after."

**Secondary framing:** Family alerting. "Your trusted contacts know where you are and can watch in real time."

**Positioning approach:** Lead with the full vision (footage preservation + alerting). The first release ships video MVP. The pitch includes the roadmap.

> **Validation note:** The footage-first framing is the lead, but U001 (footage vs. alerting priority) is unresolved. One user interview surfaced alerting as the primary concern. Resolution: validate with 5-8 user interviews before committing significant marketing spend. See validation.md §2.

### Product Tracks

| Track | Core Value | Status | Complexity |
|-------|-----------|--------|------------|
| **Video** | Footage survives phone seizure | Specced, building toward MVP | High |
| **Alert** | Family knows where you are | Concept validated by ReadyNow/ALMA | Low-Medium |
| **Doc Storage** | Secure access to proof of identity | Concept | Low-Medium |

> Source: PRODUCT-TRACKS.md. These are phases of ONE product ("Witness"), not separate products. Externally, always position as "Witness" with expanding capabilities.

---

## Problem Space

### Primary Problem Statement (Partially Validated)

> When someone recording an encounter with authorities has their phone seized mid-recording, the footage they captured is lost because cloud backup services only upload after recording stops.

**Confidence:** MED — the technical limitation is factual (HIGH), phone seizure happens (MED, documented), but frequency of the combined scenario is unknown.

### Alternative Problem Framings

| Framing | Description | Evidence | GTM Role |
|---------|------------|----------|----------|
| **A: Footage Survival** | "My footage won't survive device seizure" | E-INT-001, E-INT-002, E-INT-008 | **LEAD** (decision 2026-02-17) |
| **B: Family Alerting** | "I can't alert my family if I'm detained" | E-PRI-001 (one interview) | Secondary |
| **C: Documentation Integrity** | "My footage won't be believed" | E-INT-026 (C2PA signing) | Differentiator |
| **D: Privacy from Platforms** | "I don't trust Google/iCloud with sensitive footage" | E-INT-024, E-INT-025 | Supporting |
| **E: Combined** | "I need footage to survive AND family to know" | Covers multiple concerns | Long-term |

> Source: problem-space.md. Framing A leads per user decision. Framing B is the highest-priority unknown to resolve.

### What Must Be True

| Assumption | Evidence | Confidence | If Wrong... |
|------------|----------|------------|-------------|
| Phone seizure during recording happens | E-EXT-003, E-EXT-004, E-EXT-006 | MED-HIGH | Problem doesn't exist at scale |
| Footage matters to users (vs just alerting) | E-INT-001 (marketing claim) | LOW | Building wrong thing |
| Users would use an app vs regular camera | None | LOW | No adoption even if problem is real |
| Network available during recording | Implicit in design | MED | Real-time upload fails |
| Users would trust a new app with sensitive footage | None | LOW | Trust barrier blocks adoption |
| Users can identify the moment they need to record | Implicit | MED | Surprise encounters can't be captured |

> Source: problem-space.md. Each row is a risk to monitor. See validation.md §2 for full unknown tracking.

### Current Workarounds

| Workaround | Who Uses It | Fatal Flaw |
|------------|-------------|-----------|
| iCloud/Google Photos | General users | Uploads AFTER recording stops |
| Live streaming (Instagram, etc.) | Activists | Not private, platform can remove |
| Send to trusted person manually | Some users | Requires action during crisis |
| Regular phone camera | Everyone | No backup, no chain of custody |
| Don't record | Some | No footage captured |

> Source: problem-space.md. No existing workaround streams encrypted video during recording.

---

## Why Now, Why Us

### The Moment

- Enforcement is escalating: 3,000+ arrests in Minneapolis in 6 weeks, ~5,000 in San Diego region since Jan 20 (VALIDATED)
- Mobile Justice (ACLU, 1M+ downloads) discontinued Feb 2025 — proven demand, zero supply
- Governors telling residents to "carry your phone and hit record" — but no infrastructure to make that useful
- The peak of the wave is passing. If we don't move now, urgency fades.

### Founder-Market Fit

Built body cams for law enforcement (Axon background). Understands chain of custody, metadata authentication, and forensic integrity from the institutional side. Now building those same protections for communities.

### What We Learned from Mobile Justice

- Millions will download a civic documentation tool (VALIDATED by 1M+ downloads)
- A product funded by single org's priorities is structurally fragile (VALIDATED — ACLU funding shifted, app died)
- Consumer safety tools behave like insurance: hard to sell before incident, easy to forget after quiet periods
- Sustainability requires diversified payers tied to product performance, not patronage

---

## Design Constraints

1. **Free at point of need.** The capture app is free for vulnerable users. Always. Not negotiable.
2. **No single point of funding failure.** No single funder > 30% of revenue.
3. **Independence.** Whoever funds the product does not control it.
4. **Insurance problem.** The model must survive long quiet periods, not just surges.

---

## Threat Model (Summary)

A civic documentation tool that gains traction will attract adversarial attention.

- **App store removal:** ICEBlock (1M+ users) killed by AG Bondi pressure. "Alert family" framing survives; "track ICE" framing is fatal. (VALIDATED, C016)
- **Distribution continuity:** Must build sideloading, direct APK, iOS legal strategy into v1 architecture.
- **The primary risk is not that a competitor beats us — it's that the window closes before anyone ships.**

> Full threat model in strategy brief. See validation.md §5 for messaging implications of the "tracking framing is fatal" finding.
