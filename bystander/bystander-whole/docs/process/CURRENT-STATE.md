# Current State

<!-- SessionStart hook reads the Active section. Keep it under 80 lines. -->

**Last updated:** 2026-02-26 (Camera+upload hardening IMPLEMENTED — 10 commits, 667 tests, 0 failures.)

---

## Active

### Direction

**iOS-first to M2.** Android is on hold indefinitely. All remaining M1 work targets iOS + backend only. M2 = user validation with real testers (the team + family, all-iOS household).

**D20 PIN deferred** from prototype to beta/MVP (commit `be687cd`). Server PIN infrastructure stays (already built in 5.1a), client PIN UI deferred.

**D32 PIN model refinements** (2026-02-21): (1) Device-bound HMAC — client sends `HMAC(device_secret, PIN)`, server never sees raw PIN, prevents subpoena-based PIN recovery. (2) Navigation-based session invalidation — no idle timeouts, session dies on background/lock/navigate-away. (3) Device signature required on `POST /inboxes` and `DELETE /inboxes/:inbox_id`.

**R36 invite code gating** added (commit `21cc0a0`). Beta registration requires invite code.

### What's merged to main (as of `b500d60`)

| Phase | What | Tests | PRs |
|-------|------|-------|-----|
| **0** Foundation | Test infra, IS_PRODUCTION, iOS research/spike, schema migration | — | — |
| **1** Rust crypto core | All 9 tasks (1.1–1.7), security review, zeroization, fuzz targets | 414 Rust | #29, #31, #32, #35 |
| **2** Android integration | 2.1–2.3a (Gradle+cargo-ndk, deprecated class deletion, VaultManager) | — | #33 |
| **3** iOS app + device signing | 3.1–3.6, SE P-256 signer, signRequest(), multi-algo backend verify, D31/D32 specs | 424 iOS, 774 backend | #30 |
| **4-5** Backend | 5.1a PIN middleware, 4.1a inboxes, 5.4 recovery blobs, 4.2 HMAC, device sig enforcement, legacy cleanup, structured logging | 777 backend | #28 |

### Active branch

`phase4/sharing` at `3eae8ab` — sharing flows + test quality remediation + **camera hardening complete**. 667 iOS tests, 0 failures.

**Camera + Upload Pipeline Hardening — DONE.** 10 commits, 6 plan sections, 7 subtasks + simplification + review fixes + P0/P1 integration tests. Tech plan: `docs/plans/2026-02-26-camera-upload-hardening-tech-plan.md`.

What shipped:
- **1.1** Idempotent `ensureSessionRunning()` replaces one-shot `hasSetUpPipeline` guard — camera recovers after tab switch
- **1.2** `.onDisappear` lifecycle (stops preview unless recording) + 3 interruption observers (wasInterrupted, interruptionEnded, runtimeError) + `.receive(on: DispatchQueue.main)` thread safety
- **2.1** Serial `writerQueue` for all AVAssetWriter mutation (VideoSnake pattern) — eliminates append-after-markAsFinished crash
- **3.1** 5-second token fetch timeout via `withThrowingTaskGroup` race + cached fallback — 12× improvement over 60s hang
- **4.1** `onChunkReady` moved from stored property to per-recording `startRecording(videoId:onChunkReady:)` parameter — scoped lifetime
- **5.1** `.atomic` + `.completeFileProtectionUntilFirstUserAuthentication` on all chunk writes
- **6.1** Removed `registrationDiag` debug UI (replaced by existing `os.log`)
- **Review fixes:** TOCTOU re-check inside `writerQueue.sync`, removed `userInfo` dump from logs, removed off-queue `isRunning` fast-path, documented `getCachedToken()` thread-safety
- **P0 integration tests:** encrypt→persist→decrypt round-trip (real Rust FFI), RecordingSession→handleChunk pipeline (3 chunks, real crypto, verified on disk)
- **P1 tests:** CameraManager notification observers (real NotificationCenter), token timeout in registration flow

**Next up:** Task 6.4 (unify `resumePendingUploads` + `retryDeferredUploads`), then remaining M2 work per table below.

### Remaining work — iOS to M2

