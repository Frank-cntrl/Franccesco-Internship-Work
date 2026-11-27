# Email Verification Spec

**Date:** 2026-02-06
**Task:** #44
**Status:** Design — awaiting approval

---

## Problem

Without email verification, anyone can register with an email they don't own. This enables:

1. **Account squatting** — register with `victim@example.com`, real owner can never sign up (email is UNIQUE)
2. **Share theft** — intercept share link, register with recipient's email, claim their shared videos
3. **Hollow password resets** — reset emails go to the real owner, but the account belongs to the squatter
4. **Free abuse** — disposable/fake emails mean zero friction for spam accounts

## Decision

**Block all app functionality until email is verified.** No recording, no uploads, no shares, no half-states. The app is not usable until registration is complete, and registration includes email verification.

Rationale: Witness's value prop is real-time encrypted upload. Local-only recording is a false promise — it doesn't survive device seizure. Better to be honest ("you're not set up yet, use your device camera") than to create a half-working state.

### Trade-off acknowledged: the protest panic scenario

Someone downloads Witness at a protest, tries to register, and gets a verification screen while things escalate around them. They cannot record. This directly contradicts the "works when you need it most" promise.

We accept this trade-off because:
1. Local-only recording (no upload) doesn't deliver Witness's core value — evidence that survives seizure
2. A half-working state creates false confidence that evidence is protected when it isn't
3. The native camera is one swipe away and already does local-only recording
4. Verification takes under a minute in the normal case (signup → email arrives → type code)
5. The right answer is "set up Witness before you need it," not "use it half-broken in a crisis"

The Android verification screen explicitly tells users: "Need to record right now? Your phone's built-in camera still works — but recordings won't be uploaded or protected."

### Architecture doc deviation

ARCHITECTURE.md lists "email verification" as a rejected approach under "Legitimate App Verification" because it "creates email database." The current implementation already has a `users` table with email addresses — this is a deliberate pragmatic deviation from the aspirational zero-knowledge architecture.

Email verification deepens this commitment. We now have a verified email database that, if subpoenaed, reveals who has a Witness account. The Subpoena Response Matrix answer for "Who are your users?" changes from "we don't store that" to "we have a users table with email addresses."

This is the current reality. The path back toward the privacy-maximizing architecture (device attestation, anonymous storage tokens) is a future effort that would replace email auth entirely. Until then, we protect the email database as sensitive PII and minimize what else is associated with it.

---

## Design

### Email Service: Resend

- Simple REST API, Cloudflare Workers compatible
- Free tier: 100 emails/day, 3,000/month — sufficient for beta
- One secret: `RESEND_API_KEY` (Worker secret)
- Sender domain: `noreply@witness.video` (requires DNS verification)
- **Deliverability warning:** New domain with no sending reputation. Expect spam folder issues for the first weeks. Mitigations: (1) DNS records (SPF, DKIM, DMARC) configured correctly from day one, (2) UI tells users to check spam/junk folder, (3) monitor deliverability rates from launch, (4) if rates are poor, consider switching to a subdomain of a warmed domain or using Resend's shared IP pool
- **Failure handling:** If Resend API call fails during signup, the user account is still created. User can hit "Resend" later. Log all send failures for monitoring. If Resend is fully down, new users are stuck until it recovers — acceptable for beta, but track uptime

### Verification Method

| Client | Method | Why |
|--------|--------|-----|
| **Android app** | 6-digit code | User stays in app, types code from email. No browser redirect complexity. |
| **Web viewer** | Clickable link | Standard web UX. Link opens verification page, sets verified, redirects to login. |

Both methods use the same token table. Codes are 6-digit numeric. Links use full UUID tokens.

To determine which type to send, store a `registration_client` field on the user record (`'app'` or `'web'`), set during signup based on which endpoint was used (`/auth/signup` → `'app'`, `/auth/register` → `'web'`). Do not infer from `public_key` presence — that's brittle and couples verification to an unrelated field.

### Anti-Squatting: Unverified Account Expiry

- Unverified accounts older than **1 hour** can be replaced by new registrations with the same email
- On registration, if an unverified account exists for that email AND is >1 hour old: delete it, create new account
- If <1 hour old: return 409 ("email already registered, check your inbox")
- This limits squatting damage to 1 hour max

