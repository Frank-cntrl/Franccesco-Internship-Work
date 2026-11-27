# Sealed Sender Architecture Spike Report

**Date:** 2026-02-09
**Author:** Claude Sonnet 4.5
**Status:** Research Complete

---

## Executive Summary

This report evaluates whether Witness's sharing architecture can adopt sealed sender-style mechanisms to prevent the server from determining who shares with whom. After analyzing Signal's sealed sender protocol, evaluating adaptation approaches, and assessing implementation complexity, the recommendation is:

**For Beta/MVP: Anonymous upload to contact inbox (simplified approach)**
- Privacy gain: Breaks sender-recipient correlation at application layer
- Effort: 3-5 developer-days
- Trade-off: Cloudflare edge logs remain a network-level correlation risk

**For Post-MVP: Consider full sealed sender with sender certificates**
- Privacy gain: Stronger theoretical guarantees, but practical gain limited by infrastructure logging
- Effort: 15-25 developer-days
- Trade-off: Significant protocol complexity for marginal privacy improvement over anonymous upload

**Critical finding:** Cloudflare's edge logs (4-hour to 7-day retention, IP addresses visible) undermine sender anonymity at the network layer regardless of which approach is chosen. Any application-layer sender anonymization is defeated by infrastructure-level correlation via subpoena to Cloudflare directly.

---

## 1. Signal's Sealed Sender Protocol

### 1.1 How It Works

