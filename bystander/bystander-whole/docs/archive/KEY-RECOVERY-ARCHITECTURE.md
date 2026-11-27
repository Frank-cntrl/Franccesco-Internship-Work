# [SUPERSEDED] Key Recovery Architecture

**Status:** SUPERSEDED — See `docs/specs/architecture-overview.md` for the canonical architecture reference.
**See also:** `docs/specs/KEY-RECOVERY-DECISIONS.md` for historical decisions

**Date:** 2026-02-06
**Author:** Security Architecture Review
**Note:** This doc overengineered the solution. The final architecture is much simpler: one library key, shared with contacts, recovery = contact returns the key. See KEY-RECOVERY-DECISIONS.md.
**Input Docs:**
- `docs/specs/KEY-RECOVERY-MVP-SPEC.md`
- `docs/security/SECURITY.md`
- `docs/specs/LIBRARY-SHARING-IMPLEMENTATION.md`
- `docs/architecture/key-recovery-research.md`

---

## 1. Key Hierarchy

### 1.1 Current State (Pre-Library Sharing)

```
                    Android Keystore (Hardware-backed)
                              │
                    ┌─────────┴─────────┐
                    │                   │
            Keystore Master Key    Password-Derived Master Key
            (TEE/StrongBox)        (Argon2id, in-memory only)
                    │                   │
                    └─────────┬─────────┘
                              │
                    ┌─────────▼─────────┐
                    │   Video Keys      │
                    │ (256-bit random)  │
                    │ per recording     │
                    └─────────┬─────────┘
                              │
                              ▼
                    ┌─────────────────┐
                    │   Chunk Keys    │
                    │ (HKDF-derived)  │
                    │ per chunk       │
                    └─────────────────┘
```

**Problem:** Keys are device-bound. Loss of device = loss of all keys = loss of all evidence.

### 1.2 Target State (With Library Sharing + Recovery)

```
                           ┌──────────────────────────────────────┐
                           │         RECOVERY LAYER               │
                           │ ┌──────────────┐ ┌────────────────┐  │
                           │ │Google Backup │ │Trusted Contact │  │
                           │ │(Block Store) │ │(Library Share) │  │
                           │ └──────┬───────┘ └───────┬────────┘  │
                           │        │                 │           │
                           │        └────────┬────────┘           │
                           └─────────────────┼────────────────────┘
                                             │
                                             ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                            MASTER KEY (256-bit random)                      │
│                   Generated once at account creation                        │
│                   This IS the "Library Key" - same key, dual purpose        │
└──────────────────────────────────┬──────────────────────────────────────────┘
                                   │
           ┌───────────────────────┼───────────────────────┐
           │                       │                       │
           ▼                       ▼                       ▼
┌──────────────────┐    ┌──────────────────┐    ┌──────────────────┐
│  Device Keystore │    │  Password-Derived│    │  Shared with     │
│  (wrapped copy)  │    │  (session wrap)  │    │  Trusted Contacts│
│                  │    │                  │    │  (via share link)│
│  For offline     │    │  For session     │    │  For recovery    │
│  access          │    │  authentication  │    │  + sharing       │
└──────────────────┘    └──────────────────┘    └──────────────────┘
                                   │
                                   │
                                   ▼
                    ┌──────────────────────────────┐
                    │       VIDEO KEYS             │
                    │   (256-bit random per video) │
                    │   Wrapped with Master Key    │
                    │   Stored server-side in      │
                    │   `wrapped_library_key`      │
                    └──────────────────────────────┘
                                   │
                                   ▼
                    ┌──────────────────────────────┐
                    │       CHUNK KEYS             │
                    │   (HKDF from video key)      │
                    └──────────────────────────────┘
```

### 1.3 Key Decision: Master Key = Library Key

**Recommendation: YES, they should be the same key.**

**Rationale:**

| Factor | Separate Keys | Same Key (Recommended) |
|--------|---------------|------------------------|
| Key Management | Complex: 2 keys to sync/recover | Simple: 1 key to sync/recover |
| Recovery | Must recover both keys | Recover once, access everything |
| Library Sharing | Contact gets library key only | Contact gets everything (by design) |
| Threat Model | Marginal isolation benefit | Matches spec: "contacts can help recover" |
| Implementation | More code, more bugs | Reuse existing library key flow |

**The spec explicitly states:** "Library sharing MUST serve dual purpose: sharing AND recovery."

