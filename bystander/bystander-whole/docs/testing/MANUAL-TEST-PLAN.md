# Manual Test Plan - Witness Alpha

**Date:** 2026-02-03
**Device:** Galaxy S9
**Tester:** the team
**Build Version:** ____________

---

## How to Use This Plan

### Priority Levels

Tests are labeled by priority. If time is limited, execute in this order:

| Priority | Label | Meaning | Time Budget |
|----------|-------|---------|-------------|
| **P0** | CRITICAL | App is unusable if this fails. Test first. | Always run |
| **P1** | HIGH | Core functionality. Most users hit this. | Run if >30 min |
| **P2** | MEDIUM | Important edge cases. Real-world scenarios. | Run if >1 hour |
| **P3** | LOW | Polish, stress tests, nice-to-haves. | Full test cycle |

### Quick Smoke Test (15 minutes)

If you only have 15 minutes, run ONLY these tests:
1. 1.2 First Recording (P0)
2. 2.1 Network Loss During Recording (P0)
3. 2.3 App Kill During Recording (P0)
4. 3.3 Encryption Verification (P0)

If any P0 fails, stop testing and fix it. Nothing else matters.

---

## Pre-Test Setup

**Required:**
- [ ] Fresh install APK (uninstall previous version first)
- [ ] Device charged >80% (some tests drain battery significantly)
- [ ] WiFi available (note network name: _______________)
- [ ] Mobile data available and working (for network switching tests)
- [ ] 2GB+ free storage (need room for test recordings)
- [ ] LeakCanary notifications enabled (debug build)
- [ ] Second phone available for call interruption tests
- [ ] Secondary email address ready for trusted contact tests

**Recommended:**
- [ ] Stopwatch/timer app ready
- [ ] Notepad for writing recovery key
- [ ] Screenshots folder cleared (easier to find test screenshots)
- [ ] Do Not Disturb OFF (we want real interruptions to test)

**Environment Notes:**
- WiFi signal strength: Strong / Medium / Weak
- Mobile signal strength: Strong / Medium / Weak
- Location: _______________

---

## Part 1: Core Recording Flow (P0 - CRITICAL)

These tests verify the core value proposition: "Your video uploads while you record."

### 1.1 First Launch & Onboarding [P1]

**Setup:** Fresh install, no previous data.

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Launch app | App opens within 3 seconds, no crash | |
| 2 | Observe onboarding | Clear explanation of what Witness does | |
| 3 | Create account | Email/password form appears | |
| 4 | Enter weak password (< 12 chars) | Rejected with clear message | |
| 5 | Enter strong password | Accepted | |
| 6 | Observe recovery key | Key displayed in readable font, copy button works | |
| 7 | Write down recovery key | **CRITICAL: Record here:** _________________ | |
| 8 | Acknowledge recovery key | Cannot proceed without acknowledgment | |
| 9 | Complete onboarding | Reaches home screen | |

**Acceptance Criteria:**
- Account creation < 30 seconds total
- Recovery key is unambiguous (no confusing characters like 0/O, 1/l)
- User cannot skip recovery key step

**Recovery if Failed:**
- Uninstall/reinstall and retry
- If persistent crash, capture logcat and stop testing

---

### 1.2 First Recording - The Money Test [P0]

**This is the most important test.** If this fails, the app has no value.

**Setup:** Logged in, on WiFi, camera/mic permissions not yet granted.

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Tap record button | Permission dialogs appear | |
| 2 | Grant camera permission | Proceeds to next permission | |
| 3 | Grant microphone permission | Camera preview appears | |
| 4 | Tap record again | **Recording starts within 500ms** | |
| 5 | Observe recording indicator | Large, clearly visible (red, pulsing) | |
| 6 | Observe upload status | Shows "synced" time incrementing | |
| 7 | **Note time of first sync** | First chunk synced by: ______ seconds | |
| 8 | Record for exactly 30 seconds | Timer visible and accurate | |
| 9 | Stop recording | Recording stops cleanly | |
| 10 | Check video list | Video appears with correct duration | |
| 11 | Check sync status | Shows "fully synced" or upload progress | |

**Acceptance Criteria:**
- Recording starts within 500ms of tap (measure with stopwatch)
- First chunk uploads within 5 seconds of recording start
- Recording indicator visible from arm's length
- No frame drops visible during recording
- Audio/video in sync