Signal's sealed sender feature, deployed in October 2018, provides sender anonymity by cryptographically hiding the sender's identity from the service provider ([Signal Blog](https://signal.org/blog/sealed-sender/)).

**Core mechanism:**
1. **Sender certificates**: Clients periodically retrieve a short-lived sender certificate from the service attesting to their identity. The certificate contains the client's phone number, public identity key, and an expiration timestamp ([The Hacker News](https://thehackernews.com/2018/10/signal-secure-messaging-metadata.html)).

2. **Envelope encryption**: The app encrypts the message using Signal Protocol, then includes the sender certificate and encrypted message in an envelope. The envelope is encrypted using the sender and recipient identity keys ([GB Hackers](https://gbhackers.com/signal-introduces-sealed-sender-feature/)).

3. **Anonymous submission**: Without authenticating, the encrypted envelope is sent to the Signal server along with the recipient's delivery token. The server cannot see the sender's identity ([TechCrunch](https://techcrunch.com/2018/10/29/signal-sealed-sender-feature-messaging-security/)).

4. **Recipient decryption**: The recipient decrypts the envelope, validates that the identity key which was used to encrypt the envelope matches the sender certificate, and continues processing as normal ([Signal Blog](https://signal.org/blog/sealed-sender/)).

**Abuse prevention:**
- Clients derive a 96-bit delivery token from their profile key and register it with the service
- The service requires clients to prove knowledge of the delivery token to transmit sealed sender messages to that user
- Since knowledge of a user's profile key is necessary to derive the delivery token, this restricts sealed sender messages to contacts who are less likely to require rate limits and other abuse protection ([Signal Blog](https://signal.org/blog/sealed-sender/))

### 1.2 Documented Limitations and Residual Risks

**Timing correlation and traffic analysis:**
- Signal acknowledges that "additional resistance to traffic correlation via timing attacks and IP addresses are areas of ongoing development" ([Signal Blog](https://signal.org/blog/sealed-sender/))
- Sealed Sender only protects the sender's phone number; it does not protect the sender's IP address. The same IP address keeps sending messages to the same phone number, which is enough to easily figure out that all of these different messages meant for the recipient are coming from the same sender ([Sane Security Guy](https://sanesecurityguy.com/articles/signal-knows-who-youre-talking-to/))

**One-way anonymity limitation:**
- Sealed Sender provides one-way anonymity. When Phone Number A sends a message to Phone Number B, Signal won't know that the message is coming from Phone Number A. However, once replies go back-and-forth, then one-way anonymity is broken ([Sane Security Guy](https://sanesecurityguy.com/articles/signal-knows-who-youre-talking-to/))

**Metadata leakage via other features:**
- A privacy vulnerability exists where combining message reactions with delivery/read receipts enables adversaries to infer user activity patterns and correlate accounts ([Signal GitHub Issue #6167](https://github.com/signalapp/Signal-iOS/issues/6167))

### 1.3 Known Weaknesses Discovered Since 2018

**Statistical Disclosure Attacks (Martiny et al., NDSS 2021):**

Research published in 2021 demonstrated that the one-sided anonymity of sealed sender is broken when two parties send multiple messages back and forth ([NDSS 2021](https://www.ndss-symposium.org/ndss-paper/improving-signals-sealed-sender/)). Key findings:

- The attack is in the family of Statistical Disclosure Attacks (SDAs)
- Made particularly effective by delivery receipts that inform the sender that a message has been successfully delivered (enabled by default)
- Signal could link sealed sender users in as few as 5 messages using theoretical and simulation-based models ([University of Maryland](https://www.cs.umd.edu/~kaptchuk/publications/ndss21.pdf))
- The promise of sealed sender does not compose over a conversation of messages

**Group message traffic analysis (Martiny & Hopper, 2023):**

Researchers extended the attack from deanonymizing communicating pairs to deanonymizing entire group conversations ([NSF Public Access Repository](https://par.nsf.gov/biblio/10457371-safety-numbers-traffic-analysis-sealed-sender-groups-signal)). The attack uses immediate responses against users, guaranteed in Signal because delivered receipts cannot be disabled by the user ([arXiv](https://arxiv.org/abs/2305.09799)).

---

## 2. Adaptation to Witness's Pull-Based Sharing Model

### 2.1 Push vs. Pull: Fundamental Difference

**Signal (push-based):**
- Message delivered to recipient's queue on the server
- Recipient retrieves it (usually immediately)
- Message deleted from server after delivery
- Ephemeral storage, transient data

**Witness (pull-based):**
- Wrapped key blobs stored persistently on server (R2)
- Contact retrieves them on-demand (hours, days, or weeks later)
- Blobs remain available for re-download
- Persistent storage, long-lived data

**Impact on sealed sender feasibility:**

The pull-based model fundamentally changes the threat model:

1. **Storage persistence creates new correlation vectors**: In Signal, timing correlation attacks require real-time traffic observation. In Witness, blobs remain on the server indefinitely, allowing retrospective correlation after the fact (e.g., database analysis post-subpoena).

2. **Multiple accesses reveal patterns**: Signal messages are retrieved once. Witness videos may be re-watched by the contact multiple times, creating multiple download events that strengthen statistical correlation.

3. **No delivery receipt defense**: Signal's sealed sender is weakened by delivery receipts. Witness has an analogous pattern: the server sees when a contact accesses their inbox, which correlates with when the sharer uploaded blobs to that inbox.

4. **Revocation becomes more complex**: Signal can revoke sealed sender access by blocking future anonymous sends. Witness must delete existing blobs, but if uploads are anonymous, the server cannot identify which blobs to delete by sender identity.

### 2.2 Anonymous Upload, Authenticated Download

**Model:**
- Sharer uploads wrapped key blob to contact's inbox ID without authenticating
- Contact authenticates to download from their inbox
- Server sees: anonymous write to inbox T, authenticated user B reads from inbox T

**Privacy gain:**
- Server cannot directly see who uploaded (sender identity hidden)
- Server can still see recipient (contact authenticates to download)
- Breaks the direct "user A → inbox T → user B" correlation chain

**Residual risks:**
- **Network-level correlation**: Cloudflare edge logs capture source IP of anonymous uploads. If law enforcement subpoenas Cloudflare and the sharer's ISP, correlation is possible via IP address + timestamp matching.
- **Timing correlation**: Upload timestamp correlates with contact's expectation of new content. If sharer and contact communicate out-of-band ("I just uploaded a video"), timing metadata still leaks.
- **Inbox ID is a shared secret**: If the inbox ID leaks (e.g., via compromised out-of-band channel), anyone with it can upload blobs to that inbox (spam/DoS vector).

**Comparison to current architecture:**
- Current: Server sees user A uploads to inbox T, user B downloads from inbox T → full correlation
- Anonymous upload: Server sees anonymous upload to inbox T, user B downloads from inbox T → one-sided correlation broken

### 2.3 Authenticated Upload, Anonymous Download (PIR-style)

**Model:**
- Sharer authenticates and uploads wrapped key blob
- Contact retrieves blob without revealing which blob they're accessing (Private Information Retrieval)
- Server sees: authenticated user A uploads blob, anonymous access to database (but not which specific blob)

**Feasibility on Cloudflare Workers:**

Recent research shows practical single-server PIR schemes:
- **Piano**: Extremely simple PIR with preprocessing, 150 lines of Go, 12ms query on 100GB database ([CMU Blog](https://www.cs.cmu.edu/~csd-phd-blog/2024/piano-private-information-retrieval/))
- **FrodoPIR**: Significantly simpler than FHE-based schemes, uses only modular arithmetic with 32-bit unsigned integers ([PETS 2023](https://petsymposium.org/popets/2023/popets-2023-0022.pdf))
- **ChalametPIR**: Single-server PIR supporting keyword queries, clients can run in-browser via WebAssembly ([GitHub](https://github.com/itzmeanjan/ChalametPIR))

**Challenges for Witness:**

1. **Database update frequency**: Witness's blob database is updated frequently (new videos uploaded constantly). This contradicts the assumption of Piano and other schemes, and "it remains an open problem as how to design a truly practical updatable PIR scheme" ([CMU Blog](https://www.cs.cmu.edu/~csd-phd-blog/2024/piano-private-information-retrieval/)).

2. **Computational overhead**: PIR schemes have non-trivial computational cost. Cloudflare Workers have CPU time limits (50ms for free tier, 30 seconds for paid). For a database with thousands of videos, query time may exceed Worker limits.

3. **Statelessness**: Workers are stateless, but PIR schemes with preprocessing (like Piano) require server-side preprocessing state. This would require Durable Objects or KV storage for preprocessing data, adding complexity.

4. **Privacy gain vs. effort**: PIR hides *which* blob the contact accesses, but the server still knows user A uploaded blobs and user B is accessing *some* blob. For Witness's threat model, this may be insufficient—the government already knows the user has access to the app, and the existence of shared content is often the intelligence target, not the specific video titles.

**Verdict:** PIR-style anonymous download is theoretically possible but impractical for beta/MVP. The updatable database problem is unsolved, computational overhead is high, and the privacy gain is marginal given the server already sees that sharing relationships exist.

### 2.4 Hybrid Approach: Break Correlation Without Full Sealed Sender

**Option 1: Anonymous upload + capability tokens (simplified sealed sender)**

This is the most practical hybrid approach:

1. **Sharer uploads anonymously**: POST to `/inboxes/{inbox_id}/blobs` without authentication. Inbox ID is the capability token—knowing it grants write access.

2. **Prove knowledge of contact's public key**: To prevent arbitrary spam, the upload must include a proof that the uploader knows the contact's X25519 public key without revealing the uploader's identity. This can be done via zero-knowledge proof of knowledge ([Dock.io](https://www.dock.io/post/zero-knowledge-proofs)).

3. **Per-inbox rate limiting**: Cloudflare Workers can rate-limit by inbox ID (not by authenticated user ID). Limit uploads to, e.g., 100 blobs per inbox per day. This prevents DoS even if inbox ID leaks ([Cloudflare Workers Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)).

4. **Contact downloads authenticated**: Contact authenticates and retrieves blobs from their inbox, same as current architecture.

**Privacy gain:**
- Application layer: Server cannot see who uploaded (sender anonymous)
- Network layer: Cloudflare edge logs still capture source IP of anonymous upload (residual risk)

**Effort:** 3-5 developer-days (see Section 6.1)

**Option 2: Delivery token system (Signal-style)**

Closer to Signal's sealed sender:

1. Contact derives a 96-bit delivery token from their inbox ID
2. Sharer includes delivery token (and proof of knowledge) in anonymous upload
3. Server validates delivery token without linking to uploader identity
4. Requires sender certificates for anti-spoofing

**Privacy gain:** Similar to Option 1, slightly stronger anti-spoofing

**Effort:** 10-15 developer-days (delivery token derivation, proof-of-knowledge protocol, certificate management)

**Verdict:** Option 1 (anonymous upload + ZK proof) is the best hybrid approach for beta. Option 2 adds complexity for minimal privacy gain over Option 1.

---

## 3. Simpler Alternative: Anonymous Upload to Contact Inbox

### 3.1 Mechanism

**Current architecture:**
```
POST /inboxes/{inbox_id}/blobs
Authorization: Bearer <user_token>
Body: { wrapped_key: "...", metadata: "..." }

Server records: user_id=A, inbox_id=T, blob_id=B, timestamp=now
```

**Anonymous upload architecture:**
```
POST /inboxes/{inbox_id}/blobs
No Authorization header (anonymous)
Body: {
  wrapped_key: "...",
  metadata: "...",
  proof_of_knowledge: "..." // ZK proof that uploader knows contact's pubkey
}

Server records: inbox_id=T, blob_id=B, timestamp=now
(no user_id recorded)
```

### 3.2 Abuse Vectors and Mitigations

**Abuse vector: Spam to inbox**

Anyone who obtains the inbox ID can upload blobs to that inbox, filling it with garbage.

**Mitigations:**

1. **Per-inbox rate limiting**: Cloudflare Workers can rate-limit by inbox ID (not by authenticated user ID). Example limits:
   - 100 blobs per inbox per day
   - 1GB total storage per inbox
   - 10 uploads per hour per IP address to any inbox ([Upstash Blog](https://upstash.com/blog/cloudflare-workers-rate-limiting))

2. **Proof of knowledge of contact's X25519 public key**: The uploader must prove they know the contact's public key without revealing their own identity. This is achievable via zero-knowledge proofs ([1Kosmos](https://www.1kosmos.com/security-glossary/zero-knowledge-proof/)). Example:
   - Uploader computes `commitment = HMAC(inbox_id || contact_pubkey, random_nonce)`
   - Uploader includes commitment and nonce in upload
   - Server verifies without learning uploader's identity

   **Why this works:** Only the sharer who exchanged keys out-of-band with the contact knows the contact's public key. An attacker who merely obtains the inbox ID (but not the contact's public key) cannot generate a valid proof.

3. **Blob size limits**: Limit per-blob size to, e.g., 10KB (wrapped key + metadata). This prevents storage exhaustion attacks.

4. **Inbox ID as high-entropy secret**: Inbox IDs are UUIDs (128 bits of entropy), making guessing infeasible. They are shared out-of-band (QR code, secure channel), not published publicly.

**Abuse vector: Denial of service**

Attacker with a leaked inbox ID could fill the inbox with valid-looking blobs, causing the legitimate contact to download and process garbage.

**Mitigations:**

1. **Client-side filtering**: The contact's app verifies that wrapped keys decrypt correctly before displaying videos. Garbage blobs fail decryption and are ignored.

2. **Blob count limits**: Limit each inbox to, e.g., 1000 blobs. After limit is reached, oldest blobs are deleted (FIFO queue).

3. **Reporting and revocation**: If an inbox is abused, the contact can revoke the inbox ID and create a new one. This is a manual recovery mechanism, but acceptable for beta given the high-entropy secret model.

**Abuse vector: Blob injection**

Attacker uploads a malicious wrapped key blob that exploits a vulnerability in the contact's decryption code.

**Mitigations:**

1. **Input validation**: Server validates blob structure before storing (JSON schema, size limits, field types).

2. **Client-side decryption isolation**: Decryption happens in a sandboxed environment on the contact's device. Android Keystore operations are hardware-isolated.

3. **Metadata validation**: Contact's app validates metadata (e.g., video title, duration) before displaying. Malformed metadata is rejected.

**Abuse vector: Inbox ID leakage**

If the inbox ID is leaked (e.g., compromised out-of-band channel, phishing), an attacker can upload blobs to the contact's inbox.

**Mitigations:**

1. **Proof of knowledge (as above)**: Even with a leaked inbox ID, the attacker needs the contact's public key to upload. This is a separate secret, exchanged out-of-band.

2. **Inbox rotation**: Contacts can rotate their inbox ID if they suspect compromise. The app generates a new UUID, registers it with the server, and shares it out-of-band with their sharers.

3. **Monitoring and alerts**: The contact's app can alert if the inbox receives an unusually high number of uploads (potential abuse).

### 3.3 Impact on Existing Functionality

**Revocation (D11: stop wrapping + delete):**

**Current architecture:**
- Sharer authenticates and revokes an inbox: `DELETE /inboxes/{inbox_id}` (Authorization: Bearer token)
- Server verifies the sharer owns videos linked to the inbox, then soft-deletes the inbox (`revoked_at = now`)
- Future uploads are rejected; existing blobs remain but are inaccessible

**With anonymous upload:**

**Challenge:** If uploads are anonymous, how does the server verify the revocation requester is the legitimate sharer (not an attacker revoking someone else's inbox)?

**Solution: Revocation remains authenticated.**
- Revocation is a destructive operation that requires proof of ownership
- The sharer authenticates to revoke: `DELETE /inboxes/{inbox_id}` (Authorization: Bearer token)
- Server verifies: "Does this authenticated user have any videos linked to this inbox?" (Same ownership check as current architecture)
- If yes, revoke the inbox (soft-delete, reject future uploads and downloads)

**Impact:** Revocation still works. The privacy trade-off is: the server learns the revoking user's identity during the revocation request, but this is a one-time event (not continuous surveillance). The server does not learn the identity of other sharers who may have uploaded to the same inbox.

**Alternative (stronger anonymity):** Sharer includes a signed revocation token when setting up the contact initially. Later, they can revoke anonymously by presenting the signed token. This is more complex (requires key management) but provides full sender anonymity even during revocation. Defer to post-MVP.

**Re-wrapping on contact device loss:**

**Current architecture:**
- Contact loses their device and gets a new X25519 keypair
- Contact requests re-wrapping from all sharers (out-of-band communication or app-mediated)
- Each sharer authenticates, retrieves their old blobs for that inbox, re-wraps video keys to the contact's new public key, and updates the blobs

**With anonymous upload:**

**Challenge:** How does the sharer know which blobs to re-wrap if they didn't record which inbox IDs they uploaded to?

**Solution: Client-side tracking.**
- The sharer's app maintains a local database: `{ inbox_id: "...", contact_name: "...", video_ids: ["..."] }`
- When the contact requests re-wrapping (out-of-band), the sharer's app looks up the inbox ID and video IDs, fetches the old blobs, re-wraps the keys, and anonymously uploads the new blobs to the same inbox ID
- The server never sees the link between the sharer's user ID and the inbox ID

**Impact:** Re-wrapping still works. The sharer must maintain local state about which inbox IDs they've uploaded to. This is acceptable—client-side state is already required for contact management.

**Share counting (for UI/UX):**

**Current architecture:**
- The sharer's app queries the server: `GET /inboxes/{inbox_id}/blobs/count` (authenticated)
- Server returns the count of blobs in the inbox
- Used for displaying "You've shared 15 videos with Alice"

**With anonymous upload:**

**Challenge:** If uploads are anonymous, the server doesn't know which user uploaded which blobs. The sharer cannot query the server for "blobs I uploaded to this inbox."

**Solution: Client-side tracking (same as re-wrapping).**
- The sharer's app maintains local state: `{ inbox_id: "...", uploaded_video_ids: ["..."] }`
- UI displays counts based on local state, not server queries
- Trade-off: If the sharer switches devices without backup, they lose visibility into past shares. This is acceptable for beta—share counts are informational, not security-critical.

**Alternative (weaker anonymity):** The server tracks upload counts per inbox ID (not per user ID). The sharer can query `GET /inboxes/{inbox_id}/blobs/count` (unauthenticated, capability-based). The server returns the total count of blobs in the inbox. This doesn't reveal *who* uploaded, but does reveal the inbox's activity level. Acceptable trade-off for MVP.

---

## 4. Cloudflare Workers Constraints

### 4.1 Anonymous Endpoints with Rate Limiting

**Question:** Can a Workers endpoint accept an anonymous (unauthenticated) write while still being rate-limited and abuse-resistant?

**Answer:** Yes, with caveats.

**Cloudflare Workers rate limiting mechanisms:**

1. **Rate limit by IP address**: Cloudflare can rate-limit by source IP at the edge ([Cloudflare Rate Limiting](https://workers.cloudflare.com/product/rate-limiting/)). However, IP addresses are not recommended for fine-grained rate limiting since they can be shared by many users in many valid cases ([Rate Limiting Best Practices](https://developers.cloudflare.com/waf/rate-limiting-rules/best-practices/)).

2. **Rate limit by custom key**: Workers can rate-limit by any custom key (e.g., inbox ID). Example: "Allow 100 uploads per inbox ID per day" ([Upstash Blog](https://upstash.com/blog/cloudflare-workers-rate-limiting)).

3. **Anonymous credentials for privacy-preserving rate limiting**: Cloudflare has researched privacy-focused rate limiting using anonymous credentials ([Cloudflare Blog](https://blog.cloudflare.com/private-rate-limiting/)). Meta's Anonymous Credential Service (ACS) shows a practical approach: clients obtain anonymous tokens in advance via authenticated connection, then redeem tokens in unauthenticated requests ([Meta Engineering Blog](https://engineering.fb.com/2022/12/12/security/anonymous-credential-service-acs-open-source/)). Token issuance and redemption happen at different times, preventing identity inference.

**For Witness:**

- **Beta/MVP**: Rate-limit by inbox ID + IP address combination. Not perfect (IP can be shared), but sufficient for initial abuse prevention.
- **Post-MVP**: Implement anonymous credential system. Sharers obtain upload tokens via authenticated request, then redeem tokens in anonymous uploads. This provides stronger abuse prevention without breaking sender anonymity at the application layer.

**Abuse resistance:**

- Combined approach using IP and user agent hash provides more granular rate limiting than IP alone ([Stackademic](https://blog.stackademic.com/we-rate-limited-by-ip-cloudflare-users-got-blocked-1c37a2ac6069))
- Rate Limiting Nullifier (RLN) is a zero-knowledge proof-based construct that prevents sybil attacks in anonymous environments ([Medium - Privacy & Scaling Explorations](https://medium.com/privacy-scaling-explorations/rate-limiting-nullifier-a-spam-protection-mechanism-for-anonymous-environments-bbe4006a57d))

**Verdict:** Anonymous endpoints with rate limiting are feasible on Cloudflare Workers. For beta, use IP + inbox ID rate limiting. For post-MVP, consider anonymous credentials or RLN for stronger abuse prevention.

### 4.2 Cloudflare Edge Logs and Network-Level Anonymity

**Question:** Does Cloudflare's request logging (edge logs, ~7 days) undermine sender anonymity at the infrastructure level?

**Answer:** Yes. This is the critical limitation of any application-layer anonymization.

**Cloudflare edge log retention:**
- Access logs for most customers are stored briefly at the edge and then **deleted within 4 hours** ([Cloudflare Blog](https://blog.cloudflare.com/what-cloudflare-logs/))
- Error logs are transmitted to core facilities and kept for **1 week** then discarded ([Cloudflare Blog](https://blog.cloudflare.com/what-cloudflare-logs/))
- Cloudflare "rarely has data responsive to court orders seeking transactional data related to a customer's website, such as logs of the IP addresses visiting a customer's website or the dates, because the company retains such data (if at all) for only a limited amount of time" ([Cloudflare Law Enforcement](https://www.cloudflare.com/trust-hub/law-enforcement/))

**What Cloudflare logs:**
- Source IP address (client IP)
- Request timestamp
- Request path (e.g., `/inboxes/{inbox_id}/blobs`)
- Response status code
- User agent
- CF-Ray ID (unique identifier for the request)

**Implication for sender anonymity:**

Even if Witness's application layer does not record the sender's user ID during anonymous upload, **Cloudflare's edge logs capture the source IP address.** If law enforcement:

1. Subpoenas Cloudflare for edge logs related to a specific inbox ID or time range
2. Obtains the source IP address from the logs
3. Subpoenas the ISP for subscriber information matching that IP at that timestamp

...then sender anonymity is broken at the network layer, regardless of the application-layer design.

**Mitigation options:**

1. **Short retention window**: Cloudflare's 4-hour retention for access logs means most requests are deleted before a subpoena can be served. However, error logs (1 week retention) may still be available.

2. **VPN/Tor**: Users can use VPNs or Tor to anonymize their IP address before making requests. However, this shifts the trust assumption to the VPN provider (who can be subpoenaed) or Tor exit node.

3. **Domain fronting**: Use Cloudflare's domain fronting to hide the true destination of requests. However, Cloudflare has increasingly restricted domain fronting due to abuse.

4. **Accept the residual risk**: For Witness's threat model, network-level correlation via Cloudflare logs is an accepted residual risk. The privacy goal is to prevent the *application* from linking sender and recipient (so a compromised server or insider cannot produce the social graph). Network-level correlation requires multi-party subpoenas (Cloudflare + ISP), which is more expensive and visible.

**Comparison to current architecture:**

- **Current**: Server database directly links user A → inbox T → user B. A single subpoena to Witness produces the full social graph.
- **Anonymous upload**: Server database does not link user A to inbox T. Requires two subpoenas (Cloudflare + ISP) and timestamp correlation to link sender and recipient.

**Verdict:** Cloudflare edge logs undermine sender anonymity at the network layer, but the privacy gain is still meaningful: application-layer anonymization prevents a single subpoena to Witness from producing the social graph. Network-level correlation requires multi-party coordination, increasing the adversary's cost.

### 4.3 Stateless Execution Model

**Question:** Does Workers' execution model (stateless, no persistent connections) help or hurt sealed sender-style protocols?

**Answer:** Mixed—simplifies some aspects, complicates others.

**Workers are stateless:**
- Each request may run on a different instance, in a different location, with no shared memory between requests ([Cloudflare Workers - How It Works](https://developers.cloudflare.com/workers/reference/how-workers-works/))
- No guarantee that any two user requests will be routed to the same or a different instance
- Recommended: do not use or mutate global state ([Cloudflare Workers - How It Works](https://developers.cloudflare.com/workers/reference/how-workers-works/))

**How statelessness affects sealed sender:**

**Helps:**
1. **No persistent user session state**: In a stateful server, maintaining user sessions creates metadata (e.g., "user A has been online for 30 minutes"). Workers' statelessness means each request is independent—no session tracking.

2. **Simpler rate limiting**: Rate limiting can be implemented via Cloudflare's edge (before Worker execution) or via Durable Objects / KV for per-inbox limits. No need for complex in-memory state management.

**Hurts:**
1. **No WebSocket support (without Durable Objects)**: Signal's sealed sender uses long-polling or WebSockets for real-time message delivery. Workers are stateless, so "when a client connects to your application using a WebSocket, you need a way for server-generated events to be sent back to the existing socket connection. Without Durable Objects, there's no way to send an event to the specific Worker holding a WebSocket" ([Cloudflare Blog - Durable Objects](https://blog.cloudflare.com/introducing-workers-durable-objects/)).

   **For Witness**: Not a problem—Witness is pull-based (contact checks for new videos on-demand), not push-based (real-time delivery). No WebSockets needed for the anonymous upload model.

2. **No preprocessing state for PIR**: Privacy-preserving retrieval schemes like Piano require server-side preprocessing state ([CMU Blog](https://www.cs.cmu.edu/~csd-phd-blog/2024/piano-private-information-retrieval/)). Workers' statelessness means preprocessing data would need to be stored in Durable Objects or KV, adding complexity.

   **For Witness**: Not a problem for the simplified anonymous upload model (no PIR needed).

**Common pattern: Worker + Durable Object hybrid:**
- Use Workers as the stateless entry point that routes requests to Durable Objects when coordination is needed
- Worker handles authentication, validation, and response formatting
- Durable Object handles the stateful logic ([Cloudflare Workers - Rules of Durable Objects](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/))

**For Witness:**
- Anonymous upload endpoint: stateless Worker (no Durable Objects needed)
- Rate limiting: per-inbox rate limiting via Durable Objects (if global rate limiting is required) or edge rate limiting (simpler)

**Verdict:** Workers' stateless model is a good fit for the simplified anonymous upload approach. It does not support complex protocols like PIR or real-time push delivery, but Witness does not need these for the pull-based sharing model.

---

## 5. Impact on Existing Architecture Decisions

### 5.1 Revocation (D11: Stop Wrapping + Delete)

**Current decision:** With per-contact X25519 wrapping (D8=B), revocation is a clean O(1) operation: stop wrapping new video keys for the revoked contact, delete their existing wrapped keys from server.

**Impact of sealed sender / anonymous upload:**

**Challenge:** If uploads are anonymous, how does the server identify which blobs to delete when the sharer revokes an inbox?

**Solution 1: Revocation remains authenticated (recommended for MVP).**
- The sharer authenticates to revoke: `DELETE /inboxes/{inbox_id}` (Authorization: Bearer token)
- Server verifies ownership: "Does this authenticated user have any videos linked to this inbox?"
- If yes, soft-delete the inbox (`revoked_at = now`)
- Future uploads are rejected; existing blobs remain but are inaccessible to the contact

**Privacy trade-off:** The server learns the revoking user's identity during the revocation request. However, this is a one-time event (not continuous surveillance). The server does not learn the identity of *other* sharers who may have uploaded to the same inbox.

**Why this is acceptable:** Revocation is a rare, destructive operation. The privacy benefit of anonymous uploads (continuous, frequent) outweighs the one-time metadata leakage during revocation.

**Solution 2: Capability-based revocation token (post-MVP).**
- When the sharer sets up the contact, they generate a revocation token: `revoke_token = HMAC(shared_secret, inbox_id)`
- They store this token locally (encrypted, backed up)
- Later, they can revoke anonymously by presenting the token: `DELETE /inboxes/{inbox_id}` (X-Revoke-Token: ...)
- Server verifies the token matches the inbox ID (without linking to a user ID) and revokes the inbox

**Privacy gain:** Full sender anonymity even during revocation.

**Effort:** Additional 3-5 developer-days (token generation, secure storage, server-side verification).

**Verdict:** Use Solution 1 (authenticated revocation) for beta. Defer Solution 2 to post-MVP if threat model requires full anonymity during revocation.

### 5.2 Contact Device Loss Re-Wrapping

**Current decision:** When a contact loses their device and gets a new X25519 keypair, the sharer re-wraps video keys to the contact's new public key. Same as initial sharing—trivially fast on modern hardware (one ECDH + N AES wraps, sub-second).

**Impact of sealed sender / anonymous upload:**

**Challenge:** If uploads are anonymous, the server doesn't know which sharers have uploaded blobs to a given inbox. When the contact requests re-wrapping, how do sharers know to act?

**Solution: Client-side tracking + out-of-band coordination.**

1. **Sharer's app maintains local state:**
   ```
   contacts_db = [
     { contact_name: "Alice", inbox_id: "uuid1", uploaded_video_ids: ["vid1", "vid2"] },
     { contact_name: "Bob", inbox_id: "uuid2", uploaded_video_ids: ["vid3"] }
   ]
   ```

2. **Contact requests re-wrapping (out-of-band):**
   - Contact sends a message to all their sharers: "I got a new device, please re-wrap to my new public key: <pubkey>"
   - This can be via SMS, email, or in-app messaging (separate from the video sharing flow)

3. **Sharer re-wraps:**
   - Sharer's app looks up the contact's inbox ID in local state
   - For each `uploaded_video_id`, the app fetches the original video key (from local encrypted storage), re-wraps it to the contact's new public key, and anonymously uploads the new wrapped key to the same inbox ID
   - The server sees anonymous uploads to inbox ID (no link to sharer's user ID)

**Impact:** Re-wrapping still works. The sharer must maintain local state about which inbox IDs they've uploaded to. This is already necessary for contact management (the app needs to know "Alice is inbox_id=uuid1" to display "Share with Alice" in the UI).

**Trade-off:** If the sharer loses their device without backup, they lose visibility into which contacts they've shared with. Mitigation: Encourage encrypted backups of the contacts database (e.g., to Google Drive, iCloud, or recovery code-encrypted server storage).

**Verdict:** Re-wrapping is compatible with anonymous upload. No changes to D11 decision required.

### 5.3 Recovery Flow (D7: Device Loss Survival)

**Current decision:** Recovery code restores full access. Lost device → new device → login (email + password → API access) → enter recovery code → blob decrypted locally on device → library key restored → generate new X25519 keypair → full access to own videos.

**Impact of sealed sender / anonymous upload:**

**No impact.** Recovery is about the user recovering their *own* library key, not about sharing with contacts. Anonymous upload only affects the sharer-to-contact flow. Recovery flow is unchanged.

**Verdict:** No impact on D7.

---

## 6. Effort and Complexity Assessment

### 6.1 Comparison Table of Approaches

| Approach | Privacy Gain | Residual Risk | Implementation Effort | Maintenance Cost | Compatibility with Existing Decisions |
|----------|--------------|---------------|----------------------|------------------|--------------------------------------|
| **Current (authenticated upload + authenticated download)** | None—server sees full social graph | Server database exposes sender-recipient links | 0 days (already implemented) | Low | Fully compatible |
| **Anonymous upload (simplified)** | Breaks application-layer sender-recipient correlation | Cloudflare edge logs expose sender IP (4hr-7day retention). Network-level correlation possible via multi-party subpoena (Cloudflare + ISP) | 3-5 days | Low | Compatible. Revocation remains authenticated (one-time metadata leak). Re-wrapping requires client-side tracking. |
| **Anonymous upload + ZK proof of pubkey** | Same as above + stronger spam prevention | Same as above | 5-8 days | Medium (ZK proof verification adds CPU overhead) | Compatible. Adds ZK proof verification step. |
| **Anonymous upload + anonymous credentials** | Same as above + rate limiting without IP tracking | Same as above | 8-12 days | Medium (token issuance/redemption protocol, key rotation) | Compatible. Requires token management infrastructure. |
| **Full sealed sender (Signal-style)** | Strongest theoretical guarantees at application layer | Cloudflare edge logs still expose sender IP. Statistical disclosure attacks possible with <5 messages (per Martiny et al. 2021). Group message traffic analysis (Martiny & Hopper 2023). | 15-25 days | High (sender certificate issuance/renewal, envelope encryption, delivery tokens, abuse prevention, protocol evolution) | Compatible, but adds significant protocol complexity. Revocation and re-wrapping require new mechanisms. |
| **PIR-style anonymous download** | Hides *which* blob contact accesses | Server still knows user A uploaded blobs and user B is accessing *some* blob. Updatable PIR is unsolved problem. Cloudflare Workers CPU limits may be exceeded. | 20-30 days (research spike needed for updatable PIR) | High (preprocessing state management, Durable Objects for state, protocol updates as PIR research evolves) | Partially compatible. Requires fundamental changes to download flow. |

### 6.2 Detailed Effort Breakdown

**Anonymous upload (simplified):**

1. **Modify upload endpoint**: 2 days
   - Remove authentication requirement for POST `/inboxes/{inbox_id}/blobs`
   - Add rate limiting by inbox ID + IP address
   - Add blob size limits (10KB max per blob)
   - Update database schema: remove `user_id` from `video_inbox` table (or leave NULL for anonymous uploads)

2. **Client-side tracking**: 1 day
   - Implement local contacts database: `{ contact_name, inbox_id, uploaded_video_ids }`
   - Update share flow to record inbox ID and video IDs locally
   - Update re-wrapping flow to look up inbox ID from local state

3. **Testing and security audit**: 1-2 days
   - Test rate limiting (bypass attempts, IP rotation)
   - Test revocation with anonymous uploads
   - Test re-wrapping flow
   - Semgrep scan for any hardcoded user ID references in upload flow

**Total: 3-5 days**

**Anonymous upload + ZK proof of pubkey:**

Add to the above:

4. **ZK proof implementation**: 2-3 days
   - Implement proof generation (client-side): `commitment = HMAC(inbox_id || contact_pubkey, random_nonce)`
   - Implement proof verification (server-side): verify commitment matches expected inbox ID and contact's stored public key
   - Update upload endpoint to validate proof before accepting blob

5. **Key exchange protocol update**: 1 day
   - Modify contact setup flow to ensure both parties store each other's public keys
   - Update database schema: `inboxes` table includes `contact_pubkey` (for verification)

**Total: 5-8 days**

**Full sealed sender (Signal-style):**

Start from anonymous upload + ZK proof, then add:

6. **Sender certificate system**: 5-7 days
   - Implement certificate issuance endpoint (authenticated)
   - Implement certificate renewal logic (periodic, short-lived certs)
   - Client-side certificate storage and inclusion in envelope
   - Server-side certificate validation (signature verification, expiration check)

7. **Envelope encryption**: 3-5 days
   - Implement double-layer encryption: outer envelope (recipient's identity key) + inner message (Signal Protocol)
   - Update upload endpoint to decrypt envelope and extract sender certificate
   - Update download endpoint to re-encrypt for recipient

8. **Delivery token system**: 3-5 days
   - Implement delivery token derivation (client-side): `token = KDF(inbox_id, profile_key)`
   - Implement token registration (server-side)
   - Update upload endpoint to validate delivery token

9. **Abuse prevention tuning**: 2-3 days
   - Implement rate limiting per delivery token
   - Implement certificate revocation list (CRL) or OCSP for compromised certs
   - Implement monitoring for Statistical Disclosure Attacks (per Martiny et al. 2021)

10. **Testing, security audit, and documentation**: 3-5 days

**Total: 15-25 days**

**PIR-style anonymous download:**

11. **PIR research spike**: 5-7 days
    - Evaluate updatable PIR schemes (Piano, FrodoPIR, ChalametPIR)
    - Prototype PIR query on a small test database
    - Measure CPU time on Cloudflare Workers (determine if Workers' 50ms/30s limits are sufficient)
    - Research solutions to the updatable database problem

12. **PIR server implementation**: 5-8 days
    - Implement preprocessing (Durable Objects for state storage)
    - Implement query handler
    - Integrate with D1 and R2 (blob storage)

13. **PIR client implementation**: 3-5 days
    - Implement query generation
    - Implement response decryption
    - Update download flow to use PIR queries instead of direct blob requests

14. **Testing and performance optimization**: 4-6 days

15. **Fallback mechanism** (in case PIR query fails or times out): 2 days

**Total: 20-30 days** (assuming the updatable PIR problem is solved—if not, effort increases significantly)

### 6.3 Ongoing Maintenance Costs

**Anonymous upload (simplified):**
- Rate limiting tuning: 1-2 days per quarter (adjust limits based on observed abuse)
- Client-side state management: minimal (existing contact management already required)
- **Annual cost: ~5-10 days**

**Anonymous upload + ZK proof:**
- ZK proof library updates: 1-2 days per year (if using external library like libsodium or similar)
- Proof verification optimization: 1-2 days per year (if CPU overhead becomes a bottleneck)
- **Annual cost: ~5-10 days** (same as simplified approach—ZK proof adds minimal ongoing cost)

**Full sealed sender:**
- Sender certificate rotation: 2-3 days per year (key rotation ceremony, CRL updates)
- Abuse prevention tuning: 3-5 days per quarter (monitor for Statistical Disclosure Attacks, adjust rate limits)
- Protocol evolution: 5-10 days per year (respond to new research like Martiny et al. 2021, update to Signal's latest sealed sender version)
- **Annual cost: ~20-30 days**

**PIR-style anonymous download:**
- PIR scheme updates: 5-10 days per year (as PIR research evolves, integrate new schemes)
- Preprocessing state management: 2-3 days per quarter (monitor Durable Objects usage, optimize preprocessing)
- Performance tuning: 3-5 days per quarter (CPU time, query latency)
- **Annual cost: ~30-50 days**

### 6.4 New Failure Modes

**Anonymous upload (simplified):**
1. **Inbox ID leakage**: If an attacker obtains the inbox ID (via compromised out-of-band channel), they can upload blobs to the contact's inbox. Mitigation: inbox rotation, proof of knowledge of contact's public key (prevents arbitrary uploads).

2. **Rate limiting false positives**: If multiple legitimate sharers upload to the same inbox from the same IP address (e.g., shared WiFi), they may hit the rate limit. Mitigation: per-inbox rate limits should be high enough to accommodate multiple sharers (e.g., 100 blobs/day).

3. **Client-side state loss**: If the sharer loses their device without backup, they lose visibility into which contacts they've shared with. Mitigation: encourage encrypted backups of the contacts database.

**Full sealed sender:**
4. **Sender certificate expiration**: If a sharer's certificate expires and they fail to renew, uploads are rejected. Mitigation: proactive renewal reminders, long expiration windows (e.g., 30 days).

5. **Certificate revocation complexity**: If a sharer's device is compromised, their certificate must be revoked. This requires a Certificate Revocation List (CRL) or OCSP, adding infrastructure complexity. Mitigation: defer to post-MVP—accept the risk of compromised certificates for beta.

6. **Statistical Disclosure Attacks**: Per Martiny et al. (NDSS 2021), sealed sender users can be de-anonymized in as few as 5 messages via timing correlation. Mitigation: add random delays to uploads (traffic obfuscation), but this degrades UX. Accept the risk for beta.

**PIR-style anonymous download:**
7. **Query timeout**: If the PIR query exceeds Cloudflare Workers' CPU time limit (50ms for free tier, 30s for paid), the request fails. Mitigation: fall back to authenticated download (degrades privacy but maintains availability).

8. **Preprocessing staleness**: If the database is updated frequently, the preprocessing state becomes stale, breaking PIR queries. Mitigation: re-run preprocessing on every database update (high CPU cost) or accept stale queries (degraded correctness).

9. **Durable Objects cost**: PIR preprocessing state stored in Durable Objects incurs per-request costs. Mitigation: monitor costs, optimize preprocessing to reduce state size.

---

## 7. Recommendations

### 7.1 For Beta/MVP: Anonymous Upload (Simplified)

**Approach:**
- Sharer uploads wrapped key blobs to contact's inbox ID without authenticating
- Inbox ID is a capability token (knowing it grants write access)
- Rate limiting by inbox ID + IP address (Cloudflare edge)
- Blob size limits (10KB max per blob)
- Revocation remains authenticated (one-time metadata leak acceptable)
- Re-wrapping uses client-side tracking (sharer's app maintains local contacts database)

**Rationale:**
1. **Privacy gain is meaningful**: Breaks application-layer sender-recipient correlation. A single subpoena to Witness cannot produce the social graph—requires multi-party coordination (Cloudflare + ISP) and timestamp correlation.

2. **Effort is minimal**: 3-5 developer-days. No protocol changes, no certificate management, no ZK proofs (for MVP).

3. **Compatibility with existing decisions**: Fully compatible with D8=B (per-contact wrapping), D11=B (revocation), and D7 (recovery). No breaking changes.

4. **Cloudflare edge logs are an accepted residual risk**: The goal is not perfect sender anonymity (unachievable given infrastructure dependencies), but rather to prevent the *application* from linking sender and recipient. Network-level correlation is possible but expensive for adversaries.

5. **Abuse prevention is sufficient**: Per-inbox rate limiting + blob size limits prevent DoS. Inbox ID is a high-entropy secret (128-bit UUID), making guessing infeasible.

**Trade-offs:**
- Cloudflare edge logs (4hr-7day retention) capture sender IP addresses. Network-level correlation possible via multi-party subpoena.
- Revocation requires authentication (one-time metadata leak).
- Client-side tracking required for re-wrapping (sharer must maintain local contacts database).

**Success criteria:**
- Application database does not link sender user ID to inbox ID
- Rate limiting prevents abuse (tested via load testing)
- Revocation still works (tested via integration tests)
- Re-wrapping still works (tested via integration tests)

### 7.2 For Post-MVP: Consider Full Sealed Sender

**Approach:**
- Implement Signal-style sealed sender: sender certificates, envelope encryption, delivery tokens
- Add ZK proof of knowledge of contact's public key (anti-spam)
- Add traffic obfuscation (random delays to mitigate timing correlation)

**Rationale:**
1. **Stronger theoretical guarantees**: Sender certificates provide cryptographic proof of sender identity (to the recipient) while hiding it from the server.

2. **Aligns with industry best practices**: Signal's sealed sender is the gold standard for metadata protection in messaging. Adopting it signals to users that Witness takes privacy seriously.

3. **Prepare for future regulatory requirements**: If future regulations require stronger metadata protection (e.g., EU Digital Services Act), full sealed sender may become necessary.

**Trade-offs:**
- High implementation cost: 15-25 developer-days
- High maintenance cost: 20-30 developer-days per year
- Statistical Disclosure Attacks remain a known weakness (per Martiny et al. 2021)—mitigations degrade UX
- Cloudflare edge logs still undermine sender anonymity at the network layer—marginal privacy gain over simplified anonymous upload

**Decision point:**
- Defer to post-MVP
- Revisit after beta launch if users demand stronger metadata protection or if threat model changes (e.g., nation-state adversaries with subpoena access to Cloudflare)

**Alternative for post-MVP: Anonymous credentials instead of full sealed sender.**
- Lower complexity than full sealed sender (8-12 developer-days)
- Provides rate limiting without IP tracking
- Sufficient for most threat models (except nation-state adversaries who can subpoena Cloudflare)

### 7.3 PIR-Style Anonymous Download: Defer Indefinitely

**Rationale:**
1. **Updatable PIR is an unsolved research problem**: "It remains an open problem as how to design a truly practical updatable PIR scheme" ([CMU Blog](https://www.cs.cmu.edu/~csd-phd-blog/2024/piano-private-information-retrieval/)). Witness's database is updated constantly (new videos uploaded every day).

2. **High computational cost**: PIR schemes have non-trivial CPU overhead. Cloudflare Workers' 50ms (free) or 30s (paid) limits may be insufficient for databases with thousands of videos.

3. **Marginal privacy gain**: PIR hides *which* blob the contact accesses, but the server still knows user A uploaded blobs and user B is accessing *some* blob. For most threat models, this is insufficient—the adversary already knows the contact has access to the app.

4. **High implementation cost**: 20-30 developer-days, plus 30-50 developer-days per year maintenance.

**Recommendation:** Do not implement PIR for Witness. The effort-to-benefit ratio is poor, and the updatable PIR problem is unsolved. If anonymous download becomes critical (e.g., to hide which specific videos a contact accesses), revisit after research advances.

---

## 8. Cloudflare Infrastructure Logging: The Critical Limitation

### 8.1 What Cloudflare Logs (and Why It Matters)

**Edge logs capture:**
- Source IP address (client IP)
- Request timestamp
- Request path (e.g., `/inboxes/{inbox_id}/blobs`)
- Response status code
- User agent
- CF-Ray ID (unique identifier for the request)

**Retention:**
- Access logs: **4 hours** for most customers ([Cloudflare Blog](https://blog.cloudflare.com/what-cloudflare-logs/))
- Error logs: **1 week** ([Cloudflare Blog](https://blog.cloudflare.com/what-cloudflare-logs/))

**Subpoena process:**
- Cloudflare requires valid legal process (subpoena for basic subscriber info, warrant for other data) ([Cloudflare Law Enforcement](https://www.cloudflare.com/trust-hub/law-enforcement/))
- Short retention window means most requests are deleted before a subpoena can be served
- "Cloudflare rarely has data responsive to court orders seeking transactional data related to a customer's website, such as logs of the IP addresses visiting a customer's website or the dates, because the company retains such data (if at all) for only a limited amount of time" ([Cloudflare Law Enforcement](https://www.cloudflare.com/trust-hub/law-enforcement/))

### 8.2 Network-Level Correlation Attack

**Scenario:**
1. Law enforcement wants to identify who shared a video with a target contact
2. They subpoena Witness for the inbox ID associated with the target contact
3. Witness provides the inbox ID (this is not sensitive—it's just a UUID)
4. Law enforcement subpoenas Cloudflare for edge logs related to that inbox ID during a specific time window (e.g., past 7 days)
5. Cloudflare provides edge logs showing: `IP=1.2.3.4 uploaded to inbox_id=abc123 at 2026-02-09 14:32:00`
6. Law enforcement subpoenas the ISP for subscriber information matching IP=1.2.3.4 at that timestamp
7. ISP provides the sharer's identity

**Mitigation effectiveness:**

| Mitigation | Effectiveness | Trade-offs |
|------------|---------------|-----------|
| **Short retention (4 hours)** | High—most logs deleted before subpoena served | None (Cloudflare default) |
| **Error log reduction** | Medium—error logs retained for 1 week | Harder to debug production issues |
| **VPN/Tor usage** | High—hides sharer's real IP | Shifts trust to VPN provider; Tor exit nodes can be blocked; UX friction |
| **IP address stripping at app layer** | None—Cloudflare logs IP before request reaches Worker | Already implemented (D15 logging policy) |
| **Domain fronting** | Medium—hides destination from ISP | Cloudflare restricts domain fronting due to abuse |
| **Self-hosting (leave Cloudflare)** | High—eliminates Cloudflare as third-party log holder | High operational cost, worse DDoS protection, breaks Workers architecture |

### 8.3 Accepted Residual Risk

**For Witness's threat model:**

- **Application-layer anonymization is still valuable**: Even if network-level correlation is possible, breaking the application-layer link prevents a *single* subpoena to Witness from producing the social graph. Network-level correlation requires:
  1. Subpoena to Witness (get inbox ID)
  2. Subpoena to Cloudflare (get source IP + timestamp)
  3. Subpoena to ISP (get subscriber identity)
  4. Timestamp correlation analysis (match upload time to contact's expectation)

- **Multi-party coordination increases adversary cost**: Each additional subpoena requires a separate legal process, takes time, and creates a paper trail. For adversaries with limited resources (local police, ICE field offices), this may be sufficient deterrent.

- **Cloudflare's short retention helps**: 4-hour retention for access logs means most historical data is deleted before a subpoena can be served. Error logs (1 week) are a risk, but only if the upload fails—successful uploads are not logged long-term.

**Recommendation:** Accept Cloudflare edge logs as a residual risk for beta/MVP. Document in privacy policy: "Cloudflare (our infrastructure provider) logs IP addresses for 4 hours to 1 week. Law enforcement can subpoena Cloudflare directly to obtain this data. We cannot prevent this." Revisit for post-MVP if threat model requires stronger network-level anonymization (e.g., self-hosting, Tor integration).

---

## 9. Summary and Comparison Table

| Approach | Application-Layer Privacy | Network-Layer Privacy | Implementation Effort | Maintenance Effort | Compatibility | Recommendation |
|----------|---------------------------|----------------------|----------------------|--------------------|---------------|----------------|
| **Current (authenticated upload)** | None—server sees full social graph | None—Cloudflare logs IP | 0 days | Low | Fully compatible | Replace with anonymous upload for beta |
| **Anonymous upload (simplified)** | Breaks sender-recipient correlation | Cloudflare logs IP (4hr-7day retention) | 3-5 days | Low (~5-10 days/year) | Compatible; revocation authenticated | **Recommended for Beta/MVP** |
| **Anonymous upload + ZK proof** | Same as above + stronger spam prevention | Same as above | 5-8 days | Medium (~5-10 days/year) | Compatible | Consider for post-MVP if spam is a problem |
| **Full sealed sender (Signal-style)** | Strongest theoretical guarantees | Cloudflare logs IP (marginal improvement over simplified) | 15-25 days | High (~20-30 days/year) | Compatible; adds protocol complexity | Defer to post-MVP; revisit if threat model demands it |
| **PIR-style anonymous download** | Hides which blob accessed, not who | Cloudflare logs IP | 20-30 days | Very high (~30-50 days/year) | Partially compatible; fundamental changes to download flow | Defer indefinitely; updatable PIR unsolved |

---

## 10. Sources

All sources are cited inline throughout the report using markdown hyperlinks. Key sources include:

**Signal Sealed Sender:**
- [Signal Blog: Technology preview: Sealed sender for Signal](https://signal.org/blog/sealed-sender/)
- [The Hacker News: Signal Secure Messaging App Now Encrypts Sender's Identity As Well](https://thehackernews.com/2018/10/signal-secure-messaging-metadata.html)
- [GB Hackers: Sealed sender - Signal Introduces New Sender Anonymity Feature](https://gbhackers.com/signal-introduces-sealed-sender-feature/)
- [TechCrunch: Signal rolls out a new privacy feature making it tougher to know a sender's identity](https://techcrunch.com/2018/10/29/signal-sealed-sender-feature-messaging-security/)

**Sealed Sender Limitations:**
- [University of Maryland: Improving Signal's Sealed Sender (NDSS 2021)](https://www.cs.umd.edu/~kaptchuk/publications/ndss21.pdf)
- [NDSS Symposium: Improving Signal's Sealed Sender](https://www.ndss-symposium.org/ndss-paper/improving-signals-sealed-sender/)
- [NSF Public Access Repository: No safety in numbers: traffic analysis of sealed-sender groups in Signal](https://par.nsf.gov/biblio/10457371-safety-numbers-traffic-analysis-sealed-sender-groups-signal)
- [arXiv: Poster: No safety in numbers: traffic analysis of sealed-sender groups in Signal](https://arxiv.org/abs/2305.09799)
- [Sane Security Guy: Signal knows who you're talking to](https://sanesecurityguy.com/articles/signal-knows-who-youre-talking-to/)

**Private Information Retrieval:**
- [CMU Blog: Piano: Extremely Simple, Single-Server Private Information Retrieval](https://www.cs.cmu.edu/~csd-phd-blog/2024/piano-private-information-retrieval/)
- [PETS 2023: FrodoPIR: Simple, Scalable, Single-Server Private Information Retrieval](https://petsymposium.org/popets/2023/popets-2023-0022.pdf)
- [GitHub: ChalametPIR: Simple, Practical, Single-Server Private Information Retrieval for Keyword Queries](https://github.com/itzmeanjan/ChalametPIR)

**Anonymous Credentials:**
- [Meta Engineering Blog: Open-sourcing Anonymous Credential Service](https://engineering.fb.com/2022/12/12/security/anonymous-credential-service-acs-open-source/)
- [Cloudflare Blog: Anonymous credentials: rate-limiting bots and agents without compromising privacy](https://blog.cloudflare.com/private-rate-limiting/)

**Cloudflare Workers & Rate Limiting:**
- [Cloudflare Workers Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
- [Cloudflare Rate Limiting Best Practices](https://developers.cloudflare.com/waf/rate-limiting-rules/best-practices/)
- [Upstash Blog: Rate Limiting at Edge with Cloudflare Workers and Serverless Redis](https://upstash.com/blog/cloudflare-workers-rate-limiting)
- [Medium - Privacy & Scaling Explorations: Rate Limiting Nullifier: A spam-protection mechanism for anonymous environments](https://medium.com/privacy-scaling-explorations/rate-limiting-nullifier-a-spam-protection-mechanism-for-anonymous-environments-bbe4006a57d)

**Cloudflare Logging & Law Enforcement:**
- [Cloudflare Blog: What CloudFlare Logs](https://blog.cloudflare.com/what-cloudflare-logs/)
- [Cloudflare: Law enforcement](https://www.cloudflare.com/trust-hub/law-enforcement/)

**Cloudflare Workers Execution Model:**
- [Cloudflare: How Workers works](https://developers.cloudflare.com/workers/reference/how-workers-works/)
- [Cloudflare Blog: Workers Durable Objects Beta: A New Approach to Stateful Serverless](https://blog.cloudflare.com/introducing-workers-durable-objects/)

**Zero-Knowledge Proofs:**
- [Dock.io: Zero-Knowledge Proofs: A Beginner's Guide](https://www.dock.io/post/zero-knowledge-proofs)
- [1Kosmos: What Is a Zero-Knowledge Proof? How It Works](https://www.1kosmos.com/security-glossary/zero-knowledge-proof/)

**Capability-Based Security:**
- [IEEE Xplore: An anti-spam scheme using capability-based access control](https://ieeexplore.ieee.org/document/5355039)

---

## Appendix A: Implementation Checklist for Anonymous Upload (Beta)

### Phase 1: Server-side changes (2 days)

- [ ] Remove authentication requirement for POST `/inboxes/{inbox_id}/blobs`
- [ ] Add rate limiting by inbox ID (100 blobs/day per inbox)
- [ ] Add rate limiting by IP address (10 uploads/hour per IP to any inbox)
- [ ] Add blob size limit validation (10KB max per blob)
- [ ] Update database schema: `video_inbox.user_id` nullable (NULL for anonymous uploads)
- [ ] Update revocation endpoint: verify ownership via "any videos linked to this inbox" check (already implemented in `inbox.ts:329-341`)
- [ ] Add logging: `share_event=write, inbox_id=<uuid>` (without user_id)

### Phase 2: Client-side changes (1 day)

- [ ] Implement local contacts database: `{ contact_name: string, inbox_id: string, uploaded_video_ids: string[] }`
- [ ] Update share flow: record `(inbox_id, video_id)` pair in local database after successful upload
- [ ] Update re-wrapping flow: look up inbox ID from local database when contact requests re-wrapping
- [ ] Implement encrypted backup of contacts database (to recovery code-encrypted blob on server, same as library key)

### Phase 3: Testing (1-2 days)

- [ ] Unit tests: anonymous upload endpoint accepts unauthenticated requests
- [ ] Unit tests: rate limiting by inbox ID (verify 101st upload is rejected)
- [ ] Unit tests: rate limiting by IP address (verify 11th upload from same IP is rejected)
- [ ] Unit tests: blob size limit (verify 11KB upload is rejected)
- [ ] Integration test: full share flow (upload → contact downloads → verify video decrypts correctly)
- [ ] Integration test: revocation (sharer revokes inbox → verify uploads rejected → verify downloads rejected)
- [ ] Integration test: re-wrapping (contact loses device → sharer re-wraps → contact downloads with new key)
- [ ] Security test: verify `video_inbox.user_id` is NULL for anonymous uploads (check database after upload)
- [ ] Security test: verify logs do not contain user_id for anonymous uploads

### Phase 4: Documentation and deployment

- [ ] Update privacy policy: "Cloudflare logs IP addresses for 4 hours to 1 week. Law enforcement can subpoena Cloudflare directly."
- [ ] Update SECURITY.md: "Server cannot link sender identity to inbox ID at application layer. Network-level correlation possible via Cloudflare edge logs."
- [ ] Update ARCHITECTURE.md: document anonymous upload flow and privacy guarantees
- [ ] Pre-production checklist: verify IS_PRODUCTION=true (NEW-13 fix from backend audit)
- [ ] Deploy to staging
- [ ] QA testing: manual test of share flow, revocation, re-wrapping
- [ ] Deploy to production

---

**End of Report**
