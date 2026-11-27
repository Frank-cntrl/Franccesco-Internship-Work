# Trusted Contacts Feature Architecture

## System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                     WITNESS - TRUSTED CONTACTS                  │
│                      Architecture Overview                       │
└─────────────────────────────────────────────────────────────────┘

                        ANDROID APP
                          Layer
                            │
    ┌───────────────────────┼───────────────────────┐
    │                       │                       │
    ▼                       ▼                       ▼
 Recording             Contacts              Viewer/Share
 Session            Management               Player
    │                  │                        │
    │                  │                        │
    ▼                  ▼                        ▼
┌─────────────┐  ┌──────────────┐     ┌─────────────────┐
│ Record      │  │TrustedContacts│     │VideoPlayerActiv│
│Session      │  │Activity       │     │ity              │
│             │  │               │     │                 │
│- Pre-wrap   │  │- Add contact  │     │- Share button   │
│ keys at     │  │- List         │     │- Select         │
│ START       │  │- Invite       │     │  contacts       │
│- Upload     │  │  generation   │     │- Wrap keys      │
│ wrapped     │  │- Manage       │     │- Upload         │
│ keys async  │  │  invites      │     │                 │
└─────────────┘  └──────────────┘     └─────────────────┘
    │                  │                        │
    └──────────────────┼────────────────────────┘
                       │
                    CRYPTO LAYER
                       │
    ┌──────────────────┼──────────────────┐
    │                  │                  │
    ▼                  ▼                  ▼
┌──────────────┐  ┌──────────────┐  ┌──────────────┐
│X25519KeyMgr  │  │X25519Video    │  │VideoKeyWrapper
│              │  │KeyWrapper     │  │(Legacy AES)
│- Gen keypair │  │              │  │
│- Store secure│  │- Wrap key    │  │- Wrap key
│- Get pubkey  │  │- Unwrap key  │  │- Unwrap key
│- ECDH        │  │- HKDF-SHA256 │  │
│- HKDF        │  │- AES-GCM     │  │
└──────────────┘  └──────────────┘  └──────────────┘
    │                  │                    │
    └──────────────────┼────────────────────┘
                       │
    ┌──────────────────┼──────────────────┐
    │                  │                  │
    ▼                  ▼                  ▼
  Ephemeral      Shared Secret      AES Key
  X25519         (ECDH)             (HKDF)
  Keypair
    │                  │                  │
    └──────────────────┼────────────────────┘
                       │
                  AES-256-GCM
                  Encryption
                       │
           ┌───────────┴───────────┐
           │                       │
    ┌──────▼──────┐         ┌──────▼──────┐
    │ Wrapped Key │         │ Nonce (12B) │
    │ (Base64)    │         │             │
    └─────────────┘         └─────────────┘
           │                       │
           └───────────┬───────────┘
                       │
                  To Backend
                       │
                    CLOUD LAYER
                       │
    ┌──────────────────┼──────────────────┐
    │                  │                  │
    ▼                  ▼                  ▼
┌──────────────┐  ┌──────────────┐  ┌──────────────┐
│ Inbox API    │  │ Share API    │  │ Chunk Download
│              │  │              │  │
│POST   Create │  │POST   Share  │  │GET   Chunks
│GET    List   │  │              │  │GET   Data
│PUT    Token  │  │              │  │
│DELETE Revoke │  │              │  │
└──────────────┘  └──────────────┘  └──────────────┘
    │                  │                    │
    │                  │                    │
    ▼                  ▼                    ▼
┌──────────────────────────────────┐  ┌───────────┐
│  D1 Database (SQLite)            │  │  R2 (S3)  │
│                                  │  │           │
│ - inboxes table                  │  │ - Encrypted
│ - video_inbox table              │  │   chunks
│ - inbox_downloads table          │  │   (blob_key)
│ - videos table                   │  │
│ - chunks metadata                │  │
└──────────────────────────────────┘  └───────────┘
           │                               │
           └───────────┬───────────────────┘
                       │
                    WEB VIEWER LAYER
                       │
                    HTML/JS
                       │
    ┌──────────────────┼──────────────────┐
    │                  │                  │
    ▼                  ▼                  ▼
