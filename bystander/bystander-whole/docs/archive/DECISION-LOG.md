# Witness Decision Log

**Purpose:** Record all product, technical, and UX decisions with reasoning for future reference.

**Format:** Each decision includes context, options considered, choice made, and rationale.

---

## Decision Index

| ID | Decision | Date | Category |
|----|----------|------|----------|
| D1 | App-only viewing for beta | 2026-02-02 | Architecture |
| D2 | Visual identity direction | 2026-02-02 | UX/Brand |
| D3 | Recording primacy | 2026-02-02 | UX |
| D4 | Key recovery approach | 2026-02-02 | Security/Architecture |
| D5 | Backup detection and nudge | 2026-02-02 | UX/Security |
| D6 | Sharing model | 2026-02-02 | Product/UX |
| D8 | Emergency trigger mechanism | 2026-02-02 | UX |
| D9 | Notification frequency | 2026-02-02 | UX/Product |
| D10 | Location metadata default | 2026-02-02 | Privacy/UX |
| D11 | Permission timing | 2026-02-02 | UX |
| D13 | Delete protection | 2026-02-02 | Security/UX |
| D14 | Record-on-launch | 2026-02-02 | UX/Scope |
| D19 | Pending contacts retroactive access | 2026-02-02 | Product |
| D20 | Emergency alert delivery | 2026-02-02 | Product/Technical |
| D21 | Max trusted contacts (free tier) | 2026-02-02 | Business |
| D22 | Contacts re-sharing | 2026-02-02 | Product/Security |
| D23 | Backup verification test | 2026-02-02 | Security/UX |
| D29 | Email requirement | 2026-02-02 | Identity/Privacy |
| D31 | Abuse prevention approach | 2026-02-02 | Security/Abuse |

---

## D1: App-Only Viewing for Beta

**Date:** 2026-02-02
**Category:** Architecture
**Status:** Locked

### Context
Contacts who receive shared videos need a way to view them. Two main approaches: web viewer (browser-based) or require contacts to install the Witness app.

### Options Considered
| Option | Pros | Cons |
|--------|------|------|
| **Web viewer** | No download friction, works anywhere | Separate codebase, browser crypto complexity, more attack surface |
| **App-only** | One codebase, native crypto, simpler security | Requires contacts to install app |

### Decision
**App-only for beta.**

### Rationale
1. Simplifies architecture significantly — one codebase
2. Native crypto libraries are more reliable than browser WebCrypto
3. Filters for serious contacts who care enough to install
4. Our core users (immigrants, activists) are sharing with family who will install an app to help
5. Web viewer can be added post-launch if needed for journalists/lawyers

---

## D2: Visual Identity Direction

**Date:** 2026-02-02
**Category:** UX/Brand
**Status:** Locked

### Context
The app's visual tone affects trust, adoption, and emotional response during high-stress use.

### Options Considered
| Option | Feel | Risk |
|--------|------|------|
| **Serious/Professional** | "This is a legal tool" | May feel cold, intimidating |
| **Activist/Bold** | "Fight back, document everything" | May feel aggressive, alienate moderates |
| **Calm/Reassuring** | "You're protected, we've got this" | May undersell urgency |

### Decision
**Calm, premium, elegant with confident undertones.**

### Rationale
1. Trust is the core value proposition — calm builds trust
2. Users are already stressed; the app shouldn't add to anxiety
3. "Premium" signals quality and reliability
4. "Confident undertones" conveys the app will work when needed without being aggressive
5. Avoids political positioning that could limit adoption

---

## D3: Recording Primacy

**Date:** 2026-02-02
**Category:** UX
**Status:** Locked

### Context
Home screen design: should it be dominated by the record button, or show a dashboard with library access?

### Options Considered
| Option | Pros | Cons |
|--------|------|------|
| **Record button only** | Maximum clarity, fastest to record | Harder to find library |
| **Dashboard with library** | More features visible | Cluttered, slower to record |
| **Record dominant, small library link** | Balance of both | Slightly more complex |

### Decision
**Record button dominant, small library link below.**

### Rationale
1. Recording is the primary use case — optimize for it
2. In emergencies, users need to record NOW with zero thought
3. Library is secondary — users access it after the crisis
4. Small library link provides access without competing with record button
5. Matches principle: "Ready Before You Need It"

---

## D4: Key Recovery Approach

