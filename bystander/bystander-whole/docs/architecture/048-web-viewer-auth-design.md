# Task #48: Web Viewer Authenticated Access Architecture

**Status:** Approved
**Created:** 2026-02-03
**Updated:** 2026-02-03 (post security review)
**Owner:** Claude (TPM)

---

## Executive Summary

This document defines how authenticated web access works for the Witness web viewer.

**Key security decision:** We use an **invitation-based model** where the sharer specifies the recipient's email upfront. This eliminates race condition vulnerabilities present in "first to claim" designs.

---

## Security Review Summary

This design was informed by:
1. Research into Signal, 1Password, Apple, Keybase sharing architectures
2. Security engineer analysis identifying "first to claim" as an anti-pattern

**Critical finding:** No production E2E system uses "first to claim" - all use explicit invitation.

---

## Design Decisions

### 1. Invitation-Based Claiming (Not First-to-Claim)

**Why:** "First to claim" enables link interception attacks. Attacker intercepts link, creates account faster than intended recipient.

**Solution:** Sender specifies recipient's email when creating share.

```
Android creates share:
  POST /shares { inbox_id, recipient_email_hash }

  recipient_email_hash = HMAC-SHA256(SERVER_SECRET, lowercase(email))

Web user claims:
  Server computes HMAC-SHA256(SERVER_SECRET, lowercase(user.email))
  If match → allow claim
  If mismatch → 403 "This share is for a different email"
```

**Why HMAC with server secret (not plain SHA-256):**
- Plain SHA-256 vulnerable to rainbow tables (emails are low entropy)
- HMAC with server-side secret means DB breach alone doesn't expose recipient emails
- Secret stored in environment variable, not database

### 2. Sharer Name in Video Metadata (Not Stored Separately)

**Why:** Storing encrypted_sharer_name on server (even encrypted) creates correlatable metadata.

**Solution:** Include encrypted sharer name in the video metadata blob that's already encrypted. Server never sees it, even encrypted.

**Flow:**
1. Android encrypts sharer display name with inbox_key
2. Include in video metadata (already encrypted)
3. Web viewer decrypts video metadata → gets sharer name
4. Server stores nothing about sharer identity

### 3. Key Recovery: Accept Data Loss (Alpha)

**For Alpha:** If user clears browser/loses keys, they must request a re-share from the sharer.

**Why acceptable:**
- Web viewers are occasional users
- Sharers can easily re-send link
- Avoids storing any key material server-side