┌──────────────┐  ┌──────────────┐  ┌──────────────┐
│ Parse URL    │  │ Fetch        │  │ Decrypt
│ Parameters   │  │ Wrapped Key  │  │
│              │  │ & Chunks     │  │
│- inbox_id    │  │              │  │ - X25519 ECDH
│- video_id    │  │              │  │ - HKDF-SHA256
│- private_key │  │              │  │ - AES-GCM
└──────────────┘  └──────────────┘  └──────────────┘
    │                  │                    │
    └──────────────────┼────────────────────┘
                       │
                    Video Player
                  (HTML5 + ExoPlayer)
                       │
                       ▼
                  Plaintext Video
                 (in memory only,
                  no disk writes)
```

---

## Component Interaction Diagram

### Recording Flow: Key Wrapping at START

```
┌─────────────────────────────────────────────────────────┐
│ RecordingSession.startRecording()                       │
│                                                          │
│ [T + 0ms] Generate videoId and videoKey               │
│           ↓                                             │
│ [T + 1ms] wrappedKeyStore.prepareForRecording()       │
│           ├─ Get all active trusted contacts           │
│           ├─ For each contact:                         │
│           │  └─ X25519VideoKeyWrapper.wrapKey()       │
│           │     ├─ Generate ephemeral keypair          │
│           │     ├─ ECDH(ephemeral_private, contact_public)
│           │     ├─ HKDF-SHA256(shared_secret)         │
│           │     ├─ AES-GCM(video_key, aes_key)        │
│           │     └─ Return wrapped_key (Base64)        │
│           ├─ Save wrapped keys to local backup         │
│           └─ Return PrepareResult                      │
│           ↓                                             │
│ [T + 5ms] wrappedKeyUploader.uploadWrappedKeys()      │
│           ├─ HTTP POST /videos/{id}/share-inboxes    │
│           ├─ Backend validates and stores              │
│           └─ Runs in background (non-blocking)        │
│           ↓                                             │
│ [T + 10ms] RECORD FIRST FRAME                         │
│            (at this point, contacts already have       │
│             the encryption material in the cloud)      │
│           ↓                                             │
│ [T + N sec] Upload video chunks (continuing...)       │
│             (contacts can decrypt even if upload       │
│              incomplete and device seized)             │
└─────────────────────────────────────────────────────────┘
```

### Sharing Flow: Additional Recipients

```
┌───────────────────────────────────────────────────────┐
│ VideoPlayerActivity.showShareDialog()                 │
│                                                        │
│ [Step 1] Load active contacts from repository         │
│ [Step 2] Show contact list with checkboxes            │
│ [Step 3] User selects contacts to share with          │
│ [Step 4] Call shareWithContacts(selectedList)         │
│          ├─ Load video encryption key from storage    │
│          ├─ For each selected contact:                │
│          │  └─ X25519VideoKeyWrapper.wrapKey()       │
│          │     └─ Same ECIES process                  │
│          ├─ Create WrappedKeyData list                │
│          └─ WrappedKeyUploader.uploadWrappedKeys()   │
│             └─ HTTP POST /videos/{id}/share-inboxes  │
│                ├─ Backend inserts into video_inbox   │
│                └─ Return success/failure per contact  │
│          ↓                                             │
│ [Step 5] Show toast: "Shared with X contacts"         │
│          (contacts receive notifications and can      │
│           immediately access the video)               │
└───────────────────────────────────────────────────────┘
```

### Viewing Flow: Client-Side Decryption

```
┌─────────────────────────────────────────────────────────┐
│ Contact receives invite link                            │
│ https://viewer.witness.app/index.html                  │
│   #inbox={inbox_id}&video={video_id}&k={private_key}  │
│                                                          │
│ [Step 1] HTML loads, parses URL hash parameters        │
│          ├─ inboxId = {inbox_id}                       │
│          ├─ videoId = {video_id}                       │
│          └─ privateKey = {optional_private_key}        │
│          ↓                                              │
│ [Step 2] User enters private key (or already in URL)   │
│          ├─ Convert from Base64 to bytes               │
│          ├─ Validate format (32-byte X25519)           │
│          └─ Click "Load Video"                         │
│          ↓                                              │
│ [Step 3] fetchVideoData()                              │
│          ├─ HTTP GET /inboxes/{inbox_id}/videos/...  │
│          ├─ Backend returns:                           │
│          │  ├─ video_id                                │
│          │  ├─ wrapped_key (Base64)                    │
│          │  └─ chunks: [{chunk_index, size, url}...]  │
│          └─ Store in local variables                   │
│          ↓                                              │
│ [Step 4] downloadAndDecryptChunks()                    │
│          ├─ unwrapVideoKey(wrapped_key, private_key)  │
│          │  ├─ Base64 decode wrapped_key               │
│          │  ├─ Extract ephemeral_public (32B)          │
│          │  ├─ Extract nonce (12B)                     │
│          │  ├─ Extract ciphertext                      │
│          │  ├─ ECDH(private_key, ephemeral_public)    │
│          │  ├─ HKDF-SHA256(shared_secret)             │
│          │  ├─ AES-GCM decrypt(ciphertext, aes_key)   │
│          │  └─ Return videoKey (32B plaintext)         │
│          │     [Key stays in browser memory]           │
│          │                                              │
│          ├─ For each chunk:                            │
│          │  ├─ HTTP GET chunk URL                      │
│          │  ├─ deriveChunkKey(videoKey, index)        │
│          │  ├─ Extract nonce + ciphertext              │
│          │  ├─ AES-GCM decrypt(...)                    │
│          │  └─ Yield plaintext to video player         │
│          │     [Plaintext never touches disk]          │
│          │                                              │
│          └─ Video plays in HTML5 player                │
└─────────────────────────────────────────────────────────┘
```

---

## Data Model

### Database Schema

```sql
-- Inboxes (anonymous, trusted contact endpoints)
CREATE TABLE inboxes (
    id TEXT PRIMARY KEY,                    -- UUID
    x25519_public_key TEXT,                 -- Contact's public key (URL-safe Base64)
    push_token TEXT,                        -- Optional FCM/APNs token
    created_at INTEGER,                     -- Timestamp
    revoked_at INTEGER,                     -- NULL if active, timestamp if revoked
    last_checked_at INTEGER
);
CREATE INDEX idx_inboxes_revoked ON inboxes(revoked_at);

