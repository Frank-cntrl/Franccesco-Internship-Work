# Staff Engineer Validation: Share Claiming and Content Viewing

**Date:** 2026-02-04
**Validator:** Claude (Staff Engineer role)
**Scope:** Authenticated user -> Claim share token -> Fetch video list -> Unwrap keys -> Fetch chunks -> Decrypt -> Play video

---

## Executive Summary

The share claiming and content viewing flows are **mostly functional** with the core cryptographic operations properly implemented. However, there are **critical gaps** that prevent the full designed flow from working:

1. **CRITICAL GAP: `metadata_blob` column missing from database schema** - The design calls for encrypted sharer name in metadata_blob, but the column doesn't exist in `video_inbox_links` table
2. **CRITICAL GAP: Backend doesn't accept or return metadata_blob** - The `/videos/:videoId/share-inboxes` endpoint ignores the `metadata_blob` field sent by Android
3. **FUNCTIONAL: Share claiming flow works** - Email verification via HMAC-SHA256 is implemented
4. **FUNCTIONAL: Video decryption works** - AES-256-GCM decryption is properly implemented
5. **FUNCTIONAL: X25519 key unwrapping exists but is not used** - Code exists for X25519 ECIES but current flow uses direct AES key wrapping

---

## Design Documents Reviewed

### Target Design (from `048-web-viewer-auth-design.md`)

- **Share claiming:** HMAC-SHA256(server_secret, lowercase(email)) verification
- **Wrapped keys:** Stored per video-inbox pair
- **Metadata:** Encrypted sharer name in `metadata_blob`, decrypted client-side
- **Key delivery:** inbox_key in URL fragment (never sent to server)

### Security Model (from `SECURITY.md`)

- **E2E encryption:** AES-256-GCM for content
- **Key exchange:** X25519 for trusted contacts
- **Signing:** Ed25519 for authenticity

---

## Code Walkthrough

### 1. Share Claiming (Web -> Backend)

#### 1.1 Claim Initiation

**File:** `witness-validation/web-viewer/src/screens/landing.js:29-54`

```javascript
async function attemptClaim(shareToken) {
    // ...
    const result = await claimShare(shareToken);

    // Store the inbox key for this inbox
    const pending = getPendingShare();
    if (pending && pending.token === shareToken) {
        storeClaimedInboxKey(result.inbox_id, pending.key);
        clearPendingShare();
    }

    navigate(`/shares/${result.inbox_id}`);
}
```

**When triggered:** Immediately on page load if user is authenticated (`handleShareLanding()` line 18-19)

**API endpoint:** `POST /shares/{token}/claim`

**Request body:** Empty JSON object `{}`

**FINDING: FUNCTIONAL** - Claim is triggered automatically after auth with share token in URL

#### 1.2 Backend Claim Processing

**File:** `witness-validation/backend/src/routes/shares.ts:219-322`

```typescript
shares.post('/:token/claim', authMiddleware, async (c) => {
    // 1. Validate token format (UUID)
    // 2. Get share record from share_tokens table
    // 3. Check if revoked
    // 4. Check if already claimed by different user
    // 5. Get user's email from users table
    // 6. Compute HMAC-SHA256(SHARING_SECRET, user.email.toLowerCase())
    // 7. Constant-time compare with stored recipient_email_hash
    // 8. Update share_tokens with claimed_by_user_id and claimed_at
})
```

**Email verification:** Lines 296-302
```typescript
const computedHash = await computeHmac(secret, user.email.toLowerCase());
if (!timingSafeEqual(computedHash, shareRecord.recipient_email_hash.toLowerCase())) {
    return c.json({ error: 'This share was created for a different email address' }, 403);
}
```

**What's stored/associated:**
- `claimed_by_user_id` -> user's ID
- `claimed_at` -> timestamp
- `inbox_id` returned to client

**FINDING: FUNCTIONAL** - Email verification with timing-safe comparison is properly implemented

#### 1.3 Claim Completion (Client Side)

**File:** `witness-validation/web-viewer/src/crypto.js:92-98`

```javascript
export function storeClaimedInboxKey(inboxId, keyBase64) {
    const stored = {
        key: keyBase64,
        stored_at: Date.now()
    };
    localStorage.setItem(`${INBOX_KEY_PREFIX}${inboxId}`, JSON.stringify(stored));
}
```

