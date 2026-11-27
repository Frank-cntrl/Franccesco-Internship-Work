# Backlog

**Purpose:** Features, bugs, and security concerns not in the current milestone but not to be forgotten. Items graduate to the PRD scope table when activated.

**Last updated:** 2026-02-10

---

## Security / Privacy (Must address before production)

| ID | Issue | Source | Severity | Target |
|----|-------|--------|----------|--------|
| S1 | **PIN lockout not implemented.** D20 specifies server-verified rate limiting but backend has no enforcement. 6-digit PIN trivially brute-forced without it. | Task 064, audit C4 | Critical | M1 |
| S2 | **Invite link interception = inbox hijack.** First-come-first-serve claiming without key fingerprint verification. Accepted risk per decisions, but blast radius and attack vectors documented in task 044. | Task 044, D8 | Critical | Key fingerprint verification: beta |
| S3 | **Security claims need re-verification.** 30 claims documented in task 042 need auditing against new D1-D23 architecture. Without this, D19 "documentation truth" has no framework. | Task 042 | High | M1 (before feature work, per R12) |
| S4 | **Key zeroing never tested.** `ByteArray.fill(0)` called but no test verifies it works. Regression risk on D17. | Task 075 | High | M1 |
| S5 | **Video key lingers in memory after playback.** Physical device access is the threat model for DV survivors and detained activists. | Task 068, D17 | Medium | M1 |
| S6 | **StrongBox claims vs code gap.** Pattern of docs claiming security properties code doesn't implement. D2 + D14 require hardware Keystore. | Task 066 | Medium | M1 |
| S7 | **Client manifest metadata leakage.** client_id format leaks timezone/timestamps to server. Not addressed by any locked decision. | Task 097 | Medium | Beta |
| S8 | **PBKDF2 fallback still active in backend.** Argon2id-only decision made but code hasn't been updated. | Audit H7, password-hashing-audit | High | M1 |
| S9 | **App metadata not encrypted at rest.** Vault and video chunks are encrypted, but metadata caches (timestamps, GPS, file sizes), contacts list, thumbnails, session tokens, and settings are NOT. A seized device with filesystem access leaks activity patterns even without unlocking the app. Both platforms offer mitigations: Android EncryptedSharedPreferences (API 28+), iOS Data Protection (NSFileProtectionComplete). Needs decision on scope — all metadata vs security-critical subset. | UX design review 2026-02-10 | High | M1 |

---

## UX / Bugs (Affects core user experience)

| ID | Issue | Source | Priority | Target |
|----|-------|--------|----------|--------|
| U1 | **Recovery screen button obscured by Android nav bar.** Blocks the only recovery path. Violates R4 (usable without instructions). | Task 009 | P0 | M1 |
| U2 | **Contact invite flow confusing.** Users complete it without understanding what they did. D22 makes this the PRIMARY protection mechanism. | Task 014 | P0 | M1 |
| U3 | **Silent invite failure on some devices.** Shows "invite sent" when messaging app not available. User thinks safety net exists when it doesn't. | Task 043 | P1 | M1 |
| U4 | **Sync status shows approximation, not confirmed uploads.** "Secured through 10 sec" when chunk 3 still uploading gives false confidence about evidence safety. | Task 072 | P1 | M1 |
| U5 | **Orphan videos after account deletion.** Re-registration with same email shows old videos. D18 cascade may not be fully implemented. | Task 011 | P1 | M1 |
| U6 | **Offline replay broken.** Cache cleaned up on playback end. Users in detention or without connectivity lose access. | Task 067 | P2 | M2 |
| U7 | **Video rotation metadata missing.** Portrait videos play back wrong. Evidence orientation matters. | Task 101 | P2 | M1 |
| U8 | **Audio+video crash loses 2.5 seconds** (vs 1 second video-only). Trade-off now that audio is always on. Document and potentially improve. | Task 076 | P2 | M2 |
| U9 | **PIN entry layout bugs.** Dots wrap, text overlaps, touch input issues. D20 makes this mandatory for destructive ops. | Task 063 | P2 | M1 |
| U10 | **Viewfinder text hard to read.** Instruction text unreadable against varying camera backgrounds. | Task 061 | P3 | M2 |
| U11 | **No recording stop feedback.** 500ms hold with no haptic/visual feedback. High-stress use case. | Task 059 | P3 | M2 |
| U12 | **No cache eviction policy for playback downloads.** Recorded chunks are now auto-purged after confirmed upload (design review 2026-02-10). But downloaded-for-playback copies persist until user deletes — can accumulate without bound. Needs LRU, time-based, or size-capped eviction before beta. | Task 069, design review | P3 | Beta |
| U13 | **Multi-upload progress — 5 open questions + overlap bug.** Waterfall pattern approved (bar shows most recent incomplete, "+N more," green when all done). 5 decisions needed before implementation: upload priority order, bar during recording, network loss state, permanent failure handling, "+N" label semantics. Also: upload bar overlaps "Witness" title. All tracked in draft: `docs/design/draft-multi-upload-options.html`. | Design review 2026-02-10 | P2 | M1 |
| U14 | **Ghost circle on recording screen.** Faint circle visible in center of recording state mockup. Likely orphaned CSS from old centered eye-button layout. | Design review 2026-02-10 | P3 | M1 |
| U15 | **No back button on video playback screen.** Once a user navigates to VideoPlayerView, there's no way to return to the video list. Need NavigationLink back button or dismiss control. | Acceptance testing 2026-02-13 | P1 | M1 |

