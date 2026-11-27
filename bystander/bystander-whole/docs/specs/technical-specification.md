# Bystander — Technical Specification

**Date:** 2026-03-24
**Status:** Draft
**Companion documents:**
- [PRD](../prd/bystander-prd.md) — vision, journeys, functional requirements (FR-*)
- [Threat Model & Privacy Spec](threat-model.md) — privacy boundaries, compellability, logging (SR-*)
- [Decisions Log](decisions-log.md) — D1-D28+ architecture decisions with rationale
- [Flow Specs](flow-specs.md) — detailed per-step technical flows (P1-P10, S1-S13)

**Requirement ID convention:** `TR-{area}-{number}`. Each TR references the functional requirements (FR-*) it implements, the security requirements (SR-*) it satisfies, and the decisions (D*) that govern it.

---

## 1. System Architecture

### 1.1 Component Overview

```
┌──────────────────────────────────────────────────────────┐
│                   Rust Crypto Core                        │
│  CryptoVault │ ChunkProcessor │ Recovery │ Sharing │ Signing │
│              UniFFI (generates Kotlin + Swift bindings)   │
└──────────┬───────────────────────────────┬───────────────┘
           │                               │
  ┌────────▼──────────┐          ┌────────▼──────────────┐
  │  Android (Kotlin)  │          │     iOS (Swift)        │
  │  Camera2/MediaCodec│          │  AVFoundation          │
  │  Hardware Keystore │          │  Secure Enclave (P-256)│
  │  ExoPlayer         │          │  AVPlayer              │
  └────────┬───────────┘          └────────┬──────────────┘
           │                               │
  ┌────────▼───────────────────────────────▼──────────────┐
  │            Cloudflare Workers Backend                   │
  │  Hono (TypeScript) · D1 (SQLite) · R2 (blob storage)  │
  └───────────────────────────────────────────────────────┘
```

**Three layers:**

| Layer | Responsibility | Technology |
|-------|---------------|------------|
| **Rust crypto core** | All encryption, signing, key derivation, key storage. Opaque to platform code. | Rust + UniFFI. RustCrypto crates. |
| **Platform apps** | Camera, GPS, networking, UI, platform secure storage, hardware keystore/enclave | Kotlin (Android), Swift (iOS) |
| **Backend** | Encrypted blob storage, user accounts, anonymous inbox broker, recovery blob storage | Cloudflare Workers (Hono/TypeScript), D1 (SQLite), R2 (object storage) |

### 1.2 Security Boundary

The Rust crypto core is the security boundary. Keys never cross the FFI boundary except as:
- **Opaque wrapped blobs** (encrypted library key, wrapped video keys)
- **Public keys** (Ed25519/P-256 pubkeys, X25519 pubkeys)
- **Signatures** (returned for upload/verification)
- **CacheBundle** (encrypted_cache_blob + ephemeral cache_key, for fast relaunch)

**Never crosses FFI:** Library key, X25519 private keys, shared secrets, derived chunk keys.

### 1.3 Entry Point

`rust/witness-core/src/lib.rs` — UniFFI root with `setup_scaffolding!()`. All public API functions annotated with `#[uniffi::export]`.

---

## 2. Cryptographic Design

### 2.1 Key Hierarchy

| TR ID | Requirement | Satisfies | Governed by |
|-------|-------------|-----------|-------------|
| TR-CRYPTO-VAULT-1 | Library key (32 bytes) NEVER crosses FFI boundary. Only wrapped forms exposed. | FR-J0-4, SR-PRIV-1 | D5, D24 |
| TR-CRYPTO-VAULT-2 | Ed25519 signing keypair generated in vault (software). iOS uses P-256 via Secure Enclave. | FR-J0-6 | D2, D29 |
| TR-CRYPTO-VAULT-3 | X25519 keypair generated in vault for contact sharing. Private key never exposed. | FR-J0-6, FR-J6-3 | D8, D24 |
| TR-CRYPTO-VAULT-4 | Per-video key: 32 bytes random, wrapped by library key via AES-256-GCM → 60 bytes (nonce 12 + ciphertext 32 + tag 16) | FR-J0-6 | D28 |
| TR-CRYPTO-VAULT-5 | Vault wipe: all key material zeroed on sign-out via `Zeroizing<>` Drop | FR-J10-4 | D24 |
| TR-CRYPTO-VAULT-6 | CacheBundle: {encrypted_cache_blob, cache_key} returned after recovery init. Stored in platform secure storage for fast relaunch. | FR-J10-5 | — |