---

## Backend Changes

### Migration 016: Email Verification

```sql
-- Add registration_client to users table
ALTER TABLE users ADD COLUMN registration_client TEXT CHECK(registration_client IN ('app', 'web'));

-- Auto-verify all existing users (prevents bricking existing accounts on deploy)
UPDATE users SET email_verified = 1 WHERE email_verified = 0;

-- Verification tokens table
CREATE TABLE email_verification_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token TEXT NOT NULL,
  token_type TEXT NOT NULL CHECK(token_type IN ('code', 'link')),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_email_verification_tokens_user_id
  ON email_verification_tokens(user_id);

CREATE INDEX idx_email_verification_tokens_token
  ON email_verification_tokens(token);
```

**Critical: the `UPDATE users SET email_verified = 1` prevents existing accounts from being locked out when middleware enforcement goes live.** All users who registered before this migration are grandfathered as verified. Only new registrations after deployment go through verification.

### New Service: `services/email.ts`

Thin wrapper around Resend API:

```typescript
async function sendVerificationCode(email: string, code: string): Promise<void>
// Sends: "Your Witness verification code is: 123456"

async function sendVerificationLink(email: string, token: string): Promise<void>
// Sends: "Click to verify: https://view.witness.video/verify?token=xxx"
```

No HTML templates in v1. Plain text emails. Simple and auditable.

### New Endpoints

#### `POST /auth/verify-email`

For 6-digit code verification (mobile app).

```
Request:  { "code": "123456" }
Headers:  Authorization: Bearer <access_token>

Success (200): { "verified": true }
Errors:
  401: Not authenticated
  400: Missing code
  410: Code expired (> 1 hour)
  429: Too many attempts (> 10 per code)
```

Implementation:
1. Get user_id from JWT
2. Find verification token where `user_id` matches, `token_type = 'code'`, `used_at IS NULL`, `expires_at > now`
3. If token not found: return 410 (expired or no active code)
4. If `attempt_count >= 10`: return 429 with message "Too many attempts. Request a new code."
5. Constant-time compare submitted code against stored token (convert both to `Uint8Array` for `timingSafeEqual`, handling length mismatch without timing leak)
6. On match: set `email_verified = 1` on user, set `used_at` on token
7. On mismatch: increment `attempt_count` on the token row in D1, return 400

Rate limit: 10 attempts per code. After 10 failures, token is effectively dead — user must request a new code via resend. (10 attempts instead of 5 because fat-finger typos under stress are common, and brute-force probability at 10 attempts is still only 0.001%.)

#### `GET /auth/verify-email?token=<uuid>`

For link click verification (web viewer). **Two-step pattern to prevent email scanner prefetch from consuming the token.**

```
Step 1 - GET (from email link click):
  302 redirect to https://view.witness.video/confirm-email?token=<uuid>

Step 2 - User lands on web viewer confirmation page:
  Page shows "Click to verify your email" button.
  Button sends POST /auth/verify-email-link with { "token": "<uuid>" }

POST /auth/verify-email-link:
  Request:  { "token": "<uuid>" }
  No auth required.

  Success (200): { "verified": true }
  Errors:
    400: Missing token
    410: Token expired or already used
    404: Token not found

  Response headers:
    Referrer-Policy: no-referrer
```

**Why two-step:** Email clients (Outlook Safe Links, Gmail, corporate gateways) prefetch URLs in emails via GET. A single-step GET that marks the token as used would be consumed by the scanner before the user clicks. The GET only redirects to the web viewer — the actual verification happens when the user clicks the "Verify" button, which sends a POST that scanners don't trigger.

Implementation:
1. `GET /auth/verify-email?token=<uuid>`: validate token exists and is not expired (but do NOT consume it). Redirect to `https://view.witness.video/confirm-email?token=<uuid>`.
2. `POST /auth/verify-email-link`: find token by value, `token_type = 'link'`, `used_at IS NULL`, `expires_at > now`. Set `email_verified = 1` on user, set `used_at` on token. Return `{ "verified": true }`.
3. Set `Referrer-Policy: no-referrer` on all responses to prevent token leakage via Referer header.

#### `POST /auth/resend-verification`