**Measurements:**
- Time from tap to recording start: ______ ms
- Time to first chunk sync: ______ seconds
- Final video duration accuracy: Expected 30s, Actual ______ s

**Recovery if Failed:**
- If permissions fail: Check Android settings, retry
- If recording doesn't start: Force stop app, clear cache, retry
- If upload fails: Check network, retry on different network
- **If still failing: STOP. This is a blocker. File critical bug.**

---

### 1.3 Video Playback Verification [P1]

**Setup:** Have at least one recorded video.

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Tap video in list | Video player opens | |
| 2 | Video plays | Smooth playback, no buffering locally | |
| 3 | Audio plays | Clear, synced with video | |
| 4 | Pause/play | Controls responsive | |
| 5 | Seek to middle | Seeks accurately within 1 second | |
| 6 | Check provenance info | Recording time, duration, sync status shown | |

**Acceptance Criteria:**
- Playback starts within 1 second
- No audio/video desync
- Seek works without hanging

---

## Part 2: Hostile Network Conditions (P0 - CRITICAL)

**These tests simulate real-world police encounter conditions.** Network disruption during recording is the primary threat model.

### 2.1 Complete Network Loss During Recording [P0]

**Why this matters:** Officer takes your phone to their car. You lose signal. Your recording MUST survive.

**Setup:** Start on WiFi with strong signal.

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Start recording | Recording starts, first chunk syncs | |
| 2 | Wait for "Synced: 10s" indicator | At least 10 seconds uploaded | |
| 3 | **Record sync time before cutoff** | Synced up to: ______ seconds | |
| 4 | Turn OFF WiFi (quick settings) | Network icon disappears | |
| 5 | Turn OFF mobile data | Airplane mode or data toggle | |
| 6 | **Observe app behavior** | Recording continues locally | |
| 7 | Observe sync indicator | Shows "waiting" or "queued", NOT error | |
| 8 | Continue recording 20 more seconds | No crash, no freeze | |
| 9 | Stop recording | Clean stop | |
| 10 | Turn network back ON | Network reconnects | |
| 11 | **Time until upload resumes** | Resumes within: ______ seconds | |
| 12 | Wait for full sync | All chunks uploaded | |
| 13 | Verify video completeness | Play full video, no gaps | |

**Acceptance Criteria:**
- Recording NEVER stops due to network loss
- No error dialogs during network loss (warning is OK)
- Upload resumes automatically within 30 seconds of reconnection
- Zero data loss - video is complete
- Chunks recorded before network loss are preserved

**Measurements:**
- Recording duration during offline: ______ seconds
- Time to resume upload after reconnection: ______ seconds
- Any gaps in final video? Y/N: ______

**Recovery if Failed:**
- If recording stopped: This is a critical bug. Log exact error.
- If data lost: Note which chunks (by timestamp) are missing
- If upload doesn't resume: Try manual refresh, document behavior

---

### 2.2 Network Flapping (Intermittent Signal) [P0]

**Why this matters:** Moving around during an encounter. Signal comes and goes.

**Setup:** Start on mobile data (not WiFi).

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Start recording | Recording starts | |
| 2 | Record 10 seconds | Some chunks sync | |
| 3 | Toggle airplane mode ON | Signal lost | |
| 4 | Wait 5 seconds | Recording continues | |
| 5 | Toggle airplane mode OFF | Signal returns | |
| 6 | Record 10 seconds | Upload resumes | |
| 7 | Toggle airplane mode ON | Signal lost again | |
| 8 | Wait 5 seconds | Recording continues | |
| 9 | Toggle airplane mode OFF | Signal returns | |
| 10 | Record 10 more seconds | | |
| 11 | Stop recording | | |
| 12 | Verify completeness | No duplicate/missing chunks | |

**Acceptance Criteria:**
- Recording survives multiple network transitions
- No duplicate chunks uploaded
- No chunks lost between transitions
- App doesn't crash from rapid state changes

---

### 2.3 App Kill During Recording (Simulated Seizure) [P0]

**Why this matters:** Phone grabbed from your hands. App forcibly closed.

**Setup:** Recording in progress.

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Start recording | Recording active | |
| 2 | Record for 15 seconds | Some chunks sync | |
| 3 | Note last synced time | Synced to: ______ seconds | |
| 4 | **Force stop app** | Settings > Apps > Witness > Force Stop | |
| 5 | Wait 10 seconds | App fully killed | |
| 6 | Reopen app | App launches | |
| 7 | Check for partial video | Video appears in list (may show as partial) | |
| 8 | Check upload queue | Pending chunks visible or auto-uploading | |
| 9 | Wait for sync to complete | All available chunks uploaded | |
| 10 | Play video | Video plays up to interruption point | |