**Key hierarchy diagram:**

```
Recovery Code (256-bit, user holds externally, Crockford Base32)
  │
  ├─[AES-256-GCM]─→ Library Key Blob (server holds, cannot decrypt)
  │                    └─→ Library Key (32B, Rust vault only, NEVER crosses FFI)
  │                          ├─[AES-256-GCM]─→ Wrapped Video Keys (per video)
  │                          │                    └─→ Video Key (32B, random per video)
  │                          │                          └─[HKDF-SHA256]─→ Chunk Keys (per chunk, ephemeral)
  │                          └─[AES-256-GCM]─→ CacheBundle (fast relaunch)
  │
  ├─[HKDF-SHA256, info="blob-auth-token"]─→ blob_auth_token (new-device auth)
  └─[HKDF-SHA256, info="reset-token"]──────→ reset_token (PIN lockout recovery)

Ed25519/P-256 Signing Key (per device, hardware-bound where available)
  └─ Signs plaintext content before encryption

X25519 Keypair (per user, Rust vault)
  ├─[ECDH + HKDF + AES-256-GCM]─→ Per-contact wrapped video keys
  └─[HKDF, per inbox_id]──────────→ Per-inbox derived keypairs (unlinkability)
```

### 2.2 Algorithms and Parameters

| Operation | Algorithm | Key/output size | Parameters |
|-----------|-----------|----------------|------------|
| Content encryption | AES-256-GCM | 256-bit key | 96-bit random nonce, 128-bit auth tag |
| Chunk key derivation | HKDF-SHA256 | 256-bit output | salt=`video_id.as_bytes()`, info=`"witness-chunk-{index}"` |
| Signing (Android) | Ed25519 | 256-bit | Software (API 28+) or Hardware Keystore (API 31+) |
| Signing (iOS) | ECDSA P-256 | 256-bit | Secure Enclave (all devices since iPhone 5s) |
| Contact key exchange | X25519 ECDH | 256-bit | Ephemeral keypair per wrap |
| Key wrapping (sharing) | HKDF-SHA256 → AES-256-GCM | 256-bit | salt=`"witness-sharing-v1"`, info=`"video-key-wrap"` |
| Recovery encoding | Crockford Base32 | 256-bit entropy | 52 data chars + 1 mod-37 check digit |
| Recovery wrapping | AES-256-GCM | 256-bit | Decoded recovery code used directly as key |
| HKDF derivations | HKDF-SHA256 | 256-bit output | salt=`"witness-recovery-code-v1"` |
| Password hashing | Argon2id | — | Server-side, auth only |
| Token storage | SHA-256 | 256-bit | Session tokens stored as hashes in DB |

**Library:** RustCrypto (pure Rust, no C dependencies). Crates: `aes-gcm` 0.10, `hkdf` 0.12, `sha2` 0.10, `ed25519-dalek` 2.2, `x25519-dalek` 2.0. Same library choice as Signal.

**Critical build note:** ARM hardware AES requires `--cfg aes_armv8` in `.cargo/config.toml` for `[target.aarch64-linux-android]`. Without this, RustCrypto silently falls back to software AES.

### 2.3 Chunk Encryption

| TR ID | Requirement | Satisfies | Governed by |
|-------|-------------|-----------|-------------|
| TR-CRYPTO-CHUNK-1 | Each video gets a random 32-byte video key. NOT derived from library key. | FR-J1-2 | D28 |
| TR-CRYPTO-CHUNK-2 | Each chunk key derived: `HKDF-SHA256(ikm=video_key, salt=video_id, info="witness-chunk-{index}")` | FR-J1-2 | D28 |
| TR-CRYPTO-CHUNK-3 | Encryption: `AES-256-GCM(plaintext, chunk_key, random_nonce)` → `[nonce(12) \| ciphertext \| auth_tag(16)]` | FR-J1-2 | — |
| TR-CRYPTO-CHUNK-4 | Decryption: derive same chunk key from video_key + video_id + index, extract nonce, decrypt | FR-J3-1, FR-J3-4 | — |

### 2.4 Provenance