```
Request:  { "email": "user@example.com" }
No auth required (user may not have token handy)

Success (200): { "message": "If this email is registered, a verification email was sent" }
Errors:
  429: Rate limited (max 3 resends per hour per email)
```

Implementation:
1. Look up user by email (normalized lowercase)
2. If not found OR already verified: return same 200 message (no enumeration)
3. Invalidate any existing unused tokens for this user
4. Generate new token (code for mobile users, link for web users)
5. Send email
6. Return 200

How to determine code vs link: check `registration_client` field on user record (`'app'` → code, `'web'` → link).

#### `GET /auth/status`

Returns the current user's verification state. **This endpoint reads from D1, not from the JWT claim.** This is intentional — it is the mechanism by which the web viewer's polling loop detects that verification happened server-side while the client still holds an old JWT.

```
Headers:  Authorization: Bearer <access_token>

Success (200): { "email_verified": true, "email": "user@example.com" }
Errors:
  401: Not authenticated
```

Implementation:
1. Get user_id from JWT (does NOT check `email_verified` claim — this route is exempt)
2. Query D1: `SELECT email, email_verified FROM users WHERE id = ?`
3. Return `{ email_verified: boolean, email: string }`

This is the **one endpoint** where a D1 query for verification state is intentional and expected. All other routes use the JWT claim.

### Token Refresh: Must Include `email_verified`

The `POST /auth/refresh` endpoint currently only reads the `refresh_tokens` table — it does not query the `users` table. After this change, **refresh must also query `users.email_verified`** so the new JWT carries the current value.

This is how the client picks up `email_verified: true` after verifying: call refresh → get new JWT with updated claim → middleware allows all routes.

Update `generateAccessToken` signature to accept `email_verified` (or a general claims object), and update all call sites: signup, login, refresh.

### Auth Middleware: Enforce Verification

**Use JWT claims, not D1 queries.** The current middleware is stateless — it verifies the JWT and extracts `userId` without touching D1. Adding a D1 read for `email_verified` on every request (including every chunk upload) is a performance regression. Instead:

1. Add `email_verified: boolean` as a claim in the JWT payload when generating access tokens
2. Check the claim in middleware — no database hit
3. After successful verification, the user must refresh their access token to get a new JWT with `email_verified: true`
4. The verification endpoint response should include `{ "verified": true, "requires_token_refresh": true }` to signal the client

**Staleness window:** Up to 15 minutes (access token lifetime). Acceptable because verification is a one-time event. The user refreshes their token immediately after verifying.

Modify `authMiddleware` in `middleware/auth.ts`:

```typescript
// After JWT validation and userId extraction:
// Check email_verified claim for all routes EXCEPT:
const VERIFICATION_EXEMPT_ROUTES = [
  'POST /auth/verify-email',
  'POST /auth/verify-email-link',
  'POST /auth/resend-verification',
  'POST /auth/refresh',
  'POST /auth/logout',
  'DELETE /auth/account',
  'GET /auth/status',
];

const emailVerified = payload.email_verified;

if (!isExempt && !emailVerified) {
  return c.json({
    error: 'Email not verified',
    code: 'EMAIL_NOT_VERIFIED'
  }, 403);
}
```

This is a single enforcement point. No per-route checks scattered across the codebase.

**Exempt routes explained:**
- `verify-email`, `verify-email-link`: verification itself
- `resend-verification`: requesting a new code/link
- `refresh`: getting a new access token (needed to pick up `email_verified: true` after verifying)
- `logout`: always allowed
- `DELETE /auth/account`: so unverified users can self-delete and re-register with correct email (see "Wrong email recovery" below)
- `GET /auth/status`: so clients can check verification state

### Registration Flow Changes

#### `POST /auth/signup` (mobile)

After creating user (with `registration_client = 'app'`):
1. Generate 6-digit code using `crypto.getRandomValues`:
   ```typescript
   const arr = new Uint32Array(1);
   crypto.getRandomValues(arr);
   const code = String(100000 + (arr[0] % 900000)).padStart(6, '0');
   ```
   Note: modular bias is negligible here (2^32 / 900000 ≈ 4772 — bias < 0.02%).
2. Store in `email_verification_tokens` (type: 'code', expires: 1 hour)
3. Send verification code email. If send fails, log the error but still return success — user can resend.
4. Return existing response + `email_verified: false`