**Acceptance Criteria:**
- Video recoverable after force stop
- All chunks written before kill are preserved
- Upload queue persists across app restart
- No crash on reopen

**Measurements:**
- Expected video length (based on recording time): ______ seconds
- Actual recovered video length: ______ seconds
- Data loss: ______ seconds (should be < 1 chunk = ~5-10 seconds)

---

### 2.4 Battery Death During Recording [P2]

**Why this matters:** Long encounter, phone dies.

**Setup:** This test is destructive to workflow. Only run if battery is already low (<15%).

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Start recording at low battery | Recording starts | |
| 2 | Record until battery dies | OR simulate by power-off | |
| 3 | Charge phone, reopen app | App launches | |
| 4 | Check for video | Partial video recoverable | |

**Note:** If battery is not low, skip and note: "Skipped - battery not low"

---

### 2.5 Slow/Congested Network [P1]

**Why this matters:** Crowded protest, network overloaded.

**Setup:** Create artificial slow network if possible (use network throttling or find a congested area).

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Connect to slow/congested network | Verify slow speed first | |
| 2 | Start recording | Recording starts normally | |
| 3 | Observe sync indicator | Shows increasing lag between record/sync | |
| 4 | Record for 60 seconds | Recording continues without freeze | |
| 5 | Stop recording | Clean stop | |
| 6 | Observe upload catch-up | Chunks continue uploading after recording stops | |
| 7 | Wait for full sync | All chunks eventually upload | |

**Acceptance Criteria:**
- Recording quality not degraded by slow upload
- App doesn't block on slow uploads
- Sync indicator clearly shows lag (not misleading)
- All chunks eventually upload (even if delayed)

**Measurements:**
- Lag between recorded time and synced time: ______ seconds
- Time to fully sync after recording stopped: ______ minutes

---

## Part 3: Physical Interruptions (P1)

### 3.1 Phone Call During Recording [P1]

**Why this matters:** Someone calls you during an encounter.

**Setup:** Recording in progress, have second phone call you.

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Start recording | Recording active | |
| 2 | Record 10 seconds | | |
| 3 | Receive phone call | Phone rings | |
| 4 | **Observe recording behavior** | Record what happens: _____________ | |
| 5 | Answer call briefly (5 sec) | | |
| 6 | Hang up | Return to app | |
| 7 | Check recording status | Recording continued OR resumed | |
| 8 | Stop recording | | |
| 9 | Verify video | Audio may be interrupted, video should be intact | |

**Acceptance Criteria:**
- Recording does NOT stop permanently due to call
- Video footage preserved (audio interruption acceptable)
- Clear indication if recording paused during call

---

### 3.2 Screen Lock During Recording [P1]

**Why this matters:** Pocket recording. Phone in your pocket during encounter.

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Start recording | Recording active | |
| 2 | Lock screen (power button) | Screen off | |
| 3 | Wait 60 seconds | | |
| 4 | Unlock screen | | |
| 5 | Check recording status | Still recording | |
| 6 | Check sync status | Chunks uploaded during lock | |
| 7 | Stop recording | | |
| 8 | Verify video | Complete, includes locked period | |

**Acceptance Criteria:**
- Recording continues during screen lock
- Upload continues during screen lock
- No gaps in video from locked period

---

### 3.3 Notification Pull-Down During Recording [P2]

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Start recording | Recording active | |
| 2 | Pull down notification shade | | |
| 3 | Interact with a notification | | |
| 4 | Return to app | Recording still active | |

---

### 3.4 App Switch During Recording [P2]

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Start recording | Recording active | |
| 2 | Press home button | App backgrounded | |
| 3 | Wait 30 seconds | | |
| 4 | Return to Witness | Recording still active | |
| 5 | Open another app (camera) | | |
| 6 | Return to Witness | Check recording status | |

**Acceptance Criteria:**
- Recording survives brief app switches
- If recording must pause, clear indication given
- Can resume or recording auto-resumes

---

## Part 4: Security Verification (P0/P1)

### 4.1 Encryption Verification [P0]