| TR ID | Requirement | Satisfies | Governed by |
|-------|-------------|-----------|-------------|
| TR-CRYPTO-PROV-1 | Provenance serialized as JSON in Rust (`serde_json`, canonical field order, UTF-8, no BOM) | FR-J1-3 | D13 |
| TR-CRYPTO-PROV-2 | Provenance fields: session_id, chunk_index, total (null until final), os_timestamp, gps_timestamp, gps_lat, gps_lon, gps_accuracy, gps_altitude, algorithm, device_public_key, device_manufacturer, device_model, os_version, camera_position | FR-J1-3 | D13 |
| TR-CRYPTO-PROV-3 | Three timestamps: GPS (satellite), OS (device clock ms), server time (synced at app open or recording start) | FR-J1-5 | D4 |
| TR-CRYPTO-PROV-4 | GPS fix acquired once at session start, reused for all chunks in session | FR-J1-6 | — |

**ProvenanceData JSON example:**
```json
{
  "session_id": "uuid-string",
  "chunk_index": 0,
  "total": null,
  "os_timestamp": 1707580800000,
  "gps_timestamp": 1707580800123,
  "gps_lat": 40.7128,
  "gps_lon": -74.006,
  "gps_accuracy": 5.0,
  "gps_altitude": 10.5,
  "algorithm": "Ed25519",
  "device_public_key": "base64url-no-padding",
  "device_manufacturer": "Apple",
  "device_model": "iPhone16,1",
  "os_version": "iOS 18.2",
  "camera_position": "front"
}
```

**Cross-platform contract:** Provenance serialization happens in Rust. Both platforms pass typed fields over FFI. Optional fields serialize as JSON `null`, never omitted.

### 2.5 Signing

| TR ID | Requirement | Satisfies | Governed by |
|-------|-------------|-----------|-------------|
| TR-CRYPTO-SIGN-1 | Signature computed over: `[json_len(4 LE) \| provenance_json \| video_bytes]` (plaintext, before encryption) | FR-J1-4, SR-INTEG-1 | D2, D13 |
| TR-CRYPTO-SIGN-2 | `process_chunk()` accepts optional external signature (for hardware keystore/enclave signing) or signs internally with vault Ed25519 | FR-J1-4 | D2, D29 |
| TR-CRYPTO-SIGN-3 | `verify()` dispatches on `SigningAlgorithm` enum: Ed25519 (cofactored `verify_strict`) or P-256 ECDSA (SEC1 point + DER sig) | — | D29 |

### 2.6 Wire Formats

**Plaintext chunk (inside encryption envelope):**
```
[version(1) | sig_len(4 LE) | signature | json_len(4 LE) | provenance_json | video_bytes]
  version = 0x01
  sig_len, json_len = little-endian u32
  minimum size = 1 + 4 + 4 = 9 bytes
```

**Encrypted chunk (on wire / at rest):**
```
[nonce(12) | ciphertext | auth_tag(16)]
  nonce = random 96-bit per encryption
  total overhead = 28 bytes
```

**Wrapped video key (per-contact sharing, 92 bytes):**
```
[ephemeral_x25519_pubkey(32) | nonce(12) | ciphertext(32) | auth_tag(16)]
  ephemeral pubkey different per wrap (unlinkability)
```

**Recovery-code-wrapped blob:**
```
[nonce(12) | ciphertext | auth_tag(16)]
  library key blob: 12 + 32 + 16 = 60 bytes
  contact backup: variable (JSON)
```

**Recovery code display format:**
```
XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX
  13 dash-separated groups, 52 data chars + 1 check digit = 53 total
  Crockford Base32 alphabet: 0-9 A-H J K M N P Q R S T V W X Y Z
  Check alphabet: data + * ~ $ = U (37 symbols)
```

### 2.7 Recovery & HKDF Derivations

| TR ID | Requirement | Satisfies | Governed by |
|-------|-------------|-----------|-------------|
| TR-CRYPTO-REC-1 | Recovery code: 256-bit random → Crockford Base32 encode → 52 data chars + 1 mod-37 check digit | FR-J0-2 | D6 |
| TR-CRYPTO-REC-2 | Display format: 13 dash-separated groups of 4 chars | FR-J0-2 | — |
| TR-CRYPTO-REC-3 | Recovery code not persisted by app after initial display | FR-J0-3 | D6 |
| TR-CRYPTO-REC-4 | Recovery code never sent to server. All derivations client-side in Rust. | FR-J6-1, SR-PRIV-1 | D6 |
| TR-CRYPTO-REC-5 | `initialize_from_recovery(blob, code)`: decode code → AES-256-GCM decrypt blob → store library_key → generate cache_key → return CacheBundle | FR-J6-2 | D6, D7 |
| TR-CRYPTO-REC-6 | `derive_blob_auth_token(code)`: HKDF-SHA256(ikm=decoded_code, salt="witness-recovery-code-v1", info="blob-auth-token") → 32 bytes | FR-J6-2 | D27 |
| TR-CRYPTO-REC-7 | `derive_reset_token(code)`: HKDF-SHA256(ikm=decoded_code, salt="witness-recovery-code-v1", info="reset-token") → 32 bytes | — | D27 |