**Key storage:** `localStorage` with key pattern `witness_inbox_{inboxId}`

**FINDING: FUNCTIONAL** - Keys persist across page reloads in localStorage

---

### 2. Content Viewing Flow

#### 2.1 Video List Fetching

**File:** `witness-validation/web-viewer/src/api.js:87-103`

```javascript
export async function getInboxVideos(inboxId) {
    const response = await authFetch(`${API_BASE}/inboxes/${inboxId}/videos`);
    // ...
    return data.videos || [];
}
```

**Backend handler:** `witness-validation/backend/src/routes/inbox.ts:221-300`

**Access control check (lines 247-261):**
```typescript
if (userId) {
    const claimedShare = await c.env.WITNESS_DB
        .prepare(`
            SELECT id FROM share_tokens
            WHERE inbox_id = ?
              AND claimed_by_user_id = ?
              AND revoked_at IS NULL
            LIMIT 1
        `)
        .bind(inbox_id, userId)
        .first();

    if (!claimedShare) {
        return c.json({ error: 'You do not have access to this inbox' }, 403);
    }
}
```

**Query (lines 265-285):**
```typescript
const videos = await c.env.WITNESS_DB
    .prepare(`
        SELECT
            vil.video_id,
            vil.created_at,
            vil.wrapped_key,
            v.total_chunks,
            v.completed_at
        FROM video_inbox_links vil
        JOIN videos v ON vil.video_id = v.id
        WHERE vil.inbox_id = ?
        ORDER BY vil.created_at DESC
    `)
```

**FINDING: FUNCTIONAL** - Access control properly verifies user claimed the share

**CRITICAL GAP:** Query does NOT return `metadata_blob` - column doesn't exist in schema

#### 2.2 Key Retrieval

**File:** `witness-validation/web-viewer/src/api.js:108-121`

```javascript
export async function getVideoChunks(inboxId, videoId) {
    const response = await authFetch(`${API_BASE}/inboxes/${inboxId}/videos/${videoId}/chunks`);
    return {
        chunks: data.chunks || [],
        wrappedKey: data.wrapped_key
    };
}
```

**Backend handler:** `witness-validation/backend/src/routes/inbox.ts:432-515`

**Wrapped key retrieval (lines 479-490):**
```typescript
const videoAccess = await c.env.WITNESS_DB
    .prepare(`
        SELECT vil.wrapped_key
        FROM video_inbox_links vil
        WHERE vil.inbox_id = ? AND vil.video_id = ?
    `)
```

**FINDING: FUNCTIONAL** - Wrapped key is returned via `/inboxes/{id}/videos/{id}/chunks` endpoint

#### 2.3 Key Unwrapping

**File:** `witness-validation/web-viewer/src/crypto.js:121-149`

```javascript
export async function unwrapVideoKey(wrappedKeyBase64, inboxKey) {
    const wrappedKey = base64UrlDecode(wrappedKeyBase64);

    // Extract nonce (first 12 bytes)
    const nonce = wrappedKey.slice(0, 12);
    const ciphertext = wrappedKey.slice(12);

    // Import inbox key for AES-GCM
    const key = await crypto.subtle.importKey(
        'raw', inboxKey, { name: 'AES-GCM' }, false, ['decrypt']
    );

    // Decrypt
    const decrypted = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: nonce }, key, ciphertext
    );

    return new Uint8Array(decrypted);
}
```

**Format expected:** `nonce (12 bytes) || ciphertext || tag (16 bytes)`

**Algorithm:** AES-256-GCM

**FINDING: FUNCTIONAL** - Uses Web Crypto API for AES-GCM decryption

**NOTE:** X25519 unwrapping function exists (`unwrapVideoKeyX25519` lines 163-198) but is NOT currently called. The video player only uses `unwrapVideoKey` (direct AES).

#### 2.4 Chunk Fetching

**File:** `witness-validation/web-viewer/src/api.js:126-136`

```javascript
export async function downloadChunk(inboxId, videoId, chunkIndex) {
    const response = await authFetch(
        `${API_BASE}/inboxes/${inboxId}/videos/${videoId}/chunks/${chunkIndex}`
    );
    return response.arrayBuffer();
}
```

**Backend handler:** `witness-validation/backend/src/routes/inbox.ts:527-621`