-- Video-Inbox Associations
CREATE TABLE video_inbox (
    id TEXT PRIMARY KEY,                    -- UUID
    video_id TEXT NOT NULL,                 -- FK videos.id
    inbox_id TEXT NOT NULL,                 -- FK inboxes.id
    wrapped_key TEXT NOT NULL,              -- Base64-encoded wrapped video key
    created_at INTEGER,
    UNIQUE(video_id, inbox_id),
    FOREIGN KEY (video_id) REFERENCES videos(id),
    FOREIGN KEY (inbox_id) REFERENCES inboxes(id)
);
CREATE INDEX idx_video_inbox_inbox ON video_inbox(inbox_id);
Create INDEX idx_video_inbox_video ON video_inbox(video_id);

-- Inbox Downloads (audit trail)
CREATE TABLE inbox_downloads (
    id TEXT PRIMARY KEY,                    -- UUID
    inbox_id TEXT NOT NULL,                 -- FK inboxes.id
    video_id TEXT NOT NULL,                 -- FK videos.id
    fetched_at INTEGER,
    UNIQUE(inbox_id, video_id),
    FOREIGN KEY (inbox_id) REFERENCES inboxes(id),
    FOREIGN KEY (video_id) REFERENCES videos(id)
);
```

### API Data Models

**Wrapped Key Structure (Base64):**
```
┌─────────────────────────┬──────────────┬──────────────┐
│ Ephemeral Public Key    │ Nonce        │ Ciphertext   │
│ (32 bytes)              │ (12 bytes)   │ + Auth Tag   │
└─────────────────────────┴──────────────┴──────────────┘
         ↓
    Base64 URL-safe (no padding)
         ↓
    Stored in video_inbox.wrapped_key
