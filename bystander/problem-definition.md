# bystander.video — What Are We Solving?

> Purpose: Drive alignment on problems, users, and value delivered

---
## Summary

Mobile Justice — ACLU's app for recording police encounters (1M+ downloads) — was discontinued Feb 2025. No active app does real-time encrypted video upload. Governors are telling people to "record everything" with no infrastructure behind it. Enforcement is accelerating. The gap is open, but closing while public attention drifts.

Three problems drive the need. Consider a single incident: someone is detained during an ICE raid. Their phone — the only independent record — is confiscated on site (92.1% are never returned). Their family doesn't know where they are; the ICE locator won't show them for 24-72 hours, if at all. A bystander recorded the encounter, but the attorney handling the case doesn't know that footage exists, and the reporter covering the story can't find or verify it. Every problem below is present in that one moment.

Seven user segments experience them differently. Pain and gain for each are hypotheses until validated.

**Three problems:**

| #   | Problem                        | One-line                                                                             |
| --- | ------------------------------ | ------------------------------------------------------------------------------------ |
| FP1 | Evidence Asymmetry             | The institution controls all the evidence — by default, by force, and by volume.     |
| FP2 | Severed Connection             | When the state takes someone, their people have no info. The uncertainty is painful. |
| FP3 | No Distribution Infrastructure | There is no way to get civilian documentation to the people who need it.             |

**Key tensions:**

The product and business model must address each of these.
- **The buyer is not the core user.** The recorder and family are the users and have the most acute need but are unlikely to pay. The attorney, org, media, and AG have budget but experience the problem indirectly and can't compel adoption.
- **This is an insurance product.** Hard to sell before you need it, easy to forget after. Enforcement surges create cultural urgency; quiet periods kill it. The product must survive both cycles.
- **Solving the problem creates new risk.** The footage is indiscriminate — it captures faces, voices, locations, and license plates that can be used to target the people it's meant to protect. A record of who recorded what is a map of resistance. A contact list is a relationship graph. The business itself can be compelled to disclose user data or pressured off platforms entirely.
- **Success makes you a target.** The more effective the product, the more adversarial attention it attracts. Defense scales in complexity and risk — technical (architecture, encryption, infrastructure) and legal (lawsuits, subpoenas, regulatory pressure), each carrying significant cost. Growth carries risks most products don't face.

None of these are unsolvable — but the right path through them isn't obvious and won't be found by guessing. That's what validation is for. The proposed path forward is in [Path to First Adopter](approach.md).

**Who we serve and what we deliver:**