### 2.8 Sharing Cryptography

| TR ID | Requirement | Satisfies | Governed by |
|-------|-------------|-----------|-------------|
| TR-CRYPTO-SHARE-1 | On recording start, video key auto-wrapped to all trusted contacts' X25519 pubkeys | FR-J1-7, FR-J4-3 | D22 |
| TR-CRYPTO-SHARE-2 | Invite link: `https://bystander.app/invite/<locator>#<base64url(claim_bundle)>`. Crypto in fragment (never sent to server). | FR-J4-1 | D8 |
| TR-CRYPTO-SHARE-3 | Each contact has independent X25519 keypair. One compromise ≠ total compromise. | FR-J4-2, FR-J6-7 | D8 |
| TR-CRYPTO-SHARE-4 | Contact parses URL fragment → extracts inbox_id, access_secret, sharer_x25519_pubkey, display_name | FR-J5-1 | D8 |
| TR-CRYPTO-SHARE-5 | Sharer stores revoke_token locally + in encrypted contact backup blob | FR-J4-6 | D11 |
| TR-CRYPTO-SHARE-6 | `derive_inbox_x25519_keypair(inbox_id)`: deterministic HKDF from root X25519 secret + inbox_id → per-inbox keypair (prevents cross-inbox correlation) | FR-J5-3 | D22 |

**Wrap operation (per-contact):**
1. Generate ephemeral X25519 keypair
2. ECDH: ephemeral_private × contact_public → shared_secret
3. HKDF-SHA256(ikm=shared_secret, salt="witness-sharing-v1", info="video-key-wrap") → wrapping_key
4. AES-256-GCM encrypt video_key with wrapping_key
5. Return: `[ephemeral_pubkey(32) | nonce(12) | ciphertext(32) | tag(16)]` = 92 bytes

**Unwrap operation:**
1. Extract ephemeral_pubkey from blob
2. Select private key: if inbox_id provided, derive per-inbox key via HKDF; else use root X25519 private
3. ECDH: our_private × ephemeral_pubkey → shared_secret
4. HKDF → wrapping_key (same derivation as wrap side)
5. AES-256-GCM decrypt → 32-byte video key → load into vault

---

## 3. Rust Core API

### 3.1 Module Structure

```
rust/witness-core/src/
├── lib.rs          # UniFFI root, FFI-compatible wrappers, setup_scaffolding!()
├── vault.rs        # CryptoVault (Arc<Mutex<VaultInner>>), key lifecycle
├── chunk.rs        # Chunk encryption/decryption, provenance, wire format (D13, D28)
├── recovery.rs     # Recovery code (Crockford Base32), HKDF derivations (D27)
├── sharing.rs      # X25519 wrapping, per-inbox derivation (D8, D22)
├── signing.rs      # Ed25519 + P-256 verification (D29)
└── error.rs        # WitnessError enum (opaque CryptoError across FFI)
```

### 3.2 Exported Functions

**Vault operations:**
| Function | Signature | Returns |
|----------|-----------|---------|
| `CryptoVault::new()` | `() → CryptoVault` | Opaque handle |
| `CryptoVault::is_initialized()` | `() → bool` | State check |
| `CryptoVault::clear()` | `()` | Wipes all keys (Zeroizing) |
| `initialize_from_recovery` | `(vault, blob: Vec<u8>, code: String) → Result<CacheBundle>` | CacheBundle {encrypted_cache_blob, cache_key} |
| `initialize_from_cache` | `(vault, blob: Vec<u8>, key: Vec<u8>) → Result<()>` | Vault operational |
| `generate_video_key` | `(vault) → Result<Vec<u8>>` | 60 bytes (wrapped) |
| `load_video_key` | `(vault, wrapped: Vec<u8>) → Result<()>` | Video key loaded |
| `generate_signing_keypair` | `(vault) → Result<Vec<u8>>` | 32 bytes (Ed25519 pubkey) |
| `sign` | `(vault, message: Vec<u8>) → Result<Vec<u8>>` | 64 bytes (Ed25519 sig) |
| `generate_x25519_keypair` | `(vault) → Result<Vec<u8>>` | 32 bytes (X25519 pubkey) |

