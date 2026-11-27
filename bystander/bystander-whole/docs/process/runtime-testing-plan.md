# Runtime Testing Plan

## Purpose

Code validation via static analysis misses integration bugs. This plan defines runtime tests that must pass before marking features verified.

---

## What I (Claude) Can Test

### Backend API (via curl)

| Test | Command | Pass Criteria |
|------|---------|---------------|
| Health check | `curl https://api.witness.video/health` | Returns 200 |
| Auth required | `curl https://api.witness.video/videos` | Returns 401 "Missing authorization header" |
| CORS headers | `curl -I -X OPTIONS https://api.witness.video/videos -H "Origin: https://witness.video"` | Access-Control-Allow-Origin present |

### Web Viewer (via curl/fetch)

| Test | Command | Pass Criteria |
|------|---------|---------------|
| Page loads | `curl -s -o /dev/null -w "%{http_code}" https://witness.video/` | Returns 200 |
| JS/CSS loads | Check network tab or curl specific assets | Assets return 200 |

---

## What Requires Device/Browser (the team or Instrumented Tests)

### Android Core Loop

| # | Test | Steps | Pass Criteria |
|---|------|-------|---------------|
| A1 | Login | Open app, enter credentials, tap Login | Home screen appears |
| A2 | Video list loads | Tap Library | Previously recorded videos appear (not empty) |
| A3 | Record video | Tap Record, record 5 sec, tap Stop | Recording completes without crash |
| A4 | Upload completes | Wait for upload | "Uploaded" status shown |
| A5 | New video in list | Open Library | New recording appears in list |
| A6 | Playback works | Tap video in Library | Video plays with audio |
| A7 | Share flow | Tap Share on video, enter email | Share link generated |

### Web Viewer Core Loop

| # | Test | Steps | Pass Criteria |
|---|------|-------|---------------|
| W1 | Share link opens | Click share link from Android | Web viewer loads |
| W2 | Email verification | Enter email, receive code, enter code | Verification succeeds |
| W3 | Video plays | After verification | Video plays in browser |

---

## Automated Test Strategy

### Unit Tests (prevent regression)
- Test that all Activity classes using ViewerApiClient pass auth token provider
- Test that API client includes Authorization header when provider is set

### Integration Tests (verify wiring)
- Backend: Test /videos returns user's videos with valid JWT
- Backend: Test /videos returns 401 without JWT

### E2E Tests (verify user flows)
- Appium or Espresso for Android
- Playwright for Web Viewer
- Combined flow: Record → Upload → Share → View in browser

---

## Execution Checklist

Before marking any feature "Verified":

```
[ ] Backend API tests pass (Claude can run)
[ ] Android core loop tests pass (the team runs, or instrumented test)
[ ] Web viewer tests pass (the team runs, or Playwright)
[ ] No errors in Android logcat during test
[ ] No console errors in browser during test
```

---

## Current Status

**Task #77 (Domain Migration):**
- [ ] Backend health: `api.witness.video/health` → 200
- [ ] Android login works
- [ ] Android video list shows videos (FIXED: commit 5593bc6)
- [ ] Android playback works
- [ ] Web viewer loads at witness.video

Run these now to verify #77.
