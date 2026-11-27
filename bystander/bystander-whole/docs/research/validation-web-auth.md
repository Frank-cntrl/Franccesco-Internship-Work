# Staff Engineer Validation: Web Authentication Flow

**Status:** COMPLETE
**Date:** 2026-02-04
**Scope:** Click invite link -> Parse URL params -> Route to auth -> Login OR Signup -> Email verification -> Session established

---

## Executive Summary

The web authentication flow is **PARTIALLY IMPLEMENTED** with several gaps between design and implementation:

| Area | Status | Notes |
|------|--------|-------|
| Share token extraction | Implemented | Works correctly |
| Token preservation through auth | Implemented | Via sessionStorage + URL params |
| Login flow | Implemented | All endpoints connected |
| Signup flow | Implemented | All endpoints connected |
| Email verification | **STUBBED** | UI exists, no actual sending or verification |
| Token refresh | Implemented | Proactive refresh before expiry |
| Logout | Implemented | Clears all state |
| Token storage | **DEVIATION** | Uses localStorage for claimed keys (design said sessionStorage) |

**Critical Gap:** Email verification is not functional. The design requires verified email before claiming shares, but the implementation skips verification after registration.

---

## Design Documents Reviewed

1. `docs/architecture/048-web-viewer-auth-design.md` - Auth flow design
2. `docs/design/050-web-viewer-ux-spec.md` - UX flows for auth screens
3. `docs/archive/auth-system.md` - Auth architecture

---

## 1. Link Landing Flow

### How Share Token is Extracted from URL

**File:** `witness-validation/web-viewer/src/main.js:43-61`

```javascript
function parseRoute() {
    const hash = window.location.hash.slice(1) || '/';

    // Handle share links: /share/{token}#{key}
    const hashParts = hash.split('#');
    const path = hashParts[0] || '/';
    const keyFragment = hashParts[1] || null;

    const segments = path.split('/').filter(Boolean);

    return {
        path,
        segments,
        keyFragment,
        params: new URLSearchParams(window.location.search)
    };
}
```

**Finding:** URL structure is `/#/share/{token}#{key}` where:
- Token is in path segment `segments[1]`
- Key is in `keyFragment` (after second `#`)

### How Inbox Key is Stored

**File:** `witness-validation/web-viewer/src/main.js:78-79`

```javascript
if (route.keyFragment && segments[0] === 'share' && segments[1]) {
    storeInboxKey(segments[1], route.keyFragment);
}
```

**File:** `witness-validation/web-viewer/src/crypto.js:27-42`

```javascript
export async function storeInboxKey(shareToken, keyBase64) {
    const keyBytes = base64UrlDecode(keyBase64);

    if (keyBytes.length !== 32) {
        throw new Error('Invalid inbox key length');
    }

    const stored = {
        token: shareToken,
        key: keyBase64,
        stored_at: Date.now()
    };

    // Use sessionStorage for pending share (temporary during claim flow)
    sessionStorage.setItem(PENDING_SHARE_KEY, JSON.stringify(stored));
}
```

**Finding:** Key is validated (32 bytes) and stored in **sessionStorage** during pending claim flow. This matches the design specification.

---

## 2. Auth Routing

### How App Decides Login vs Signup

**File:** `witness-validation/web-viewer/src/screens/landing.js:75-107`

```javascript
export function renderLanding(shareToken) {
    // ...
    container.innerHTML = `
        <div class="landing-actions">
            <a href="#/login?next=/share/${shareToken}" class="btn btn-primary btn-block">Sign In</a>
            <a href="#/register?next=/share/${shareToken}" class="btn btn-secondary btn-block">Create Account</a>
        </div>
    `;
}
```

**Finding:** User explicitly chooses between Sign In (primary button) and Create Account (secondary button). The `?next=` parameter preserves the share token route for post-auth redirect.

### Default for New Visitors

**File:** `witness-validation/web-viewer/src/main.js:129-136`

```javascript
// Default: redirect based on auth state
if (isAuthenticated()) {
    navigate('/shares');
} else {
    navigate('/login');
}
```