If contacts can help with recovery, they inherently have access to all videos. Making the library key a separate key from the master key only adds complexity without security benefit.

**However, there's a nuance:** The current codebase has two different "master key" concepts:

1. **Keystore Master Key** (`witness_master_key` alias) - Hardware-backed, non-exportable, used to wrap video keys locally
2. **Password-Derived Master Key** (Argon2id) - Derived from password, in-memory only, for session authentication

**Neither of these is the Library Key.** The library key is a NEW 256-bit random key that:
- Wraps video keys (server-side, in `wrapped_library_key`)
- Is shared with trusted contacts (encrypted with share secret)
- Is backed up via Google Backup/iCloud

**Updated hierarchy:**

```
┌───────────────────────────────────────────────────────────────────────────┐
│                    LIBRARY KEY (Master Key for Recovery)                  │
│                    256-bit random, generated at account creation          │
│                    Stored in: Device Keystore (wrapped), Google Backup    │
└──────────────────────────────────┬────────────────────────────────────────┘
                                   │
                                   │ wraps
                                   ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                              VIDEO KEYS                                   │
│                    One per recording, 256-bit random                      │
│                    Stored server-side as `wrapped_library_key`            │
└──────────────────────────────────┬────────────────────────────────────────┘
                                   │
                                   │ HKDF
                                   ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                              CHUNK KEYS                                   │
│                    Per-chunk, derived from video key + chunk index        │
└───────────────────────────────────────────────────────────────────────────┘


LOCAL STORAGE (Device):
┌─────────────────────────────────────────────────────────────────────────┐
│  Android Keystore (TEE/StrongBox)                                       │
│  ├── witness_master_key (AES-256, non-exportable)                       │
│  │   └── Used to wrap library_key for local storage                     │
│  │                                                                      │
│  Encrypted SharedPreferences:                                           │
│  ├── library_key: Keystore-wrapped, Base64                              │
│  ├── vk_{videoId}: Library-key-wrapped video key                        │
│  └── session_master_key: Keystore-wrapped password-derived key          │
└─────────────────────────────────────────────────────────────────────────┘

SERVER STORAGE:
┌─────────────────────────────────────────────────────────────────────────┐
│  videos table:                                                          │
│  ├── wrapped_library_key: Video key wrapped with library key            │
│                                                                         │
│  shares table:                                                          │
│  ├── encrypted_blob: Library key wrapped with share secret              │
│                                                                         │
│  account_manifests table:                                               │
│  └── encrypted_manifest: Optional metadata, library-key-encrypted       │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Platform Key Sync

### 2.1 Android: Google Backup Options

Android offers two relevant APIs for key backup:

#### Option A: Block Store API (RECOMMENDED for small keys)

**What it is:** End-to-end encrypted credential storage tied to Google account.

**API:**
```kotlin
// Store library key
val client = Blockstore.getClient(context)
val storeRequest = StoreBytesData.Builder()
    .setBytes(libraryKey)                    // 32 bytes
    .setKey("witness_library_key")
    .setShouldBackupToCloud(true)
    .build()
client.storeBytes(storeRequest)

// Retrieve on new device
val retrieveRequest = RetrieveBytesRequest.Builder()
    .setKeys(listOf("witness_library_key"))
    .build()
client.retrieveBytes(retrieveRequest)
    .addOnSuccessListener { response ->
        val libraryKey = response.blockstoreDataMap["witness_library_key"]?.bytes
    }
