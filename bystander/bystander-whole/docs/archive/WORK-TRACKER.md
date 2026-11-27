# Witness Work Tracker

## Priority Definitions

| Priority | Name | Definition | Response |
|----------|------|------------|----------|
| **P0** | Blocker | Prevents testing or release | Drop everything |
| **P1** | Critical | Required for Alpha release | Must fix before users |
| **P2** | High | Important but Alpha can ship without | Fix soon after Alpha |
| **P3** | Medium | Nice to have | Schedule when capacity allows |
| **P4** | Low | Backlog | Track but don't prioritize |

---

## Classification Types

| Type | Description |
|------|-------------|
| **Bug** | Something broken that worked or should work |
| **Enhancement** | Improvement to existing feature |
| **Feature** | Net-new capability |
| **Research** | Investigation needed before implementation |
| **Security** | Security-related (always gets priority boost) |
| **Infra** | Build, CI/CD, tooling |

---

## Task Template

```
## [ID] Task Title

**Type:** Bug | Feature | Enhancement | Research | Security | Infra
**Priority:** P0 | P1 | P2 | P3 | P4
**Phase:** 1A | 1B | 1C | 1D | 1E | 1F | 1W1-1W4 | 2 | 3 | 4

### Description
[What needs to be done and why]

### For Bugs Only:
#### Reproduction
1. [Exact steps to reproduce]
2. [Be specific - screen names, button names, sequence]

#### Observed Behavior
[Exactly what happens - specific symptoms, not abstract descriptions]

#### Expected Behavior
[What should happen instead]

### Success Criteria
- [ ] Criterion 1 (testable)
- [ ] Criterion 2 (testable)

### Dependencies
- **Blocked by:** [task IDs or "none"]
- **Blocks:** [task IDs or "none"]
```

---

## Phase Structure

### Phase 1: Core Loop
*Must work end-to-end before anything else*

| Subphase | Name | What It Covers |
|----------|------|----------------|
| **1A** | Install & Onboarding | Install app, register account, auto-login |
| **1B** | Security Setup | Recovery system, contacts pre-authorization |
| **1C** | Recording | Camera ready state, record, stop |
| **1D** | Upload & Storage | Upload to server, server storage, encryption |
| **1E** | Playback | Library view, video playback |
| **1F** | Export | Metadata stripping, download |
| **1W** | Watcher Loop | Notification → Inbox → Playback → Export |

### Phase 2: Alpha Polish
*Required for public Alpha release*

- Privacy dashboard
- About screen
- Proper branding
- UX improvements

### Phase 3: Security Hardening
*Pre-Beta requirements*

- PIN/biometric model rethink
- Security audit items
- Rate limiting enabled

### Phase 4: Future
*Post-Beta features*

- C2PA provenance signing
- Camera quality controls
- Advanced features

---

## Pre-Production Checklist

> **Note:** Security features disabled for testing are tracked in `docs/process/pre-production-checklist.md`

Before any production release, review that checklist to ensure all temporarily disabled security features are re-enabled.

---

## Task Lifecycle

### Status Phases

| Status | Abbrev | Meaning | Who |
|--------|--------|---------|-----|
| Pending | (blank) | Not started | - |
| In Progress | IP | Work underway | Agent |
| Code Complete | CC | Code committed, needs deploy | Agent |
| Deployed | DEP | Pushed to infra, needs verification | Agent |
| Verified | VER | Tested and working, needs acceptance | Claude |
| Accepted | ✓ | the team confirmed it works | the team |

### Verification Evidence

**Every status transition requires evidence in the task spec:**

- `IP → CC`: Commit hash, files changed
- `CC → DEP`: Deploy command run, endpoint responding
- `DEP → VER`: Test results (unit, integration, runtime)
- `VER → ✓`: the team sign-off

**Example in task spec:**
```markdown
## Verification Evidence
- **Code Complete:** Commit `abc123`, grep shows 0 old URLs
- **Deployed:** `wrangler deploy` successful, `/health` returns 200
- **Verified:** Build passes, runtime test on device works
- **Accepted:** the team tested 2026-02-04
```

### File Management

- **Spec files:** Keep forever in `docs/tasks/` - they document decisions
- **Archiving:** When a phase completes, move its Accepted tasks to Archive section

---

## Current Tasks

> **Task specs:** Detailed specs for refined tasks are in `docs/tasks/###-task-name.md`

### Foundational (Before Phase 1 features)

