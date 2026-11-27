# Key Recovery Research for Witness

## Problem Statement

Currently, Witness encryption keys are stored only in the app sandbox using Android Keystore + encrypted SharedPreferences. If a user:
- **Reinstalls the app** → Master key in Keystore is deleted, video keys become unrecoverable
- **Loses/replaces their phone** → All keys are lost, all cloud-stored videos become permanently unreadable

This is catastrophic for Witness's core mission: preserving evidence. A user who records police misconduct but then has their phone seized or destroyed loses access to their own encrypted videos stored in the cloud.

---

## Current Implementation Analysis

### Key Hierarchy (from `stack-video-encryption.md`)

```
User Password → Argon2id → Master Key (derived, never stored)
                              │
                              └──▶ Video Key (random per-recording)
                                        │
                                        └──▶ Chunk Keys (HKDF from video key + index)
```

### Current Storage (from `SecureKeyStorage.kt`)

1. **Master Key**: Generated in Android Keystore with alias `witness_master_key`
   - AES-256-GCM, hardware-backed when available
   - Used to encrypt video keys before storing in SharedPreferences
   - **NOT exportable** — this is the problem

2. **Video Keys**: Encrypted with master key, stored in SharedPreferences as Base64
   - Format: `nonce || ciphertext || tag`
   - Keyed by video ID: `vk_{videoId}`

3. **Signing Keys**: Ed25519 keypairs stored similarly

### The Root Problem

Android Keystore keys are explicitly **non-exportable**. From Google's documentation:
> "Once keys are in the keystore, they can be used for cryptographic operations with the key material remaining non-exportable."

This is a security feature, not a bug. But it means:
- The master key cannot be backed up
- All video keys encrypted by that master key become inaccessible if the master key is lost
- App reinstall = master key regenerated = old video keys unreadable

---

## Option 1: Android Block Store API

### Overview

Block Store is a Google Play Services API that provides end-to-end encrypted credential backup to Google's cloud, synced across the user's devices.

### How It Works

1. App stores up to 16 byte arrays (max 4KB each) in Block Store
2. Data is encrypted locally with device credentials
3. On Android 9+ with screen lock, data is end-to-end encrypted (Google cannot read it)
4. When user sets up new device with same Google account, data is restored

### API Details

**Dependency:**
```kotlin
implementation 'com.google.android.gms:play-services-auth-blockstore:16.4.0'
```

**Storing a key:**
```kotlin
val client = Blockstore.getClient(context)

val storeRequest = StoreBytesData.Builder()
    .setBytes(videoKey)           // Up to 4KB
    .setKey("witness_key_$videoId")
    .setShouldBackupToCloud(true) // Enable cloud backup
    .build()

client.storeBytes(storeRequest)
    .addOnSuccessListener { /* Key stored */ }
    .addOnFailureListener { /* Handle error */ }
```

**Retrieving a key:**
```kotlin
val retrieveRequest = RetrieveBytesRequest.Builder()
    .setKeys(listOf("witness_key_$videoId"))
    .build()

client.retrieveBytes(retrieveRequest)
    .addOnSuccessListener { response ->
        val keyData = response.blockstoreDataMap["witness_key_$videoId"]
        val videoKey = keyData?.bytes
    }
```

### Security Properties

| Property | Value |
|----------|-------|
| Encryption at rest | Yes (device credentials) |
| End-to-end encryption | Yes (Android 9+ with screen lock) |
| Google can read | No (on E2E-encrypted devices) |
| Survives app reinstall | Yes |
| Survives device change | Yes (same Google account) |
| Requires user action | No (automatic) |

### Requirements & Limitations

- **Requires Google Play Services** — not available on de-Googled devices
- **Max 4KB per entry** — sufficient for 32-byte video keys
- **Max 16 entries** — NOT sufficient for many videos
- **Source device**: Android 6+ (API 23)
- **Target device**: Android 9+ (API 29) for restore
- **E2E encryption**: Requires screen lock (PIN/pattern/password)

### Verdict: NOT RECOMMENDED

The 16-entry limit is a dealbreaker. Witness users may record dozens or hundreds of videos. Block Store is designed for authentication tokens, not bulk key storage.

---

## Option 2: Google Drive (App-Specific Folder)

### Overview

Use Google Drive API to store encrypted key blobs in an app-specific folder. When user signs into Google on a new device, keys are restored.

### How It Works

1. Create an encrypted key bundle (all video keys wrapped with a recovery key)
2. Store the bundle in Drive's app-specific folder
3. The recovery key is derived from user's password + cloud salt
4. On new device: user enters password → derive recovery key → decrypt bundle

