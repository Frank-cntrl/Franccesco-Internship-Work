# [SUPERSEDED] Witness PII Protection Specification

**Status**: SUPERSEDED — See `docs/specs/architecture-overview.md` Section 10 for the updated PII inventory.
**Last updated**: 2026-02-02

---

## Overview

This document specifies how Witness protects Personally Identifiable Information (PII). Our approach follows two principles:

1. **Minimize collection** — Only collect what we absolutely need
2. **Encrypt what we must store** — Make data useless without proper authorization

Witness is designed so that a database breach reveals minimal useful information about users. Video content is already E2E encrypted (covered in `SECURITY.md`). This document focuses on the PII that exists outside that encryption envelope.

---

## What PII We Collect

### Data We Store

| Data | Purpose | Encrypted at Rest | Notes |
|------|---------|-------------------|-------|
| **Email address** | Account identification, password reset, notifications | Yes (field-level) | Required for account creation |
| **Password hash** | Authentication | N/A (hashed, not encrypted) | PBKDF2-SHA256, 100K iterations |
| **Account creation date** | Account management, legal compliance | No | Low sensitivity |
| **Storage used (bytes)** | Enforce limits, billing | No | Low sensitivity |
| **Public key** | Enable encryption for contacts | No | Public by design |
| **Encrypted private key** | Key recovery on new devices | Yes (user-encrypted) | We cannot decrypt |
| **Video upload timestamps** | Retention policy, chain of custody | No | When blobs arrived |
| **Video/chunk sizes** | Storage calculation | No | Low sensitivity |

### Data We Do NOT Collect

| Data | Why Not |
|------|---------|
| **IP addresses** | Not logged at application layer. Cloudflare may retain briefly at edge for abuse prevention, but we don't store or access them. |
| **Device identifiers** | Not needed for MVP; would add to attack surface |
| **Location data** | Encrypted inside video chunks; we never see it |
| **Phone numbers** | Not required; email is sufficient |
| **Real names** | Not required; email serves as identifier |
| **Payment card numbers** | Stripe handles this; we only store Stripe customer ID |

### Decision: IP Address Logging

**We do not log IP addresses at the application layer.**

Rationale:
- IP addresses can identify users even without email
- Combined with timestamps, they create a surveillance-useful dataset
- Our users may be documenting encounters with authorities — their location patterns are sensitive
- Cloudflare provides abuse protection at the edge without us storing IPs

What Cloudflare sees (their infrastructure, not ours):
- Edge request logs with IP addresses (retained per their policies, typically 24-72 hours)
- We do not access these logs except for active abuse investigation
- We cannot be compelled to produce logs we don't have

---

## Encryption at Rest

### Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                     Cloudflare D1 Database                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  users table:                                                    │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │ id: plaintext (UUID, needed for joins)                    │   │
│  │ email: ENCRYPTED (AES-256-GCM)                           │   │
│  │ email_hash: HMAC-SHA256 (for lookups)                    │   │
│  │ password_hash: PBKDF2 hash (not reversible)              │   │
│  │ public_key: plaintext (public by design)                 │   │
│  │ encrypted_private_key: user-encrypted (we can't decrypt) │   │
│  │ created_at: plaintext                                    │   │
│  │ storage_used_bytes: plaintext                            │   │
│  └──────────────────────────────────────────────────────────┘   │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

### Email Encryption

Email addresses are the most sensitive PII we store. They're encrypted at the field level:

**Encryption process:**
```
1. plaintext_email = "user@example.com"
2. normalized_email = lowercase(trim(plaintext_email))
3. nonce = random_bytes(12)  // 96 bits
4. ciphertext = AES-256-GCM(PII_ENCRYPTION_KEY, nonce, normalized_email)
5. stored_email = base64(nonce || ciphertext || auth_tag)
```

**Lookup process:**
```
1. email_hash = HMAC-SHA256(EMAIL_LOOKUP_KEY, normalized_email)
2. SELECT * FROM users WHERE email_hash = ?
3. Decrypt email field for display/communication
```

This design means:
- Database contents don't reveal email addresses in plaintext
- We can still look up users by email (via deterministic hash)
- A database breach exposes encrypted blobs, not raw emails

### Key Management

**Two separate keys for PII:**

| Key | Purpose | Storage | Rotation |
|-----|---------|---------|----------|
| `PII_ENCRYPTION_KEY` | Encrypts email field | Cloudflare Workers secret | Annual or on suspected compromise |
| `EMAIL_LOOKUP_KEY` | HMAC for email lookups | Cloudflare Workers secret | Requires re-hashing all emails |

**Key derivation:**
- Keys are 256-bit random values
- Generated via cryptographically secure random number generator
- Stored as Cloudflare Workers secrets (not in code, not in environment variables visible to logs)

**Separation from video encryption:**
- PII encryption keys are completely separate from video content encryption
- Video keys are user-controlled (generated on device, we never have them)
- PII keys are server-side (we control them for account management)
- Compromising PII keys does not compromise video content

### Why Not Encrypt Everything?

Some fields remain plaintext:
- `id` — Required for database joins and foreign keys
- `created_at` — Low sensitivity, needed for queries
- `storage_used_bytes` — Low sensitivity, needed for limit enforcement
- `public_key` — Public by design; useless without corresponding private key

Encrypting these would add complexity without meaningful security benefit.

---

## Access Controls

### Who Can Access PII

| Actor | Access Level | How |
|-------|--------------|-----|
| **Application code** | Read/write via API | Authenticated Workers with secrets |
| **Database admin** | Encrypted data only | D1 console shows ciphertext |
| **Cloudflare** | Encrypted data + keys exist in Workers | Theoretical access; see trust model below |
| **Law enforcement** | Via legal process | See subpoena section |
| **Witness employees** | None directly | No production database access in normal operation |

### Cloudflare Trust Model

We use Cloudflare for infrastructure. This means:
- Cloudflare could theoretically access our Workers secrets
- Cloudflare could theoretically access D1 data
- We accept this tradeoff because:
  - Cloudflare has strong security practices and legal/reputational incentives
  - The alternative (self-hosting) has higher operational risk for a small team
  - Our most sensitive data (video content) is E2E encrypted with user keys — even Cloudflare can't access it
  - PII encryption adds defense-in-depth against database-only breaches

**Bottom line:** We trust Cloudflare with operational access. We don't trust them with video content (E2E encrypted). We add encryption to PII as defense-in-depth, not because we distrust Cloudflare specifically.

### Principle of Least Privilege

**Application access:**
- Workers only have secrets they need
- Upload Workers don't need `PII_ENCRYPTION_KEY`
- Auth Workers have PII keys; video Workers don't

**Admin access:**
- No standing access to production secrets
- D1 console access requires Cloudflare account auth
- All admin actions logged by Cloudflare

### Audit Logging

**What we log:**
| Event | Logged Data | Retention |
|-------|-------------|-----------|
| Login attempt | Success/failure, timestamp, user_id (not email) | 30 days |
| Account creation | Timestamp, user_id | 30 days |
| Password change | Timestamp, user_id | 30 days |
| Account deletion | Timestamp, user_id | 90 days |
| PII access (read decrypted email) | Timestamp, user_id, accessor, reason | 90 days |

**What we don't log:**
- IP addresses
- Full email addresses (only hashed for lookup)
- Password attempts (just success/failure count)

**Log storage:**
- Stored in separate D1 table
- Not encrypted (contains no PII, just IDs and timestamps)
- Auto-deleted after retention period

---

## Retention Policies

### Account Data

| Data | Retention | Trigger |
|------|-----------|---------|
| Active account | Indefinite | User maintains account |
| Deleted account | 30 days | User requests deletion |
| Email (after deletion) | Deleted immediately | Account deletion |
| Password hash | Deleted immediately | Account deletion |
| User ID | Retained 90 days | Required for audit trail |

### Deletion Process

When a user deletes their account:

```
Day 0 (immediate):
├── Email field: Overwritten with null, then row updated
├── Password hash: Overwritten with null
├── encrypted_private_key: Deleted
├── All videos: Deleted from R2
├── All shares: Deleted
├── All contacts: Relationships removed
└── Account marked as "deleted"

Day 30:
├── User record: Hard deleted
└── Associated data: Hard deleted

Day 90:
└── Audit logs referencing user_id: Deleted
```

**Why 30-day soft delete?**
- Allows recovery from accidental deletion
- Provides time to process any pending legal requests
- User can request immediate hard delete (we comply within 72 hours)

### Log Retention

| Log Type | Retention | Rationale |
|----------|-----------|-----------|
| Auth events | 30 days | Security monitoring |
| API errors | 30 days | Debugging |
| Audit logs | 90 days | Compliance, investigation |
| Cloudflare edge logs | 24-72 hours | Cloudflare policy, not ours |

### Backup Retention

**Current approach (MVP):**
- D1 automatic backups: 30 days (Cloudflare default)
- No separate backup system

**Implication:** Deleted data may exist in backups for up to 30 days. This is a known limitation we accept for operational simplicity in MVP.

**Future consideration:** For stricter compliance, implement backup encryption with separate keys that can be rotated/destroyed.

---

## Subpoena Response

### What We Can Provide

If served with valid legal process (subpoena, court order, warrant):

| Data | Provided | Notes |
|------|----------|-------|
| Email address | Yes | We can decrypt with our keys |
| Account creation date | Yes | Plaintext |
| Account status | Yes | Active, deleted, suspended |
| Storage used | Yes | Plaintext |
| Video upload timestamps | Yes | When we received encrypted blobs |
| Encrypted video blobs | Yes | **Useless without user's keys** |
| Password hash | Yes, if ordered | Useless for accessing content |
| Trusted contact relationships | Partial | We see key blobs, not who they decrypt for |

### What We Cannot Provide

| Data | Why |
|------|-----|
| Video content | E2E encrypted; we don't have decryption keys |
| Video decryption keys | Exist only on user devices |
| GPS/location from videos | Encrypted inside video chunks |
| Recording timestamps | Encrypted inside video chunks |
| IP addresses | We don't log them |
| Browsing/usage patterns | We don't track beyond basic auth |

### Legal Response Process

**Upon receiving legal request:**

1. **Verify legitimacy**
   - Confirm request is from valid legal authority
   - Verify scope is legally permissible
   - Consult legal counsel if scope is broad or unusual

2. **Narrow scope where possible**
   - Challenge overly broad requests
   - Provide only what's specifically requested
   - Assert applicable privileges

3. **Notify user (if permitted)**
   - Unless gag order prohibits
   - Delay notification if legally required
   - Provide notice at earliest permitted time

4. **Document response**
   - Log what was requested
   - Log what was provided
   - Log any objections raised

5. **Provide data**
   - Decrypt PII as necessary
   - Provide encrypted blobs (which we cannot decrypt)
   - Certify in writing that video content cannot be decrypted by us

### National Security Letters / FISA

If we receive requests we cannot disclose:
- We will comply with valid legal requirements
- We will challenge requests we believe are unlawful
- We will update our transparency report with aggregate statistics where permitted

**Warrant canary:** Consider implementing in future versions.

---

## Technical Implementation

### Database Schema (PII Fields)

```sql
-- Modified users table with encrypted email
CREATE TABLE users (
    id TEXT PRIMARY KEY,                    -- UUID, plaintext
    email_encrypted TEXT NOT NULL,          -- AES-256-GCM encrypted
    email_hash TEXT UNIQUE NOT NULL,        -- HMAC-SHA256 for lookups
    email_verified INTEGER DEFAULT 0,
    password_hash TEXT NOT NULL,            -- PBKDF2-SHA256
    public_key TEXT,
    encrypted_private_key TEXT,
    storage_used_bytes INTEGER DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER                      -- Soft delete timestamp
);

CREATE INDEX idx_users_email_hash ON users(email_hash);
```

### Encryption Implementation (Hono Backend)

```typescript
// src/services/pii.ts

import { encodeBase64, decodeBase64 } from 'hono/utils/encode';

interface Env {
  PII_ENCRYPTION_KEY: string;  // 32-byte key, base64 encoded
  EMAIL_LOOKUP_KEY: string;    // 32-byte key, base64 encoded
}

/**
 * Encrypt an email address for storage
 */
export async function encryptEmail(email: string, env: Env): Promise<string> {
  const normalized = email.toLowerCase().trim();
  const encoder = new TextEncoder();
  const data = encoder.encode(normalized);

  // Import key
  const keyBytes = decodeBase64(env.PII_ENCRYPTION_KEY);
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  // Generate nonce
  const nonce = crypto.getRandomValues(new Uint8Array(12));

  // Encrypt
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce },
    key,
    data
  );

  // Combine: nonce || ciphertext (includes auth tag)
  const combined = new Uint8Array(nonce.length + ciphertext.byteLength);
  combined.set(nonce, 0);
  combined.set(new Uint8Array(ciphertext), nonce.length);

  return encodeBase64(combined);
}

/**
 * Decrypt an email address for use
 */
export async function decryptEmail(encrypted: string, env: Env): Promise<string> {
  const combined = decodeBase64(encrypted);
  const nonce = combined.slice(0, 12);
  const ciphertext = combined.slice(12);

  // Import key
  const keyBytes = decodeBase64(env.PII_ENCRYPTION_KEY);
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'AES-GCM' },
    false,
    ['decrypt']
  );

  // Decrypt
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: nonce },
    key,
    ciphertext
  );

  const decoder = new TextDecoder();
  return decoder.decode(plaintext);
}

/**
 * Generate deterministic hash for email lookups
 */
export async function hashEmailForLookup(email: string, env: Env): Promise<string> {
  const normalized = email.toLowerCase().trim();
  const encoder = new TextEncoder();

  // Import key for HMAC
  const keyBytes = decodeBase64(env.EMAIL_LOOKUP_KEY);
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  // Generate HMAC
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(normalized)
  );

  return encodeBase64(new Uint8Array(signature));
}
```

### Usage in Auth Routes

```typescript
// src/routes/auth.ts

import { encryptEmail, decryptEmail, hashEmailForLookup } from '../services/pii';

// During signup
app.post('/auth/signup', async (c) => {
  const { email, password, public_key, encrypted_private_key } = await c.req.json();

  // Encrypt email for storage
  const emailEncrypted = await encryptEmail(email, c.env);

  // Hash email for lookups
  const emailHash = await hashEmailForLookup(email, c.env);

  // Check if email already exists
  const existing = await c.env.DB.prepare(
    'SELECT id FROM users WHERE email_hash = ?'
  ).bind(emailHash).first();

  if (existing) {
    return c.json({ error: 'Email already registered' }, 409);
  }

  // Insert user with encrypted email
  const userId = crypto.randomUUID();
  await c.env.DB.prepare(`
    INSERT INTO users (id, email_encrypted, email_hash, password_hash, public_key, encrypted_private_key, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    userId,
    emailEncrypted,
    emailHash,
    await hashPassword(password),
    public_key,
    encrypted_private_key,
    Date.now(),
    Date.now()
  ).run();

  // ... generate tokens, return response
});