**Chunk processing:**
| Function | Signature | Returns |
|----------|-----------|---------|
| `process_chunk` | `(vault, video_id: String, chunk_index: u32, video_bytes: Vec<u8>, external_signature: Option<Vec<u8>>, provenance_json: Vec<u8>) → Result<EncryptedChunk>` | EncryptedChunk {data} |
| `decrypt_chunk` | `(vault, video_id: String, chunk_index: u32, encrypted: EncryptedChunk) → Result<DecryptedChunk>` | DecryptedChunk {video_bytes, provenance_json, signature} |

**Sharing:**
| Function | Signature | Returns |
|----------|-----------|---------|
| `wrap_current_video_key` | `(vault, contact_pubkey: Vec<u8>) → Result<Vec<u8>>` | 92 bytes |
| `unwrap_contact_video_key` | `(vault, wrapped: Vec<u8>, inbox_id: Option<String>) → Result<()>` | Video key loaded in vault |
| `derive_inbox_x25519_keypair` | `(vault, inbox_id: String) → Result<Vec<u8>>` | 32 bytes (pubkey) |

**Recovery:**
| Function | Signature | Returns |
|----------|-----------|---------|
| `generate_recovery_code` | `() → String` | 53 chars dash-formatted |
| `validate_recovery_code` | `(code: String) → bool` | Format + check digit |
| `wrap_with_recovery_code` | `(plaintext: Vec<u8>, code: String) → Result<Vec<u8>>` | Encrypted blob |
| `unwrap_contact_backup` | `(blob: Vec<u8>, code: String) → Result<String>` | JSON string |
| `derive_reset_token` | `(code: String) → Result<Vec<u8>>` | 32 bytes |
| `derive_blob_auth_token` | `(code: String) → Result<Vec<u8>>` | 32 bytes |

**Verification:**
| Function | Signature | Returns |
|----------|-----------|---------|
| `verify` | `(algorithm: SigningAlgorithm, pubkey: Vec<u8>, message: Vec<u8>, signature: Vec<u8>) → Result<bool>` | true/false/error |

### 3.3 Error Types

```rust
#[derive(uniffi::Error, flat_error)]
enum WitnessError {
    CryptoError,           // Single variant for ALL crypto failures (no decryption oracle)
    VaultNotInitialized,
    VaultAlreadyInitialized,
    InvalidRecoveryCode,   // Format/checksum (safe to distinguish)
    InvalidInput(String),  // Malformed arguments
    InternalError,         // Generic fallback
}
```

### 3.4 Test Infrastructure

| Category | Coverage |
|----------|----------|
| Unit tests | Inline in each module |
| Integration tests | `tests/*.rs` — 15 files, 460+ tests |
| Invariant tests | `tests/invariants/` — D1-D28 decision assertions |
| Golden master tests | Byte-exact wire format stability |
| Property tests | `proptest` — randomized input testing |
| Fuzz targets | `fuzz/fuzz_targets/` — 13 targets (decrypt_chunk, sharing roundtrip, recovery roundtrip, etc.) |
| Cross-platform vectors | `test-vectors/crypto-interop.json` |

---

## 4. Backend API

### 4.1 Authentication Endpoints

| TR ID | Method | Path | Auth | Purpose | Satisfies |
|-------|--------|------|------|---------|-----------|
| TR-API-AUTH-1 | POST | /auth/signup | None | Create account (email + password + optional signing/recovery keys) | FR-J0-1 |
| TR-API-AUTH-2 | POST | /auth/signup | None | Invite code validated during beta | FR-J0-5 |
| TR-API-AUTH-3 | POST | /auth/login | None | Authenticate → JWT + refresh token | — |
| TR-API-AUTH-4 | POST | /auth/logout | JWT | Revoke refresh token | — |
| TR-API-AUTH-5 | POST | /auth/refresh | None | Rotate tokens (theft detection via rotation chain) | — |
| TR-API-AUTH-6 | DELETE | /auth/account | JWT + device sig | Delete account + all data (30-day grace) | — |