```

**Security Properties:**
- E2E encrypted with device credentials on Android 9+ with screen lock
- Google cannot read the key content
- Syncs automatically when user sets up new device with same Google account

**Limitations:**
- Max 16 entries (sufficient for single library key)
- Max 4KB per entry (sufficient for 32-byte key)
- Requires Google Play Services
- Not available on de-Googled devices

**What happens if user signs out of Google:**
- Block Store data persists locally
- Will not sync to new devices until re-signed in
- Existing device continues to work

#### Option B: Auto Backup (NOT recommended for keys)

Google's Auto Backup backs up SharedPreferences, but:
- Not E2E encrypted by default
- Google can access backup data
- Violates security model

**Do not use for key material.**

### 2.2 Recommended Sync Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           KEY SYNC FLOW                                     │
└─────────────────────────────────────────────────────────────────────────────┘

ACCOUNT CREATION (First Device):

    1. Generate library_key (256-bit random)
                │
                ▼
    2. Store in Android Keystore
       (wrapped with witness_master_key)
                │
                ▼
    3. Store in Block Store
       (E2E encrypted, syncs to cloud)
                │
                ▼
    4. Upload initial manifest to server
       (encrypted with library_key)


NEW DEVICE SETUP (Same Google Account):

    1. User signs into Google during device setup
                │
                ▼
    2. User installs Witness, creates account/logs in
                │
                ▼
    3. App calls Block Store retrieve
                │
        ┌───────┴───────────┐
        │                   │
        ▼                   ▼
    Key found           Key not found
        │                   │
        ▼                   ▼
    4a. Import to       4b. Show recovery
        Keystore            options:
                            - Social recovery
                            - Fresh start (new key)


GOOGLE ACCOUNT CHANGE:

    Scenario: User signs out of Google or changes account

    ┌──────────────────────────────────────────────┐
    │ Local Keystore key still works               │
    │ Block Store data becomes inaccessible        │
    │ (belongs to old account)                     │
    │                                              │
    │ Mitigation:                                  │
    │ - Warn user before Google sign-out           │
    │ - Prompt to set up trusted contacts first    │
    │ - Re-backup to new account after change      │
    └──────────────────────────────────────────────┘
```

### 2.3 iOS: iCloud Keychain (Future)

```swift
// Store with sync enabled
let query: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrAccount as String: "witness_library_key",
    kSecAttrService as String: "com.witness.app",
    kSecValueData as String: libraryKey,
    kSecAttrSynchronizable as String: kCFBooleanTrue!,
    kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock
]
SecItemAdd(query as CFDictionary, nil)
```

**Security:** iCloud Keychain is E2E encrypted. Apple cannot access.

---

## 3. Recovery Flows

### 3.1 Flow A: Automatic (New Device, Same Account)

```
┌──────────────────────────────────────────────────────────────────────────┐
│                    AUTOMATIC RECOVERY SEQUENCE                           │
└──────────────────────────────────────────────────────────────────────────┘

USER                    NEW DEVICE                GOOGLE CLOUD              SERVER
  │                         │                          │                      │
  │  1. Set up new phone    │                          │                      │
  │  Sign into Google       │                          │                      │
  │─────────────────────────>                          │                      │
  │                         │                          │                      │
  │  2. Install Witness     │                          │                      │
  │─────────────────────────>                          │                      │
  │                         │                          │                      │
  │  3. Log in / Sign up    │                          │                      │
  │─────────────────────────>                          │                      │
  │                         │                          │                      │
  │                         │  4. Check Block Store    │                      │
  │                         │─────────────────────────>│                      │
  │                         │                          │                      │
  │                         │  5. Return library_key   │                      │
  │                         │<─────────────────────────│                      │
  │                         │                          │                      │
  │                         │  6. Import to Keystore   │                      │
  │                         │  (wrap with local key)   │                      │
  │                         │                          │                      │
  │                         │  7. Fetch video list     │                      │
  │                         │─────────────────────────────────────────────────>│
  │                         │                          │                      │
  │                         │  8. Videos + wrapped_library_key                │
  │                         │<─────────────────────────────────────────────────│
  │                         │                          │                      │
  │                         │  9. Unwrap video keys    │                      │
  │                         │  with library_key        │                      │
  │                         │                          │                      │
  │  10. Videos accessible! │                          │                      │
  │<─────────────────────────                          │                      │
  │                         │                          │                      │

TOTAL USER EFFORT: Sign into Google + Log into Witness
KEYS RECOVERED: Library key + all video keys (via wrapped_library_key on server)
```

### 3.2 Flow B: Social Recovery (Trusted Contact)