**Finding:** Default redirect for unauthenticated visitors is to `/login`. Share links bypass this by rendering the landing page first.

---

## 3. Signup Flow

### Fields Collected

**File:** `witness-validation/web-viewer/src/screens/register.js:30-55`

- Email (required, validated format)
- Password (required, minimum 8 characters)

**Validation in `utils.js:131-143`:**
```javascript
export function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function validatePassword(password) {
    if (!password || password.length < 8) {
        return 'Password must be at least 8 characters';
    }
    return null;
}
```

### API Endpoint Called

**File:** `witness-validation/web-viewer/src/auth.js:125-144`

```javascript
export async function register(email, password) {
    const response = await fetch(`${API_BASE}/auth/register`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ email, password })
    });
    // ...
    setAuth({ ...data, email });
    return data;
}
```

**Backend:** `witness-validation/backend/src/routes/auth.ts:157-246`
- Endpoint: `POST /auth/register`
- Request: `{ email, password }`
- Response (201): `{ success, message, user_id, access_token, refresh_token, expires_in }`

### Email Verification Flow

**CRITICAL GAP: Email verification is not actually triggered.**

**File:** `witness-validation/web-viewer/src/screens/register.js:161-171`

```javascript
try {
    await register(email, password);

    // Registration successful - user is logged in
    // TODO: Redirect to email verification when email service is implemented (#44)
    // For now, proceed directly to destination
    if (next) {
        navigate(next);
    } else {
        navigate('/dashboard');
    }
}
```

**Backend note at `auth.ts:237`:**
```javascript
// Note: In production, should also trigger verification email (#44)
```

**Finding:** The verify-email screen exists (`screens/verify-email.js`) but:
1. No email is actually sent after registration
2. User is navigated directly to their destination, skipping verification
3. The resend button has a TODO comment and doesn't call any API

---

## 4. Login Flow

### Credentials Accepted

**File:** `witness-validation/web-viewer/src/auth.js:149-175`

```javascript
export async function login(email, password, requireVerified = false) {
    const response = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            email,
            password,
            require_verified: requireVerified
        })
    });
    // ...
}
```

### Backend Endpoint

**File:** `witness-validation/backend/src/routes/auth.ts:252-355`

- Endpoint: `POST /auth/login`
- Request: `{ email, password, require_verified? }`
- Response (200): `{ user_id, access_token, refresh_token, expires_in, email_verified, master_key_salt?, public_key?, encrypted_private_key?, encrypted_pin? }`
- Errors:
  - 401: Invalid credentials
  - 403 (EMAIL_NOT_VERIFIED): If `require_verified` is true and email not verified

### Email Verification Check During Login

**File:** `witness-validation/web-viewer/src/screens/login.js:134-138`

```javascript
// Check if there's a pending share - if so, we might want to require verified email
const pendingShare = getPendingShare();
const requireVerified = !!pendingShare;

await login(email, password, requireVerified);
```

**Finding:** Email verification IS required when claiming a share (good), but since registration doesn't actually send verification emails, this creates a deadlock for new users.

---

## 5. Session Management

### Where Auth Tokens Are Stored

**File:** `witness-validation/web-viewer/src/auth.js:13-16`

```javascript
const ACCESS_TOKEN_KEY = 'witness_access_token';
const REFRESH_TOKEN_KEY = 'witness_refresh_token';
const USER_ID_KEY = 'witness_user_id';
const EMAIL_KEY = 'witness_email';
```

**File:** `witness-validation/web-viewer/src/auth.js:41-54`

```javascript
export function setAuth(data) {
    if (data.access_token) {
        sessionStorage.setItem(ACCESS_TOKEN_KEY, data.access_token);
    }
    if (data.refresh_token) {
        sessionStorage.setItem(REFRESH_TOKEN_KEY, data.refresh_token);
    }
    if (data.user_id) {
        sessionStorage.setItem(USER_ID_KEY, data.user_id);
    }
    if (data.email) {
        sessionStorage.setItem(EMAIL_KEY, data.email);
    }
}
```

