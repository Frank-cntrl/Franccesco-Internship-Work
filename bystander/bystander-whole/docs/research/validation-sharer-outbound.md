# Staff Engineer Validation: Sharer Outbound Flow

**Validation Date:** 2026-02-04
**Scope:** User taps Share -> Select recipient email -> Create share token -> Wrap video key -> Generate invite link -> Deliver via intent/clipboard
**Status:** MOSTLY IMPLEMENTED with configuration issues

---

## Executive Summary

The sharer outbound flow is **implemented end-to-end** with proper security properties. Email hashing uses HMAC-SHA256, video keys are wrapped with X25519 ECIES, and private key material stays in URL fragments. However, there is a **critical configuration mismatch** between the Android client URL base and the backend's share URL generation.

**Key Findings:**
1. Email verification flow is IMPLEMENTED correctly
2. X25519 key wrapping is IMPLEMENTED correctly
3. Private key in URL fragment is IMPLEMENTED correctly
4. **URL MISMATCH:** Android generates `https://witness-8nz.pages.dev/share/...` but backend generates `https://view.witness.app/share/...`
5. Video key wrapping for contacts happens at RECORDING START (correct for security)
6. Metadata blob encryption for sharer name is IMPLEMENTED

---

## Design Documents Reviewed

| Document | Key Extractions |
|----------|-----------------|
| `docs/archive/ARCHITECTURE.md` | E2E encryption, user-held keys, no social graph storage |
| `docs/architecture/048-web-viewer-auth-design.md` | Invitation-based model, HMAC email hash, sharer name in encrypted metadata |
| `docs/archive/TRUSTED-CONTACTS-SPEC.md` | Anonymous inbox architecture, X25519 key exchange |
| `docs/research/048-secure-sharing-research.md` | No system uses "first to claim" - all use explicit invitation |

---

## Code Walkthrough

### 1. Share Entry Point

**File:** `witness-validation/app/src/main/java/com/witness/validation/contacts/AddContactActivity.kt`
**Lines:** 321-361

The share flow begins when user taps "Send Invite" button after entering recipient name and email:

```kotlin
// AddContactActivity.kt:321-361
private fun createContactAndShare() {
    val name = selectedName ?: return
    val email = selectedEmail ?: return

    lifecycleScope.launch {
        // Step 1: Create contact with X25519 keypair
        val (contact, privateKeyBase64) = repository.createContactWithGeneratedKey(name)

        // Step 2: Create share with email verification via API
        val shareResult = sharesApiClient.createShare(
            inboxId = contact.inboxId,
            recipientEmail = email
        )

        // Step 3: Generate share URL
        inviteLink = repository.generateShareLink(shareResult.shareToken, privateKeyBase64)

        // Step 4: Open share sheet
        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, getString(R.string.tc_invite_body, name, inviteLink))
        }
        shareLauncher.launch(Intent.createChooser(shareIntent, getString(R.string.tc_share_via)))
    }
}
```

**Verdict:** IMPLEMENTED. Clear 4-step flow: create contact -> create share -> generate link -> share intent.

### 2. Recipient Email Handling

**File:** `witness-validation/app/src/main/java/com/witness/validation/contacts/AddContactActivity.kt`
**Lines:** 203-229

Email is validated client-side using Android's Patterns:

```kotlin
// AddContactActivity.kt:220-237
if (!isValidEmail(email)) {
    binding.tilEmail.error = getString(R.string.add_contact_email_invalid)
    return
}

private fun isValidEmail(email: String): Boolean {
    return Patterns.EMAIL_ADDRESS.matcher(email).matches()
}
```

**Verdict:** IMPLEMENTED. Email validated before submission.

### 3. Share Token Creation (HMAC Email Hash)

**File:** `witness-validation/app/src/main/java/com/witness/validation/contacts/SharesApiClient.kt`
**Lines:** 142-213

```kotlin
// SharesApiClient.kt:142-156
suspend fun createShare(inboxId: String, recipientEmail: String): ShareResult =
    withContext(Dispatchers.IO) {
        val token = authTokenProvider() ?: throw IllegalStateException("Not authenticated")
        val secret = getShareSecret()

        // Compute HMAC-SHA256(secret, email.lowercase())
        // PRIVACY: Email is NEVER sent to server - only the hash
        val emailHash = computeEmailHash(secret, recipientEmail.lowercase().trim())

        val requestBody = gson.toJson(
            CreateShareRequest(
                inboxId = inboxId,
                recipientEmailHash = emailHash
            )
        )
        // ... POST to /shares
    }
```