| # | Status | Issue | Type | Priority | Spec |
|---|--------|-------|------|----------|------|
| 112 | IP | Architecture & documentation consolidation | Process | P0 | [spec](tasks/112-architecture-consolidation.md) |
| 39 | ✓ | Map user journey → features → architecture → threat model | Research | P1 | [spec](tasks/039-user-journey-mapping.md) |
| 42 | | Verify security claims in SECURITY-MODEL.md | Verification | P1 | [spec](tasks/042-security-claims-verification.md) |

> **#112:** Resolve conflicts across architecture docs. Working doc: `docs/consolidation/ARCHITECTURE-CONSOLIDATION.md`

---

### Phase 1: Core Loop

**1A - Install & Onboarding**

| # | Status | Issue | Type | Priority | Dependencies | Spec |
|---|--------|-------|------|----------|--------------|------|
| 44 | | Email verification service integration | Enhancement | P2 | Blocked by: email service | [spec](tasks/044-email-verification.md) |
| 16 | | Guided setup workflow | Feature | P2 | none | |

**1B - Security Setup**

| # | Status | Issue | Type | Priority | Dependencies | Spec |
|---|--------|-------|------|----------|--------------|------|
| 9 | | Recovery screen button hidden | Bug | P1 | Blocks: #8 | [spec](tasks/009-recovery-screen-button.md) |
| 8 | | Research recovery mechanisms | Research | P2 | Blocked by: #9 | |
| 14 | | Contact/invite flow UX | Bug | P1 | Blocks: Watcher loop | [spec](tasks/014-contact-invite-flow.md) |
| 22 | | PIN change requires current PIN | Security | P1 | Blocked by: #41 | [spec](tasks/022-pin-change-security.md) |
| 17 | | Rethink PIN/biometric model | Research | P2 | Blocked by: #41 | |
| 41 | | Research PIN prompt standard practices | Research | P2 | Blocks: #22, #17 | [spec](tasks/041-pin-prompt-research.md) |
| 40 | | Research account deletion practices | Research | P2 | Blocks: #11 | [spec](tasks/040-account-deletion-research.md) |
| 87 | | User isolation on logout | Bug | P0 | none | [spec](tasks/087-user-isolation-on-logout.md) |
| 88 | | Migrate to EncryptedSharedPreferences | Security | P1 | none | [spec](tasks/088-encrypted-shared-preferences.md) |

**1C - Recording**

| # | Status | Issue | Type | Priority | Dependencies | Spec |
|---|--------|-------|------|----------|--------------|------|
| 25 | ✓ | Camera not ready | Bug | P0 | none | |
| 10 | | Home screen UX confusion | Bug | P2 | none | |
| 92 | | Upload progress not shown during recording | Bug | P1 | #91 | [spec](tasks/092-upload-progress-not-shown.md) |
| 93 | | Videos show 0 chunks (upload 403) | Bug | P0 | #91 | [spec](tasks/093-video-shows-zero-chunks.md) |
| 96 | | Crash on long-press record button | Bug | P1 | none | [spec](tasks/096-crash-long-press-record.md) |

**1D - Upload & Storage**

| # | Status | Issue | Type | Priority | Dependencies | Spec |
|---|--------|-------|------|----------|--------------|------|
| 11 | | Videos shown after deletion | Bug | P1 | Blocked by: #40, Blocks: #12 | [spec](tasks/011-videos-after-deletion.md) |
| 23 | | Consolidate upload settings | Enhancement | P3 | none | |
| 35 | | Remove hardcoded config values | Tech Debt | P2 | none | |
| 89 | ✓ | ~~Plaintext hash commitment in provenance~~ | Security | P1 | none | Merged into #100 |

**1E - Playback / Media List**

| # | Status | Issue | Type | Priority | Dependencies | Spec |
|---|--------|-------|------|----------|--------------|------|
| 12 | | Media player black screen | Bug | P1 | Blocked by: #11, Blocks: #28, 1W3 | |
| 94 | | Video timestamps show system time | Bug | P2 | none | [spec](tasks/094-video-timestamps-wrong.md) |
| 95 | | Video titles show random strings | Bug | P2 | none | [spec](tasks/095-video-titles-wrong-format.md) |

**1F - Export**

| # | Status | Issue | Type | Priority | Dependencies |
|---|--------|-------|------|----------|--------------|
| 28 | | Export with metadata stripping | Feature | P1 | Blocked by: #12 |

**1W - Watcher Loop**

**Epic #43: Web Viewer MVP** ([spec](tasks/043-web-viewer-mvp.md))