```
┌──────────────────────────────────────────────────────────────────────────┐
│                    SOCIAL RECOVERY SEQUENCE                              │
└──────────────────────────────────────────────────────────────────────────┘

USER                    NEW DEVICE                CONTACT                 SERVER
  │                         │                         │                      │
  │  0. [PREREQUISITE]      │                         │                      │
  │  User previously shared │                         │                      │
  │  library with contact   │                         │                      │
  │                         │                         │                      │
  │  1. User loses all devices, contacts trusted contact                     │
  │  (phone call, in person, borrowed device, etc.)   │                      │
  │─────────────────────────────────────────────────>│                      │
  │                         │                         │                      │
  │                         │  2. Contact opens       │                      │
  │                         │     Witness app         │                      │
  │                         │                         │                      │
  │                         │  3. Contact taps        │                      │
  │                         │     "Help [User] recover"                      │
  │                         │                         │                      │
  │                         │  4. App generates new   │                      │
  │                         │     share link          │                      │
  │                         │                         │                      │
  │                         │  5. Contact sends link  │                      │
  │                         │     to user             │                      │
  │<─────────────────────────────────────────────────│                      │
  │                         │                         │                      │
  │  6. User gets new device│                         │                      │
  │  Installs Witness       │                         │                      │
  │─────────────────────────>                         │                      │
  │                         │                         │                      │
  │  7. User opens share link                         │                      │
  │─────────────────────────>                         │                      │
  │                         │                         │                      │
  │                         │  8. Fetch encrypted_blob│                      │
  │                         │─────────────────────────────────────────────────>│
  │                         │                          │                     │
  │                         │  9. blob (contains library_key encrypted       │
  │                         │      with share_secret from URL)               │
  │                         │<─────────────────────────────────────────────────│
  │                         │                         │                      │
  │                         │  10. Decrypt library_key│                      │
  │                         │  with share_secret      │                      │
  │                         │                         │                      │
  │                         │  11. Create new         │                      │
  │                         │  account/login          │                      │
  │                         │                         │                      │
  │                         │  12. Import library_key │                      │
  │                         │  to Keystore            │                      │
  │                         │                         │                      │
  │                         │  13. Backup to Block    │                      │
  │                         │  Store (new account)    │                      │
  │                         │                         │                      │
  │                         │  14. Fetch videos       │                      │
  │                         │─────────────────────────────────────────────────>│
  │                         │                          │                     │
  │  15. Full access restored                         │                      │
  │<─────────────────────────                         │                      │
  │                         │                         │                      │

CRITICAL: The share link contains the share_secret in the URL fragment.
          User must receive this link through any channel: SMS, email,
          messaging app, written on paper, spoken over phone, etc.

SECURITY: Share_secret never hits server. Encrypted_blob is useless
          without it. Server learns nothing about library_key.
```

### 3.3 Identity Verification on New Device

**Question:** How does user prove identity on new device?

**Answer:** They don't need to prove identity to Witness. They prove identity to Google (via Google account) or to their trusted contact (out of band).

```
AUTOMATIC RECOVERY:
- User authenticates to Google (password, 2FA, etc.)
- Google unlocks Block Store
- Witness trusts Google's identity assertion

SOCIAL RECOVERY:
- User authenticates to trusted contact (voice recognition,
  shared secrets, in-person, etc.)
- Contact sends share link
- Possession of share_secret IS the authentication
- (Similar to password reset links)

SERVER'S ROLE:
- Server does NOT verify identity for recovery
- Server only stores encrypted blobs
- Server cannot distinguish legitimate recovery from attacker
  with stolen share link
- This is BY DESIGN: server cannot be compelled to deny recovery
```

---

## 4. Web Viewer Integration

### 4.1 Current Web Viewer Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         WEB VIEWER CONTEXT                                  │
└─────────────────────────────────────────────────────────────────────────────┘

Browser has NO:
- Keystore (hardware security)
- Secure Enclave
- Persistent secure storage

Browser HAS:
- WebCrypto API (crypto.subtle)
- Memory (cleared on tab close)
- LocalStorage (NOT secure, clearable)
- IndexedDB (NOT secure, clearable)
- Session cookies
```

### 4.2 Web Viewer Key Handling

**Two scenarios for web viewer:**

#### Scenario A: User views own videos on web

```
USER                    BROWSER                   SERVER
  │                         │                        │
  │  1. Log in on web       │                        │
  │─────────────────────────>                        │
  │                         │                        │
  │                         │  2. Authenticate       │
  │                         │─────────────────────────>
  │                         │                        │
  │  3. Enter password      │                        │
  │─────────────────────────>                        │
  │                         │                        │
  │                         │  4. Derive master key  │
  │                         │  in-memory (Argon2)    │
  │                         │                        │
  │                         │  5. Fetch videos       │
  │                         │─────────────────────────>
  │                         │                        │
  │                         │  6. wrapped_library_key│
  │                         │<─────────────────────────
  │                         │                        │
  │  [WEB CANNOT UNWRAP]    │                        │
  │  Web has master key but │                        │
  │  NOT library key        │                        │
  │                         │                        │

