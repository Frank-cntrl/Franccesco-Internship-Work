# [SUPERSEDED] Technical Decisions Log

**Last updated**: 2026-01-29
**Status**: SUPERSEDED — See `docs/specs/architecture-overview.md` for the canonical architecture reference. Valid prior decisions from this doc are included in Section 12 of the new spec.

> **Purpose:** This document tracks technical decisions made during prototyping. These are **not final** - they're hypotheses to test. The goal is cheap validation, not production architecture.

---

## At-a-Glance Summary

| Decision | Confidence | Needs |
|----------|------------|-------|
| **Video: HEVC codec** | Reasonable default | Could revisit if web sharing critical |
| **Video: 1 second chunks** | Hypothesis | Real-world upload testing |
| **Video: CBR bitrate-first** | Reasonable default | Encoder behavior validation |
| **Video: Audio-up fallback ladder** | Hypothesis (speculative) | Bandwidth research, user input, prototyping |
| **Video: Single encode** | Reasonable default | Device testing for dual encode |
| **Video: Signing** | Deferred | Revisit after core works |
| **Video: Native playback** | Reasonable default | Consequence of HEVC |
| **Alert: Phone-native SMS** | Solid (strategic) | Adoption over security for v1 |
| **Alert: iMessage/SMS channel** | Solid | May need WhatsApp later |
| **Alert: Keychain PIN** | Solid | Standard pattern |
| **Alert: WORD-1234 passcode** | Reasonable default | User testing |
| **Alert: 3/day rate limit** | Reasonable default | Usage feedback |
| **Alert: Contact protection** | Accepted risk | Fine for family; revisit for networks |
| **Docs: Keychain + CryptoKit** | Solid | Standard pattern |
| **Infra: Cloudflare R2** | Solid | Well-researched |
| **Infra: Workers + D1** | Solid | Well-researched |

---

## Decision Confidence Levels

| Level | Meaning | Next Step |
|-------|---------|-----------|
| **SOLID** | Well-understood, low risk, standard pattern | Implement |
| **REASONABLE DEFAULT** | Makes sense but could change with new info | Implement, stay open |
| **HYPOTHESIS** | Plausible guess, needs real-world validation | Test and measure |
| **DEFERRED** | Explicitly skipping for now | Revisit later |
| **OPEN** | Still needs research/decision | Research first |

---

## Video Prototype Decisions

### Codec: HEVC (H.265)

**Confidence:** REASONABLE DEFAULT

**Decision:** Use HEVC for video encoding in prototype.

**Rationale:**
- 30-40% smaller than H.264 at same quality
- Critical for bandwidth-constrained upload scenarios
- Native hardware encoding on iPhone 7+ (2016+) and Android flagships 2016+

