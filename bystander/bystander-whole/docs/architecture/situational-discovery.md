# Situational Discovery — Requirements & Open Questions

**Status:** Future feature (not MVP)
**Created:** January 2026
**Last updated:** January 2026

---

## What This Feature Is

Allow videos from the same incident/event to be discovered and linked by trusted parties, enabling collaborative evidence gathering without requiring users to know each other in advance.

**Example:** 50 people record a protest. A civil rights lawyer can discover "50 videos exist from this event" and request access from willing participants — without Witness revealing who recorded what.

---

## Hard Requirement

**Witness must be architecturally UNABLE to reveal the user-to-video mapping.**

Not unwilling. Unable. Same principle as E2E encryption for content. "We can't" not "we won't."

When served with a legal demand for "who uploaded videos from this event," our answer must be:

> "We cannot identify who uploaded specific videos. That information does not exist on our servers."

### What this means

| Requirement | Status |
|-------------|--------|
| Adversary cannot discover WHO recorded specific videos | **Hard requirement** |
| Adversary cannot access video content without user grant | **Hard requirement** |
| Witness cannot be compelled to reveal user-to-video mapping | **Hard requirement** |
| Architecture must make revelation impossible, not just policy-prohibited | **Hard requirement** |

---

## Open Questions Requiring Security Evaluation

Everything below is **unexplored and unevaluated**. These are questions, not answers.

### Can we safely cluster videos by time/location?

**Unknown.** Needs security analysis.

| Question | Risk to evaluate |
|----------|------------------|
| If we store event/location clustering, does that create a side channel? | Clustering pattern might reveal information even without user IDs |
| Can adversary use cluster existence to compel further disclosure? | "You have 47 videos from this protest — give us connection logs" |
| Is any server-side clustering safe, or must it be purely client-side? | TBD |
| Does knowing "N videos exist at location X" reveal anything dangerous? | Adversary was there — but does confirmation have legal implications? |

### What metadata (if any) can we safely store?

**Unknown.** Each piece needs evaluation.

| Metadata | Question |
|----------|----------|
| Location hash | Safe to store? Can it be subpoenaed meaningfully? |
| Time window | Safe to store? |
| Video count per cluster | Safe to expose? To whom? |
| Blob existence | Currently stored — is this sufficient or problematic? |

### Possible approaches (all need evaluation)

These are **ideas to evaluate**, not recommendations:

| Approach | Needs evaluation for |
|----------|---------------------|
| Server stores event_hash + blob (no user ID) | Does this actually protect identity? What can be inferred? |
| Pure client-side clustering (server knows nothing) | Is this even feasible for discovery? |
| Trusted intermediary model | Does this just shift the liability? |
| Cryptographic approaches (ZK proofs, etc.) | Feasibility? Maturity? Audit-ability? |

---

## Current Understanding of Acceptable/Not Acceptable

**Preliminary** — subject to revision after security evaluation.

### Likely acceptable

| What | Reasoning (needs validation) |
|------|------------------------------|
| Adversary discovers "videos exist from this event" | They were there; they know people were recording |

### Definitely not acceptable

| What | Why |
|------|-----|
| Adversary discovers WHO recorded specific videos | Safety risk to witnesses |
| Adversary accesses video content without user grant | Violates E2E model |
| Information enables compelling Witness to reveal identities | We become a liability |

---

## MVP Implications

### What we know

At MVP, do not create architecture that **forecloses** the ability to meet the hard requirement later.

### What we don't know

- Whether MVP should store user → video mapping at all
- Whether we need to solve this fully before MVP (to avoid migration pain)
- What the actual tradeoffs are between MVP simplicity and future flexibility

**These need Technical Architect evaluation before MVP architecture is finalized.**

---

## Work Required Before Implementation

1. **Security evaluation** of clustering approaches — what's actually safe?
2. **Legal review** — what can we be compelled to reveal, and how does architecture affect that?
3. **Technical feasibility** of client-side-only discovery
4. **Threat modeling** — full adversary analysis for each approach
5. **Cryptographic review** if pursuing ZK or similar approaches

---

## Decision Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-01 | Documented hard requirement: architecturally unable to reveal user-to-video mapping | Core privacy protection for witnesses |
| 2026-01 | Marked clustering and metadata questions as requiring security evaluation | Avoid assuming solutions before analysis |

---

*This document captures the requirement and open questions. Implementation approach TBD after security evaluation.*
