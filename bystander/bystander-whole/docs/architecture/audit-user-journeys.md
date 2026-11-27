# User Journey Completeness Audit

**Date:** 2026-02-07
**Source:** Phase 1a of architecture completeness audit
**Agent:** Claude Opus 4.6

<!-- Full output from Phase 1a agent preserved for reference -->
<!-- See CURRENT-STATE.md for context -->

## Steps Taken

45 files read across witness-project and witness-library repos. 6 web searches (Signal, ProtonDrive, ACLU Mobile Justice, Citizen, SecureDrop, Haven).

## Existing Documented Journeys (15)

| # | Journey | Sources |
|---|---------|---------|
| J1 | Onboarding / Account Creation | 01-full-ux-design.md, MVP-BUILD-SPEC.md (archived), EMAIL-VERIFICATION-SPEC.md |
| J2 | Recording (Outbound Flow) | 01-full-ux-design.md, validation-outbound-flow.md, recording-status-patterns.md |
| J3 | Emergency Recording + Alert | 01-full-ux-design.md, ALERT-APP-SPEC.md (archived), DECISION-LOG.md (archived) |
| J4 | Adding a Trusted Contact | 02-sharing-model-revision.md, TRUSTED-CONTACTS-SPEC.md (archived), validation-sharer-outbound.md |
| J5 | Contact Claims Share (Web) | 050-web-viewer-ux-spec.md, validation-claim-view.md |
| J6 | Contact Views Shared Video | validation-inbound-flow.md, validation-claim-view.md |
| J7 | Video Playback (Owner) | validation-inbound-flow.md |
| J8 | Key Recovery (Device Loss) | KEY-RECOVERY-DECISIONS.md |
| J9 | Login | validation-login-flow.md |
| J10 | Multiple Shares Management | validation-multi-share.md |
| J11 | Pre-Authorized Sharing Model | 02-sharing-model-revision.md, DECISION-LOG.md (archived) |
| J12 | Notification Strategy | 02-sharing-model-revision.md |
| J13 | Email Verification | EMAIL-VERIFICATION-SPEC.md |
| J14 | Video Deletion (Owner) | MVP-BUILD-SPEC.md (archived), DECISION-LOG.md (archived) |
| J15 | iOS Alert App | ALERT-APP-SPEC.md (archived) |

## Gap Journeys from Internal Docs (15)

### G1: Account Deletion
Legal compliance blocker (GDPR/CCPA, app store requirements). Research done in account-deletion-research.md but no implementation spec. Needs: grace period, verification method, blob deletion timing, re-registration cooldown, contact notification policy.

### G2: Password Reset / Forgot Password
Wireframes exist in web viewer spec. No backend implementation spec. Relevant to D5 (password role).

### G3: Contact Onboarding (App-Only Beta)
Web claim flow is specced but beta is apps-only. No spec for "claim share in app" flow. Beta viability blocker.

### G4: Backup Detection + Nudge
DECISION-LOG (archived) specifies hard nudge + active verification. No implementation spec. Relevant to D3, D6.

### G5: Offline Recording + Deferred Upload
Core scenario. UploadManager has retry + hostile network mode but no spec for "resume after extended offline." RISK-DATA-004 flags upload queue lost on process death.

### G6: Multi-Device Sync
D9 is OPEN. Block Store syncs library key. No spec for simultaneous recording or metadata sync.

### G7: Contact Revocation
Explicitly deferred to post-MVP. D11 needs to account for it. No journey spec.

### G8: Duress / Coercion Scenarios
GOAL-DECOMPOSITION: "Not addressed" (Low-Medium severity). No duress PIN, no decoy mode. Relevant to DV survivor persona.

### G9a: Evidence Export into Standard Playable Format
Video is stored as encrypted chunks. An attorney needs a plain MP4 they can play in VLC or present in court. Journey: user (or attorney with delegated access) initiates export -> chunks decrypted -> reassembled into standard MP4 -> provenance metadata packaged as sidecar (JSON, C2PA manifest, or both) -> exported to local storage or secure transfer. No spec exists for this. Tasks #109-110 are P1. Relevant to D1, D2, D13.