**Finding:** Auth tokens are stored in **sessionStorage** as designed.

### DEVIATION: Inbox Keys in localStorage

**File:** `witness-validation/web-viewer/src/crypto.js:92-98`

```javascript
export function storeClaimedInboxKey(inboxId, keyBase64) {
    const stored = {
        key: keyBase64,
        stored_at: Date.now()
    };
    // Use localStorage for claimed inbox keys (persist across reloads)
    localStorage.setItem(`${INBOX_KEY_PREFIX}${inboxId}`, JSON.stringify(stored));
}
```

**Design says (048-web-viewer-auth-design.md:330):**
> Browser stores inbox_key in sessionStorage (encrypted)

**Finding:** Implementation uses **localStorage** for claimed inbox keys, not sessionStorage. Also, keys are stored in plaintext, not encrypted.

This is a **security trade-off decision** - localStorage persists across browser restarts (better UX) but is slightly more vulnerable to XSS than sessionStorage.

### Token Refresh

**File:** `witness-validation/web-viewer/src/auth.js:69-92`

```javascript
export async function getAccessToken() {
    const { accessToken, refreshToken } = getAuthState();

    if (!accessToken) {
        return null;
    }

    // Try to decode token to check expiry
    try {
        const payload = JSON.parse(atob(accessToken.split('.')[1]));
        const expiresAt = payload.exp * 1000;
        const now = Date.now();

        // If token expires in less than 1 minute, refresh
        if (expiresAt - now < 60000 && refreshToken) {
            return await refreshAccessToken(refreshToken);
        }

        return accessToken;
    } catch (e) {
        // If we can't decode, just return the token
        return accessToken;
    }
}
```

**Finding:** Proactive refresh happens when token has <1 minute remaining. This matches the design (15 min access token with pre-expiry refresh).

### Logout

**File:** `witness-validation/web-viewer/src/auth.js:225-244`

```javascript
export async function logout() {
    const { accessToken, refreshToken } = getAuthState();

    if (accessToken && refreshToken) {
        try {
            await fetch(`${API_BASE}/auth/logout`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${accessToken}`
                },
                body: JSON.stringify({ refresh_token: refreshToken })
            });
        } catch (e) {
            // Ignore errors, we're logging out anyway
        }
    }

    clearAuth();
}
```

**File:** `witness-validation/web-viewer/src/main.js:164-168`

```javascript
signOutBtn.addEventListener('click', () => {
    clearAuth();
    clearPendingShare();
    navigate('/login');
});
```

**Note:** The sign-out button calls `clearAuth()` directly but does NOT call the async `logout()` function, meaning the server-side refresh token may not be revoked.

---

## 6. API Contract Verification

| Step | Client Code | Endpoint | Request Body | Response | Backend Match |
|------|-------------|----------|--------------|----------|---------------|
| Register | `auth.js:126` | POST /auth/register | `{ email, password }` | `{ success, message, user_id, access_token, refresh_token, expires_in }` | YES - `auth.ts:157` |
| Login | `auth.js:150` | POST /auth/login | `{ email, password, require_verified? }` | `{ user_id, access_token, refresh_token, expires_in, email_verified, ... }` | YES - `auth.ts:252` |
| Forgot Password | `auth.js:181` | POST /auth/forgot-password | `{ email }` | `{ success }` | YES - `auth.ts:623` |
| Reset Password | `auth.js:202` | POST /auth/reset-password | `{ reset_token, new_password }` | `{ success }` | YES - `auth.ts:780` |
| Refresh | `auth.js:99` | POST /auth/refresh | `{ refresh_token }` | `{ access_token, refresh_token, expires_in }` | YES - `auth.ts:404` |
| Logout | `auth.js:230` | POST /auth/logout | `{ refresh_token }` | `{ success }` | YES - `auth.ts:361` |

**Finding:** All API contracts match between client and backend.

---

## 7. Design -> Implementation -> Function Matrix

| Feature/Claim | Designed? | Implemented? | Functional? | Evidence |
|---------------|-----------|--------------|-------------|----------|
| Share token preserved through auth | YES | YES | YES | `landing.js:92-93` adds `?next=/share/{token}` |
| Inbox key extracted from fragment | YES | YES | YES | `main.js:78-79`, `crypto.js:27-42` |
| Email verification required for signup | YES | PARTIAL | **NO** | `verify-email.js` exists but no email sent, registration skips to destination |
| Password min 8 characters | YES | YES | YES | `utils.js:138-142` client, `auth.ts:74-77` server |
| Tokens in sessionStorage | YES | YES | YES | `auth.js:43-53` |
| Inbox keys in sessionStorage | YES | **NO** | DEVIATION | `crypto.js:98` uses localStorage |
| Token refresh before expiry | YES | YES | YES | `auth.js:83-85` refreshes at <1 minute |
| Logout clears all tokens | YES | PARTIAL | PARTIAL | `main.js:165-167` calls `clearAuth()` but not `logout()` server call |

---

## 8. Interface Verification

### Input (from Agent A - Sharer Outbound):
**How is share token extracted and stored during auth?**

1. User arrives at `/#/share/{token}#{key}`
2. `main.js:78-79` extracts key and calls `storeInboxKey(token, key)`
3. `crypto.js:27-42` stores in sessionStorage as `witness_pending_share`
4. Landing page adds `?next=/share/{token}` to auth links
5. After auth, router navigates back to `/share/{token}`
6. `handleShareLanding()` calls `claimShare()`