| # | Status | Task | Type | Priority | Owner | Blocked By | Spec |
|---|--------|------|------|----------|-------|------------|------|
| 47 | ✓ | Research Spike - answer unknowns | Research | P0 | Explore | - | [spec](tasks/047-web-viewer-research-spike.md) |
| 48 | ✓ | Architecture Design - key exchange, schema | Research | P0 | Claude (TPM) | #47 | [spec](tasks/048-web-viewer-architecture-design.md) |
| 49 | | Terms of Service & Privacy Policy | Legal | P1 | Claude (TPM) | - | [spec](tasks/049-legal-tos-privacy-policy.md) |
| 58 | ✓ | Witness Design System | Design | P0 | Claude (TPM) | - | [spec](tasks/058-witness-design-system.md) |
| 50 | ✓ | UX Design - screen specs | Design | P0 | Claude (TPM) | #58 | [spec](tasks/050-web-viewer-ux-design.md) |
| 51 | ✓ | Android - Display Name Entry | Feature | P0 | Android | #48 | [spec](tasks/051-android-display-name.md) |
| 52 | ✓ | Android - Encrypt Display Name | Feature | P0 | Android | #48, #51 | [spec](tasks/052-android-encrypt-display-name.md) |
| 53 | ✓ | Backend - Web Authentication | Feature | P0 | Backend | #47, #48 | [spec](tasks/053-backend-web-auth.md) |
| 54 | ✓ | Backend - Share Token & Claiming | Feature | P0 | Backend | #48 | [spec](tasks/054-backend-share-claiming.md) |
| 55 | ✓ | Web Viewer Frontend | Feature | P0 | Backend | #48, #50, #53, #54 | [spec](tasks/055-web-viewer-frontend.md) |
| 56 | ✓ | Deploy & Cross-Browser Testing | Infra | P0 | Backend | #49, #55 | [spec](tasks/056-web-viewer-deploy.md) |
| 79 | ✓ | Implement metadata_blob for sharer name | Bug | P0 | Backend+Android | #52 | [spec](tasks/079-metadata-blob-sharer-name.md) |
| 80 | ✓ | Web viewer test suite | Infra | P0 | Backend | - | [spec](tasks/080-web-viewer-test-suite.md) |
| 81 | ✓ | Crypto interop test vectors | Infra | P0 | Backend+Android | #80 | [spec](tasks/081-crypto-interop-tests.md) |
| 82 | ✓ | E2E sharing flow test | Infra | P1 | Backend | #80, #81 | [spec](tasks/082-e2e-sharing-flow-test.md) |
| 83 | ✓ | Live verification smoke tests | Infra | P1 | - | - | [spec](tasks/083-live-verification-tests.md) |
| 57 | | the team Acceptance Test | Verification | P0 | the team | #56, #79 | [spec](tasks/057-web-viewer-acceptance.md) |

**Upload Resilience & Privacy (P0)**

| # | Status | Task | Type | Priority | Owner | Blocked By | Spec |
|---|--------|------|------|----------|-------|------------|------|
| 102 | | Resilient upload: wrapped_library_key + metadata at createVideo(), remove completion gate, retry on network failure, incomplete video UX | Security | P0 | - | #103 | [decisions](../architecture/decisions-2026-02-06.md) |
| 103 | | Generate library key at registration/first login, not first share | Enhancement | P0 | - | none | [decisions](../architecture/decisions-2026-02-06.md) |

**Signing & Evidence Integrity**

| # | Status | Task | Type | Priority | Owner | Blocked By | Spec |
|---|--------|------|------|----------|-------|------------|------|
| 100 | | Dual signing: add inner plaintext hash + signature + plaintext hash chain; drop encrypted hash chain; keep outer encrypted signature | Security | P1 | - | none | [decisions](../architecture/decisions-2026-02-06.md) |
| 104 | | Hardware-backed Ed25519 signing key (Keystore/StrongBox) | Security | P1 | - | none | |
| 105 | | Android Key Attestation for signing key (certificate chain) | Security | P1 | - | #104 | |
| 106 | | Play Integrity API attestation (app genuineness) | Security | P1 | - | none | |
| 109 | | Desktop export tool (download decrypted videos to local machine) | Feature | P1 | - | #100 | [decisions](../architecture/decisions-2026-02-06.md) |
| 110 | | Evidence verification tool (prove authenticity with standard crypto tools) | Feature | P1 | - | #100, #104 | [decisions](../architecture/decisions-2026-02-06.md) |

**Metadata Privacy**

| # | Status | Task | Type | Priority | Owner | Blocked By | Spec |
|---|--------|------|------|----------|-------|------------|------|
| 101 | | Remove created_at from API responses + randomize client_id format (currently leaks recording time) | Security | P1 | - | none | [decisions](../architecture/decisions-2026-02-06.md) |