### API Details

**Dependency:**
```kotlin
implementation 'com.google.android.gms:play-services-drive:17.0.0'
// Or use REST API via Retrofit
```

**App-specific folder:**
```kotlin
// This folder is only accessible by your app
// User cannot see it in Drive UI (hidden by default)
val driveClient = Drive.getDriveResourceClient(context, googleSignInAccount)
val appFolder = driveClient.appFolder
```

**Storing keys:**
```kotlin
// Create a KeyBundle protobuf/JSON containing all video keys
data class KeyBundle(
    val version: Int,
    val salt: ByteArray,           // Random salt for Argon2
    val encryptedKeys: ByteArray,  // All video keys encrypted with recovery key
    val videoIds: List<String>     // Video IDs for each key (in order)
)

// Recovery key = Argon2id(password, cloudSalt)
// Encrypt bundle with recovery key using AES-256-GCM
```

### Security Properties

| Property | Value |
|----------|-------|
| Encryption at rest | Double (our AES-GCM + Drive encryption) |
| End-to-end encryption | Yes (user password required to decrypt) |
| Google can read | No (encrypted before upload) |
| Survives app reinstall | Yes |
| Survives device change | Yes (same Google account) |
| Requires user action | Yes (enter password on new device) |

### Requirements & Limitations

- **Requires Google account** — not everyone has/wants one
- **Requires OAuth consent** — adds friction
- **Password required** — must remember it for recovery
- **Storage limit**: 15 GB free (shared with Gmail, Photos)
- **No offline sync** — needs network for initial restore

### Key Design Decisions

1. **Single bundle vs. per-video files**: Single encrypted bundle is simpler and more efficient
2. **Password vs. device-bound key**: Password makes it recoverable but requires memory
3. **Automatic vs. manual backup**: Automatic preferred, triggered after each recording

### Verdict: GOOD OPTION

This is viable and gives users control. Main downside is requiring users to remember a password.

---

## Option 3: Manual Export/Import

### Overview

User explicitly exports an encrypted key file, stores it wherever they want (email, Dropbox, USB), and imports on new device.

### How It Works

1. User taps "Export Recovery Key" in settings
2. App generates encrypted key bundle (same as Option 2)
3. User saves file via share sheet (email, Drive, files app, etc.)
4. On new device: user taps "Import Recovery Key", selects file, enters password

### Security Properties

| Property | Value |
|----------|-------|
| Encryption at rest | Yes (our AES-GCM) |
| End-to-end encryption | Yes (user password) |
| Platform dependency | None |
| Survives app reinstall | Yes (if file is saved) |
| Survives device change | Yes |
| Requires user action | Yes (must export AND save file) |

### Requirements & Limitations

- **User responsibility** — if they don't export, no recovery
- **User education** — must understand importance
- **Password required** — for decryption
- **No automatic backup** — must remember to re-export after new recordings

### Verdict: COMPLEMENTARY OPTION

This should be available as a fallback but not the primary method. Users will forget.

---

## Option 4: iOS iCloud Keychain (Future Reference)

### Overview

iOS provides `kSecAttrSynchronizable` attribute to sync Keychain items across devices via iCloud.

### How It Works

1. When storing a key in Keychain, set `kSecAttrSynchronizable = true`
2. iOS automatically syncs to iCloud Keychain
3. On new device with same Apple ID, key is available

### Code Example (Swift)

```swift
let query: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrAccount as String: "witness_video_\(videoId)",
    kSecAttrService as String: "com.witness.app",
    kSecValueData as String: videoKey,
    kSecAttrSynchronizable as String: kCFBooleanTrue!,  // Enable sync
    kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock
]

SecItemAdd(query as CFDictionary, nil)
```

### Security Properties

| Property | Value |
|----------|-------|
| Encryption | Yes (iCloud Keychain E2E encryption) |
| Apple can read | No |
| Survives app reinstall | Yes |
| Survives device change | Yes (same Apple ID) |
| Requires user action | No (automatic) |

### Requirements & Limitations

- **iCloud Keychain must be enabled** — user setting
- **Same Apple ID required** — expected for device change
- **Apple-only** — no cross-platform recovery
- **No size limit documented** — but individual items should be small

### Important Caveat

Apple's documentation notes:
> "You should avoid synchronization for sensitive data such as encryption keys, which should remain on a single device."

However, this guidance is for enterprise/corporate scenarios. For consumer apps where the alternative is "lose all your data," syncing encrypted keys is the lesser evil.

### Verdict: RECOMMENDED FOR iOS

