# UX Design Feedback Synthesis

**Date:** 2026-02-02
**Source:** `docs/ux-research/01-full-ux-design.md` with inline comments from the team
**Prepared by:** TPM (Staff Technical Program Manager)

---

## Executive Summary

the team's feedback reveals **one critical architectural misalignment** and **multiple clarification needs** across UX, Engineering, and Security. The most significant finding: the UX doc treats sharing as a **post-recording action**, while the team's mental model is **pre-configured access** where trusted contacts automatically receive access to all videos by default.

**Total feedback items:** 54
**Critical misalignments:** 1
**Decisions needed from the team:** 12
**UX Designer actions:** 18
**Engineering questions:** 11
**Security/Architecture questions:** 8
**Deferred items:** 5

---

## 1. Critical Misalignments

### M1: Pre-Sharing vs Post-Sharing Model (CRITICAL)

**Location:** Lines 93-94, 1227, 1469

**UX Doc assumption:** Users share specific videos with specific people after recording. The share flow is a deliberate post-recording action.

**the team's intent:** Trusted contacts should have automatic access to ALL videos by default. The primary use case is "if I can't access my account, my trusted contacts already have access." Sharing a specific video is secondary.

**the team's exact words:**
> "it needs to be explicit but the user should be able to share all or share a specific, because without the share all, how will it be safely in someones hands. That should be the default path -> your sharing this with people who will use it if you can't. Sharing specific one offs is a secondary thing."

> "we have a misalignment on shares ahead of the time vs shares after the fact. This seems focused on shares after the fact. Let's focus Alpha/Beta/MVP on shares before the fact."

**Impact:** This fundamentally changes:
- Trusted contact setup flow (they get automatic access, not just alerts)
- The share flow (becomes "grant access to specific video" rather than "share")
- Notification model (when do contacts get notified vs when do they have passive access?)
- The entire recipient experience (always-on access vs invitation-based)

**Recommendation:** Restructure sharing into three tiers:
1. **Emergency Contacts** (MVP): Pre-authorized access to ALL videos, notified on emergency trigger
2. **Sharing Groups** (Post-MVP): Configurable access (e.g., place/time based)
3. **One-off Shares** (Post-MVP): Manual share of specific video after recording

**DECISION NEEDED (D8):** Confirm this three-tier model or provide alternative structure.

---

## 2. Decisions Needed from the team

### Priority 1: Blocks Core Architecture

#### D8: Sharing Model - Pre-authorization vs Post-sharing
**Context:** See Critical Misalignment M1 above.
**Options:**
- A) Pre-authorized access: Trusted contacts have automatic access to all videos
- B) Post-sharing: Users manually share after each recording
- C) Hybrid: Emergency contacts get all, others require manual share

**Recommendation:** Option C (Hybrid) for MVP. Emergency contacts get automatic access. Manual sharing is secondary feature.

**Impact if deferred:** Cannot finalize sharing architecture, contact setup flow, or notification system.

---

#### D9: Emergency Trigger Mechanism
**Location:** Lines 2002-2003, 1942-1943

**Context:** Users need a way to alert emergency contacts. the team suggests this could be the same as "record" - one action that both starts recording AND alerts contacts.

**the team's words:**
> "Maybe a user config or action they can take while recording, or another option hotkey/shortcut -> same as the click to record, basically it's your emergency button notify contacts and start recording."

**Options:**
- A) Record + Alert are the same action (always alert on record)
- B) Separate Emergency button that records + alerts
- C) User configurable (toggle in settings)
- D) Hold duration determines mode (tap = record only, long press = record + alert)

**Recommendation:** Option D for MVP. Tap to record silently, long press (3s) to record + alert.

**Impact if deferred:** Cannot design home screen or notification system.

---

#### D10: Notification Spam Prevention
**Location:** Lines 1227, 1862

**Context:** If users record frequently (protests), contacts could get overwhelmed with notifications.

**the team's words:**
> "We will need to consider whether users get notified of every video that gets uploaded/made available vs only after some trigger so they don't get spammed but also don't forget to check if their person gets detained or 'disappears'"

**Options:**
- A) Notify on every upload (spam risk)
- B) Notify only on emergency trigger (may miss events)
- C) Daily digest + emergency override
- D) User configurable per-contact

**Recommendation:** Option B for MVP. Only notify on explicit emergency trigger. Videos are always accessible but contacts must proactively check.

**Impact if deferred:** Cannot design notification system or contact experience.

---

### Priority 2: Needed for Onboarding/Permissions