// During login
app.post('/auth/login', async (c) => {
  const { email, password } = await c.req.json();

  // Hash email for lookup
  const emailHash = await hashEmailForLookup(email, c.env);

  // Find user
  const user = await c.env.DB.prepare(
    'SELECT * FROM users WHERE email_hash = ? AND deleted_at IS NULL'
  ).bind(emailHash).first();

  if (!user || !await verifyPassword(password, user.password_hash)) {
    return c.json({ error: 'Invalid credentials' }, 401);
  }

  // ... verify password, generate tokens, return response
});
```

### Key Generation (Setup)

```bash
# Generate PII encryption key (32 bytes = 256 bits)
openssl rand -base64 32

# Generate email lookup key (32 bytes = 256 bits)
openssl rand -base64 32

# Set as Cloudflare Workers secrets
wrangler secret put PII_ENCRYPTION_KEY
wrangler secret put EMAIL_LOOKUP_KEY
```

### Audit Logging Implementation

```typescript
// src/services/audit.ts

interface AuditEvent {
  event_type: string;
  user_id: string | null;
  actor_id: string | null;
  details: Record<string, unknown>;
  timestamp: number;
}

export async function logAuditEvent(
  db: D1Database,
  event: Omit<AuditEvent, 'timestamp'>
): Promise<void> {
  await db.prepare(`
    INSERT INTO audit_log (id, event_type, user_id, actor_id, details, timestamp)
    VALUES (?, ?, ?, ?, ?, ?)
  `).bind(
    crypto.randomUUID(),
    event.event_type,
    event.user_id,
    event.actor_id,
    JSON.stringify(event.details),
    Date.now()
  ).run();
}

