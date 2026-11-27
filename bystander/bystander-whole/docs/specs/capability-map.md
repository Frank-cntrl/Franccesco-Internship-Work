# Bystander — Capability Map

**Date:** 2026-03-27
**Status:** Draft
**Companion documents:**
- [Technical Specification](technical-specification.md) — architecture, crypto, API, data model (TR-*)
- [Threat Model & Privacy Spec](threat-model.md) — privacy boundaries, compellability, logging (SR-*)
- [Decisions Log](decisions-log.md) — D1-D28+ architecture decisions with rationale
- [Flow Specs](flow-specs.md) — detailed per-step technical flow
---

## Traceability Summary

| Story | Description | Problems | Tech Reqs | Decisions |
|-------|-------------|----------|-----------|-----------|
| **F1: Onboarding** | | | | |
| F1.S1 | Account created with email | P1 | TR-API-AUTH-1 | — |
| F1.S2 | Guided onboarding | P1, P2 | — | — |
| F1.S3 | Camera-ready after setup | P2 | — | — |
| F1.S4 | Denied permissions degrade gracefully | P1 | — | — |
| **F2: Account Lifecycle** | | | | |
| F2.S1 | App updates preserve state | P4 | — | — |
| F2.S2 | App deletion preserves state | P4 | TR-CRYPTO-REC-5 | D6, D7 |
| F2.S3 | Logout preserves local state | P4 | TR-CRYPTO-VAULT-5, TR-API-AUTH-4 | D24 |
| **F3: Recovery** | | | | |
| F3.S1 | Recovery code displayed once | P4 | TR-CRYPTO-REC-1, TR-CRYPTO-REC-2, TR-CRYPTO-REC-3 | D6 |
| F3.S2 | Restore on new device | P4 | TR-CRYPTO-REC-4, TR-CRYPTO-REC-5, TR-CRYPTO-REC-6, TR-API-REC-1, TR-API-REC-2 | D6, D7, D27 |
| **F4: Trusted Contacts** | | | | |
| F4.S1 | Share in minimum taps | P4 | TR-CRYPTO-SHARE-2, TR-API-INBOX-1 | D8 |
| F4.S1b | Share links single-use, expire | P3 | TR-API-INBOX-2, TR-API-INBOX-5 | — |
| F4.S1c | Pending contacts have no access | P3 | TR-CRYPTO-SHARE-1 | D22 |
| F4.S1d | Contact limit enforced | P4 | TR-API-INBOX-1 | — |
| F4.S2 | Contact directed to install | P4 | TR-PLAT-DEEP-1 | — |
| F4.S3 | Contact accepts invitation | P3, P4 | TR-CRYPTO-SHARE-4, TR-API-INBOX-2, TR-API-INBOX-3, TR-API-INBOX-5 | D8 |
| F4.S4 | Auto-share with contacts | P4 | TR-CRYPTO-SHARE-1 | D22 |
| F4.S5 | Contact views shared recordings | P4 | TR-CRYPTO-CHUNK-4, TR-API-INBOX-6 | — |
| F4.S6 | Recorder manages contacts | P4 | — | — |
| F4.S7 | Revoke sharing | P3 | TR-API-INBOX-7, TR-CRYPTO-SHARE-5 | D8, D11 |
| F4.S8 | Org sharing | P7 | — | — |
| F4.S9 | Only intended recipient redeems | P3 | TR-API-INBOX-5 | D8 |
| F4.S10 | Interception insufficient for access | P3 | TR-CRYPTO-SHARE-2, TR-CRYPTO-SHARE-3 | D8 |
| F4.S11 | Only chosen people see content | P3 | TR-CRYPTO-SHARE-1, TR-CRYPTO-SHARE-3, TR-CRYPTO-VAULT-1 | D5, D8, D24 |
| F4.S12 | Compromised contact isolated | P3 | TR-CRYPTO-SHARE-3, TR-CRYPTO-SHARE-6 | D8 |
| **F5: Recording** | | | | |
| F5.S1 | Camera ready in 1s | P2 | — | — |
| F5.S2 | One tap starts capture | P2 | — | — |
| F5.S3 | Long press stops | P2 | — | — |
| F5.S4 | Quick-start without app | P4 | — | — |
| F5.S5 | Mode always visible | P4 | — | — |
| F5.S6 | Documentation mode local only | P4 | — | — |
| F5.S7 | Emergency real-time streaming | P4 | TR-CRYPTO-CHUNK-1..3, TR-API-VID-1, TR-API-VID-2 | D28 |
| F5.S8 | Auto-retry on connectivity loss | P4 | TR-PLAT-NET-1 | — |
| F5.S9 | Background upload continues | P4 | TR-PLAT-BG-1, TR-PLAT-BG-2 | — |
| F5.S10 | Doc to emergency seamless | P4 | — | — |
| F5.S11 | Pre-event buffer | P4 | — | — |
| F5.S12 | Resolution downgrade | P4 | — | — |
| F5.S13 | Recording regardless of upload | P4 | TR-PLAT-BG-1 | — |
| F5.S14 | Emergency to doc requires stop | P4 | — | — |
| F5.S15 | Stop shows footage status | P2 | — | — |
| F5.S16 | Server validates integrity | P4 | TR-API-VID-2 | — |
| F5.S17 | Server validates provenance | P5 | TR-CRYPTO-SIGN-3 | D2 |
| F5.S18 | Metadata on emergency activation | P6 | TR-CRYPTO-PROV-1, TR-CRYPTO-SIGN-1 | D4, D13 |
| F5.S19 | Low storage handling | P4 | — | — |
| **F6: Encryption** | | | | |
| F6.S1 | Encrypted before leaving device | P3 | TR-CRYPTO-CHUNK-1, TR-CRYPTO-CHUNK-2, TR-CRYPTO-CHUNK-3 | D28 |
| F6.S2 | One compromise doesn't expose others | P3 | TR-CRYPTO-VAULT-4, TR-CRYPTO-CHUNK-1 | D28 |
| F6.S3 | Server can't access even if compelled | P3 | TR-CRYPTO-VAULT-1 | D5, D24 |
| F6.S4 | Doc mode local and unencrypted | P3 | — | — |
| **F7: Provenance & Verification** | | | | |
| F7.S1 | Provenance metadata at capture | P5 | TR-CRYPTO-PROV-1, TR-CRYPTO-PROV-2, TR-CRYPTO-PROV-3, TR-CRYPTO-PROV-4 | D4, D13 |
| F7.S2 | Cryptographically signed | P5 | TR-CRYPTO-SIGN-1, TR-CRYPTO-SIGN-2 | D2, D13 |
| F7.S3 | Tamper-evident completeness | P5 | — | D13 |
| F7.S4 | Device attestation | P5 | — | D13 |
| F7.S5 | C2PA content credentials | P5 | — | — |
| F7.S6 | Continuous sensor data | P5 | — | — |
| F7.S7 | Open-source verification tool | P5 | — | — |
| **F8: Emergency Response** | | | | |
| F8.S1 | Alerts reach contacts | P6 | — | D23 |
| F8.S2 | Live viewing | P6 | TR-CRYPTO-CHUNK-4, TR-API-INBOX-6 | — |
| F8.S3 | Notified within seconds | P6 | — | D23 |
| F8.S4 | Location and navigation | P6 | TR-CRYPTO-PROV-4 | — |
| F8.S5 | Failed delivery retries | P6 | — | — |
| F8.S6 | Emergency without contacts | P6 | TR-CRYPTO-CHUNK-1..3, TR-API-VID-1..3 | D22 |
| **F9: Library** | | | | |
| F9.S1 | Browse and play with verification | P2 | TR-CRYPTO-CHUNK-4, TR-CRYPTO-SIGN-3, TR-API-VID-4 | — |
| F9.S2 | Delete recordings | P2 | TR-API-VID-6, TR-API-VID-7 | — |
| F9.S3 | Incomplete uploads playable | P2 | TR-CRYPTO-CHUNK-4 | — |
| **F10: Export** | | | | |
| F10.S1 | Export as MP4 with provenance | P5, P7 | TR-PLAT-EXPORT-1 | — |
| F10.S2 | Clip with provenance | P5, P7 | — | — |
| F10.S3 | Export without provenance | P7 | — | — |
| **F11: Coercion Protection** | | | | |
| F11.S1 | PIN lock against biometric | P3 | TR-API-PIN-1 | D20 |
| F11.S2 | PIN set during onboarding | P3 | TR-API-PIN-1 | D20 |
| F11.S3 | Escalating lockout | P3 | TR-API-PIN-1, TR-CRYPTO-REC-7 | D20, D27 |
| F11.S4 | PIN reset via recovery key | P3 | TR-CRYPTO-REC-7 | D20, D27 |
| F11.S5 | PIN scope covers sensitive ops | P3 | TR-API-PIN-1, TR-API-PIN-2 | D20 |
| **F12: Organization Management** | | | | |
| F12.S1 | Org creates account | P7 | — | — |
| F12.S2 | Onboarding link/QR | P7 | — | — |
| F12.S3 | Recorder connected to org | P7 | — | — |
| F12.S4 | In-app org discovery | P7 | — | — |
| F12.S5 | Org dashboard | P7 | — | — |
| F12.S6 | Org search by metadata | P7 | — | — |
| F12.S7 | Org adoption metrics | P7 | — | — |

**Empty Tech Reqs** = UX/platform behavior with no crypto or API dependency. **Empty Decisions** = no D1-D28 governance applies.

---

## How to Read This Document

Every capability is structured as: **Problem** (why) → **Capability** (outcome) → **Story** (observable action) → **Acceptance Criteria** (verification).

- **Problem sections** (P1–P7) define the top-level problems we solve. Each lists the capabilities that address it.
- **Capability details** contain the full stories and acceptance criteria, organized by capability (F1–F12).