**Date:** 2026-02-02
**Category:** Security/Architecture
**Status:** Locked

### Context
E2E encryption means encryption keys are generated on-device. If device is lost, keys must be recovered somehow or videos are inaccessible (to the user — trusted contacts still have access).

### Options Considered
| Option | How it works | Pros | Cons |
|--------|--------------|------|------|
| **Password-derived keys** | Derive keys from account password | Simple | Password reset breaks recovery; doesn't work for E2E (keys are random, not derived) |
| **Separate recovery password** | Second password encrypts key backup | Password reset works | Two passwords to remember; users forget |
| **Recovery key (user saves)** | Random key user must save | User has full control | Users lose it (~70% failure rate) |
| **Platform keystore backup** | BEK in Android Keystore / iOS Keychain, auto-backed up by Google/Apple | Automatic, nothing to remember | Platform dependency |
| **Trusted contact escrow** | Contacts hold wrapped keys | No password needed, distributed trust | Requires contacts set up |

### Decision
**Platform-managed BEK (Backup Encryption Key) via Google/Apple Keystore. Trusted contact escrow deferred to post-MVP.**

### Rationale
1. Platform backup covers ~82% of users automatically with no action required
2. Separates concerns: account password for auth, platform BEK for key encryption
3. Password reset works without breaking key recovery
4. True E2E maintained — we never see the BEK
5. Users don't have to remember or save anything
6. Trusted contact escrow adds coverage but is complex — defer to post-MVP
7. For users without backup: their trusted contacts still have access to videos

### Verification
Will implement backup verification test on setup and each launch to confirm backup is actually working (not just enabled).

---

## D5: Backup Detection and Nudge

**Date:** 2026-02-02
**Category:** UX/Security
**Status:** Locked

### Context
If platform backup is disabled, users lose key recovery capability. How aggressively should we push them to enable it?

### Options Considered
| Option | Flow | Risk |
|--------|------|------|
| **Hard block** | Can't use app without backup | Users bounce, never adopt |
| **Hard nudge** | Modal warning, must acknowledge | Small friction |
| **Soft nudge** | Banner/badge, easy to ignore | Users ignore, lose data |

### Decision
**Hard nudge with backup verification:**
1. Detect backup status on setup
2. Run verification test (write/read test secret)
3. If backup not working: show modal requiring explicit acknowledgment
4. Clear messaging: "YOU won't be able to access recordings, but your TRUSTED CONTACTS will still have access"
5. Require checkbox: "I understand I won't be able to access my own recordings if I lose this phone"
6. Periodic re-verification and reminders

### Rationale
1. Can't prevent users from using the app — that defeats the purpose
2. But must ensure informed consent about the risk
3. Nuanced messaging: videos aren't "lost" if contacts have access
4. Verification test provides confidence, not just checking a setting
5. Periodic checks catch users who disable backup later

---

## D6: Sharing Model

**Date:** 2026-02-02
**Category:** Product/UX
**Status:** Locked

### Context
How do users share videos with trusted contacts? Two mental models: share specific videos after recording, or pre-authorize contacts to access everything.

### Options Considered
| Option | Model | Pros | Cons |
|--------|-------|------|------|
| **Post-sharing** | Record → select video → pick recipient | Granular control | Requires action during/after crisis |
| **Pre-sharing** | Set up contacts → they auto-get everything | No decisions during crisis | Less granular |

### Decision
**Pre-sharing: Trusted contacts get access to ALL recordings by default.**

### Rationale
1. Primary use case: "If something happens to me, my family needs access"
2. Users shouldn't make sharing decisions during emergencies
3. Aligns with principle: "Ready Before You Need It"
4. Matches how emergency contacts work in other contexts (medical, etc.)
5. One-off sharing (specific video to non-contact) is secondary path, available but not primary
6. Simpler mental model: "Set up your people, then forget about it"

---

## D8: Emergency Trigger Mechanism

**Date:** 2026-02-02
**Category:** UX
**Status:** Locked

### Context
Users need a way to alert trusted contacts during emergencies. Should this be combined with recording or separate?

### Options Considered
| Option | How it works | Pros | Cons |
|--------|--------------|------|------|
| **Always alert on record** | Every recording notifies contacts | Simple | Spam if user records often |
| **Separate emergency button** | Two buttons: Record and Emergency | Clear separation | More UI complexity, two decisions |
| **User configurable** | Settings toggle | Flexible | Confusing, users won't configure |
| **Hold duration** | Tap = record, long press = record + alert | Single button, two modes | Must learn the pattern |

