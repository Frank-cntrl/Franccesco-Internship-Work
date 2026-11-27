# Task #54: Backend - Share Token & Claiming

**Type:** Feature
**Priority:** P0
**Phase:** 1W (Watcher Loop)
**Status:** Done
**Parent Epic:** #43
**Owner:** Backend persona

---

## Description

Implement share token creation and claiming logic per the approved architecture in `docs/architecture/048-web-viewer-auth-design.md`.

**Key design decisions (from architecture):**
- **Invitation-based model** - Sender specifies recipient email upfront (NOT "first to claim")
- **HMAC-SHA256 with server secret** for email hash (rainbow table resistant)
- **Sharer name in video metadata blob** - NOT stored on server (no `encrypted_sharer_name` field)
- **Share tokens** replace direct inbox_id access

---

## Schema

Per architecture design, add `share_tokens` table:

```sql
CREATE TABLE share_tokens (
    id TEXT PRIMARY KEY,                    -- UUID (token in URL)
    inbox_id TEXT NOT NULL,                 -- Links to inboxes table
    recipient_email_hash TEXT NOT NULL,     -- HMAC-SHA256(secret, lowercase(email))
    claimed_by_user_id TEXT,                -- Web user who claimed (null until claimed)
    claimed_at INTEGER,                     -- Unix timestamp when claimed
    revoked_at INTEGER,                     -- Unix timestamp when revoked
    created_at INTEGER NOT NULL,
    FOREIGN KEY (inbox_id) REFERENCES inboxes(inbox_id),
    FOREIGN KEY (claimed_by_user_id) REFERENCES users(id)
);

CREATE INDEX idx_share_tokens_inbox ON share_tokens(inbox_id);
CREATE INDEX idx_share_tokens_claimed_by ON share_tokens(claimed_by_user_id);
```

---

## API Endpoints

### 1. POST /shares (Android Client)

Creates a new share token for an inbox.

**Request:**
```json
{
    "inbox_id": "uuid",
    "recipient_email_hash": "hex_string"
}
```

**Note:** Android computes `recipient_email_hash = HMAC-SHA256(SERVER_SECRET, lowercase(email))`. Android gets the server secret from a secure config endpoint.

**Response (201):**
```json
{
    "share_token": "uuid",
    "share_url": "https://view.witness.app/share/{token}"
}
```

**Authorization:** Bearer token (app user must own videos linked to inbox)

### 2. POST /shares/{token}/claim (Web Client)

Claims a share for the authenticated user.

**Server-side verification:**
```javascript
const expectedHash = hmacSha256(SERVER_SECRET, user.email.toLowerCase());
if (expectedHash !== share.recipient_email_hash) {
    return error(403, "This share was created for a different email address");
}
if (share.claimed_by_user_id && share.claimed_by_user_id !== user.id) {
    return error(409, "Already claimed by another user");
}
```

**Response (200):**
```json
{
    "success": true,
    "inbox_id": "uuid"
}
```

**Errors:**
- 401: Not authenticated
- 403: Email not verified OR wrong email for this share
- 404: Share not found
- 409: Already claimed by different user
- 410: Share revoked

### 3. GET /shares/mine (Web Client)

List shares claimed by the current user.

**Response (200):**
```json
{
    "shares": [
        {
            "share_token": "uuid",
            "inbox_id": "uuid",
            "claimed_at": 1706640000,
            "video_count": 3
        }
    ]
}
```

### 4. DELETE /shares/{token} (Android Client)

Revokes a share (sharer only).

**Response (200):**
```json
{
    "success": true
}
```

### 5. GET /inboxes/{inbox_id}/videos (Modify existing)

**Access control:** Only user who claimed the share for this inbox can access.

**Server logic:**
1. Extract user_id from JWT
2. Find share_token where inbox_id matches AND claimed_by_user_id = user_id
3. If not found or revoked → 403
4. If found → return videos with wrapped_keys and metadata_blob

---

## Server Secret Management

The `SERVER_SECRET` for HMAC computation:
- Store in environment variable (not database)
- Same secret used by Android client and server
- Android gets secret via authenticated config endpoint (one-time, cached)

**Endpoint for Android to get secret:**
```
GET /config/sharing-secret
Authorization: Bearer {app_token}
Response: { "secret": "base64-encoded-secret" }
```

---

## Success Criteria

- [ ] Schema migration for share_tokens table applied
- [ ] POST /shares creates share token with HMAC hash
- [ ] POST /shares/{token}/claim verifies email hash matches
- [ ] GET /shares/mine returns user's claimed shares
- [ ] DELETE /shares/{token} revokes share
- [ ] GET /inboxes/{id}/videos checks claim before returning data
- [ ] GET /config/sharing-secret returns secret for authenticated app users
- [ ] Unit tests for all endpoints
- [ ] Integration test: create share → claim → access videos

---

## Definition of Done

Share claiming logic working, tested, deployed. HMAC verification prevents unauthorized claiming.

---

## Dependencies

- **Blocked by:** #48 (Architecture Design) ✓ DONE
- **Blocks:** #55 (Web Viewer Frontend)

---

## Reference

Full design details in `docs/architecture/048-web-viewer-auth-design.md`
