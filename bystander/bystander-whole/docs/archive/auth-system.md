# Witness Authentication System Architecture

**Status**: Design complete, ready for implementation
**Last updated**: 2026-02-02

---

## Overview

This document specifies the authentication system for Witness backend. The system provides user signup, login, session management, and protected routes for video uploads.

### Design Goals

1. **Security first**: Proper password hashing, secure sessions, protection against common attacks
2. **Cloudflare Workers compatible**: Must work within Workers runtime constraints
3. **Simple and auditable**: Minimal complexity for security-critical code
4. **Aligned with MVP spec**: Implements requirements from `../specs/MVP-BUILD-SPEC.md`

---

## Key Design Decisions

### 1. Password Hashing: PBKDF2-SHA256 (with Argon2id upgrade path)

**Decision**: Use PBKDF2-SHA256 via WebCrypto API with 100,000 iterations.

**Rationale**:
- PBKDF2 is natively supported in Cloudflare Workers via WebCrypto API
- No external dependencies or WASM complexity
- Acceptable security per OWASP guidelines with sufficient iterations
- Argon2id WASM implementations have compatibility/stability issues in Workers:
  - Pure JS implementations exceed CPU limits (~14,000ms for `@noble/hashes`)
  - WASM implementations require "unbounded" mode and have deployment complexity
  - Various community libraries have inconsistent quality/maintenance

**Parameters**:
```
algorithm: PBKDF2-SHA256
iterations: 100,000 (OWASP minimum)
salt length: 32 bytes (256 bits)
output length: 32 bytes (256 bits)
```

**Hash format**: `pbkdf2:100000:salt_hex:hash_hex`

**Security trade-off**: PBKDF2 is less resistant to GPU/ASIC attacks than Argon2id because it's not memory-hard. However, with 100,000 iterations it still provides adequate protection for most threat models. The hash format is versioned so we can upgrade to Argon2id later without breaking existing passwords.

**Future enhancement**: Once Argon2id WASM stabilizes in Workers, add support with hash prefix `argon2id:...` and verify passwords against both formats during transition.

### 2. Session Strategy: JWT with Refresh Tokens

**Decision**: Stateless JWT for access tokens, stored refresh tokens in D1.

**Rationale**:
- JWTs are stateless = no database lookup per request = lower latency
- Refresh tokens in D1 enable logout/revocation
- Short access token lifetime (15 min) limits exposure if token leaked
- Refresh tokens (7 days) provide session persistence

**Token Structure**:
```
Access Token (JWT):
{
  "sub": "user_id",
  "exp": <15 minutes from now>,
  "iat": <issued at>
}

Refresh Token (stored in D1):
{
  "id": "token_id",
  "user_id": "user_id",
  "expires_at": <7 days from now>,
  "created_at": <timestamp>
}
```

**Why not session tokens in KV?**
- D1 is simpler (already needed for users table)
- KV adds another binding and cost consideration
- Refresh token lookups are infrequent (every 15 min max)

### 3. Database Schema

New tables added to existing schema:

```sql
-- Users table
CREATE TABLE users (
    id TEXT PRIMARY KEY,              -- UUID
    email TEXT UNIQUE NOT NULL,
    email_verified INTEGER DEFAULT 0, -- Boolean (0/1)
    password_hash TEXT NOT NULL,      -- Argon2id hash
    public_key TEXT,                  -- Base64 encoded (set during client key generation)
    encrypted_private_key TEXT,       -- Encrypted with password-derived key
    encrypted_pin TEXT,               -- iOS only; encrypted for PIN verification
    storage_used_bytes INTEGER DEFAULT 0,
    created_at INTEGER NOT NULL,      -- Unix timestamp ms
    updated_at INTEGER NOT NULL
);

-- Refresh tokens for session management
CREATE TABLE refresh_tokens (
    id TEXT PRIMARY KEY,              -- Token ID (also used as the token value)
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL,      -- Unix timestamp ms
    created_at INTEGER NOT NULL,
    revoked_at INTEGER,               -- Set when token is revoked
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Index for token lookups
CREATE INDEX idx_refresh_tokens_user_id ON refresh_tokens(user_id);

-- Index for user email lookups
CREATE INDEX idx_users_email ON users(email);
```