### Decision
**Tap = record silently, 3-second hold = record + alert contacts.**

### Rationale
1. Single button serves both purposes — less UI clutter
2. Tap-to-record is the common case (doesn't spam contacts)
3. Hold-to-alert is deliberate action for true emergencies
4. 3 seconds is long enough to prevent accidents, short enough for emergencies
5. Familiar pattern (iOS emergency SOS, panic buttons)
6. Can also trigger alert during recording via on-screen button

---

## D9: Notification Frequency to Trusted Contacts

**Date:** 2026-02-02
**Category:** UX/Product
**Status:** Locked

### Context
With pre-sharing (D6), contacts have access to all recordings. But when should they be notified?

### Options Considered
| Option | When notified | Pros | Cons |
|--------|---------------|------|------|
| **Every recording** | Always | Never miss anything | Spam, notification fatigue |
| **Emergency only** | Only on emergency trigger | No spam | May miss important events |
| **Daily digest** | Summary once per day | Low noise | Delayed awareness |
| **User configurable** | Per-contact settings | Flexible | Complex |

### Decision
**Notify only on emergency trigger (D8 hold action). Contacts can check proactively anytime.**

### Rationale
1. Prevents notification spam — activist at protest might record 50 times
2. Emergency trigger is explicit "I need help" signal
3. Contacts can open app and check anytime (pre-sharing gives access)
4. Balances awareness vs. noise
5. Can add configurable options post-MVP if needed

---

## D10: Location Metadata Default

**Date:** 2026-02-02
**Category:** Privacy/UX
**Status:** Locked

### Context
Should location be embedded in video metadata by default? Location provides evidentiary value but is sensitive data.

### Options Considered
| Option | Default | Pros | Cons |
|--------|---------|------|------|
| **Off** | User must enable | Privacy-first | Loses evidentiary value |
| **On** | User can disable | Evidentiary value | Privacy concern |
| **Ask** | Prompt during onboarding | Informed choice | More friction |

### Decision
**ON by default.**

### Rationale
1. We can't see the location anyway — it's encrypted with the video
2. Provides significant evidentiary value (proves where incident occurred)
3. Helps family find user if detained ("last known location")
4. User can disable if they prefer
5. Privacy-conscious users will find the setting; most users benefit from default

---

## D11: Permission Request Timing

**Date:** 2026-02-02
**Category:** UX
**Status:** Locked

### Context
When should we request camera, microphone, and location permissions?

### Options Considered
| Option | When | Pros | Cons |
|--------|------|------|------|
| **All in onboarding** | During setup | Ready when needed | Wall of permissions |
| **When feature used** | First time recording | Contextual | Blocks recording in emergency |
| **Critical in onboarding, optional deferred** | Camera/mic upfront, location later | Balance | Two permission moments |

### Decision
**Camera + microphone in onboarding. Location also in onboarding (since default ON per D10).**

### Rationale
1. Can't wait until emergency to request camera permission
2. "Please allow camera access" dialog during crisis = failure
3. Principle: "Ready Before You Need It"
4. Better to front-load permissions during deliberate onboarding
5. Explain why each is needed to reduce rejection

---

## D13: Delete Protection

**Date:** 2026-02-02
**Category:** Security/UX
**Status:** Locked

### Context
How do we prevent coerced deletion? An attacker with physical access might force user to delete videos.

### Options Considered
| Option | Mechanism | Pros | Cons |
|--------|-----------|------|------|
| **PIN** | Separate PIN for delete | Extra layer | Another thing to remember |
| **Account password** | Require password, no biometric bypass | Strong, already known | Slower to delete |
| **Password + delay** | Password plus waiting period | Time to reconsider | Complex UX |

### Decision
**Account password required for deletion, no biometric bypass.**

### Rationale
1. Biometrics can be coerced (force finger on sensor, face in front of camera)
2. Password requires knowledge, not just physical access
3. User already knows their password — no new thing to remember
4. Deletion is rare operation — friction is acceptable
5. Attacker would need to extract password, not just physical control

---

## D14: Record-on-Launch Feature

**Date:** 2026-02-02
**Category:** UX/Scope
**Status:** Locked (MVP)

### Context
Should we offer a way to start recording immediately on app launch (widget, shortcut)?

### Decision
**Yes, MVP.**

### Rationale
1. Critical for emergency use case — fastest possible path to recording
2. Competitor apps (Cop Watch) offer this
3. Widget/shortcut reduces taps from 2 to 1
4. Aligns with principle: "Ready Before You Need It"
5. Implementation is relatively simple (widget + intent handling)

---

## D19: Pending Contacts Retroactive Access

**Date:** 2026-02-02
**Category:** Product
**Status:** Locked

### Context
If user adds a trusted contact but contact hasn't accepted the invite yet, what happens to recordings made in the meantime?

### Decision
**Yes, pending contacts get retroactive access when they accept.**

### Rationale
1. Aligns with pre-sharing model — contacts get "everything"
2. User's intent when adding contact is "I want them to have access"
3. Waiting period shouldn't create a gap in protection
4. Technically: wrap existing video keys for new contact when they accept

---

## D20: Emergency Alert Delivery

**Date:** 2026-02-02
**Category:** Product/Technical
**Status:** Locked

### Context
When user triggers emergency alert, how do we notify contacts?

### Options Considered
| Option | Channel | Pros | Cons |
|--------|---------|------|------|
| **App only** | Push notification | Simple | Contact might not see immediately |
| **App + SMS** | Push + text message | Redundant, SMS is loud | SMS cost, complexity |
| **App + SMS + Email** | All channels | Maximum reach | Overkill, email too slow |

### Decision
**App push notification + SMS fallback.**

### Rationale
1. Push notification is primary — fast, free
2. SMS is backup for when contact doesn't have app open
3. SMS is culturally "urgent" — people check texts
4. Email is too slow for emergencies
5. SMS cost is acceptable for emergency-only use

---

## D21: Max Trusted Contacts (Free Tier)

**Date:** 2026-02-02
**Category:** Business
**Status:** Locked

### Decision
**3 trusted contacts on free tier.**

### Rationale
1. Covers typical use case: 1-2 family members + lawyer
2. Low enough to create upgrade path
3. High enough that free tier is genuinely useful
4. Matches competitor patterns

---

## D22: Contacts Re-Sharing

**Date:** 2026-02-02
**Category:** Product/Security
**Status:** Locked

### Context
Can a trusted contact share videos they received with someone else?

### Decision
**No, contacts cannot re-share.**

### Rationale
1. User controls distribution — only they decide who sees
2. Prevents unintended spread of sensitive footage
3. Contact can ask user to add another person if needed
4. Reduces attack surface (compromised contact can't spread access)
5. Can revisit post-MVP if users request it

---

## Technical Decisions (Non-Product)

### T1: Password Hashing — PBKDF2 vs Argon2id

**Date:** 2026-02-02
**Decision:** PBKDF2-SHA256 with 100,000 iterations

**Rationale:** Argon2id WASM has compatibility issues in Cloudflare Workers (CPU timeouts, WASI requirements). PBKDF2 is OWASP-acceptable with sufficient iterations. Hash format is versioned for future Argon2id upgrade.

### T2: Backend Framework — Hono

**Date:** 2026-02-02
**Decision:** Hono

**Rationale:** Lightweight, Workers-native, built-in JWT support, good TypeScript support.

### T3: Session Strategy — JWT + D1 Refresh Tokens

**Date:** 2026-02-02
**Decision:** Stateless JWT access tokens (15 min) + D1 refresh tokens (7 days)

**Rationale:** JWTs are stateless (no DB lookup per request, low latency for uploads). Refresh tokens in D1 enable revocation for logout.

---

## D23: Backup Verification Test

**Date:** 2026-02-02
**Category:** Security/UX
**Status:** Locked (MVP)

### Context
Platform backup being "enabled" doesn't guarantee it's working. We need to verify with confidence before telling users they're protected.

### Decision
**Run active verification test on setup and periodically.**

### Implementation
```
On Setup:
1. Generate test secret: "witness_backup_test_<random>"
2. Store in Keystore/Keychain with backup=true
3. Read back immediately (verify local storage works)
4. Trigger backup sync
5. If all pass → "Backup verified ✓"
6. If any fail → specific error, require acknowledgment

On Every Launch:
1. Read test secret from Keystore
2. If present → backup likely intact
3. If missing on returning user → warn "Backup may not be working"

On Reinstall/New Device:
1. User logs in
2. Check for test secret
3. If present → restore worked
4. If missing → warn clearly, require acknowledgment

Optional User-Triggered Verification:
1. User taps "Verify Backup" in settings
2. Trigger backup sync
3. Uninstall/reinstall simulation (or guide user)
4. Report result
```

### Rationale
1. "Trust but verify" — checking a setting isn't enough
2. Catches silent backup failures before they matter
3. Gives us confidence to say "Your backup is working"
4. Uninstall/reinstall tests the actual restore path without second device
5. Periodic checks catch users who disable backup later

---

## D12: Account Purpose / Anonymity Architecture

**Date:** 2026-02-02
**Category:** Security/Architecture
**Status:** Locked

### Context
the team asked: "What is the real use case for account? Spam prevention?" and "What is our path to actual anonymity?"

Analysis revealed:
- Apple/Google already know who downloaded the app (via app store)
- Email tied to account is marginally worse than what platforms already have
- **The sensitive data is the social graph** — who shares with whom

### Threat Model
If Witness is subpoenaed, what's the damage?

| Data | Sensitivity | Why |
|------|-------------|-----|
| Email → account | Low | Apple/Google already know |
| Upload timestamps | Low | Not that damaging alone |
| Video content | High | E2E encryption protects |
| **Social graph** | **HIGH** | "Alice shares with Bob, Carol, Dave" enables network mapping |

### Decision
**Pseudonymous accounts (email required) + Anonymous inboxes for sharing.**

- Account with email: Required (for quotas, recovery, abuse prevention)
- Burner email: OK, we don't verify
- Social graph: **Anonymous** — we don't know who shares with whom

### Rationale
1. Email doesn't add meaningful risk beyond app store knowledge
2. Social graph is the dangerous metadata (NSA metadata collection lesson)
3. Anonymous inboxes protect the graph while keeping accounts for core features
4. No "one-way doors" — building this from the start

---

## D24: Anonymous Inbox Architecture

**Date:** 2026-02-02
**Category:** Security/Architecture
**Status:** Locked

### Context
How do we implement sharing without knowing the social graph?

### Architecture

```
Server stores:
  users: user_id, email, storage_used (we know who has accounts)
  videos: video_id, user_id, encrypted_blob (we know who uploaded)
  inboxes: inbox_id (random), push_token (we DON'T know who owns this)
  video_inbox: video_id, inbox_id (we know video X went to inbox Y)

Server does NOT store:
  user → contact relationships
  contact names, emails, or phone numbers
  who owns which inbox
```

### Flow

**Creating a share:**
1. Alice taps "Add trusted contact"
2. App generates random inbox_id + encryption key locally
3. App stores locally: "Bob" → inbox_id, key
4. App sends to server: just inbox_id (no name, no contact info)
5. App creates invite link with inbox_id + key in URL fragment
6. Alice sends via share sheet (iMessage, Signal, etc.)
7. **We never see Bob's contact info**

**Receiving:**
1. Bob taps invite link
2. App extracts inbox_id + key from URL fragment (never sent to server)
3. App registers push token for inbox_id
4. Server stores: inbox_id → push_token
5. **We don't know inbox belongs to "Bob"**

### What Subpoena Reveals

| Data | Current Design | Anonymous Inbox Design |
|------|----------------|------------------------|
| Alice has account | Yes | Yes |
| Alice uploaded 5 videos | Yes | Yes |
| Alice shared with Bob, Carol | **Yes** | **No** |
| Videos shared to inbox X, Y | N/A | Yes (but who owns X, Y unknown) |

### Rationale
1. Protects against network mapping via subpoena
2. We genuinely don't have the social graph
3. Same UX for users — they see "Bob, Carol, Dave" locally
4. Technical complexity is manageable

---

## D25: Invite Delivery Mechanism

**Date:** 2026-02-02
**Category:** Security/UX
**Status:** Locked

### Context
How does the invite link get from Alice to Bob?

### Options
| Option | How | We See Recipient? |
|--------|-----|-------------------|
| **Witness sends email/SMS** | We send to bob@email.com | **Yes** (defeats anonymity) |
| **User sends via share sheet** | Alice picks iMessage/Signal/etc | **No** |

### Decision
**User sends via OS share sheet. We never see recipient.**

### Flow
```
1. Alice taps "Add trusted contact"
2. App generates invite link
3. App opens native share sheet
4. Alice picks: iMessage, Signal, WhatsApp, email, etc.
5. Message goes directly from Alice's phone
6. We never see Bob's contact info
```

### Rationale
1. If we send the invite, we know the recipient — anonymity defeated
2. Share sheet is standard mobile pattern
3. User controls the channel (can use encrypted messaging)
4. Link contains inbox_id + key in URL fragment (not sent to server)

---

## D26: One Inbox Per Contact

**Date:** 2026-02-02
**Category:** Architecture
**Status:** Locked

### Context
Should Alice be able to add multiple people to the same inbox, or one inbox per contact?

### Decision
**One inbox per contact for granular access control.**

### Rationale
1. Alice can remove Bob without affecting Carol
2. Simpler mental model
3. Groups add complexity — defer to post-MVP
4. Each contact relationship is independent

---

## D27: Download Tracking Per Inbox

**Date:** 2026-02-02
**Category:** Product/Privacy
**Status:** Locked

### Context
Can Alice know if Bob has downloaded a video?

### Decision
**Yes, track downloads per inbox (not per person).**

### Implementation
```
Bob's app: GET /inbox/7f3a9c.../video/abc123
Server logs: inbox_id, video_id, fetched_at
We know: "inbox 7f3a9c... fetched video abc123"
We DON'T know: "Bob downloaded video abc123"
```

Alice's app maps locally: inbox 7f3a9c... = "Bob"
Alice sees: "Bob: 2 of 5 videos downloaded"

### Rationale
1. Useful for Alice to know what's been accessed
2. Informs "remove" decision (what can actually be revoked)
3. We still don't know who owns the inbox
4. Acceptable metadata tradeoff

---

## D28: Contact List Recovery

**Date:** 2026-02-02
**Category:** Security/UX
**Status:** Locked

### Context
If contact mapping is stored only on Alice's phone, what happens when she loses her phone?

### Problem
- Platform keystore backup restores encryption keys
- Videos downloadable from server
- But contact list (name → inbox_id → key mapping) is local only
- Alice would lose all contact relationships

### Decision
**Encrypted backup of contact list to server.**

### Implementation
```
Alice adds contact:
  1. Contact list updated locally
  2. App encrypts contact list with Alice's encryption key
  3. App uploads encrypted blob to server

Server stores:
  user_id: alice_123
  contacts_blob: <encrypted, we can't read>

Alice recovers:
  1. Logs in, recovers encryption key
  2. Downloads contacts_blob
  3. Decrypts locally
  4. Contact list restored
```

### What Server Sees
- Alice has a contacts_blob (opaque bytes)
- Approximate size (implies rough number of contacts)
- **NOT:** contact names, phone numbers, inbox mappings

### Rationale
1. Recovery without this is painful — re-add everyone manually
2. Encrypted blob maintains privacy
3. We can store it but can't read it
4. Same pattern as encrypted video storage

---

## D29: Email Requirement

**Date:** 2026-02-02
**Category:** Identity/Privacy
**Status:** Locked

### Context
Explored email-free (keypair-only) identity. Research showed platform backup is unreliable (10-20% failure rate for key recovery). Email doesn't solve key recovery, but decision is to launch with email for simplicity.

### Decision
**Launch with email required. No-email option can be added later.**

### What Email Is Used For
1. Account identifier (login)
2. Password reset
3. Critical security notifications (breach, account compromise)

### What Email Is NOT Used For
- Key recovery (email can't recover encryption keys)
- Marketing (unless user opts in)
- Sharing with third parties

### Privacy Stance (Must Communicate Clearly)

**What we store:**
- Email address (encrypted at rest)
- Account metadata (storage used, created date)
- Video metadata (upload times, sizes — not content)
- Anonymous inbox IDs (no link to recipient identity)

**What we can be compelled to reveal under subpoena:**
- User has a Witness account
- Email address associated with account
- When videos were uploaded (timestamps)
- How much storage used
- That videos were shared to inbox IDs (but not who owns those inboxes)

**What we CANNOT reveal (even under subpoena):**
- Video content (E2E encrypted, we don't have keys)
- Who user's trusted contacts are (anonymous inboxes)
- Location data (encrypted with video)
- What's in the videos

### Rationale
1. Simpler for MVP — one auth path
2. Users understand email signup
3. No-email can be added as "privacy mode" later
4. Email doesn't create one-way door — can make optional later
5. Recovery passphrase still needed regardless (email doesn't solve key recovery)

### Future Option
Post-MVP: Add "Anonymous Mode" where users can skip email, accept no password reset, use recovery passphrase only.

---

## D31: Abuse Prevention Approach

**Date:** 2026-02-02
**Category:** Security/Abuse
**Status:** Locked

### Context
Need to prevent spam accounts, storage abuse, and coordinated attacks without requiring invasive identity verification that harms our privacy-focused users.

### Options Considered

| Option | Privacy Impact | Cost | Friction | Bypass Risk |
|--------|----------------|------|----------|-------------|
| **Device Attestation** | Low (no PII) | Free | Invisible | Low (Google hardened May 2025) |
| **Phone Number** | High (tracks users) | $0.06/signup | Medium | Medium (phone farms) |
| **Email Only** | Medium | ~Free | Low | High (disposable emails) |
| **CAPTCHA** | Low | Free | High (stress) | High (AI bypasses 99.8%) |

### Decision
**Primary: Device attestation. Fallback: Email verification.**

Implementation:
- iOS: Require App Attest
- Android: Require Play Integrity (MEETS_DEVICE_INTEGRITY)
- Fallback for rooted/custom ROM (~1-3% of users): Email verification
- Rate limiting: 5 signups per IP per day
- Storage caps: Already limited per tier

### Rationale

1. **Privacy-preserving** — No PII collected for 97%+ of users
2. **Invisible friction** — Users don't see attestation happening
3. **Effective against economic attacks** — Spam farms need many devices, attestation makes this expensive
4. **Our users matter** — Immigrants fear phone tracking; activists use privacy tools; device attestation doesn't expose them
5. **Reversible** — Can tighten later if needed

### What This Protects Against
- Spam account creation (requires real device per account)
- Storage abuse at scale (can't create thousands of fake accounts)
- Automated attacks (bots fail attestation)

### What This Does NOT Protect Against
- Determined individual with real device (acceptable — they're limited by storage caps)
- State actors with device farms (not our threat model for MVP)

### Threat Model Note
Our primary threats are **economic** (spam, storage abuse), not sophisticated adversaries. Device attestation provides sufficient friction for economic attacks while preserving user privacy.

### Research Reference
Full analysis: `research/anti-abuse-mechanisms.md`

---

## D4 (Revised): Key Recovery Architecture

**Date:** 2026-02-02 (revised from earlier)
**Category:** Security/Architecture
**Status:** Locked

### Context
Original D4 relied on platform keystore backup. Research showed this is unreliable:
- iOS Secure Enclave keys cannot transfer to new devices
- Android backup has silent failure modes
- 10-20% of users would lose access

### Revised Decision
**Multi-layer recovery:**

1. **Primary: Recovery passphrase** — 12+ word user-generated phrase, tested during onboarding
2. **Secondary: Trusted contact escrow** — Move to MVP (not post-MVP)
3. **Tertiary: Platform backup** — Best-effort convenience, not relied upon

### What's Recoverable
- With recovery passphrase: Full key recovery on any device
- With trusted contact: Full key recovery if contacts approve
- With platform backup only: May work, may not (~80% success)
- Without any of above: User loses access; trusted contacts still have videos

### Messaging to Users
"Write down your recovery phrase. If you lose your phone AND your recovery phrase, you cannot access your videos — but your trusted contacts still can."

---

## Deferred Decisions

| ID | Decision | Deferred To | Reason |
|----|----------|-------------|--------|
| — | No-email "Anonymous Mode" | Post-MVP | Launch with email, add privacy option later |
| — | Web viewer for contacts | Post-launch | App-only is simpler; web viewer if journalists/lawyers need it |
| — | Contact removal key regeneration | Post-MVP | Revoke-only is simpler; contact already has downloaded videos |
| D15 | Share link expiration | Post-MVP | Default to 7 days, add options later |
| D17 | Thumbnail generation | Post-MVP | Generate on-device only, placeholder for now |
| D18 | Screen lock during recording | Default | Prevent lock during recording (simpler) |

---

*Last updated: 2026-02-02*
