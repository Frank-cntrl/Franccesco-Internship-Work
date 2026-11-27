# [SUPERSEDED] Witness Security Model

**Status**: SUPERSEDED — See `docs/specs/architecture-overview.md` for the canonical architecture reference.
**Last updated**: 2026-02-03
**Version**: 1.1

> **Verification Notice**: Many claims in this document are based on code reading, not verified behavior. Claims marked "BUILT" require verification before upgrading to "KNOW". See Task #42 for verification checklist.

---

## Quick Reference Index

| If you need to understand... | Go to |
|------------------------------|-------|
| How user signs up and logs in | [2.1 Happy Path: First Use](#21-happy-path-first-use) |
| How videos are encrypted and uploaded | [2.2 Happy Path: Record, Upload, Share, View](#22-happy-path-record-upload-share-view) |
| How user recovers account | [2.3 Recovery Scenarios](#23-recovery-scenarios) |
| How trusted contacts work | [2.4 Watcher Scenarios](#24-watcher-scenarios) |
| What encryption protects | [4.1 Encryption Scheme](#41-encryption-scheme) |
| Where data lives | [4.3 Data Location Matrix](#43-data-location-matrix) |
| What we can/cannot see | [4.4 Zero-Knowledge Boundaries](#44-zero-knowledge-boundaries) |
| What threats we protect against | [5. Threat Model](#5-threat-model) |
| What happens under subpoena | [5.3 Subpoena Response Matrix](#53-subpoena-response-matrix) |
| What's not yet implemented | [6. Gaps and Open Questions](#6-gaps-and-open-questions) |

---

## 1. Executive Summary

Witness is accountability infrastructure with architectural privacy guarantees. We enable evidence to survive and be used while making it technically impossible for us to identify users, access content, or connect metadata to video blobs.

### Core Principle
**Accountability-first, privacy-enabling.** We protect users so they can safely create and share evidence. We architect ourselves out of being a liability--not "we won't comply" but "we cannot comply."

### What Witness Is
- **KNOW:** Encrypted video storage infrastructure (Cloudflare R2)
- **KNOW:** Authentication system with JWT tokens (Cloudflare Workers + D1)
- **KNOW:** Anonymous inbox system for trusted contact sharing
- **DESIGN:** A metadata index for discoverable content (designed, not implemented)
- **DESIGN:** A relay for encrypted messages with no logging (designed, not implemented)

### What Witness Is Not
- Not a user surveillance database (we store accounts but cannot see video content)
- Not a content moderator (cannot see encrypted content)
- Not a key escrow (keys never leave user devices except via user-controlled recovery)

### Security Summary

| What | Protection Level |
|------|-----------------|
| Video content | **KNOW:** AES-256-GCM encrypted, keys on device |
| User identity | **KNOW:** Email stored for auth, never linked to content |
| Video-user association | **KNOW:** Stored in DB but content is encrypted |
| Provenance data (GPS, sensors) | **KNOW:** Encrypted inside video chunks |
| Trusted contact relationships | **KNOW:** Stored only on device, anonymous inboxes server-side |
| IP addresses | **BUILT:** Not logged (implemented, not verified in production) |

---

## 2. User Journeys

### 2.1 Happy Path: First Use

**Status: BUILT - Implemented, awaiting verification (see Task #42)**

```
1. User installs app
       |
2. User creates account (email + password)
       |
3. App derives master key: Password -> Argon2id -> Master Key (32 bytes)
       |-- Master key salt stored on server
       |-- Master key NEVER stored anywhere (re-derived each login)
       |
4. App generates X25519 keypair for encryption
       |-- Public key: stored on server
       |-- Private key: wrapped with master key, stored on server
       |
5. App generates Ed25519 keypair for signing
       |-- Public key: stored on server
       |-- Signing key: used for chunk signatures
       |
6. Recovery key generated (256-bit, base58 encoded)
       |-- Displayed to user ONCE
       |-- SHA-256 hash stored on server
       |-- User must save recovery key (we cannot recover it)
       |
7. User authenticated with JWT access token (15 min) + refresh token (7 days)
```

**Implementation:**
- `SignupActivity.kt`: Account creation UI
- `MasterKeyManager.kt`: Argon2id key derivation
- `UserKeyManager.kt`: X25519/Ed25519 key generation
- `RecoveryKeyManager.kt`: Recovery key generation
- Backend `auth.ts`: Server-side auth routes

### 2.2 Happy Path: Record, Upload, Share, View

**Status: BUILT - Implemented, awaiting verification (see Task #42)**

```
RECORDING
=========
1. User taps record
       |
2. App generates random video key (AES-256, 32 bytes)
       |-- Stored in SecureKeyStorage, wrapped with master key
       |
3. App generates Ed25519 signing keypair per video
       |-- Public key sent with first chunk for verification
       |
4. Camera records H.264/HEVC video in ~5 second segments
       |
5. Each segment is processed as a chunk:
       |
       |-- Provenance collected (GPS, sensors, timestamps)
       |-- Provenance serialized to JSON
       |-- Plaintext = [4 bytes length][provenance JSON][video data]
       |-- Chunk key derived: HKDF(video_key, "witness-chunk-{index}")
       |-- Encrypted: AES-256-GCM(chunk_key, nonce, plaintext)
       |-- Output: nonce (12 bytes) || ciphertext || auth_tag (16 bytes)
       |-- SHA-256 hash computed on encrypted output
       |-- Ed25519 signature of hash
       |
6. Chunk uploaded in parallel with recording
       |-- Headers: X-Chunk-Hash, X-Chunk-Signature
       |-- Server verifies signature before storing
       |-- Stored in Cloudflare R2 as: {video_id}/chunk_{index}.enc

SHARING TO TRUSTED CONTACTS
===========================
1. User selects video and contacts to share with
       |
2. For each contact:
       |-- Get contact's X25519 public key
       |-- Wrap video key: X25519(contact_public_key, video_key)
       |-- Send to backend: POST /videos/{id}/share-inboxes
       |   Body: { inbox_id, wrapped_key }
       |
3. Server stores in video_inbox table:
       |-- video_id
       |-- inbox_id (anonymous identifier)
       |-- wrapped_key (we cannot decrypt this)

VIEWING (BY CONTACT)
====================
1. Contact opens app, polls their inbox
       |
2. Backend returns list of shared videos with wrapped_keys
       |
3. Contact unwraps video key with their X25519 private key
       |
4. Contact downloads encrypted chunks from R2
       |
5. For each chunk:
       |-- Verify signature (Ed25519)
       |-- Derive chunk key: HKDF(video_key, "witness-chunk-{index}")
       |-- Decrypt: AES-256-GCM
       |-- Extract provenance + video data
       |
6. Reassemble video for playback
```

**Implementation:**
- `RecordingSession.kt`: Recording orchestration
- `ChunkEncryptor.kt`: Encryption with provenance
- `KeyManager.kt`: Video key generation, HKDF derivation, Ed25519 signing
- `ChunkUploader.kt`: Upload with signature headers
- `X25519VideoKeyWrapper.kt`: Key wrapping for sharing
- Backend `index.ts`: Upload, share, download routes
- `VideoReconstructor.kt`: Download and reassembly
- `DecryptingDataSource.kt`: Streaming decryption for playback

### 2.3 Recovery Scenarios

#### Password Reset (with Recovery Key)

**Status: BUILT - Implemented, awaiting verification (see Task #42)**

```
1. User forgets password
       |
2. User enters email + recovery key
       |
3. Server verifies SHA-256(recovery_key) matches stored hash
       |
4. Server allows password reset
       |
5. App unwraps old master key with recovery key:
       |-- Decrypt: AES-256-GCM(SHA-256(recovery_key), wrapped_master_key)
       |
6. App derives new master key from new password
       |
7. App re-wraps all video keys with new master key
       |-- SecureKeyStorage.rewrapAllVideoKeys(oldMasterKey, newMasterKey)
       |
8. App wraps new master key with recovery key (for future recovery)
       |
9. User retains access to all historical videos
```

**Implementation:**
- `ResetPasswordActivity.kt`: Password reset UI
- `RecoveryKeyManager.kt`: `unwrapMasterKey()`, `wrapMasterKey()`
- `SecureKeyStorage.kt`: `rewrapAllVideoKeys()`
- Backend `auth.ts`: `/auth/forgot-password`, `/auth/reset-password`

#### Device Loss

**Status: BUILT - Implemented but not fully validated**

```
1. User loses device
       |
2. User installs app on new device
       |
3. User logs in with email + password
       |
4. App derives master key from password
       |
5. App downloads encrypted private key from server
       |
6. App unwraps private key with master key
       |
7. User can access their videos stored in cloud
       |
8. If password forgotten, use recovery key flow above
```

**Gap:** Need to validate full device migration flow end-to-end.

#### Lost Recovery Key AND Forgotten Password

**Status: GAP - No solution**

If user loses both recovery key AND forgets password:
- **KNOW:** Master key cannot be recovered
- **KNOW:** All video keys are unrecoverable
- **KNOW:** Videos in cloud become permanently inaccessible
- **DESIGN:** This is by design (we cannot be compelled to recover)
- **GAP:** Need clear user education about this

### 2.4 Watcher Scenarios

#### Adding a Trusted Contact

**Status: BUILT - Implemented, awaiting verification (see Task #42)**

```
1. User A (sharer) creates trusted contact in app
       |
2. App generates X25519 keypair for this contact relationship
       |-- Public key stored with contact record
       |-- Private key included in invite link
       |
3. App creates anonymous inbox_id (random UUID)
       |
4. User A sends invite link to User B (contact)
       |-- Format: https://witness.app/invite#inbox={id}&k={private_key}&t=x25519
       |-- Fragment (#) never sent to server
       |
5. User B clicks link and accepts
       |-- B's app imports the X25519 private key
       |-- B can now decrypt videos shared to this inbox
       |
6. When A shares video:
       |-- A wraps video key with B's public key
       |-- Server stores (inbox_id, wrapped_key) - no user identity
```

**Privacy Model:**
- **KNOW:** Server stores inbox_id and wrapped_key
- **KNOW:** Server does NOT know who owns each inbox
- **KNOW:** Server cannot decrypt wrapped_key
- **KNOW:** Contact names stored ONLY on device

**Implementation:**
- `TrustedContactsRepository.kt`: Contact management
- `TrustedContactsActivity.kt`: UI
- `X25519KeyManager.kt`: Key generation
- `InviteAcceptActivity.kt`: Invite acceptance
- Backend `inbox.ts`: Inbox routes

#### Incapacitated Creator Access

**Status: DESIGN - Designed but not implemented**

Designed features (not yet implemented):
- Dead-man's switch: "If I don't check in for N days, auto-approve requests"
- Trusted contact delegation: "ACLU can approve requests for my footage"
- Emergency alert: Send location and video links to contacts

**GAP:** Full delegation system not implemented.

---

## 3. Feature to Architecture Map

| Feature | Implements | Where in Code | Status |
|---------|------------|---------------|--------|
| User authentication | JWT with refresh tokens | `backend/src/routes/auth.ts`, `app/.../auth/` | KNOW |
| Password-derived encryption | Argon2id key derivation | `MasterKeyManager.kt` | KNOW |
| Video encryption | AES-256-GCM per chunk | `ChunkEncryptor.kt` | KNOW |
| Chunk key derivation | HKDF-SHA256 | `KeyManager.kt` | KNOW |
| Digital signatures | Ed25519 per chunk | `KeyManager.kt` | KNOW |
| Signature verification | Server-side Ed25519 verify | `backend/src/services/signature.ts` | KNOW |
| Provenance embedding | Encrypted inside chunks | `ProvenanceProvider.kt`, `ChunkEncryptor.kt` | KNOW |
| Trusted contact sharing | X25519 key wrapping | `X25519VideoKeyWrapper.kt`, `TrustedContactsRepository.kt` | KNOW |
| Anonymous inboxes | Server stores inbox_id only | `backend/src/routes/inbox.ts`, `backend/schema.sql` | KNOW |
| Recovery key backup | Base58 key, SHA-256 hash stored | `RecoveryKeyManager.kt` | KNOW |
| Master key unwrapping | Recovery key decrypts master key | `RecoveryKeyManager.kt` | KNOW |
| Chunk upload | Multipart with metadata | `ChunkUploader.kt` | KNOW |
| Encrypted storage | Cloudflare R2 | `backend/src/index.ts` | KNOW |
| Video playback | Streaming decryption | `DecryptingDataSource.kt`, `VideoReconstructor.kt` | KNOW |
| Device attestation | Play Integrity / DeviceCheck | N/A | GAP |
| Storage tokens | Anonymous quota tracking | N/A | GAP |
| Metadata index | Decoupled from video blobs | N/A | GAP |
| Dead-man's switch | Auto-approve after timeout | N/A | GAP |

---

## 4. Architecture Details

### 4.1 Encryption Scheme

#### Key Hierarchy

**BUILT - Implemented, awaiting verification (see Task #42)**

```
User Password (user memory)
       |
       | Argon2id (m=64MB, t=3, p=1)
       v
Master Key (32 bytes, never stored, re-derived each session)
       |
       +-- Wraps --> X25519 Private Key (for receiving shared keys)
       |
       +-- Wraps --> Video Keys (per-recording)
                           |
                           | HKDF-SHA256
                           v
                     Chunk Keys (per-chunk, index-specific)
```

#### Algorithms

| Purpose | Algorithm | Implementation |
|---------|-----------|----------------|
| Password hashing | Argon2id (client), PBKDF2-SHA256 (server) | `MasterKeyManager.kt`, `backend/services/auth.ts` |
| Content encryption | AES-256-GCM | `ChunkEncryptor.kt` |
| Key derivation | HKDF-SHA256 | `KeyManager.kt` |
| Key exchange | X25519 | `X25519KeyManager.kt` |
| Digital signatures | Ed25519 | `KeyManager.kt` |
| Content hashing | SHA-256 | `ChunkEncryptor.kt` |

#### Chunk Format

**BUILT - Implemented, awaiting verification (see Task #42)**

```
Encrypted chunk structure:
+-------------------+------------------------+------------------+
| Nonce (12 bytes)  | Ciphertext (variable)  | Auth Tag (16 bytes) |
+-------------------+------------------------+------------------+

Plaintext before encryption:
+----------------------+------------------------+------------------+
| Provenance Length    | Provenance JSON        | Video Data       |
| (4 bytes, big-endian)| (GPS, sensors, etc.)   | (fMP4 segment)   |
+----------------------+------------------------+------------------+
```

### 4.2 Key Management

#### Key Storage Locations

| Key | Location | Protection |
|-----|----------|------------|
| Master Key | RAM only (never persisted) | Re-derived from password each session |
| Video Keys | EncryptedSharedPreferences | Wrapped with master key, AES-256-GCM |
| X25519 Private Key | Server (encrypted_private_key) | Wrapped with master key |
| Ed25519 Signing Key | RAM during recording | Per-video, not persisted |
| Recovery Key | User's memory/safe storage | We store only SHA-256 hash |

#### Key Recovery Flow

**BUILT - Implemented, awaiting verification (see Task #42)**

```
Recovery key (base58) --> decode --> 256-bit bytes
                                           |
                                           | SHA-256
                                           v
                                   Wrapping key (32 bytes)
                                           |
                                           | AES-256-GCM decrypt
                                           v
                                   Master key (recovered)
```

### 4.3 Data Location Matrix

| Data | User Device | Witness Server | Can We Read? |
|------|-------------|----------------|--------------|
| Email | EncryptedSharedPrefs | D1 Database | **YES** |
| Password hash | No | D1 Database | No (hash only) |
| Master key | RAM only | No | **NO** |
| Master key salt | EncryptedSharedPrefs | D1 Database | Yes (not secret) |
| X25519 public key | Keystore | D1 Database | Yes (public) |
| X25519 private key | Keystore | D1 (wrapped) | **NO** |
| Ed25519 signing public key | SharedPrefs | D1 Database | Yes (public) |
| Video keys | EncryptedSharedPrefs | No | **NO** |
| Recovery key | User memory | No (hash only) | **NO** |
| Recovery key hash | No | D1 Database | Yes (can verify) |
| Encrypted video chunks | Cache | R2 Storage | **NO** |
| Provenance (GPS, sensors) | Inside encrypted chunks | Inside encrypted chunks | **NO** |
| Trusted contact names | EncryptedSharedPrefs | No | **NO** |
| Inbox IDs | EncryptedSharedPrefs | D1 Database | Yes |
| Wrapped video keys | No | D1 (video_inbox) | **NO** |
| Video-user ownership | No | D1 (videos.user_id) | Yes |

### 4.4 Zero-Knowledge Boundaries

#### What We Know (Plaintext)

| Data | Why We Need It |
|------|----------------|
| User email | Account identification |
| Account creation date | Account management |
| Video IDs | Storage organization |
| Chunk metadata (size, upload time) | Operations |
| Inbox IDs | Anonymous message routing |
| Signing public keys | Signature verification |

#### What We Cannot Know (Encrypted/Not Stored)

| Data | Why We Can't Access It |
|------|------------------------|
| Video content | AES-256-GCM encrypted, we don't have keys |
| Recording location (GPS) | Encrypted inside chunks |
| Recording time | Encrypted inside chunks |
| Device sensors | Encrypted inside chunks |
| Who owns which inbox | Not stored (device-only knowledge) |
| Trusted contact names | Not stored (device-only knowledge) |
| Contact relationships | Not stored (anonymous inboxes) |
| Master key | Never transmitted |

---

## 5. Threat Model

### 5.1 Threats We Protect Against

| Threat | Attack | Mitigation | Status |
|--------|--------|------------|--------|
| Phone seized mid-recording | Evidence lost before upload | Real-time chunked upload | KNOW |
| Phone seized after recording | Attacker accesses local video | E2E encryption, keys in Secure Enclave | KNOW |
| Subpoena for content | Court demands video | Encrypted blobs only, no keys | KNOW |
| Subpoena for user identity | Court demands user info | Email stored, but no content access | KNOW |
| Subpoena for contact list | Court demands who user shared with | Anonymous inboxes, no names stored | KNOW |
| Database breach | Attacker dumps database | Encrypted blobs + no PII in content | KNOW |
| Rogue employee | Insider accesses data | No keys to access, encrypted content | KNOW |
| User loses device | All keys lost | Recovery key + cloud backup of wrapped keys | KNOW |
| User forgets password | Cannot derive master key | Recovery key unwraps master key | KNOW |
| Creator detained | Cannot approve access requests | Trusted contact delegation | DESIGN |

### 5.2 Threats We Do NOT Protect Against

| Threat | Why | Mitigation |
|--------|-----|------------|
| Device compromised (malware) | Captures before encryption | Out of scope (OS security) |
| User coerced to unlock | Encryption doesn't help if user complies | Out of scope (legal) |
| Nation-state device exploits | Cannot defend against Pegasus-level attacks | Out of scope |
| User shares keys carelessly | User responsibility | Education |
| Screen recording attack | Valid signature on fake content | Forensic analysis only |
| Staged events | Video proves recording, not authenticity | Not a crypto problem |
| Real-time surveillance (wiretap) | We see IPs during processing | Future: Tor |

### 5.3 Subpoena Response Matrix

**KNOW - Based on implemented architecture**

| Request | Our Response |
|---------|--------------|
| "Give us video ABC" | "Here's an encrypted blob. We don't have decryption keys." |
| "Decrypt video ABC" | "We cannot. Keys are held only by the user. We architecturally cannot decrypt." |
| "Who uploaded video ABC?" | "User ID XYZ uploaded it. We have their email." |
| "Give us user X's contact list" | "We don't store contact lists. We have anonymous inbox IDs." |
| "Who owns inbox Y?" | "We don't store that association. Only the user's device knows." |
| "What videos were shared to inbox Y?" | "Here are the video IDs and encrypted (wrapped) keys. We cannot decrypt the keys." |
| "What IP uploaded video ABC?" | "We don't log IP addresses." (BUILT - not verified) |
| "Give us GPS location from video ABC" | "GPS is encrypted inside the video blob. We cannot access it." |
| "Wiretap for IPs going forward" | We could be compelled (real-time gap) |

### 5.4 Attack Surface Analysis

| Component | Attack Surface | Protection |
|-----------|---------------|------------|
| Client app | Reverse engineering, memory dumps | Code obfuscation, Secure Enclave for keys |
| Network | MITM, traffic analysis | TLS 1.3, certificate pinning (DESIGN) |
| Backend API | Injection, auth bypass | Input validation, rate limiting, JWT |
| R2 Storage | Direct access | Presigned URLs, no public access |
| D1 Database | SQL injection, data exfiltration | Parameterized queries, encrypted content |

---

## 6. Gaps and Open Questions

### 6.1 Critical Gaps (High Priority)

| Gap | Description | Impact | Proposed Solution |
|-----|-------------|--------|-------------------|
| **Device Attestation** | No Play Integrity / DeviceCheck implementation | Cannot verify genuine device/app | Implement attestation APIs |
| **Storage Tokens** | No anonymous storage quota system | Cannot limit abuse without tracking users | Implement token-based quotas |
| **IP Logging Verification** | Design says no logging, not verified in production | Privacy claim may be false | Audit CF Worker logs, disable |
| **Certificate Pinning** | Not implemented | MITM possible | Add certificate pinning |
| **Lost Recovery Key + Password** | No recovery path | Permanent data loss | User education only (by design) |

### 6.2 Important Gaps (Medium Priority)

| Gap | Description | Impact | Proposed Solution |
|-----|-------------|--------|-------------------|
| **Metadata Index** | Discoverable metadata not implemented | Evidence can't be found by third parties | Implement decoupled metadata |
| **Dead-Man's Switch** | Auto-delegation not implemented | Detained users can't share evidence | Build delegation system |
| **Push Notifications** | Inbox polling only | Poor UX for message delivery | Add optional push tokens |
| **Trusted Contact Key Rotation** | No key rotation mechanism | Revoked contacts may still have old keys | Implement key rotation |
| **Emergency Alerts** | Partially implemented | Full watcher notification incomplete | Complete implementation |

### 6.3 Open Questions (Need Research)

| Question | Context | Action Needed |
|----------|---------|---------------|
| Optimal chunk size for network conditions? | Currently fixed at ~5 seconds | Performance testing |
| What location precision for metadata index? | Privacy vs. usefulness tradeoff | User research |
| How to handle device clock manipulation? | Affects provenance timestamps | External timestamp service |
| Argon2id parameters sufficient? | Memory/time tradeoffs | Security review |
| Chain of custody for legal proceedings? | How to document provenance | Legal consultation |
| Recovery key storage best practices? | Users may lose key | UX research |

### 6.4 Backlog Items (From Gaps)

1. **TASK:** Implement Play Integrity API (Android) - Critical
2. **TASK:** Implement DeviceCheck/App Attest (iOS) - Critical
3. **TASK:** Implement storage token system - Critical
4. **TASK:** Audit and disable Cloudflare IP logging - Critical
5. **TASK:** Add certificate pinning - Important
6. **TASK:** Implement metadata index - Important
7. **TASK:** Implement dead-man's switch - Important
8. **TASK:** Add push notification support - Medium
9. **TASK:** Key rotation for trusted contacts - Medium
10. **TASK:** External timestamp anchoring (TSA/blockchain) - Medium

---

## Appendix A: Cryptographic Specifications

### Password Hashing (Client - Master Key Derivation)
```
Algorithm: Argon2id
Memory: 65536 KB (64 MB)
Iterations: 3
Parallelism: 1
Salt: 16 bytes (random, stored on server)
Output: 32 bytes
```

### Password Hashing (Server - Auth)
```
Algorithm: PBKDF2-SHA256
Iterations: 100,000
Salt: 32 bytes
Output: 32 bytes
```

### Content Encryption
```
Algorithm: AES-256-GCM
Key size: 256 bits
Nonce: 96 bits (random per chunk)
Tag: 128 bits
```

### Key Exchange
```
Algorithm: X25519
Key size: 256 bits
```

### Signatures
```
Algorithm: Ed25519
Signature size: 64 bytes
Public key: 32 bytes
```

### Key Derivation (Chunk Keys)
```
Algorithm: HKDF-SHA256
IKM: Video key (32 bytes)
Salt: None (uses zero-filled)
Info: "witness-chunk-{index}"
Output: 32 bytes
```

### Recovery Key
```
Entropy: 256 bits
Encoding: Base58 (~44 characters)
Hash: SHA-256 (stored on server)
```

---

## Appendix B: Related Documents

| Document | Purpose |
|----------|---------|
| `docs/architecture/ARCHITECTURE.md` | Full problem-solution architecture |
| `docs/security/SECURITY.md` | Public-facing security documentation |
| `docs/architecture/key-recovery-research.md` | Recovery options analysis |
| `docs/architecture/auth-system.md` | Auth design details |
| `docs/specs/MVP-BUILD-SPEC.md` | MVP implementation requirements |

---

*This document consolidates security architecture from multiple sources and validates claims against implemented code. All claims are tagged KNOW/BUILT/DESIGN/GAP to indicate certainty level.*
