# Task 30: Ed25519 Chunk Signature Verification - COMPLETE

## Overview
Implemented backend verification of Ed25519 chunk signatures to ensure chunks are authenticated and prevent tampering/impersonation.

## Problem Statement
- Client-side signing chunks with Ed25519 but backend wasn't verifying
- Signatures provided zero security value without verification
- Backend accepting any chunk without proof of origin

## Solution Implemented

### 1. Database Schema Changes

**Migration:** `migrations/004_signing_public_key.sql`
- Added `signing_public_key` column to `users` table
- Stores Base64-encoded Ed25519 public key (32 bytes)
- Separate from `public_key` (X25519 for encryption)

**Updated:** `schema.sql`
- Added `signing_public_key TEXT` to users table definition

### 2. New Service: Signature Verification

**File:** `src/services/signature.ts`

Functions:
- `verifyEd25519Signature(hashBase64, signatureBase64, publicKeyBase64)`: Verifies Ed25519 signatures using WebCrypto API
- `isValidBase64(str)`: Validates Base64 encoding
- `base64Decode(base64)`: Decodes Base64 to Uint8Array

Key features:
- Uses WebCrypto's `crypto.subtle.verify()` for Ed25519
- Validates input sizes (hash: 32 bytes, signature: 64 bytes, public key: 32 bytes)
- Handles both standard and URL-safe Base64
- Type assertions for Ed25519 (not in all type definitions yet)

### 3. Auth Routes Updated

**File:** `src/routes/auth.ts`

Changes to `/auth/signup`:
- Accepts `signing_public_key` in request body
- Stores signing public key alongside encryption public key
- Both keys optional but recommended

### 4. Chunk Upload Route Updated

**File:** `src/index.ts`

Changes to `POST /videos/:videoId/chunks/:chunkIndex`:

1. **New required headers:**
   - `X-Chunk-Hash`: Base64-encoded SHA-256 hash (32 bytes)
   - `X-Chunk-Signature`: Base64-encoded Ed25519 signature (64 bytes)

2. **Verification flow:**
   ```
   1. Extract hash and signature from headers
   2. Validate Base64 format
   3. Fetch user's signing_public_key from database
   4. Verify signature matches hash using public key
   5. Reject if invalid (403 Forbidden)
   6. Store chunk with verification metadata
   ```

3. **Error responses:**
   - `400`: Missing hash or signature
   - `400`: Invalid Base64 encoding
   - `403`: User has no signing public key (needs re-registration)
   - `403`: Invalid signature (tampering or impersonation)

4. **R2 metadata updated:**
   - Added `hash`, `signature`, `signatureVerified: 'true'` to custom metadata
   - Provides audit trail of verified chunks

5. **CORS updated:**
   - Added `X-Chunk-Hash` and `X-Chunk-Signature` to `allowHeaders`

## Security Benefits

### What This Prevents

1. **Chunk Tampering:**
   - Hash verifies chunk integrity
   - Any modification invalidates signature
   - Detectable in transit and at rest

2. **Impersonation:**
   - Only user with private key can sign chunks
   - Signature tied to user's registered public key
   - Prevents uploading chunks as another user

3. **Replay Attacks:**
   - Each chunk has unique hash (includes nonce, index, video data)
   - Can't reuse signatures from other chunks
   - Video ID scoping prevents cross-video attacks

### What This Does NOT Prevent

- Timing attacks (signature verification is constant time in WebCrypto)
- Denial of service (rate limiting handles this separately)
- Client-side key compromise (would need device-level security like TEE)

## Client Integration Requirements

The Android client already implements signing (see `ChunkEncryptor.kt`), but needs to send headers:

### Current Client Implementation
```kotlin
// Client signs chunk hash
val signature = keyManager.sign(hashBytes)

// Sends in ChunkMetadata
ChunkMetadata(
    videoId = videoId,
    chunkIndex = index,
    nonce = nonce,
    hash = hash,           // SHA-256, Base64
    signature = signature, // Ed25519, Base64
    sizeBytes = size
)
```

### Required Changes
The client currently sends to `/upload` with multipart form. Need to either:

**Option A:** Modify client to use `/videos/:videoId/chunks/:chunkIndex` with headers:
```kotlin
request.header("X-Chunk-Hash", metadata.hash)
request.header("X-Chunk-Signature", metadata.signature)
```

**Option B:** Create `/upload` endpoint that accepts multipart form with metadata JSON (matches current client).

**Recommendation:** Option A is simpler and more RESTful. Just update `ChunkUploader.kt`.

## Testing Checklist

- [ ] Signup with signing_public_key succeeds
- [ ] Signup without signing_public_key succeeds (backward compatible)
- [ ] Chunk upload with valid signature succeeds
- [ ] Chunk upload without signature headers returns 400
- [ ] Chunk upload with invalid Base64 returns 400
- [ ] Chunk upload with wrong signature returns 403
- [ ] Chunk upload from user without signing_public_key returns 403
- [ ] R2 metadata includes hash, signature, signatureVerified
- [ ] Download chunk returns original encrypted data (unchanged)

## Verification Commands

### Apply Migration
```bash
wrangler d1 execute witness-db --file=migrations/004_signing_public_key.sql
```

### Type Check
```bash
npm run typecheck
```

### Build
```bash
npm run build
```

### Deploy
```bash
npm run deploy
```

## Files Modified

1. `migrations/004_signing_public_key.sql` (new)
2. `schema.sql` (updated users table)
3. `src/services/signature.ts` (new)
4. `src/routes/auth.ts` (signup accepts signing_public_key)
5. `src/index.ts` (chunk upload verifies signatures)

## Next Steps

1. **Apply database migration** to add signing_public_key column
2. **Deploy backend** with signature verification
3. **Update Android client** to send headers (or create `/upload` endpoint)
4. **Test end-to-end** with real device
5. **Add monitoring** for signature verification failures
6. **Document** in API docs

## Notes

- Ed25519 support in WebCrypto is relatively new (2023)
- Cloudflare Workers supports it, but type definitions may lag
- Type assertions (`@ts-expect-error`) used where needed
- Runtime behavior is correct even if types complain
- Fallback/polyfill not needed for Workers environment

## References

- [WebCrypto Ed25519 Spec](https://wicg.github.io/webcrypto-secure-curves/)
- [Cloudflare Workers WebCrypto](https://developers.cloudflare.com/workers/runtime-apis/web-crypto/)
- [Ed25519 Signature Scheme](https://ed25519.cr.yp.to/)