**HMAC Computation (Lines 222-227):**
```kotlin
private fun computeEmailHash(secret: ByteArray, email: String): String {
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(SecretKeySpec(secret, "HmacSHA256"))
    val hash = mac.doFinal(email.toByteArray(Charsets.UTF_8))
    return hash.joinToString("") { "%02x".format(it) }
}
```

**Secret Retrieval (Lines 66-127):**
- Endpoint: `GET /shares/config/secret`
- Requires Bearer token authentication
- Secret cached in memory for session

**Verdict:** IMPLEMENTED CORRECTLY. Email never sent to server - only HMAC hash.

### 4. Backend Share Token Creation

**File:** `witness-validation/backend/src/routes/shares.ts`
**Lines:** 115-208

```typescript
// shares.ts:115-207
shares.post('/', authMiddleware, async (c) => {
  const { inbox_id, recipient_email_hash } = body;

  // Validate inbox exists
  // Verify caller has videos linked to inbox

  // Generate share token
  const shareToken = crypto.randomUUID();

  // Store share token
  await c.env.WITNESS_DB.prepare(`
    INSERT INTO share_tokens (id, inbox_id, recipient_email_hash, created_at)
    VALUES (?, ?, ?, ?)
  `).bind(shareToken, inbox_id, recipient_email_hash.toLowerCase(), now).run();

  const shareUrl = `https://view.witness.app/share/${shareToken}`;
  return c.json({ share_token: shareToken, share_url: shareUrl }, 201);
});
```

**Verdict:** IMPLEMENTED. Share token is UUID v4 (cryptographically random).

### 5. X25519 Key Generation for Contact

**File:** `witness-validation/app/src/main/java/com/witness/validation/contacts/TrustedContactsRepository.kt`
**Lines:** 136-166

```kotlin
// TrustedContactsRepository.kt:136-166
fun createContactWithGeneratedKey(displayName: String): Pair<TrustedContact, String> {
    // Generate X25519 keypair
    val generator = X25519KeyPairGenerator()
    generator.init(X25519KeyGenerationParameters(secureRandom))
    val keyPair = generator.generateKeyPair()
    val publicKey = (keyPair.public as X25519PublicKeyParameters).encoded
    val privateKey = (keyPair.private as X25519PrivateKeyParameters).encoded

    val contact = TrustedContact(
        id = UUID.randomUUID().toString(),
        displayName = displayName.trim(),
        inboxId = UUID.randomUUID().toString(),
        x25519PublicKey = publicKey,
        // ... other fields
    )

    val privateKeyBase64 = Base64.encodeToString(
        privateKey,
        Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
    )
    return Pair(contact, privateKeyBase64)
}
```

**Verdict:** IMPLEMENTED CORRECTLY. X25519 keypair generated with SecureRandom, URL-safe Base64 encoding.

### 6. Share Link Generation

**File:** `witness-validation/app/src/main/java/com/witness/validation/contacts/TrustedContactsRepository.kt`
**Lines:** 248-250

```kotlin
// TrustedContactsRepository.kt:248-250
fun generateShareLink(shareToken: String, privateKeyBase64: String): String {
    return "$WEB_BASE_URL/share/$shareToken#$privateKeyBase64"
}
```

**WEB_BASE_URL (Line 39):**
```kotlin
private const val WEB_BASE_URL = "https://witness-8nz.pages.dev"
```

**CRITICAL ISSUE:**
- Android generates: `https://witness-8nz.pages.dev/share/{token}#{privateKey}`
- Backend returns: `https://view.witness.app/share/{token}` (shares.ts:202)

This is a **domain mismatch** that needs resolution for production.

**Verdict:** IMPLEMENTED but URL configuration needs alignment.

### 7. Video Key Wrapping (X25519 ECIES)

**File:** `witness-validation/app/src/main/java/com/witness/validation/crypto/X25519VideoKeyWrapper.kt`
**Lines:** 54-120