```

**Request/Response Examples:**

```typescript
// POST /inboxes - Register inbox
Request: {
    inbox_id: "550e8400-e29b-41d4-a716-446655440000",
    x25519_public_key: "MCowBQYDK2VuAyEA-bPXHG...",  // 32B URL-safe Base64
    push_token?: "dJj3x9z..."
}
Response: { success: true }

// GET /inboxes/:inbox_id/videos - List videos
Response: {
    videos: [
        {
            video_id: "20260202-143052-a7b3-m0800",
            created_at: 1738500652000,
            wrapped_key: "Kj4mN0pQ...",  // URL-safe Base64
        }
    ]
}

// GET /inboxes/:inbox_id/videos/:video_id/chunks - List chunks
Response: {
    chunks: [
        {
            chunk_index: 0,
            size_bytes: 1048576,
            url: "/inboxes/{inbox_id}/videos/{video_id}/chunks/0"
        },
        ...
    ],
    wrapped_key: "Kj4mN0pQ..."  // For decryption
}
```

---

## Security Properties

### Threat: Phone Seized Mid-Recording

**Attacker Goal:** Access encrypted evidence without password

**Without Trusted Contacts:**
- Phone taken at T + 30 sec
- 50% of video uploaded (500MB / 1GB)
- Only attacker's crypto key available
- Result: Evidence partially lost, can't decrypt

**With Trusted Contacts (Current):**
- Phone taken at T + 30 sec
- 50% of video uploaded
- Wrapped keys uploaded at T + 5ms (in background)
- Trusted contact has decryption material in cloud
- Result: Contact can decrypt all uploaded chunks

### Key Derivation Hierarchy

```
                    ┌─────────────────┐
                    │ Master Password  │
                    └────────┬─────────┘
                             │
                          Argon2id
                             │
                    ┌────────▼─────────┐
                    │ Master Key (256b)│
                    └────────┬─────────┘
                             │
          ┌──────────────────┼──────────────────┐
          │                  │                  │
       Stretch          Stretch             Stretch
       for Auth         for Backup          for Contacts
          │                  │                  │
    ┌─────▼────┐      ┌──────▼──────┐   ┌──────▼──────┐
    │ Auth Key  │      │ Backup Key  │   │X25519 Seed  │
    └───────────┘      └─────────────┘   └──────┬──────┘
                                                 │
                                         Generate X25519
                                         Keypair (static
                                         per device)
                                                 │
                                         ┌───────▼────────┐
                                         │Private Key     │
                                         │(stored secure) │
                                         │                │
                                         │Public Key      │
                                         │(shared)        │
                                         └────────────────┘
```

### Per-Video Key Hierarchy

```
                    ┌──────────────────┐
                    │ Video Key (256b) │ [Random, generated at recording start]
                    │ [Encrypted at    │ [Wrapped for each contact immediately]
                    │  rest in cloud]  │
                    └────────┬─────────┘
                             │
          ┌──────────────────┼──────────────────┐
          │                  │                  │
       ECIES              ECIES               ECIES
       with              with                with
       Contact1          Contact2            Contact3
       PubKey           PubKey               PubKey
          │                  │                  │
    ┌─────▼────┐      ┌──────▼──────┐   ┌──────▼──────┐
    │Wrapped1   │      │Wrapped2     │   │Wrapped3     │
    │for C1     │      │for C2       │   │for C3       │
    └───────────┘      └─────────────┘   └─────────────┘
         │                  │                   │
    Stored in cloud via video_inbox table
         │
    ┌────┴────┬────────┬──────────┐
    │          │        │          │
    ▼          ▼        ▼          ▼
  Contact1  Contact2  Contact3  (and more...)
  can unwrap can unwrap can unwrap
  and        and         and
  decrypt    decrypt      decrypt
  with their with their   with their
  private    private      private
  key        key          key