#### `POST /auth/register` (web)

After creating user (with `registration_client = 'web'`):
1. Generate UUID link token: `crypto.randomUUID()`
2. Store in `email_verification_tokens` (type: 'link', expires: 1 hour)
3. Send verification link email. If send fails, log the error but still return success — user can resend.
4. Return existing response + `email_verified: false`

**Token expiry is 1 hour** (not 24 hours). Aligned with the anti-squatting window so there's no confusing state where a token is "valid" but the account has been replaced. If the user doesn't verify within an hour, they resend to get a fresh token.

#### Anti-squatting check (both paths)

Before the existing "email already exists" 409 error:
1. Check if existing account has `email_verified = 0`
2. Check if existing account `created_at` is > 1 hour ago
3. If both true:
   a. If the old account used an invite code, decrement that code's `use_count` (so the invite isn't wasted)
   b. DELETE the old account in a D1 batch with the new INSERT (CASCADE clears tokens, refresh tokens, etc.)
4. Proceed with new registration

The DELETE + INSERT must be in a **D1 batch** to avoid a window where the email is freed but the new account hasn't been created yet. If two concurrent registrations race, one gets the UNIQUE constraint violation (409) — this is expected and correct.

#### Wrong email recovery

If a user realizes they typed their email wrong, they need a way out faster than the 1-hour anti-squatting window. The `DELETE /auth/account` endpoint is on the exempt routes list, so unverified users can self-delete their account immediately, then re-register with the correct email.

The Android verification screen and web verification pending screen should show a "Wrong email? Start over" link that:
1. Calls `DELETE /auth/account` (with password confirmation)
2. Redirects to the registration screen

### Uncomment Share Claiming Check

In `shares.ts` lines 288-290, uncomment:
```typescript
if (user.email_verified !== 1) {
  return c.json({ error: 'Please verify your email address before claiming shares' }, 403);
}
```

This is now redundant with middleware enforcement but serves as defense-in-depth.

---

## Android Changes

### Verification Screen

After signup, navigate to `VerifyEmailActivity`:

- Header: "Check your email"
- Subtext: "We sent a 6-digit code to **[email]**. Enter it below."
- Helper text: "Don't see it? Check your spam or junk folder."
- 6-digit input field (numeric keyboard, supports paste via `autocomplete="one-time-code"`)
- "Verify" button
- "Resend code" link (shows remaining resends: "Resend code (2 left)", with 45s cooldown between resends)
- "Wrong email? [Start over]" — calls DELETE /auth/account, returns to registration
- "Need to record right now? Your phone's built-in camera still works — but recordings won't be uploaded or protected." with button that opens native camera via intent

**Error states:**
- Wrong code: "Incorrect code. [X] attempts remaining." (inline, below input)
- Too many attempts: "Too many attempts. Tap 'Resend code' to get a new one."
- Rate limited on resend: "You can request a new code in [X] minutes."
- Network error: "Couldn't reach server. Check your connection and try again." (with retry button)

### App Gate

In `MainActivity` or the nav controller, check `email_verified` from the stored auth state:
- If `false`: redirect to `VerifyEmailActivity`
- If `true`: proceed to camera/library
- On 403 `EMAIL_NOT_VERIFIED` from any API call: redirect to verification screen

### Auth State Storage

Add `email_verified: Boolean` to whatever stores auth state (SharedPreferences or equivalent). Update it:
- On login response
- After successful verification

---

## Web Viewer: Full Registration + Verification Flow

A web user's journey, step by step:

### 1. User receives share link

Someone shares a Witness library link with them (e.g. via text, email, messaging app). The link points to `view.witness.video/share/<token>`.

### 2. User lands on share page → prompted to register

Web viewer shows: "To view this shared library, create an account or log in." User clicks "Create account."

### 3. User registers

Fills out email, password, invite code. Submits. Backend creates user (`email_verified = 0`), sends verification link email, returns tokens with `email_verified: false`.

### 4. Verification pending screen

Web viewer receives `email_verified: false` in the response. Instead of proceeding to the share claim flow, it shows:

- "Check your email"
- "We sent a verification link to **[email]**. Click the link in the email to verify your account."
- "Don't see it? Check your spam or junk folder."
- "Didn't receive it? [Resend verification email]" (rate limited, shows remaining resends and cooldown)
- "Wrong email? [Start over]" — calls DELETE /auth/account, returns to registration
- The original share link context is preserved (stored in session/localStorage) so the user doesn't lose it

**Auto-detection of verification:** This screen polls `GET /auth/status` every 5 seconds. When the server returns `email_verified: true`, the screen auto-advances to the share claim flow. This handles the tab fragmentation problem — the user clicks the verification link in a new tab, but the original tab detects the change and advances without manual refresh.

The user **cannot** claim shares, view videos, or access any library functionality from this screen.

### 5. User clicks verification link in email

Link: `https://api.witness.video/auth/verify-email?token=<uuid>`

Backend validates token exists and is not expired (but does NOT consume it). Redirects to `https://view.witness.video/confirm-email?token=<uuid>`.

### 6. Confirmation page (new tab)

Route: `/confirm-email?token=<uuid>`

- "Almost there!"
- "Click below to verify your email address."
- Button: "Verify my email" → sends `POST /auth/verify-email-link` with `{ "token": "<uuid>" }`
- On success: shows "Email verified!" and "You can close this tab — your other tab will update automatically."
- On failure (expired/used): shows "This link has expired. Go back to the app and request a new one."

**Why a confirmation page instead of direct verification:** Email clients (Outlook Safe Links, Gmail, corporate gateways) prefetch URLs via GET. If the GET consumed the token, the scanner would verify the account before the user clicks. The two-step pattern (GET redirects → user clicks POST button) prevents this.

Meanwhile, the original tab from step 4 detects the verification via polling and auto-advances.

### 7. User claims share (original tab)

The original tab auto-advanced after detecting verification. It refreshes the access token (to get a JWT with `email_verified: true`), restores the share link from localStorage, and proceeds to claim flow.

If the original tab was closed: user navigates back to the share link. Login response has `email_verified: true`. Proceeds to claim.

### 8. User views shared videos

Standard library view. Share claimed, videos accessible, decryption with wrapped keys. Normal flow from here.

### Returning unverified user (edge case)

User registered but never verified. Comes back later, logs in:
- Login response has `email_verified: false`
- Web viewer shows verification pending screen (same as step 4) with resend option
- Blocks all other functionality until verified

### What's blocked for unverified web users

Everything except:
- Verifying their email
- Resending the verification email
- Logging out

Specifically blocked:
- Claiming shares
- Viewing shared videos
- Accessing any library content
- Any authenticated API call (middleware returns 403 `EMAIL_NOT_VERIFIED`)

---

## Email Content

**Subject line safety:** The word "Witness" in a verification email signals "this person uses a police-recording app" to anyone who sees the inbox. For users with monitored email (shared devices, workplace email, domestic surveillance), this is a targeting risk. Keep subject lines generic. The sender name "Witness" is unavoidable (SPF/DKIM require it), but the subject and body should be neutral.

### Verification Code (Mobile)

```
From: Witness <noreply@witness.video>
Subject: Your verification code

Your code is: 123456

This code expires in 1 hour.

If you didn't request this, ignore this email.
```

### Verification Link (Web)

```
From: Witness <noreply@witness.video>
Subject: Verify your account

Verify your email address:

https://api.witness.video/auth/verify-email?token=<uuid>

This link expires in 1 hour.

If you didn't request this, ignore this email.
```

Plain text only. No HTML, no branding, no tracking pixels. No mention of "recording," "police," "evidence," or anything that reveals the app's purpose. Consistent with privacy-first values.

---

## Security Considerations

### Code Brute Force

6-digit code = 1,000,000 possibilities. Mitigations:
- 10 attempts per code (tracked via `attempt_count` on token row in D1)
- After 10 failures, token is dead — user must request new code via resend
- At 10 attempts max, brute force probability: 0.001% per code
- Resend is rate-limited to 3/hour, so sustained brute force is impractical

### Token Security

