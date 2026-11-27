# Witness Security Tickets

**Created:** 2026-02-02
**Context:** Security audit of `witness-validation` prototype implementation
**Status:** Open issues requiring resolution before production

---

## Priority Legend

| Priority | Meaning | Timeline |
|----------|---------|----------|
| **P0** | Critical - defeats core security goals | Must fix before any real use |
| **P1** | High - significant security weakness | Fix before beta |
| **P2** | Medium - defense in depth | Fix before production |
| **P3** | Low - nice to have | Future enhancement |

---

## P0 — Critical

### SEC-001: Encryption keys stored in plaintext on SD card

**Problem:**
Video encryption keys and signing keys are stored as plaintext Base64 files on external storage, readable by any app or anyone with USB access.

```
Location: /sdcard/witness-validation/keys/{videoId}.key
          /sdcard/witness-validation/keys/{videoId}.pub
Format: Base64 plaintext
Protection: None
```

**Impact:**
- Anyone with device access (ADB, file manager, malware) can extract keys
- Attacker can decrypt all videos
- Attacker can re-encrypt modified content
- Attacker can sign forged content
- **Completely defeats encryption**

**Current code:**
```kotlin
// RecordingSession.kt:491-499
private fun saveVideoKey() {
    val keyFile = File(baseOutputDir, "keys/$videoId.key")
    keyFile.parentFile?.mkdirs()
    keyFile.writeText(keyManager.getVideoKeyBase64())  // PLAINTEXT!
}
```

**Solution:**
Store keys in Android Keystore (hardware-backed on most devices):

```kotlin
// Hypothetical fix
private fun saveVideoKey() {
    val keyStore = KeyStore.getInstance("AndroidKeyStore")
    keyStore.load(null)

    val secretKey = SecretKeySpec(keyManager.getVideoKey(), "AES")
    val entry = KeyStore.SecretKeyEntry(secretKey)

    val protection = KeyProtection.Builder(KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setUserAuthenticationRequired(false)  // Or true for additional protection
        .build()

    keyStore.setEntry("witness_key_$videoId", entry, protection)
}
```

**Files affected:**
- `RecordingSession.kt` - key saving
- `VideoReconstructor.kt` - key loading
- New: `SecureKeyStorage.kt` - Keystore wrapper

**Verification criteria:**
1. `adb shell ls /sdcard/witness-validation/keys/` returns empty or no `.key`/`.pub` files
2. `KeyStore.getInstance("AndroidKeyStore").containsAlias("witness_master_key")` returns true after recording
3. Keys survive app restart but are inaccessible via ADB or file manager
4. Unit test: Mock KeyStore, verify key storage/retrieval round-trips correctly
5. **End-to-end:** Record video → close app → reopen → play video successfully (full workflow intact)

**Implementation:**
- Created `SecureKeyStorage.kt` - Keystore wrapper with master key encryption
- Updated `RecordingSession.kt` - uses SecureKeyStorage.storeVideoKey()
- Updated `VideoReconstructor.kt` - uses SecureKeyStorage.loadVideoKey()
- Added `KeyManager.getVideoKey()` and `getSigningPublicKey()` for raw byte access

**Status:** Implemented - awaiting verification

---

### SEC-002: No hash chain binding chunks together

**Problem:**
Chunks are independent - nothing cryptographically links chunk N to chunk N-1. An attacker with the encryption key can:
- Reorder chunks
- Delete chunks and renumber
- Insert chunks from other recordings

**Impact:**
- Cannot prove sequence integrity
- Cannot detect deletions
- Cannot detect reordering
- Evidence can be manipulated undetectably

**Current code:**
```kotlin
// ProvenanceData.kt - no prevChunkHash field
data class ProvenanceData(
    val chunkIndex: Int,        // Just an index, no binding
    val sessionId: String,      // Random UUID, forgeable
    // ... no hash chain
)
```

**Solution:**
Add `prevChunkHash` to provenance data (inside encryption):