**Library Sharing Enhancements**

| # | Status | Task | Type | Priority | Owner | Blocked By | Spec |
|---|--------|------|------|----------|-------|------------|------|
| 99 | | Android "Shared with me" viewer | Enhancement | P1 | - | none | |
| 107 | | Video title at top of player | Enhancement | P1 | - | none | |
| 108 | | Clarify share scope in UI — library-level, not per-video | Enhancement | P1 | - | none | [decisions](../architecture/decisions-2026-02-06.md) |

**Other Watcher Loop Tasks**

| # | Status | Issue | Type | Priority | Dependencies |
|---|--------|-------|------|----------|--------------|
| 30 | | Notification system (core infra) | Feature | P1 | Blocked by: #14 |
| 31 | | 1W1: Watcher notification delivery | Feature | P1 | Blocked by: #30 |
| 32 | | 1W2: Watcher inbox access | Feature | P1 | Blocked by: #31 |
| 33 | | 1W3: Watcher video playback | Feature | P1 | Blocked by: #32, #12 |
| 34 | | 1W4: Watcher export | Feature | P2 | Blocked by: #33 |

**Phase 1 Completion**

| # | Status | Issue | Type | Priority | Dependencies |
|---|--------|-------|------|----------|--------------|
| 29 | | Refine Phase 2-4 tasks | Process | P1 | Blocked by: Phase 1 complete |

---

### Phase 2: Alpha Polish

| # | Status | Issue | Type | Priority | Dependencies | Spec |
|---|--------|-------|------|----------|--------------|------|
| 38 | | iOS app - full feature parity | Feature | P1 | none | |
| 18 | | Privacy dashboard | Feature | P1 | none | |
| 19 | | About Witness screen | Feature | P1 | none | |
| 21 | | Branding alignment | Enhancement | P1 | none | |
| 46 | | Refine display name UX | Enhancement | P2 | After #43 | [spec](tasks/046-display-name-ux-refinement.md) |
| 13 | | Assess "Free Plan" label | Enhancement | P3 | none | |
| 15 | | PIN/biometric explanation | Enhancement | P2 | none | |
| 36 | | Spanish localization | Feature | P3 | none | |

---

---

### Infrastructure

| # | Status | Issue | Type | Priority | Dependencies | Spec |
|---|--------|-------|------|----------|--------------|------|
| 77 | IP | Migrate to witness.video domain | Infra | P1 | none | [spec](tasks/077-migrate-to-witness-video-domain.md) |

> **#77 Note:** Validation found remaining old URLs in `shares.ts`, `auth.ts`, `emergency.ts`. See task spec for details.
| 78 | | Marketing site with survey collection | Feature | P2 | #57, #77 | [spec](tasks/078-marketing-site-witness-video.md) |

> **#77 Status:** Cloudflare configured, backend/web-viewer code committed, Android in progress. See `docs/infrastructure/ENDPOINTS.md` for authoritative URLs.
> **#78 Status:** Deferred until baseline working. Will use subdomain (www.witness.video or similar) + survey mechanism for user research.

---

### Validation Findings (2026-02-04)

> **Source:** Staff Engineer validation of Record → View workflow. Reports in `docs/research/validation-*.md`

**Critical (P0)**

| # | Status | Issue | Type | Priority | Dependencies | Spec |
|---|--------|-------|------|----------|--------------|------|
| 80 | | Signing key not persisted - breaks all uploads | Bug | P0 | none | [spec](tasks/080-signing-key-not-persisted.md) |
| 66 | ✓ | Security doc StrongBox mismatch | Security | P0 | none | [spec](tasks/066-security-doc-strongbox-mismatch.md) |
| 67 | | Offline replay broken by cache cleanup | Bug | P0 | none | [spec](tasks/067-offline-replay-broken.md) |

**Critical (P0) - Design-Implementation Mismatches**

| # | Status | Issue | Type | Priority | Dependencies | Spec |
|---|--------|-------|------|----------|--------------|------|
| 66 | ✓ | StrongBox not implemented (doc claims it is) | Security | P0 | none | [spec](tasks/066-security-doc-strongbox-mismatch.md) |
| 91 | ✓ | Session restore - master key not persisted in Keystore | Bug | P0 | #66 | [spec](tasks/091-session-restore-master-key.md) |
| 97 | | Comprehensive design-to-implementation audit | Process | P0 | #66, #91 | [spec](tasks/097-design-implementation-audit.md) |
| 98 | | Cleanup stale comments/docs after Keystore fix | Tech Debt | P1 | #66, #91 | [spec](tasks/098-keystore-cleanup-docs.md) |