**Tradeoffs:**
- No browser playback (Chrome/Firefox don't support due to patents)
- Requires native app viewers
- Older devices can't encode (acceptable - 8+ year old phones)

**Could change if:** Real-world testing shows web sharing is critical, or target users have older devices.

**Alternatives considered:**
- H.264: More compatible but 30-40% larger files
- AV1: Best compression but limited hardware encode support

---

### Chunk Duration: 1 Second

**Confidence:** HYPOTHESIS

**Decision:** 1 second chunks (down from 5-10 seconds in original spec).

**Rationale:**
- Reduces worst-case data loss on seizure to ~1 second
- Still reasonable keyframe overhead (~10-15%)
- Balances upload reliability with chunk overhead

**Rejected approach:**
- 500ms: Doubles keyframe overhead (~25-30%), not worth the tradeoff
- 5-10 seconds: Too much data at risk if phone seized mid-chunk

**Needs validation:**
- Can we reliably upload 1-second chunks on real LTE networks?
- What's the actual keyframe overhead at different chunk sizes?
- Does 1 second cause issues with encoder flush/buffer behavior?

**Could change if:** Testing shows 1 second is too aggressive for network conditions, or keyframe overhead is higher than expected.

---

### Bitrate Strategy: CBR, Bitrate-First

**Confidence:** REASONABLE DEFAULT

**Decision:** Use Constant Bitrate (CBR) encoding with a target bitrate. Let the encoder choose resolution/quality to hit the target.

**Rationale:**
- Predictable chunk sizes for upload planning
- Consistent bandwidth usage
- Encoder optimizes quality within constraint

**How it works:**
1. Set target bitrate (e.g., 500 Kbps)
2. Encoder adjusts resolution/quality to hit target
3. Chunk size = bitrate × duration (predictable)

**Example:** 500 Kbps target × 1 second = ~62 KB chunks

**Needs validation:** Does iOS/Android hardware encoder actually behave this way? Some encoders are VBR-only or have CBR quirks.

---

### Quality Ladder: Audio-Up Fallback

**Confidence:** HYPOTHESIS (speculative)

**Decision:** When bandwidth is constrained, prioritize audio over video quality. Fall back through tiers from 1080p down to audio-only.

**Proposed ladder (HEVC, 1 second chunks):**

| Tier | Content | ~Bitrate | ~Chunk Size |
|------|---------|----------|-------------|
| 7 | Audio + 1080p | 6 Mbps | 750 KB |
| 6 | Audio + 720p | 2.4 Mbps | 300 KB |
| 5 | Audio + 480p | 800 Kbps | 100 KB |
| 4 | Audio + 360p | 320 Kbps | 40 KB |
| 3 | Audio + 240p | 160 Kbps | 20 KB |
| 2 | Audio only 64k | 64 Kbps | 8 KB |
| 1 | Audio only 32k | 32 Kbps | 4 KB |

**Why audio first (assumption):** Audio captures words spoken (rights assertions, threats). Even without video, audio is valuable evidence.

**This is speculative. We don't know:**
- What bandwidth conditions actually occur during encounters
- Whether 7 tiers is right or if 3-4 would suffice
- Whether users would prefer "best effort quality" vs "guaranteed upload"
- If the specific bitrate numbers are realistic for each resolution
- Whether switching tiers mid-recording causes artifacts

**Needs validation:**
1. Measure real-world LTE conditions during stress scenarios
2. Test what quality is usable at each bitrate
3. Talk to users about quality vs reliability tradeoff
4. Prototype and observe actual encoder output at each tier

**Could be completely wrong:** Maybe fixed quality with retry is better than adaptive. Maybe 2 tiers (high/low) is enough. This ladder is a starting hypothesis, not a spec.

---

### Encoding Strategy: Single Encode

**Confidence:** REASONABLE DEFAULT (for prototype)

**Decision:** For prototype, use single encode stream (not dual local+upload).

**Rationale:**
- iOS limitation: `AVCaptureMovieFileOutput` can't run simultaneously with `AVCaptureVideoDataOutput`
- Android: Camera2 supports up to 3 surfaces but hardware encoder limits apply
- Single encode is simpler to validate network behavior

**Production consideration:** May need dual encode (1080p local, adaptive-quality upload) but requires testing on actual devices.

**Needs validation:**
- Is single encode quality sufficient for evidence purposes?
- What are actual hardware encoder limits on target devices?
- Does iOS have workarounds we haven't found?

---

### Video Signing: Implemented (Outer) + Planned (Inner)

**Confidence:** SOLID (outer), APPROVED (inner — see decisions-2026-02-06.md)

**Current state:** Ed25519 signing implemented on the encrypted layer (outer). Each chunk's encrypted hash is signed and verified by the server on upload.

**Approved design (Task #100):** Add plaintext signing (inner). Two signatures per chunk:
- **Outer:** Sign encrypted hash → server verifies on upload (proves origin, tamper detection in transit)
- **Inner:** Sign plaintext hash → stored in provenance → proves content authenticity for evidence/export

Plus plaintext hash chain: each chunk's provenance includes previous chunk's plaintext hash (proves ordering/continuity).

**Hardware attestation (Tasks #104-106):** Pre-MVP. Current key is app-generated. For court-admissible claims, need Keystore-backed key + Android Key Attestation + Play Integrity.

**See:** `decisions-2026-02-06.md` Decisions 5 and 6.

---

### Playback: Native Apps Only

**Confidence:** REASONABLE DEFAULT (consequence of HEVC choice)

**Decision:** HEVC playback via native apps only. No web viewer in prototype.

**Supported playback:**
- iOS: AVPlayer (native HEVC support)
- Android: ExoPlayer (native HEVC support)

**Not supported:**
- Chrome/Firefox: HEVC patent issues, would require transcoding
- Safari: HEVC supported but requires macOS/iOS

**Production consideration:** May need server-side transcoding to H.264 for web sharing.

---

## Alert App Decisions

### Messaging Architecture: Phone-Native

**Confidence:** SOLID (strategic decision)

**Decision:** Use phone-native SMS via `MFMessageComposeViewController`, not server-sent messaging.

**Two options evaluated:**

| Approach | How It Works | Contact Protection |
|----------|--------------|-------------------|
| Phone-native SMS | App opens Messages, user taps Send | None - visible in Messages + carrier |
| Server-sent | Button → server → SMS/calls | Medium - requires subpoena |

**We chose phone-native because:**
1. **Speed to market** - No infrastructure needed, ship in days not weeks
2. **Zero contact friction** - Contacts don't need our app
3. **Adoption over security** - News cycle is now; ReadyNow/ALMA already capturing market
4. **Acceptable risk** - For family contacts, relationship already obvious

**What we're NOT protecting:**
- Contact phone numbers (visible in Messages app if phone seized)
- Carrier records (show who was texted)

**Why this is acceptable for MVP:**
- First user is mother-in-law alerting spouse, daughter, son-in-law
- Family relationship already known to anyone who looks
- Contact protection has marginal value when contacts are family
- Even with protection, follow-up calls would expose contacts anyway

**iOS limitation:** Cannot delete messages from Messages app. Sandboxing prevents any third-party app from accessing or modifying Messages data. Once sent, the message stays forever.

**When to revisit:** If expanding to activist/organizer networks where contact list is sensitive, would need server-sent approach. Video infrastructure could provide this later.

---

### Messaging Channel: iMessage

**Confidence:** SOLID (for first user)

**Decision:** Use iMessage/SMS via `MFMessageComposeViewController`.

**Rationale:**
- First user (mother-in-law) uses iMessage and Messenger
- No OAuth complexity (original spec used Gmail)
- Works for 95%+ of US iPhone users
- Falls back to SMS automatically

**iOS constraint:** User must tap Send (can't be automated). App pre-fills everything.

**May need to expand:** If we reach users who primarily use WhatsApp (common in Latino communities), we'd need to add that channel. For now, iMessage is right for the first user.

---

### PIN Storage: Keychain

**Confidence:** SOLID (standard pattern)

**Decision:** Store PIN hash + salt in iOS Keychain using Valet or KeychainAccess library.

**Implementation:**
- 4-6 digit PIN
- SHA-256 hash with random salt
- Lockout after 5 failed attempts (5 min cooldown)

**Why Keychain:**
- Hardware-backed security on devices with Secure Enclave
- Survives app reinstall (if using appropriate accessibility level)
- Standard iOS security pattern

---

### Passcode Format: WORD-1234

**Confidence:** REASONABLE DEFAULT

**Decision:** Generate passcodes as `WORD-1234` (random word + hyphen + 4 random digits).

**Rationale:**
- Easy to read/speak over phone for verification
- Unpredictable (word from 500-word list × 10000 numbers = 5M combinations)
- Recipients can verify "I'm Okay" is real, not coerced

**Could change if:** User testing shows different format is easier to communicate under stress.

---

### Rate Limiting: 3 Alerts per 24 Hours

**Confidence:** REASONABLE DEFAULT

**Decision:** Maximum 3 alerts per rolling 24-hour window.

**Rationale:**
- Prevents accidental spam
- Prevents abuse if device is compromised
- 3 is enough for real emergencies
- Can be overridden by entering PIN (future consideration)

**Could change if:** Real usage shows 3 is too restrictive (unlikely) or too permissive.

---

## Doc Storage Decisions

### Encryption: Keychain + CryptoKit

**Confidence:** SOLID (standard pattern)

**Decision:** Use iOS Keychain for keys and CryptoKit for encryption of stored documents.

**Approach:**
- Generate encryption key, store in Keychain
- Encrypt document photos with AES-256-GCM
- Store encrypted blobs in app's data directory
- Decrypt on demand when user authenticates with PIN

---

## Infrastructure Decisions

### Cloud Storage: Cloudflare R2

**Confidence:** SOLID (well-researched)

**Decision:** Use Cloudflare R2 for encrypted blob storage.

**Rationale:**
- Free egress (critical for video)
- $0.015/GB/month storage
- S3-compatible API
- Global edge network

---

### Backend: Cloudflare Workers + D1

**Confidence:** SOLID (well-researched)

**Decision:** Serverless backend on Cloudflare Workers with D1 for metadata.

**Rationale:**
- No server management
- Pay-per-use (cheap at low scale)
- Global edge execution
- D1 is SQLite-based (simple, familiar)

---

## Open Decisions

### Dual Encoding Feasibility

**Status:** OPEN

**Question:** Can we run dual encode (high quality local + adaptive quality upload) on real devices?

**Constraints:**
- iOS: Documented limitation with AVFoundation
- Android: Camera2 supports 3 surfaces but encoder limits unknown
- May require testing on iPhone 12+ and Samsung S21+

**Next step:** Test on actual devices when hardware available.

---

### LTE Upload Reliability

**Status:** OPEN

**Question:** What upload speeds can we expect on real LTE networks during stress scenarios?

**Research needed:**
- Average LTE upload speeds in urban US
- Variability during high-traffic events (protests)
- Network reliability during police encounters

**Next step:** Research existing studies, then test on real devices.

---

### Xcode Development Environment

**Status:** OPEN

**Situation:** User's MacBook Pro (2016, macOS 12.7.6) can't run modern Xcode.

**Options:**
1. Xcode 14.2 (works on Monterey 12.7.6, supports iOS 16 SDK)
2. Android development on Samsung S9 (sidestep iOS)
3. Acquire newer Mac

**Current plan:** Try Xcode 14.2, test video prototype on S9.

---

## Decisions Explicitly Rejected

| Rejected Option | Why | What We're Doing Instead |
|-----------------|-----|-------------------------|
| H.264 codec | 30-40% larger files | HEVC |
| 500ms chunks | Too much keyframe overhead | 1 second chunks |
| Gmail OAuth for alerts | Too complex for emergency use | iMessage |
| Web-based HEVC playback | Patent issues, no browser support | Native apps |
| VBR encoding | Unpredictable chunk sizes | CBR |
| Anonymous share links | Breaks E2E model | Registered recipients only |

---

## Next Steps

### Immediate (Today/Tomorrow)

1. [ ] Monitor Reddit responses (r/antifascistsofreddit, r/Ask_Lawyers)
2. [ ] Follow up on org outreach (Indivisible, Whipple Building)
3. [ ] Post to r/EyesOnIce (drafted, ready)
4. [ ] Download Xcode 14.2 (in progress)

### When Xcode Ready

1. [ ] Create Alert app project structure
2. [ ] Implement data models (Contact, UserSettings, ActiveAlert)
3. [ ] Build HomeView with "Send Alert" button
4. [ ] Test MFMessageComposeViewController flow

### Video Prototype (After Alert)

1. [ ] Test HEVC encoding on Samsung S9
2. [ ] Validate 1-second chunk upload on LTE
3. [ ] Measure real-world encoder performance
4. [ ] Test fallback ladder behavior

### Validation Dependencies

| Build Step | Blocked By |
|------------|------------|
| Alert app | Xcode download |
| Video prototype (Android) | S9 setup |
| Video prototype (iOS) | Xcode + test device |
| Production architecture | Validation results |

---

## Change Log

| Date | Change |
|------|--------|
| 2026-01-29 | Initial document created |
| 2026-01-29 | Decided HEVC, 1s chunks, CBR, audio-up fallback |
| 2026-01-29 | Decided iMessage for alerts, Keychain for PIN |
| 2026-01-29 | Deferred signing, dual encoding for prototype |
| 2026-02-06 | Updated signing from DEFERRED to IMPLEMENTED+PLANNED (dual signing architecture approved) |