```kotlin
// Hypothetical fix
data class ProvenanceData(
    // ... existing fields ...

    // Hash of the previous encrypted chunk (null for chunk 0)
    // This creates a chain: modifying any chunk breaks all subsequent chains
    val prevChunkHash: String?,
)

// In RecordingSession.processCompletedSegment():
val prevHash = if (chunkIndex == 0) null else lastEncryptedChunkHash
val provenance = provenanceProvider.captureForChunk(chunkIndex, prevHash)
// ... encrypt chunk ...
lastEncryptedChunkHash = computeHash(encryptedFile)
```

**Why inside encryption:**
If `prevChunkHash` is outside encryption (in metadata), attacker can recompute it after tampering. Inside encryption, changing it requires re-encrypting, which changes the hash, which breaks the next chunk's chain.

**Files affected:**
- `ProvenanceData.kt` - add field
- `ProvenanceProvider.kt` - accept prevHash parameter
- `RecordingSession.kt` - track and pass prevHash

**Verification criteria:**
1. `ProvenanceData.prevChunkHash` is non-null for all chunks where `chunkIndex > 0`
2. Test: Decrypt chunk N, compute SHA-256 of encrypted chunk N-1, verify they match
3. Test: Modify one byte of encrypted chunk N-1, verify chunk N's `prevChunkHash` no longer matches
4. Test: Swap chunk order, verify hash chain breaks (chunk 3's prevHash doesn't match chunk 1)
5. Integration test: Record 5+ chunks, reconstruct, verify chain is intact
6. **End-to-end:** Record video → close app → reopen → play video successfully (full workflow intact)

**Implementation:**
- Added `prevChunkHash` field to `ProvenanceData.kt`
- Updated `ProvenanceProvider.captureForChunk()` to accept prevChunkHash parameter
- Updated `RecordingSession.kt` with:
  - `lastEncryptedChunkHash` variable to track previous chunk hash
  - `chunkProcessingMutex` to ensure sequential processing for correct chain
  - Reset hash chain on recording start
  - Pass hash to provenance and update after encryption

**Status:** Implemented - awaiting verification

---

### SEC-003: Session ID not cryptographically bound

**Problem:**
Session ID is a random UUID, not derived from anything cryptographic. An attacker with keys for two videos can:
1. Decrypt chunks from both videos
2. Re-encrypt selected chunks with a new random session ID
3. Create a spliced video with consistent session ID

**Impact:**
- Cannot prove chunks are from the same recording session
- Splice attacks are undetectable

**Current code:**
```kotlin
// SessionMetrics.kt
val sessionId: String = UUID.randomUUID().toString()  // Just random!
```

**Solution:**
Derive session ID from the encryption key:

```kotlin
// Hypothetical fix
fun deriveSessionId(encryptionKey: ByteArray): String {
    val digest = MessageDigest.getInstance("SHA-256")
    val hash = digest.digest(encryptionKey)
    return Base64.encodeToString(hash.take(16).toByteArray(), Base64.NO_WRAP)
}

// In RecordingSession.startRecording():
val sessionId = deriveSessionId(keyManager.getVideoKey())
```

**Why this works:**
- Each video has a unique encryption key
- Deriving session ID from key means attacker can't forge session ID without the key
- If attacker has the key, they can re-encrypt anyway (key compromise = game over)
- This doesn't add security beyond the key, but it **binds** session ID cryptographically

**Files affected:**
- `KeyManager.kt` - add deriveSessionId()
- `RecordingSession.kt` - use derived session ID
- `SessionMetrics.kt` - remove random generation