---

## Spikes (Required before committing to design)

| ID | Issue | Source | Priority | Target |
|----|-------|--------|----------|--------|
| SP1 | **Quick-start widget feasibility.** iOS WidgetKit severely constrains what widgets can do (no camera/mic access, limited interactivity). Android AppWidgetProvider more capable but still constrained. Spike needed to determine what's actually possible on each platform before committing to the widget design in Section 7 of the screen reference. Fallback: notification action or lock screen shortcut. | Design review 2026-02-10, D23 | P1 | Before Phase 6 implementation |

---

## Features Deferred from M1

| ID | Feature | Source | Target | Notes |
|----|---------|--------|--------|-------|
| F1 | **Per-video sharing.** PRD R20 mentions "per-video sharing as secondary flow" but no mechanism designed. D22 before-the-fact sharing is the M1 model (contacts get everything). Per-video sharing needs: entry point, recipient selection, UX for selective vs automatic. | PRD R20/J4, design audit 2026-02-10 | M2/Beta | Placeholder in PRD — never fleshed out |
| F2 | **Account deletion.** Now PRD R35 (M2). Device key signature (D16) + PIN (D20). 30-day grace period. Contacts notified. App store requirement before wider distribution. | Tech plan Phase 5.1, design audit 2026-02-10, PRD review 2026-02-10 | M2 | PRD requirement added |
| F3 | **Inbox/key cleanup background job.** Server-side cleanup of expired invites, revoked contact keys, orphaned inboxes. Not user-facing. Needed for scale. | Design audit 2026-02-10 | Pre-Beta | Server-side only |
| F4 | **Contact-side check-in timer.** After receiving quick-start/flag notification, contact wants "remind me to check on [Name] in N hours." Validate need during M2 testing. | PRD review 2026-02-10 | Beta/MVP | Validate need in M2 first |
| F5 | **Record-without-upload mode.** At cloud quota or by user choice, record locally without starting upload until user flags for upload. Needs 30-sec pre-buffer before flag point so evidence captured before the moment of decision. Reduces cloud storage consumption for constant recorders. | PRD review 2026-02-10 (S4 at-quota discussion) | Beta/MVP | Enhancement to at-quota behavior |

---

## Infrastructure / Technical Debt

