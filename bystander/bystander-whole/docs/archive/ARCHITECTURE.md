# [SUPERSEDED] Witness: Architecture

**Status**: SUPERSEDED — See `docs/specs/architecture-overview.md` for the canonical architecture reference.
**Last updated**: 2026-01-30
**Document type**: Problem-solution architecture

---

## Validation Status

| Aspect | Status |
|--------|--------|
| Problem definitions | Hypothesized — based on research, not user validation |
| Mechanisms | Unvalidated — internally consistent, not tested |
| Alternatives analysis | Incomplete — some gaps |
| Technical feasibility | Assumed — no prototypes |
| Security soundness | Unvalidated — no external review |

---

## What This Document Is

This document defines **how we plan to achieve the goals** defined in `../planning/GOALS.md`.

Each section:
1. States a **problem** we need to solve
2. Lists **constraints** from `../planning/GOALS.md`
3. Proposes a **current theory** (mechanism)
4. Explains **why this approach**
5. Lists **alternatives considered**
6. Notes **open questions**
7. Maps **dependencies** to other problems

A reader should understand what problems we're solving and our current best thinking on solutions.

---

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [Problem: Evidence Survival](#problem-evidence-survival)
3. [Problem: Storage Abuse Without User Tracking](#problem-storage-abuse-without-user-tracking)
4. [Problem: Legitimate App Verification Without User Database](#problem-legitimate-app-verification-without-user-database)
5. [Problem: Content Protection From Platform and Subpoenas](#problem-content-protection-from-platform-and-subpoenas)
6. [Problem: Discovery Without Linking Metadata to Video](#problem-discovery-without-linking-metadata-to-video)
7. [Problem: Recovery Without Central Key Escrow](#problem-recovery-without-central-key-escrow)
8. [Problem: Incapacitated Creator Access](#problem-incapacitated-creator-access)
9. [Problem: Messaging Without Logging](#problem-messaging-without-logging)
10. [Problem: Debugging Without Subpoena Exposure](#problem-debugging-without-subpoena-exposure)
11. [Problem: IP Exposure During Real-Time Upload](#problem-ip-exposure-during-real-time-upload)
12. [Problem: Abuse Deterrence Without Content Moderation](#problem-abuse-deterrence-without-content-moderation)
13. [Problem: Evidence Authenticity](#problem-evidence-authenticity)
14. [Threat Model Summary](#threat-model-summary)
15. [Subpoena Response Matrix](#subpoena-response-matrix)
16. [What We Store vs. Don't Store](#what-we-store-vs-dont-store)
17. [Future Enhancements](#future-enhancements)
18. [Decision Log](#decision-log)

---

## Executive Summary

Witness is accountability infrastructure with architectural privacy guarantees. We enable evidence to survive and be used while making it technically impossible for us to identify users, access content, or connect metadata to video blobs.

**Core principle**: Accountability-first, privacy-enabling. We protect users so they can safely create and share evidence. We architect ourselves out of being a liability—not "we won't comply" but "we cannot comply."

### What We Are

- Encrypted storage infrastructure
- A bulletin board for access requests
- A metadata index (for users who opt in)
- A relay for encrypted messages (no logging)

### What We Are Not

- A user database
- A content moderator
- An identity provider
- A gatekeeper to access
- A "hide from authorities" tool

---

## Problem: Evidence Survival

### What We're Solving

When someone recording an encounter has their phone seized mid-recording, standard cloud backup services (iCloud, Google Photos) haven't uploaded anything yet — they upload after recording stops. The evidence is lost with the device.

**The core requirement**: Evidence must reach secure storage *during* recording, not after.

### Constraints

| Constraint | Source |
|------------|--------|
| Must work on unreliable mobile networks | Technical reality |
| Recording must never fail due to network | GOALS: Evidence survives |
| Must handle partial uploads | Network interruption |
| Local copy must exist regardless of network | Resilience |

### Current Theory: Real-Time Chunked Upload

Record video in chunks and upload each chunk as it completes, in parallel with continued recording.

#### How It Works

```
Camera → Encoder (H.264, 1080p)
    ↓
Parallel write:
    → Local storage (always)
    → Chunk buffer (for upload)
        ↓
    Encrypt chunk (AES-256-GCM, per-chunk key)
        ↓
    Upload to R2 via Workers
        ↓
    Track sync status in local DB
```

#### Chunk Strategy

| Chunk | Size | Rationale |
|-------|------|-----------|
| First chunk | 2-3 seconds | Get *something* to cloud within 3 seconds |
| Subsequent chunks | 5-10 seconds | Balance data loss vs. overhead |
| Future | Adaptive | Adjust based on network conditions |

#### Video Bitrates (Reference)

| Resolution | Bitrate | Size/min |
|------------|---------|----------|
| 1080p 30fps | ~10 Mbps | 60 MB |
| 1080p 60fps | ~15 Mbps | 90 MB |
| 4K 30fps | ~23 Mbps | 170 MB |
| 4K 60fps | ~53 Mbps | 400 MB |

### Why This Approach

| Requirement | How Chunking Satisfies It |
|-------------|---------------------------|
| Evidence survives seizure | Uploaded chunks survive even if device taken |
| Works on unreliable network | Each chunk is independent; partial success is progress |
| Recording never fails | Local write happens regardless of network |
| Minimal data loss | Small chunks = small loss window |

### Alternatives Considered

| Alternative | Pros | Cons | Status |
|-------------|------|------|--------|
| Live streaming (like Instagram) | Real-time by nature | No local copy; network failure = recording failure | Rejected |
| Post-recording upload (iCloud model) | Simple; proven | Defeats entire value prop | Rejected |
| Single-file upload during recording | Simpler than chunks | All-or-nothing; can't resume | Rejected |
| Peer-to-peer backup | No central server | Requires nearby peer; complexity | Not evaluated |

### Open Questions

- [ ] What's the optimal chunk size given typical LTE upload speeds?
- [ ] How do we handle low battery during upload?
- [ ] Should chunk size adapt to network conditions in v1?
- [ ] What codec settings balance quality vs. upload speed?

### Dependencies

| Relationship | Problem |
|--------------|---------|
| **Depends on** | Content Protection (chunks must be encrypted) |
| **Depends on** | Storage Abuse Prevention (uploads need quota) |
| **Enables** | All downstream goals (discovery, access, credibility) |

### Validation Status

| Aspect | Status |
|--------|--------|
| Technically feasible | High confidence — standard patterns |
| Solves the problem | Theoretical — not tested with users |
| Performance acceptable | Unknown — needs prototype |

---

## Problem: Storage Abuse Without User Tracking

### What We're Solving

We need to limit how much storage each user consumes (to control costs and prevent abuse), but we cannot create associations between storage usage and user identity. Client-side enforcement alone is insufficient — a modified app or exploit could bypass it.

**The tension**: Server-side enforcement typically requires knowing "user X has used Y bytes." We need enforcement without that knowledge.

### Constraints

| Constraint | Source |
|------------|--------|
| Cannot associate storage with user identity | GOALS: Creator safety |
| Cannot associate storage with specific content | GOALS: Legal safety |
| Must prevent abuse at scale | GOALS: Platform sustainability |
| Must support paid tiers | GOALS: Platform sustainability |
| One allocation per device | Abuse prevention |

### Current Theory: Anonymous Storage Tokens

A token represents a storage allocation. It tracks remaining capacity without tracking what's stored or who owns it.

#### How It Works

| Concept | Description |
|---------|-------------|
| Token | A storage allocation (e.g., 2 GB for free tier) |
| Issuance | One per device (enforced by device attestation) |
| Tracking | `token_id → remaining_bytes` |
| NOT tracked | `token_id → user` or `token_id → specific videos` |

#### Flow

```
First launch
    ↓
Device attestation proves genuine device/app
    ↓
Server issues storage token: {token_id: "ABC", bytes_remaining: 2147483648}
    ↓
Each upload: App presents token_id + upload size
    ↓
Server verifies attestation, deducts from token balance
    ↓
Server stores: token_id → remaining_bytes
Server does NOT store: token_id → video_ids
```

#### Paid Tier Handling

| Tier | Token allocation | Payment association |
|------|-----------------|---------------------|
| Free | 2 GB | None |
| Standard | 20 GB | Stripe customer ID |
| Pro | 100 GB | Stripe customer ID |

For paid tiers:
- User pays via Stripe
- We link token to Stripe customer ID for billing
- We know: "Stripe customer XYZ has a 20 GB token"
- We don't know: which videos, what content

#### What We Can/Cannot Answer

| Query | Response |
|-------|----------|
| "How much storage does token ABC have remaining?" | "1.3 GB" |
| "What videos are stored under token ABC?" | "We don't store that association" |
| "Who owns token ABC?" | "We don't store that association" (or Stripe customer ID for paid) |

### Why This Approach

| Requirement | How Tokens Satisfy It |
|-------------|----------------------|
| Server-side enforcement | Server tracks balance, rejects when depleted |
| No user tracking | Token ID is random, not linked to identity |
| No content tracking | Balance tracked, not what's in it |
| Paid tier support | Stripe ID links to token, not to content or user |
| One-per-device | Device attestation prevents token farming |

### Alternatives Considered

| Alternative | Pros | Cons | Status |
|-------------|------|------|--------|
| Client-side only | Simple | Bypassable; no real enforcement | Rejected |
| Account-based quotas | Industry standard | Creates user database | Rejected |
| Content-hash tracking | Could detect duplicates | Creates token → content association | Rejected |
| Proof-of-storage | Privacy-preserving | Complex; unproven | Not evaluated |
| Deposit/stake model | Economic incentive | Barrier to entry | Not evaluated |

### Open Questions

- [ ] What happens when token exhausted mid-upload?
- [ ] Can tokens be refilled when videos deleted?
- [ ] How do we handle token recovery after device loss?
- [ ] Fallback for devices that don't support attestation?

### Dependencies

| Relationship | Problem |
|--------------|---------|
| **Depends on** | Legitimate App Verification (attestation) |
| **Enables** | Evidence Survival (quota for uploads) |
| **Enables** | Abuse Deterrence (limits as deterrent) |

### Validation Status

| Aspect | Status |
|--------|--------|
| Technically feasible | High confidence |
| Maintains privacy | Theoretical — needs security review |
| Prevents abuse | Unknown — needs threat modeling |

---

## Problem: Legitimate App Verification Without User Database

### What We're Solving

We need to verify that requests come from genuine, unmodified Witness apps on real devices, without creating a user database or collecting phone numbers.

### Constraints

| Constraint | Source |
|------------|--------|
| Cannot create user database | GOALS: Creator safety |
| Cannot collect phone numbers | GOALS: Creator safety |
| Must prevent emulators/bots | GOALS: Abuse prevention |
| Must prevent modified apps | GOALS: Abuse prevention |
| Must limit tokens per device | GOALS: Storage enforcement |

### Current Theory: Device Attestation Only

Use platform-provided attestation APIs to verify genuine device and app without tracking users.

#### How It Works

| Platform | Mechanism | What It Provides |
|----------|-----------|------------------|
| iOS | DeviceCheck | Store 2 bits per device ("has token", "banned") |
| iOS | App Attest | Verify genuine, unmodified app |
| Android | Play Integrity | Verify real device, genuine app |

#### What Device Attestation Provides

| Check | Verified |
|-------|----------|
| Real device (not emulator) | Yes |
| Genuine app (from store, unmodified) | Yes |
| App hasn't been tampered with | Yes |
| One token per device | Yes (via attestation flags) |

#### What We Know vs. Don't Know

| We Know | We Don't Know |
|---------|---------------|
| Device attestation passed | Who the user is |
| Attestation flags (has token, banned) | Which videos they uploaded |
| Request is from genuine app | Device identifier (after verification) |

### Why This Approach

| Requirement | How Attestation Satisfies It |
|-------------|------------------------------|
| No user database | Only attestation flags, not identity |
| No phone collection | Not needed for verification |
| Prevents emulators | Attestation fails on emulators |
| Prevents modified apps | Attestation verifies app integrity |
| One token per device | DeviceCheck bits track issuance |

### Alternatives Considered

| Alternative | Pros | Cons | Status |
|-------------|------|------|--------|
| Phone number verification | Familiar pattern | Creates phone database; privacy violation | Rejected |
| Email verification | Familiar pattern | Creates email database | Rejected |
| CAPTCHA only | Simple | Doesn't prevent modified apps | Rejected |
| No verification | Simplest | Vulnerable to abuse | Rejected |
| Hardware key (YubiKey) | Strong | Too much friction | Rejected |

### Open Questions

- [ ] What's the fallback for unsupported devices?
- [ ] How do we handle attestation service outages?
- [ ] Can attestation be bypassed on jailbroken devices?

### Dependencies

| Relationship | Problem |
|--------------|---------|
| **Enables** | Storage Abuse Prevention (token issuance) |
| **Enables** | Abuse Deterrence (genuine app verification) |

### Validation Status

| Aspect | Status |
|--------|--------|
| Technically feasible | High confidence — Apple/Google APIs exist |
| Sufficient for security | Unknown — needs security review |

---

## Problem: Content Protection From Platform and Subpoenas

### What We're Solving

We store user video content but must be unable to view it ourselves or produce it in usable form under subpoena.

### Constraints

| Constraint | Source |
|------------|--------|
| Cannot access user content | GOALS: Creator safety, Legal safety |
| Must survive device loss | GOALS: Evidence survives |
| Must be accessible by user | GOALS: Evidence accessible |
| Cannot be key escrow | GOALS: Legal safety |

### Current Theory: E2E Encryption with User-Held Keys

Encrypt content client-side with keys that never leave the user's device (except via recovery).

#### How It Works

| Component | Implementation |
|-----------|---------------|
| Encryption | AES-256-GCM (per-video key) |
| Key generation | Client-side |
| Key storage | User's device (Secure Enclave) |
| What we store | Encrypted blobs indexed by random `video_id` |

#### Upload Flow

```
Recording completes
    ↓
App generates encryption key for this video
    ↓
Video encrypted client-side (per-chunk during upload)
    ↓
Encrypted blob uploaded with random video_id
    ↓
Key stored on device (included in recovery payload)
    ↓
We receive: encrypted blob + video_id
We never receive: encryption key
```

### Why This Approach

| Requirement | How E2E Satisfies It |
|-------------|---------------------|
| Cannot access content | Don't have keys |
| Subpoena yields nothing useful | Can only produce encrypted blobs |
| User can access | User has keys |
| Survives device loss | Via recovery system |

### Alternatives Considered

| Alternative | Pros | Cons | Status |
|-------------|------|------|--------|
| Server-side encryption | Simpler | We hold keys; defeats purpose | Rejected |
| No encryption | Simplest | Completely defeats purpose | Rejected |
| Hardware security modules | Stronger | We still control HSM | Rejected |
| Third-party key management | Distributes trust | Still a key escrow | Not evaluated |

### Open Questions

- [ ] Per-video keys vs. master key with derivation?
- [ ] Key rotation strategy?
- [ ] Performance impact of per-chunk encryption?

### Dependencies

| Relationship | Problem |
|--------------|---------|
| **Depends on** | Recovery (keys must be recoverable) |
| **Enables** | Legal safety (subpoena response) |
| **Required by** | Evidence Survival (chunks encrypted before upload) |

### Validation Status

| Aspect | Status |
|--------|--------|
| Cryptographically sound | High confidence — standard AES-GCM |
| Implementation security | Unknown — needs code review |

---

## Problem: Discovery Without Linking Metadata to Video

### What We're Solving

Evidence that can't be found can't be used for accountability. But traditional discovery systems link metadata to content, creating exposure. We need to enable discovery without creating linkages.

### Constraints

| Constraint | Source |
|------------|--------|
| Cannot link metadata to video blob | GOALS: Legal safety |
| Must enable authorized search | GOALS: Evidence discoverable |
| Creator controls discoverability | GOALS: Creator safety |
| Must support access requests | GOALS: Evidence requestable |

### Current Theory: Decoupled Metadata Index

Metadata and video blobs are stored separately with no link between them. Only the user's device knows which metadata corresponds to which video.

#### What We Store

| Record | Fields | Links to |
|--------|--------|----------|
| Video blob | `video_id`, `encrypted_blob` | Nothing |
| Metadata (if opted in) | `metadata_id`, `timestamp`, `location`, `tags` | `inbox_id` only |
| Inbox | `inbox_id`, `messages[]` | `metadata_id` only |

#### What We Cannot Answer

| Query | Response |
|-------|----------|
| "What metadata belongs to video ABC?" | "We don't store that association" |
| "What video has this metadata?" | "We don't store that association" |
| "Who uploaded video ABC?" | "We don't store that association" |

#### Discovery Flow

```
Searcher (lawyer/journalist/org)
    ↓
Searches metadata index: "footage near [location] on [date]"
    ↓
We return: metadata_id (NOT video_id)
    ↓
Searcher submits access request to inbox
    ↓
Request stored in inbox
    ↓
User's app checks inbox
    ↓
User sees request, decides: approve / deny
    ↓
If approved, user sends directly to requester:
    - video_id (which blob to download)
    - decryption key
    ↓
Requester downloads blob from us, decrypts locally
```

**Critical**: We are never in the path that connects metadata to video blob. That handoff happens directly between user and requester.

#### Privacy Levels (User Choice)

| Level | What's in metadata index | Default? |
|-------|-------------------------|----------|
| **Private** | Nothing | Yes |
| **Discoverable** | Metadata (time, location, tags) | Opt-in |
| **Org-shared** | Metadata visible to specific org | Opt-in |

### Why This Approach

| Requirement | How Decoupling Satisfies It |
|-------------|----------------------------|
| No metadata ↔ video link | Separate storage, no association |
| Subpoena for metadata | Can't identify which video |
| Subpoena for video | Can't identify which metadata |
| Discovery still works | Via inbox system + user decision |

### Alternatives Considered

| Alternative | Pros | Cons | Status |
|-------------|------|------|--------|
| No discovery | Simplest; most private | Evidence can't be found | Rejected for public accountability use |
| Linked metadata | Standard approach | Creates association | Rejected |
| Hash-based linking | Cryptographic | Still a link we store | Rejected |
| Public metadata only | No inbox needed | Less privacy control | Not evaluated |

### Open Questions

- [ ] What location precision for metadata? (Exact, neighborhood, city?)
- [ ] Who can search? (Open, verified, org-only?)
- [ ] What metadata fields to index?
- [ ] How long to retain metadata if video deleted?

### Dependencies

| Relationship | Problem |
|--------------|---------|
| **Depends on** | Messaging (access requests via inbox) |
| **Depends on** | Content Protection (key sharing to approved recipients) |
| **Enables** | Community access to evidence |

### Validation Status

| Aspect | Status |
|--------|--------|
| Technically feasible | High confidence |
| Actually decoupled | Needs security review |
| Useful for accountability | Unknown — needs user research |

---

## Problem: Recovery Without Central Key Escrow

### What We're Solving

User holds keys. User loses phone. Without recovery, content is permanently inaccessible. But centralized key escrow makes us a target and defeats privacy guarantees.

### Constraints

| Constraint | Source |
|------------|--------|
| Cannot be key escrow | GOALS: Legal safety |
| Must enable recovery | GOALS: Evidence accessible |
| User must control recovery | GOALS: Creator control |
| Must not require remembering complex keys | GOALS: Usability |

### Current Theory: Encrypted Cloud Backup to User's Storage

Recovery payload is encrypted with a user-chosen passphrase and stored in user's own cloud storage (iCloud/Google Drive).

#### Setup Flow

```
User creates strong recovery passphrase
    ↓
Recovery payload (keys + mappings) encrypted with passphrase
    ↓
Encrypted blob stored in user's iCloud / Google Drive
```

#### Recovery Flow

```
User loses device
    ↓
Installs app on new device
    ↓
Selects "Recover from backup"
    ↓
App retrieves encrypted blob from user's cloud storage
    ↓
User enters passphrase
    ↓
Payload decrypted, keys + mappings restored
```

#### Recovery Payload Contents

```json
{
  "keys": {
    "master_key": "...",
    "video_keys": {"V1": "...", "V2": "..."}
  },
  "mappings": [
    {"video_id": "V1", "metadata_id": "M1"},
    {"video_id": "V2", "metadata_id": "M2"}
  ],
  "inboxes": ["inbox_M1", "inbox_M2"],
  "token_id": "ABC123"
}
```

**Note**: Payload contains no PII. Just IDs, keys, and mappings.

#### What We're Involved In

Nothing. Recovery happens between user's device and their own cloud storage. We cannot help with recovery. We cannot reset passwords. We don't have the data.

### Why This Approach

| Requirement | How This Satisfies It |
|-------------|----------------------|
| Not key escrow | We never see keys or recovery payload |
| User controls | Their passphrase, their cloud storage |
| Usable | Passphrase easier than raw keys |
| Survives our compromise | We have nothing to leak |

### Alternatives Considered

| Alternative | Pros | Cons | Status |
|-------------|------|------|--------|
| We hold recovery keys | Simple UX | Makes us key escrow | Rejected |
| Shamir secret sharing | Distributed trust | Complex UX; reconstruction issues | Rejected |
| Hardware backup (USB) | Offline | Easy to lose; friction | Not evaluated |
| Social recovery (friends hold shards) | No single point | Coordination complexity | Not evaluated |
| No recovery | Simplest | Lost device = lost everything | Rejected |

### Open Questions

- [ ] What passphrase strength requirements?
- [ ] How to handle passphrase forgotten?
- [ ] Recovery UX for non-technical users?
- [ ] iCloud/Google Drive integration details?

### Dependencies

| Relationship | Problem |
|--------------|---------|
| **Required by** | Content Protection (keys must be recoverable) |
| **Required by** | Discovery (mappings must be recoverable) |

### Validation Status

| Aspect | Status |
|--------|--------|
| Technically feasible | High confidence |
| Usable | Unknown — needs user testing |
| Secure | High confidence — standard encryption |

---

## Problem: Incapacitated Creator Access

### What We're Solving

If creator is detained, deported, or otherwise unable to respond to access requests, evidence becomes inaccessible even though it survives. We need delegation mechanisms.

### Constraints

| Constraint | Source |
|------------|--------|
| Creator must pre-authorize | GOALS: Creator control |
| Must not require creator action when incapacitated | Use case |
| Must not expose creator if delegation not triggered | GOALS: Creator safety |

### Current Theory: Trusted Contacts with Delegation Triggers

Pre-designated contacts can act on creator's behalf under specified conditions.

#### Mechanisms

| Mechanism | How It Works |
|-----------|--------------|
| Trusted contact delegates | Pre-designated contacts can approve requests |
| Dead-man's switch | "If I don't check in for N days, auto-approve requests from verified lawyers" |
| Org delegation | "ACLU can approve requests for my footage" |

### Why This Approach

| Requirement | How This Satisfies It |
|-------------|----------------------|
| Pre-authorized | Set up before incident |
| No creator action when incapacitated | Delegates can act |
| Not exposed until triggered | Delegation rules private until activated |

### Alternatives Considered

| Alternative | Pros | Cons | Status |
|-------------|------|------|--------|
| No delegation | Simplest | Evidence inaccessible when creator detained | Rejected |
| Automatic public release | Ensures access | No control; could harm creator | Rejected |
| Time-delayed auto-release | Simple | Inflexible timing | Partially incorporated (dead-man's switch) |
| Legal process only | Clear authority | Too slow for accountability | Not evaluated |

### Open Questions

- [ ] What's default for dead-man's switch? (Off? On with N-day default?)
- [ ] How do we verify "verified lawyers"?
- [ ] What org partnerships? Integration model?
- [ ] Can delegation be revoked remotely?

### Dependencies

| Relationship | Problem |
|--------------|---------|
| **Depends on** | Discovery (requests to approve) |
| **Depends on** | Messaging (delegation notifications) |
| **Extends** | Recovery (trusted contacts access keys) |

### Validation Status

| Aspect | Status |
|--------|--------|
| Technically feasible | Medium confidence — complexity |
| User need validated | Partially — detention is real |
| UX designed | No |

---

## Problem: Messaging Without Logging

### What We're Solving

Access requests, approvals, and key sharing must flow through some infrastructure. But we cannot log who communicates with whom.

### Constraints

| Constraint | Source |
|------------|--------|
| Cannot log sender/recipient | GOALS: Legal safety |
| Must deliver messages reliably | GOALS: Evidence accessible |
| Must support key exchange | GOALS: Content Protection |

### Current Theory: Inbox System with No Relay Logging

Messages delivered to inboxes with no logging of routing metadata. User checks inbox manually (MVP).

#### What Gets Relayed

| Communication | From | To |
|---------------|------|-----|
| Access request | Requester | Metadata's inbox |
| Access approval | User | Requester |
| Key/video ID sharing | User | Approved requester |

#### Routing Model (MVP)

For MVP, no push notifications. Users check for messages by:
- Opening the app (auto-check on launch)
- Pull-to-refresh gesture
- Manual "check for messages" action

**Why**: Push notifications require storing `inbox_id → push_token`, which creates an association.

#### Message Privacy

| What we see during processing | What we retain after |
|------------------------------|---------------------|
| Source, destination | **Nothing** |
| Message content (encrypted) | **Nothing** |
| Timestamp, IP address | **Nothing** |

**Policy**: Process messages in memory, deliver to inbox, forget routing metadata.

#### Key Exchange

When users share keys with approved requesters:
1. Payload encrypted to recipient's public key
2. Sent through our relay
3. We see: encrypted blob going somewhere
4. We cannot read contents

### Why This Approach

| Requirement | How This Satisfies It |
|-------------|----------------------|
| No logging | Process in memory, discard |
| Reliable delivery | Inbox stores until retrieved |
| Key exchange works | E2E encrypted through relay |

### Alternatives Considered

| Alternative | Pros | Cons | Status |
|-------------|------|------|--------|
| Direct P2P messaging | No relay | Requires both parties online | Not evaluated |
| Email-based | Familiar | Creates metadata trail | Rejected |
| Third-party messaging (Signal) | Proven | Dependency; integration complexity | Not evaluated |
| Store routing metadata | Debugging easier | Creates subpoena exposure | Rejected |

### Open Questions

- [ ] Push notifications post-MVP: acceptable trade-off?
- [ ] How to handle message delivery failures?
- [ ] Message expiration policy?

### Dependencies

| Relationship | Problem |
|--------------|---------|
| **Required by** | Discovery (access requests) |
| **Required by** | Incapacitated Creator (delegation messages) |
| **Uses** | Content Protection (encrypted key exchange) |

### Validation Status

| Aspect | Status |
|--------|--------|
| Technically feasible | High confidence |
| No logging achievable | Needs architecture review |
| UX acceptable without push | Unknown |

---

## Problem: Debugging Without Subpoena Exposure

### What We're Solving

We need diagnostic data to debug issues and improve the app. But server-side logging creates subpoena exposure. We need debugging without creating exposure.

### Constraints

| Constraint | Source |
|------------|--------|
| Cannot create server-side logs of user activity | GOALS: Legal safety |
| Must be able to diagnose issues | GOALS: Platform sustainability |
| Must not collect identifying information | GOALS: Creator safety |

### Current Theory: Client-Side Sandboxed Diagnostics

Logs stay on device. Diagnostics module architecturally cannot access sensitive data.

#### What Gets Logged (On Device)

| Data | Logged | Why It's Safe |
|------|--------|---------------|
| Error codes | Yes | `E_UPLOAD_FAILED_503` — not identifying |
| Stack traces | Yes | Code paths, not user data |
| Chunk upload timing | Yes | Performance metrics |
| Network error types | Yes | Connectivity debugging |
| App version, OS version | Yes | Millions share this |
| Session ID | Yes | Random, rotates, not linked to user |
| Device model | Yes | "iPhone 14" — millions of them |

#### What Cannot Be Logged (Architectural)

The diagnostics module is sandboxed and physically cannot access:

| Data | Why Impossible |
|------|----------------|
| Encryption keys | Secure enclave, no export API |
| Video content | Encrypted before diagnostics sees it |
| User identity | Doesn't exist in our system |
| video_id / metadata_id | Not passed to diagnostics module |
| IP address | Not captured by diagnostics module |
| Location | Not passed to diagnostics module |

#### Architectural Protection

```
┌─────────────────────────────────────────────────┐
│  App Process                                    │
│                                                 │
│  ┌──────────┐  ┌──────────┐  ┌──────────────┐   │
│  │ Crypto   │  │ Network  │  │ Diagnostics  │   │
│  │ Module   │  │ Module   │  │ Module       │   │
│  │          │  │          │  │              │   │
│  │ Keys     │  │ IPs      │  │ Error codes  │   │
│  │ Content  │  │ Sockets  │  │ Timing       │   │
│  └──────────┘  └──────────┘  │ Stack traces │   │
│       │              │       └──────────────┘   │
│       ▼              ▼              │           │
│   [No export]   [No export]    [Logged]         │
│                                                 │
└─────────────────────────────────────────────────┘
```

**Key insight**: We're not anonymizing data. We're never collecting identifying data in the first place. The diagnostics module cannot see sensitive data by design.

#### Court Order Scenario

**Order**: "Expand diagnostics to include IP addresses"

**Response**: "The diagnostics module does not have access to network layer data. This would require architectural changes, not configuration changes. We would need to ship a new app version through App Store review, and users must update."

Higher friction than "flip a config flag."

#### Transmission TBD

| Approach | Pros | Cons | Status |
|----------|------|------|--------|
| User opt-in | Maximum consent | Very low adoption (<1%) | Under consideration |
| Auto-send with opt-out | Usable data | Capability exists | Under consideration |

### Why This Approach

| Requirement | How This Satisfies It |
|-------------|----------------------|
| No server logs | Logs on device, not server |
| Can diagnose | If user shares, we can debug |
| No identifying data | Architecturally sandboxed |

### Alternatives Considered

| Alternative | Pros | Cons | Status |
|-------------|------|------|--------|
| Server-side logging | Easy | Subpoena exposure | Rejected |
| No diagnostics | No exposure | Can't fix bugs | Rejected |
| Third-party analytics | Established | They have the data | Rejected |
| Anonymized server logs | Usable | Anonymization can fail | Rejected |

### Open Questions

- [ ] Opt-in vs. auto-send with opt-out?
- [ ] Log retention period on device?
- [ ] What's minimum viable diagnostic data?

### Dependencies

| Relationship | Problem |
|--------------|---------|
| Independent | No dependencies |

### Validation Status

| Aspect | Status |
|--------|--------|
| Technically feasible | High confidence |
| Actually sandboxed | Needs code architecture |
| Sufficient for debugging | Unknown |

---

## Problem: IP Exposure During Real-Time Upload

### What We're Solving

Real-time video upload requires network connections. Network connections expose IP addresses. We cannot avoid seeing IPs during processing, but we can avoid logging them.

### Constraints

| Constraint | Source |
|------------|--------|
| Cannot log IPs | GOALS: Creator safety |
| Must support real-time upload | GOALS: Evidence survives |
| Cannot use Tor for video (bandwidth) | Technical reality |

### Current Theory: No Logging + Cloudflare Edge

We see IPs during processing but don't log them. Cloudflare edge provides an additional hop.

#### Where We See IP Addresses

| Operation | IP Visible During Processing? | Logged? |
|-----------|------------------------------|---------|
| Video upload | Yes | **No** |
| Metadata publishing | Yes | **No** |
| Inbox message delivery | Yes | **No** |
| API calls (general) | Yes | **No** |
| Storage token operations | Yes | **No** |

#### Risk by User Type

| User type | IP exposure risk | Notes |
|-----------|-----------------|-------|
| Average user | Low | Mass surveillance unlikely |
| Activist (not targeted) | Low-Medium | Same protections |
| Specifically targeted individual | High | Already under surveillance |
| High-profile journalist/organizer | High | May be subject to monitoring orders |

#### Targeted vs. Mass Surveillance

**Targeted individuals (real risk):**
- "Monitor for uploads from IP X" — realistic court order
- Pen register on specific individual — routine tool

**Mass surveillance:**
- Criminal investigation: Low plausibility (courts require specificity)
- Intelligence/FISA: Higher plausibility (different rules)

#### Cloudflare Architecture

```
User device
    ↓ (user IP visible to Cloudflare)
Cloudflare Edge
    ↓ (Cloudflare IP visible to us)
Cloudflare Worker (our code)
    ↓
R2 Storage
```

**What this means:**
- Cloudflare sees user IP at their edge
- Our Worker receives CF IP, not user IP (in most headers)
- CF passes original IP in `CF-Connecting-IP` header — we can ignore/not log
- Subpoena to us: "We don't log IPs"
- Subpoena to Cloudflare: Separate legal process

#### Real-Time Surveillance Gap

**Without logging:**
- We see IPs in real-time during processing
- After processing, we have no record

**The gap:**
- Court can order pen register / wiretap
- We could be compelled to capture IPs going forward
- This is the attack vector we cannot fully close without Tor

#### Mitigation Roadmap

| Mitigation | Status | Impact |
|------------|--------|--------|
| No IP logging | MVP | Protects against retrospective requests |
| Cloudflare edge | MVP | Adds subpoena hop |
| Educate high-risk users about VPNs | MVP | User-controlled protection |
| Disable CF edge logging | Post-MVP (Enterprise) | Reduces CF exposure |
| Tor for metadata/messaging | Future | Closes gap for non-video |
| Tor for video | Not feasible | Bandwidth/latency incompatible |

### Why This Approach

| Requirement | How This Satisfies It |
|-------------|----------------------|
| No historical IP queries | We don't log |
| Real-time upload works | Standard HTTPS |
| Some mitigation for targeted | Cloudflare is additional hop |

### Alternatives Considered

| Alternative | Pros | Cons | Status |
|-------------|------|------|--------|
| Log IPs | Debugging easier | Subpoena exposure | Rejected |
| Require VPN | Hides from us | Friction; user must do it | Recommended for high-risk, not required |
| Tor for everything | Maximum privacy | Can't handle video bandwidth | Rejected for video |
| Onion service (non-video) | Good for messaging/metadata | Complexity | Future enhancement |

### Open Questions

- [ ] Cloudflare Enterprise for disabled edge logging?
- [ ] User education on VPNs?
- [ ] Tor for non-video operations?

### Dependencies

| Relationship | Problem |
|--------------|---------|
| **Required by** | Evidence Survival (upload needs network) |
| **Tension with** | Debugging (IPs useful for network debugging) |

### Validation Status

| Aspect | Status |
|--------|--------|
| No-logging implementable | High confidence |
| Sufficient for most users | Probably |
| Sufficient for high-risk | No — recommend VPN |

---

## Problem: Abuse Deterrence Without Content Moderation

### What We're Solving

E2E encryption means we cannot see content. We cannot moderate what we cannot see. But we need to deter abuse (CSAM, piracy, harassment) through design, not moderation.

### Constraints

| Constraint | Source |
|------------|--------|
| Cannot see content | GOALS: E2E encryption |
| Cannot moderate content | Follows from above |
| Must not be attractive to abusers | GOALS: Legal safety, mission |
| Must serve legitimate use case | GOALS: Mission |

### Current Theory: Design-Level Deterrence

Make the platform structurally unattractive for abuse use cases while remaining useful for evidence documentation.

#### Potential Deterrent Mechanisms

| Mechanism | How It Deters Abuse | Trade-off |
|-----------|--------------------| ----------|
| Short retention (free tier) | 7 days useless for persistent hosting | Legitimate users must upgrade or lose footage |
| Low storage limits (free tier) | 2 GB insufficient for large-scale hosting | Limits legitimate use too |
| No public sharing links | Can't distribute to strangers | Reduces viral potential |
| Registered recipients only | Must pre-designate who can access | Friction for legitimate sharing |
| No social/discovery features | Can't browse, follow, find random content | Not a social platform (by design) |
| Purpose-specific UX | App framed for "documenting encounters" | May feel awkward for other uses |
| Verified searchers only | Only verified lawyers/journalists search | Limits open accountability |
| Rate limiting | Limits bulk upload velocity | May impact burst recording |

#### Why Abuse Is Deterred

| Abuse type | What abuser needs | What we offer | Deterred? |
|------------|------------------|---------------|-----------|
| CSAM distribution | Broad sharing, persistence | No sharing links, 7-day retention | Likely |
| Piracy hosting | Large storage, public links | 2 GB free, no public links | Likely |
| General file hosting | Easy sharing, long retention | Neither | Likely |
| Harassment | Ability to send to victims | Recipients must be pre-registered | Partially |

#### CSAM Position

| Legal requirement | Our position |
|-------------------|--------------|
| Report if aware (18 U.S.C. § 2258A) | We report if somehow informed |
| Scan for CSAM | Cannot scan what we cannot see |
| Client-side scanning | Not implemented |

**Practical reality**: Our use case (documenting authority encounters) is not a CSAM vector.

### Why This Approach

| Requirement | How Design Deterrence Satisfies It |
|-------------|-----------------------------------|
| Cannot moderate | We don't try to see content |
| Unattractive to abusers | Design doesn't serve abuse use cases |
| Serves legitimate use | Design optimized for evidence documentation |

### Alternatives Considered

| Alternative | Pros | Cons | Status |
|-------------|------|------|--------|
| Client-side CSAM scanning | Addresses specific abuse | Privacy violation; scope creep | Rejected |
| Content moderation team | Industry standard | Can't see content; defeats E2E | Rejected |
| No deterrence | Simplest | May attract abuse; legal risk | Rejected |
| Require ID verification | Deters abuse | Creates identity database | Rejected |

### Open Questions

- [ ] What retention balances deterrence with legitimate use?
- [ ] Should free tier have discoverability at all?
- [ ] How do we handle abuse reports when we can't see content?
- [ ] What verification for metadata searchers?

### Dependencies

| Relationship | Problem |
|--------------|---------|
| **Uses** | Storage Abuse Prevention (limits) |
| **Tension with** | Accessibility (friction deters abuse AND legitimate use) |

### Validation Status

| Aspect | Status |
|--------|--------|
| Deterrence effective | Unknown — theoretical |
| Legal sufficiency | Unknown — needs legal review |

---

## Problem: Evidence Authenticity

### What We're Solving

Evidence must be believable. Defense can claim footage was edited, fabricated, or taken out of context. We need cryptographic proof of authenticity.

### Constraints

| Constraint | Source |
|------------|--------|
| Proof must be verifiable by third parties | GOALS: Evidence credible |
| Cannot rely on our attestation (we might not exist) | Resilience |
| Must work in legal contexts | GOALS: Evidence usable |

### Current Theory: Cryptographic Device Signing

Every video is cryptographically signed by the recording device at time of recording.

#### What Signing Provides

| Property | How It's Achieved |
|----------|-------------------|
| Recorded by specific device | Device key signs content |
| Recorded at specific time | Timestamp in signature |
| Not modified since recording | Any modification breaks signature |

#### What Signing Cannot Prove

| Claim | Why Unprovable |
|-------|----------------|
| What was in front of camera was real | Could be screen showing video |
| Events weren't staged | Content issue, not crypto issue |
| Person recording had good intent | Not a cryptographic property |

### Why This Approach

| Requirement | How Signing Satisfies It |
|-------------|-------------------------|
| Third-party verifiable | Public key verification |
| Doesn't require us | Verification is mathematical |
| Legal precedent | Digital signatures accepted in courts |

### Alternatives Considered

| Alternative | Pros | Cons | Status |
|-------------|------|------|--------|
| Blockchain timestamping | Immutable public record | Complexity; cost; not legally established | Not evaluated |
| Third-party notarization | Trusted authority | Dependency; cost | Not evaluated |
| No authenticity proof | Simplest | Easily disputed | Rejected |

### Open Questions

- [ ] What signing algorithm?
- [ ] How to handle key compromise?
- [ ] Expert witness requirements for court use?
- [ ] Chain of custody documentation?

### Dependencies

| Relationship | Problem |
|--------------|---------|
| **Uses** | Content Protection (keys) |
| **Enables** | Legal use of evidence |

### Validation Status

| Aspect | Status |
|--------|--------|
| Cryptographically sound | High confidence |
| Legally sufficient | Unknown — needs legal review |

---

## Threat Model Summary

### What We Protect Against

| Threat | Protection |
|--------|------------|
| Phone seized mid-recording | Real-time chunked upload |
| Phone seized after recording | E2E encryption |
| Subpoena for content | Encrypted blobs only |
| Subpoena for user identity | No user database |
| Subpoena for metadata↔video link | Not stored |
| Subpoena for relay metadata | Not logged |
| Subpoena for IP logs | Not logged |
| Database breach | Encrypted blobs + no PII + no associations |
| Rogue employee | Nothing useful to access |
| User loses device | Cloud backup recovery |
| User detained/unavailable | Trusted contact delegates |

### What We Do NOT Protect Against

| Threat | Why | Mitigation |
|--------|-----|------------|
| Device compromised (malware) | Captures before encryption | Out of scope |
| User coerced to unlock | Encryption doesn't help | Out of scope |
| Nation-state device exploits | Cannot defend | Out of scope |
| User shares keys carelessly | User responsibility | Education |
| Real-time surveillance (wiretap) | We see IPs during processing | Future: Tor |

---

## Subpoena Response Matrix

| Request | Our Response |
|---------|--------------|
| "Give us video ABC" | "Here's an encrypted blob. We don't have decryption keys." |
| "Decrypt video ABC" | "We cannot. Keys are held by the uploader. We don't know who that is." |
| "Who uploaded video ABC?" | "We don't store that association. We have no user database." |
| "What video matches metadata XYZ?" | "We don't store that association." |
| "All videos from [location] on [date]" | "Here's matching metadata. We cannot identify corresponding blobs." |
| "Give us user X's videos" | "We have no concept of users. We store encrypted blobs with random IDs." |
| "Who did inbox Y communicate with?" | "We don't log relay metadata." |
| "What IP uploaded video ABC?" | "We don't log IP addresses." |
| "Wiretap for IPs going forward" | We could be compelled (see IP Exposure) |

---

## What We Store vs. Don't Store

### What We Store

| Data | Indexed by | Linked to |
|------|-----------|-----------|
| Encrypted video blob | `video_id` | Nothing else |
| Metadata (if user opts in) | `metadata_id` | `inbox_id` only |
| Inbox (for access requests) | `inbox_id` | `metadata_id` only |
| Storage token | `token_id` | `remaining_bytes`, `stripe_customer_id` (if paid) |

### What We Do NOT Store

| Association | Stored? | Why |
|-------------|---------|-----|
| `user` ↔ `video_id` | **No** | Can't enumerate user's videos |
| `user` ↔ `metadata_id` | **No** | Can't link metadata to user |
| `user` ↔ `inbox_id` | **No** | Can't link inbox to user |
| `metadata_id` ↔ `video_id` | **No** | Can't connect metadata to blob |
| `token_id` ↔ `video_id` | **No** | Can't link token to specific videos |
| Phone number | **No** | Not collected |
| Email | **No** (unless user opts in for recovery) | Optional |
| Real identity | **No** | No user database |
| Relay metadata (who→whom) | **No** | Not logged |
| IP addresses | **No** | Not logged |

### What Only the User's Device Stores

| Data | Purpose |
|------|---------|
| "My video IDs" | Know which blobs are mine |
| "My metadata IDs" | Know which metadata entries are mine |
| "My inbox IDs" | Know which inboxes to poll |
| `metadata_id` ↔ `video_id` mapping | Connect metadata to blobs for sharing |
| Encryption keys | Decrypt my content |
| Storage token ID | Track my storage allocation |

---

## Future Enhancements

### Push Notifications (Post-MVP)

| Aspect | Detail |
|--------|--------|
| Status | Nice-to-have, not MVP |
| Benefit | Instant message delivery, better UX |
| Trade-off | Requires storing `inbox_id → push_token` |
| Privacy impact | We cannot identify from push tokens; Apple/Google could |
| Decision | Acceptable trade-off; implement post-MVP |

### Tor / .onion Service (Future)

| Aspect | Detail |
|--------|--------|
| Status | Lower priority than push |
| Benefit | IP hiding; censorship resistance |
| Trade-off | Cannot use for video (bandwidth) |
| Scope | .onion for non-upload operations |

---

## Decision Log

| Decision | Rationale | Date | Validation |
|----------|-----------|------|------------|
| Accountability-first philosophy | Evidence that can't be used defeats purpose | 2026-01-29 | Hypothesis |
| No traditional accounts | Can't identify users if no database | 2026-01-29 | Unvalidated |
| Decoupled metadata ↔ video | Can't connect search results to blobs | 2026-01-29 | Unvalidated |
| Device attestation (no phone) | Phone adds friction without protection | 2026-01-29 | Unvalidated |
| Storage tokens for enforcement | Server limits without content association | 2026-01-29 | Unvalidated |
| No content moderation | E2E means can't see; by design | 2026-01-29 | Unvalidated |
| No-logging for relay | Protection against historical queries | 2026-01-29 | Unvalidated |
| No IP logging | Protection against historical queries | 2026-01-29 | Unvalidated |
| Cloud backup for recovery | Simple, user-controlled, no Shamir | 2026-01-29 | Unvalidated |
| User-triggered refresh (MVP) | Avoid push token storage | 2026-01-29 | Unvalidated |
| Push notifications post-MVP | Acceptable trade-off | 2026-01-29 | Unvalidated |
| Tor is future enhancement | No-logging sufficient for MVP | 2026-01-29 | Unvalidated |
| Client-side diagnostics (sandboxed) | Diagnostics can't access sensitive data | 2026-01-29 | Unvalidated |

---

## Related Documents

| Document | Purpose |
|----------|---------|
| [GOALS.md](../planning/GOALS.md) | What we're trying to achieve (hypothesis) |
| [GOAL-DECOMPOSITION.md](../planning/GOAL-DECOMPOSITION.md) | Full goal breakdown for validation |
| [VIDEO-THESIS.md](../planning/VIDEO-THESIS.md) | Previous version of this document |
| [048-web-viewer-auth-design.md](./048-web-viewer-auth-design.md) | **Web viewer authenticated access** - approved design for share claiming, key delivery, encryption |
| [SECURITY-MODEL.md](./SECURITY-MODEL.md) | Detailed security model and E2E encryption spec |
| [auth-system.md](./auth-system.md) | Authentication system design |
| [system-edge-cases.md](./system-edge-cases.md) | **Known gaps and edge cases** - canonical doc for all limitations |
