# Task #56: Web Viewer Deploy & Testing

**Type:** Infra
**Priority:** P0
**Phase:** 1W (Watcher Loop)
**Status:** Done
**Parent Epic:** #43
**Owner:** Backend persona

---

## Description

Deploy web viewer to production, configure security headers, run cross-browser testing.

---

## Deployment

1. **Cloudflare Pages setup**
   - Create Pages project
   - Configure build settings
   - Set up custom domain (view.witness.app or similar)

2. **Security headers**
   - Strict CSP
   - HSTS
   - X-Frame-Options
   - Referrer-Policy

3. **CORS configuration**
   - Allow requests to API backend
   - Restrict to web viewer origin

4. **Environment configuration**
   - API base URL
   - Feature flags
   - Logging flag (ENABLED for Alpha)

---

## Testing

### Cross-Browser Testing
1. [ ] Mobile Safari (iPhone)
2. [ ] Mobile Chrome (Android)
3. [ ] Desktop Chrome
4. [ ] Desktop Edge
5. [ ] Samsung Internet (if time permits)

### E2E Test Scenarios
1. New user registration → verification → first video view
2. Returning user login → view videos
3. Password reset flow
4. Error scenarios (network failure, invalid share)

### Security Verification
- [ ] Keys never leave browser (verified via network inspector)
- [ ] CSP blocking inline scripts
- [ ] Rate limiting active
- [ ] HTTPS only

---

## Success Criteria

- [ ] Deployed to production URL
- [ ] All security headers configured
- [ ] Cross-browser tests passing
- [ ] E2E tests passing
- [ ] Security verification complete

---

## Definition of Done

Deployed, tested, secure. Ready for the team acceptance test.

---

## Dependencies

- **Blocked by:** #49 (Legal), #55 (Frontend)
- **Blocks:** #57 (Acceptance Test)