| ID | Issue | Source | Priority | Target |
|----|-------|--------|----------|--------|
| T1 | **No runtime API health verification.** No automated check that APIs are deployed and reachable. | Task 070 | P2 | M2 |
| T2 | **Chunks table not cleaned up after video completion.** Database grows indefinitely. | Task 101 | P3 | Beta |
| T3 | **Signing key persistence on server.** Old bug — server schema missing column. New architecture must include signing public key. | Task 080 | P1 | M1 |
| T5 | **Cache key rotation (`rotate_cache_key()`).** Re-encrypts library key with new random cache key. No M1/M2 journey triggers it. Existing `clear()` → recovery code path generates a new CacheBundle, covering the same outcome. Implement when recovery code change is added. Internal vault boundary supports additive implementation. | Tech plan review 2026-02-10, YAGNI review | P3 | Beta |
| T6 | **`[profile.release]` with LTO + strip.** Add `lto = true`, `strip = true`, `opt-level = 3` to workspace Cargo.toml. Do NOT add `panic = "abort"` — breaks UniFFI error handling and prevents Zeroize Drop from zeroing key material on panic. | External audit 2026-02-11 | P2 | Phase 2 (before first release APK) |
| T7 | **L2b hook for `/challenge` auto-trigger.** Currently `/challenge` skill relies on L5 (Claude decides to invoke). If yes-man pattern recurs, upgrade to UserPromptSubmit prompt hook — Haiku evaluates "is this a direction proposal?" and injects context telling Claude to invoke `/challenge`. Tradeoff: ~1-2s latency per prompt, small Haiku cost, imperfect detection. | Agent/skill audit 2026-02-11 | P3 | When L5 trigger proves insufficient |
| T8 | **D15/D24 opaque error regression tests.** App genericizes user-facing error messages but no tests assert this property. Research: how do other projects test that error strings don't leak internals? Options include exact string assertions, regex blocklists (no "key", "decrypt", "AES", "nonce"), snapshot testing of error paths, or linter rules. Produce top 3 approaches with tradeoffs (brittleness, maintenance cost, coverage confidence) so we can pick one. | Round 4 code review, finding #11 | P2 | M1 |
| T9 | **VideoPlayerView temp file deletion failure silently swallowed.** `cleanup()` uses `try?` on `FileManager.removeItem`, swallowing deletion failures. Decrypted plaintext video persists on disk, violating the security contract stated in the file's doc comment. Should log the failure and consider overwrite-with-zeros fallback. | Round 5 code review, finding #9 | P1 | M1 |
| T10 | **`configureCaptureSession` partial config leaves dirty session state.** If the method throws after adding video input but before adding video output, `isSessionConfigured` stays false. A retry creates a new `AVCaptureDeviceInput` that collides with the orphaned one, producing a misleading "no video device" error. Fix: clean up added inputs/outputs before rethrowing, or check for existing inputs at method start. | Round 5 code review, finding #10 | P2 | M1 |
| T11 | **`finishWriting()` and `startWriting()` embed `AVAssetWriter.error.localizedDescription` in `CameraError.recordingFailed(reason:)`.** The genericization layer in CameraManager/RecordView works today, but the error type carries freeform platform strings. Any future caller accessing the reason could leak internals. Consider refactoring to enumerated cases (`.writerFailed`, `.writerUnavailable`) instead of freeform strings. | Round 5 code review, finding #11 + Security M1/M2 | P2 | M1 |
| T12 | **Android chunk state: migrate SharedPreferences to DataStore/atomic pattern.** LocalBackupManager uses `SharedPreferences.apply()` which is not crash-safe — a process kill between apply() and flush loses chunk state. Migrate to Jetpack DataStore (Preferences) or atomic JSON file pattern (same as iOS `ChunkStateStore` implementation). Both use atomic write (temp -> fsync -> rename). | iOS implementation 2026-02-12 | P2 | M1 |
| T13 | **Crash-recovery reconciliation for video completion.** If app crashes after all chunks upload but before `completeVideo()` fires, the video is permanently incomplete on the server. `resumePendingUploads()` re-enqueues pending chunks but does not detect the "all completed, video not finalized" state. Fix: on resume, scan ChunkStateStore for videos where all chunks are `.completed`, retrieve `wrappedVideoKey` from chunk 0, and call `completeVideo()`. | Upload wiring code review 2026-02-12 | P1 | M1 |
| T14 | **Optimistic recording start (decouple from network).** `startRecording()` blocks on `createVideo()` POST before camera starts. Adds latency that matters for the target user population. Fix: start camera immediately with client-generated UUID, POST in background, map client ID to server ID when response arrives. `createVideo(clientId:)` parameter already supports this. | Upload wiring code review 2026-02-12 | P2 | M1 |
| T15 | **Token refresh on completeVideo 401.** Access token captured at stop-time may expire before all uploads finish. If `completeVideo()` gets 401, the video stays incomplete. Fix: re-fetch token from `TokenManager` in the completion handler, or add token-provider closure to `resumePendingUploads()`. | Upload wiring code review 2026-02-12 | P2 | M1 |
| T16 | **Android background upload: replace 30s foreground service with persistent upload mechanism.** `UploadCompletionService` acquires a 60s wake lock and polls for 30s — uploads that don't complete in that window are abandoned until next app launch + WorkManager trigger. iOS's `URLSessionConfiguration.background` is OS-managed, survives app suspension, and uses less battery. Android should adopt WorkManager-driven chunked upload or `DownloadManager`-style persistent transfers instead of the foreground service hack. | Cross-platform pipeline analysis 2026-02-12 | P2 | M1 |
| T17 | **X-Chunk-Signature is hash placeholder — no real cryptographic signature on upload.** `ChunkUploadTask` sets `X-Chunk-Signature` = `X-Chunk-Hash` (SHA-256). The Secure Enclave P-256 signature from `ChunkProcessor` is embedded in the encrypted chunk but not sent as the upload header. Backend skips verification in non-production. Requires backend multi-algorithm support (D29: P-256 alongside Ed25519) before this can be wired. | Code review round 2, security finding S1 | P1 | M1 |
| T18 | **Dual status tracking: ChunkPersistStatus + ChunkUploadStatus.** Two nearly identical enums model the same state machine. Every UploadManager mutation must write to both ChunkStateStore and UploadQueue. Risk of state disagreement. Unify into single `ChunkStatus` enum; make ChunkStateStore the single source of truth. UploadQueue becomes a thin ordering layer. | Code review round 2, simplicity findings P1/P2 | P2 | M1 |
| T19 | **Sequential chunk downloads + unbounded in-memory reassembly on playback.** `VideoService.downloadAndDecryptAllChunks` downloads chunks one at a time and appends decrypted bytes to a growing `Data` buffer. A 5-minute video (150 chunks) serializes 150 network round trips and could OOM on older devices. Fix: concurrent downloads with `TaskGroup` (limit 4-6), stream-to-disk instead of in-memory. | Code review round 2, performance finding F2 | P1 | M1 |
| T20 | **RecordingSession tryMark*Reported() one-shot methods are structural clones.** Four identical lock-check-set methods + fields (~40 lines) could be collapsed to a single `Set<String>` + `tryMarkReported(_ key:)` method. | Code review round 2, simplicity finding P5 | P3 | M1 |
| T21 | **retryDelay(forAttempt: 0) returns 0.5s.** Formula `pow(2, attempt-1)` yields `pow(2, -1) = 0.5` for attempt=0. Not currently triggered but fragile. Fix: clamp `max(attempt - 1, 0)`. | Code review round 2, correctness finding C5 | P3 | M1 |
| T22 | **Migrate tests from `enqueueChunk` to `handleChunk` production path.** `enqueueChunk` (legacy) and `handleChunk` (production) are parallel code paths with duplicated logic (~65 lines). 20+ tests use the legacy API. Migrate to `startVideo`/`handleChunk`/`finalizeVideo` pattern (already used by `VideoLifecycleTests`), then delete `enqueueChunk`. Reduces surface area for fix-divergence bugs. | Code review round 3, simplicity finding P5 | P2 | M1 |

---

## How This File Works

- Items are extracted from `docs/tasks/` triage (2026-02-10) and audit findings
- When an item becomes active, add it to the PRD scope table with milestone assignment
- When an item is resolved, move it to the Resolved section below with a note
- `docs/process/CURRENT-STATE.md` remains the "resume here" file

## Resolved

| ID | Issue | Resolution | Date |
|----|-------|------------|------|
| T4 | Password hashing docs still wrong (persona-security.md, stack-cloudflare-workers.md, architecture-overview.md) | All 3 fixed: persona-security.md has correct Argon2id params (m=19456, t=3, p=1). stack-cloudflare-workers.md moved to `.claude/skills/` (no password hashing content). architecture-overview.md references Argon2id consistently throughout. | 2026-02-10 |