| Task | Phase | Depends on | Status |
|------|-------|------------|--------|
| **4.1b** Inbox data access + revocation (backend) | 4 | 4.1a (done) | Not started |
| **4.5** iOS sharing flows | 4 | 4.1b | **Done** (+ test quality remediation) |
| **4.6** Revocation (iOS + backend) | 4 | 4.5 | Not started |
| **5.5** iOS PIN setup + entry | 5 | 5.1b (needs impl) | **DEFERRED** (D20 → beta) |
| **5.1b** PIN session token (backend) | 5 | 5.1a (done) | **DEFERRED** (D20 → beta) |
| **5.1c** PIN reset + endpoint mapping | 5 | 5.1b | **DEFERRED** (D20 → beta) |
| **5.3a** Delete video endpoint (backend) | 5 | 5.2 (done) | Not started. **D31: two-factor gate** (auth + device sig) for prototype. PIN restored at beta. |
| **5.3b** Delete evidence UI (iOS) | 5 | 5.3a | Not started |
| **5.6a** Recovery code display + token reg (iOS) | 5 | 5.4 (done), 1.5 (done) | Not started |
| **5.6b** New device recovery (iOS) | 5 | 5.6a | Not started |
| **5.7** Sign-out flow (iOS) | 5 | — | Not started |
| **5.8** Contact backup blob (iOS) | 5 | 4.5, 5.4 (done) | Not started |
| **6.0** Hold-to-stop (iOS) | 6 | 3.3 (done) | Not started |
| **6.2** Export video as MP4 (iOS) | 6 | 3.5 (done) | Not started |
| **6.3** Background behavior (iOS) | 6 | 3.4 (done) | Not started |
| **6.4** Refactor UploadManager retry (iOS) | 6 | Camera hardening | Not started. Unify `resumePendingUploads()` + `retryDeferredUploads()` into single `retryUploads(coldStart:)`. |
| **7.2** Journey verification (iOS only) | 7 | All above | Not started |
| **7.3** Crypto correctness verification | 7 | — | Not started |

### On hold (Android)

Phase 2 remaining (2.3b+), 4.3, 4.4, 5.3b/5.5/5.6/5.7/5.8 Android sides, 6.0/6.2/6.3 Android sides, 7.1 cross-platform test. Resume when iOS M2 validated.

### Environment (Mac Mini)

- **Rust:** 1.93.0, 414 tests passing, 10 fuzz targets
- **Backend:** 777 tests passing (31 test files), deployed to `https://api.witness.video`
- **iOS:** 635 tests (on phase4/sharing), Xcode with `OS=18.6` simulator
- **Security tools:** gitleaks, cargo-audit, semgrep, swiftlint, trivy, pre-commit hooks
- **Apple Developer Program:** Enrolled (Team YOUR_APPLE_TEAM_ID, bundle witness.video)

### Pending decisions

| Item | Description | When |
|------|-------------|------|
| ~~**PIN deferral impact on delete**~~ | **DECIDED: D31.** Two-factor for prototype (auth + device sig). PIN restored at beta. | **DONE** |
| ~~**PIN model simplification**~~ | **DECIDED: D32.** Device-bound HMAC, navigation-based sessions, device sig on contacts. | **DONE** |
| **Pre-existing test failures** | 2 in video-upload.test.ts (PIN session not provided for GET), 3 in e2e-library-sharing.test.ts (status code mismatches). Old debt. | Low priority |
| **phase3/ios-app rebase strategy** | 95 commits diverged from main. Squash-merge vs rebase. | Before merge |

### Pending (not blocking)
- **M2 validation draft review** — `docs/prd/m2-validation-draft.md`
- **Outreach** — respond to interested parties, broad outreach
- **Record-without-auth degraded mode** — Beta/MVP consideration

---

## Archive

All items below are completed and merged to main unless noted.

### Merged PRs (newest first)

| PR | Date | What |
|----|------|------|
| #35 | 2026-02-12 | Phase 1 round 3: fuzz infra (10 targets) + scripts |
| #33 | 2026-02-12 | Phase 2: Android integration (2.1–2.3a) |
| #32 | 2026-02-12 | Security: zeroization + crypto core simplification |
| #31 | 2026-02-12 | Phase 1 round 2: all 9 Rust tasks + security review |
| #30 | 2026-02-12 | Phase 3: iOS app (3.1–3.6, 215 tests, review ensemble) |
| #28 | 2026-02-11 | Phase 4-5 Backend (9 tasks, 863 tests, 5-agent review) |
| #29 | 2026-02-11 | Phase 1 round 1: Rust crypto core complete |