**Why this matters:** If encryption fails, the entire security model is broken.

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Record a short video (10 sec) | Video recorded and synced | |
| 2 | Open file manager with root access | Or use ADB | |
| 3 | Navigate to: `/data/data/com.witness.app/` | Find app data directory | |
| 4 | Locate chunk files | Should be in files/ or similar | |
| 5 | Attempt to play chunk file | Use VLC or any video player | |
| 6 | **Verify NOT playable** | Player shows error or garbage | |
| 7 | Check file header | Should NOT be standard video header (no "ftyp") | |
| 8 | Search for plaintext video | `find . -name "*.mp4"` should find nothing unencrypted | |

**Acceptance Criteria:**
- ZERO plaintext video files on device
- Chunk files are encrypted (not playable)
- Chunk headers match spec (magic bytes "TRIB" or similar)

**If this test fails, STOP ALL TESTING. This is a critical security flaw.**

---

### 4.2 Recovery Key Works [P1]

**Setup:** Use the recovery key you wrote down in 1.1.

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Logout of app | Logged out | |
| 2 | Tap "Forgot Password" | Recovery flow starts | |
| 3 | Enter email | Proceeds | |
| 4 | Enter recovery key | Key accepted | |
| 5 | Set new password | Password updated | |
| 6 | Login with new password | Login succeeds | |
| 7 | Check videos | All previous videos accessible | |

**Acceptance Criteria:**
- Recovery flow works end-to-end
- Videos remain accessible after password change
- Cannot recover without correct key (test with wrong key)

---

### 4.3 PIN Protection [P1]

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Enable PIN in settings | PIN set successfully | |
| 2 | Force close app | | |
| 3 | Reopen app | PIN prompt appears | |
| 4 | Enter wrong PIN | Rejected | |
| 5 | Enter wrong PIN 5x | Rate limiting or lockout | |
| 6 | Enter correct PIN | Access granted | |
| 7 | Verify videos visible | Videos accessible | |

---

### 4.4 Rate Limiting Verification [P2]

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Logout | | |
| 2 | Attempt login with wrong password | Error shown | |
| 3 | Repeat wrong password 5 times | Count attempts | |
| 4 | Attempt 6th login | Should be rate limited (429) | |
| 5 | Check error message | Shows "try again in X minutes" | |
| 6 | Note rate limit duration | Rate limit: ______ minutes | |

---

## Part 5: Trusted Contacts & Sharing (P2)

### 5.1 Add Trusted Contact [P2]

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Navigate to Trusted Contacts | Screen loads | |
| 2 | Tap "Add Contact" | Form appears | |
| 3 | Enter secondary email | Email accepted | |
| 4 | Send invite | Invite link generated | |
| 5 | Check email (secondary) | Invite received | |

### 5.2 Share Video with Contact [P2]

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Select a video | Video selected | |
| 2 | Tap Share | Share options appear | |
| 3 | Select trusted contact | Share initiated | |
| 4 | On secondary device, accept invite | Recipient registers | |
| 5 | Recipient views video | Video plays | |

---

## Part 6: Usability & Polish (P3)

### 6.1 Recording Indicator Visibility [P1]

**Why this matters:** User must know recording is active at a glance.

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Start recording | Indicator visible | |
| 2 | Hold phone at arm's length | Indicator still clearly visible | |
| 3 | Measure indicator size | Size: ______ dp (should be 48+) | |
| 4 | Check color contrast | Red on contrasting background | |
| 5 | Verify animation/pulse | Movement draws eye | |

---

### 6.2 One-Handed Operation [P2]

**Why this matters:** May need to record while hands are restricted.

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Hold phone in one hand | | |
| 2 | Launch app | Reachable | |
| 3 | Start recording | Record button reachable with thumb | |
| 4 | Stop recording | Stop button reachable | |

---

### 6.3 Performance [P2]

| Metric | Expected | Actual | Pass/Fail |
|--------|----------|--------|-----------|
| App cold start | < 2 seconds | ______ s | |
| Time to recording | < 500 ms | ______ ms | |
| Frame rate during recording | 30 fps stable | ______ fps | |
| Memory usage (idle) | < 100 MB | ______ MB | |
| Memory usage (recording) | < 300 MB | ______ MB | |
| Battery drain (5 min recording) | < 5% | ______% | |

---

### 6.4 Error Messages [P2]

| Scenario | Expected Message | Actual | Clear? |
|----------|------------------|--------|--------|
| No network + login | "No internet connection" | | Y/N |
| Wrong password | "Incorrect password" (not "login failed") | | Y/N |
| Storage full | "Storage full. Free space to continue." | | Y/N |
| Upload failed | Specific error, not generic | | Y/N |