**Future (post-Alpha, based on user feedback):**
- Option B: Password-derived key wrapping (user sets recovery password)
- Option C: Make re-share frictionless (one-tap resend from sharer's app)

### 4. Web Users Are Separate From App Users

| Aspect | App Users | Web Users |
|--------|-----------|-----------|
| Auth method | Device keypair + PIN | Email + password |
| Keypair | Yes (X25519) | No |
| Email verified | Required | Required for viewing |
| Storage | Full video storage | View-only |

### 5. Key Delivery via URL Fragment

```
https://view.witness.app/share/{share_token}#{base64url_inbox_key}
```

- Fragment never sent to server (HTTP spec)
- E2E preserved (we never see the key)
- Key visible in browser history (acceptable for Alpha)

---

## Schema

### New Table: share_tokens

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

**Note:** No encrypted_sharer_name column - it's in video metadata blob.

---

## API Specification

### POST /shares (Create Share) - Android Client

Creates a new share token for an inbox.

**Request:**
```json
{
    "inbox_id": "uuid",
    "recipient_email_hash": "hex_string"
}
```

**How Android computes hash:**
```kotlin
val hash = Mac.getInstance("HmacSHA256").apply {
    init(SecretKeySpec(serverSecret.toByteArray(), "HmacSHA256"))
}.doFinal(recipientEmail.lowercase().toByteArray())
val recipientEmailHash = hash.toHexString()
```

**Note:** Android gets `serverSecret` from a secure config endpoint (one-time, cached).

**Response (201):**
```json
{
    "share_token": "uuid",
    "share_url": "https://view.witness.app/share/{token}"
}
```

**Authorization:** Bearer token (app user must own videos linked to inbox)

### POST /shares/{token}/claim - Web Client

Claims a share for the authenticated user.

**Request:**
```json
{}
```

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

### GET /shares/mine - Web Client

List shares claimed by (or available to) the current user.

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

### DELETE /shares/{token} - Android Client

Revokes a share (sharer only).

**Response (200):**
```json
{
    "success": true
}
```

### GET /inboxes/{inbox_id}/videos (Modified)

**Access control:** Only user who claimed the share for this inbox can access.

**Server logic:**
1. Extract user_id from JWT
2. Find share_token where inbox_id matches AND claimed_by_user_id = user_id
3. If not found or revoked → 403
4. If found → return videos with wrapped_keys

**Response (200):**
```json
{
    "videos": [
        {
            "video_id": "uuid",
            "created_at": 1706640000,
            "wrapped_key": "base64",
            "metadata_blob": "base64_encrypted"
        }
    ]
}
```

**Note:** `metadata_blob` contains encrypted sharer name (decrypted client-side with inbox_key).

---

## Encryption: Sharer Name in Video Metadata

### Android (Encryption)

When sharing a video, include sharer name in the metadata blob:

```kotlin
data class VideoMetadata(
    val sharerDisplayName: String,
    val sharedAt: Long,
    val videoId: String
)

// Serialize to JSON, then encrypt with inbox_key
val metadataJson = gson.toJson(metadata)
val nonce = SecureRandom().generateSeed(12)
val cipher = Cipher.getInstance("AES/GCM/NoPadding")
cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(inboxKey, "AES"), GCMParameterSpec(128, nonce))
val ciphertext = cipher.doFinal(metadataJson.toByteArray(Charsets.UTF_8))

// Store: nonce || ciphertext (as metadata_blob in video_inbox_links)
val metadataBlob = nonce + ciphertext
```

### Web (Decryption)

```javascript
async function decryptMetadata(metadataBlob, inboxKey) {
    const data = base64ToBytes(metadataBlob);
    const nonce = data.slice(0, 12);
    const ciphertext = data.slice(12);

    const key = await crypto.subtle.importKey('raw', inboxKey, 'AES-GCM', false, ['decrypt']);
    const plaintext = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: nonce },
        key,
        ciphertext
    );

    return JSON.parse(new TextDecoder().decode(plaintext));
    // { sharerDisplayName: "Alice Smith", sharedAt: 1706640000, videoId: "..." }
}
```

---

## End-to-End Flow

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           SHARE CREATION (Android)                          │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  1. User taps "Share with contact"                                          │
│  2. User enters recipient's email address                                   │
│  3. App computes recipient_email_hash = HMAC(secret, lowercase(email))      │
│  4. App generates inbox_key (32 bytes random)                               │
│  5. App creates inbox: POST /inboxes { inbox_id }                           │
│  6. App creates metadata blob with sharer name, encrypts with inbox_key     │
│  7. App wraps video_key with inbox_key                                      │
│  8. App shares video: POST /videos/{id}/share-inboxes { wrapped_key, blob } │
│  9. App creates share: POST /shares { inbox_id, recipient_email_hash }      │
│  10. App builds URL: view.witness.app/share/{token}#{base64(inbox_key)}     │
│  11. App sends URL to recipient via SMS/Signal/etc                          │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────┐
│                           SHARE CLAIMING (Web)                              │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  1. Recipient clicks link: view.witness.app/share/{token}#{inbox_key}       │
│  2. Browser extracts inbox_key from fragment (never sent to server)         │
│  3. Browser stores inbox_key in memory                                      │
│  4. If not logged in → redirect to /login?next=/share/{token}               │
│  5. User registers/logs in with THEIR email                                 │
│  6. If email not verified → show "verify your email" screen                 │
│  7. Once verified: POST /shares/{token}/claim                               │
│  8. Server: HMAC(secret, user.email) == stored hash? → allow                │
│  9. Server: mark claimed_by_user_id, return inbox_id                        │
│  10. Browser stores inbox_key in sessionStorage (encrypted)                 │
│  11. Redirect to video list view                                            │
│                                                                             │
│  If wrong email: 403 "This share was created for a different email"         │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────┐
│                           VIDEO VIEWING (Web)                               │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  1. User navigates to video list                                            │
│  2. Browser: GET /inboxes/{inbox_id}/videos (with Bearer token)             │
│  3. Server: verify user claimed this inbox's share                          │
│  4. Server: return video list with wrapped_keys + metadata_blobs            │
│  5. Browser: retrieve inbox_key from sessionStorage                         │
│  6. Browser: decrypt metadata_blob → get sharer name                        │
│  7. Browser: display "Videos from Alice"                                    │
│  8. User clicks video → decrypt and play                                    │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## Security Properties

### What We Protect Against

| Threat | Protection |
|--------|------------|
| Link interception | Attacker's email won't match recipient_email_hash |
| Link forwarding | Only specified recipient email can claim |
| Server compromise | We never see inbox_key or sharer name |
| Social graph (sharer→recipient) | We store HMAC hash, not plaintext email |
| Replay after revocation | Server checks revoked_at on every access |

### What We Accept (Alpha)

| Risk | Mitigation |
|------|------------|
| Key in URL during claim | Brief window; user's device |
| Browser clear loses keys | User requests re-share |
| Sender must know recipient email | They're already contacting them |

### Metadata We Store

| Data | Stored As | Can We Read? |
|------|-----------|--------------|
| Recipient email | HMAC hash | No (need server secret + email to verify) |
| Sharer identity | Nothing stored | No |
| Claim relationship | user_id → inbox_id | Yes (necessary for access control) |

---

## Future Enhancements

### Post-Alpha: Key Recovery Options

**Option B: Password-derived recovery**
```
On claim:
1. User sets optional "recovery password"
2. wrapped_inbox_key = encrypt(inbox_key, Argon2(password, salt))
3. Store wrapped_inbox_key + salt on server

On return without fragment:
1. User enters recovery password
2. Derive key, decrypt inbox_key
3. Access restored
```

**Option C: Frictionless re-share**
```
Sharer's app shows: "Alice hasn't viewed yet - resend?"
One tap generates new share token, sends new link
```

### Post-Alpha: Sealed Box Key Delivery

Wrap inbox_key with recipient's public key (requires web users to have keypairs).

---

## Implementation Tasks

| Task | What to Implement |
|------|-------------------|
| #51 Android Display Name | Prompt for display name |
| #52 Android Encrypt Display Name | Include in metadata blob |
| #53 Backend Web Auth | Registration, login, email verification |
| #54 Backend Share Claiming | share_tokens table, HMAC verification, claim endpoint |
| #55 Web Frontend | Claim flow, key storage, metadata decryption |

---

## Approval

- [x] Security review complete
- [x] the team review and approve
- [x] Ready for implementation handoff