**Verification criteria:**
1. `sessionId` in provenance is NOT a valid UUID format (proves it's not random)
2. Test: Generate same encryption key twice, verify identical session IDs
3. Test: Generate different encryption keys, verify different session IDs
4. Test: `SHA256(encryptionKey).take(16).toBase64()` matches stored sessionId
5. Code audit: No remaining calls to `UUID.randomUUID()` for session ID generation
6. **End-to-end:** Record video → close app → reopen → play video successfully (full workflow intact)

**Implementation:**
- Added `KeyManager.deriveSessionId()` - derives session ID from SHA-256 of video key
- Updated `SessionMetrics.kt` - sessionId is now a var, set after key generation
- Updated `RecordingSession.kt` - calls deriveSessionId() after key generation
- Updated `ProvenanceProvider.kt` - removed UUID initialization, relies on start() to set ID
- Removed unused UUID imports from SessionMetrics.kt and ProvenanceProvider.kt

**Status:** Implemented - awaiting verification

---

## P1 — High

### SEC-004: Only OS timestamps, no GPS time

**Problem:**
Timestamps come from `System.currentTimeMillis()` which the user can trivially change in device settings before recording.

**Impact:**
- User can backdate or forward-date recordings
- No independent verification of when video was recorded
- Weakens evidentiary value

**Current code:**
```kotlin
// ProvenanceData.kt
val clientTimestampMs: Long,  // System.currentTimeMillis() - user controllable!
val systemUptimeMs: Long,     // Harder to fake, but not a real timestamp
```

**Solution:**
Add GPS time (from atomic clocks in satellites, not user-controllable):

```kotlin
// Hypothetical fix
data class ProvenanceData(
    // ... existing fields ...

    val osTimestampMs: Long,      // System.currentTimeMillis() - keep for fallback
    val gpsTimestampMs: Long?,    // location.time - from GPS satellites
    val serverTimestampMs: Long?, // Added by server on upload receipt
)

// In ProvenanceProvider.captureForChunk():
val location = lastLocation.get()
return ProvenanceData(
    osTimestampMs = System.currentTimeMillis(),
    gpsTimestampMs = location?.time,  // GPS-derived timestamp
    // ...
)
```

**Timestamp trust hierarchy:**
1. Server timestamp (independent, but we control server)
2. GPS timestamp (physics-based, hard to fake without hardware)
3. OS timestamp (user-controllable, least trusted)

**Files affected:**
- `ProvenanceData.kt` - add gpsTimestampMs field
- `ProvenanceProvider.kt` - capture location.time
- Backend - record server timestamp

**Verification criteria:**
1. `ProvenanceData.gpsTimestampMs` field exists and is populated when GPS is available
2. Test: Record with GPS enabled, verify `gpsTimestampMs` differs from `clientTimestampMs` (GPS has different precision)
3. Test: Set device time to 2020, record, verify `gpsTimestampMs` shows 2026 (current real time)
4. Test: Record without GPS permission, verify `gpsTimestampMs` is null (graceful fallback)
5. Backend test: Upload chunk, verify response includes `serverTimestampMs`

**Status:** Open

---

### SEC-005: No server-side merkle tree for deletion detection

**Problem:**
Server stores chunks but has no cryptographic structure to prove what chunks exist. We (or an attacker with server access) can delete chunks without detection.

**Impact:**
- Cannot prove what chunks were uploaded
- Cannot detect if chunks were deleted
- No audit trail of video completeness

**Current code:**
```typescript
// Backend index.ts - just stores chunks, no merkle tree
await env.CHUNKS_BUCKET.put(key, chunkData, {
    customMetadata: { ... }  // No merkle tracking
});
```

**Solution:**
Server maintains merkle tree of chunk hashes:

```typescript
// Hypothetical fix
interface VideoMerkleState {
    videoId: string;
    chunkHashes: string[];      // Ordered list of chunk hashes
    merkleRoot: string;         // Current root
    lastUpdated: number;
}

async function handleUpload(...) {
    // ... store chunk ...

    // Update merkle tree
    const state = await getMerkleState(videoId);
    state.chunkHashes[chunkIndex] = metadata.hash;
    state.merkleRoot = computeMerkleRoot(state.chunkHashes);
    state.lastUpdated = Date.now();
    await saveMerkleState(state);

    // Return merkle proof to client
    return {
        success: true,
        merkleRoot: state.merkleRoot,
        merkleProof: generateProof(state, chunkIndex)
    };
}
```

**Why server-side:**
- Client can't trust its own merkle tree (could be modified)
- Server providing merkle root + proof for each upload creates audit trail
- Client can verify server isn't lying about what it received

**Files affected:**
- Backend `index.ts` - add merkle tracking
- New: Backend merkle tree utilities
- Client - verify merkle proofs (optional but recommended)

**Verification criteria:**
1. `GET /list/{videoId}` returns `merkleRoot` field in response
2. `POST /upload` response includes `merkleProof` array for the uploaded chunk
3. Test: Upload 4 chunks, delete chunk 2 from R2, call list endpoint, verify merkle root changed
4. Test: Client can verify merkle proof locally (hash + siblings = root)
5. Test: Request proof for non-existent chunk index, verify 404 or empty proof
6. Integration: Upload N chunks, verify final merkle root matches locally computed root

**Status:** Open

---

### SEC-006: HKDF implementation missing Extract step

**Problem:**
RFC 5869 specifies HKDF = Extract + Expand. Our implementation only does Expand. While this works when the input key has good entropy (ours does), it's not strictly compliant.

**Impact:**
- Not RFC compliant (may fail security audits)
- Could be problematic if key source changes

**Current code:**
```kotlin
// KeyManager.kt - only Expand, no Extract
private fun hkdfExpand(prk: ByteArray, info: ByteArray, length: Int): ByteArray {
    // This assumes prk is already a good pseudorandom key
    // RFC 5869 requires Extract step first
}
```

**Solution:**
Add Extract step or use a proper HKDF library:

```kotlin
// Hypothetical fix - full HKDF per RFC 5869
fun hkdf(ikm: ByteArray, salt: ByteArray?, info: ByteArray, length: Int): ByteArray {
    // Extract
    val prk = hkdfExtract(salt ?: ByteArray(32), ikm)
    // Expand
    return hkdfExpand(prk, info, length)
}

private fun hkdfExtract(salt: ByteArray, ikm: ByteArray): ByteArray {
    val hmac = Mac.getInstance("HmacSHA256")
    hmac.init(SecretKeySpec(salt, "HmacSHA256"))
    return hmac.doFinal(ikm)
}
```

**Files affected:**
- `KeyManager.kt` - add Extract step

**Verification criteria:**
1. Unit test passes RFC 5869 Appendix A test vectors (all 3 test cases)
2. Test Case 1: IKM=0x0b*22, salt=0x000102...0c, info=0xf0f1f2...f9, L=42 → expected OKM
3. Test Case 2: IKM=0x000102...4f, salt=0x606162...af, info=0xb0b1b2...ff, L=82 → expected OKM
4. ~~Existing encrypted videos still decrypt correctly~~ (N/A - SEC-001 already breaks backward compat)
5. Code review: `hkdfExtract()` function exists and is called before `hkdfExpand()`
6. **End-to-end:** Record video → close app → reopen → play video successfully (full workflow intact)

**Implementation:**
- Added `hkdfExtract()` - HMAC-SHA256(salt, ikm) per RFC 5869
- Added `hkdf()` - full Extract-then-Expand
- Updated `deriveChunkKey()` to use full HKDF
- Note: Breaking change for old recordings, but SEC-001 already broke backward compat

**Status:** Implemented - awaiting verification

---

## P2 — Medium

### SEC-007: No TSA (Trusted Timestamping Authority) integration

**Problem:**
All timestamps are either from the device (user-controllable) or our server (we control). No independent third-party proof of when videos were recorded.

**Impact:**
- Cannot cryptographically prove to third parties when video existed
- Weaker legal standing
- We could theoretically backdate (trust issue)

**Solution:**
TSA timestamp for first chunk of each video:

```kotlin
// Hypothetical fix - timestamp first chunk hash via RFC 3161
suspend fun getTimestamp(dataHash: ByteArray): TimestampToken {
    val request = TimeStampRequest(dataHash, "SHA-256")
    val response = httpClient.post("https://freetsa.org/tsr") {
        body = request.encoded
    }
    return TimestampToken.parse(response.body)
}

// In RecordingSession, after first chunk:
if (chunkIndex == 0) {
    val tsaToken = getTimestamp(encryptedChunkHash)
    saveTimestampToken(videoId, tsaToken)
}
```

**Files affected:**
- New: `TimestampService.kt`
- `RecordingSession.kt` - call TSA for first chunk
- Backend - store/serve timestamp tokens

**Verification criteria:**
1. First chunk upload includes TSA timestamp token in metadata or separate file
2. Test: Parse timestamp token, verify it contains SHA-256 hash of first encrypted chunk
3. Test: Verify timestamp token signature against TSA's public certificate
4. Test: Timestamp token's embedded time is within 5 seconds of actual upload time
5. Test: `openssl ts -verify` succeeds against the stored token
6. Failure mode: Recording completes even if TSA is unreachable (non-blocking)

**Status:** Open

---

### SEC-008: No upload authentication

**Problem:**
Anyone can upload to our endpoint. No API key, no authentication.

**Impact:**
- Storage abuse
- Potential for spam/DoS
- No accountability for uploads

**Current code:**
```typescript
// Backend - no auth check
if (path === '/upload' && request.method === 'POST') {
    return await handleUpload(request, env, corsHeaders);  // No auth!
}
```

**Solution:**
Add API key or device attestation:

```typescript
// Hypothetical fix
async function handleUpload(request, env, corsHeaders) {
    const apiKey = request.headers.get('X-API-Key');
    if (!apiKey || !await verifyApiKey(apiKey, env)) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
            headers: corsHeaders
        });
    }
    // ... proceed with upload
}
```

**Files affected:**
- Backend `index.ts` - add auth middleware
- Client `ChunkUploader.kt` - send API key

**Verification criteria:**
1. `POST /upload` without `X-API-Key` header returns 401 Unauthorized
2. `POST /upload` with invalid API key returns 401 Unauthorized
3. `POST /upload` with valid API key returns 200/201 and stores chunk
4. Test: Generate API key, use it, revoke it, verify subsequent requests fail
5. Rate limit test: 100 requests/minute from same key succeeds, 101st is throttled
6. Audit log: Each upload is logged with API key identifier (not full key)

**Status:** Open

---

## P3 — Low (Future)

### SEC-009: No device attestation

**Problem:**
We don't verify that the recording device is genuine Apple/Google hardware. A rooted/emulated device could fake all provenance data.

**Solution:**
Integrate Android Key Attestation / iOS DeviceCheck to verify hardware authenticity at registration time.

**Verification criteria:**
1. Device registration API requires attestation certificate chain
2. Test: Attestation from real device is accepted
3. Test: Attestation from emulator is rejected
4. Test: Attestation from rooted device shows `basicIntegrity=false` in response
5. Backend stores attestation result per device, visible in admin dashboard
6. Uploads from unattested devices are flagged (not blocked, for gradual rollout)

**Status:** Open (future enhancement)

---

### SEC-010: No external backup/anchoring

**Problem:**
All data lives on our infrastructure. If we're compromised or compelled, evidence could be destroyed.

**Solution:**
Periodic anchoring of merkle roots to public blockchain or alternative storage.

**Verification criteria:**
1. Daily batch job computes merkle root of all video merkle roots
2. Root is published to immutable public ledger (blockchain, transparency log, etc.)
3. Test: Retrieve published root from ledger, verify it matches our records
4. Test: Modify a chunk in R2, verify merkle path no longer validates against anchored root
5. Public API: Given a video ID + chunk index, return proof path to anchored root
6. Documentation: Third party can independently verify any chunk's existence at anchor time

**Status:** Open (future enhancement)

---

## Verification Checklist

When fixes are implemented, run these quick smoke tests:

- [ ] SEC-001: `adb shell ls /sdcard/witness-validation/keys/*.key` returns nothing
- [ ] SEC-002: Decrypt chunk 5, verify `prevChunkHash` = SHA256(encrypted chunk 4)
- [ ] SEC-003: Session ID is base64, not UUID format (no dashes)
- [ ] SEC-004: Provenance JSON contains `gpsTimestampMs` when GPS enabled
- [ ] SEC-005: `GET /list/{videoId}` response contains `merkleRoot`
- [ ] SEC-006: `HkdfTest.testRfc5869Vectors()` passes
- [ ] SEC-007: `GET /chunk/{videoId}/0/timestamp` returns valid RFC 3161 token
- [ ] SEC-008: `curl -X POST /upload` (no auth) returns 401

---

## References

- RFC 5869 - HKDF specification
- RFC 3161 - TSA timestamp protocol
- NIST SP 800-38D - AES-GCM specification
- Android Keystore documentation
- `SECURITY.md` - Target architecture (what we're building toward)
