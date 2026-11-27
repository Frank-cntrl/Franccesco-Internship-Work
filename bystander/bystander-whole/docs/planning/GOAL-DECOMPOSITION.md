# Witness: Goal Decomposition

**Status**: UNVALIDATED — Analytical framework, not user research
**Last updated**: 2026-01-30
**Document type**: Validation checklist and analytical breakdown

---

## What This Document Is

This is a working document for validating that GOALS.md is complete and correctly prioritized.

It decomposes goals across:
- Stakeholders (all parties, not just primary)
- Phases (time-based goal changes)
- Threat vectors (what "safety" actually means)
- Contexts (where "credibility" varies)

**Purpose**: Catch what we missed. Surface tensions. Guide validation research.

**This is not truth** — it's a hypothesis about the full goal landscape.

---

## Table of Contents

1. [Stakeholder Map](#stakeholder-map)
2. [Creator Goals by Phase](#creator-goals-by-phase)
3. [Creator Safety Decomposed](#creator-safety-decomposed)
4. [Evidence Lifecycle Goals](#evidence-lifecycle-goals)
5. [Credibility by Context](#credibility-by-context)
6. [Community Stakeholders by Trust Tier](#community-stakeholders-by-trust-tier)
7. [Family/Trusted Contact Goals](#familytrusted-contact-goals)
8. [Platform Goals](#platform-goals)
9. [Adversary Goals](#adversary-goals)
10. [Goal Tensions](#goal-tensions)
11. [Gaps and Open Questions](#gaps-and-open-questions)

---

## Stakeholder Map

### Full Stakeholder List

| Category | Stakeholder | Relationship to Evidence | Primary Interest |
|----------|-------------|-------------------------|------------------|
| **Primary** | Creator | Records, owns, controls | Survival, safety, justice |
| **Primary** | Creator's Family | Trusted contacts | Know status, access if needed |
| **Primary** | Recipient | Receives access | Use evidence for purpose |
| **Secondary** | Defense Attorney | Represents creator or third party | Exculpatory evidence |
| **Secondary** | Prosecutor | State interest | Inculpatory evidence (complex) |
| **Secondary** | Journalist | Documents, publicizes | Story, public interest |
| **Secondary** | Advocacy Org | Supports creator, documents patterns | Systemic accountability |
| **Secondary** | Other Witnesses | Corroborate, add angles | Mutual support |
| **Secondary** | General Public | Consume, judge, act | Awareness, action |
| **Platform** | Witness (us) | Infrastructure provider | Mission, sustainability, safety |
| **Adversary** | Bad Actor on Scene | Suppress evidence | Avoid accountability |
| **Adversary** | Institution | Control narrative | Maintain legitimacy |
| **Adversary** | Platform Abuser | Misuse infrastructure | Host illegal/harmful content |

### Validation Status

| Stakeholder | Validated? | Evidence |
|-------------|------------|----------|
| Creator | Partially | 1 interview; research on detention |
| Creator's Family | Partially | Surfaced in interview |
| Defense Attorney | No | Assumed need |
| Journalist | No | Assumed need |
| Advocacy Org | No | Assumed; no org interviews |
| All others | No | Inference only |

---

## Creator Goals by Phase

| Phase | Time | Creator State | Primary Goals | Validation |
|-------|------|---------------|---------------|------------|
| **Pre-encounter** | Before | Normal | Preparedness, trusted contacts set up | Hypothesized |
| **Recording** | 0-5 min | Active, at risk | Evidence captured, uploading, not escalating | Hypothesized |
| **Immediate aftermath** | 5-60 min | Uncertain | Confirm upload, alert family, secure device | Hypothesized |
| **Hours after** | 1-24 hrs | Free or detained | Access footage, share selectively, family knows | Hypothesized |
| **Days after** | 1-7 days | Various | Review, decide on publicity, engage lawyer | Hypothesized |
| **Weeks/months after** | 1-12 mo | Legal process | Evidence usable in proceedings | Hypothesized |
| **Long-term** | 1+ years | Resolution | Historical record, closure | Hypothesized |

### Phase-Specific Implications

| Phase | What Must Work | Current Coverage |
|-------|----------------|------------------|
| Pre-encounter | Onboarding, trusted contact setup | Assumed in architecture |
| Recording | Camera, chunked upload, low battery handling | Assumed in architecture |
| Immediate aftermath | Upload confirmation, family alert | **Alerting not fully addressed** |
| Hours after (detained) | Delegate access, family notification | Trusted contacts, but alerting gap |
| Days after | Recovery, sharing | Addressed in architecture |
| Legal process | Export, chain of custody, testimony | Partially addressed (signing) |

---

## Creator Safety Decomposed

"Creator is safe" is not one goal. It's at least 9 distinct threats:

| Threat | Goal (Specific) | What Success Looks Like | Current Coverage |
|--------|-----------------|------------------------|------------------|
| Identified via our systems | We cannot identify creator | No user database | Addressed |
| Identified via subpoena to us | We cannot produce identity | Architectural inability | Addressed |
| Identified via video content | Creator controls what's in frame | UX considerations | Not addressed |
| Identified via metadata | Metadata doesn't expose creator | Decoupled, user-controlled | Addressed |
| Identified by recipient | Sharing doesn't reveal identity | Anonymous sharing option | **Not addressed** |
| Retaliated against at scene | Recording doesn't provoke | Discreet UX | Not addressed |
| Device forensics reveals app | App use not discoverable | Plausible deniability | **Not addressed** |
| Targeted as known Witness user | User list doesn't exist | No user database | Addressed |
| Coerced to unlock/share | Duress protection | Duress PIN, decoy mode | **Not addressed** |

### Gap Summary

| Gap | Severity | Notes |
|-----|----------|-------|
| Anonymous sharing (recipient can't identify creator) | Medium | May need for some use cases |
| Discreet recording UX | Medium | Competitive feature in some apps |
| Plausible deniability mode | Low-Medium | High-threat users may need |
| Duress protection | Low-Medium | Edge case but real for some users |

---

## Evidence Lifecycle Goals

| Stage | Goal | Definition | Current Coverage |
|-------|------|------------|------------------|
| **Captured** | Evidence exists | Recording happened, file exists on device | Assumed (camera works) |
| **Survives** | Evidence persists | Chunks in cloud before device lost | Core architecture |
| **Intact** | Evidence unmodified | Cryptographic verification passes | Signing planned |
| **Recoverable** | Creator can regain access | Recovery flow after device loss | Addressed |
| **Discoverable** | Others learn it exists | Metadata findable by authorized searchers | Addressed (opt-in) |
| **Requestable** | Others can ask for access | Request reaches creator or delegate | Addressed (inbox) |
| **Accessible** | Authorized parties can view | Decryption + download works | Addressed |
| **Credible** | Evidence is believable | Admissible/persuasive in target context | Partially (signing) |
| **Usable** | Evidence serves purpose | Outcome achieved | Out of our control |

### Lifecycle Gaps

| Gap | Description | Severity |
|-----|-------------|----------|
| Captured → Survives latency | How fast is first chunk uploaded? | High — core value prop |
| Credibility varies by context | Court vs. journalism vs. public | Medium — signing may not be enough |
| Usability | Format, export, compatibility | Medium — not addressed |

---

## Credibility by Context

"Evidence is credible" means different things in different contexts:

| Context | Standard | What Satisfies It | Current Coverage |
|---------|----------|-------------------|------------------|
| **Federal court** | FRE 901(a) authentication | Chain of custody, expert testimony, device signing | Signing planned |
| **State court** | Varies by jurisdiction | Similar, sometimes lower bar | Signing planned |
| **Civil litigation** | Preponderance standard | Metadata, testimony | Signing planned |
| **Journalism** | Editorial standards | Source verification, corroboration | Not addressed |
| **Public opinion** | Visceral believability | Unedited, real-time feel | Not addressed |
| **Counter-narrative** | Contradicts power's version | Timestamp, location, continuity | Metadata |
| **Historical record** | Archival standards | Preservation, context | Not addressed |

### Credibility Gaps

| Gap | Description | Severity |
|-----|-------------|----------|
| Journalism verification | How do journalists verify source? | Medium |
| Public trust | What makes public believe footage? | Low — content-dependent |
| Archival | Long-term preservation standards | Low — future concern |

---

## Community Stakeholders by Trust Tier

| Tier | Stakeholders | Trust Level | Suggested Access Model |
|------|--------------|-------------|----------------------|
| **Highest** | Creator's own attorney | Full trust | Direct share |
| **High** | Verified org attorney, trusted org | Pre-vetted | Org access with creator approval |
| **Medium-High** | Institutional journalist | Verifiable | Creator approval required |
| **Medium** | Independent journalist, other witness | Situational | Creator approval required |
| **Low** | General public | Unknown intent | Only via creator publication |
| **Adversarial** | Opposing counsel, prosecutor | Complex | Subpoena yields encrypted blob |

### Trust Model Gaps

| Gap | Description | Severity |
|-----|-------------|----------|
| Verification mechanism | How do we verify "is a lawyer"? | Medium |
| Org vetting | Which orgs are trusted? By whom? | Medium |
| Adversarial access | What if creator is defendant and evidence is inculpatory? | Complex — ethical |

---

## Family/Trusted Contact Goals

| Goal | Definition | Trigger | Current Coverage |
|------|------------|---------|------------------|
| **Know something happened** | Alert that recording started or emergency | Recording starts, or button press | **Partially — alerting not clear** |
| **Know recording is safe** | Footage uploaded successfully | Upload complete | Not addressed |
| **Know creator status** | Detained? Released? Location? | Creator updates or silence | **Not addressed** |
| **Access evidence if needed** | View/download footage | Creator grants or delegation | Trusted contacts planned |
| **Act on creator's behalf** | Approve access requests | Creator unavailable | Delegation planned |
| **Find creator** | Physical location if detained | Emergency | **Not addressed — may be out of scope** |

### Family Goal Gaps

| Gap | Severity | Notes |
|-----|----------|-------|
| Proactive alerting (not just trusted contact access) | **High** | Interview surfaced this as priority |
| Creator status updates | Medium | Detention tracking is complex |
| Location of detained creator | Out of scope? | ICEBlock was killed for this |

---

## Platform Goals

| Goal | Type | Definition | Validation |
|------|------|------------|------------|
| **Mission delivery** | Primary | Enable accountability for those who need it | N/A — our definition |
| **Operational sustainability** | Constraint | Revenue covers costs, business continues | Pricing model exists |
| **Legal safety** | Constraint | Cannot be compelled, cannot be liable | Architecture designed for this |
| **Trust** | Enabler | Users believe we do what we say | Unvalidated |
| **Not a vector for harm** | Constraint | Platform isn't used for abuse | Abuse deterrence planned |
| **Growth** | Secondary | More users who need this have access | Unvalidated |

---

## Adversary Goals

Understanding what adversaries want helps us understand what we're defending against:

| Adversary | Their Goal | Their Attack Vector | Our Defense |
|-----------|-----------|---------------------|-------------|
| **Officer at scene** | Suppress evidence | Seize device, intimidate | Real-time upload |
| **Agency** | Control narrative | Official version, discredit footage | Signing, metadata |
| **Prosecutor (against creator)** | Obtain evidence | Subpoena platform | E2E, no associations |
| **Foreign government** | Identify dissidents | Legal pressure, surveillance | No user database |
| **Platform abuser** | Host illegal content | Upload CSAM, piracy | Abuse deterrence |
| **Hacker** | Extract data | Attack infrastructure | E2E, no PII |
| **Troll/doxxer** | Identify and harass creators | Abuse discovery system | Opt-in discovery, no identity |

---

## Goal Tensions

Goals that conflict with each other:

| Goal A | Goal B | Tension | Resolution in Current Architecture |
|--------|--------|---------|-----------------------------------|
| Evidence is discoverable | Creator is safe | More metadata = more exposure | Opt-in discovery; creator chooses |
| Evidence survives | Works offline | Real-time upload needs network | Parallel local + cloud; best-effort |
| Creator is safe | Evidence is credible | Anonymity vs. authentication | Signing proves device, not person |
| Family alerted | Creator is safe | Alert could expose creator | Trusted contact model (but gap) |
| Platform sustainability | Free access | Revenue needed | Freemium model, caps |

### Unresolved Tensions

| Tension | Status |
|---------|--------|
| Footage priority vs. alerting priority | **CRITICAL — need user research** |
| Recipient trust verification vs. privacy | Not fully designed |
| Adversarial legal access (inculpatory evidence) | Not addressed |

---

## Gaps and Open Questions

### Critical Gaps

| Gap | Description | Impact |
|-----|-------------|--------|
| **Alerting not fully designed** | Interview suggested this is priority; architecture focuses on footage | May be building wrong thing |
| **Anonymous sharing** | Recipient can potentially identify creator | Safety gap for some users |
| **Creator status updates** | No way to know if creator is detained | Family goal unmet |

### Open Questions

| Question | Why It Matters | Priority |
|----------|---------------|----------|
| Is footage or alerting the user priority? | Determines everything | **Critical** |
| Who are actual users? | Validates stakeholder model | High |
| Do recipients need discovery, or just direct sharing? | Determines if discovery system is worth building | High |
| What trust verification is needed for orgs/lawyers? | Determines access model | Medium |
| Is "find detained family" in scope? | Determines scope; ICEBlock was killed for this | Medium |
| What export formats are needed for legal use? | Determines usability | Medium |
| Is duress protection needed? | Determines safety completeness | Low-Medium |

---

## Using This Document

1. **Before designing a mechanism**: Check if all relevant goals are covered
2. **When prioritizing**: Reference goal hierarchy and tensions
3. **When researching**: Use gaps and questions as interview guide
4. **When reviewing**: Check if new information invalidates assumptions

---

## Related Documents

| Document | Purpose |
|----------|---------|
| [GOALS.md](../archive/GOALS.md) | Original goal statements (archived) |
| [Architecture Spec](../specs/architecture-overview.md) | How we achieve goals (canonical) |
| [evidence-log.md](../ux-research/evidence-log.md) | Evidence for/against goals |