```kotlin
// X25519VideoKeyWrapper.kt:54-120
fun wrapKey(videoKey: ByteArray, contactPublicKey: ByteArray): WrappedKeyResult {
    // Generate ephemeral X25519 keypair
    val generator = X25519KeyPairGenerator()
    generator.init(X25519KeyGenerationParameters(secureRandom))
    val ephemeralKeyPair = generator.generateKeyPair()

    // ECDH with contact's public key
    val sharedSecret = ByteArray(X25519_KEY_SIZE)
    val agreement = X25519Agreement()
    agreement.init(ephemeralPrivate)
    agreement.calculateAgreement(contactPubKey, sharedSecret, 0)

    // HKDF-SHA256 to derive AES key
    val aesKey = hkdfSha256(sharedSecret, null, HKDF_INFO.toByteArray(), 32)

    // Clear shared secret from memory
    sharedSecret.fill(0)

    // AES-GCM encrypt the video key
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(aesKey, "AES"), GCMParameterSpec(128, nonce))
    val ciphertext = cipher.doFinal(videoKey)

    // Format: ephemeral_public (32) || nonce (12) || ciphertext+tag
    // Encode as URL-safe Base64
}
```

**Key Properties:**
- Uses ephemeral ECDH (forward secrecy per share)
- HKDF-SHA256 for key derivation
- AES-256-GCM for symmetric encryption
- Secrets cleared from memory after use

**Verdict:** IMPLEMENTED CORRECTLY with proper cryptographic practices.

### 8. Wrapped Key Storage/Upload

**File:** `witness-validation/app/src/main/java/com/witness/validation/crypto/WrappedKeyStore.kt`
**Lines:** 61-117

Key wrapping happens at **recording START** (critical for security):

```kotlin
// WrappedKeyStore.kt:61-117
fun prepareForRecording(videoId: String, videoKey: ByteArray): PrepareResult {
    // Clear any previous session
    clear()

    // Get all active trusted contacts
    val contacts = contactsRepository.getActiveContacts()

    // Wrap key for each contact
    for (contact in contacts) {
        val result = wrapKeyForContact(videoKey, contact)
        wrappedKeys[contact.inboxId] = WrappedKeyData(...)
    }

    // Save to local backup immediately
    saveToLocalBackup(videoId)
}
```

**Upload to Backend:**
**File:** `witness-validation/app/src/main/java/com/witness/validation/contacts/WrappedKeyUploader.kt`
**Lines:** 54-169

```kotlin
// WrappedKeyUploader.kt:54-169
suspend fun uploadWrappedKeys(videoId: String, wrappedKeys: List<WrappedKeyData>): UploadResult {
    val requestBody = mapOf("shares" to shares.map { key ->
        mapOf(
            "inbox_id" to key.inboxId,
            "wrapped_key" to key.wrappedKey,
            "metadata_blob" to key.metadataBlob  // optional
        )
    })
    // POST to /videos/$videoId/share-inboxes
}
```

**Verdict:** IMPLEMENTED. Keys wrapped before upload for seizure protection.

### 9. Metadata Blob Encryption (Sharer Name)

**File:** `witness-validation/app/src/main/java/com/witness/validation/sharing/VideoMetadataEncryptor.kt`
**Lines:** 43-84

```kotlin
// VideoMetadataEncryptor.kt:43-84
fun encryptMetadata(metadata: VideoMetadata, encryptionKey: ByteArray): EncryptionResult {
    val metadataJson = gson.toJson(metadata)
    val plaintext = metadataJson.toByteArray(Charsets.UTF_8)

    // Generate random nonce
    val nonce = ByteArray(NONCE_SIZE_BYTES)
    secureRandom.nextBytes(nonce)

    // AES-256-GCM encryption
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(encryptionKey, "AES"), ...)
    val ciphertext = cipher.doFinal(plaintext)

    // Format: nonce (12) || ciphertext+tag
    return EncryptionResult(metadataBlob = Base64.encodeToString(blob, Base64.NO_WRAP), ...)
}
```

**VideoMetadata Structure:**
**File:** `witness-validation/app/src/main/java/com/witness/validation/sharing/VideoMetadata.kt`
```kotlin
data class VideoMetadata(
    val sharerDisplayName: String,  // "John Smith"
    val sharedAt: Long,             // Unix timestamp
    val videoId: String
)
```

