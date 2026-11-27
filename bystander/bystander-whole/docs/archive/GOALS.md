# Witness: Goals

**Status**: HYPOTHESIS — Our best current theory, not validated
**Last updated**: 2026-01-30

---

## What This Document Is

This is our best current theory of what Witness should achieve. It states goals as we currently understand them — who we serve, what they need, and what success looks like.

Everything here is hypothesis until validated with users and experts.

---

## Who We Serve

### Creator

The person recording an encounter with authorities.

**What they need:**
- Evidence survives even if device is seized mid-recording
- Evidence is recoverable if device is lost
- Evidence can be shared with people who can help (lawyers, journalists, orgs)
- Evidence is believable when used
- Recording and sharing doesn't expose them to retaliation
- Family knows if something happens to them

**Open question:** Is "evidence survives" or "family knows" the higher priority? One interview suggested alerting family may matter more than footage. This is unresolved.

### Creator's Family / Trusted Contacts

People the creator designates before an incident.

**What they need:**
- Know when creator triggers an alert or starts recording
- Know creator's status if they're detained
- Access creator's evidence if creator can't act
- Ability to respond to access requests on creator's behalf

### Recipients

Lawyers, journalists, advocacy orgs, and others who need evidence for accountability.

**What they need:**
- Discover that relevant evidence exists
- Request access from the creator
- Receive access when granted
- Verify the evidence is authentic
- Use the evidence for its intended purpose (court, publication, advocacy)

---

## What We're Trying to Achieve

### 1. Evidence Survives

Footage reaches secure storage during recording, not after. If the device is seized mid-recording, whatever was recorded up to that point is safe.

**Why it matters:** iCloud and Google Photos upload after recording stops. If the phone is taken during recording, nothing has uploaded. The core scenario we address.

### 2. Evidence Is Accessible

Creators can recover their evidence after losing a device. Trusted contacts can access evidence when creators cannot act. Recipients can receive evidence when creators grant access.

**Why it matters:** Evidence that survives but can't be accessed is useless.

### 3. Evidence Can Be Found and Requested

People who need evidence — lawyers building a case, journalists investigating an incident, advocacy orgs documenting patterns — can:

1. **Discover** that relevant footage exists (search by time, location, tags)
2. **Request** access from the creator
3. **Receive** access if the creator approves (or if a delegate approves on their behalf)

The creator controls the gate. They see requests and decide: approve or deny.

**Why it matters:** Evidence that exists but can't be found can't serve accountability. The lawyer doesn't know to ask. The journalist doesn't know the footage exists. Discovery bridges "evidence exists" and "evidence is used." But the creator — not the platform — decides who gets access.

**Note:** Discoverability is opt-in. Creators choose whether to make their footage findable. This goal is in tension with creator protection.

### 4. Evidence Is Credible

Footage is cryptographically signed by the recording device. It can be verified as unmodified. It has metadata (time, location) that supports its use.

**Why it matters:** Without credibility, evidence can be dismissed as fabricated or edited.

### 5. Creators Are Protected

We cannot identify who recorded what. We cannot produce user identity under subpoena. Recording and sharing doesn't create a trail back to the creator.

**Why it matters:** People recording authorities face retaliation risk. The system must not make that worse.

### 6. Family Knows Status

Trusted contacts are notified when creator triggers an alert. They can see that recordings were made. They can act on creator's behalf if creator is detained.

**Why it matters:** One interview surfaced this as potentially the highest priority. Detention means inability to communicate. Family needs to know.

**Note:** This goal may be more important than "evidence survives." We haven't validated the priority.

### 7. We Cannot Be Compelled

We architecturally cannot produce content, identity, or associations. Subpoenas yield encrypted blobs we can't decrypt and associations we don't store.

**Why it matters:** If we can be compelled to produce user data, we become a liability to users instead of protection.

### 8. We Are Not a Vector for Harm

The platform is not useful for abuse (CSAM, piracy, harassment). Design-level choices make it unattractive for misuse while serving legitimate evidence documentation.

**Why it matters:** E2E encryption means we can't moderate. We deter abuse through design, not surveillance.

---

## When Goals Conflict

**Evidence accessible vs. Creator protected**

More accessibility means more metadata, more discoverability, more ways evidence can be found. More protection means less metadata, less discoverability.

*Our position:* Creator chooses. Default is private (protected). Discoverable is opt-in (accessible). Creator controls the trade-off.

**Evidence survives vs. Works offline**

Real-time upload requires network. Recording must work without network.

*Our position:* Both. Parallel local and cloud storage. Local always works. Cloud uploads when possible.

**Family alerted vs. Creator protected**

Alerting family could expose that creator was recording, which could be used against them.

*Our position:* Trusted contact model — alerts go only to pre-designated contacts, not broadcast.

**Platform sustainable vs. Free access**

We need revenue. Users need access regardless of ability to pay.

*Our position:* Freemium. Free tier with limits. Paid tiers for more. Sponsored seats for those who can't pay.

---

## What Success Looks Like

| Goal | Success |
|------|---------|
| Evidence survives | Footage uploads during recording; survives device seizure |
| Evidence accessible | Recovery works; recipients can receive access; trusted contacts can act |
| Evidence findable/requestable | Relevant evidence can be discovered; requests reach creators; approved recipients get access |
| Evidence credible | Signatures verify; evidence accepted in legal/journalistic contexts |
| Creators protected | Zero creator identifications via our systems or data |
| Family knows | Trusted contacts notified promptly; can act when creator detained |
| Cannot be compelled | Subpoenas yield only encrypted blobs with no associations |
| Not vector for harm | Platform not used for abuse at meaningful scale |

---

## What We Don't Know

| Question | Why It Matters |
|----------|---------------|
| Is footage or alerting the priority? | Determines core focus |
| Who are our actual users? | Validates stakeholder model |
| What do users currently do? | Defines baseline |
| Would recipients use discovery? | Validates discovery system value |
| What would users pay? | Validates business model |
| Do these goals match user needs? | Validates everything |

---

## Related Documents

| Document | Purpose |
|----------|---------|
| [GOAL-DECOMPOSITION.md](GOAL-DECOMPOSITION.md) | Full analytical breakdown of these goals |
| [ARCHITECTURE.md](../architecture/ARCHITECTURE.md) | How we plan to achieve these goals |
