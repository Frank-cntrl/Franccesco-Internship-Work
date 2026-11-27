# Task #52: Android - Encrypt Display Name in Video Metadata

**Type:** Feature
**Priority:** P0
**Phase:** 1W (Watcher Loop)
**Status:** Done
**Parent Epic:** #43
**Owner:** Android persona

---

## Description

When sharing a video with a contact, include the sharer's display name in the encrypted video metadata blob. Per the approved architecture (#48), the sharer name is NOT stored separately on the server - it's embedded in the already-encrypted metadata that accompanies each video.

---

## Architecture Reference

From `docs/architecture/048-web-viewer-auth-design.md`:

> **Sharer Name in Video Metadata (Not Stored Separately)**
>
> Include encrypted sharer name in the video metadata blob that's already encrypted. Server never sees it, even encrypted.
>
> **Flow:**
> 1. Android encrypts sharer display name with inbox_key
> 2. Include in video metadata (already encrypted)
> 3. Web viewer decrypts video metadata → gets sharer name
> 4. Server stores nothing about sharer identity

---

## Requirements

### 1. Create Video Metadata Structure

```kotlin
data class VideoMetadata(
    val sharerDisplayName: String,
    val sharedAt: Long,  // Unix timestamp
    val videoId: String
)
```

### 2. Encrypt Metadata with Inbox Key

```kotlin
// Serialize to JSON, then encrypt with inbox_key
val metadataJson = gson.toJson(metadata)
val nonce = SecureRandom().generateSeed(12)
val cipher = Cipher.getInstance("AES/GCM/NoPadding")
cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(inboxKey, "AES"), GCMParameterSpec(128, nonce))
val ciphertext = cipher.doFinal(metadataJson.toByteArray(Charsets.UTF_8))

// Store: nonce || ciphertext (as metadata_blob in video_inbox_links)
val metadataBlob = nonce + ciphertext
```

### 3. Include in Share API Call

When sharing a video to an inbox, include the `metadata_blob` in the API request.

**Endpoint:** POST /videos/{video_id}/share-inboxes (or existing share endpoint)

```json
{
    "inbox_id": "uuid",
    "wrapped_key": "base64_wrapped_video_key",
    "metadata_blob": "base64_nonce_plus_ciphertext"
}
```

### 4. Use DisplayNameManager

- Get display name from `DisplayNameManager` (implemented in #51)
- If not set, the share flow should have already prompted (per #51)
- Include current timestamp and video ID

---

## Implementation Steps

1. Read existing share code to understand current flow
2. Create VideoMetadata data class
3. Implement metadata encryption function
4. Modify share API call to include metadata_blob
5. Verify encryption format matches architecture spec
6. Test that metadata is sent to backend
7. Build, lint, test, commit

---

## Files to Read First

- `witness-validation/app/src/main/java/com/witness/validation/sharing/DisplayNameManager.kt` (from #51)
- `witness-validation/app/src/main/java/com/witness/validation/viewer/VideoPlayerActivity.kt` (share dialog)
- `witness-validation/app/src/main/java/com/witness/validation/crypto/` (encryption utilities)
- `docs/architecture/048-web-viewer-auth-design.md` (encryption spec)

---

## Success Criteria

- [ ] VideoMetadata class created with sharerDisplayName, sharedAt, videoId
- [ ] Metadata encrypted with AES-256-GCM using inbox_key
- [ ] Format: nonce (12 bytes) || ciphertext
- [ ] Metadata blob included in share API call
- [ ] Display name retrieved from DisplayNameManager
- [ ] Never log the actual display name
- [ ] Build passes: ./gradlew assembleDebug
- [ ] Lint passes: ./gradlew lint
- [ ] Committed and pushed

---

## Definition of Done

Encrypted metadata blob flowing to backend with display name. Web viewer (#55) can decrypt and display "Shared by: {name}".

---

## Dependencies

- **Blocked by:** #48 (Architecture Design) ✓, #51 (Display Name Entry) ✓
- **Blocks:** None (Web viewer already has decryption code from spec)