### 4. How Videos Link to Users

Videos table already has `user_id` foreign key (from MVP spec). The auth middleware extracts user ID from JWT and injects it into request context. Upload routes use this to associate videos with the authenticated user.

```
Request Flow:
1. Client sends: Authorization: Bearer <access_token>
2. Auth middleware verifies JWT
3. Extracts user_id from JWT "sub" claim
4. Adds user_id to request context
5. Route handler uses context.userId for database operations
```

---

## API Specification

### Authentication Endpoints

#### POST /auth/signup

Create a new user account.

**Request**:
```json
{
    "email": "user@example.com",
    "password": "correct-horse-battery-staple",
    "public_key": "base64-encoded-public-key",
    "encrypted_private_key": "base64-encoded-encrypted-private-key",
    "encrypted_pin": "base64-encoded-encrypted-pin"  // iOS only, optional
}
```

**Response (201)**:
```json
{
    "user_id": "uuid",
    "access_token": "jwt-token",
    "refresh_token": "refresh-token-id",
    "expires_in": 900
}
```

**Errors**:
- 400: Invalid input (missing fields, invalid email format)
- 409: Email already exists

**Implementation Notes**:
- Hash password with Argon2id before storing
- Generate UUID for user_id
- Create initial refresh token
- `public_key` and `encrypted_private_key` can be null (set later by client)

#### POST /auth/login

Authenticate and receive tokens.

**Request**:
```json
{
    "email": "user@example.com",
    "password": "correct-horse-battery-staple"
}
```

**Response (200)**:
```json
{
    "user_id": "uuid",
    "access_token": "jwt-token",
    "refresh_token": "refresh-token-id",
    "expires_in": 900,
    "encrypted_private_key": "base64-encoded",
    "encrypted_pin": "base64-encoded"
}
```

**Errors**:
- 401: Invalid credentials (generic message to prevent enumeration)

**Implementation Notes**:
- Verify password against stored Argon2id hash
- Use constant-time comparison
- Return encrypted_private_key for client-side key recovery

#### POST /auth/logout

Invalidate the current refresh token.

**Request Headers**:
- `Authorization: Bearer <access_token>`

**Request Body**:
```json
{
    "refresh_token": "refresh-token-id"
}
```

**Response (200)**:
```json
{
    "success": true
}
```

**Implementation Notes**:
- Mark refresh token as revoked (set `revoked_at`)
- Access token remains valid until expiry (stateless)

#### POST /auth/refresh

Get a new access token using a refresh token.

**Request**:
```json
{
    "refresh_token": "refresh-token-id"
}
```

**Response (200)**:
```json
{
    "access_token": "new-jwt-token",
    "expires_in": 900
}
```

**Errors**:
- 401: Invalid or expired refresh token

**Implementation Notes**:
- Validate refresh token exists, not revoked, not expired
- Issue new access token
- Optionally rotate refresh token (not implemented in MVP)

---

## Security Considerations

### Password Requirements

- Minimum 8 characters
- No maximum length (hash handles any length)
- No complexity requirements (NIST 800-63B recommends against)
- Check against common password list (future enhancement)

### Rate Limiting

Implement rate limiting to prevent brute force:

| Endpoint | Limit | Window |
|----------|-------|--------|
| POST /auth/login | 5 attempts | 15 minutes per email |
| POST /auth/signup | 3 attempts | 1 hour per IP |
| POST /auth/refresh | 10 attempts | 1 minute per user |

**Note**: MVP may use simpler global limits via Cloudflare's built-in rate limiting.

### Token Security

- Access tokens: Short-lived (15 min), stored in memory only (client)
- Refresh tokens: Long-lived (7 days), stored securely (httpOnly cookie or secure storage)
- All tokens transmitted over HTTPS only
- JWT signed with HS256 using `JWT_SECRET` environment variable

### Headers

Protected endpoints must reject requests without valid `Authorization: Bearer <token>` header.