---

## Part 7: Stress Tests (P3)

### 7.1 Extended Recording [P3]

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Charge phone to 100% | | |
| 2 | Start recording | | |
| 3 | Record for 10 minutes continuously | No crash | |
| 4 | Note battery level | Battery: ______% | |
| 5 | Note memory usage | Memory: ______ MB | |
| 6 | Stop and verify video | Complete, playable | |

**Measurements:**
- Total duration: 10:00
- Battery drain: ______%
- Peak memory: ______ MB
- Any dropped frames: Y/N
- Final video file size: ______ MB

---

### 7.2 Rapid Start/Stop [P3]

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Start recording | | |
| 2 | Stop after 5 seconds | | |
| 3 | Repeat 10 times rapidly | | |
| 4 | Check all videos in list | 10 videos present | |
| 5 | Check for crashes/ANRs | None | |

---

### 7.3 Storage Pressure [P3]

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Fill storage to < 500 MB free | | |
| 2 | Attempt to record | Warning shown | |
| 3 | If allowed, record 1 minute | Handles gracefully | |
| 4 | Check auto-purge behavior | Synced chunks purged to make space | |

---

## Part 8: Observability Check (P3)

### 8.1 LeakCanary Report

| Check | Result |
|-------|--------|
| Leaks detected | Y/N |
| If yes, screenshot trace | Filename: ______ |
| Leak count | ______ |

### 8.2 Metrics Log Review

Check: `/Android/data/com.witness.validation/files/logs/`

| Metric | Value |
|--------|-------|
| Peak memory logged | ______ MB |
| Chunk upload times | avg: ______ ms |
| Any error entries | Y/N |

---

## Test Results Summary

**Date completed:** _______________
**Build tested:** _______________
**Tester:** _______________
**Total test time:** _______________

### P0 Results (Must all pass)

| Test | Result | Notes |
|------|--------|-------|
| 1.2 First Recording | | |
| 2.1 Network Loss During Recording | | |
| 2.2 Network Flapping | | |
| 2.3 App Kill During Recording | | |
| 4.1 Encryption Verification | | |

**P0 Status:** ALL PASS / BLOCKED

### Critical Issues (Stop Ship)

| # | Description | Test Section | Steps to Reproduce |
|---|-------------|--------------|-------------------|
| 1 | | | |
| 2 | | | |

### Major Issues (Should Fix Before Release)

| # | Description | Test Section | Workaround? |
|---|-------------|--------------|-------------|
| 1 | | | |
| 2 | | | |
| 3 | | | |

### Minor Issues (Fix When Possible)

| # | Description | Test Section |
|---|-------------|--------------|
| 1 | | |
| 2 | | |
| 3 | | |

### Measurements Summary

| Metric | Value | Target | Pass? |
|--------|-------|--------|-------|
| Time to first chunk sync | | < 5 sec | |
| Recording start latency | | < 500 ms | |
| Upload resume after reconnect | | < 30 sec | |
| Data loss on app kill | | < 10 sec | |
| App cold start | | < 2 sec | |

### Environment Notes

________________________________________________
________________________________________________
________________________________________________

---

## Recovery Procedures

### If App Won't Start
1. Clear app cache: Settings > Apps > Witness > Storage > Clear Cache
2. If still fails: Clear data (WARNING: loses local data)
3. If still fails: Uninstall/reinstall
4. Capture logcat before clearing data

### If Recording Won't Start
1. Check camera permissions: Settings > Apps > Witness > Permissions
2. Check if another app is using camera
3. Force stop and restart
4. Reboot phone if persistent

### If Upload Stuck
1. Check network connectivity
2. Toggle airplane mode
3. Force stop and restart app
4. Check upload queue in app (if visible)

### If Video Corrupted
1. Do NOT delete the video
2. Export any log files
3. Note exact steps taken before corruption
4. Check if chunks exist on server (via account)

### If Encryption Test Fails
1. **STOP ALL OTHER TESTING**
2. Document exact location of plaintext video
3. Capture full directory listing
4. This is a critical security bug - escalate immediately

---

## Post-Testing Checklist

- [ ] All P0 tests passed
- [ ] Critical issues filed as bugs with reproduction steps
- [ ] Screenshots captured for all failures
- [ ] LeakCanary report saved
- [ ] Log files exported
- [ ] Test results summary completed
- [ ] Build version documented