### Key architecture decisions (D1-D30)

28 decisions (D1-D28) + D29 (SE P-256 for iOS) + D30 (device signature replay protection, backlog S10). Full log: `docs/specs/decisions-log.md`.

### Completed phases detail

**Phase 0 (Foundation):** 0.0 test infra, 0.1 IS_PRODUCTION fix, 0.2a iOS research, 0.2b iOS spike (all 6 SQs GO), 0.3 backend schema migration.

**Phase 1 (Rust Crypto Core):** 1.1–1.7 all complete. Vault, chunk processing, recovery (Crockford Base32), sharing (X25519), signing (Ed25519), error types. 414 tests, 10 fuzz targets, security review (FN-1 through FN-4 fixed), defense-in-depth zeroization, SecretBytes custom type.

**Phase 2 (Android — partial, ON HOLD):** 2.1 Gradle+cargo-ndk, 2.2 deprecated crypto class deletion + AesGcmWrapper, 2.3a VaultManager singleton + login wiring. Remaining tasks on hold.

**Phase 3 (iOS app):** 3.1 Xcode+xcframework, 3.2 auth flow, 3.3 camera+recording, 3.4 upload pipeline, 3.5 video playback, 3.6 onboarding. 215 tests → 424 with device signing work (unmerged). 5 rounds of code review.

**Phase 4-5 (Backend):** 5.1a PIN middleware, 4.1a inbox creation+claiming, 5.4 recovery blobs, 4.2 HMAC migration, 5.2 device signature verification. Post-merge: D16 enforcement, D20 door 2, legacy cleanup, structured logging. 777 tests.

### Earlier completed work (2026-02-10)

- Tech plan: 3 rounds formal review, 60 tasks, approved
- Execution model: QA/SWE split, 8-layer verification
- Security gates G1-G4 closed
- Design audit: 35 gaps + 16 consistency issues resolved
- D20 PIN model rewrite (area gates)
- 3-way gap audit (26 findings)
- Screen reference expanded (S10-S15, ~30 mockups)
- 7 open questions researched (Q1-Q7)
- Product decisions session (D20-D23 locked)
- Doc cleanup + canonical audit (122 files archived, 26 misalignments fixed)

### Spike Results

| Spike | Key Finding |
|-------|-------------|
| Rust crypto core | GO (D24). RustCrypto + UniFFI, 0.2% FFI overhead |
| iOS platform | GO. All 6 SQs passed. D29: SE P-256 |
| C2PA | Deferred. Self-signed = "untrusted" label |
| Sealed sender | Beta/MVP scope |
| Cert pinning | Pin to root CAs, 2-4 hours implementation |
| KMP | Superseded by D24 (Rust) |

---

## Key Constraints

- Password protects zero key material (D5=B LOCKED)
- Library key recovered via 256-bit recovery code + future paths
- Ed25519 + hardware attestation for provenance (D1 LOCKED). C2PA deferred.
- Sign plaintext before encryption (D2/D13 LOCKED)
- Recovery code NEVER sent to server
- Signing key: SE P-256 on iOS (D29), Ed25519 on Android
- Destructive ops require device key + server-verified PIN (D16 + D20 — PIN deferred for prototype)

---

## Roadmap

A. ~~Architecture~~ → **DONE**
B. ~~Prototype PRD~~ → **DONE**
C. ~~Platform decision + spikes~~ → **DONE (D24: Rust)**
D. **M1 → iOS-first** (Android on hold) → M2 (user validation with testers)
E. New product name (witness.org overlap)

**Progression:** prototype → beta/alpha → MVP → post-MVP

---

## Attorney Questions

1. Is platform credential manager data (Keychain / Google PM) accessible under warrant?
2. Migration legal obligations — existing password-wrapped key blobs during transition?
3. Must per-user prospective logging (Tier 2) exist in code before pen register order?
4. Warrant canary — should we publish one?
5. Post-deletion metadata buffer duration (30 days provisional)?
6. Preservation hold + deletion conflict — what to communicate under gag order?
7. Is manual preservation hold (database flag) sufficient for beta?
8. Is documented manual NCMEC process sufficient for beta?
9. COPPA strategy — age gate sufficient or need more?
10. Is Tier 2 (prospective logging) legally required to be pre-built?