The recorder and family are the end users. Everyone else below is either a **distributor** (gets the app into users' hands) or a **downstream buyer** (pays for access to what users create). Pain and gain are hypotheses — not validated. Getting them right is part of the goal.

| User                  | Why they matter                                                 | Pain                                                                   | Gain                                                                         | Validated?                                |
| --------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------- |
| Recorder              | Source of all documentation. Without them, nothing exists.      | My footage gets seized or deleted. I have no proof.                    | My footage is already safe before anyone can take it.                        | Pain: yes. Gain: assumed.                 |
| Family                | Largest potential user base. Emotional urgency drives adoption. | I don't know where they are or if they're okay.                        | I know something happened, fast enough to act.                               | Pain: yes. Gain: assumed.                 |
| Support org           | One org = many recorders. Distribution partner.                 | We hear about incidents after the fact. We can't see patterns forming. | Real-time visibility across our coverage area.                               | Partial — NLG rejected video. Others TBD. |
| AG / Gov              | Acute current need. Budget, endorsement, jurisdictional reach.  | We're filing suits based on news clips and affidavits.                 | Independent, authenticated documentation aggregated across our jurisdiction. | Pain: yes. Gain: untested.                |
| Universities          | Budget, duty of care, captive distribution.                     | I don't know what's happening to my students until late.               | I know when students are in trouble, with documentation to act on.           | Untested.                                 |
| Civil rights attorney | Downstream buyer once volume exists (portal access).            | The footage I need exists somewhere but I can't find or verify it.     | Authenticated, discoverable footage for cases — without hunting.             | Partial — value confirmed, adoption not.  |
| Media                 | Coverage drives awareness and downloads.                        | I spend hours hunting for video. When I find it, I can't verify it.    | Verified footage finds me while the story is still breaking.                 | Pain: yes (Slade). Gain: assumed.         |


---
## Appendix

### How FP1 Evidence Asymmetry works

Evidence asymmetry operates on three axes:

| Axis | What happens | Consequence |
|------|-------------|-------------|
| **Absence** | No independent record is created. The individual has memory and a phone that may be taken. | The institution's version is the only version. There is nothing to challenge it with. |
| **Suppression** | The state seizes, withholds, or blocks access to evidence — including yours. (Renee Good, Jan 2026 DHS shooting: feds seized evidence, blocked local PD from investigating their own jurisdiction.) | Even when a record exists, it can be taken or locked away. The institution decides what evidence sees the light of day. |
| **Obfuscation** | The state floods the information space with competing claims. Without provenance, unverified footage is just another claim. | The truth exists but can't be distinguished from noise. It becomes dismissible — "that could be fake," "that's out of context," "we have a different account." |

Each axis implies a different product requirement: absence → create a record; suppression → make it unseizable; obfuscation → make it undeniable.

### How FP2 Severed Connection works

When the state takes custody of a person, every channel of communication is severed simultaneously:

| What happens | Consequence |
|---|---|
| Phone is confiscated or dies | Family can't reach them directly. |
| No proactive notification system exists | Nobody tells the family anything. They must search on their own. |
| ICE locator takes 24-72hrs, names are misspelled, 52% are transferred (Marshall Project) | Even active searching often fails. |
| Detainee may not know where they are or have access to a phone | The detained person can't help close the information gap either. |

FP2 is distinct from FP1: a family doesn't need footage or a legal record — they need to know their person is alive, where they are, and what to do next. The suffering is immediate, not downstream.

### How FP3 No Distribution Infrastructure breaks down

No distribution infrastructure operates at two scales:

- **Single incident:** The attorney doesn't know their client's arrest was recorded. The reporter doesn't know the footage exists. The footage is there, but no one who needs it can find it.
- **Systemic:** A thousand documented incidents that nobody can find or connect are invisible as a pattern. Institutions have evidence management systems, chain of custody, case databases. Civilians create documentation into a void.

The product boundary lives here: individual routing (my footage reaches my attorney) is MVP. Systemic discoverability (aggregation, hot spots, pattern visibility) is where institutional buyers and budget live — but it's architecturally complex and sharpens the risk tension.

### What we know vs. what we assume

| Validated                                                                              | Assumed (blocks decisions)                                     | Updated by validation                                                         |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Immigrant phone seizure is common; 92.1% not returned (American Immigration Council, immigration detention, n=1,162) | Users want documentation over connection                       |                                                                               |
| Family notification system is broken: 24-72hr delays                                   | Users would trust a new app with sensitive footage             |                                                                               |
| No active app does real-time encrypted video upload                                    | Someone will pay                                               |                                                                               |
| Bystander video has contradicted official accounts                                     | Network available during encounters                            |                                                                               |
| Feds have seized evidence and blocked local investigation                              | ~~Attorneys would adopt a tool that routes footage to them~~   | Immigration defense: footage not high value. Civil rights: yes, but post-hoc. |
| Governors say "record everything" — no infrastructure behind it                        | Orgs would distribute or fund the tool                         | NLG specifically is a no-go (reject video). Others TBD.                       |
| No distribution infrastructure for civilian documentation exists                       | App / play stores won't de-platform if not framed as anti-ICE. |                                                                               |
| AG offices actively filing suits, need authenticated documentation (acute)             |                                                                | New signal                                                                    |

### Hypotheses for resolving key tensions

Non-exhaustive, open to new ideas. These need validation.

- **Buyer ≠ user:** Institutional distribution, crowdfunding, urgency-driven adoption, give the app away and sell the infrastructure
- **Insurance product:** Two options. (1) Make the app useful in daily life so it's already installed when the crisis hits (document storage, scheduled safety check-ins with family). (2) Accept surge-driven adoption and design for rapid onboarding during enforcement waves — don't fight the cycle, ride it.
- **New risk:** E2E encryption, zero-knowledge architecture, selective disclosure, on-device redaction
