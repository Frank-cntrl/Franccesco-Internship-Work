# Task #53: Backend - Web Authentication

**Type:** Feature
**Priority:** P0
**Phase:** 1W (Watcher Loop)
**Status:** Done
**Parent Epic:** #43
**Owner:** Backend persona

---

## Description

Implement backend endpoints for web viewer authentication: registration, login, password reset, rate limiting.

---

## Endpoints

### 1. POST /auth/register
- Input: email, password
- Creates account (or returns error if exists)
- Sends verification email (integrates with #44)
- Returns: success message

### 2. POST /auth/login
- Input: email, password
- Validates credentials
- Checks email verified (requires #44)
- Returns: JWT access token, refresh token

### 3. POST /auth/forgot-password
- Input: email
- Sends password reset email
- Returns: success (even if email not found, for security)

### 4. POST /auth/reset-password
- Input: reset token, new password
- Validates token, updates password
- Returns: success

### 5. POST /auth/refresh
- Input: refresh token
- Returns: new access token

---

## Additional Requirements

1. **Rate limiting**
   - Login: 5 attempts per 15 minutes per IP
   - Registration: 3 per hour per IP
   - Password reset: 3 per hour per email

2. **Password requirements**
   - Minimum 8 characters
   - (Keep simple for MVP)

3. **JWT configuration**
   - Access token: 15 min expiry
   - Refresh token: 7 days expiry

---

## Success Criteria

- [ ] Registration creates account
- [ ] Login returns valid JWT
- [ ] Password reset flow works end-to-end
- [ ] Rate limiting active and tested
- [ ] All endpoints have unit tests

---

## Definition of Done

Auth endpoints working, tested, deployed. Ready for web viewer integration.

---

## Dependencies

- **Blocked by:** #47 (Research Spike), #48 (Architecture Design)
- **Blocks:** #55 (Web Viewer Frontend)
