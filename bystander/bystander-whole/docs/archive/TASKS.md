# Witness - Task List

**Last updated:** 2026-02-02
**Status:** Ready for implementation

---

## Atomic Tasks (Current Sprint)

_Orchestrator breaks work into atomic tasks here. Each task = one commit._

| ID | Description | Status | Blocked By | Agent | Commit |
|----|-------------|--------|------------|-------|--------|
| _Example:_ | _TASK-001 — Add login button to header_ | _complete_ | _none_ | _sonnet_ | _abc123_ |

### Active Tasks

_(No active atomic tasks. Orchestrator will add tasks here when breaking down work.)_

<!--
Template for new tasks:

### TASK-XXX — Brief description
**Status:** pending | in-progress | complete | blocked
**Blocked by:** TASK-YYY or "none"
**Agent:** haiku | sonnet | opus
**Description:**
What to do (1-3 sentences)

**Success criteria:**
- [ ] Specific, verifiable outcome 1
- [ ] Specific, verifiable outcome 2

**Commit:** (filled by agent after completion)
-->

---

## Feature Tasks (Backlog)

_Larger features broken into atomic tasks when ready for implementation._

## Task Dependency Graph

```
#1 Validate real-time upload ← START HERE
    ↓
    ├── #7 Resilient upload queue (can parallel with #2)
    │
#2 Set up Cloudflare infrastructure
    ↓
#3 Build backend API
    ↓
    ├── #4 Build iOS app (incorporate #7)
    │
    └── #5 Build web app
            ↓
        #6 End-to-end testing
```

---

## Tasks

### #1 — Validate real-time chunked upload on mobile networks

**Status:** Pending
**Priority:** Must complete before full MVP build
**Blocked by:** Nothing — start here

**What:** Build a bare-bones prototype to validate that real-time chunked video upload to Cloudflare R2 works on real mobile networks.

**Build:**
1. Minimal iOS or Android app (whichever is faster given dev environment)
2. Record video using native camera APIs
3. Chunk every 1-2 seconds
4. Upload chunks to R2 (no encryption, no auth, just raw upload timing)
5. Log: chunk ready timestamp → upload complete timestamp

**Test scenarios:**
- WiFi (baseline)
- Strong LTE
- Weak/variable LTE (moving, indoors)
- Crowded network

**Success criteria:**
- Chunks upload within 2 seconds of being recorded (on reasonable LTE)
- Graceful degradation on poor signal
- Can sustain 5+ minutes without falling behind

**If this fails:** Revisit architecture before building full app.

**Reference:** MVP-BUILD-SPEC.md, Phase 0

---

### #2 — Set up Cloudflare infrastructure (R2, Workers, D1)

**Status:** Pending
**Blocked by:** #1

**What:**
1. Create Cloudflare account (if not exists)
2. Set up R2 bucket for video storage
3. Set up D1 database with schema from MVP-BUILD-SPEC.md
4. Create Workers project for API endpoints
5. Configure Cloudflare Pages for web app hosting

**Commands:**
```bash
npm install -g wrangler
wrangler login
wrangler d1 create witness-db
wrangler r2 bucket create witness-videos
```

**Reference:** MVP-BUILD-SPEC.md, Infrastructure section

---

### #3 — Build backend API (auth, invites, videos, shares)

**Status:** Pending
**Blocked by:** #2

**What:** Implement all API endpoints in Cloudflare Workers:

**Auth:**
- POST /signup
- POST /login

**Invites:**
- POST /invites (create invite link)
- GET /invites (list pending)
- DELETE /invites/{id} (cancel)
- POST /invites/{code}/accept (contact signup)

**Contacts:**
- GET /contacts
- DELETE /contacts/{id}

**Videos:**
- POST /videos (start recording)
- POST /videos/{id}/chunks/{index} (upload chunk)
- POST /videos/{id}/complete
- POST /videos/{id}/share
- DELETE /videos/{id} (requires PIN verification)

**Shared:**
- GET /shared (videos shared with me)
- GET /videos/{id}/chunks (for download)

**Limits to enforce:**
- 5 GB storage cap per user
- 5 GB daily upload limit
- Email verification required

**Reference:** MVP-BUILD-SPEC.md, API Specification section

---

### #4 — Build iOS app with real-time encrypted upload

**Status:** Pending
**Blocked by:** #3

**What:** iOS app with core functionality:

**Screens:**
- Signup (+ PIN setup for iOS)
- Login
- Home (record button, contacts count, videos list)
- Record (camera, timer, sync indicator)
- Contacts (list, invite flow, pending invites)
- Videos (list, playback, delete with PIN)

**Core features:**
1. Real-time chunked upload during recording (THE KEY FEATURE)
2. Parallel local save + cloud upload
3. E2E encryption (AES-256-GCM)
4. Auto-delete local after cloud confirmed
5. Invite contacts via share sheet
6. PIN required for deletion (custom keypad, no autofill, no biometrics)

**Tech stack:**
- Swift + SwiftUI
- AVFoundation for camera
- CryptoKit + libsodium for encryption
- KeychainAccess for secure storage

**Critical:** Real-time upload is the entire value prop. "Synced 2:20" must show while recording at 2:34.

**Reference:** MVP-BUILD-SPEC.md, iOS App Specification section

---

### #5 — Build web app for contact invite acceptance and video viewing

**Status:** Pending
**Blocked by:** #3

**What:** Web app hosted on Cloudflare Pages:

**Pages:**
- /invite/{code} - Contact clicks invite, creates account
- /login - Email + password
- /videos - List of videos shared with user
- /videos/{id} - Video player with in-browser decryption

**Key feature:** Contact creates their own password on /invite/{code} page. This password is never transmitted through insecure channels (text/email). Only the single-use invite link goes through text.

**Tech stack:**
- Plain HTML/JS or lightweight framework (Preact)
- libsodium.js for key operations
- WebCrypto for AES-GCM decryption
- MediaSource API or blob URL for video playback

**Reference:** MVP-BUILD-SPEC.md, Web App Specification section

---

### #6 — End-to-end testing and TestFlight deployment

**Status:** Pending
**Blocked by:** #4, #5

**What:**

**Integration tests:**
- Signup → login → record → upload → share → contact views
- Partial upload → network interruption → resume
- Delete video (PIN required, verify contact loses access)
- Invite flow end-to-end

**Manual testing checklist:**
- [ ] Record 30-second video, verify real-time sync indicator
- [ ] Verify local file auto-deletes after cloud confirmed
- [ ] Log in as contact on web, verify video plays
- [ ] Test on real LTE (not just WiFi)
- [ ] Test deletion requires PIN (biometrics blocked)
- [ ] Test 5 GB storage limit enforcement

**TestFlight:**
- Deploy to TestFlight
- Recruit 3-5 real users for testing
- Collect feedback on UX and reliability

