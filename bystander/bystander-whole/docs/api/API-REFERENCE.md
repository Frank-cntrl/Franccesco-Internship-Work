# Witness Backend API Reference

> **STALE — DO NOT USE FOR M1 IMPLEMENTATION.** This document reflects the pre-D5=B prototype backend (early 2026). It still references `encrypted_private_key`, `master_key_salt`, and other patterns superseded by architecture decisions D5-D24. The canonical implementation guide for M1 backend work is `docs/planning/m1-tech-plan.md`, which defines all new endpoints per phase. This file is retained as historical reference for the existing prototype codebase only.
>
> — Added 2026-02-10 (threat model review finding H3)

Real-time encrypted video evidence API for the Witness app.

**Base URLs:**
- Production: `https://api.witness.video`
- Development: `http://localhost:8787`

> **Note:** See `docs/infrastructure/ENDPOINTS.md` for authoritative endpoint reference.

**OpenAPI Spec:** [`witness-validation/backend/openapi.yaml`](../../witness-validation/backend/openapi.yaml)

---

## Table of Contents

1. [Authentication](#authentication)
2. [Rate Limiting](#rate-limiting)
3. [Error Handling](#error-handling)
4. [Endpoints](#endpoints)
   - [System](#system)
   - [Authentication](#authentication-endpoints)
   - [Videos](#videos)
   - [Inboxes](#inboxes)
   - [Emergency](#emergency)

---

## Authentication

Most endpoints require Bearer token authentication. After signup or login, include the access token in the Authorization header:

```
Authorization: Bearer <access_token>
```

**Token Lifecycle:**
- Access tokens expire in **15 minutes**
- Use `/auth/refresh` to obtain a new access token
- Refresh tokens are rotated on each use (previous token invalidated)
- Token reuse is detected and invalidates all sessions in that token family

---

## Rate Limiting

Rate limit headers are included in responses:

| Header | Description |
|--------|-------------|
| `X-RateLimit-Limit` | Maximum requests allowed in window |
| `X-RateLimit-Remaining` | Requests remaining in current window |
| `X-RateLimit-Reset` | Unix timestamp when limit resets |
| `Retry-After` | Seconds until retry allowed (429 responses only) |

**Limits by Endpoint:**

| Endpoint | Limit | Window |
|----------|-------|--------|
| `POST /auth/signup` | 3 requests | 1 hour |
| `POST /auth/login` | 5 failed attempts | 15 minutes |
| `POST /auth/recover` | 5 attempts | 15 minutes |
| `POST /inboxes` | 10 requests | 1 minute |

---

## Error Handling

All errors return JSON with an `error` field:

```json
{
  "error": "Error message describing what went wrong"
}
```

**Common HTTP Status Codes:**

| Code | Meaning |
|------|---------|
| 400 | Bad Request - Invalid input |
| 401 | Unauthorized - Missing or invalid auth |
| 403 | Forbidden - Valid auth but insufficient permissions |
| 404 | Not Found - Resource doesn't exist |
| 409 | Conflict - Resource already exists |
| 410 | Gone - Resource was deleted/revoked |
| 413 | Payload Too Large - Request body too big |
| 429 | Too Many Requests - Rate limit exceeded |
| 500 | Internal Server Error |

---

## Endpoints

### System

#### GET /health

Check API health status.

**Response 200:**
```json
{
  "status": "healthy",
  "timestamp": 1706918400000,
  "service": "witness-backend",
  "checks": {
    "database": {
      "status": "healthy",
      "latency_ms": 12
    }
  }
}
```

#### GET /metrics

Get service metrics (internal use).

---

### Authentication Endpoints

#### POST /auth/signup

Create a new user account.

**Request:**
```json
{
  "email": "user@example.com",
  "password": "SecureP@ss123",
  "public_key": "<base64-x25519-public-key>",
  "signing_public_key": "<base64-ed25519-public-key>",
  "encrypted_private_key": "<encrypted-blob>",
  "master_key_salt": "<base64-salt>",
  "recovery_key_hash": "<base64-sha256-hash>"
}
```

**Password Requirements:**
- Minimum 8 characters
- At least one uppercase letter
- At least one lowercase letter
- At least one number

**Response 201:**
```json
{
  "user_id": "550e8400-e29b-41d4-a716-446655440000",
  "access_token": "<jwt-token>",
  "refresh_token": "<refresh-token>",
  "expires_in": 900
}
```

**Errors:**
- `400` - Invalid email format or weak password
- `409` - Email already registered
- `429` - Rate limit exceeded

---

#### POST /auth/login

Authenticate and receive tokens.

**Request:**
```json
{
  "email": "user@example.com",
  "password": "SecureP@ss123"
}
```

**Response 200:**
```json
{
  "user_id": "550e8400-e29b-41d4-a716-446655440000",
  "access_token": "<jwt-token>",
  "refresh_token": "<refresh-token>",
  "expires_in": 900,
  "master_key_salt": "<base64-salt>",
  "public_key": "<base64-public-key>",
  "encrypted_private_key": "<encrypted-blob>",
  "encrypted_pin": "<encrypted-pin>"
}
```

**Errors:**
- `401` - Invalid credentials (same message for wrong email or password)
- `429` - Rate limit exceeded

---

#### POST /auth/logout

Invalidate a refresh token.

**Auth Required:** Yes

**Request:**
```json
{
  "refresh_token": "<refresh-token>"
}
```

**Response 200:**
```json
{
  "success": true
}
```

---

#### POST /auth/refresh

Exchange refresh token for new tokens.

**Request:**
```json
{
  "refresh_token": "<refresh-token>"
}
```

**Response 200:**
```json
{
  "access_token": "<new-jwt-token>",
  "refresh_token": "<new-refresh-token>",
  "expires_in": 900
}
```

**Security Note:** The old refresh token is invalidated. If a previously-used token is resubmitted (indicating theft), all sessions in that token family are invalidated.

**Errors:**
- `401` - Invalid, expired, revoked, or reused token

---

#### POST /auth/change-password

Change password (requires current password).

**Auth Required:** Yes

**Request:**
```json
{
  "current_password": "OldP@ss123",
  "new_password": "NewP@ss456",
  "master_key_salt": "<new-base64-salt>",
  "encrypted_private_key": "<re-wrapped-blob>"
}
```

**Client Responsibilities:**
1. Derive new master key from new password + new salt using Argon2id
2. Re-wrap the private key with the new master key
3. Send all components

**Side Effects:** All refresh tokens are invalidated (forced re-login on other devices).

**Response 200:**
```json
{
  "success": true
}
```

---

#### POST /auth/recover

Start account recovery with recovery key.

**Request:**
```json
{
  "email": "user@example.com",
  "recovery_key": "<recovery-key>"
}
```

**Response 200:**
```json
{
  "reset_token": "<reset-token>",
  "expires_in": 900
}
```

**Errors:**
- `401` - Invalid email or recovery key (same message to prevent enumeration)
- `429` - Rate limit exceeded

---

#### POST /auth/reset-password

Set new password using reset token.

**Request:**
```json
{
  "reset_token": "<reset-token>",
  "new_password": "NewP@ss456",
  "master_key_salt": "<new-base64-salt>",
  "encrypted_private_key": "<re-wrapped-blob>",
  "recovery_key_hash": "<optional-new-hash>"
}
```

**Response 200:**
```json
{
  "success": true
}
```

---

#### DELETE /auth/account

Permanently delete account and all data (GDPR/CCPA compliance).

**Auth Required:** Yes

**Request:**
```json
{
  "password": "CurrentP@ss123"
}
```

**Deletes:**
- User record
- All videos and chunks (R2 storage)
- All tokens (refresh, recovery)
- All inbox entries and shares
- All contact backups

**Response 200:**
```json
{
  "success": true,
  "message": "Account and all associated data have been permanently deleted"
}
```

---

### Videos

#### GET /videos

List all user's videos.

**Auth Required:** Yes

**Response 200:**
```json
{
  "videos": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "status": "complete",
      "total_chunks": 42,
      "created_at": 1706918400000,
      "completed_at": 1706918500000
    }
  ]
}
```

---

#### POST /videos

Create a new video recording session.

**Auth Required:** Yes

**Response 201:**
```json
{
  "video_id": "550e8400-e29b-41d4-a716-446655440000",
  "upload_url_template": "/videos/550e8400-e29b-41d4-a716-446655440000/chunks/{chunk_index}"
}
```

---

#### GET /videos/{videoId}

Get video details including chunks.

**Auth Required:** Yes

**Response 200:**
```json
{
  "video_id": "550e8400-e29b-41d4-a716-446655440000",
  "status": "complete",
  "total_chunks": 42,
  "created_at": 1706918400000,
  "completed_at": 1706918500000,
  "is_owner": true,
  "chunks": [
    {
      "chunk_index": 0,
      "blob_key": "550e8400.../chunk_00000.enc",
      "size_bytes": 1048576,
      "uploaded_at": 1706918410000
    }
  ]
}
```

---

#### DELETE /videos/{videoId}

Delete a video and all chunks.

**Auth Required:** Yes

**Response 200:**
```json
{
  "deleted": true
}
```

---

#### POST /videos/{videoId}/chunks/{chunkIndex}

Upload an encrypted video chunk.

**Auth Required:** Yes

**Required Headers:**
| Header | Description |
|--------|-------------|
| `X-Chunk-Hash` | SHA-256 hash of chunk data (Base64) |
| `X-Chunk-Signature` | Ed25519 signature of hash (Base64) |

**Optional Headers:**
| Header | Description |
|--------|-------------|
| `X-Client-Upload-Started` | Unix timestamp (ms) when upload began |

**Request Body:** Binary encrypted chunk data (max 100MB)

**Response 201:**
```json
{
  "chunk_index": 0,
  "size_bytes": 1048576,
  "stored_at": 1706918410000,
  "network_latency_ms": 150,
  "storage_latency_ms": 45
}
```

**Errors:**
- `400` - Invalid index, missing headers, empty chunk
- `403` - Invalid signature or missing signing key
- `413` - Chunk too large (>100MB)

---

#### GET /videos/{videoId}/chunks/{chunkIndex}

Download an encrypted chunk.

**Auth Required:** Yes

**Response Headers:**
| Header | Description |
|--------|-------------|
| `X-Chunk-Nonce` | Encryption nonce (if stored) |
| `X-Chunk-Hash` | SHA-256 hash |
| `X-Chunk-Index` | Chunk index |

**Response Body:** Binary encrypted chunk data

---

#### POST /videos/{videoId}/complete

Mark video as complete.

**Auth Required:** Yes

**Request (optional):**
```json
{
  "total_chunks": 42
}
```

**Response 200:**
```json
{
  "video_id": "550e8400-e29b-41d4-a716-446655440000",
  "status": "complete",
  "total_chunks": 42
}
```

---

#### POST /videos/{videoId}/share-inboxes

Share video with trusted contacts.

**Auth Required:** Yes

**Request:**
```json
{
  "shares": [
    {
      "inbox_id": "550e8400-e29b-41d4-a716-446655440001",
      "wrapped_key": "<base64-wrapped-key>"
    }
  ]
}
```

The `wrapped_key` is the video's encryption key wrapped (encrypted) to the inbox's X25519 public key.

**Response 201:**
```json
{
  "video_id": "550e8400-e29b-41d4-a716-446655440000",
  "shared_count": 1,
  "results": [
    {
      "inbox_id": "550e8400-e29b-41d4-a716-446655440001",
      "status": "success"
    }
  ]
}
```

---

### Inboxes

Inboxes are anonymous recipients for shared videos. The inbox_id serves as both identifier and authentication - treat it like a password.

#### POST /inboxes

Register a new inbox.

**Auth Required:** No (inbox_id is the secret)

**Request:**
```json
{
  "inbox_id": "550e8400-e29b-41d4-a716-446655440001",
  "x25519_public_key": "<url-safe-base64-32-bytes>"
  // push_token NOT sent here -- stored in separate notification relay at beta
}
```

**Response 201:**
```json
{
  "success": true
}
```

---

#### DELETE /inboxes/{inbox_id}

Revoke an inbox (soft delete).

**Auth Required:** Yes (must have shared videos with this inbox)

**Response 200:**
```json
{
  "success": true
}
```

---

#### GET /inboxes/{inbox_id}/public-key

Get inbox's X25519 public key.

**Auth Required:** No

**Response 200:**
```json
{
  "x25519_public_key": "<url-safe-base64-32-bytes>"
}
```

---

#### GET /inboxes/{inbox_id}/videos

List videos shared with this inbox.

**Auth Required:** No (possession of inbox_id is authentication)

**Response 200:**
```json
{
  "videos": [
    {
      "video_id": "550e8400-e29b-41d4-a716-446655440000",
      "created_at": 1706918400000,
      "duration": null,
      "wrapped_key": "<base64-wrapped-key>"
    }
  ]
}
```

---

#### ~~PUT /inboxes/{inbox_id}/push-token~~ — REMOVED

Push tokens are NOT stored in the main backend. At beta, push tokens will be registered with a **separate notification relay service** that maps inbox_id → push_token without access to user identity. Main backend sends "notify inbox X" to the relay; relay sends the push. This prevents social graph reconstruction under subpoena.

---

#### GET /inboxes/{inbox_id}/videos/{video_id}/chunks

List chunks for a video via inbox.

**Auth Required:** No

**Response 200:**
```json
{
  "chunks": [
    {
      "chunk_index": 0,
      "size_bytes": 1048576,
      "url": "/inboxes/.../videos/.../chunks/0"
    }
  ],
  "wrapped_key": "<base64-wrapped-key>"
}
```

---

#### GET /inboxes/{inbox_id}/videos/{video_id}/chunks/{chunk_index}

Download a chunk via inbox.

**Auth Required:** No

**Response:** Binary encrypted chunk data

---

### Emergency

#### POST /emergency/alert

Trigger emergency alert to all trusted contacts.

**Auth Required:** Yes

**Request:**
```json
{
  "video_id": "550e8400-e29b-41d4-a716-446655440000",
  "location": {
    "latitude": 37.7749,
    "longitude": -122.4194
  },
  "message": "I need help!"
}
```

**Response 200:**
```json
{
  "success": true,
  "notified_count": 3,
  "total_contacts": 3,
  "inbox_ids": [
    "550e8400-e29b-41d4-a716-446655440001",
    "550e8400-e29b-41d4-a716-446655440002",
    "550e8400-e29b-41d4-a716-446655440003"
  ]
}
```

---

## Encryption Details

### Chunk Signing Flow

1. Client records video frame, encodes to H.264
2. Client encrypts chunk with AES-256-GCM
3. Client computes SHA-256 hash of encrypted chunk
4. Client signs hash with Ed25519 signing key
5. Client uploads chunk with hash and signature in headers
6. Server verifies signature against user's registered public key
7. Server stores chunk in R2 with signature metadata

### Key Wrapping for Sharing

1. Video is encrypted with a random per-video AES key
2. To share, wrap the video key with recipient's X25519 public key (ECIES)
3. Send wrapped key via `/videos/{id}/share-inboxes`
4. Recipient fetches wrapped key from `/inboxes/{id}/videos`
5. Recipient unwraps with their X25519 private key
6. Recipient decrypts chunks with unwrapped AES key

---

## Interactive Documentation

For interactive API exploration, you can use the OpenAPI spec with:

- [Swagger UI](https://swagger.io/tools/swagger-ui/) - Load `openapi.yaml`
- [Redoc](https://redocly.com/redoc/) - Load `openapi.yaml`
- [Postman](https://www.postman.com/) - Import `openapi.yaml`

---

## Security Scanning

The OpenAPI specification can be used with OWASP ZAP for security scanning:

```bash
# Import spec into ZAP
zap-cli openapi import openapi.yaml

# Run active scan
zap-cli active-scan https://localhost:8787
```

---

## SDK Generation

Generate client SDKs from the OpenAPI spec:

```bash
# TypeScript
npx openapi-typescript openapi.yaml -o api-types.ts

# JavaScript (Axios)
npx openapi-generator-cli generate -i openapi.yaml -g typescript-axios -o ./sdk

# Swift
npx openapi-generator-cli generate -i openapi.yaml -g swift5 -o ./sdk-swift

# Kotlin
npx openapi-generator-cli generate -i openapi.yaml -g kotlin -o ./sdk-kotlin
```