- Codes: generated with `crypto.getRandomValues`, not `Math.random()`
- Link tokens: UUID v4 (122 bits entropy)
- All tokens single-use (`used_at` set on consumption)
- All tokens expire (1 hour, aligned with anti-squatting window)
- Old tokens invalidated when new one requested (batch: UPDATE existing + INSERT new)
- Link verification uses two-step pattern (GET → confirmation page → POST) to prevent email scanner prefetch
- `Referrer-Policy: no-referrer` on all verification responses to prevent token leakage

### Email Enumeration

- Registration: 409 on duplicate is unavoidable (user needs to know), but mitigated by invite codes gating registration during beta
- Resend: same response regardless of whether email exists
- Verification: errors don't reveal whether account exists

### Timing

- Use constant-time comparison for code verification via `timingSafeEqual` on `Uint8Array` representations
- Handle length mismatch without timing leak (pad shorter input before comparison)
- Resend endpoint processes at same speed regardless of email existence

### Verification State in JWT

`email_verified` is embedded as a JWT claim rather than queried from D1 per-request. This means:
- After verification, the claim is stale until the token is refreshed (up to 15 min)
- The verify endpoint tells the client to refresh their token
- An attacker who somehow un-verifies an account (not possible via API) would still have a valid JWT with `email_verified: true` for up to 15 minutes
- This is acceptable: verification is monotonic (once verified, stays verified)

---

## Environment Setup

### DNS (one-time)

Add Resend DNS records to `witness.video` domain:
- SPF, DKIM, DMARC records per Resend onboarding

### Worker Secrets

```bash
wrangler secret put RESEND_API_KEY
```

### Env Type Update

```typescript
interface Env {
  // existing...
  RESEND_API_KEY: string;
}
```

---

## Implementation Order

1. **Resend setup** — DNS verification (SPF, DKIM, DMARC), API key as Worker secret, test email send
2. **Migration 016** — email_verification_tokens table + `registration_client` column + auto-verify existing users
3. **JWT changes** — add `email_verified` claim to access token generation in `services/auth.ts`
4. **Email service** — `services/email.ts` (Resend wrapper with error handling and logging)
5. **Verification endpoints** — `POST /auth/verify-email` (code), `GET /auth/verify-email` (redirect), `POST /auth/verify-email-link` (link confirm), `POST /auth/resend-verification`
6. **Registration flow** — send verification on signup/register, anti-squatting with D1 batch, invite code recovery on anti-squatting delete, set `registration_client`
7. **Middleware enforcement** — `email_verified` JWT claim check in auth middleware with exempt routes
8. **Uncomment share check** — defense-in-depth in shares.ts
9. **Web viewer** — confirmation page (`/confirm-email`), verification pending screen with polling, login gate, "wrong email" escape, share context preservation
10. **Android** — VerifyEmailActivity with error states, app gate, auth state update, "wrong email" escape, camera fallback
11. **Tests** — backend unit tests for all new endpoints, edge cases, anti-squatting race conditions

Steps 1-8 are backend. Steps 9-10 are client. Step 11 spans both.

**Deploy note:** Migration 016 auto-verifies existing users, so the middleware enforcement can go live without bricking anyone. New registrations after deploy go through verification.

---

## Success Criteria

- [ ] Verification email sent on registration (both mobile and web paths)
- [ ] 6-digit code verification works (mobile)
- [ ] Two-step link verification works (web) — not consumed by email scanners
- [ ] `email_verified` embedded in JWT claims (no D1 query per request)
- [ ] All authenticated endpoints return 403 until verified (except exempt routes)
- [ ] Existing users auto-verified by migration (not bricked on deploy)
- [ ] Unverified accounts replaced after 1 hour on re-registration (with invite code recovery)
- [ ] Anti-squatting DELETE + INSERT in D1 batch (atomic)
- [ ] Resend works with rate limiting (3/hour/email)
- [ ] Code brute force limited (10 attempts/code, tracked in D1)
- [ ] No email enumeration on resend endpoint
- [ ] "Wrong email" self-delete works for unverified users
- [ ] Web verification pending screen polls `/auth/status` and auto-advances
- [ ] Android shows verification screen with error states, blocks app access until verified
- [ ] Web shows verification pending, blocks all functionality until verified
- [ ] Plain text emails, neutral subject lines, no tracking
- [ ] `Referrer-Policy: no-referrer` on verification responses
- [ ] Email send failures logged (not swallowed)
- [ ] All backend changes have unit tests