**Success criteria:**
1. Real-time upload works (synced counter climbs during recording)
2. Contacts can access when device unavailable
3. Encryption verified (we can't decrypt on server)
4. Works on real LTE without critical bugs

**Reference:** MVP-BUILD-SPEC.md, Success Criteria section

---

## Reference Documents

| Document | Purpose |
|----------|---------|
| docs/specs/MVP-BUILD-SPEC.md | Complete build specification |
| CLAUDE.md | Project values and working style |
| docs/architecture/ARCHITECTURE.md | Detailed architecture (reference, more than MVP) |
| docs/architecture/TECHNICAL-DECISIONS.md | Past technical decisions |

---

### #7 — Resilient upload queue for poor network conditions

**Status:** Pending
**Priority:** High — critical for real-world reliability
**Blocked by:** #1 (validation prototype complete)

#### User Story

> As a user recording in a stressful situation with unreliable network,
> I need my video chunks to eventually upload even if my connection drops,
> so that my evidence is preserved regardless of network conditions.

**The problem:** Currently, if network is bad for more than ~15 seconds, chunks fail permanently. The encrypted files stay on disk but the app forgets about them. If the app is killed or crashes, pending uploads are lost entirely.

**Why this matters:** Users recording police encounters may be in areas with poor signal, moving between locations, or have their network deliberately disrupted. Evidence must not be silently lost.

#### Current Behavior (Broken)

| Aspect | Current | Problem |
|--------|---------|---------|
| Retries | 3 attempts, 15s total window | Network outages often last longer |
| Queue storage | In-memory only | Lost on app kill/crash |
| After max retries | Chunk marked failed, forgotten | No recovery path |
| App backgrounded | 30s grace period, then lost | Insufficient for poor networks |
| Encrypted files | Persist on disk | But app forgets to upload them |

#### Implementation Recommendation

**1. Persistent Upload Queue (Room Database)**
```
upload_queue table:
- id (primary key)
- video_id (text)
- chunk_index (int)
- encrypted_file_path (text)
- metadata_json (text)
- status (pending/uploading/failed/completed)
- retry_count (int)
- last_attempt_at (timestamp)
- created_at (timestamp)
- error_message (text, nullable)
```

**2. Retry Strategy**
- Immediate: 3 retries with exponential backoff (1s, 2s, 4s)
- Short-term: Retry every 30s for 5 minutes
- Medium-term: Retry every 5 minutes for 1 hour
- Long-term: Retry every 30 minutes for 24 hours
- After 24 hours: Mark as "needs manual retry", keep files

**3. WorkManager Integration**
- Use `WorkManager` for guaranteed background uploads
- Constraints: `NetworkType.CONNECTED`
- Retry policy: Exponential backoff with max 30 min intervals
- Survives app restarts, device reboots

**4. Network State Handling**
- `ConnectivityManager.NetworkCallback` to detect network changes
- Pause uploads when offline (don't waste retries)
- Resume immediately when connection returns

**5. UI Additions**
- Show failed upload count on home screen
- "Retry All" button for manual intervention
- Individual chunk retry in video detail view
- Clear indication of which videos are fully synced vs pending

**Files to create/modify:**
| File | Change |
|------|--------|
| `data/UploadQueueDatabase.kt` | Room database definition |
| `data/UploadQueueDao.kt` | Data access object |
| `data/UploadQueueEntity.kt` | Entity class |
| `upload/PersistentUploadManager.kt` | New manager using Room |
| `upload/UploadWorker.kt` | WorkManager worker |
| `upload/NetworkStateMonitor.kt` | Connectivity monitoring |
| `recording/RecordingSession.kt` | Use persistent queue |
| `MainActivity.kt` | Show pending upload indicator |

#### Success Criteria

**Automated Tests (Unit + Integration):**

| Test | Type | Criteria |
|------|------|----------|
| Queue persists across process death | Instrumented | Kill app, restart, pending uploads resume |
| Retry backoff timing | Unit | Verify delays match spec (1s→2s→4s→30s→5m→30m) |
| Network offline pauses uploads | Unit | Mock offline, verify no upload attempts |
| Network online resumes uploads | Instrumented | Toggle airplane mode, verify resumption |
| 24-hour expiry marks manual retry | Unit | Mock clock, verify status change |
| Completed uploads removed from queue | Unit | Verify cleanup after success |
| Failed uploads retain file reference | Unit | Verify file path still valid after failure |
| WorkManager schedules correctly | Instrumented | Verify worker enqueued with correct constraints |
| Concurrent upload limit respected | Unit | Verify max 2 simultaneous uploads |
| Chunk ordering preserved | Unit | Verify chunks upload in index order per video |

**Manual Tests (Required):**

| Test | Steps | Expected |
|------|-------|----------|
| Airplane mode during recording | 1. Start recording 2. Enable airplane mode after 10s 3. Record 20s more 4. Stop 5. Disable airplane mode | All chunks eventually upload, video plays back complete |
| App kill during upload | 1. Start recording 2. Stop after 30s 3. Immediately force-kill app 4. Reopen app | Pending uploads resume, no chunks lost |
| Poor signal simulation | 1. Record in known poor signal area 2. Move around during recording | Retries visible in UI, eventual success |
| 24-hour timeout | 1. Record chunk 2. Block network for 24+ hours (test with mocked clock) 3. Check status | Chunk marked "needs manual retry", file preserved |
| Device reboot | 1. Start upload 2. Reboot device 3. Open app | Uploads resume via WorkManager |

**Metrics to Log (for validation):**
- Time from chunk ready → upload success (p50, p95, p99)
- Retry count distribution
- Final failure rate after all retries
- Network type at time of failure
- Recovery rate after network restoration

#### Out of Scope (Future)
- Resumable uploads (partial chunk upload resume)
- Server-side deduplication
- Compression before upload
- Priority queue (newer chunks first vs older first)

---

## Notes

- Task #1 is the critical gate — validates core technical assumption
- Tasks #4 and #5 can run in parallel after #3
- Real-time upload is the entire product thesis — without it, we've just built iCloud
- Task #7 is critical for real-world reliability — network is unpredictable in the field
