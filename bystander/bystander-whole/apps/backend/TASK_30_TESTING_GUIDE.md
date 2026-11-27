# Task 30: Signature Verification Testing Guide

## Quick Start

Run these commands to verify the implementation:

```bash
cd C:\Users\the team\ClaudeProjects\witness-project\witness-validation\backend

# 1. Type check
npm run typecheck

# 2. Run tests
npm run test

# 3. Full build
npm run build
```

Expected: All commands succeed with no errors.

---

## Manual API Testing

### Prerequisites
1. Backend deployed locally: `npm run dev`
2. Have a test user account
3. Tools: curl, Postman, or similar

### Test 1: Signup with Signing Key

```bash
curl -X POST http://localhost:8787/auth/signup \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "SecurePassword123!",
    "signing_public_key": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
  }'
```

Expected: 201 Created with user_id and tokens

### Test 2: Upload Chunk WITHOUT Signature (Should Fail)

```bash
# First, create a video session and get video_id
curl -X POST http://localhost:8787/videos \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json"

# Then try to upload chunk without signature headers
curl -X POST http://localhost:8787/videos/VIDEO_ID/chunks/0 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/octet-stream" \
  --data-binary "@test_chunk.enc"
```

Expected: 400 Bad Request - "Missing chunk hash or signature"

### Test 3: Upload Chunk WITH Invalid Signature (Should Fail)

```bash
curl -X POST http://localhost:8787/videos/VIDEO_ID/chunks/0 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/octet-stream" \
  -H "X-Chunk-Hash: AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" \
  -H "X-Chunk-Signature: BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB" \
  --data-binary "@test_chunk.enc"
```

Expected: 403 Forbidden - "Invalid chunk signature"

### Test 4: Upload Chunk WITH Valid Signature (Should Succeed)

This requires:
1. Generate real Ed25519 keypair
2. Sign actual chunk hash
3. Send with proper headers

See "Generating Test Signatures" section below.

---

## Generating Test Signatures

### Using Node.js Script

Create `test_signature.js`:

```javascript
const crypto = require('crypto');
const fs = require('fs');

// Generate Ed25519 keypair
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
  publicKeyEncoding: { type: 'spki', format: 'der' },
  privateKeyEncoding: { type: 'pkcs8', format: 'der' }
});

// Extract raw 32-byte public key (skip SPKI header)
const rawPublicKey = publicKey.slice(-32);

// Read test chunk
const chunkData = fs.readFileSync('test_chunk.enc');

// Compute SHA-256 hash
const hash = crypto.createHash('sha256').update(chunkData).digest();

// Sign the hash
const signature = crypto.sign(null, hash, {
  key: privateKey,
  format: 'der',
  type: 'pkcs8'
});

console.log('Public Key (Base64):', rawPublicKey.toString('base64'));
console.log('Hash (Base64):', hash.toString('base64'));
console.log('Signature (Base64):', signature.toString('base64'));
```

Run: `node test_signature.js`

Use the output values in your signup and chunk upload requests.

### Using Android App

The Android app already generates signatures correctly:

1. Extract from `ChunkEncryptor.kt` output
2. Log `EncryptionResult.hash` and `EncryptionResult.signatureBase64()`
3. Use these values in API calls

---

## Testing with Android Client

### Step 1: Update Client to Send Headers

Modify `ChunkUploader.kt`:

```kotlin
val request = Request.Builder()
    .url("$baseUrl/videos/$videoId/chunks/$chunkIndex")
    .header("X-Client-Upload-Started", startTime.toString())
    .header("X-Chunk-Hash", metadata.hash)              // ADD THIS
    .header("X-Chunk-Signature", metadata.signature)    // ADD THIS
    .header("Authorization", "Bearer $accessToken")     // ADD THIS
    .post(file.asRequestBody("application/octet-stream".toMediaType()))
    .build()
```

### Step 2: Update Signup to Send Signing Key

Modify signup flow to include signing public key:

```kotlin
// Get signing public key from KeyManager
val signingPublicKey = keyManager.getSigningPublicKeyBase64()

// Include in signup request
val signupData = mapOf(
    "email" to email,
    "password" to password,
    "signing_public_key" to signingPublicKey
)
```

### Step 3: Run End-to-End Test

1. Create new account with signing key
2. Record video
3. Verify chunks upload successfully
4. Check logs for signature verification
5. Check R2 metadata includes `signatureVerified: true`