### 4.2 Video Endpoints

| TR ID | Method | Path | Auth | Purpose | Satisfies |
|-------|--------|------|------|---------|-----------|
| TR-API-VID-1 | POST | /videos | JWT + device sig | Create video session → video_id | FR-J2-1 |
| TR-API-VID-2 | POST | /videos/:id/chunks/:idx | JWT | Upload encrypted chunk to R2 (+ Content-SHA256, signature headers) | FR-J2-1, FR-J2-3 |
| TR-API-VID-3 | POST | /videos/:id/complete | JWT + device sig | Finalize upload, set total_chunks | FR-J2-1 |
| TR-API-VID-4 | GET | /videos | JWT + PIN session | List user's videos | FR-J3-5 |
| TR-API-VID-5 | GET | /videos/:id/chunks/:idx | JWT + PIN session | Download chunk from R2 | FR-J3-1 |
| TR-API-VID-6 | DELETE | /videos/:id | JWT + device sig + PIN session | Delete video (three-factor gate). PIN deferred to beta. | FR-J8-1, FR-J8-2 |
| TR-API-VID-7 | DELETE | /videos/:id | — | Same 404 for nonexistent, unauthorized, and deleted videos | FR-J8-4 |

**Retry policy (TR-API-VID-3):** Exponential backoff 1s→2s→4s→8s→16s→32s with jitter, max 3 retries. 4xx terminal, 5xx/network retries. Satisfies FR-J2-4, FR-J2-5.

### 4.3 Inbox (Sharing) Endpoints

| TR ID | Method | Path | Auth | Purpose | Satisfies |
|-------|--------|------|------|---------|-----------|
| TR-API-INBOX-1 | POST | /inboxes | JWT + PIN session | Create inbox → {inbox_id, locator}. Rate: 10/min/IP. | FR-J4-4 |
| TR-API-INBOX-2 | POST | /inboxes/:locator/claim | Optional | Claim inbox with access_secret (single-use, 72hr) | FR-J4-5, FR-J5-2 |
| TR-API-INBOX-3 | POST | /inboxes/:locator/claim | — | Contact provides x25519_pubkey during claim | FR-J5-2 |
| TR-API-INBOX-4 | POST | /video_inbox | JWT + PIN session | Upload per-contact X25519-wrapped video key (UPSERT) | FR-J2-9 |
| TR-API-INBOX-5 | POST | /inboxes/:locator/claim | — | Identical error for claimed/expired/nonexistent (oracle safety) | FR-J5-4 |
| TR-API-INBOX-6 | GET | /inboxes/:id/videos | None (capability) | List shared videos for this inbox | FR-J5-5 |
| TR-API-INBOX-7 | DELETE | /inboxes/:id | JWT + device sig | Revoke inbox (soft-delete, wrapped keys removed) | FR-J7-1, FR-J7-4 |

### 4.4 Recovery Endpoints

| TR ID | Method | Path | Auth | Purpose | Satisfies |
|-------|--------|------|------|---------|-----------|
| TR-API-REC-1 | GET | /recovery/blobs | JWT + G2 gate | Retrieve encrypted library_key_blob + contact_backup_blob | FR-J6-2 |
| TR-API-REC-2 | POST | /recovery/blobs/auth | None | Exchange SHA-256(blob_auth_token) → temp_token (5-min, scoped). Rate: 5/hr. | FR-J6-4, FR-J6-5 |
| TR-API-REC-3 | PUT | /recovery/blobs/contacts | JWT + G2 gate | Store encrypted contact backup blob (version counter) | FR-J4-6, FR-J7-5, FR-J10-3 |
| TR-API-REC-4 | PUT | /recovery/blobs/library | JWT + G2 gate | Store encrypted library key blob (≤8KB) | — |

**G2 gate:** Device key signature OR valid temp_token. Temp_token issued during recovery flow, 5-min TTL.

### 4.5 PIN Endpoints (Deferred to Beta)

| TR ID | Method | Path | Auth | Purpose | Satisfies |
|-------|--------|------|------|---------|-----------|
| TR-API-PIN-1 | POST | /auth/pin/verify | JWT | Verify PIN → session token (256-bit, 5-min idle) | FR-J3-5 |
| TR-API-PIN-2 | POST | /auth/pin/verify | JWT | Fresh PIN required for sign-out and change-PIN (doors 3-4) | FR-J10-1 |

