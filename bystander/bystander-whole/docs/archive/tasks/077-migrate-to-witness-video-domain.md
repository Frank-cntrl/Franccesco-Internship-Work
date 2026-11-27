# Task #77: Migrate to witness.video Domain

**Type:** Infrastructure
**Priority:** P1
**Phase:** Pre-Production
**Status:** VER (Verified) - Awaiting the team acceptance (2026-02-04)

---

## Description

Update all URLs/URIs across the codebase from current domains to the new `witness.video` domain.

---

## Final Configuration

| Component | URL | Status |
|-----------|-----|--------|
| Backend API | `https://api.witness.video` | Configured |
| Web Viewer | `https://witness.video` | Configured |

**Note:** Originally planned `view.witness.video` for web viewer, but `witness.video` root domain was already pointing to Pages. Kept simpler URL - better for users.

---

## Progress

### Cloudflare Configuration
- [x] DNS propagated to Cloudflare
- [x] `api.witness.video` custom domain added to Workers
- [x] `witness.video` custom domain on Pages (was already configured)

### Code Updates
- [x] Backend CORS updated - commit `7a3c747`
- [x] Web Viewer API URL updated - commit `ef70b41`
- [x] Android URLs updated - commit `6ff7e21`

### Documentation
- [x] Created `docs/infrastructure/ENDPOINTS.md` with authoritative URL reference
- [ ] Update task #70 health check script URLs
- [ ] Verify no other docs reference old URLs

### Deployment
- [x] Deploy backend with new CORS: `wrangler deploy` - done 2026-02-04
- [x] Verify web viewer auto-deployed via Pages - witness.video serving
- [x] Test all endpoints on new domains - api.witness.video/health → 200
- [x] Test Android app connects to new backend - verified via ADB logcat

---

## Files Updated

### Backend
- `src/index.ts` - CORS origins updated
- `wrangler.toml` - Added custom domain documentation

### Web Viewer
- `src/api.js` - API URL updated
- `_headers` - CSP connect-src updated
- `public/_headers` - CSP connect-src updated
- `DEPLOY.md` - Documentation updated

### Android (in progress)
- `AuthService.kt`
- `MainActivity.kt`
- `HomeActivity.kt`
- `VideoListActivity.kt`
- `VideoPlayerActivity.kt`
- `InviteAcceptActivity.kt`
- `SharesApiClient.kt`

### Documentation
- Created `docs/infrastructure/ENDPOINTS.md`

---

## Success Criteria

- [x] DNS propagated to Cloudflare
- [x] Custom domains configured in Cloudflare
- [x] Backend CORS allows `witness.video`
- [x] Backend responds on `api.witness.video` - verified 200
- [x] Android app uses `api.witness.video` - verified: `grep` shows 0 old URLs, 12 new URLs
- [x] Web viewer uses `api.witness.video`
- [x] All existing functionality works - video list loads, 4 videos returned
- [x] Builds pass - verified: `./gradlew assembleDebug` BUILD SUCCESSFUL
- [x] Committed and pushed - `6ff7e21`

---

## Verification Evidence

| Phase | Evidence | Date |
|-------|----------|------|
| **Code Complete** | Commits `7a3c747`, `ef70b41`, `6ff7e21`. Grep: 0 old URLs, 12 new URLs. Build: SUCCESS | 2026-02-04 |
| **Deployed** | `wrangler deploy` successful. Version `fa89286e`. `api.witness.video/health` → 200 | 2026-02-04 |
| **Verified** | ADB logcat: `Fetched 4 videos from backend`. Auth fix commit `5593bc6`. | 2026-02-04 |
| **Accepted** | _Pending: the team sign-off_ | - |

---

## Dependencies

- **Blocked by:** None (DNS done)
- **Blocks:** Production launch

---

## Related

- `docs/infrastructure/ENDPOINTS.md` - Authoritative URL reference
- Task #78 (Marketing site) - Obsolete, witness.video serves web viewer