#### D11: Permission Request Timing
**Location:** Lines 405-406

**Context:** UX doc suggests requesting permissions in context when feature is used. the team pushes back.

**the team's words:**
> "we can't wait for video/audio/gps when they go to hit record, for some, that might already be too late"

**Options:**
- A) All permissions during onboarding (current recommendation)
- B) Permissions when feature used (UX doc suggestion)
- C) Critical permissions (camera/mic) in onboarding, optional (location) deferred

**Recommendation:** Option C. Camera + microphone during onboarding. Location as optional during onboarding with clear explanation of value.

**Impact if deferred:** Blocks onboarding implementation.

---

#### D12: Location Metadata Default
**Location:** Lines 2055-2056

**Context:** UX doc recommends location OFF by default. the team questions this.

**the team's words:**
> "why not on by default, we can't access anyway, but provides evidentiary value if they need it."

**Options:**
- A) Off by default (UX doc recommendation)
- B) On by default (the team's suggestion)
- C) Ask during onboarding with clear explanation

**Recommendation:** Option B. Location ON by default with clear explanation that it's encrypted and we cannot access it. Provides evidentiary value. Privacy-conscious users who want it off can disable.

**Impact if deferred:** Blocks permission flow design.

---

#### D13: Account Purpose Clarification
**Location:** Lines 363-366

**the team's questions:**
> "Why account is needed (sync, recovery, sharing) (what is the real use case, here? Spam prevention?)"
> "what is our path to actual anonymity, and roadmap?"

**DECISION NEEDED:** What is the honest answer for why account is required? Is anonymous usage on the roadmap?

**Options:**
- A) Account required (sync, recovery, sharing, abuse prevention) - no anonymity roadmap
- B) Account required now, anonymity roadmap exists
- C) Anonymous recording possible now, account for cloud features

**Recommendation:** the team to clarify. This affects onboarding messaging.

---

### Priority 3: UX Refinements

#### D14: Thumbnail Generation
**Location:** Line 734

**the team's question:**
> "how important is a thumbnail? We don't currently generate one"

**Options:**
- A) No thumbnails (simpler, more private)
- B) Thumbnails generated on-device only (not uploaded)
- C) Thumbnails uploaded (performance trade-off)

**Recommendation:** Option B. Generate on-device for library UX. Never upload thumbnails.

---

#### D15: Recording Duration Display
**Location:** Line 591

**the team's question:**
> "(why do they need to know this?)"

**Recommendation:** Keep duration. Users may need to know for evidence purposes ("I recorded for 5 minutes") and it confirms recording is active (changing numbers = working).

---

#### D16: Upload Progress Display
**Location:** Line 592

**the team's question:**
> "(why do they need to know progress?)"

**Recommendation:** Simplify. Show "secured through [timestamp]" rather than percentage. User cares about "how much is safe" not "what % uploaded."

---

#### D17: Screen Lock Behavior During Recording
**Location:** Lines 611-612

**the team's question:**
> "Does recording block lock screen unless explicitly initiated?"

**Options:**
- A) Recording prevents screen lock
- B) Recording continues through screen lock
- C) User configurable

**Recommendation:** Option A for MVP. Simpler to implement, avoids background execution issues.

---

#### D18: "Record on Launch" Feature
**Location:** Lines 550, 1942

**the team's question:**
> "Do we create an automation where the user can click it in one press to automatically start recording?"

**the team endorses:** "we should do this, maybe an 'automation' or toggle, or shortcut/widget?"

**Recommendation:** Add to MVP. Implement as:
- iOS: Widget + Shortcut
- Android: Widget + Quick Settings tile

---

#### D19: Witness Nearby Feature Clarification
**Location:** Line 1915, 2028

**the team's question:**
> "what do you mean?" (about witness nearby feature)

**the team's related idea:**
> "we have an idea for broadcasting over BLE to share identity information so that videos recorded within a general place/time could be discovered in the backend and released to approved people to help with investigations, but we need to be careful to not become the mechanism that people use to monitor our users"

**Recommendation:** Defer to post-MVP. Requires significant security analysis.

---

## 3. UX Designer Actions

These are direct changes the UX designer should make based on the team's feedback.

### A1: Revise Sharing Flow for Pre-Authorization Model
**Location:** Section 3 (Journey 3: Sharing)
**Action:** Redesign sharing to center on "Emergency Contacts get automatic access" rather than post-recording manual sharing.
**Priority:** HIGH (after D8 decision)