PROBLEM: Web viewer has password-derived master key, but library key
         is NOT derived from password. It's a separate random key.
```

**Solution: Upload library key (wrapped) to server**

```
MOBILE APP SETUP:
1. Generate library_key
2. Wrap library_key with password-derived master key
3. Upload wrapped_library_key_for_web to server

WEB LOGIN:
1. User enters password
2. Derive master key (Argon2)
3. Fetch wrapped_library_key_for_web from server
4. Unwrap to get library_key (in memory only)
5. Can now unwrap video keys
```

**Security consideration:**

```
┌──────────────────────────────────────────────────────────────────────────┐
│ SERVER STORES: wrapped_library_key_for_web                               │
│                = AES-GCM(library_key, password_derived_master_key)       │
│                                                                          │
│ This IS brute-forceable if server is compromised.                        │
│ Attacker with wrapped blob can try passwords offline.                    │
│                                                                          │
│ MITIGATION:                                                              │
│ - Argon2id with high memory (19MB) makes each guess expensive            │
│ - Rate limiting on login attempts                                        │
│ - User education: use strong password                                    │
│ - Optional: HSM rate-limiting on wrapped key retrieval (future)          │
│                                                                          │
│ SPEC ACCEPTS THIS:                                                       │
│ "Opt-in weak backup (future, not MVP)" - web access is similar risk      │
│                                                                          │
│ RECOMMENDATION:                                                          │
│ - Add web access as optional feature                                     │
│ - Warn: "Web access slightly reduces security vs mobile-only"            │
│ - High-risk users can disable web access                                 │
└──────────────────────────────────────────────────────────────────────────┘
```

#### Scenario B: Shared viewer (trusted contact views on web)

```
CONTACT                 BROWSER                   SERVER
  │                         │                        │
  │  1. Open share link     │                        │
  │  https://witness.video  │                        │
  │  /share/{token}         │                        │
  │  #{share_secret}        │                        │
  │─────────────────────────>                        │
  │                         │                        │
  │                         │  2. Extract token      │
  │                         │  from path             │
  │                         │                        │
  │                         │  3. Extract secret     │
  │                         │  from fragment (never  │
  │                         │  sent to server)       │
  │                         │                        │
  │                         │  4. Fetch encrypted_blob
  │                         │─────────────────────────>
  │                         │                        │
  │                         │  5. encrypted_blob     │
  │                         │<─────────────────────────
  │                         │                        │
  │                         │  6. Decrypt with       │
  │                         │  share_secret          │
  │                         │  (WebCrypto API)       │
  │                         │                        │
  │                         │  7. Now has library_key│
  │                         │  in memory             │
  │                         │                        │
  │                         │  8. Fetch video list   │
  │                         │─────────────────────────>
  │                         │                        │
  │                         │  9. wrapped_library_key│
  │                         │  per video             │
  │                         │<─────────────────────────
  │                         │                        │
  │                         │  10. Unwrap video keys │
  │                         │  11. Fetch chunks      │
  │                         │  12. Decrypt & play    │
  │                         │                        │
  │  13. Watch video        │                        │
  │<─────────────────────────                        │
  │                         │                        │

SECURITY:
- library_key exists only in browser memory
- Cleared on tab close
- Never persisted (no localStorage, no IndexedDB)
- Never sent to server
```

### 4.3 Web Viewer Recovery Capability

**Should web viewer have recovery capability?**

**NO.** Web viewer should be read-only.

**Rationale:**
- Recovery requires storing library key
- Browser has no secure storage
- Any persistence = attackable
- Share link already provides access
- No need for web to generate new shares

**Web viewer capabilities:**
```
CAN:
- View videos (with share link or logged in)
- Download decrypted video (optional, user choice)

CANNOT:
- Generate share links
- Store keys persistently
- Record new videos
- Manage trusted contacts
```

---

## 5. Edge Cases

### 5.1 Revocation

| Edge Case | What Happens | User Impact |
|-----------|--------------|-------------|
| **User revokes trusted contact** | Server marks share as `revoked=1`. Contact's API requests fail. | Contact loses future access. **BUT** contact may have cached library_key or downloaded videos. Cannot be revoked cryptographically. |
| **Revoked contact tries social recovery** | Their share link still "works" for 7 days until expiry. After that, useless. | User should create new library key if contact is compromised. |
| **User wants to revoke ALL access** | Generate new library_key. Re-wrap all video keys. Old library_key becomes useless. | Major operation. All contacts lose access. All devices need re-sync. |

**Key rotation recommendation:**

```
FULL KEY ROTATION (RARE):