### G9b: Independent Provenance Verification Tooling
Attorney or their forensic expert needs to independently verify: this video was recorded on this device, at this time, at this location, and hasn't been modified — WITHOUT trusting Witness software. Journey: attorney receives MP4 + provenance sidecar -> opens independent verification tool -> tool validates Ed25519/C2PA signatures, hash chain integrity, timestamp proofs -> produces verification report suitable for court submission. Must counter adversary scenario S5 (forensic expert trying to discredit evidence). No spec exists. Relevant to D1, D2, D13, D14.

### G10: Anonymous Sharing
GOAL-DECOMPOSITION: "Identified by recipient" NOT ADDRESSED. Some users need anonymous evidence sharing. Current design embeds sharer name in metadata.

### G11: Storage Management
Free tier = 2GB. No UX for hitting limit. What happens to active recording at cap?

### G12: Discreet Recording
GOAL-DECOMPOSITION: "Not addressed." CopWatch has stealth mode. Screen-off recording, minimal UI mode.

### G13: Creator Status Updates After Detention
GOAL-DECOMPOSITION: "NOT addressed." Family wants to know if creator is safe/detained/released.

### G14: Contact-Initiated Evidence Request
GOAL-DECOMPOSITION: "Requestable - Others can ask for access." No journey spec for requester perspective.

### G15: App Update / Migration
KEY-RECOVERY-DECISIONS D10: "Pre-Prototype, No Migration." If beta users exist before architecture changes, migration needed.

## Gap Journeys from Market Comparison (8)

| # | Gap | Source App | Priority |
|---|-----|-----------|----------|
| M1 | Know Your Rights education | ACLU Mobile Justice | Low eng cost, high trust value |
| M2 | Nearby Witness Alerts | ACLU MJ, Citizen | Out of scope (anonymous system) |
| M3 | Recovery Key messaging | Signal | Inform user education, not architecture |
| M4 | Emergency Access / Dead Person's Switch | ProtonMail | Post-MVP, document as future |
| M5 | Incident Reporting / Structured Notes | ACLU MJ, Citizen | Low complexity, high evidentiary value |
| M6 | Physical Security Monitoring | Haven | Not applicable to core product |
| M7 | Anonymous Source Identity (Codename) | SecureDrop | D29 deferred to post-MVP |
| M8 | Near-Live Viewing by Contacts | Citizen, ACLU MJ | Architecturally feasible with chunked uploads |

## Gap Journeys from Logical Analysis (10)

| # | Gap | Why It Matters |
|---|-----|---------------|
| L1 | First Recording Test / Dry Run | "Works when you need it" requires pre-confidence |
| L2 | Post-Incident Workflow | Recording is beginning of evidence lifecycle |
| L3 | Network Speed Assessment | User should know if real-time backup is working |
| L4 | Contact Invite Experience | "Why should I install this?" |
| L5 | Accessibility Under Stress | Shaking, dark, gloves, poor vision |
| L6 | Re-Engagement After Dormancy | 6 months later, is it still ready? |
| L7 | Collaborative Evidence (Multiple Angles) | Multiple recordings of same event |
| L8 | Subscription / Payment Management | Tiers exist, no payment failure journey |
| L9 | Institutional Deployment | Advocacy orgs deploying to members |
| L10 | Cross-Platform Handoff | Android to iOS migration |

## Summary

| Category | Count |
|----------|-------|
| Existing documented journeys | 15 |
| Gaps from internal docs | 16 |
| Gaps from market comparison | 8 |
| Gaps from logical analysis | 10 |
| **Total gaps** | **34** |

### Top 5 by Impact
1. G1: Account Deletion (legal compliance blocker)
2. G3: Contact Onboarding App-Only (beta viability)
3. G5: Offline Recording + Deferred Upload (core scenario)
4. G9a: Evidence Export to Standard Format (product purpose)
5. G9b: Independent Provenance Verification (counter to courtroom challenge)
6. L1: First Recording Test / Dry Run (trust building)