**Traceability:** Each story with a technical dependency has an **Implements:** line linking to technical requirements (TR-*) and architecture decisions (D*) in the companion documents. The [Traceability Summary](#traceability-summary) at the top provides the full-system view. Stories without an `Implements:` line are pure UX/platform behavior with no crypto or API dependency.

**Status markers:**
- ✅ Decided
- 🟡 Needs Input — team decision required before implementation
- 🟠 Partially Decided — direction set, details need resolution
- 📦 Placeholder — stub, needs full definition

---

## Problems

### P1: Earn Trust

> Won't use what they can't trust is safe.

The user must believe the system is safe *before* they record. This is about perception and transparency — what we collect, how we explain ourselves, and what we don't ask for.

| Capability | What it solves | Phase | State |
|---|---|---|---|
| [[#F1: Onboarding\|F1: Onboarding]] (S1, S2, S4) | Minimal PII, transparent permissions, graceful degradation | Beta | ✅ |

**Sub-problems:**
- Minimal PII / pseudonymous by default
- Transparent permission requests with plain-language explanation

**Cross-cutting:** [[#DoD-5: Users are pseudonymous by default|DoD-5]] (pseudonymous by default)

---

### P2: Easy to Use

> Won't use what is hard to use or breaks during normal workflows.

If the app is confusing, slow, or requires navigation to start recording, people won't reach for it when it matters.

| Capability | What it solves | Phase | State |
|---|---|---|---|
| [[#F1: Onboarding\|F1: Onboarding]] (S2, S3) | Guided setup, camera-ready after first run | MVP | ✅ |
| [[#F5: Recording\|F5: Recording]] (S1, S2, S3) | Camera in 1s, one-tap start, hold-to-stop | Beta | ✅ / 🟡 |
| [[#F9: Library\|F9: Library]] (S1, S3) | Browse, play, see verification status | Beta | ✅ |
| [[#F5: Recording\|F5: Recording]] (S15) | Post-recording status feedback | MVP | ✅ |

**Sub-problems:**
- Guided onboarding
- Affordance / UI (one-handed, one-tap, sub-second)

**Cross-cutting:** [[#DoD-8: 250ms state transitions|DoD-8]] (250ms state transitions)

---

### P3: Protect the User

> Encryption, graph protection, and coercion resistance exist to keep users safe. Trust is the side effect.

Three layers of protection: content is unreadable to the wrong people, relationships are invisible to the server, and a legally non-compellable gate sits between device unlock and evidence access.

| Capability | What it solves | Phase | State |
|---|---|---|---|
| [[#F6: Encryption\|F6: Encryption]] | Content unreadable to anyone unchosen, including server | Beta | ✅ |
| [[#F4: Trusted Contacts\|F4: Trusted Contacts]] (S3, S7) | Key exchange oracle safety, revocation, per-contact isolation | Beta | ✅ |
| [[#F11: Coercion Protection\|F11: Coercion Protection]] | PIN (not biometric), escalating lockout, recovery reset | MVP | ✅ |

**Sub-problems:**
- E2E encryption (content unreadable to anyone unchosen)
- Social graph protection (relationships invisible to server)
- Non-compellable access gate (PIN, not biometric — Fifth Amendment)
- Escalating lockout
- Recovery code as last resort

**Cross-cutting:** [[#DoD-1: Server stores only encrypted blobs|DoD-1]] (server can't decrypt), [[#DoD-6: Keys not derived from passwords|DoD-6]] (keys not from passwords), [[#DoD-7: Hardware-backed key storage|DoD-7]] (hardware-backed keys)

---

### P4: Evidence Survives Device Loss

> The person recording may lose physical control of their device. Everything that matters must survive that.

This is the core differentiator. Covers the full lifecycle: a tool you reach for in any situation, real-time upload, automatic sharing, connectivity resilience, and recovery when the device is gone.

| Capability | What it solves | Phase | State |
|---|---|---|---|
| [[#F5: Recording\|F5: Recording]] (S4–S14, S16, S19) | Dual-mode recording, mode switching, upload pipeline, resilience, server validation | Beta / Post-Beta | ✅ / 🟡 |
| [[#F4: Trusted Contacts\|F4: Trusted Contacts]] (S1, S2, S4, S5, S6) | Invite, accept, auto-share, view, manage | Beta | ✅ |
| [[#F2: Account Lifecycle\|F2: Account Lifecycle]] | App updates, deletion, logout preserve state | Beta | 🟡 |
| [[#F3: Recovery\|F3: Recovery]] | Recovery key setup, device-loss recovery | Beta / Post-Beta | ✅ / 📦 |
| [[#F9: Library\|F9: Library]] (S2) | Delete recordings (device + server) | Beta | ✅ |

**Sub-problems:**
- Tool they reach for no matter the situation — offline and online recording, quick switch, clear mode awareness
- Upload immediately — get it off device ASAP
- Make available to people who can act, even if they cannot
- Resilience to poor or no internet connectivity
- Automatic sharing (contacts have access without per-video user action)
- Session/settings persistence
- Account recovery (app deleted, phone reset, new phone)

---

### P5: Evidence is Credible

> In the age of deepfakes, raw video isn't enough. You need mathematical proof, not testimony.

Every recording carries provenance, is cryptographically signed, has tamper-evident completeness, and can be independently verified by anyone without trusting the app or the recorder.

| Capability                                                          | What it solves                                                                 | Phase                       | State  |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------- | ------ |
| [[#F7: Provenance and Verification\|F7: Provenance & Verification]] | Metadata, signing, completeness, attestation, C2PA, sensor data, open verifier | Beta / Post-Beta / Org Beta | ✅ / 🟡 |
| [[#F5: Recording\|F5: Recording]] (S17)                             | Server validates provenance on receipt                                         | Post-Beta                   | ✅      |
|                                                                     |                                                                                |                             |        |

**Sub-problems:**
- Provenance (GPS, timestamps, device attestation, signatures)
- Tamper-evident completeness
- Independently verifiable (math proves it, not testimony)

---

### P6: People Who Can Help Know Immediately

> Not after the fact — while the situation is still happening.

Contacts are alerted in real time, can see where the recorder is, and can watch footage as it uploads. The time dimension is the differentiator.

| Capability | What it solves | Phase | State |
|---|---|---|---|
| [[#F8: Emergency Response\|F8: Emergency Response]] | Alerts, live viewing, location, retry, no-contact fallback | Beta | 🟠 / 🟡 |
| [[#F5: Recording\|F5: Recording]] (S18) | Metadata transmitted immediately on emergency activation | Post-Beta | ✅ |

**Sub-problems:**
- Real-time alerts to contacts on emergency activation
- Location sharing during emergency
- Live viewing as footage uploads

---

### P7: Make Solution Sustaining

> The product must survive economically. Revenue, cost control, and ecosystem value.

| Capability | What it solves | Phase | State |
|---|---|---|---|
| [[#F10: Export\|F10: Export]] | MP4 with proof, clip with provenance, privacy export | Beta / Post-Beta | ✅ |
| [[#F12: Organization Management\|F12: Org Management]] | Org onboarding, dashboard, search, analytics | Org Beta / Post-Beta | ✅ |
| [[#F4: Trusted Contacts\|F4: Trusted Contacts]] (S8) | Org sharing model | Org Beta | 📦 |

**Sub-problems:**
- Limit costs (upload frequency, size, storage, resolution adaptation)
- Institutional/org buyer (onboarding, dashboard, search, analytics)
- Open-source verification / C2PA compatibility
- Export with proof intact for legal/journalism use

**Cross-cutting:** [[#DoD-2: Metadata exposure documented|DoD-2]] (metadata exposure documented), [[#DoD-3: Log retention with auto-expunge|DoD-3]] (log retention), [[#DoD-4: Searchable metadata cannot enable surveillance|DoD-4]] (searchable metadata can't enable surveillance)

---

---

## Capability Details

### F1: Onboarding

**User Need:** When I first use the app, I need to create an account and reach camera-ready state with minimal friction.
**Success Metric:** Zero-to-ready in under 60 seconds. No PII beyond email collected.
**Journey:** J1: Setup
**Primary Problem:** [[#P1: Earn Trust|P1]], [[#P2: Easy to Use|P2]]

| ID | Story | Phase | State |
|---|---|---|---|
| F1.S1 | [[#F1.S1: Account created with email for recovery\|Account created with email for recovery]] | Beta | ✅ |
| F1.S2 | [[#F1.S2: Guided onboarding explains features and requests permissions\|Guided onboarding explains features and requests permissions]] | Beta | ✅ |
| F1.S3 | [[#F1.S3: App loads directly to camera after first setup\|App loads directly to camera after first setup]] | Beta | ✅ |
| F1.S4 | [[#F1.S4: Denied permissions degrade gracefully\|Denied permissions degrade gracefully]] | Beta | ✅ |


---

#### F1.S1: Account created with email for recovery

**Implements:** TR-API-AUTH-1

**Requirements:**
- Only an email address is collected at account creation
- No display name, phone number, or other PII
- A confirmation link verifies email ownership
- The system generates a pseudonymous user identifier
- Attempting to create an account with an already used email results in an error
- Account creation requires internet

<details>
<summary>Acceptance Criteria</summary>

> **Happy path**
> GIVEN first app launch
> WHEN the user reaches account creation
> THEN only an email is collected; the system generates a pseudonymous user identifier

> **Duplicate email**
> GIVEN the user enters an email already associated with an account
> WHEN they attempt to create
> THEN the app provides a clear error that the email is already taken

> **Email verification**
> GIVEN the user enters an unused email
> WHEN they attempt to create their account
> THEN a confirmation link is sent to verify ownership

> **Offline**
> GIVEN network is unavailable
> WHEN the user attempts account creation
> THEN the app explains internet is required and allows retry

</details>

---

#### F1.S2: Guided onboarding explains features and requests permissions

**Requirements:**
- Onboarding explains each permission (camera, microphone, location, notifications) before requesting it
- Each permission prompt preceded by plain-language explanation

<details>
<summary>Acceptance Criteria</summary>

> GIVEN first app launch
> WHEN the user enters guided setup
> THEN each permission and faeture is explained before requested


</details>

---

#### F1.S3: App loads directly to camera after first setup

**Requirements:**
- After initial setup, app opens directly to camera viewfinder
- Viewfinder displays, button is ready, and camera capable of capturing frames within 1 second of app open

<details>
<summary>Acceptance Criteria</summary>

> GIVEN the app has completed initial setup
> WHEN the user opens the app
> THEN camera viewfinder displays within 1 second, record control visible, camera ready


</details>

---

#### F1.S4: Denied permissions degrade gracefully

**Requirements:**
- Denying a permission does not break unrelated features (e.g. video still works without audio, audio works without video, etc) (Beta/MVP can simplify to camera/audio doesn't work without both)
- App explains what is limited and how to re-enable

<details>
<summary>Acceptance Criteria</summary>

> GIVEN the user denies a device permission
> WHEN they continue using the app
> THEN unrelated features remain functional; app explains what is limited and how to re-enable


</details>

---

### F2: Account Lifecycle

**User Need:** When I update, reinstall, or log out of the app, I need my recordings and shared contacts to survive without manual intervention.
**Success Metric:** Normal lifecycle operations never lose recordings, keys, or contacts.
**Primary Problem:** [[#P4: Evidence Survives Device Loss|P4]]

| ID | Story | Phase | State |
|---|---|---|---|
| F2.S1 | [[#F2.S1: App updates preserve local state\|App updates preserve local state]] | Beta | 🟡 |
| F2.S2 | [[#F2.S2: App deletion preserves recordings and local state\|App deletion preserves recordings and local state]] | Beta | 🟡 |
| F2.S3 | [[#F2.S3: Logout cancels background operations and preserves local state\|Logout cancels background operations and preserves local state]] | Beta | ✅ |

---

#### F2.S1: App updates preserve local state

🟡 **Needs Input**

**Requirements:**
- App updates preserve user login, local recordings, contacts, encryption keys, pending uploads, and settings

<details>
<summary>Acceptance Criteria</summary>

> GIVEN the user updates the app to a new version
> WHEN the update completes and the app launches
> THEN login, recordings, contacts, keys, pending uploads, and settings are intact and functional


</details>

---

#### F2.S2: App deletion preserves recordings and local state

🟡 **Needs Input**

**Implements:** TR-CRYPTO-REC-5 · D6, D7

**Requirements:**
- Videos stored locally remain accessible in the camera roll or file system after app deletion unless otherwise required by the OS
- Reinstalling + logging in restores local recordings, contacts, keys, pending uploads, and settings to the app. This may require the recovery key

<details>
<summary>Acceptance Criteria</summary>

> **App removed**
> GIVEN the user deletes the app
> WHEN the app is removed
> THEN local videos remain accessible; reinstall + login restores all state

> **Explicit data deletion**
> GIVEN the user deletes the app and chooses to delete all app data
> WHEN the app is reinstalled
> THEN the user starts fresh with no local state


</details>

---

#### F2.S3: Logout cancels background operations and preserves local state

**Implements:** TR-CRYPTO-VAULT-5, TR-API-AUTH-4 · D24

**Requirements:**
- Logout cancels all background uploads and terminates server session
- Encrypted recordings and keys persist in secure storage after logout
- Re-login resumes upload queue
- Deleting app + app data deletes all content

<details>
<summary>Acceptance Criteria</summary>

> GIVEN the user initiates logout
> WHEN logout completes
> THEN background uploads cancelled, server session terminated, but encrypted recordings and keys persist in secure storage; re-login resumes uploads



</details>

---

### F3: Recovery

**User Need:** When I set up the app I need a safety net for device loss, and when I lose my device I need to restore everything.
**Success Metric:** Recovery key restores all videos, contacts, and shares. Setup completes within onboarding.
**Journey:** J1: Setup, J4: Manage
**Primary Problem:** [[#P4: Evidence Survives Device Loss|P4]]

| ID    | Story                                                                                                                                            | Phase | State |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----- | ----- |
| F3.S1 | [[#F3.S1: I receive a recovery code that is the only way to restore my data\|I receive a recovery code that is the only way to restore my data]] | Beta  | ✅     |
| F3.S2 | [[#F3.S2: I can restore all my recordings and contacts on a new device\|I can restore all my recordings and contacts on a new device]]           | Beta  | ✅     |

> [!warning] Accepted limitations
> - **Lost recovery code + lost device = permanent evidence loss.** No backdoor, no server override, no social recovery. This is by design — any recovery backdoor would be a backdoor for adversaries. Onboarding must communicate this unambiguously.
> - **Local-only recordings and un-uploaded chunks are not recoverable.** Only content that reached the server before device loss can be restored. Communicated during onboarding (chunk-loss warning).

---

#### F3.S1: I receive a recovery code that is the only way to restore my data

**When** I create my account, **I need** to receive a recovery code and understand that it is the only way to restore my data if I lose my device, **so that** I take saving it seriously.

**Implements:** TR-CRYPTO-REC-1, TR-CRYPTO-REC-2, TR-CRYPTO-REC-3 · D6

**Requirements:**
- Recovery code generated during account creation, displayed exactly once with a copy button
- Never shown again, never stored by app or server
- No server-side reset, no social recovery, no alternative path exists
- User must explicitly confirm they have saved the code before proceeding
- Onboarding clearly communicates: lose this code + lose your device = lose everything

<details>
<summary>Acceptance Criteria</summary>

> **Key display**
> GIVEN the user completes account creation
> WHEN the recovery key step is reached
> THEN a recovery code is generated, displayed once with copy button; not stored in app or server

> **Skip prevention**
> GIVEN the recovery code is displayed
> WHEN the user attempts to proceed without confirming
> THEN explicit confirmation required, warning it cannot be shown again

</details>

---

#### F3.S2: I can restore all my recordings and contacts on a new device

**When** I lose my device, **I need** to enter my recovery code on a new device and get back all my cloud-stored recordings, contacts, and shares, **so that** device loss doesn't mean evidence loss.

**Implements:** TR-CRYPTO-REC-4, TR-CRYPTO-REC-5, TR-CRYPTO-REC-6, TR-API-REC-1, TR-API-REC-2 · D6, D7, D27

**Requirements:**
- Recovery via email + recovery code restores: cloud-stored encrypted recordings, trusted contact relationships, active share links, app settings
- Recovery happens entirely on the new device — the server cannot assist, bypass, or observe the recovery process

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a user has lost their device or reinstalled
> WHEN they initiate recovery with email and recovery code on a new device
> THEN the system restores all cloud-stored recordings, contacts, shares, and settings

</details>

---

### F4: Trusted Contacts

**User Need:** When I share sensitive footage, I need to choose exactly who can see it and manage those relationships over time.
**Success Metric:** No party other than sender and receiver can ever access content, including the platform operator under compulsion.
**Journey:** J1: Setup, J4: Manage
**Primary Problem:** [[#P3: Protect the User|P3]] (key exchange, graph protection, revocation), [[#P4: Evidence Survives Device Loss|P4]] (invite, auto-share, view, manage)

| ID | Story | Phase | State | Problem |
|---|---|---|---|---|
| F4.S1 | [[#F4.S1: I can share with someone in minimum taps using familiar patterns\|I can share with someone in minimum taps]] | Beta | ✅ | P4 |
| F4.S1b | [[#F4.S1b: Share links are single-use and expire\|Share links are single-use and expire]] | Beta | ✅ | P3 |
| F4.S1c | [[#F4.S1c: Pending contacts do not have access to my recordings\|Pending contacts do not have access]] | Beta | ✅ | P3 |
| F4.S1d | [[#F4.S1d: I can only have a limited number of trusted contacts\|Contact limit enforced]] | Beta | ✅ | P4 |
| F4.S2 | [[#F4.S2: Contact without app directed to install\|Contact without app directed to install]] | Beta | ✅ | P4 |
| F4.S3 | [[#F4.S3: Contact accepts invitation and can view my recordings\|My contact can accept without understanding the system]] | Beta | ✅ | P3, P4 |
| F4.S4 | [[#F4.S4: Recordings automatically accessible to contacts\|Recordings automatically accessible to contacts]] | Beta | ✅ | P4 |
| F4.S5 | [[#F4.S5: Contact views shared recordings in-app\|Contact views shared recordings in-app]] | Beta | ✅ | P4 |
| F4.S6 | [[#F4.S6: Recorder views and manages contacts\|Recorder views and manages contacts]] | Beta | ✅ | P4 |
| F4.S7 | [[#F4.S7: I can revoke sharing so a removed contact loses server access and cannot decrypt future recordings\|I can revoke sharing and cut off future access]] | Beta | ✅ | P3 |
| F4.S8 | [[#F4.S8: Recorder shares footage with connected org\|Recorder shares footage with connected org]] | Org Beta | 📦 | P7 |
| F4.S9 | [[#F4.S9: Only the intended recipient can redeem a share link\|Only the intended recipient can redeem a share link]] | Beta | ✅ | P3 |
| F4.S10 | [[#F4.S10: Intercepting a share link does not enable access to my videos\|Intercepting a share link does not enable access to my videos]] | Beta | ✅ | P3 |
| F4.S11 | [[#F4.S11: Only the people I shared with can see my videos and their metadata\|Only the people I shared with can see my videos and their metadata]] | Beta | ✅ | P3 |
| F4.S12 | [[#F4.S12: A compromised contact does not expose content shared with my other contacts\|A compromised contact does not expose others]] | Beta | ✅ | P3 |

---

#### F4.S1: I can share with someone in minimum taps using familiar patterns

**When** I want to share my recordings with someone I trust, **I need** to do it in the minimum number of taps using patterns I already know, with no special knowledge required, **so that** sharing isn't something I have to learn or think about under stress.

**Implements:** TR-CRYPTO-SHARE-2, TR-API-INBOX-1 · D8

**Requirements:**
- Sharing requires minimum taps: pick contact → share sheet → done
- No explanation of encryption, keys, or system internals required at any step
- Uses platform-native contacts picker and share sheet — no custom workflows to learn
- Recipient and message pre-filled after mechanism selected
- Cancelling share sheet creates no invitation, consumes no slot

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a recorder wants to add a trusted contact
> WHEN they initiate an invitation
> THEN contacts picker opens → share sheet with pre-filled message → done in minimum taps

> **Cancelled**
> GIVEN the recorder opens the share sheet
> WHEN they cancel without sending
> THEN no invitation created, no slot consumed

</details>

---

#### F4.S1b: Share links are single-use and expire

**When** I send a share link, **I need** it to expire and become unusable after it's been claimed or after a time limit, **so that** a stale or forwarded link can't be used later by someone I didn't intend.

**Implements:** TR-API-INBOX-2, TR-API-INBOX-5

**Requirements:**
- App generates a single-use invite link
- Invitations expire after 72 hours
- Cannot be reused after expiry or claim

<details>
<summary>Acceptance Criteria</summary>

> GIVEN an invitation has been sent
> WHEN the link is claimed or 72 hours pass
> THEN the link is permanently dead — reuse produces an opaque error

</details>

---

#### F4.S1c: Pending contacts do not have access to my recordings

**When** I've sent an invitation but my contact hasn't accepted yet, **I need** them to have no access to my recordings during that window, **so that** an unclaimed invitation doesn't grant premature access.

**Implements:** TR-CRYPTO-SHARE-1 · D22

**Requirements:**
- Contact appears as "Pending" until accepted
- Recordings made while contact is pending are NOT accessible to that contact

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a contact is in "Pending" state
> WHEN new recordings are created
> THEN the pending contact has no access to those recordings

</details>

---

#### F4.S1d: I can only have a limited number of trusted contacts

**When** I've reached my contact limit, **I need** the app to tell me clearly and let me manage existing contacts, **so that** I understand the constraint and can act on it.

**Implements:** TR-API-INBOX-1

**Requirements:**
- Maximum active trusted contacts enforced (server-side config, default: 5)
- App explains the limit and offers to manage existing contacts

<details>
<summary>Acceptance Criteria</summary>

> GIVEN the recorder has reached maximum active contacts
> WHEN they attempt to add another
> THEN the app explains the limit and offers to manage existing contacts

</details>

---

#### F4.S2: Contact without app directed to install

**Implements:** TR-PLAT-DEEP-1

**Requirements:**
- Share link opened without app installed directs to platform app store
- After install and registration, share completes automatically

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a trusted contact receives a share link
> WHEN they open the link without the app installed
> THEN directed to app store; after install and registration, share completes


</details>

---

#### F4.S3: Contact accepts invitation and can view my recordings

**When** my contact receives a share link, **I need** them to tap it and be connected without understanding how the system works, **so that** non-technical contacts (a parent, a lawyer, a partner) can accept without help.

**Implements:** TR-CRYPTO-SHARE-4, TR-API-INBOX-2, TR-API-INBOX-3, TR-API-INBOX-5 · D8

**Requirements:**
- Tapping the link is the only action required — no instructions to read, no concepts to understand
- Confirmation is a single tap with clear, plain-language explanation of what they're agreeing to
- No reference to encryption, keys, or technical concepts in the acceptance flow
- Invitation consumed, cannot be claimed by anyone else
- Already-claimed, expired, and nonexistent invitations produce **identical** error messages
- Contact can view recordings shared from this point forward

<details>
<summary>Acceptance Criteria</summary>

> **Happy path**
> GIVEN a contact has the app and receives an invite link
> WHEN they tap the link
> THEN key exchange completes with one confirmation tap; invitation consumed

> **Oracle safety**
> GIVEN the invitation is already claimed, expired, or nonexistent
> WHEN a user taps the link
> THEN identical error message regardless of reason


</details>

---

#### F4.S4: Recordings automatically accessible to contacts

**Implements:** TR-CRYPTO-SHARE-1 · D22

**Requirements:**
- New recordings automatically accessible to all active contacts without per-video user action
- Each recording's key is independently wrapped per contact — the server holds only opaque wrapped blobs per inbox
- Pending contacts at recording time do NOT gain access
- Recorder not prompted or notified per-recording

<details>
<summary>Acceptance Criteria</summary>

> GIVEN one or more active trusted contacts
> WHEN a new recording is created
> THEN automatically accessible to all active contacts; pending contacts excluded

> [!note]
> D22 (before-the-fact sharing). No per-video share action exists.


</details>

---

#### F4.S5: Contact views shared recordings in-app

**Implements:** TR-CRYPTO-CHUNK-4, TR-API-INBOX-6

**Requirements:**
- Shared recordings appear in contact's feed without recorder action
- Full fidelity playback
- Provenance metadata visible (timestamp, location, device, signature)
- Push notification when new recordings available
- Decryption failures show generic "unavailable" error, no cause revealed

<details>
<summary>Acceptance Criteria</summary>

> **Playback**
> GIVEN a recording has been shared
> WHEN the contact opens the app
> THEN recording appears in feed, playable with full fidelity, provenance visible

> **Decryption failure**
> GIVEN a shared recording cannot be decrypted
> WHEN the contact attempts playback
> THEN generic "unavailable" error, cause not revealed

> [!note]
> In-app viewer for MVP. Web viewer is post-MVP.


</details>

---

#### F4.S6: Recorder views and manages contacts

**Requirements:**
- Each contact's status (Pending / Active) visible on contacts screen
- Recorder can stop sharing with any active contact
- No per-video share management; all recordings shared with all active contacts

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a recorder has trusted contacts
> WHEN they open the contacts screen
> THEN each contact's status visible; can stop sharing with any active contact


</details>

---

#### F4.S7: I can revoke sharing so a removed contact loses server access and cannot decrypt future recordings

**When** I no longer trust a contact, **I need** to stop sharing such that they lose server access to my videos and their existing key cannot decrypt any recordings I make after removal, **so that** I can cut off a compromised or untrusted contact.

**Implements:** TR-API-INBOX-7, TR-CRYPTO-SHARE-5 · D8, D11

**Requirements:**
- Removing a contact invalidates pending share links immediately
- Removed contact loses server-based access immediately
- Removed contact's existing key cannot decrypt recordings made after removal
- Contact slot freed
- Both recorder's and removed contact's apps reflect the change
- **Already-downloaded content cannot be revoked** — the contact retains any content they already downloaded. This is a fundamental property, not a limitation to fix.
- UX uses "Stop sharing" not "Revoke" — honestly communicates the forward-only property

<details>
<summary>Acceptance Criteria</summary>

> **Removal**
> GIVEN an active trusted contact
> WHEN the recorder removes the contact
> THEN share links invalidated, server access revoked, future recordings not wrapped for this contact, both apps updated, slot freed

> **Future recordings**
> GIVEN a contact has been removed
> WHEN new recordings are created
> THEN the removed contact's key cannot decrypt them

> **Forward-only**
> GIVEN a removed contact has already downloaded copies
> THEN those copies remain on the contact's device

> [!note]
> D8, D11. UX: "Stop sharing" not "Revoke" — honestly communicates forward-only limitation.

</details>

---

#### F4.S8: Recorder shares footage with connected org

📦 **Placeholder** — Org Beta

**Requirements:**
- Recordings accessible to connected org following same automatic model as trusted contacts

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a recorder is connected to an organization
> WHEN recordings are created
> THEN accessible to the org via automatic sharing model

> [!warning]
> Mechanism TBD. Org-specific access model out of scope for this document.


</details>

---

#### F4.S9: Only the intended recipient can redeem a share link

**When** I send a share link, **I need** only the person I sent it to to be able to use it, **so that** a forwarded or intercepted link doesn't let someone else into my recordings.

**Implements:** TR-API-INBOX-5 · D8

**Requirements:**
- Share links are single-use — once claimed, the link is dead
- Claimed, expired, and nonexistent links produce identical errors (no information leakage)

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a share link has been sent
> WHEN someone other than the intended recipient attempts to claim it (after it's been claimed)
> THEN the link fails with the same error as an expired or nonexistent link

</details>

---

#### F4.S10: Intercepting a share link does not enable access to my videos

**When** someone intercepts or eavesdrops on my share link in transit, **I need** that interception alone to be insufficient to decrypt my videos, **so that** network surveillance doesn't compromise my evidence.

**Implements:** TR-CRYPTO-SHARE-2, TR-CRYPTO-SHARE-3 · D8

**Requirements:**
- The share link alone does not contain enough information to decrypt video content
- Decryption requires the recipient's private key, which never leaves their device

<details>
<summary>Acceptance Criteria</summary>

> GIVEN an adversary intercepts a share link
> WHEN they attempt to use it to decrypt video content
> THEN decryption fails — the link does not contain the recipient's private key

</details>

---

#### F4.S11: Only the people I shared with can see my videos and their metadata

**When** my recordings are stored on the server and shared with my contacts, **I need** only my chosen contacts to be able to see the video and its metadata (location, timestamps, device info), **so that** the server operator, law enforcement, or any other party cannot view my evidence without access to a contact's device.

**Implements:** TR-CRYPTO-SHARE-1, TR-CRYPTO-SHARE-3, TR-CRYPTO-VAULT-1 · D5, D8, D24

**Requirements:**
- Video content and provenance metadata are encrypted end-to-end between recorder and each contact
- The server stores only opaque encrypted blobs — it cannot read video or metadata
- Each contact's access is cryptographically independent

<details>
<summary>Acceptance Criteria</summary>

> GIVEN recordings shared with contacts A and B
> WHEN the server operator or any third party attempts to view content or metadata
> THEN they see only encrypted blobs — content and metadata are readable only by A and B using their respective private keys

</details>

---

#### F4.S12: A compromised contact does not expose content shared with my other contacts

**When** one of my contacts' devices is seized or compromised, **I need** that compromise limited to that one contact's access, **so that** my other contacts' access — and the recordings shared with them — remain safe.

**Implements:** TR-CRYPTO-SHARE-3, TR-CRYPTO-SHARE-6 · D8

**Requirements:**
- Each contact relationship is cryptographically independent
- Compromise of one contact's key material does not enable access to content wrapped for other contacts

<details>
<summary>Acceptance Criteria</summary>

> GIVEN contact A's device is compromised
> WHEN the adversary extracts contact A's key material
> THEN they can access only recordings shared with contact A — not recordings shared with contacts B or C

</details>

> [!warning] Accepted limitation: Timing correlation
> The server can observe that multiple inboxes receive wrapped keys for the same video at approximately the same time. This allows inference that those inboxes share a recorder. Full graph protection requires anonymous upload (not yet implemented — see SR-GRAPH-1 through SR-GRAPH-6).

---

### F5: Recording

**User Need:** When something is happening, I need to capture it, and know it will survive.
**Success Metric:** Intent to capture → active recording in under 1 second. Emergency footage reaches server in real-time. Recording never stops due to upload state, storage, or mode switch.
**Journey:** J2: Record
**Primary Problem:** [[#P2: Easy to Use|P2]] (S1–S3), [[#P4: Evidence Survives Device Loss|P4]] (S4–S19)

| ID | Story | Phase | State | Problem |
|---|---|---|---|---|
| F5.S1 | [[#F5.S1: Camera ready within 1 second\|Camera ready within 1s]] | Beta | ✅ | P2 |
| F5.S2 | [[#F5.S2: One tap starts capture\|One tap starts capture]] | Beta | ✅ | P2 |
| F5.S3 | [[#F5.S3: Long press stops recording\|Long press stops recording]] | Beta | 🟡 | P2 |
| F5.S4 | [[#F5.S4: Quick-start without opening app\|Quick-start without opening app]] | Beta | 🟡 | P4 |
| F5.S5 | [[#F5.S5: Recording mode always visible\|Recording mode always visible]] | Beta | ✅ | P4 |
| F5.S6 | [[#F5.S6: Documentation mode local only\|Documentation mode: local only]] | Beta | ✅ | P4 |
| F5.S7 | [[#F5.S7: Emergency real-time streaming\|Emergency: real-time streaming]] | Beta | ✅ | P4 |
| F5.S8 | [[#F5.S8: Auto-retry on connectivity loss\|Auto-retry on connectivity loss]] | Beta | ✅ | P4 |
| F5.S9 | [[#F5.S9: Background upload continues\|Background upload continues]] | Beta | ✅ | P4 |
| F5.S10 | [[#F5.S10: Doc to emergency without interruption\|Doc → emergency without interruption]] | Beta | ✅ | P4 |
| F5.S11 | [[#F5.S11: Pre-event buffer on escalation\|Pre-event buffer on escalation]] | Post-Beta | ✅ | P4 |
| F5.S12 | [[#F5.S12: Resolution downgrade before frame drop\|Resolution downgrade before frame drop]] | Post-Beta | ✅ | P4 |
| F5.S13 | [[#F5.S13: Recording continues regardless of upload\|Recording continues regardless of upload]] | Beta | ✅ | P4 |
| F5.S14 | [[#F5.S14: Emergency to doc requires stop\|Emergency → doc requires stop]] | Beta | — | P4 |
| F5.S15 | [[#F5.S15: Stop shows footage status\|Stop shows footage status]] | Beta | ✅ | P2 |
| F5.S16 | [[#F5.S16: Server validates integrity\|Server validates integrity]] | Beta | ✅ | P4 |
| F5.S17 | [[#F5.S17: Server validates provenance\|Server validates provenance]] | Post-Beta | ✅ | P5 |
| F5.S18 | [[#F5.S18: Metadata transmitted on emergency activation\|Metadata transmitted on emergency activation]] | Post-Beta | ✅ | P6 |
| F5.S19 | [[#F5.S19: Low storage handled without stopping\|Low storage handled without stopping]] | Beta | ✅ | P4 |

---

#### F5.S1: Camera ready within 1 second

**Requirements:**
- App opens with camera viewfinder active, record control usable, camera capable of capturing frames — within 1 second of tapping app icon

<details>
<summary>Acceptance Criteria</summary>

> GIVEN the app has completed initial setup
> WHEN the user taps the app icon
> THEN viewfinder active, record control usable, camera ready — within 1 second


</details>

---

#### F5.S2: One tap starts capture

**Requirements:**
- Video and audio capture begin within 200ms of tapping record control
- Visual indicator and haptic feedback confirm capture start
- Record button: prominent, bottom center, reachable with one thumb, no navigation required

<details>
<summary>Acceptance Criteria</summary>

> GIVEN the camera viewfinder is active
> WHEN the user taps the record control
> THEN capture begins within 200ms, confirmed by visual indicator and haptic feedback


</details>

---

#### F5.S3: Long press stops recording

🟡 **Needs Input**

**Requirements:**
- Stopping requires holding the button for 1–2 seconds
- Audible and haptic feedback confirm stop

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a recording is active
> WHEN the recorder holds the button for the required duration
> THEN recording stops with audible and haptic confirmation

> [!warning] Needs resolution
> Hold duration: 1 second or 2 seconds?


</details>

---

#### F5.S4: Quick-start without opening app

**Requirements:**
- Home screen widget, shortcut, or OS automation starts emergency recording immediately
- App guides users through widget/shortcut setup from settings if not automatically configured

<details>
<summary>Acceptance Criteria</summary>

> **Widget/shortcut configured**
> GIVEN a widget, shortcut, or automation is configured
> WHEN the user activates it
> THEN app opens, recording starts in emergency mode — no UI navigation

> **Not configured**
> GIVEN no widget or shortcut is configured
> WHEN the user wants quick-start access
> THEN settings guides them through setup

> [!warning] Needs resolution
> Mechanism: (1) Custom widget per platform. (2) iOS Shortcuts / Android Quick Settings tile. (3) Lock screen action.


</details>

---

#### F5.S5: Recording mode always visible

**Requirements:**
- Current mode (Documentation or Emergency) displayed prominently during recording
- Distinct visual treatment per mode

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a recording is in progress
> WHEN the user views the recording interface
> THEN current mode displayed prominently with distinct visual treatment


</details>

---

#### F5.S6: Documentation mode local only

**Requirements:**
- Documentation mode saves video locally only
- Provenance metadata attached (timestamps, GPS, device info, signature)
- NOT encrypted, NOT uploaded, NOT accessible to trusted contacts
- Upload bandwidth and server storage unaffected
- Transition to emergency mode is immediate, no confirmation gate

<details>
<summary>Acceptance Criteria</summary>

> **Local recording**
> GIVEN the recorder wants to document without upload
> WHEN they record in documentation mode
> THEN video saved locally with provenance; not encrypted, not uploaded, not shared

> **Mode switch**
> GIVEN documentation mode is active
> WHEN they transition to emergency mode
> THEN switches to full emergency behavior (encrypt, upload, notify) immediately, no confirmation


</details>

---

#### F5.S7: Emergency real-time streaming

**Implements:** TR-CRYPTO-CHUNK-1, TR-CRYPTO-CHUNK-2, TR-CRYPTO-CHUNK-3, TR-API-VID-1, TR-API-VID-2 · D28

**Requirements:**
- In emergency mode, encrypted segments uploaded immediately when network available

<details>
<summary>Acceptance Criteria</summary>

> GIVEN emergency mode active and network available
> WHEN a new encrypted segment is ready
> THEN uploaded immediately

> [!note]
> Target segment duration: 2 seconds (evaluate after load testing).


</details>

---

#### F5.S8: Auto-retry on connectivity loss

**Implements:** TR-PLAT-NET-1

**Requirements:**
- Segments queued locally in order during connectivity loss
- Retry automatically with exponential backoff when connectivity returns

<details>
<summary>Acceptance Criteria</summary>

> GIVEN emergency mode and intermittent/lost connectivity
> WHEN connectivity returns
> THEN queued segments retried automatically with exponential backoff, in order


</details>

---

#### F5.S9: Background upload continues

**Implements:** TR-PLAT-BG-1, TR-PLAT-BG-2

**Requirements:**
- Queued uploads continue in order when app backgrounded or closed, using standard OS paradigms

<details>
<summary>Acceptance Criteria</summary>

> GIVEN video queued for upload
> WHEN the app is backgrounded or closed
> THEN uploads continue in order via standard OS background mechanisms


</details>

---

#### F5.S10: Doc to emergency without interruption

**Requirements:**
- Mode switch does not interrupt capture
- Upload pipeline activates; all subsequent segments stream to server
- No frames lost during transition

<details>
<summary>Acceptance Criteria</summary>

> GIVEN documentation mode, recording active
> WHEN recorder activates emergency mode
> THEN capture continues uninterrupted, upload pipeline activates, subsequent segments streamed; no frames lost


</details>

---

#### F5.S11: Pre-event buffer on escalation

**Requirements:**
- On escalation from documentation to emergency, preceding 30 seconds of buffered footage prepended to emergency stream

<details>
<summary>Acceptance Criteria</summary>

> GIVEN recording in documentation mode
> WHEN recorder escalates to emergency mode
> THEN preceding 30 seconds prepended to emergency stream and uploaded with first segments

> [!note]
> 30-second duration configurable. Requires rolling buffer in memory during documentation mode.


</details>

---

#### F5.S12: Resolution downgrade before frame drop

**Requirements:**
- Resolution downgrades in steps: 1080p → 720p → 480p → Audio only
- Frame rate maintained during resolution reduction
- Frames never dropped until minimum resolution reached

<details>
<summary>Acceptance Criteria</summary>

> GIVEN emergency streaming over degraded network
> WHEN bandwidth drops below threshold
> THEN resolution reduces in steps while maintaining frame rate; frames never dropped until minimum resolution


</details>

---

#### F5.S13: Recording continues regardless of upload

**Implements:** TR-PLAT-BG-1

**Requirements:**
- Local capture continues uninterrupted, no frame loss, during any upload failure, network loss, or server error
- No user-visible error that could cause recorder to stop

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a recording is active
> WHEN any upload failure, network loss, or server error occurs
> THEN local capture continues uninterrupted, no frame loss, no user-visible error


</details>

---

#### F5.S14: Emergency to doc requires stop

**Requirements:**
- Emergency mode cannot be ended while recording is active
- User must stop recording and start a new one

<details>
<summary>Acceptance Criteria</summary>

> GIVEN emergency mode, recording active
> WHEN recorder attempts to end emergency mode
> THEN mode does not change; user must stop recording and start a new one

> [!note]
> Simplification for Beta. UX must indicate this constraint.


</details>

---

#### F5.S15: Stop shows footage status

**Requirements:**
- After stopping emergency recording, UI shows: uploading (with progress) or uploaded (with confirmation)
- Upload status persists until complete
- Uploaded status persists until user activates camera or navigates away

<details>
<summary>Acceptance Criteria</summary>

> GIVEN emergency recording stopped
> WHEN capture ends
> THEN UI shows upload progress or completion confirmation; persists until complete or user navigates away


</details>

---

#### F5.S16: Server validates integrity

**Implements:** TR-API-VID-2

**Requirements:**
- Server verifies hash of each uploaded segment
- Valid → co-signed, receipt confirmed
- Invalid → rejected, retransmission requested

<details>
<summary>Acceptance Criteria</summary>

> **Valid**
> GIVEN server receives an uploaded segment
> WHEN hash is verified
> THEN co-signed and receipt confirmed

> **Invalid**
> GIVEN server receives an uploaded segment
> WHEN hash verification fails
> THEN rejected, retransmission requested


</details>

---

#### F5.S17: Server validates provenance

**Implements:** TR-CRYPTO-SIGN-3 · D2

**Requirements:**
- Server verifies device identity of each uploaded segment
- Valid → co-signed, receipt confirmed
- Invalid device identity → permanent rejection

<details>
<summary>Acceptance Criteria</summary>

> **Valid**
> GIVEN server receives an uploaded segment
> WHEN device identity is verified
> THEN co-signed and receipt confirmed

> **Invalid**
> GIVEN server receives an uploaded segment
> WHEN device identity verification fails
> THEN permanently rejected


</details>

---

#### F5.S18: Metadata transmitted on emergency activation

**Implements:** TR-CRYPTO-PROV-1, TR-CRYPTO-SIGN-1 · D4, D13

**Requirements:**
- On emergency activation, encrypted date/time, GPS coordinates, and device ID transmitted as signed metadata packet before first video segment

<details>
<summary>Acceptance Criteria</summary>

> GIVEN recorder activates emergency mode
> WHEN mode transition occurs
> THEN signed metadata packet (encrypted date/time, GPS, device ID) transmitted before first video segment

> [!note]
> Proof-of-event-start even if no video is ever uploaded.


</details>

---

#### F5.S19: Low storage handled without stopping

**Requirements:**
- App warns user when device storage drops below configurable threshold during recording
- App reduces local storage use and continues recording

<details>
<summary>Acceptance Criteria</summary>

> GIVEN device storage drops below threshold during recording
> WHEN threshold crossed
> THEN app warns user, reduces local storage use, continues recording


</details>

---

### F6: Encryption

**User Need:** When my footage is stored or transmitted, I need it unreadable to anyone I haven't chosen — including the server operator, even under compulsion.
**Success Metric:** No party without the correct key material can access video content.
**Journey:** J2: Record, J7: System Privacy
**Primary Problem:** [[#P3: Protect the User|P3]]

| ID | Story | Phase | State |
|---|---|---|---|
| F6.S1 | [[#F6.S1: My recordings are encrypted before they leave my device\|My recordings are encrypted before they leave my device]] | Beta | ✅ |
| F6.S2 | [[#F6.S2: One compromised recording does not expose my other recordings\|One compromised recording does not expose my other recordings]] | Beta | ✅ |
| F6.S3 | [[#F6.S3: The server operator cannot access my content even if compelled\|The server operator cannot access my content even if compelled]] | Beta | ✅ |
| F6.S4 | [[#F6.S4: Documentation mode recordings stay local and unencrypted\|Documentation mode recordings stay local and unencrypted]] | Beta | ✅ |

> [!warning] Accepted limitation: No forward secrecy
> The library key is long-lived. Compromise of the library key exposes all recordings (past, present, future until a new account is created). No key rotation mechanism exists. This is an accepted tradeoff — forward secrecy would require re-wrapping all existing video keys on rotation, which conflicts with the server-can't-decrypt property.

---

#### F6.S1: My recordings are encrypted before they leave my device

**When** I record in emergency mode, **I need** the video encrypted before it leaves my device, **so that** anyone who intercepts it in transit or accesses the server sees only encrypted data.

**Implements:** TR-CRYPTO-CHUNK-1, TR-CRYPTO-CHUNK-2, TR-CRYPTO-CHUNK-3 · D28

**Requirements:**
- Content is encrypted on-device before any network transmission
- No plaintext video or metadata ever leaves the device

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a video segment is ready for upload
> WHEN it enters the upload pipeline
> THEN it is encrypted on-device before any network transmission

</details>

---

#### F6.S2: One compromised recording does not expose my other recordings

**When** one of my recordings is somehow compromised, **I need** that compromise contained to just that recording, **so that** the rest of my evidence remains safe.

**Implements:** TR-CRYPTO-VAULT-4, TR-CRYPTO-CHUNK-1 · D28

**Requirements:**
- Compromise of one recording's key does not expose any other recording
- Each recording is encrypted independently

<details>
<summary>Acceptance Criteria</summary>

> GIVEN multiple recordings exist
> WHEN one recording's encryption key is compromised
> THEN no other recording is decryptable from that key alone

</details>

---

#### F6.S3: The server operator cannot access my content even if compelled

**When** the server operator is subpoenaed or compelled to hand over my data, **I need** them to be unable to decrypt my content, **so that** legal compulsion against the operator does not compromise my evidence.

**Implements:** TR-CRYPTO-VAULT-1 · D5, D24

**Requirements:**
- The server never possesses or sees the keys necessary to decrypt video content
- The operator cannot be compelled to produce decryption keys (they don't have them)
- The operator cannot be compelled to begin logging decryption keys going forward (keys never pass through the server)
- A subpoena yields only opaque encrypted blobs

<details>
<summary>Acceptance Criteria</summary>

> GIVEN encrypted recordings stored on the server
> WHEN the server operator is compelled to produce content
> THEN they can only produce encrypted blobs they cannot decrypt — they have never seen the library key, video keys, or chunk keys

</details>

---

#### F6.S4: Documentation mode recordings stay local and unencrypted

**When** I record in documentation mode, **I need** the video saved locally without encryption or upload, **so that** I can document without network dependency, and my documentation recordings don't consume upload bandwidth or server storage.

**Requirements:**
- Documentation mode saves video locally only, with provenance metadata attached
- Content is NOT encrypted, NOT uploaded, NOT shared with trusted contacts
- Transition to emergency mode applies encryption from that point forward (see F5.S10)

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a recording in documentation mode
> WHEN it is saved
> THEN video stored locally with provenance but without encryption; not uploaded; not accessible to contacts

> [!note]
> Documentation mode recordings are not recoverable via recovery code (local-only). See F3.S5.

</details>

---

### F7: Provenance and Verification

**User Need:** When my footage is challenged as fake or manipulated, I need proof that stands up without relying on my word.
**Success Metric:** Any challenge to authenticity answered with mathematical proof. Anyone can independently verify.
**Journey:** J2: Record, J6: Export
**Primary Problem:** [[#P5: Evidence is Credible|P5]]

| ID | Story | Phase | State |
|---|---|---|---|
| F7.S1 | [[#F7.S1: Provenance metadata attached at capture\|Provenance metadata attached at capture]] | Beta | ✅ |
| F7.S2 | [[#F7.S2: Cryptographically signed at capture\|Cryptographically signed at capture]] | Beta | ✅ |
| F7.S3 | [[#F7.S3: Tamper-evident completeness proof\|Tamper-evident completeness proof]] | Beta | ✅ |
| F7.S4 | [[#F7.S4: Device attestation\|Device attestation]] | Beta | 🟡 |
| F7.S5 | [[#F7.S5: C2PA content credentials\|C2PA content credentials]] | Post-Beta | ✅ |
| F7.S6 | [[#F7.S6: Continuous sensor data for presence proof\|Continuous sensor data for presence proof]] | Post-Beta | ✅ |
| F7.S7 | [[#F7.S7: Open-source verification tool\|Open-source verification tool]] | Org Beta | ✅ |

---

#### F7.S1: Provenance metadata attached at capture

**Implements:** TR-CRYPTO-PROV-1, TR-CRYPTO-PROV-2, TR-CRYPTO-PROV-3, TR-CRYPTO-PROV-4 · D4, D13

**Requirements:**
- Each segment includes:
  - OS-derived timestamp
  - GPS-derived timestamp
  - Server time (synced at app open or recording start)
  - GPS coordinates
  - Device ID
  - Camera configuration (resolution, codec, orientation)
  - Network-derived location signals (wifi BSSID, carrier ID)

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a video segment is created
> WHEN metadata is attached
> THEN all listed provenance fields included


</details>

---

#### F7.S2: Cryptographically signed at capture

**Implements:** TR-CRYPTO-SIGN-1, TR-CRYPTO-SIGN-2 · D2, D13

**Requirements:**
- Each segment signed by device at capture (maybe self-signed device cert, using secure enclave?)
- Server adds co-signature on receipt

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a segment and its metadata are finalized
> WHEN prepared for upload
> THEN signed by device; server adds co-signature on receipt


</details>

---

#### F7.S3: Tamper-evident completeness proof

**Implements:** D13

**Requirements:**
- Completeness proof generated when recording finalized
- Any missing, reordered, or altered segment is provably detectable

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a recording of multiple segments
> WHEN finalized
> THEN completeness proof generated; any missing, reordered, or altered segment detectable

> [!note]
> Implementation: Merkle tree over segment hashes, root signed with device key. See D13.


</details>

---

#### F7.S4: Device attestation

🟡 **Needs Input**

**Implements:** D13

**Requirements:**
- Each recording includes device attestation token and app version string
- Attestation verifies real device running authentic app

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a recording is created
> WHEN provenance metadata assembled
> THEN attestation token and app version included, verifying real device + authentic app

> [!warning] Needs resolution
> Android Play Integrity or iOS App Attest. See D13.


</details>

---

#### F7.S5: C2PA content credentials

- Exported recordings include C2PA content credentials verifiable by any compliant tool

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a recording is exported
> WHEN the export file is generated
> THEN includes C2PA content credentials verifiable by any compliant tool


</details>

---

#### F7.S6: Continuous sensor data for presence proof

**Requirements:**
- Accelerometer and gyroscope readings continuously sampled during recording
- Embedded in metadata as physical presence proof

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a recording is active
> WHEN sensor data is available
> THEN accelerometer + gyroscope sampled continuously and embedded in metadata

> [!note]
> 3-axis accelerometer + 3-axis gyroscope, minimum 10 Hz sampling rate.


</details>

---

#### F7.S7: Open-source verification tool

**Requirements:**
- Web-based: drag/drop video file → view provenance, verification status, human-readable summary
- Open-source
- No account or app install required

<details>
<summary>Acceptance Criteria</summary>

> GIVEN anyone has a recording file
> WHEN they open the verification tool and drop the file
> THEN provenance metadata, verification status, and summary displayed; open-source, no account needed


</details>

---

### F8: Emergency Response

**User Need:** When I'm in danger and recording, I need the people I trust to know immediately and have enough information to help.
**Success Metric:** Contacts are aware and able to respond before the situation ends.
**Journey:** J3: Receive
**Primary Problem:** [[#P6: People Who Can Help Know Immediately|P6]]

| ID | Story | Phase | State |
|---|---|---|---|
| F8.S1 | [[#F8.S1: Alerts reach contacts regardless of app install\|Alerts reach contacts regardless of app install]] | Beta | 🟡 |
| F8.S2 | [[#F8.S2: Live viewing as footage uploads\|Live viewing as footage uploads]] | Beta | ✅ |
| F8.S3 | [[#F8.S3: Notified within seconds\|Notified within seconds]] | Beta | 🟡 |
| F8.S4 | [[#F8.S4: Location and navigation\|Location and navigation]] | Beta | 🟡 |
| F8.S5 | [[#F8.S5: Failed delivery retries alternate channels\|Failed delivery retries alternate channels]] | Beta | 🟡 |
| F8.S6 | [[#F8.S6: Emergency without contacts configured\|Emergency without contacts configured]] | Beta | ✅ |

---

#### F8.S1: Alerts reach contacts regardless of app install

🟡 **Needs Input**

**Implements:** D23

**Requirements:**
- Emergency alerts delivered to all trusted contacts through their configured channel
- Each alert includes: recorder display name, timestamp, link to view footage

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a recorder starts an emergency recording
> WHEN alerts are triggered
> THEN delivered to all contacts through configured channel; includes display name, timestamp, and footage link

> [!warning] Needs resolution
> Delivery mechanism:
> 1. SMS via Twilio
> 2. Push notification
> 3. Email
> 4. Hybrid
>
> Needs cost and reliability analysis.


</details>

---

#### F8.S2: Live viewing as footage uploads

**Implements:** TR-CRYPTO-CHUNK-4, TR-API-INBOX-6

**Requirements:**
- Web viewer auto-plays new segments as they arrive during active emergency
- Each segment independently verifiable

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a contact opens a share link during active emergency
> WHEN new segments arrive
> THEN web viewer auto-plays them, each independently verifiable


</details>

---

#### F8.S3: Notified within seconds

🟡 **Needs Input**

**Implements:** D23

**Requirements:**
- Notification delivery to all contacts begins within 5 seconds of emergency activation

<details>
<summary>Acceptance Criteria</summary>

> GIVEN emergency activation
> WHEN the first segment is initiated
> THEN notification delivery begins within 5 seconds

> [!warning] Needs resolution
> Provisional: < 5 seconds activation to dispatch. Also open: abuse/false alarm prevention.


</details>

---

#### F8.S4: Location and navigation

🟡 **Needs Input**

**Implements:** TR-CRYPTO-PROV-4

**Requirements:**
- Recorder's last known location displayed on map with navigation option
- If GPS unavailable: last known fix with timestamp, supplemented by approximate network location

<details>
<summary>Acceptance Criteria</summary>

> **GPS available**
> GIVEN a contact views an emergency alert or live recording
> WHEN they look at recording context
> THEN recorder's last known location on map with navigation option

> **GPS unavailable**
> GIVEN GPS is unavailable
> THEN last known fix with timestamp, supplemented by network location marked approximate

> [!warning] Needs resolution
> Privacy implications:
> 1. Always share during emergency
> 2. Per-contact opt-in
> 3. Contacts only, never stored server-side


</details>

---

#### F8.S5: Failed delivery retries alternate channels

🟡 **Needs Input**

**Requirements:**
- Failed or timed-out delivery retries through alternate channel within 30 seconds

<details>
<summary>Acceptance Criteria</summary>

> GIVEN an emergency alert fails or times out
> WHEN primary channel delivery fails
> THEN retries through alternate channel within 30 seconds

> [!warning] Needs resolution
> Depends on F8.S1 delivery mechanism decision.


</details>

---

#### F8.S6: Emergency without contacts configured

**Implements:** TR-CRYPTO-CHUNK-1, TR-CRYPTO-CHUNK-2, TR-CRYPTO-CHUNK-3, TR-API-VID-1, TR-API-VID-2, TR-API-VID-3 · D22

**Requirements:**
- Emergency mode functions identically with no contacts (recording, encryption, signing, upload all proceed)
- No notifications sent, no sharing occurs
- Recording survives device destruction via server upload
- Adding contacts later does NOT retroactively share

<details>
<summary>Acceptance Criteria</summary>

> GIVEN no trusted contacts configured
> WHEN emergency mode activated
> THEN recording, encryption, signing, upload proceed normally; no notifications; recording survives device destruction via upload; contacts added later do not gain access to this recording

> [!note]
> Value prop is upload survival, not sharing. Sharing is forward-only.


</details>

---

### F9: Library

**User Need:** When I've captured video, I need to find it, review it, and manage what's on my device.
**Success Metric:** Find, review, and delete any recording within 3 taps.
**Journey:** J4: Manage
**Primary Problem:** [[#P2: Easy to Use|P2]]

| ID | Story | Phase | State |
|---|---|---|---|
| F9.S1 | [[#F9.S1: Browse and play with verification indicator\|Browse and play with verification indicator]] | Beta | ✅ |
| F9.S2 | [[#F9.S2: Delete recordings\|Delete recordings]] | Beta | ✅ |
| F9.S3 | [[#F9.S3: Incomplete uploads play with per-segment provenance\|Incomplete uploads play with per-segment provenance]] | Beta | ✅ |

---

#### F9.S1: Browse and play with verification indicator

**Implements:** TR-CRYPTO-CHUNK-4, TR-CRYPTO-SIGN-3, TR-API-VID-4

**Requirements:**
- Library displays each recording with:
  - Thumbnail
  - Date/time
  - Duration
  - Mode (documentation / emergency)
  - Upload status
  - Verification indicator (verified / unverified / partial)

<details>
<summary>Acceptance Criteria</summary>

> GIVEN the recorder opens the library
> WHEN recordings exist
> THEN each displayed with thumbnail, date/time, duration, mode, upload status, and verification indicator

> [!note]
> Verified = all segments hashed and co-signed. Unverified = local-only. Partial = some segments verified.


</details>

---

#### F9.S2: Delete recordings

**Implements:** TR-API-VID-6, TR-API-VID-7

**Requirements:**
- Delete securely wipes local copy after confirmation
- If cloud copy exists, also deleted
- If server deletion fails (network), queued for retry; user informed

<details>
<summary>Acceptance Criteria</summary>

> **Happy path**
> GIVEN recorder selects a recording and confirms delete
> THEN local copy securely wiped; cloud copy deleted if exists

> **Network failure**
> GIVEN local copy deleted but server unreachable
> THEN server deletion queued for retry; user informed cloud copy will be removed when connectivity returns


</details>

---

#### F9.S3: Incomplete uploads play with per-segment provenance

**Implements:** TR-CRYPTO-CHUNK-4

**Requirements:**
- Incomplete uploads play all uploaded segments in order
- Each segment independently verifiable
- Missing segments indicated in timeline

<details>
<summary>Acceptance Criteria</summary>

> GIVEN an interrupted upload
> WHEN user or contact opens the recording
> THEN uploaded segments play in order with verifiable provenance; missing segments indicated in timeline


</details>

---

### F10: Export

**User Need:** When I need footage outside the app, I need to export it with proof intact, or without, if privacy requires it.
**Success Metric:** Exported files carry provenance. Clips preserve chain of custody. Privacy export strips metadata.
**Journey:** J6: Export
**Primary Problem:** [[#P7: Make Solution Sustaining|P7]], [[#P5: Evidence is Credible|P5]]

| ID | Story | Phase | State |
|---|---|---|---|
| F10.S1 | [[#F10.S1: Export as MP4 with provenance\|Export as MP4 with provenance]] | Beta | ✅ |
| F10.S2 | [[#F10.S2: Clip with provenance preserved\|Clip with provenance preserved]] | Post-Beta | ✅ |
| F10.S3 | [[#F10.S3: Export without provenance for privacy\|Export without provenance for privacy]] | Post-Beta | ✅ |

---

#### F10.S1: Export as MP4 with provenance

**Implements:** TR-PLAT-EXPORT-1

**Requirements:**
- Standard MP4 with provenance metadata embedded
- Video not re-encoded
- All signatures and completeness proofs included

<details>
<summary>Acceptance Criteria</summary>

> GIVEN export initiated
> WHEN complete
> THEN standard MP4 produced with embedded provenance; video not re-encoded; signatures and proofs included


</details>

---

#### F10.S2: Clip with provenance preserved

**Requirements:**
- Clipped exports include only selected segments with provenance intact
- Export indicates clipping occurred

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a user selects a time range
> WHEN they export the clip
> THEN only selected segments included with provenance intact; export indicates clipping occurred


</details>

---

#### F10.S3: Export without provenance for privacy

**Requirements:**
- "Strip provenance" removes all provenance, signatures, and device identifiers
- Confirmation warns stripped footage cannot be verified

<details>
<summary>Acceptance Criteria</summary>

> GIVEN export initiated with "strip provenance"
> THEN file contains only video/audio; all provenance, signatures, identifiers removed; confirmation warns footage cannot be verified


</details>

---

### F11: Coercion Protection

**User Need:** When someone with power over me demands access to my recordings, I need barriers they cannot legally compel me to bypass.
**Success Metric:** PIN cannot be compelled via biometric override. Escalating lockout protects against brute force.
**Journey:** J4: Manage
**Primary Problem:** [[#P3: Protect the User|P3]]

| ID | Story | Phase | State |
|---|---|---|---|
| F11.S1 | [[#F11.S1: PIN lock against biometric coercion\|PIN lock against biometric coercion]] | Beta | ✅ |
| F11.S2 | [[#F11.S2: PIN set during onboarding\|PIN set during onboarding]] | MVP | ✅ |
| F11.S3 | [[#F11.S3: Escalating lockout on failed attempts\|Escalating lockout on failed attempts]] | MVP | ✅ |
| F11.S4 | [[#F11.S4: PIN reset via recovery key\|PIN reset via recovery key]] | MVP | ✅ |
| F11.S5 | [[#F11.S5: PIN scope covers all sensitive operations\|PIN scope covers all sensitive operations]] | MVP | ✅ |

---

#### F11.S1: PIN lock against biometric coercion

**Implements:** TR-API-PIN-1 · D20

**Requirements:**
- PIN required to view video library, share, or export
- Biometric authentication explicitly NOT accepted
- PIN set during onboarding, changeable in settings

<details>
<summary>Acceptance Criteria</summary>

> GIVEN the app is open on an unlocked device
> WHEN user attempts to view library, share, or export
> THEN PIN required; biometric not accepted

> [!note]
> PIN specifically, not biometric. Biometrics compellable under U.S. law (physical characteristic). PIN is testimonial (Fifth Amendment).


</details>

---

#### F11.S2: PIN set during onboarding

**Implements:** TR-API-PIN-1 · D20

**Requirements:**
- 4–6 digit numeric PIN chosen during onboarding
- Stored locally in platform-protected storage
- No biometric alternative offered
- Positioned after account creation and recovery key setup
- Optional with persistent nudge; mandatory only for destructive actions

<details>
<summary>Acceptance Criteria</summary>

> GIVEN first-run onboarding
> WHEN PIN setup step reached
> THEN user chooses 4–6 digit PIN, stored in platform-protected storage; no biometric alternative

> [!note]
> D20. Local-only verification for MVP. Server-side verification post-MVP.


</details>

---

#### F11.S3: Escalating lockout on failed attempts

**Implements:** TR-API-PIN-1, TR-CRYPTO-REC-7 · D20, D27

**Requirements:**
- First several incorrect attempts proceed without delay
- Subsequent failures trigger escalating lockout periods (local enforcement)
- After defined maximum: PIN locked, only recovery key restores access
- Lockout counter and state in platform-protected storage

<details>
<summary>Acceptance Criteria</summary>

> GIVEN incorrect PIN entered
> WHEN attempts accumulate
> THEN first several without delay → escalating lockout → hard lock at maximum; only recovery key restores access

> [!note]
> D20. Local counter only for MVP. Server-side enforcement post-MVP. An adversary with device access and sufficient time could bypass local enforcement — accepted risk for MVP.


</details>

---

#### F11.S4: PIN reset via recovery key

**Implements:** TR-CRYPTO-REC-7 · D20, D27

**Requirements:**
- Recovery key verified locally
- Successful entry → set new PIN, reset lockout counter to zero
- Incorrect recovery key → generic error, no detail about cause

<details>
<summary>Acceptance Criteria</summary>

> **Successful reset**
> GIVEN PIN locked after maximum failures
> WHEN user enters correct recovery key
> THEN new PIN set, lockout counter reset to zero

> **Failed reset**
> GIVEN incorrect recovery key entered
> THEN generic error, no detail about why it failed


</details>

---

#### F11.S5: PIN scope covers all sensitive operations

**Implements:** TR-API-PIN-1, TR-API-PIN-2 · D20

**Requirements:**
- **Requires PIN:**
  - Browsing/viewing video library
  - Managing trusted contacts and settings
  - Signing out (fresh PIN check — sign-out kills uploads and wipes local data)
  - Changing PIN (requires current PIN)
- **Does NOT require PIN:**
  - Recording — never PIN-gated
- **Session behavior:**
  - Once protected area entered, actions flow without re-entering PIN
  - Session ends immediately on: app background, screen lock, or navigating away
  - No idle timeout

<details>
<summary>Acceptance Criteria</summary>

> GIVEN the user has set a PIN
> WHEN they attempt to access protected areas
> THEN library, contacts, settings, sign-out, and change-PIN all require PIN entry; actions flow within session; session ends on background, screen lock, or navigation away

> [!note]
> Recording is NEVER PIN-gated. User can always start recording without entering PIN.


</details>

---

### F12: Organization Management

**User Need:** When an organization deploys the platform, they need to onboard users at scale, find footage quickly, and track adoption.
**Success Metric:** Single link onboards any number of users. Dashboard surfaces footage within minutes of receipt.
**Journey:** J5: Org Ops
**Primary Problem:** [[#P7: Make Solution Sustaining|P7]]

| ID | Story | Phase | State |
|---|---|---|---|
| F12.S1 | [[#F12.S1: Org creates account\|Org creates account]] | Org Beta | ✅ |
| F12.S2 | [[#F12.S2: Onboarding link/QR\|Onboarding link/QR]] | Org Beta | ✅ |
| F12.S3 | [[#F12.S3: Recorder taps link, connected to org\|Recorder taps link, connected to org]] | Org Beta | ✅ |
| F12.S4 | [[#F12.S4: In-app org discovery\|In-app org discovery]] | Post-Beta | ✅ |
| F12.S5 | [[#F12.S5: Org dashboard\|Org dashboard]] | Org Beta | ✅ |
| F12.S6 | [[#F12.S6: Org search by metadata\|Org search by metadata]] | Org Beta | ✅ |
| F12.S7 | [[#F12.S7: Org adoption and activity metrics\|Org adoption and activity metrics]] | Post-Beta | ✅ |

---

#### F12.S1: Org creates account

**Requirements:**
- Org setup creates account with name, branding, and at least one admin

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a new org admin
> WHEN they complete setup
> THEN org account exists with name, branding, and one admin


</details>

---

#### F12.S2: Onboarding link/QR

**Requirements:**
- Generates unique URL and QR code that configures app and connects recorder to org

<details>
<summary>Acceptance Criteria</summary>

> GIVEN an org admin is logged in
> WHEN they generate an onboarding link
> THEN unique URL and QR code created; configures app and connects to org


</details>

---

#### F12.S3: Recorder taps link, connected to org

**Requirements:**
- Tapping link associates recorder with org, applies settings, adds org as trusted recipient

<details>
<summary>Acceptance Criteria</summary>

> GIVEN a recorder taps an org onboarding link
> WHEN the app opens or installs
> THEN associated with org, settings applied, org appears as trusted recipient


</details>

---

#### F12.S4: In-app org discovery

**Requirements:**
- Directory of participating orgs in-app: name, description, one-tap connect

<details>
<summary>Acceptance Criteria</summary>

> GIVEN recorder opens org discovery
> WHEN they browse or search
> THEN directory displayed with name, description, one-tap connect


</details>

---

#### F12.S5: Org dashboard

**Requirements:**
- Lists all recordings shared with org: recorder display name, date/time, duration, upload status

<details>
<summary>Acceptance Criteria</summary>

> GIVEN org admin or staff logged in
> WHEN they open dashboard
> THEN all shared recordings listed with display name, date/time, duration, upload status


</details>

---

#### F12.S6: Org search by metadata

**Requirements:**
- Search filters: date range, recorder, location, duration
- Results update within 2 seconds

<details>
<summary>Acceptance Criteria</summary>

> GIVEN org user on dashboard
> WHEN they search or filter
> THEN results filtered by date range, recorder, location, duration; results update within 2 seconds


</details>

---

#### F12.S7: Org adoption and activity metrics

**Requirements:**
- Analytics dashboard: total recorders, active recorders (last 30 days), total recordings, total shared recordings, trend over time

<details>
<summary>Acceptance Criteria</summary>

> GIVEN org admin logged in
> WHEN they open analytics
> THEN dashboard displays totals, active users, recordings, shares, and trends


</details>

---

---

## Reference

### Actors

| Actor ID | Actor | Description |
|---|---|---|
| Recorder | Recorder | Any person using the app to capture, manage, or share video records. |
| TC | Trusted Contact | Person designated by recorder to receive footage and alerts. May or may not have the app installed. |
| System | System | Bystander platform: client app and server infrastructure. |
| Org Admin | Org Admin | Organization administrator who configures, distributes, and manages the platform for their org. |
| Org Staff | Org Staff | Organization personnel who view, search, and act on received footage. |

### Journeys

| ID | Journey | Trigger | Actor | Features | Exit |
|---|---|---|---|---|---|
| J1 | Setup | First app launch or config change | Recorder | F1, F2, F3, F4 | Camera-ready → J2 |
| J2 | Record | Tap record or activate shortcut | Recorder | F5, F6, F7 | Recording stops → J4 or triggers J3 |
| J3 | Receive | Emergency starts or footage shared | TC, Org Staff | F8 | Contact has viewed/responded |
| J4 | Manage | Opens recording library | Recorder | F2, F4, F9, F11 | Footage managed → J6 or J2 |
| J5 | Org Ops | Org admin logs in | Org Admin, Org Staff | F12 | Admin task complete |
| J6 | Export & Verify | Footage needed outside app | Recorder, Org Staff | F7, F10 | Exported file in user hands |
| J7 | System Privacy | Always active | System | DoD | Enforced by architecture |

### Definition of Done

These architectural invariants apply to every story regardless of feature.

---

#### DoD-1: Server stores only encrypted blobs

Server stores only encrypted blobs it cannot decrypt.
**Applies to:** All upload, storage, and retrieval operations
**Verification:** Architecture review + integration test: decryption with server keys must fail.

---

#### DoD-2: Metadata exposure documented

Metadata exposure is documented and defensible.
**Applies to:** All operations storing or transmitting metadata
**Verification:** Policy document reviewed quarterly; covers every unencrypted field.

---

#### DoD-3: Log retention with auto-expunge

Server and access logs have defined retention with automatic expunging.
**Applies to:** All server-side operations
**Verification:** Logs older than 30 days automatically purged. Retention configurable per deployment.

---

#### DoD-4: Searchable metadata cannot enable surveillance

Searchable metadata cannot enable surveillance.
**Applies to:** All search and filtering operations
**Verification:** Documented decision on searchable vs encrypted fields; deanonymization risk review completed.

---

#### DoD-5: Users are pseudonymous by default

Users are pseudonymous by default; email is recovery-only.
**Applies to:** All identity-touching operations
**Verification:** No real-name or phone fields. Email stored solely for recovery.

---

#### DoD-6: Keys not derived from passwords

Encryption keys are not derived from user passwords.
**Applies to:** All encryption operations
**Verification:** Keys are device-generated. Code review and key generation audit.

---

#### DoD-7: Hardware-backed key storage

Encryption keys stored in hardware-backed secure enclave.
**Applies to:** All key storage
**Verification:** iOS Keychain (Secure Enclave) / Android Keystore. Keys never in plaintext outside enclave.

---

#### DoD-8: 250ms state transitions

All state transitions and UX feedback respond within 250ms.
**Applies to:** All user-facing operations
**Verification:** Automated performance test: no transition exceeds 250ms under load.

---

#### DoD-9: Crypto failures are opaque across all system boundaries

All cryptographic failures produce a single opaque error type. No information about the cause of failure is exposed to callers, logs, API responses, or the network. Timing does not vary by failure mode.
**Applies to:** All operations involving decryption, key unwrapping, signature verification, or token validation
**Verification:** Code review: all crypto error paths map to single error type. Timing test: constant-time comparison for all secret material.

---

#### DoD-10: Social graph protection requires creator_id removal

The prototype database contains `creator_id` scaffolding that links inboxes to creators. This MUST be removed before real users. The "minimum 3 subpoenas" social graph protection property (SR-GRAPH-6) does not hold while `creator_id` exists.
**Applies to:** All sharing and inbox operations
**Verification:** Schema audit: no column or index links inbox to creator identity. Gate: beta launch blocked until removed.

---

#### DoD-11: Key material zeroed beyond use

All key material (library key, video keys, chunk keys, private keys) is held in zeroizing containers that clear memory on drop. No key material persists in plaintext on disk. Cache key persists in platform secure storage (Keychain/Keystore) for fast relaunch — this is the sole exception.
**Applies to:** All key generation, derivation, wrapping, and storage operations
**Verification:** Code audit: all key types wrapped in `Zeroizing<>`. No plaintext key written to filesystem. Integration test: vault wipe zeroes all material.

---

#### DoD-12: Recovery is client-side only

The recovery code is never sent to the server. All decryption during recovery happens on the client device. The server provides the encrypted backup blob but cannot participate in, observe, or distinguish success from failure.
**Applies to:** All recovery operations
**Verification:** Network audit: no recovery code or derivative transmitted. Server logs: no signal distinguishing successful vs failed recovery.

---

#### DoD-13: Per-contact cryptographic isolation

Each contact relationship uses independent cryptographic keys. Compromise of one contact's device or keys does not enable decryption of video keys wrapped for other contacts. A compromised contact can only access recordings shared while they were active.
**Applies to:** All sharing and key wrapping operations
**Verification:** Code audit: per-contact X25519 keypair isolation. Integration test: contact A's key cannot unwrap contact B's wrapped video key.

---

---

## Security Properties

These describe the system's behavior under attack. They are not user stories — they are properties of the architecture that engineers must maintain and security reviewers must verify.

---

### SP-1: On-device protection at escalating threat levels

Three levels of physical access, three different outcomes:

1. **Casual physical access** (unlocked phone, no tools) — PIN gates access to library, contacts, export, and delete through the app UI. Protects against abusive partner, officer during a stop, anyone who picks up the phone. *(Beta — PIN currently deferred, see D20 and F11)*

2. **Partial device compromise** (malware, sandbox escape, filesystem dump without passcode, backup extraction, process memory dump, crash log, swap file) — two layers:
   - **In memory:** Key material held in zeroizing containers; zeroed on drop, app background, close, or sign-out. Not present in crash dumps, swap, or memory snapshots when the app isn't running. (See DoD-11)
   - **At rest:** Cache key in platform secure storage (Keychain/Keystore), encrypted at rest and app-sandboxed. Not readable without full device unlock. No key material on disk in plaintext.

3. **Full forensic extraction** (Cellebrite/GrayKey + device passcode) — **on-device protection is not possible.** Attacker extracts cache key → library key → all on-device content. Accepted as unwinnable on-device.

**The defense against full extraction is not on-device** — it is that evidence has already left the device and reached contacts the adversary cannot identify (see F4, SR-GRAPH-1 through SR-GRAPH-6).

> [!note]
> D5, D20, D24. PIN is an application-layer gate against casual access, not a cryptographic defense against forensic extraction.

---

### SP-2: Crypto failures are opaque

All cryptographic failures (wrong key, corrupted blob, truncated data, invalid format) produce the same opaque error. No information about why an operation failed is exposed to callers, logs, API responses, or the network. Timing does not vary by failure mode. Prevents decryption oracle attacks.

> [!note]
> See DoD-9, SR-PRIV-6, D2.