CORS configured to allow:
- Production: `https://witness.app`, `https://www.witness.app`
- Development: `http://localhost:*`

---

## Auth Flow Diagrams

### Signup Flow

```
Client                              Server
  |                                    |
  |-- POST /auth/signup -------------->|
  |   { email, password, ... }         |
  |                                    |-- Validate input
  |                                    |-- Check email not exists
  |                                    |-- Hash password (Argon2id)
  |                                    |-- Generate user UUID
  |                                    |-- Insert user record
  |                                    |-- Generate refresh token
  |                                    |-- Generate access token (JWT)
  |<-- 201 { user_id, access_token, ---|
  |         refresh_token }            |
  |                                    |
```

### Login Flow

```
Client                              Server
  |                                    |
  |-- POST /auth/login --------------->|
  |   { email, password }              |
  |                                    |-- Find user by email
  |                                    |-- Verify password (Argon2id)
  |                                    |-- Generate refresh token
  |                                    |-- Generate access token (JWT)
  |<-- 200 { user_id, access_token, ---|
  |         refresh_token,             |
  |         encrypted_private_key }    |
  |                                    |
```

### Protected Request Flow

```
Client                              Server
  |                                    |
  |-- POST /videos ------------------->|
  |   Authorization: Bearer <token>    |
  |                                    |-- Extract token from header
  |                                    |-- Verify JWT signature
  |                                    |-- Check expiration
  |                                    |-- Extract user_id from claims
  |                                    |-- Process request with user_id
  |<-- 201 { video_id } ---------------|
  |                                    |
```

### Token Refresh Flow

```
Client                              Server
  |                                    |
  |-- POST /auth/refresh ------------->|
  |   { refresh_token }                |
  |                                    |-- Find refresh token in D1
  |                                    |-- Check not revoked
  |                                    |-- Check not expired
  |                                    |-- Generate new access token
  |<-- 200 { access_token } -----------|
  |                                    |
```

---

## Implementation Plan

### Files to Create/Modify

```
witness-validation/backend/
├── src/
│   ├── index.ts              # Add routes, modify to use Hono
│   ├── routes/
│   │   └── auth.ts           # Auth endpoints
│   ├── middleware/
│   │   └── auth.ts           # JWT verification middleware
│   ├── services/
│   │   └── auth.ts           # Password hashing, token generation
│   └── types/
│       └── env.ts            # Environment bindings
├── schema.sql                # Database schema
└── wrangler.toml             # Add D1 binding, secrets
```

### Dependencies to Add

```json
{
  "dependencies": {
    "hono": "^4.0.0"
  }
}
```

**Note**: Hono includes built-in JWT helper functions (`sign`, `verify` from `hono/jwt`). No separate JWT package needed. Password hashing uses native WebCrypto PBKDF2 - no external dependencies.

### Environment Variables / Secrets

```
JWT_SECRET       # Secret for signing JWTs (min 32 chars)
```

Set via: `wrangler secret put JWT_SECRET`

### D1 Setup Commands

```bash
# Create D1 database
wrangler d1 create witness-db

# Apply schema
wrangler d1 execute witness-db --file=schema.sql

# For local development
wrangler d1 execute witness-db --local --file=schema.sql
```

---

## Migration from Current Backend

The current backend uses a simple API key (`X-API-Key` header) for abuse prevention. Migration path:

1. Add new auth routes alongside existing endpoints
2. Update `/upload` to require Bearer token (breaking change)
3. Add auth middleware to all protected routes
4. Remove `X-API-Key` checking (or keep as secondary layer for public endpoints)

### Affected Existing Endpoints