iCloud Keychain is the right solution for iOS. It's automatic, secure, and what users expect.

---

## Option 5: iCloud Drive (iOS)

### Overview

Similar to Google Drive option, but using iOS iCloud Drive for file storage.

### How It Works

1. Enable iCloud Documents capability in Xcode
2. Create an encrypted key bundle
3. Store in app's ubiquitous container
4. On new device: bundle syncs automatically, user enters password to decrypt

### Code Example (Swift)

```swift
// Get iCloud container URL
guard let containerURL = FileManager.default
    .url(forUbiquityContainerIdentifier: nil)?
    .appendingPathComponent("Documents") else {
    // iCloud not available
    return
}

// Create directory if needed
try? FileManager.default.createDirectory(
    at: containerURL,
    withIntermediateDirectories: true
)

// Write encrypted key bundle
let bundleURL = containerURL.appendingPathComponent("keys.witness")
try encryptedBundle.write(to: bundleURL)
```

### Verdict: ALTERNATIVE FOR iOS

Use iCloud Keychain as primary, iCloud Drive as fallback for users who disable Keychain sync.

---

## Option 6: 1Password / Bitwarden Integration

### Overview

Allow users to store their recovery key in their existing password manager.

### 1Password SDK

1Password released public SDKs (Go, Python, JavaScript) in April 2025 that allow programmatic item management. However:
- Requires 1Password subscription
- Requires Service Account setup
- Designed for server-side automation, not mobile apps
- No official mobile SDK

### Bitwarden

Bitwarden has a public API but:
- Requires self-hosted server or API access
- Not designed for mobile app integration
- SDK is internal/contributing only

### Verdict: NOT VIABLE

Neither password manager offers a consumer mobile SDK for storing app-specific secrets. Users could manually copy their recovery key into their password manager, but we can't automate this.

---

## Recommendation for Android Beta

### Primary: Google Drive App Folder

**Why:**
1. **Automatic** — no user action required after setup
2. **Familiar** — users understand Google account = their stuff
3. **No arbitrary limits** — can store unlimited keys
4. **E2E encrypted** — password-protected, Google cannot read
5. **Cross-device** — works when switching phones

### Secondary: Manual Export

**Why:**
1. **Fallback** — for users without Google accounts
2. **User control** — some users want to manage their own backups
3. **Platform-agnostic** — file can be moved anywhere

### User Flow

#### Initial Setup (First Launch)
1. "Protect your recordings" prompt
2. "Your videos are encrypted. To recover them on a new device, we need to set up a backup."
3. Two options:
   - "Back up to Google Drive" (recommended) — OAuth flow
   - "I'll manage my own backup" — skip to manual export later

