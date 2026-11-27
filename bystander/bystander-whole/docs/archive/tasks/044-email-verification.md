# Task #44: Email Verification Service Integration

**Type:** Security Enhancement
**Priority:** P2 (Future Enhancement)
**Phase:** 2 (Alpha Polish)
**Status:** Pending - Requires email service integration

---

## Current State (2026-02-04)

**Email verification is NOT currently enforced.** The system works without it:

1. `email_verified` column exists in users table (defaults to 0)
2. Verification check is commented out in `shares.ts:285-287`
3. No verification emails are sent
4. Users self-send invite links (copy/paste, share sheet)

**Why this works for now:**
- Share claiming verifies HMAC(secret, user.email) matches stored recipient_email_hash
- Attacker would need to know both the share token AND the intended recipient email
- Share tokens are UUID v4 (122 bits entropy) - not guessable

See: [system-edge-cases.md](../architecture/system-edge-cases.md) for full security analysis.

---

## Problem (When Service Exists)

Without email verification:
1. Attacker intercepts share link containing recipient email
2. Registers with that email (even if they don't own it)
3. Claims share - HMAC matches because they used the right email
4. Gets access to shared videos

With email verification:
1. Attacker intercepts share link
2. Registers with victim's email
3. **Cannot verify** - verification email goes to real owner
4. Share claiming blocked until verified

---

## Prerequisites

**This task requires email service integration:**
- Resend, Postmark, SendGrid, or Cloudflare Email Workers
- API keys configured in wrangler.toml
- Sender domain verified

Until email service is set up, this task is blocked.

---

## Requirements

### Must Have
1. Send verification email after registration
2. Verification endpoint that sets `email_verified = true`
3. Verification token expires (24 hours)
4. Uncomment and enable verification check in share claiming
5. Resend verification option

### Nice to Have
- Magic link login (verify + login in one click)
- Rate limit verification email sends (prevent spam)
- Email change re-verification

---

## Implementation

### Backend Changes

1. **Email service integration** (`services/email.ts`):
```typescript
export async function sendVerificationEmail(email: string, token: string) {
  // Use Resend/Postmark/etc
}
```

2. **Verification token table**:
```sql
CREATE TABLE email_verification_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
```

3. **Registration flow** (`auth.ts`):
```typescript
// After creating user:
const verifyToken = crypto.randomUUID();
await createVerificationToken(userId, verifyToken);
await sendVerificationEmail(email, verifyToken);
```

4. **Verification endpoint**:
```typescript
// GET /auth/verify-email?token=xxx
// Set email_verified = 1, mark token used
```

5. **Enable verification check** (`shares.ts:285-287`):
```typescript
// Uncomment:
if (user.email_verified !== 1) {
  return c.json({ error: 'Please verify your email address before claiming shares' }, 403);
}
```

### Web Viewer Changes

1. Post-registration screen: "Check your email for verification link"
2. Resend verification button
3. Unverified state: show message, disable share claiming

### Android Changes

None required for MVP - Android users don't claim shares.

---

## Security Considerations

### Verification Token Security
- Tokens must be cryptographically random (UUID v4 or better)
- Tokens must expire (24 hours recommended)
- Tokens must be single-use
- Rate limit resend requests

### Email Enumeration
- Don't reveal if email exists on resend request
- Return same message: "If this email is registered, a verification email was sent"

---

## Success Criteria

- [ ] Email service configured and working
- [ ] Verification email sent on registration
- [ ] Verification link sets email_verified = true
- [ ] Verification link expires after 24 hours
- [ ] Cannot claim shares until verified (check uncommented)
- [ ] Can resend verification email
- [ ] Rate limiting on resend

---

## Dependencies

- **Blocked by:** Email service setup (Resend recommended - see #47 research)
- **Blocks:** None (current system works without it)
- **Related:** #30 (Notification system), #79 (metadata_blob)

---

## Notes

This is a **security enhancement**, not a blocker for current prototype. The HMAC-based email verification at claim time provides baseline security. This task adds defense-in-depth.

See: [system-edge-cases.md](../architecture/system-edge-cases.md)