**Chunk retrieval from R2 (lines 593-598):**
```typescript
const blobKey = `${video_id}/chunk_${chunkNum.toString().padStart(5, '0')}.enc`;
const object = await c.env.CHUNKS_BUCKET.get(blobKey);
```

**FINDING: FUNCTIONAL** - Chunks are authenticated (Bearer token required)

#### 2.5 Chunk Decryption

**File:** `witness-validation/web-viewer/src/crypto.js:230-269`

```javascript
export async function decryptChunk(encryptedData, videoKey, chunkIndex) {
    const data = new Uint8Array(encryptedData);

    // Extract nonce (first 12 bytes)
    const nonce = data.slice(0, 12);
    const ciphertext = data.slice(12);

    // Import video key for AES-GCM
    const key = await crypto.subtle.importKey(
        'raw', videoKey, { name: 'AES-GCM' }, false, ['decrypt']
    );

    // Try with chunk index as AAD first, then without (for compatibility)
    const aad = new TextEncoder().encode(`chunk-${chunkIndex}`);

    try {
        const decrypted = await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: nonce, additionalData: aad },
            key, ciphertext
        );
        return decrypted;
    } catch (e) {
        // Try without AAD
        const decrypted = await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: nonce }, key, ciphertext
        );
        return decrypted;
    }
}
```

**Algorithm:** AES-256-GCM with optional AAD (`chunk-{index}`)

**Format:** `nonce (12 bytes) || ciphertext || tag`

**FINDING: FUNCTIONAL** - Properly handles both AAD and non-AAD encrypted chunks

#### 2.6 Video Playback

**File:** `witness-validation/web-viewer/src/screens/video-player.js:66-202`

**Decryption flow (lines 125-159):**
```javascript
for (let i = 0; i < totalChunks; i++) {
    // Download chunk
    const encryptedData = await downloadChunk(inboxId, videoId, chunk.chunk_index);

    // Decrypt chunk
    const decryptedData = await decryptChunk(encryptedData, videoKey, chunk.chunk_index);
    decryptedChunks.push(new Uint8Array(decryptedData));
}

// Concatenate all chunks
const totalSize = decryptedChunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
const videoData = new Uint8Array(totalSize);
// ...

// Create blob URL
const blob = new Blob([videoData], { type: contentType });
const url = URL.createObjectURL(blob);
videoPlayer.src = url;
```

**Memory-only:** Decrypted bytes stored in `Uint8Array`, then `Blob`, then played via `URL.createObjectURL`

**FINDING: FUNCTIONAL** - All decryption in memory, no disk/localStorage writes

**Cleanup (lines 195-197):**
```javascript
window.addEventListener('hashchange', () => {
    URL.revokeObjectURL(url);
}, { once: true });
```

---

## API Contract Verification

| Step | Client Code | Endpoint | Request | Response | Notes |
|------|-------------|----------|---------|----------|-------|
| Claim share | `api.js:51-67` | `POST /shares/{token}/claim` | `{}` | `{ success, inbox_id }` | **VERIFIED** |
| Get my shares | `api.js:72-82` | `GET /shares/mine` | - | `{ shares[] }` | **VERIFIED** |
| Get videos | `api.js:87-103` | `GET /inboxes/{id}/videos` | - | `{ videos[] }` | Missing `metadata_blob` |
| Get chunks | `api.js:108-121` | `GET /inboxes/{id}/videos/{id}/chunks` | - | `{ chunks[], wrapped_key }` | **VERIFIED** |
| Fetch chunk | `api.js:126-136` | `GET /inboxes/{id}/videos/{id}/chunks/{idx}` | - | binary | **VERIFIED** |

---

## Crypto Interop Verification

### Android Key Wrapping

**File:** `witness-validation/app/src/main/java/com/witness/validation/crypto/VideoKeyWrapper.kt:45-81`

```kotlin
fun wrapKey(videoKey: ByteArray, contactKey: ByteArray): WrappedKeyResult {
    val nonce = ByteArray(NONCE_SIZE_BYTES).also { secureRandom.nextBytes(it) }

    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, secretKey, gcmSpec)
    val ciphertext = cipher.doFinal(videoKey)

    // Combine: nonce || ciphertext (includes auth tag)
    val wrapped = ByteArray(nonce.size + ciphertext.size)

    // Encode as URL-safe Base64
    val wrappedBase64 = Base64.encodeToString(wrapped, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
}
```

### Web Key Unwrapping