```

---

## Deployment Architecture

```
┌─────────────────────────────────────────────────────────┐
│                  Cloudflare Edge Network                │
│                                                          │
│  ┌──────────────────────────────────────────────────┐  │
│  │  Witness Backend Worker                           │  │
│  │  (TypeScript + Hono)                              │  │
│  │                                                    │  │
│  │  Routes:                                           │  │
│  │  - GET  /inboxes/{id}/videos                      │  │
│  │  - POST /inboxes                                   │  │
│  │  - GET  /inboxes/{id}/videos/{vid}/chunks         │  │
│  │  - etc.                                            │  │
│  │                                                    │  │
│  │  Database: D1 (SQLite)  ──┐                       │  │
│  │  Storage:  R2 (S3-like) ──┤                       │  │
│  │                          │                        │  │
│  └──────────────┬───────────┘                        │  │
│                 │                                    │  │
└─────────────────┼────────────────────────────────────┘  │
                  │
    ┌─────────────┴──────────────┐
    │                            │
    ▼                            ▼
┌────────────────┐        ┌─────────────────┐
│  D1 Database   │        │  R2 (Chunks)    │
│  (SQLite)      │        │  (Encrypted)    │
│                │        │                 │
│ - inboxes      │        │ Blob structure: │
│ - video_inbox  │        │ {videoId}/      │
│ - videos       │        │ chunk_{idx}.enc │
│ - chunks       │        │                 │
│ - users        │        │ No plaintext    │
│                │        │ ever stored     │
└────────────────┘        └─────────────────┘
```

---

## Cryptographic Timeline

For a typical recording with 3 trusted contacts:

```
T + 0ms    : startRecording() called
T + 1ms    : videoId generated (e.g., "20260202-143052-a7b3-m0800")
T + 1ms    : videoKey generated (32-byte random)
T + 2ms    : X25519KeyManager.generateKeyPair() for user
T + 3ms    : prepareForRecording() starts

             ┌─────────────────────────────────────┐
             │ Wrap video key for contacts        │
             │                                     │
T + 4ms      │ Contact 1:                          │
T + 5ms      │ - Generate ephemeral keypair        │
T + 5ms      │ - ECDH (ephemeral_priv, c1_pub)    │
T + 6ms      │ - HKDF-SHA256 derive AES key       │
T + 6ms      │ - AES-GCM encrypt video_key        │
T + 7ms      │ - Save wrapped_key_1               │
             │                                     │
T + 8ms      │ Contact 2: (same as above)         │
T + 10ms     │ Contact 3: (same as above)         │
             │                                     │
T + 11ms     │ prepareForRecording() completes    │
             └─────────────────────────────────────┘

T + 12ms   : startRecording() creates SegmentMuxer
T + 13ms   : recordingScope.launch { uploadWrappedKeys() }

             ┌─────────────────────────────────────┐
             │ Background: Upload to backend      │
T + 50ms     │ - HTTP POST /videos/{id}/share...   │
T + 150ms    │ - Backend validates & stores        │
T + 151ms    │ - video_inbox table updated         │
             │ - uploadWrappedKeys() completes     │
             └─────────────────────────────────────┘

T + 20ms   : FIRST FRAME CAPTURED
             (at this point, wrapped keys already
              in production database + R2 backup)

T + 20-30s : Video chunks uploaded as recorded
             (contacts can now decrypt any chunk
              that made it to cloud)
```

---

## Conclusion

The trusted contacts feature is a sophisticated, multi-layered system combining:
1. **Asymmetric cryptography** (X25519 ECDH) for per-contact wrapping
2. **Symmetric encryption** (AES-256-GCM) for data confidentiality
3. **Key derivation** (HKDF-SHA256) for proper domain separation
4. **Zero-knowledge design** (client-side decryption) for privacy
5. **Distributed architecture** (pre-wrapping at START) for resilience

The feature protects the core value proposition: evidence preserved even when the device is seized mid-recording.