### Output (to Agent C - Claim & View):
**Session format and how share token is passed post-auth:**

1. **Session stored in sessionStorage:**
   - `witness_access_token` - JWT access token
   - `witness_refresh_token` - Opaque refresh token
   - `witness_user_id` - User UUID
   - `witness_email` - User email

2. **Pending share stored in sessionStorage:**
   - `witness_pending_share` - `{ token, key, stored_at }`

3. **Claimed inbox keys stored in localStorage:**
   - `witness_inbox_{inbox_id}` - `{ key, stored_at }`

4. **Post-auth flow:**
   - After login/register, user navigates to `/share/{token}`
   - `handleShareLanding()` checks `isAuthenticated()` -> true
   - Calls `attemptClaim(shareToken)`
   - `landing.js:44-54` claims share and stores key by inbox_id

---

## 9. Security Verification

- [x] Passwords never logged to console - **VERIFIED**: No console.log of passwords in any auth files
- [x] Tokens in sessionStorage (not localStorage) - **VERIFIED** for auth tokens; **DEVIATION** for inbox keys
- [x] No tokens in URL after initial share token - **VERIFIED**: Only share token in URL, never auth tokens
- [x] Token refresh works before expiry - **VERIFIED**: `auth.js:83-85`
- [ ] Logout clears all auth state - **PARTIAL**: Client clears, but server logout not always called

### Password Handling

**Client-side:** `screens/register.js` and `screens/login.js` send password directly (no client-side hashing).

**Server-side:** `auth.ts:93` and `auth.ts:200-201` call `hashPassword(password)` using PBKDF2-SHA256 with 100,000 iterations.

---

## 10. Edge Cases

### User Clicks Link, Already Logged In

**File:** `witness-validation/web-viewer/src/screens/landing.js:16-24`

```javascript
export async function handleShareLanding(shareToken) {
    // If authenticated, try to claim immediately
    if (isAuthenticated()) {
        return await attemptClaim(shareToken);
    }

    // Not authenticated - show landing
    return renderLanding(shareToken);
}
```

**Finding:** If authenticated, immediately attempts to claim. Shows appropriate error if wrong email (403).

### User Starts Signup, Abandons, Returns

**Finding:** Pending share is in **sessionStorage**, so:
- Same tab: Share token preserved
- New tab/browser restart: Share token lost, user must click link again

This is acceptable behavior per design.

### Token Expires During Auth Flow

**Finding:** Not explicitly handled. If access token expires during claim:
- `getAccessToken()` will attempt refresh
- If refresh fails, `authFetch()` clears auth and throws "Session expired"
- User sees generic error, must sign in again