**File:** `witness-validation/web-viewer/src/crypto.js:121-149`

Uses `base64UrlDecode()` which handles URL-safe Base64.

| Property | Android | Web | Match? |
|----------|---------|-----|--------|
| Algorithm | AES/GCM/NoPadding | AES-GCM | **YES** |
| Nonce size | 12 bytes | 12 bytes | **YES** |
| Tag length | 128 bits (16 bytes) | Default (16 bytes) | **YES** |
| Format | nonce \|\| ciphertext+tag | nonce \|\| ciphertext | **YES** |
| Base64 encoding | URL_SAFE, NO_WRAP, NO_PADDING | base64UrlDecode handles | **YES** |

**FINDING: INTEROPERABLE** - Android AES key wrapping compatible with Web unwrapping

### X25519 ECIES (Exists but Unused)

**Android:** `witness-validation/app/src/main/java/com/witness/validation/crypto/X25519VideoKeyWrapper.kt`
- Uses BouncyCastle X25519
- HKDF info: `witness-x25519-video-key`

**Web:** `witness-validation/web-viewer/src/crypto.js:163-198`
- Uses `@noble/curves/ed25519.js` for X25519
- HKDF info: `witness-x25519-video-key`

| Property | Android | Web | Match? |
|----------|---------|-----|--------|
| X25519 library | BouncyCastle | @noble/curves | Compatible |
| HKDF info (video key) | `witness-x25519-video-key` | `witness-x25519-video-key` | **YES** |
| HKDF info (metadata) | `witness-x25519-metadata` | `witness-x25519-metadata` | **YES** |
| Wrapped format | ephemeral_pub(32) \|\| nonce(12) \|\| ciphertext | Same expected | **YES** |

**FINDING: CODE EXISTS BUT NOT USED** - The X25519 code paths exist and appear interoperable, but the current flow uses direct AES key wrapping, not X25519 ECIES.

---

## Design -> Implementation -> Function Matrix

| Feature/Claim | Designed? | Implemented? | Functional? | Evidence |
|---------------|-----------|--------------|-------------|----------|
| Claim requires authenticated user | YES | YES | **YES** | `shares.ts:219` - `authMiddleware` |
| Claim validates email matches share | YES | YES | **YES** | `shares.ts:296-302` - HMAC compare |
| Constant-time email comparison | YES | YES | **YES** | `shares.ts:62-72` - `timingSafeEqual` |
| Wrapped key retrieved with video list | NO (in chunks) | YES | **YES** | `inbox.ts:511-513` returns `wrapped_key` |
| X25519 ECDH key unwrapping | YES | CODE EXISTS | **NO** | `crypto.js:163-198` exists but `video-player.js` calls `unwrapVideoKey` not `unwrapVideoKeyX25519` |
| AES-256-GCM chunk decryption | YES | YES | **YES** | `crypto.js:230-269` |
| Decryption in memory only | YES | YES | **YES** | `video-player.js:125-159` - ArrayBuffer/Blob only |
| No plaintext written to storage | YES | YES | **YES** | No localStorage/IndexedDB writes |
| Sharer name in metadata blob | YES | PARTIAL | **NO** | Android sends it, backend ignores it, schema missing column |

---

## Critical Gaps Identified

### GAP 1: `metadata_blob` Column Missing

**Design:** `048-web-viewer-auth-design.md` specifies:
```
metadata_blob contains encrypted sharer name (decrypted client-side with inbox_key)
```

**Schema:** `migrations/002_anonymous_inboxes.sql` - Table `video_inbox_links`:
```sql
CREATE TABLE IF NOT EXISTS video_inbox_links (
    id TEXT PRIMARY KEY,
    video_id TEXT NOT NULL,
    inbox_id TEXT NOT NULL,
    wrapped_key TEXT NOT NULL,  -- <-- metadata_blob column DOES NOT EXIST
    created_at INTEGER NOT NULL
);
```

**Impact:** Sharer display name cannot be persisted or retrieved. Web viewer shows "Unknown" for all shares.

**Evidence:**
- `sharer-detail.js:29-36` tries to access `videos[0].metadata_blob` - will always be undefined
- `shares-list.js:40-47` tries to decrypt metadata_blob - will always fail

### GAP 2: Backend Ignores `metadata_blob` in Request

**Android sends metadata_blob:** `WrappedKeyUploader.kt:84-86`
```kotlin
if (key.metadataBlob != null) {
    shareData["metadata_blob"] = key.metadataBlob
}
```