**Lockout schedule:** 5 free → 1min → 5min → 15min → 30min → hard lock at 10. Recovery via reset_token only.

**PIN session token:** 256-bit random, SHA-256 hashed in DB, 5-min idle timeout (server-enforced), invalidated on app background or screen lock. Transported inside encrypted request body (CDN-blind, not HTTP header).

### 4.6 Device Key Endpoint

| TR ID | Method | Path | Auth | Purpose | Satisfies |
|-------|--------|------|------|---------|-----------|
| TR-API-DEV-1 | PUT | /users/signing_key | JWT + G2 gate | Register device signing key (new device). temp_token NOT invalidated. | FR-J6-3 |

### 4.7 Middleware Stack

Executed in order on each request:

1. **observabilityMiddleware** — requestId, timing, logger injection
2. **securityHeaders** — HSTS, X-Frame-Options, CSP
3. **cors** — allowed origins: bystander.app, localhost, pages.dev
4. **authMiddleware** (protected routes) — JWT verification, sets userId
5. **requireDeviceSignature** (destructive ops) — Ed25519 sig verification of SHA-256(body). Strict mode: no temp_token fallback.
6. **requireDeviceSignatureOrTempToken** (recovery ops) — device sig OR valid temp_token
7. **requirePinSession** (gated ops) — checks X-Pin-Session-Token, verifies hash, enforces idle timeout

---

## 5. Data Model

### 5.1 Database Schema (D1 SQLite)

**users**
```sql
id TEXT PRIMARY KEY,
email TEXT UNIQUE NOT NULL,
password_hash TEXT NOT NULL,           -- Argon2id
signing_public_key TEXT,               -- Base64 Ed25519/P-256 pubkey
x25519_pubkey TEXT,                    -- Base64 X25519 pubkey
pin_hash TEXT,                         -- D20: Argon2id PIN hash
pin_attempts INTEGER DEFAULT 0,        -- D20: failed attempt counter
pin_locked_until INTEGER,              -- D20: lockout expiry (Unix ms)
reset_token_hash TEXT,                 -- D27: SHA-256(HKDF reset_token)
blob_auth_token_hash TEXT,             -- D27: SHA-256(HKDF blob_auth_token)
library_key_blob TEXT,                 -- D6: recovery-code-encrypted library key
contact_backup_blob TEXT,              -- D6: recovery-code-encrypted contact list
contact_backup_version INTEGER DEFAULT 0,
storage_used_bytes INTEGER DEFAULT 0,
created_at INTEGER NOT NULL,
updated_at INTEGER NOT NULL
```

**videos**
```sql
id TEXT PRIMARY KEY,
user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
status TEXT NOT NULL DEFAULT 'recording',  -- recording|uploading|complete|failed
total_chunks INTEGER,
client_id TEXT,                        -- Client-generated ID for key matching
wrapped_video_key TEXT,                -- D28: AES-256-GCM(video_key, library_key)
encrypted_metadata TEXT,               -- AES-256-GCM GPS + thumbnail
created_at INTEGER NOT NULL,
completed_at INTEGER
```

**chunks**
```sql
id TEXT PRIMARY KEY,
video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
chunk_index INTEGER NOT NULL,
blob_key TEXT NOT NULL,                -- R2 object key
size_bytes INTEGER NOT NULL,
uploaded_at INTEGER NOT NULL,
UNIQUE(video_id, chunk_index)
```

**inboxes**
```sql
id TEXT PRIMARY KEY,                   -- Random UUID (capability token)
revoke_token_hash TEXT,                -- SHA-256 (sharer holds plaintext)
access_secret_hash TEXT,               -- SHA-256 (contact holds plaintext)
x25519_pubkey TEXT,                    -- Contact's per-inbox X25519 pubkey
locator TEXT,                          -- URL-safe random (24 bytes, base64url)
claimed INTEGER DEFAULT 0,
created_at INTEGER NOT NULL,
revoked_at INTEGER,
last_checked_at INTEGER
```

**video_inbox**
```sql
id TEXT PRIMARY KEY,
video_id TEXT NOT NULL REFERENCES videos(id),
inbox_id TEXT NOT NULL REFERENCES inboxes(id),
contact_wrapped_key TEXT NOT NULL,     -- X25519-wrapped video key (92 bytes, base64)
metadata_blob TEXT,                    -- Encrypted sharer name
created_at INTEGER NOT NULL,
UNIQUE(video_id, inbox_id)
```