### Invalid Share Token in URL

**File:** `witness-validation/web-viewer/src/screens/landing.js:56-67`

```javascript
try {
    const result = await claimShare(shareToken);
    // ...
} catch (e) {
    if (e.message.includes('different email')) {
        container.innerHTML = renderWrongEmailError();
    } else if (e.message.includes('revoked')) {
        container.innerHTML = renderRevokedError();
    } else if (e.message.includes('already claimed')) {
        container.innerHTML = renderAlreadyClaimedError();
    } else {
        container.innerHTML = renderGenericError(e.message);
    }
}
```

**Finding:** Appropriate error screens exist for:
- Wrong email (403)
- Revoked share (410)
- Already claimed (409)
- Generic errors

---

## 11. Critical Issues Found

### Issue 1: Email Verification Not Functional

**Severity:** HIGH

**Evidence:**
- `register.js:165-166`: Comment says "TODO: Redirect to email verification when email service is implemented (#44)"
- `auth.ts:237`: Comment says "Note: In production, should also trigger verification email (#44)"
- `verify-email.js:68-69`: Resend button has TODO comment, doesn't call API

**Impact:** Users can register but cannot pass the `require_verified` check when claiming shares. New users will be stuck.

**Design requirement (048-web-viewer-auth-design.md:326-327):**
> 6. If email not verified -> show "verify your email" screen
> 7. Once verified: POST /shares/{token}/claim

### Issue 2: Logout Doesn't Revoke Server Token

**Severity:** MEDIUM

**Evidence:** `main.js:164-168` calls `clearAuth()` synchronously but doesn't await `logout()`.

**Impact:** Refresh token remains valid on server. If token is stolen, attacker can continue using it even after user "logs out."

### Issue 3: Inbox Keys in localStorage (Deviation)

**Severity:** LOW

**Evidence:** `crypto.js:98` uses `localStorage` while design says `sessionStorage`.

**Impact:**
- Positive: Better UX (keys survive browser restart)
- Negative: Slightly higher XSS risk (localStorage persists longer)
- Note: Keys are stored unencrypted (design said "encrypted" but no encryption is applied)

---

## 12. Recommendations

1. **P0: Implement email verification (#44)**
   - Backend: Integration with email service (Resend)
   - Frontend: Update register flow to redirect to verify-email
   - Frontend: Implement resend verification API call

2. **P1: Fix logout to call server**
   - Change sign-out handler to `await logout()` before clearing local state
   - Or at minimum, call `logout()` fire-and-forget

3. **P2: Clarify inbox key storage decision**
   - Document that localStorage is intentional for UX
   - Consider encrypting keys with session-derived key as originally designed

---

## Files Reviewed

| File | Path |
|------|------|
| Main Router | `witness-validation/web-viewer/src/main.js` |
| Auth Module | `witness-validation/web-viewer/src/auth.js` |
| Crypto Module | `witness-validation/web-viewer/src/crypto.js` |
| API Module | `witness-validation/web-viewer/src/api.js` |
| Landing Screen | `witness-validation/web-viewer/src/screens/landing.js` |
| Login Screen | `witness-validation/web-viewer/src/screens/login.js` |
| Register Screen | `witness-validation/web-viewer/src/screens/register.js` |
| Verify Email Screen | `witness-validation/web-viewer/src/screens/verify-email.js` |
| Forgot Password Screen | `witness-validation/web-viewer/src/screens/forgot-password.js` |
| Reset Password Screen | `witness-validation/web-viewer/src/screens/reset-password.js` |
| Shares List Screen | `witness-validation/web-viewer/src/screens/shares-list.js` |
| Backend Auth Routes | `witness-validation/backend/src/routes/auth.ts` |
| Design: Auth Flow | `docs/architecture/048-web-viewer-auth-design.md` |
| Design: UX Spec | `docs/design/050-web-viewer-ux-spec.md` |
| Design: Auth System | `docs/archive/auth-system.md` |