// Usage
await logAuditEvent(c.env.DB, {
  event_type: 'login_success',
  user_id: user.id,
  actor_id: user.id,
  details: { method: 'password' }
});

await logAuditEvent(c.env.DB, {
  event_type: 'pii_access',
  user_id: targetUser.id,
  actor_id: adminUser.id,
  details: { reason: 'support_request', fields: ['email'] }
});
```

### Audit Log Schema

```sql
CREATE TABLE audit_log (
    id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    user_id TEXT,                    -- User affected
    actor_id TEXT,                   -- User/system taking action
    details TEXT,                    -- JSON blob
    timestamp INTEGER NOT NULL
);

CREATE INDEX idx_audit_log_user_id ON audit_log(user_id);
CREATE INDEX idx_audit_log_timestamp ON audit_log(timestamp);
CREATE INDEX idx_audit_log_event_type ON audit_log(event_type);

-- Auto-delete old audit logs (run daily via cron trigger)
-- DELETE FROM audit_log WHERE timestamp < (unixepoch() * 1000 - 90 * 24 * 60 * 60 * 1000);
```

---

## Migration Path

### For Existing Users

If implementing PII encryption on an existing database with plaintext emails:

```typescript
// Migration script (run once)
async function migrateEmails(db: D1Database, env: Env) {
  const users = await db.prepare('SELECT id, email FROM users').all();

  for (const user of users.results) {
    const emailEncrypted = await encryptEmail(user.email, env);
    const emailHash = await hashEmailForLookup(user.email, env);

    await db.prepare(`
      UPDATE users
      SET email_encrypted = ?, email_hash = ?, email = NULL
      WHERE id = ?
    `).bind(emailEncrypted, emailHash, user.id).run();
  }
}
```

### Key Rotation

**If PII_ENCRYPTION_KEY is compromised:**

1. Generate new key
2. Decrypt all emails with old key
3. Re-encrypt with new key
4. Update Workers secret
5. Delete old key

**If EMAIL_LOOKUP_KEY is compromised:**

1. Generate new key
2. Re-hash all emails with new key
3. Update all `email_hash` values
4. Update Workers secret
5. Delete old key

This is more disruptive (requires touching every user record) but maintains security.

---

## Compliance Considerations

### GDPR (EU Users)

- **Right to access:** User can request their data; we decrypt and provide
- **Right to deletion:** We support account deletion with 30-day soft delete
- **Data minimization:** We collect only necessary PII
- **Purpose limitation:** Email used only for account management, not marketing

### CCPA (California Users)

- **Right to know:** User can request what PII we hold
- **Right to delete:** We support account deletion
- **Right to opt-out of sale:** We don't sell data

### Children (COPPA)

- Witness is not intended for users under 13
- No age verification currently implemented
- Terms of service require user to be 13+

---

## Future Enhancements

### Considered for Post-MVP

1. **Hardware security module (HSM)** for key storage
2. **Warrant canary** in transparency report
3. **Anonymous accounts** (no email required, limited features)
4. **Encrypted backups** with separate rotatable keys
5. **Zero-knowledge account recovery** via trusted contacts

### Not Planned

1. **Blockchain-based identity** — Adds complexity without clear benefit
2. **Tor/onion service** — Out of scope for target users
3. **Full homomorphic encryption** — Not practical with current technology

---

## Summary

| Protection | Implementation |
|------------|----------------|
| Email addresses | AES-256-GCM encrypted at rest |
| Email lookups | HMAC-SHA256 (deterministic, not reversible to email) |
| Passwords | PBKDF2-SHA256, 100K iterations |
| IP addresses | Not logged |
| Video content | E2E encrypted (separate system, user-controlled keys) |
| Access control | Separate keys per purpose, least privilege |
| Deletion | 30-day soft delete, then hard delete |
| Legal requests | Provide encrypted PII, cannot provide video content |

---

## References

- `../security/SECURITY.md` — Video encryption and overall security architecture
- `./auth-system.md` — Authentication implementation details
- `../specs/MVP-BUILD-SPEC.md` — Data model and API specification
- [OWASP Data Protection Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html)
- [Cloudflare D1 Documentation](https://developers.cloudflare.com/d1/)

---

*Last updated: February 2026*
*Version: 1.0*