### A2: Add Transparency Principles
**Location:** Lines 151-154
**Action:** Add experience principle about funding/business model transparency. the team suggests this but notes it "could hurt us, depending on how framed."
**Content to address:**
- Current bootstrapped status
- Future funding approach (paid tiers, donations, institutional licenses, partnerships)
- Balancing public good and sustainability
**Priority:** MEDIUM (product messaging)

### A3: Add Privacy Roadmap Principle
**Location:** Lines 153-154
**Action:** Consider adding principle about privacy being a journey, not a destination. Current state (knowing who owns what chunks) is not ideal end-state.
**Note:** the team flags "this could actually hurt us, depending on how framed."
**Priority:** LOW (needs careful messaging review)

### A4: Clarify Visual Demonstration in Onboarding
**Location:** Lines 338-339
**the team's question:** "what do you mean, specifically? there are many potential parts to this across privacy, upload, local backup, etc"
**Action:** Specify what the visual demonstration shows. Recommend: phone recording -> phone grabbed -> evidence visible in cloud.
**Priority:** MEDIUM

### A5: Add "Carlos Disappearing" Fear to Sandra Persona
**Location:** Line 263
**the team's addition:** "(Carlos disappearing and not being able to figure out where he is)"
**Action:** Add this to Sandra's fears list.
**Priority:** LOW

### A6: Revise Recording Screen Status Indicators
**Location:** Lines 630-665
**the team's feedback:** "Words instead of affordance... That seems counter to guidance."
**Action:** Replace text-heavy status messages with iconography + minimal text. User needs to know "how many seconds are not safe" at a glance.
**Priority:** HIGH

### A7: Reconsider Share as Primary Post-Recording Action
**Location:** Line 1469
**the team's feedback:** "Share shouldn't look like a necessary task, but an option, as this is already available to their trusted contacts if they set it up correctly."
**Action:** If pre-authorization model (D8) is confirmed, de-emphasize Share button. Primary CTA should be "Record Again" with share as secondary.
**Priority:** HIGH (after D8 decision)

### A8: Simplify Recovery Download Flow
**Location:** Lines 1000, 1259
**the team's feedback:** "I don't think we need to download unless they specifically want to watch a video"
**Action:** Change recovery sync from "downloading all recordings" to "syncing metadata, download on demand."
**Priority:** MEDIUM

### A9: Add Share Status States
**Location:** Line 1235
**the team's question:** "Why success is send vs status of share request -- sent, accepted, rejected, timeout, error"
**Action:** Design states for: Sent, Accepted, Rejected, Timeout, Error
**Priority:** MEDIUM

### A10: Add Device Telemetry to "What We Know" Screen
**Location:** Line 455
**the team's question:** "what device/user telemetry do we want/need that is high value to us but no value to attackers, like device model, OS?"
**Action:** Add placeholder for device telemetry to "What we CAN see" list. Pending engineering decision on what we collect.
**Priority:** MEDIUM (needs engineering input)

### A11: Add Settings Items
**Location:** Lines 1146
**the team's feedback:** "what about sharing feedback with us, requesting help, sharing logs -- if needed, legal stuff like declaring what licenses we are using, etc"
**Action:** Add to Settings hierarchy:
- Support: Contact us, Share logs, Feedback
- Legal: Terms of Service, Privacy Policy, Open Source Licenses
**Priority:** MEDIUM

### A12: Clarify Local vs Cloud Storage
**Location:** Lines 1184
**the team's question:** "If we allow infinite local and limited cloud, we probably need to clarify which storage we are talking about."
**Action:** Library storage display should distinguish local vs cloud usage.
**Priority:** MEDIUM

### A13: Notification Permission Explanation
**Location:** Line 1208
**the team's question:** "what is this for?"
**Action:** Add explanation. Notifications are for: upload completion, emergency alerts to you, share delivery confirmation.
**Priority:** LOW

### A14: Reorder Onboarding (Encryption vs Trusted Contacts)
**Location:** Line 1209
**the team's question:** "why encryption before trusted contact setup?"
**Action:** Consider reordering. Trusted contacts may be more tangible/urgent for users than encryption explanation.
**Priority:** LOW

### A15: Add Camera Features to Recording Screen
**Location:** Line 1393
**the team's question:** "What camera features might we need here, like zoom, or other features that are high value when recording? What priority?"
**Action:** Research and prioritize. Consider: zoom, flash toggle, flip camera, audio level indicator.
**Priority:** MEDIUM (needs user research)

