# Witness Beta Tracker

**Goal:** Working prototype with elegant UX for beta distribution

---

## Active Agents (Running Now)

| Agent | Task | Status |
|-------|------|--------|
| Full UX design | End-to-end journey, personas, IA, wireframes | 🔄 Running |
| Backend auth | Design + implement auth system | 🔄 Running |

---

## Completed Research/Implementation

| Task | Output | Status | Needs Review? |
|------|--------|--------|---------------|
| Recording status patterns | `docs/ux-research/recording-status-patterns.md` | ✅ Done | Reviewed |
| Web viewer architecture | `docs/architecture/web-viewer-architecture.md` | ✅ Done | ✅ Reviewed |
| Key recovery research | `docs/architecture/key-recovery-research.md` | ✅ Done | ✅ Reviewed |
| Local backup feature | `LocalBackupManager.kt` + modified `RecordingSession.kt`, `UploadManager.kt` | ✅ Done | **Needs code review** |
| API key auth | Backend + Android | ✅ Deployed | Done |

---

## Decisions Pending (Need Your Input)

### Key Recovery
1. **Recovery password: separate or same as account password?**
   - Separate = more secure (compartmentalized)
   - Same = less to remember

2. **Require recovery setup before first recording, or allow skip?**
   - Require = safer but friction
   - Skip = lower friction but users may forget

### Web Viewer
3. **Should contacts be able to download decrypted video?**
   - Yes = they can screen record anyway
   - No = adds friction but signals intent

4. **Should share links expire?**
   - If yes, how long? (24h? 7d? Never?)

5. **If contact is removed, do we regenerate keys or just revoke access?**
   - Regenerate = stronger security, more complex
   - Revoke = simpler, contact keeps already-shared videos

### Backend Auth
6. **Review auth implementation** (when agent completes)

### UX
7. **Review full UX design** (when agent completes)

8. **Visual identity direction?**
   - Serious/professional?
   - Activist/bold?
   - Calm/reassuring?

9. **Recording primacy:** Is record button the ONLY thing on home screen? Or dashboard with library?

---

## Not Yet Started (Backlog)

| Task | Depends On | Notes |
|------|------------|-------|
| **Sharing flow (full)** | Auth, Web viewer, Contacts | How user shares video with contact |
| **Contact management** | Auth | Add/remove contacts, key wrapping |
| **Onboarding implementation** | UX design output | Screens, flows |
| **Distribution** | Working beta | Play Store internal track, APK signing |
| **Testing strategy** | Codebase stable | Unit, integration, E2E |
| **Branding/visual design** | UX direction | Logo, colors, app icon |
| **iOS app** | Android stable | Deferred - focus Android first |

---

## Things Mentioned But Not Acted On

1. **Competitor analysis** — Reddit person building public livestream app. We discussed tradeoffs but no formal competitive response.

2. **NLG contacts** — They mentioned getting questions about this space. Potential beta testers? Feedback channel?

3. **Time estimates** — You pushed back on my 5-day estimate (correctly). We should keep implementation tight.

4. **Recovery password UX** — Needs design attention (what does setup flow look like?)

5. **PIN as second factor for web viewer** — Mentioned as option, not decided.

6. **Watermarking** — Mentioned as future option for leaked video tracing.

---

## Build Order (Proposed)

### Phase 1: Core Loop (Current)
- [x] Local backup feature
- [ ] Backend auth (in progress)
- [ ] UX design (in progress)
- [ ] Code review of local backup

### Phase 2: Accounts & Recovery
- [ ] Implement recovery (Google Drive approach)
- [ ] Onboarding flow
- [ ] Account creation in app

### Phase 3: Sharing
- [ ] Contact management
- [ ] Key wrapping for contacts
- [ ] Web viewer MVP
- [ ] Share flow in app

### Phase 4: Polish & Distribution
- [ ] UX polish based on design
- [ ] Testing
- [ ] Play Store internal track
- [ ] Beta distribution

---

*Last updated: 2026-02-02*