---

## Database Migration Testing

### Local Database

```bash
# Apply migration to local database
npm run db:migrate:local

# Verify column was added
wrangler d1 execute witness-db --local --command="SELECT sql FROM sqlite_master WHERE name='users'"
```

Expected output should include `signing_public_key TEXT` in the CREATE TABLE statement.

### Production Database (When Ready)

```bash
# Apply migration to production
wrangler d1 execute witness-db --file=migrations/004_signing_public_key.sql

# Verify
wrangler d1 execute witness-db --command="PRAGMA table_info(users)"
```

Expected: Column `signing_public_key` appears in schema.

---

## Monitoring & Debugging

### Check Logs for Signature Failures

```bash
# Stream production logs
npm run tail

# Look for:
# - "Invalid chunk signature"
# - "Ed25519 signature verification failed"
# - "Invalid hash length"
# - "Invalid signature length"
```

### Query R2 for Verification Status

```bash
# Using wrangler
wrangler r2 object get CHUNKS_BUCKET --file=test.enc VIDEO_ID/chunk_00000.enc

# Check customMetadata for:
# - hash
# - signature
# - signatureVerified: "true"
```

### Check Database for Signing Keys

```bash
wrangler d1 execute witness-db --command="SELECT id, email, signing_public_key IS NOT NULL as has_signing_key FROM users"
```

Shows which users have signing keys registered.

---

## Common Issues & Solutions

### Issue: "User signing public key not found"
**Cause:** User registered before signing key feature
**Solution:** Re-register or add profile update endpoint

### Issue: "Invalid chunk signature" on every upload
**Cause:** Public key mismatch or wrong signature format
**Solution:**
1. Verify client is signing with correct private key
2. Check public key stored matches client's key
3. Verify signature is Base64-encoded Ed25519 (64 bytes raw)

### Issue: "Invalid Base64 encoding"
**Cause:** Client sending wrong format
**Solution:** Ensure Base64 encoding (standard or URL-safe, both work)

### Issue: Type errors during build
**Cause:** Ed25519 not in type definitions
**Solution:** Already handled with `@ts-expect-error` comments

### Issue: Tests fail in CI/CD
**Cause:** Ed25519 WebCrypto support varies by environment
**Solution:** Tests are defensive, check runtime environment

---

## Performance Testing

### Measure Signature Verification Overhead

Add timing logs:

```typescript
const verifyStart = Date.now();
const signatureValid = await verifyEd25519Signature(...);
const verifyDuration = Date.now() - verifyStart;

console.log(`Signature verification: ${verifyDuration}ms`);
```

Expected: 1-3ms per verification

### Load Testing

```bash
# Use Apache Bench or similar
ab -n 1000 -c 10 -H "Authorization: Bearer TOKEN" \
  -H "X-Chunk-Hash: HASH" \
  -H "X-Chunk-Signature: SIG" \
  http://localhost:8787/videos/ID/chunks/0
```

Monitor:
- Response times
- Error rates
- CPU usage
- Worker limits

---

## Success Criteria

- [ ] Type check passes
- [ ] Unit tests pass
- [ ] Integration tests pass (signup, upload, verify)
- [ ] Migration applies cleanly
- [ ] Invalid signatures rejected (403)
- [ ] Valid signatures accepted (201)
- [ ] R2 metadata includes verification flag
- [ ] No performance regression (< 5ms overhead)
- [ ] Works with Android client end-to-end

---

## Rollback Plan

If issues arise in production:

1. **Temporary Fix:** Remove signature verification requirement
   ```typescript
   // Comment out verification check temporarily
   // if (!signatureValid) {
   //   return c.json({ error: 'Invalid chunk signature' }, 403);
   // }
   ```

2. **Redeploy without verification:**
   ```bash
   git revert HEAD
   npm run deploy
   ```

3. **Database Rollback (if needed):**
   ```sql
   -- Signing key column is nullable, no rollback needed
   -- Can leave column in place without breaking existing functionality
   ```

4. **Fix and Redeploy:**
   - Identify root cause
   - Fix implementation
   - Test thoroughly
   - Redeploy with verification

---

## Contact

For issues or questions:
- Check `TASK_30_COMPLETE.md` for implementation details
- Review `TASK_30_PROGRESS.md` for known issues
- Test signature verification in isolation first
- Verify with curl before blaming client code