**pin_sessions** (D26)
```sql
token_hash TEXT PRIMARY KEY,           -- SHA-256(session_token)
user_id TEXT NOT NULL REFERENCES users(id),
last_activity INTEGER NOT NULL,        -- Unix ms, 5-min idle timeout
created_at INTEGER NOT NULL
```

**refresh_tokens**
```sql
token TEXT PRIMARY KEY,
user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
expires_at INTEGER NOT NULL,
revoked_at INTEGER,
replaced_by TEXT                        -- Rotation chain (theft detection)
```

### 5.2 R2 Object Storage

Encrypted video chunks stored in R2 bucket `witness-videos`. Key format: `{video_id}/{chunk_index}`. All blobs are AES-256-GCM encrypted — R2 stores opaque ciphertext.

---

## 6. Platform Deltas

These are the ONLY intentional differences between Android and iOS. Everything else must be identical.

| Area | Android | iOS | Rationale |
|------|---------|-----|-----------|
| Content signing | Ed25519 via HW Keystore (API 31+) or Rust (API 28+) | P-256 ECDSA via Secure Enclave | SE doesn't support Ed25519 (D29) |
| Background upload | Foreground Service | URLSession background | Platform-mandated |
| Video playback | ExoPlayer + DecryptingDataSource | AVPlayer + AVAssetResourceLoader | Platform players; decryption identical |
| Secure storage | EncryptedSharedPreferences | iOS Keychain | Same security level |
| Video assembly | MediaMuxer | AVAssetWriter | Platform MP4 assembly |
| Deep links | App Links (AndroidManifest) | Universal Links (AASA) | Platform mechanism |
| Network detection | ConnectivityManager | NWPathMonitor | Platform API |
| Minimum version | API 28 (Android 9) | iOS 15+ | Ed25519 support baseline |

| TR ID | Requirement | Satisfies |
|-------|-------------|-----------|
| TR-PLAT-BG-1 | Recording stops on background. Current segment finalized. Uploads continue. | FR-J1-9, FR-J2-2 |
| TR-PLAT-BG-2 | Upload continues via platform background mechanism | FR-J2-2 |
| TR-PLAT-NET-1 | Network loss pauses upload queue, reconnect resumes | FR-J2-8 |
| TR-PLAT-CACHE-1 | Downloaded chunks cached locally for subsequent playback | FR-J3-2 |
| TR-PLAT-DEEP-1 | Deep link routing for invite URLs (App Links / Universal Links) | FR-J5-1 |
| TR-PLAT-EXPORT-1 | MP4 reassembly via platform video writer | FR-J9-1 |

---

## 7. Implementation Status

### What's Built

| Component | Status | Tests |
|-----------|--------|-------|
| Rust crypto core | Complete + security reviewed | 460+ tests, 13 fuzz targets, golden masters |
| Backend (Cloudflare Workers) | Complete, deployed | 863 tests, 82% statement coverage |
| iOS app | Phase 3 complete, Phase 4 in progress | 432+ tests |
| Android app | Phase 2 partial, on hold | Gradle+cargo-ndk, VaultManager |

### Remaining Tasks

See `docs/process/CURRENT-STATE.md` for authoritative task status. Key remaining:
- iOS sharing flows (4.5), revocation (4.6), delete UI (5.3b)
- Recovery display (5.6a), new device recovery (5.6b)
- Sign-out (5.7), contact backup lifecycle (5.8)
- Hold-to-stop (6.0), export (6.2), background (6.3)

### Deferred to Beta/MVP

- PIN app integration (middleware ready)
- Certificate pinning (Cloudflare root CAs)
- Client-side API field encryption
- Push notification relay service
- Anonymous upload (remove creator_id)
- Verification CLI tool
- App integrity (Play Integrity / App Attest)

---

## 8. Build & Verification

```bash
# Rust crypto core
cargo build --manifest-path rust/Cargo.toml
cargo clippy --manifest-path rust/Cargo.toml -- -D warnings
cargo test  --manifest-path rust/Cargo.toml
cargo fmt   --manifest-path rust/Cargo.toml --all -- --check
cargo audit --file rust/Cargo.lock

# Backend
cd witness-validation/backend && npm test
cd witness-validation/backend && npx wrangler dev

# Full verification (run before every commit)
scripts/verify.sh

# Phase-boundary QA gate (run before PRs)
scripts/qa-gate.sh
```
