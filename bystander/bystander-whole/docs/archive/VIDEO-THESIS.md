# Witness Video: Product Thesis & Architecture

**Status**: Final Draft
**Last updated**: 2026-01-29
**Document type**: Strategic architecture decisions

---

## Executive Summary

Witness Video is accountability infrastructure with architectural privacy guarantees. We enable evidence to survive and be used while making it technically impossible for us to identify users, access content, or connect metadata to video blobs.

**Core principle**: Accountability-first, privacy-enabling. We protect users so they can safely create and share evidence. We architect ourselves out of being a liability—not "we won't comply" but "we cannot comply."

---

## Table of Contents

1. [Philosophy & Goals](#philosophy--goals)
2. [What We Store vs. Don't Store](#what-we-store-vs-dont-store)
3. [Abuse Prevention](#abuse-prevention)
4. [Storage Enforcement](#storage-enforcement)
5. [Identity Model](#identity-model)
6. [Content Protection](#content-protection)
7. [Discovery System](#discovery-system)
8. [Recovery System](#recovery-system)
9. [Message Relay & Notifications](#message-relay--notifications)
10. [Client-Side Diagnostic Logging](#client-side-diagnostic-logging)
11. [IP Address Exposure](#ip-address-exposure)
12. [Threat Model](#threat-model)
12. [Subpoena Response Matrix](#subpoena-response-matrix)
13. [Content Moderation Position](#content-moderation-position)
14. [Abuse Deterrence](#abuse-deterrence)
15. [Future Enhancements](#future-enhancements)
16. [Open Questions](#open-questions)
17. [Decision Log](#decision-log)

---

## Philosophy & Goals

### The Hierarchy

| Priority | Principle |
|----------|-----------|
| 1 | Evidence survives (availability) |
| 2 | Evidence is accessible when needed (recovery, discovery) |
| 3 | Evidence is credible (integrity, metadata, chain of custody) |
| 4 | Creators are protected (we cannot identify them) |
| 5 | We cannot be a vector of harm (we cannot produce content or identity) |

### The Three-Way Bind We Navigate

| Goal | Requirement | Our approach |
|------|-------------|--------------|
| Evidence is usable | Must be accessible when needed | User-controlled access + recovery + discovery |
| Business survives | Don't get shut down or sued | Can't be compelled (don't have data) |
| Users aren't harmed | Data can't be weaponized | Architect away the data |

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
| `token_id` ↔ `video_id` | **No** | Can't link storage token to specific videos |
| Phone number | **No** | Not collected |
| Email | **No** (unless user opts in for recovery) | Optional |
| Real identity | **No** | No user database |
| Relay metadata (who→whom) | **No** | Not logged |
| IP addresses | **No** (see IP Address Exposure section) | Not logged |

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

## Abuse Prevention

### Approach: Device Attestation Only

No phone number collection. No user tracking.

| Mechanism | Platform | What it does |
|-----------|----------|--------------|
| DeviceCheck | iOS | Store 2 bits per device ("has account", "banned") |
| App Attest | iOS | Verify genuine, unmodified app |
| Play Integrity | Android | Verify real device, genuine app |

### What Device Attestation Provides

| Check | Verified |
|-------|----------|
| Real device (not emulator) | Yes |
| Genuine app (from App Store, unmodified) | Yes |
| App hasn't been tampered with | Yes |
| One token per device | Yes (enforced via attestation flags) |

### What We Know

- Device attestation flags (via Apple/Google, not device identity)
- We verify but do not store persistent device identifiers

### What We Don't Know

- Who the user is
- Which videos they uploaded
- Any identifying information
- Which device made which request (after verification completes)

---

## Storage Enforcement

### The Problem

Client-side enforcement alone is vulnerable to bugs, exploits, or modified app versions. We need server-side awareness of storage consumption without tracking content associations.

### Approach: Anonymous Storage Tokens

| Concept | Description |
|---------|-------------|
| Token | A storage allocation (e.g., 2 GB for free tier) |
| Issuance | One per device (enforced by device attestation) |
| Tracking | `token_id → remaining_bytes` |
| NOT tracked | `token_id → user` or `token_id → specific videos` |

### Flow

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

### Paid Tier Handling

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

### What We Can Answer

| Query | Response |
|-------|----------|
| "How much storage does token ABC have remaining?" | "1.3 GB" |
| "What videos are stored under token ABC?" | "We don't store that association" |
| "Who owns token ABC?" | "We don't store that association" (or Stripe customer ID for paid) |

---

## Identity Model

### Approach: No Traditional Accounts

| Concept | Traditional App | Witness |
|---------|-----------------|---------|
| Account | Email + password | None |
| User ID | Database record | None |
| Identity | Stored centrally | Key-based, device-local |

### How It Works

1. App generates keypair on first launch
2. Public key serves as identifier (DID-style)
3. Keys stored in device secure enclave
4. We do not store a registry of users or public keys
5. We have no concept of "user accounts"

### Result

- We cannot answer "who is user X?" — no users exist in our system
- We cannot list a user's videos — no association stored
- We cannot disable an account — accounts don't exist

---

## Content Protection

### Approach: E2E Encryption, User-Held Keys

| Component | Implementation |
|-----------|---------------|
| Encryption | AES-256-GCM (or similar), per-video key |
| Key generation | Client-side |
| Key storage | User's device (backed up via recovery) |
| What we store | Encrypted blobs indexed by random `video_id` |

### Upload Flow

```
Recording completes
    ↓
App generates encryption key for this video
    ↓
Video encrypted client-side
    ↓
Encrypted blob uploaded with random video_id
    ↓
Key stored on device (included in recovery payload)
    ↓
We receive: encrypted blob + video_id
We never receive: encryption key
```

### Result

Subpoena for content yields encrypted blobs we cannot decrypt.

---

## Discovery System

### The Problem Discovery Solves

Evidence that can't be found can't be used for accountability. But traditional discovery exposes users.

### Our Approach: Decoupled Metadata Index

Metadata and video blobs are stored separately with **no link between them**. Only the user's device knows which metadata corresponds to which video.

### What We Store

| Record | Fields | Links to |
|--------|--------|----------|
| Video blob | `video_id`, `encrypted_blob` | Nothing |
| Metadata | `metadata_id`, `timestamp`, `location`, `tags` | `inbox_id` only |
| Inbox | `inbox_id`, `messages[]` | `metadata_id` only |

### What We Cannot Answer

| Query | Response |
|-------|----------|
| "What metadata belongs to video ABC?" | "We don't store that association" |
| "What video has this metadata?" | "We don't store that association" |
| "Who uploaded video ABC?" | "We don't store that association" |

### Discovery Flow

```
Searcher (lawyer/journalist/org)
    ↓
Searches metadata index: "footage near [location] on [date]"
    ↓
We return: metadata_id (NOT video_id)
    ↓
Searcher submits access request to inbox (linked to metadata_id)
    ↓
Request stored in inbox
    ↓
User's app checks inbox (on app open or manual refresh)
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

### Privacy Levels (User Choice)

| Level | What's in metadata index | Default? |
|-------|-------------------------|----------|
| **Private** | Nothing | Yes |
| **Discoverable** | Metadata (time, location, tags) | Opt-in |
| **Org-shared** | Metadata visible to specific org | Opt-in |

### Detained User Problem

| Mechanism | How it works |
|-----------|--------------|
| Trusted contact delegates | Pre-designated contacts can approve requests |
| Dead-man's switch | "If I don't check in for N days, auto-approve requests from verified lawyers" |
| Org delegation | "ACLU can approve requests for my footage" |

---

## Recovery System

### The Problem

User holds keys. User loses phone. Without recovery, content is permanently inaccessible.

### Approach: Encrypted Cloud Backup

**Setup:**
1. User creates strong recovery passphrase
2. Recovery payload (keys + mappings) encrypted with passphrase
3. Encrypted blob stored in user's iCloud / Google Drive

**Recovery flow:**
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

### Recovery Payload Contents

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

### What We're Involved In

- Nothing. Recovery happens between user's device and their own cloud storage.
- We cannot help with recovery. We cannot reset passwords. We don't have the data.

---

## Message Relay & Notifications

### What Gets Relayed

| Communication | From | To |
|---------------|------|-----|
| Access request | Requester | Metadata's inbox |
| Access approval | User | Requester |
| Key/video ID sharing | User | Approved requester |

### Routing Model: User-Triggered Refresh (MVP)

For MVP, we do not use push notifications. Users check for messages by:
- Opening the app (auto-check on launch)
- Pull-to-refresh gesture
- Manual "check for messages" action

**Why**: Push notifications require storing device push tokens, which creates a `inbox_id → push_token` association. While we cannot identify users from push tokens (only Apple/Google can), we avoid this association for MVP.

### Message Privacy: No Logging

| What we see during processing | What we retain after |
|------------------------------|---------------------|
| Source, destination | **Nothing** |
| Message content (encrypted) | **Nothing** |
| Timestamp, IP address | **Nothing** |

**Policy**: Process messages in memory, deliver to inbox, forget routing metadata.

### Key Exchange: Through Our Servers, E2E Encrypted

When users share keys with approved requesters:
1. Payload encrypted to recipient's public key
2. Sent through our relay
3. We see: encrypted blob going to recipient
4. We cannot read contents

---

## Client-Side Diagnostic Logging

### The Problem

We need diagnostic data to debug issues and improve the app. But server-side logging creates subpoena exposure. Client-side logging with user-controlled sharing solves this.

### Approach: Logs Stay on Device, Transmission TBD

**Status**: TBD on whether transmission is user-initiated (opt-in) or automatic with opt-out.

| Approach | Pros | Cons |
|----------|------|------|
| **User opt-in** | Maximum consent; minimal legal exposure | Very low adoption (<1%); debugging nearly impossible |
| **Auto-send with opt-out** | Usable debugging data; industry standard | Capability exists (could be ordered to expand) |

**Decision needed**: Which approach balances debugging needs with legal exposure?

### What Gets Logged (On Device)

| Data | Logged | Why it's safe |
|------|--------|---------------|
| Error codes | Yes | `E_UPLOAD_FAILED_503` — not identifying |
| Stack traces | Yes | Code paths, not user data |
| Chunk upload timing | Yes | Performance metrics |
| Network error types | Yes | Connectivity debugging |
| App version, OS version | Yes | Millions share this |
| Session ID | Yes | Random, rotates, not linked to user |
| Device model | Yes | "iPhone 14" — millions of them |

### What Cannot Be Logged (Architectural)

The diagnostics module is sandboxed and physically cannot access:

| Data | Why impossible |
|------|----------------|
| Encryption keys | Secure enclave, no export API |
| Video content | Encrypted before diagnostics module sees it |
| User identity | Doesn't exist in our system |
| video_id / metadata_id | Not passed to diagnostics module |
| IP address | Not captured by diagnostics module |
| Location | Not passed to diagnostics module |

### The Architectural Protection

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

### Court Order Scenario

**Order**: "Expand diagnostics to include IP addresses"

**Response**: "The diagnostics module does not have access to network layer data. This would require architectural changes, not configuration changes. We would need to ship a new app version through App Store review, and users must update."

This is higher friction than "flip a config flag."

### Log Lifecycle

```
Error/crash occurs
    ↓
Diagnostics captured locally (sandboxed data only)
    ↓
Stored on device (encrypted)
    ↓
Auto-purge after 7-14 days
    ↓
[If user-initiated]: User taps "Share logs" → sent to us
[If auto-send]: Sent automatically (user can opt out in settings)
```

### User-Facing (Either Approach)

```
Settings → Privacy

[ ] Send diagnostic data
    Helps us fix bugs. Includes error codes and
    performance data. Never includes your videos,
    location, or identity.

    [What's included?]
```

---

## IP Address Exposure

### Where We See IP Addresses

| Operation | IP Visible During Processing? | Logged? |
|-----------|------------------------------|---------|
| Video upload | Yes | **No** |
| Metadata publishing | Yes | **No** |
| Inbox message delivery | Yes | **No** |
| API calls (general) | Yes | **No** |
| Storage token operations | Yes | **No** |

### Risk by User Type

| User type | IP exposure risk | Notes |
|-----------|-----------------|-------|
| **Average user** | Low | Mass surveillance unlikely; no logging protects against retrospective |
| **Activist (not targeted)** | Low-Medium | Same protections; slightly higher profile |
| **Specifically targeted individual** | High | Already under surveillance; Witness becomes one more data point |
| **High-profile journalist/organizer** | High | May be subject to real-time monitoring orders |

### Targeted vs. Mass Surveillance

**Targeted individuals (real risk):**
- "Monitor for uploads from IP X" (known activist) — realistic court order
- "Alert if person Y uses this service" — realistic if already under investigation
- Pen register on specific individual — routine law enforcement tool

**Mass surveillance (lower risk for criminal, possible for intelligence):**

| Context | Mass IP collection plausibility |
|---------|--------------------------------|
| Criminal investigation (DOJ, local) | Low — courts require specificity; "all IPs" would face challenge |
| Tied to specific incident | Medium — "IPs that uploaded near location X on date Y" is more defensible |
| Intelligence/FISA | Higher — different rules, secretive court, Snowden revealed mass programs |

**The political variable:**
| If Witness is perceived as... | Mass surveillance risk |
|------------------------------|----------------------|
| Generic privacy app | Low |
| Tool for immigrant rights activists | Medium |
| Associated with movement government dislikes | Higher |
| Used by journalists embarrassing government | Higher |

### Can We Avoid Seeing IPs?

**For live video streaming: No, not practically.**

| Requirement | Constraint |
|-------------|-----------|
| Low latency | Can't add many network hops |
| High bandwidth | Tor network can't handle video |
| Reliability | Need direct, stable connections |
| Real-time | Buffering defeats the purpose |

**Someone will see the IP.** The question is who and whether it's logged.

### Architecture Options

| Approach | Latency | Bandwidth | We see IP? | Who sees IP? |
|----------|---------|-----------|-----------|--------------|
| **Direct to our servers** | Low | High | Yes | Us |
| **Through Cloudflare edge** | Low | High | CF IP only | Cloudflare |
| **User's own VPN** | Medium | Medium | VPN IP only | VPN provider |
| **Tor** | High | Low | No | Exit node (destination only) |

### Cloudflare Architecture (Planned)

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
- Our Worker receives request from CF edge (CF IP, not user IP in most headers)
- CF passes original IP in `CF-Connecting-IP` header — we can ignore/not log this
- Cloudflare's edge logging is configurable (can disable on Enterprise)

**Subpoena paths:**
| Target | Result |
|--------|--------|
| Us | "We don't log IPs" |
| Cloudflare | CF's edge logs (if retained); requires separate subpoena |

### The Real Risk (Honest Assessment)

**Without logging:**
- We see IPs in real-time during request processing
- After processing completes, we have no record
- Historical queries ("who uploaded X?") cannot be answered

**Real-time surveillance (the gap):**
- Court can order pen register / wiretap
- We could be compelled to capture IPs going forward
- This is the attack vector we cannot fully close without Tor

**IP → Identity path:**
| Step | Who can do it |
|------|---------------|
| Capture IP during our processing | Us (if wiretapped) |
| IP → ISP subscriber | Requires separate ISP subpoena |
| ISP subscriber → person | ISP records |

**Two-hop identification**: Adversary needs to surveil us in real-time, THEN subpoena ISP. This is friction, not impossibility.

### What We Accept

- We see IPs during processing but do not log them
- Cloudflare as intermediary adds a subpoena hop
- Real-time surveillance is a gap (mitigated by Tor for non-video in future)
- Historical IP queries cannot be answered (no logs)
- We cannot correlate IPs to users, videos, or metadata (no associations stored)
- High-risk users should use VPNs (user responsibility; we can educate)

### Subpoena Response

| Request | Response |
|---------|----------|
| "What IP uploaded video ABC?" | "We don't log IP addresses" |
| "What IPs accessed your service on [date]?" | "We don't log IP addresses" |
| "Install a wiretap to capture IPs going forward" | We could be compelled to comply (gap) |

### Mitigation Roadmap

| Mitigation | Status | Impact |
|------------|--------|--------|
| No IP logging | MVP | Protects against retrospective requests |
| Cloudflare edge | MVP | Adds subpoena hop; shifts some exposure |
| Educate high-risk users about VPNs | MVP | User-controlled protection |
| Disable CF edge logging | Post-MVP (Enterprise) | Reduces CF's exposure |
| Tor for metadata/messaging | Future | Closes gap for non-video operations |
| Tor for video | Not feasible | Bandwidth/latency incompatible |

---

## Threat Model

### What We Protect Against

| Threat | Protection |
|--------|------------|
| Phone seized mid-recording | Real-time chunked upload; evidence already in cloud |
| Phone seized after recording | E2E encryption; attacker gets useless encrypted blobs |
| Subpoena for content | Can only produce encrypted blobs; no keys |
| Subpoena for user identity | No user database; cannot identify |
| Subpoena for metadata↔video link | Not stored; cannot connect |
| Subpoena for relay metadata | Not logged; cannot produce |
| Subpoena for IP logs | Not logged; cannot produce |
| Database breach | Encrypted blobs + no PII + no associations = minimal value |
| Rogue employee | Nothing useful to access or leak |
| User loses device | Cloud backup recovery |
| User detained/unavailable | Trusted contact delegates + dead-man's switch |

### What We Do NOT Protect Against

| Threat | Why | Mitigation |
|--------|-----|------------|
| Device compromised (malware) | Can capture before encryption | Out of scope |
| User coerced to unlock/share | Encryption doesn't help | Out of scope |
| Nation-state device exploits | Cannot defend against | Out of scope |
| User shares keys carelessly | User responsibility | Education |
| Real-time surveillance (wiretap) | We see IPs during processing | Future: Tor |

---

## Subpoena Response Matrix

| Request | Our Response |
|---------|--------------|
| "Give us video ABC" | "Here's an encrypted blob. We don't have decryption keys." |
| "Decrypt video ABC" | "We cannot. Keys are held by the uploader. We don't know who that is." |
| "Who uploaded video ABC?" | "We don't store that association. We have no user database." |
| "What video matches metadata XYZ?" | "We don't store that association. Metadata and video blobs are not linked." |
| "All videos from [location] on [date]" | "Here's metadata matching that. We cannot tell you which blobs correspond." |
| "Give us user X's videos" | "We have no concept of users. We store encrypted blobs with random IDs." |
| "Who did inbox Y communicate with?" | "We don't log relay metadata." |
| "What IP uploaded video ABC?" | "We don't log IP addresses." |
| "Wiretap for IPs going forward" | We could be compelled (see IP Address Exposure) |

---

## Content Moderation Position

### Our Stance: Architecturally Unable

| Statement | Explanation |
|-----------|-------------|
| We cannot see content | E2E encrypted; we don't have keys |
| We cannot evaluate content | Can't see it |
| We cannot moderate content | Can't evaluate it |

**This is not a policy choice. It's an architectural fact.** Same as Signal, WhatsApp (E2E mode), iCloud with Advanced Data Protection.

### CSAM Considerations

| Legal requirement | Our position |
|-------------------|--------------|
| Report if aware (18 U.S.C. § 2258A) | We report if somehow informed |
| Scan for CSAM | Cannot scan what we cannot see |
| Client-side scanning | Not implemented |

**Practical reality**: Our use case (documenting authority encounters) is not a CSAM vector. Risk is low. We report if informed.

---

## Abuse Deterrence

### The Problem

We cannot moderate content (E2E encryption). We need design-level mechanisms that make the platform structurally unattractive for illegal/abusive use cases while remaining useful for legitimate evidence documentation.

**Status**: Gap identified. Ideas below are seeds for exploration, not final decisions.

### Potential Deterrent Mechanisms

| Mechanism | How it deters abuse | Trade-off |
|-----------|--------------------| ----------|
| **Short retention (free tier)** | 7 days makes platform useless for persistent hosting | Legitimate users must upgrade or lose footage |
| **Low storage limits (free tier)** | 2 GB insufficient for large-scale piracy/hosting | Limits legitimate use too |
| **No public sharing links** | Can't distribute to strangers | Reduces viral accountability potential |
| **Registered recipients only** | Must pre-designate who can access | Friction for legitimate sharing |
| **No social/discovery features** | Can't browse, follow, find random content | Not a social platform (by design) |
| **Purpose-specific UX** | App clearly framed for "documenting encounters" | May feel awkward for other uses |
| **Verified searchers only** | Only verified lawyers/journalists/orgs search metadata | Limits open accountability |
| **Rate limiting** | Limits bulk upload velocity | May impact legitimate burst recording |

### What Abuse Looks Like (And Why We're Unattractive)

| Abuse type | What abuser needs | What we offer | Deterred? |
|------------|------------------|---------------|-----------|
| CSAM distribution | Broad sharing, persistence | No sharing links, 7-day retention | Likely |
| Piracy hosting | Large storage, public links | 2 GB free, no public links | Likely |
| General file hosting | Easy sharing, long retention | Neither | Likely |
| Harassment | Ability to send to victims | Recipients must be pre-registered | Partially |

### Open Questions

- What retention period balances deterrence with legitimate use?
- Should free tier have public discoverability at all?
- How do we handle abuse reports when we can't see content?
- What verification is required for metadata searchers?

**This section requires further exploration and decision-making.**

---

## Future Enhancements

### Priority 1: Push Notifications (Post-MVP)

| Feature | Push Notifications |
|---------|-------------------|
| Status | Nice-to-have, not MVP |
| Benefit | Instant message delivery, better UX |
| Trade-off | Requires storing `inbox_id → push_token` |
| Privacy impact | We cannot identify users from push tokens; Apple/Google could if subpoenaed |
| Decision | Acceptable trade-off; implement post-MVP |

**Rationale**: Push tokens are opaque to us. Identification would require subpoena to Apple/Google, who have strong legal teams and established processes. The UX benefit justifies the trade-off.

### Priority 2: Tor / .onion Service (Future)

| Feature | Tor Support |
|---------|-------------|
| Status | Nice-to-have, lower priority than push notifications |
| Benefit | IP hiding even during real-time processing; censorship resistance |
| Trade-off | Cannot use for video upload (bandwidth limitations); complexity |
| Scope | .onion service for non-upload operations (discovery, messaging) |

**Rationale**: No-logging provides protection against historical queries. Tor would add protection against real-time surveillance. Not essential for V1 given the two-hop identification requirement (us + ISP).

---

## Open Questions

| Question | Options | Status |
|----------|---------|--------|
| Metadata location precision | Exact / Neighborhood / City / User choice | Needs decision |
| Verified searcher criteria | Bar association / Press credentials / Org vetting | Needs decision |
| Dead-man's switch default | Off / On with N-day default | Needs decision |
| Org partnerships | Which orgs? Integration model? | Needs decision |
| Default privacy level | Private / Discoverable | Leaning private |
| Free tier retention | 7 days / 14 days / 30 days | Needs decision |
| Abuse deterrence mechanisms | See Abuse Deterrence section | Needs exploration |
| Diagnostic log transmission | User opt-in vs auto-send with opt-out | Needs decision |

---

## Decision Log

| Decision | Rationale | Date |
|----------|-----------|------|
| Accountability-first philosophy | Evidence that can't be used defeats the purpose | 2026-01-29 |
| No traditional accounts | Can't identify users if no user database | 2026-01-29 |
| Decoupled metadata ↔ video | Can't connect search results to blobs | 2026-01-29 |
| Device attestation only (no phone) | Phone adds friction without meaningful protection over attestation | 2026-01-29 |
| Storage tokens for enforcement | Server-side limits without content association | 2026-01-29 |
| No content moderation | E2E means we can't see content; by design | 2026-01-29 |
| No-logging for relay | Protection against historical queries | 2026-01-29 |
| No IP logging | Protection against historical IP queries | 2026-01-29 |
| Cloud backup for recovery | Simple, user-controlled, no Shamir complexity | 2026-01-29 |
| User-triggered refresh (MVP) | Avoid push token storage for MVP | 2026-01-29 |
| Push notifications post-MVP | Acceptable trade-off (Apple/Google can identify, not us) | 2026-01-29 |
| Tor is future enhancement | No-logging is sufficient for MVP; Tor adds complexity | 2026-01-29 |
| Client-side diagnostics (sandboxed) | Diagnostics module cannot access crypto, network, or identity data by design | 2026-01-29 |

---

## Summary

Witness Video is designed so that:

1. **Evidence survives** — Real-time upload, redundant storage
2. **Evidence is accessible** — Discovery system, recovery mechanisms
3. **We can't identify users** — No user database, no associations
4. **We can't see content** — E2E encryption, user-held keys
5. **We can't connect the dots** — Decoupled metadata, video, and inboxes
6. **We can't produce historical data** — No logging of relay metadata or IPs
7. **We can't be compelled** — Can only produce encrypted blobs with no associations

**The strongest privacy position is not having the data in the first place.**