**Verdict:** IMPLEMENTED. Sharer name encrypted with metadata, server never sees plaintext.

---

## API Contract Verification

| Step | Client Code | Endpoint | Request Body | Response | Status |
|------|-------------|----------|--------------|----------|--------|
| Get HMAC secret | SharesApiClient.kt:66-127 | GET /shares/config/secret | - | { secret: base64 } | MATCH |
| Create share | SharesApiClient.kt:142-213 | POST /shares | { inbox_id, recipient_email_hash } | { share_token, share_url } | MATCH |
| Upload wrapped keys | WrappedKeyUploader.kt:54-169 | POST /videos/{id}/share-inboxes | { shares: [{ inbox_id, wrapped_key, metadata_blob? }] } | { video_id, shared_count, results } | MATCH |

**Field Name Verification:**
- Client uses `inbox_id` (snake_case) - MATCHES backend
- Client uses `recipient_email_hash` (snake_case) - MATCHES backend
- Client uses `wrapped_key` (snake_case) - MATCHES backend
- Client uses `metadata_blob` (snake_case) - MATCHES backend

**Auth Headers:**
- All endpoints use `Authorization: Bearer $token` - VERIFIED in SharesApiClient.kt and WrappedKeyUploader.kt

---

## Design -> Implementation -> Function Matrix

| Feature/Claim | Designed? | Implemented? | Functional? | Evidence |
|---------------|-----------|--------------|-------------|----------|
| Share requires recipient email | YES (048-design) | YES | YES | AddContactActivity.kt:203-229 validates email before proceeding |
| Email hashed with HMAC-SHA256 client-side | YES (048-design) | YES | YES | SharesApiClient.kt:222-227 uses Mac.getInstance("HmacSHA256") |
| Video key wrapped with X25519 | YES (TRUSTED-CONTACTS-SPEC) | YES | YES | X25519VideoKeyWrapper.kt:54-120 uses BouncyCastle X25519 |
| Private key in URL fragment only | YES (048-design) | YES | YES | TrustedContactsRepository.kt:249 `#$privateKeyBase64` after hash |
| Share token is opaque/unguessable (UUID) | YES (048-design) | YES | YES | shares.ts:186 `crypto.randomUUID()` |
| Backend stores email hash, not plaintext | YES (048-design) | YES | YES | shares.ts:192-196 stores `recipient_email_hash` only |
| Key wrapping at recording START | YES (WrappedKeyStore comments) | YES | YES | WrappedKeyStore.kt:55-57 "MUST be called BEFORE recording starts" |
| Sharer name in encrypted metadata | YES (048-design) | YES | YES | VideoMetadataEncryptor.kt + VideoMetadata.kt |

---

## Interface Output Contract

For Agent C (Claim & View validation):

| Item | Format | Where Defined |
|------|--------|---------------|
| Share token | UUID v4 string | shares.ts:186 `crypto.randomUUID()` |
| Wrapped key | URL-safe Base64 (no padding): `ephemeral_pub(32) \|\| nonce(12) \|\| ciphertext+tag` | X25519VideoKeyWrapper.kt:108-111 |
| Invite link structure | `https://{domain}/share/{token}#{privateKey}` | TrustedContactsRepository.kt:249 |
| Recipient decryption key | X25519 private key in URL fragment (32 bytes, URL-safe Base64) | TrustedContactsRepository.kt:159-162 |
| Metadata blob | Standard Base64: `nonce(12) \|\| AES-GCM-ciphertext+tag` | VideoMetadataEncryptor.kt:67-74 |

---

## Security Verification

| Security Property | Status | Evidence |
|-------------------|--------|----------|
| Email never sent to backend in plaintext | PASS | SharesApiClient.kt:148-149 computes HMAC hash, sends only hash |
| Video key never leaves device unwrapped | PASS | X25519VideoKeyWrapper.kt wraps with recipient's public key |
| Private key material only in URL fragment | PASS | TrustedContactsRepository.kt:249 uses `#` separator |
| Share token is cryptographically random | PASS | shares.ts:186 uses `crypto.randomUUID()` (UUID v4) |
| HMAC secret retrieved securely | PASS | SharesApiClient.kt:72-74 requires Bearer token auth |
| Secrets cleared from memory | PASS | X25519VideoKeyWrapper.kt:83, 99 calls `fill(0)` |
| Timing-safe comparison on server | PASS | shares.ts:62-73 `timingSafeEqual()` function |