When: Contact compromise, device theft with memory extraction, etc.

Steps:
1. Generate new library_key
2. For each video:
   a. Unwrap video_key with old library_key
   b. Re-wrap video_key with new library_key
   c. Update wrapped_library_key on server
3. Delete old library_key from all storage
4. Revoke all existing shares
5. Re-share with trusted contacts using new library_key
6. Update Block Store backup

Cost: O(n) where n = number of videos
Risk: If interrupted, some videos may become inaccessible
Mitigation: Transactional update, rollback on failure
```

### 5.2 Google Account Changes

| Scenario | Impact | Mitigation |
|----------|--------|------------|
| **User signs out of Google** | Block Store inaccessible. Local Keystore still works. | Warn before sign-out. Prompt for trusted contact setup. |
| **User switches Google accounts** | New Block Store is empty. Old backup orphaned. | Prompt to export/backup before switch. Re-backup to new account. |
| **Google account hacked** | Attacker could get library_key from Block Store on new device. | Attacker still needs Witness password. Block Store alone isn't enough. |
| **Google account recovery (forgot password)** | User regains access to Block Store. | Works as designed. |
| **Google account deleted** | Block Store permanently lost. | Warn dramatically. Require trusted contacts. |

### 5.3 Multiple Trusted Contacts

| Scenario | Behavior |
|----------|----------|
| **2 contacts, overlapping access** | Both have library_key. Both can view all videos. Both can help with recovery. No conflict. |
| **User revokes one contact** | Other contact still has access. Revoked contact keeps local copy until it expires. |
| **Both contacts try to help recovery simultaneously** | Both share links work. User can use either. Second claim just succeeds redundantly. |
| **Contacts in different jurisdictions** | By design! Recommended setup. US + EU + APAC provides maximum resilience. |
| **Contact loses their device** | They lose their copy of library_key. But user can create new share link. |
| **Contact shares the share link with attacker** | Attacker gets library_key. Can view all videos. Cannot be revoked cryptographically. User must rotate library_key. |

### 5.4 Timing and Expiry

| Scenario | Handling |
|----------|----------|
| **Share link expires before claim** | 7-day default. User can ask contact for new link. |
| **User loses device during share claim** | Claim is atomic. Either succeeds fully or not at all. |
| **Contact generates link, user takes weeks** | Link expires. Contact generates new one. No limit on regeneration. |
| **Network failure during recovery** | Retry. State is idempotent. |

---

## 6. Component Diagram

```
┌─────────────────────────────────────────────────────────────────────────────────────────┐
│                                    WITNESS SYSTEM                                       │
└─────────────────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────────────────┐
│                                   ANDROID APP                                           │
│  ┌─────────────────┐   ┌─────────────────┐   ┌─────────────────┐   ┌───────────────┐   │
│  │ SecureKeyStorage│   │ MasterKeyManager│   │ LibraryKeyMgr   │   │ BlockStore    │   │
│  │                 │   │                 │   │                 │   │ Client        │   │
│  │ - storeVideoKey │   │ - deriveMasterKey   │ - ensureLibraryKey   │               │   │
│  │ - loadVideoKey  │   │ - wrapKey       │   │ - shareLibrary  │   │ - backup      │   │
│  │                 │   │ - unwrapKey     │   │ - importShared  │   │ - restore     │   │
│  └────────┬────────┘   └────────┬────────┘   └────────┬────────┘   └───────┬───────┘   │
│           │                     │                     │                     │           │
│           └─────────────────────┴──────────┬──────────┴─────────────────────┘           │
│                                            │                                            │
│  ┌─────────────────────────────────────────┴──────────────────────────────────────────┐ │
│  │                            Android Keystore (TEE/StrongBox)                        │ │
│  │  ┌─────────────────────────┐                                                       │ │
│  │  │ witness_master_key      │ ← Hardware-backed, non-exportable                     │ │
│  │  │ (wraps library_key      │                                                       │ │
│  │  │  for local storage)     │                                                       │ │
│  │  └─────────────────────────┘                                                       │ │
│  └────────────────────────────────────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────┬────────────────────────────────────────────┘
                                             │
                                             │ HTTPS
                                             ▼