| Endpoint | Current Auth | New Auth |
|----------|--------------|----------|
| GET /health | None | None (public) |
| POST /upload | API Key | Bearer token + user ownership |
| GET /chunk/* | None | Bearer token + access check |
| GET /list | None | Bearer token (admin only or remove) |
| GET /list/* | None | Bearer token + ownership check |

---

## Testing

### Manual Testing Checklist

1. **Signup**
   - [ ] Valid signup creates user and returns tokens
   - [ ] Duplicate email returns 409
   - [ ] Missing fields return 400
   - [ ] Password is hashed (not stored plaintext)

2. **Login**
   - [ ] Valid credentials return tokens
   - [ ] Invalid password returns 401
   - [ ] Non-existent email returns 401 (same error to prevent enumeration)
   - [ ] Returns encrypted_private_key

3. **Protected Routes**
   - [ ] Request without token returns 401
   - [ ] Request with invalid token returns 401
   - [ ] Request with expired token returns 401
   - [ ] Request with valid token succeeds

4. **Token Refresh**
   - [ ] Valid refresh token returns new access token
   - [ ] Revoked refresh token returns 401
   - [ ] Expired refresh token returns 401

5. **Logout**
   - [ ] Logout revokes refresh token
   - [ ] Subsequent refresh attempts fail

### Deploy Verification

```bash
# Deploy to Cloudflare
wrangler deploy

# Test health endpoint
curl https://witness-validation.YOUR_SUBDOMAIN.workers.dev/health

# Test signup
curl -X POST https://witness-validation.YOUR_SUBDOMAIN.workers.dev/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"testpassword123"}'

# Test login
curl -X POST https://witness-validation.YOUR_SUBDOMAIN.workers.dev/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"testpassword123"}'
```

---

## Alternatives Considered

### Session Tokens in KV vs JWT

**Rejected**: Session tokens in KV require a database/KV lookup on every request. For a video upload app where clients may make many chunk upload requests, this adds latency. JWTs are stateless and verify with just the secret.

### bcrypt vs Argon2id

**Rejected**: bcrypt is older and less resistant to GPU/ASIC attacks. Argon2id is the current recommendation (won Password Hashing Competition). WASM implementations make it viable in Workers.

### Storing refresh tokens in JWT

**Rejected**: Refresh tokens need to be revocable (for logout). Storing them in D1 enables revocation. The overhead is acceptable since refresh is infrequent.

---

## Deployment Steps

### Local Development

```bash
cd witness-validation/backend

# Install dependencies
npm install

# Create local D1 database and apply schema
npm run db:migrate:local

# Start local dev server (persists data between restarts)
npm run dev

# Test health endpoint
curl http://localhost:8787/health
```

### Production Deployment

```bash
cd witness-validation/backend

# 1. Create D1 database
wrangler d1 create witness-db
# Copy the database_id from output and update wrangler.toml

# 2. Create R2 bucket (if not already created)
wrangler r2 bucket create witness-videos

# 3. Set JWT secret (generate a strong random string, min 32 chars)
wrangler secret put JWT_SECRET

# 4. Apply database schema
wrangler d1 execute witness-db --file=schema.sql

# 5. Deploy
wrangler deploy

# 6. Test
curl https://witness-backend.YOUR_SUBDOMAIN.workers.dev/health
```

### Full Auth Flow Test

```bash
# Set your worker URL
API_URL="http://localhost:8787"  # or production URL

# 1. Signup
curl -X POST "$API_URL/auth/signup" \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"testpassword123"}'

# Save the tokens from response, then:

# 2. Test protected route with access token
curl "$API_URL/videos" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"

# 3. Refresh token
curl -X POST "$API_URL/auth/refresh" \
  -H "Content-Type: application/json" \
  -d '{"refresh_token":"YOUR_REFRESH_TOKEN"}'

# 4. Login (to verify password hashing works)
curl -X POST "$API_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"testpassword123"}'

# 5. Logout
curl -X POST "$API_URL/auth/logout" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"refresh_token":"YOUR_REFRESH_TOKEN"}'
```

---

## References

- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [NIST SP 800-63B](https://pages.nist.gov/800-63-3/sp800-63b.html)
- [Cloudflare Workers Argon2 Options](https://community.cloudflare.com/t/options-for-password-hashing/138077)
- [argon2-cloudflare GitHub](https://github.com/glotlabs/argon2-cloudflare)
- [Hono JWT Helper](https://hono.dev/docs/helpers/jwt)
- [Hono JWT Middleware](https://hono.dev/docs/middleware/builtin/jwt)