---

## Issues Found

### CRITICAL: URL Domain Mismatch

**Problem:** Android and backend use different base URLs for share links.

**Android (TrustedContactsRepository.kt:39):**
```kotlin
private const val WEB_BASE_URL = "https://witness-8nz.pages.dev"
```

**Backend (shares.ts:202):**
```typescript
const shareUrl = `https://view.witness.app/share/${shareToken}`;
```

**Impact:** The share URL returned by the API (`share_url` field) will not match what Android generates locally. If Android uses the API's `share_url` directly, it points to `view.witness.app`. If Android generates its own URL (as it does in `generateShareLink`), it points to `witness-8nz.pages.dev`.

**Current Behavior:** Android uses `generateShareLink()` which uses the hardcoded `WEB_BASE_URL`, so users get `witness-8nz.pages.dev` links. The backend's `share_url` in the response is ignored.

**Recommendation:**
1. For production: Update TrustedContactsRepository.kt WEB_BASE_URL to `https://witness.video` or `https://view.witness.app`
2. Consider making this configurable or using the backend's `share_url` response

### MINOR: No metadata_blob in current AddContactActivity flow

**Problem:** The `createContactAndShare()` flow in AddContactActivity.kt does not currently encrypt and attach metadata (sharer display name) when creating the share.

**Location:** AddContactActivity.kt:321-361

**What's Missing:** While VideoMetadataEncryptor exists and is fully implemented, the AddContactActivity flow doesn't use it to attach encrypted sharer name to the share.

**Impact:** Recipients won't see "Shared by: [name]" until this is wired up.

**Files that exist but aren't wired:**
- VideoMetadataEncryptor.kt (encryption)
- VideoMetadata.kt (data structure)
- DisplayNameManager.kt (get sharer name)
- WrappedKeyUploader.kt supports `metadata_blob` field

---

## Summary

The sharer outbound flow is **substantially complete** with proper security design:

1. **Email Privacy:** HMAC-SHA256 hashing with server secret - email never sent to backend
2. **Key Wrapping:** X25519 ECIES with ephemeral keys, HKDF derivation, AES-GCM encryption
3. **URL Security:** Private key in fragment only (never sent to server per HTTP spec)
4. **Token Security:** UUID v4 via crypto.randomUUID()
5. **Timing Safety:** Constant-time comparison on backend claim verification

**Action Items:**
1. **HIGH:** Fix URL domain mismatch between Android and backend
2. **MEDIUM:** Wire up metadata blob encryption in AddContactActivity share flow

---

## File References

| Component | File Path | Key Lines |
|-----------|-----------|-----------|
| Share Entry Point | witness-validation/app/src/main/java/com/witness/validation/contacts/AddContactActivity.kt | 321-361 |
| Email Validation | witness-validation/app/src/main/java/com/witness/validation/contacts/AddContactActivity.kt | 203-237 |
| HMAC Email Hash | witness-validation/app/src/main/java/com/witness/validation/contacts/SharesApiClient.kt | 142-227 |
| X25519 Key Generation | witness-validation/app/src/main/java/com/witness/validation/contacts/TrustedContactsRepository.kt | 136-166 |
| Share Link Generation | witness-validation/app/src/main/java/com/witness/validation/contacts/TrustedContactsRepository.kt | 248-250 |
| X25519 Key Wrapping | witness-validation/app/src/main/java/com/witness/validation/crypto/X25519VideoKeyWrapper.kt | 54-120 |
| Wrapped Key Storage | witness-validation/app/src/main/java/com/witness/validation/crypto/WrappedKeyStore.kt | 61-117 |
| Wrapped Key Upload | witness-validation/app/src/main/java/com/witness/validation/contacts/WrappedKeyUploader.kt | 54-169 |
| Metadata Encryption | witness-validation/app/src/main/java/com/witness/validation/sharing/VideoMetadataEncryptor.kt | 43-84 |
| Backend Share Creation | witness-validation/backend/src/routes/shares.ts | 115-208 |
| Backend Secret Endpoint | witness-validation/backend/src/routes/shares.ts | 82-101 |