### A16: Strengthen Recovery Language
**Location:** Lines 1083
**the team's feedback:** "should our language be stronger?"
**Action:** Change from "If your phone was lost or stolen, you should revoke access" to more direct language when keys are recovered vs not.
**Priority:** LOW

### A17: Add Circular Buffer Consideration
**Location:** Line 1281
**the team's idea:** "one possible MVP, or post MVP enhancement, is the app records and stores everything, but the cloud is analogous to a circular buffer, with chunking what we delete to save writes/reads/ops."
**Action:** Document as post-MVP consideration. Would change storage UX significantly.
**Priority:** DEFERRED

### A18: Add Localization Requirement
**Location:** Line 2176
**the team's requirement:** "Spanish is a huge portion of our user base. We must design for localization, and MVP with Spanish and English options."
**Action:** Add localization as MVP requirement. All screens must support English and Spanish.
**Priority:** HIGH

---

## 4. Engineering Questions

These require technical input to resolve.

### E1: Invite Time-Bounding
**Location:** Line 494
**the team's question:** "Invites are time bound? How do we make sure only the invited person gets it/uses it?"
**Action:** Engineering to design invite security (token expiration, email verification, etc.)
**Priority:** HIGH

### E2: Password Manager Adoption
**Location:** Line 377
**the team's question:** "don't password managers make this moot? What is adoption of password managers across the population and our target?"
**Action:** Research password manager adoption in target demographics. May inform password UX.
**Priority:** LOW

### E3: Instant Recording Feasibility
**Location:** Lines 550, 2108
**the team's question:** "Need to quantify and make a principled decision on pros/cons/risks of having vs not having" (standby mode for instant recording)
**Action:** Engineering to measure camera initialization time and propose standby mode if needed.
**Priority:** MEDIUM

### E4: Adaptive Quality Fallback
**Location:** Lines 1219, 2070
**the team's note:** "adaptive is mostly a fallback in case of poor internet"
**Action:** Engineering to design adaptive quality for poor connection (e.g., audio-only upload with full video stored locally).
**Priority:** MEDIUM

### E5: Video Provenance/Integrity
**Location:** Line 1221
**the team's questions:** "do we need some way to show provenance/proof that it is legit, in case someone finds a way to inject stuff that isn't 'legit' to our knowledge?"
**Action:** Engineering + Security to evaluate video signing/integrity verification.
**Priority:** HIGH (affects evidence credibility)

### E6: Account Abuse Prevention
**Location:** Line 1221
**the team's concern:** "how do we prevent people from using us as their secure possibly storage by just generating many many accounts. Worried about abuse."
**Action:** Engineering to design rate limiting, device fingerprinting, or other abuse prevention.
**Priority:** MEDIUM

### E7: Error States Enumeration
**Location:** Line 1263
**the team's request:** "Engineering team, what are all the failure, bug, and edge cases we need to handle and consider for the UX?"
**Action:** Engineering to provide comprehensive error state list.
**Priority:** MEDIUM

### E8: "Secured" Status Timing
**Location:** Line 2106
**the team's question:** "don't we know once it uploads? We don't want to scare users here or make them think it is very slow, but we also don't want to overpromise. This is critical."
**Action:** Engineering to clarify: Is "secured" confirmed on upload completion or on server acknowledgment? What's typical latency?
**Priority:** HIGH

### E9: Background Upload iOS Limitations
**Location:** Line 2107
**Action:** Engineering to document iOS background execution constraints and how they affect upload UX expectations.
**Priority:** MEDIUM

### E10: Recovery Flow Technical Details
**Location:** Lines 988, 1008, 1024
**the team's notes:**
- "I'm not clear about the technical or UX flow between the standard keystores, recovery, and our own account recovery mechanisms."
- "This is a pretty big risk. Even if data is lost, we need some good way to detect when this happens and have logging so we can fix/prevent in the future."
- "Even if, for some reason, they cannot recover their lost keys/etc, they should be able to record moving forward"

**Action:** Engineering to document recovery flow in detail, including failure detection and graceful degradation.
**Priority:** HIGH

### E11: Near-Live Viewing Technical Feasibility
**Location:** Lines 2015
**the team's clarification:** "I mean, the videos are uploading in 500ms chunks and available immediately to those with access"
**Action:** Engineering to confirm: Can trusted contacts view chunks as they're uploaded? What's the UX for "catching up" to live?
**Priority:** MEDIUM

---

## 5. Security/Architecture Questions

These require security review to resolve.