**Backend ignores it:** `index.ts:461`
```typescript
let body: { shares?: { inbox_id: string; wrapped_key: string }[] };
```

Type definition doesn't include `metadata_blob`, and the INSERT query (line 518) only inserts `wrapped_key`.

### GAP 3: X25519 Code Not Used

**Web viewer has X25519 unwrapping:** `crypto.js:163-198`
**Web viewer imports noble/curves:** `crypto.js:14-16`

But `video-player.js:118` only calls:
```javascript
videoKey = await unwrapVideoKey(wrappedKey, inboxKey);
```

Not `unwrapVideoKeyX25519`. The code path for X25519 trusted contacts is dead code in the web viewer.

---

## Security Verification Checklist

- [x] **Decrypted video never written to disk/localStorage/IndexedDB** - Verified: Uses Blob URLs only
- [x] **Wrapped key can only be unwrapped by intended recipient** - Verified: Requires inbox_key from URL fragment
- [x] **Chunk URLs require authentication** - Verified: `authFetch` with Bearer token
- [x] **User can't access videos they weren't shared** - Verified: `inbox.ts:247-261` checks `share_tokens.claimed_by_user_id`
- [x] **Email verification uses constant-time comparison** - Verified: `shares.ts:62-72`
- [x] **SHARING_SECRET not logged** - Verified: Only logged as "accessed", not value

---

## Recommendations

### P0 - Critical (Blocking Core Functionality)

1. **Add `metadata_blob` column to `video_inbox_links`**
   - Create migration `009_add_metadata_blob.sql`
   - ALTER TABLE video_inbox_links ADD COLUMN metadata_blob TEXT;

2. **Update backend to accept and store `metadata_blob`**
   - Update `POST /videos/:videoId/share-inboxes` to include metadata_blob in type definition
   - Update INSERT query to include metadata_blob column

3. **Update backend to return `metadata_blob` in video list**
   - Modify `/inboxes/:inbox_id/videos` query to SELECT metadata_blob

### P1 - Important (Design Integrity)

4. **Decide: Direct AES vs X25519 for web shares**
   - Current: Web viewer uses direct AES key wrapping (inbox_key encrypts video_key directly)
   - Design suggests X25519 for trusted contacts
   - Either: Remove unused X25519 code from web viewer, OR wire it up

5. **Add integration tests for claim -> view flow**
   - Test that metadata_blob round-trips correctly
   - Test X25519 interop if it should be used

---

## File References

| File | Purpose |
|------|---------|
| `witness-validation/web-viewer/src/main.js` | Router, key extraction from URL fragment |
| `witness-validation/web-viewer/src/api.js` | Backend API calls |
| `witness-validation/web-viewer/src/crypto.js` | Client-side encryption/decryption |
| `witness-validation/web-viewer/src/screens/landing.js` | Share claiming UI |
| `witness-validation/web-viewer/src/screens/video-player.js` | Chunk download/decrypt/play |
| `witness-validation/backend/src/routes/shares.ts` | Share token CRUD, claiming |
| `witness-validation/backend/src/routes/inbox.ts` | Video list, chunk access |
| `witness-validation/backend/src/index.ts` | Video share-inboxes endpoint |
| `witness-validation/backend/migrations/002_anonymous_inboxes.sql` | video_inbox_links schema |
| `witness-validation/app/.../crypto/VideoKeyWrapper.kt` | Android AES key wrapping |
| `witness-validation/app/.../crypto/X25519VideoKeyWrapper.kt` | Android X25519 ECIES |
| `witness-validation/app/.../contacts/WrappedKeyUploader.kt` | Android wrapped key upload |

---

## Conclusion

The share claiming and content viewing flows are architecturally sound and mostly implemented. The cryptographic operations (AES-256-GCM, HMAC-SHA256, X25519) are correctly implemented in both Android and Web codebases with matching parameters.

**The critical blocker is the missing `metadata_blob` infrastructure.** Without it, the web viewer cannot display the sharer's name, degrading UX significantly. This is a P0 fix that requires:
1. Database migration
2. Backend endpoint updates
3. No client changes needed (code already expects metadata_blob)

The X25519 code mismatch (exists but unused) is a P1 issue that should be resolved to prevent confusion and ensure the codebase matches the design documentation.