┌─────────────────────────────────────────────────────────────────────────────────────────┐
│                                   CLOUDFLARE WORKERS                                    │
│                                                                                         │
│  ┌──────────────────┐   ┌──────────────────┐   ┌──────────────────┐                     │
│  │ /api/auth/*      │   │ /api/videos/*    │   │ /api/library-    │                     │
│  │                  │   │                  │   │     shares/*     │                     │
│  │ - login          │   │ - upload         │   │                  │                     │
│  │ - register       │   │ - complete       │   │ - create (POST)  │                     │
│  │ - verify         │   │ - list           │   │ - get (GET)      │                     │
│  └────────┬─────────┘   └────────┬─────────┘   │ - claim (POST)   │                     │
│           │                      │             │ - revoke (DELETE)│                     │
│           │                      │             └────────┬─────────┘                     │
│           │                      │                      │                               │
│           └──────────────────────┴──────────┬───────────┘                               │
│                                             │                                           │
│  ┌──────────────────────────────────────────┴───────────────────────────────────────┐   │
│  │                                   D1 DATABASE                                    │   │
│  │                                                                                  │   │
│  │  ┌────────────┐  ┌────────────────┐  ┌──────────────────┐  ┌──────────────────┐  │   │
│  │  │   users    │  │     videos     │  │      shares      │  │ account_manifests│  │   │
│  │  │            │  │                │  │                  │  │                  │  │   │
│  │  │ id         │  │ id             │  │ id               │  │ user_id          │  │   │
│  │  │ email      │  │ user_id        │  │ token            │  │ encrypted_       │  │   │
│  │  │ pass_hash  │  │ client_id      │  │ owner_id         │  │   manifest       │  │   │
│  │  │ salt       │  │ wrapped_       │  │ encrypted_blob   │  └──────────────────┘  │   │
│  │  │ has_       │  │   library_key  │  │ claimed          │                        │   │
│  │  │   library_ │  │                │  │ revoked          │                        │   │
│  │  │   key      │  │                │  │ credential_hash  │                        │   │
│  │  └────────────┘  └────────────────┘  └──────────────────┘                        │   │
│  └──────────────────────────────────────────────────────────────────────────────────┘   │
│                                                                                         │
│  ┌──────────────────────────────────────────────────────────────────────────────────┐   │
│  │                                   R2 STORAGE                                     │   │
│  │                                                                                  │   │
│  │  chunks/{user_id}/{video_id}/{chunk_index}.enc                                   │   │
│  │  (Encrypted video chunks - E2E, server cannot decrypt)                           │   │
│  └──────────────────────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────────────────┘
                                             │
                                             │
          ┌──────────────────────────────────┴──────────────────────────────────┐
          │                                                                     │
          ▼                                                                     ▼
┌─────────────────────────────────────────┐       ┌─────────────────────────────────────────┐
│            GOOGLE CLOUD                 │       │              WEB VIEWER                 │
│                                         │       │                                         │
│  ┌───────────────────────────────────┐  │       │  ┌───────────────────────────────────┐  │
│  │         Block Store API           │  │       │  │         Browser (JS/WASM)         │  │
│  │                                   │  │       │  │                                   │  │
│  │  witness_library_key (32 bytes)   │  │       │  │  - Fetch share via token          │  │
│  │  E2E encrypted with device creds  │  │       │  │  - Decrypt with share_secret      │  │
│  │                                   │  │       │  │  - library_key in memory only     │  │
│  │  Syncs to new devices with same   │  │       │  │  - Unwrap video keys              │  │
│  │  Google account                   │  │       │  │  - Decrypt + play chunks          │  │
│  └───────────────────────────────────┘  │       │  │                                   │  │
│                                         │       │  │  NO persistent storage            │  │
│                                         │       │  │  NO share generation              │  │
└─────────────────────────────────────────┘       │  │  Read-only                        │  │
                                                  │  └───────────────────────────────────┘  │
                                                  └─────────────────────────────────────────┘


                    ┌─────────────────────────────────────────────────────────┐
                    │                   TRUSTED CONTACT                       │
                    │                   (Another Witness User)                │
                    │                                                         │
                    │  Has:                                                   │
                    │  - Their own library_key                                │
                    │  - A COPY of user's library_key (from share claim)      │
                    │                                                         │
                    │  Can:                                                   │
                    │  - View user's shared videos                            │
                    │  - Generate new share link (for user's recovery)        │
                    │                                                         │
                    │  Cannot:                                                │
                    │  - Modify user's videos                                 │
                    │  - Access user's account                                │
                    │  - Revoke other contacts                                │
                    └─────────────────────────────────────────────────────────┘
```

---

## 7. Open Questions / Recommendations

### 7.1 Resolved Questions

| Question | Resolution |
|----------|------------|
| Should master key BE library key? | YES - same key, called "library_key". Simplifies recovery. |
| How does Google Backup work? | Block Store API with E2E encryption. Max 16 entries, 4KB each. Sufficient for 32-byte library key. |
| What if user signs out of Google? | Local Keystore still works. Block Store unavailable until re-signed in. Warn user before sign-out. |
| What's stored where? | See Section 6 diagram. library_key in Keystore + Block Store. Video keys on server (wrapped). |
| How does user prove identity? | To Google (account auth) or trusted contact (out of band). Server doesn't verify identity for recovery. |
| Should web viewer have recovery? | NO. Read-only. No persistent storage. |
| What about revocation? | Server-side API block. Cryptographic revocation requires library key rotation. |

### 7.2 Recommendations

1. **Implement Block Store backup in Phase 8 (Registration)**
   - Call `storeBytes()` immediately after generating library_key
   - Include in account setup flow
   - Test sync by simulating new device

2. **Add "wrapped_library_key_for_web" column**
   - Allow web login without mobile device
   - Wrapped with password-derived key
   - Optional feature, disabled by default for high-risk users

3. **Implement library key rotation**
   - Rare operation, but needed for contact compromise
   - Batch re-wrap video keys
   - Transactional with rollback

4. **User education prompts**
   - "Add a trusted contact in a different country"
   - "Your evidence is only as safe as your recovery options"
   - Onboarding wizard for security setup

5. **Monitoring and alerting**
   - Track Block Store backup success rate
   - Alert on failed recoveries
   - Metrics on share creation/claim rates

### 7.3 Security Trade-offs Accepted

| Trade-off | Risk | Mitigation | Spec Reference |
|-----------|------|------------|----------------|
| Web access adds brute-force vector | Password-wrapped library_key on server | Argon2id + rate limiting + optional disable | D4: "Opt-in weak backup" |
| Trusted contacts have full access | Contact compromise = full video access | User education, jurisdiction diversity | R3, D2 |
| Block Store requires Google | De-Googled devices can't auto-recover | Social recovery fallback | R2 notes GMS requirement |
| Revocation is soft, not cryptographic | Revoked contact keeps cached key | Key rotation option for paranoid users | Edge case table |

### 7.4 Future Work (Not MVP)

1. **iOS implementation** - iCloud Keychain sync
2. **HSM rate limiting** - Hardware-bound decryption limits
3. **Paper recovery codes** - For users who want physical backup
4. **Shamir secret sharing** - 2-of-3 trusted contacts required
5. **Time-locked recovery** - Delay recovery by N days to allow account owner to intervene

---

## 8. Implementation Checklist

### Phase 1: Core Library Key
- [ ] Add `library_key` storage to SecureKeyStorage
- [ ] Add `ensureLibraryKey()` method
- [ ] Add `wrapped_library_key` column to videos table
- [ ] Update recording pipeline to wrap video keys with library_key

### Phase 2: Block Store Integration
- [ ] Add Block Store dependency
- [ ] Implement backup on library_key generation
- [ ] Implement restore on app first launch
- [ ] Handle Block Store unavailable (GMS missing)

### Phase 3: Recovery Flows
- [ ] Implement "Help user recover" in trusted contacts UI
- [ ] Generate recovery share link
- [ ] Claim flow that imports library_key
- [ ] Re-backup to Block Store after social recovery

### Phase 4: Web Viewer (Optional)
- [ ] Add `wrapped_library_key_for_web` column
- [ ] Web login derives master key, fetches wrapped library key
- [ ] Web viewer decrypts and plays videos
- [ ] Security warning for enabling web access

### Phase 5: Testing
- [ ] Unit tests for all crypto operations
- [ ] Integration tests for Block Store sync
- [ ] E2E test for social recovery flow
- [ ] Manual test: new device setup

---

*Document version: 1.0*
*Last updated: 2026-02-06*