#### Google Drive Flow
1. Google Sign-In (OAuth with Drive scope)
2. "Create a recovery password" — user enters strong password
3. We derive recovery key from password + random salt
4. Create encrypted key bundle, upload to app folder
5. Store salt locally (it's not secret)
6. After each recording: update bundle automatically

#### Recovery Flow (New Device)
1. User installs Witness, signs into Google
2. "Welcome back! We found your encrypted backup."
3. "Enter your recovery password"
4. Decrypt bundle, restore video keys
5. Videos become accessible

#### Manual Export Flow
1. Settings → "Export Recovery Key"
2. "Create a recovery password"
3. Generate encrypted file
4. Share sheet → user saves file
5. Clear prompt: "SAVE THIS FILE. Without it, you cannot recover your videos."

---

## Implementation Outline

### New Classes

```
app/src/main/java/com/witness/app/
├── recovery/
│   ├── RecoveryManager.kt           # Orchestrates backup/restore
│   ├── KeyBundle.kt                 # Data class for serialization
│   ├── RecoveryKeyDerivation.kt     # Argon2id for recovery password
│   ├── DriveBackupProvider.kt       # Google Drive implementation
│   └── FileExportProvider.kt        # Manual export implementation
```

### KeyBundle Format

```kotlin
@Serializable
data class KeyBundle(
    val version: Int = 1,
    val createdAt: Long,              // Unix timestamp
    val salt: ByteArray,              // 32 bytes, for Argon2
    val nonce: ByteArray,             // 12 bytes, for AES-GCM
    val encryptedPayload: ByteArray,  // Encrypted KeyPayload
    val payloadHash: ByteArray        // SHA-256 of plaintext payload (for verification)
)

@Serializable
data class KeyPayload(
    val videoKeys: Map<String, ByteArray>,    // videoId → video key
    val signingKeys: Map<String, ByteArray>,  // videoId → signing public key
    val deviceId: String                       // Original device identifier
)
```

### Integration Points

#### SecureKeyStorage.kt Changes

```kotlin
// Add callback for key changes
interface KeyStorageListener {
    fun onKeyStored(videoId: String)
    fun onKeyDeleted(videoId: String)
}

// RecoveryManager listens and triggers backup after changes
```

#### RecordingService.kt Changes

```kotlin
// After recording completes:
override fun onRecordingComplete(videoId: String) {
    // ... existing logic ...

    // Trigger background backup update
    RecoveryManager.scheduleBackupUpdate()
}
```

### Security Considerations

1. **Recovery password strength**: Enforce minimum 8 characters, encourage passphrase
2. **Argon2 parameters**: Same as master key (m=64MB, t=3, p=1)
3. **Salt storage**: Store salt in SharedPreferences (not sensitive, only used with password)
4. **Drive file visibility**: App folder is hidden from user's Drive UI
5. **Password attempt limiting**: Lock after 5 failed attempts, require email verification

### Error Handling

| Scenario | Handling |
|----------|----------|
| No Google account | Prompt for manual export |
| Drive quota full | Alert user, suggest cleanup |
| Network unavailable | Queue backup, retry with exponential backoff |
| Wrong password | Show attempt count, lock after 5 |
| Corrupted bundle | Fall back to manual export if available |
| Version mismatch | Migrations for older bundle versions |

---

## Migration Plan

### Phase 1: New Installs (Beta)
- All new users go through backup setup
- Keys backed up to Drive or exported

### Phase 2: Existing Users (Post-Beta)
- Prompt existing users to set up backup
- "We've added backup protection. Set it up now?"
- If they skip: remind on next app open, then weekly

### Phase 3: Deprecation
- After sufficient migration period, keys without backup get warning
- "This video's key is not backed up. If you lose this device, you'll lose access."

---

## iOS Implementation (Future)

### Primary: iCloud Keychain

```swift
class iCloudKeyStorage {
    func storeVideoKey(_ key: Data, for videoId: String) throws {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrAccount as String: videoId,
            kSecAttrService as String: "com.witness.videokeys",
            kSecValueData as String: key,
            kSecAttrSynchronizable as String: kCFBooleanTrue!,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock
        ]

        let status = SecItemAdd(query as CFDictionary, nil)
        guard status == errSecSuccess else {
            throw KeyStorageError.keychainError(status)
        }
    }
}
```

### Fallback: iCloud Drive

Same bundle approach as Android, using FileManager with ubiquitous container.

---

## Summary

| Option | Automatic | Cross-Device | No Google/Apple | Recommended |
|--------|-----------|--------------|-----------------|-------------|
| Block Store | Yes | Yes | No | No (16-entry limit) |
| Google Drive | Yes | Yes | No | **Yes (Android)** |
| Manual Export | No | Yes | Yes | Yes (fallback) |
| iCloud Keychain | Yes | Yes | No | **Yes (iOS)** |
| iCloud Drive | Yes | Yes | No | Yes (iOS fallback) |
| 1Password/Bitwarden | No | N/A | N/A | No (no SDK) |

**For Android Beta: Implement Google Drive + Manual Export**
**For iOS: Implement iCloud Keychain + iCloud Drive fallback**

---

## Sources

### Android
- [Android Keystore System](https://developer.android.com/privacy-and-security/keystore)
- [Block Store API](https://developers.google.com/identity/blockstore/android)
- [Auto Backup for Apps](https://developer.android.com/identity/data/autobackup)
- [Data Backup Overview](https://developer.android.com/identity/data/backup)
- [Security Recommendations for Backups](https://developer.android.com/privacy-and-security/risks/backup-best-practices)
- [Android Auto Backup + Keystore Encryption Issues](https://www.thecodeside.com/2020/09/14/android-auto-backup-keystore-encryption-broken-heart-love-story/)
- [Restore Credentials API (Uber case study)](https://android-developers.googleblog.com/2025/11/how-uber-is-reducing-manual-logins-by-4.html)

### iOS
- [kSecAttrSynchronizable](https://developer.apple.com/documentation/security/ksecattrsynchronizable)
- [Secure Keychain Syncing](https://support.apple.com/guide/security/secure-keychain-syncing-sec0a319b35f/web)
- [iCloud Drive with FileManager](https://nemecek.be/blog/6/saving-files-into-users-icloud-drive-using-filemanager)
- [KeychainSwift library](https://github.com/evgenyneu/keychain-swift)

### Password Managers
- [1Password SDKs](https://developer.1password.com/docs/sdks/)
- [Bitwarden APIs](https://bitwarden.com/help/bitwarden-apis/)