**High (P1)**
| 68 | | Clear keys after playback | Security | P1 | none | [spec](tasks/068-clear-keys-after-playback.md) |
| 69 | | Cache eviction policy (LRU) | Enhancement | P1 | #67 | [spec](tasks/069-cache-eviction-policy.md) |
| 70 | | Runtime API health verification | Infra | P1 | none | [spec](tasks/070-runtime-api-health-verification.md) |

**Medium (P2)**

| # | Status | Issue | Type | Priority | Dependencies | Spec |
|---|--------|-------|------|----------|--------------|------|
| 71 | | Chunk timing spec alignment | Tech Debt | P2 | none | [spec](tasks/071-chunk-timing-spec-alignment.md) |
| 72 | | Sync status accuracy | Enhancement | P2 | none | [spec](tasks/072-sync-status-accuracy.md) |
| 73 | ✓ | ~~Handle zero/partial chunks gracefully~~ | Bug | P2 | none | Merged into #102 |
| 74 | | Download retry logic | Enhancement | P2 | none | [spec](tasks/074-download-retry-logic.md) |
| 75 | | Key zeroing verification tests | Security | P2 | none | [spec](tasks/075-key-zeroing-verification-tests.md) |

**Low (P3)**

| # | Status | Issue | Type | Priority | Dependencies | Spec |
|---|--------|-------|------|----------|--------------|------|
| 76 | | Audio+video crash resilience | Enhancement | P3 | none | [spec](tasks/076-audio-video-crash-resilience.md) |

---

### Phase 3: Security Hardening

| # | Status | Issue | Type | Priority | Dependencies | Spec |
|---|--------|-------|------|----------|--------------|------|
| 90 | | Rate limit share claiming endpoint | Security | P2 | none | [spec](tasks/090-rate-limit-share-claiming.md) |
| TBD | | Re-enable CI and fix findings | Infra | P1 | none | |
| TBD | | Enable IS_PRODUCTION=true | Security | P1 | none | |
| TBD | | Security audit | Research | P1 | none | |

---

### Phase 4: Future

| # | Status | Issue | Type | Priority | Dependencies |
|---|--------|-------|------|----------|--------------|
| 24 | | Camera quality settings | Feature | P3 | none |
| 27 | | C2PA provenance | Feature | P2 | none |
| 37 | | Video zoom during playback | Enhancement | P3 | none |
| TBD | | Push notifications (FCM) | Feature | P2 | none |
| TBD | | Email/SMS fallback | Feature | P3 | none |
| TBD | | Watermarking for leaked video tracing | Feature | P4 | none |
| TBD | | PIN as second factor for web viewer | Security | P4 | none |
| TBD | | Competitor analysis (public livestream apps) | Research | P4 | none |

---

## Phase 1 Critical Path

```
#14 Contact flow → Notifications → 1W1 → 1W2 → 1W3 → 1W4
                                            ↑
#11 Video sync → #12 Playback ─────────────┴──→ #28 Export

#9 Recovery button → #8 Recovery research
```

---

## Execution Process

1. Pick next unblocked P1 task (lowest ID as tiebreaker)
2. Execute per CLAUDE.md workflow
3. Verify success criteria met
4. Mark complete
5. User validates
6. Repeat

---

## Security Tickets

Security tickets follow the format SEC-XXX and receive automatic priority boost.

| Ticket | Description | Priority | Status |
|--------|-------------|----------|--------|
| SEC-001 | | | |
| SEC-002 | | | |
| SEC-003 | | | |
| SEC-004 | | | |
| SEC-005 | | | |
| SEC-006 | | | |
| SEC-007 | | | |
| SEC-008 | | | |
| SEC-009 | | | |
| SEC-010 | | | |

> Security tickets to be populated as they are identified. All security issues bypass normal prioritization and get immediate attention.

---

## How to Use This Tracker

1. **New issue?** Assign priority (P0-P4), type, and phase
2. **What to work on?** Start with lowest P-number, then lowest phase number
3. **Blocked?** Mark as blocked, note blocker, move to next item
4. **Done?** Update status, note completion date

### Priority Override Rules

- Security issues: Automatic +1 priority boost (P2 becomes P1)
- Blockers for other work: Automatic +1 priority boost
- User-reported in Alpha: Automatic +1 priority boost

---

## Archive

*Completed phases move here. Preserved for historical reference.*

*(Empty - no phases completed yet)*