### S1: Anonymous Viewing Links
**Location:** Line 2109
**Current:** "Recipients must have accounts - No anonymous viewing links"
**the team's note:** "Security and architect team, we explored some options for keeping users fully anonymous. We might need to reassess where we go for MVP, how far down that road is needed."
**Action:** Security team to document current state and anonymity roadmap.
**Priority:** HIGH

### S2: Sharing Recipient Knowledge
**Location:** Lines 456-458
**Current state:** "Who you share with" is something we CAN see.
**the team's note:** "our plan is to eliminate this awareness in the future, this is just a short term measure to get Alpha/Beta started"
**Action:** Security/Architecture to document path to recipient-blind sharing.
**Priority:** MEDIUM (post-MVP roadmap)

### S3: Recovery Key Failure Detection
**Location:** Line 1008
**the team's concern:** "Even if data is lost, we need some good way to detect when this happens and have logging so we can fix/prevent in the future. And it must be secure so it doesn't harm the users or our business."
**Action:** Security to design secure failure detection without exposing user data.
**Priority:** HIGH

### S4: Technical White Paper
**Location:** Lines 432-433
**the team's question:** "What about a technical white paper for those who want more details, or organizations who want it? Maybe not in onboarding, but somewhere? Pros/cons/risks?"
**Action:** Security to evaluate pros/cons of publishing technical details.
**Priority:** LOW (post-MVP)

### S5: Delete Protection Mechanism
**Location:** Line 1225
**the team's requirement:** "need some passcode that can't be bypassed with biometrics to delete from the cloud or locally. Maybe it's required once and cached while the app 'folder' is in the foreground but must be done again to delete if the app is backgrounded or goes to another screen"
**Action:** Security to design delete protection (PIN vs password vs other).
**Priority:** HIGH

### S6: BLE Discovery Privacy
**Location:** Line 2028
**the team's concern about future feature:** "we need to be careful to not become the mechanism that people use to monitor our users"
**Action:** DEFERRED. Security review needed before any BLE features.
**Priority:** DEFERRED

### S7: Platform-Native Design
**Location:** Line 1819
**the team's requirement:** "we also need to make sure android fits android and iOS fits iOS, it should feel premium native, and consistent"
**Action:** Architecture to confirm design system approach (Material for Android, UIKit/SwiftUI for iOS).
**Priority:** MEDIUM

### S8: Subpoena Response Accuracy
**Location:** Lines 431, 463-466
**the team's questions about what we can/cannot see:**
- "what device/user telemetry do we want/need"
- "When you recorded" / "Where you recorded" - are these in encrypted metadata?

**Action:** Security/Legal to audit exactly what metadata is accessible vs encrypted.
**Priority:** HIGH (affects trust messaging)

---

## 6. Deferred Items

These are good ideas that should wait until post-MVP.

### F1: Circular Buffer Cloud Storage
**Location:** Line 1281
**Idea:** Cloud acts as circular buffer, auto-purging oldest content.
**Rationale for deferral:** Changes storage model significantly. MVP should validate core value prop first.

### F2: Witness Nearby / BLE Discovery
**Location:** Lines 1915, 2028
**Idea:** Broadcast identity for collaborative investigation.
**Rationale for deferral:** Significant security implications. Needs dedicated security review.

### F3: Live Viewing Enhancement
**Location:** Lines 2015
**Idea:** Improve near-live viewing experience for trusted contacts.
**Rationale for deferral:** Core upload flow must work first.

### F4: External Storage Export
**Location:** Line 1184
**Idea:** Allow users to export encrypted videos to other storage.
**Rationale for deferral:** Nice to have, not core value prop.

### F5: Partner Organization Integration
**Location:** Line 1469
**Idea:** Share with attorneys, nonprofits, media via integration.
**Rationale for deferral:** Post-MVP partnership development needed.

---

## Summary: What Needs to Happen Next

### Immediate (Before UX Revision)

1. **the team decides D8:** Pre-authorization vs post-sharing model
2. **the team decides D9:** Emergency trigger mechanism
3. **the team decides D10:** Notification frequency
4. **the team decides D11:** Permission request timing
5. **the team decides D12:** Location default

### Before Implementation

6. **Engineering answers E1:** Invite security
7. **Engineering answers E8:** "Secured" status timing
8. **Security answers S5:** Delete protection
9. **Security answers S8:** Metadata audit

### UX Designer Can Proceed With

- A5: Add fear to Sandra persona
- A11: Add settings items
- A18: Localization requirement documentation

---

*Synthesis complete. Awaiting decisions to unblock next phase.*
