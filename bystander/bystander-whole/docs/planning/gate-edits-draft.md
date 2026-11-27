# Security Gate Documentation — Draft Edits (v3)

**Purpose:** Proposed edits to close G1-G4 + H7 across all canonical docs. Review before applying.
**Status:** APPLIED — all 29 edits applied to canonical docs on 2026-02-10. G1-G4 CLOSED.
**Changes from v3:** Fixed blob_auth_token invalidation timing (D27+Edit18+Edit26), fixed Phase 1.4 unwrap_video_key FFI leak (Edit 22), added PRD header update (Edit 29), added vault-internal note to D28 pseudocode

---

## Summary of Changes

### G1: PIN Session Token (new D26)
PIN session token spec for the D20 area-gate model.

### G2: Recovery Blob Protection (amend D20, amend R9)
Device key signature required on recovery blob endpoints. Separate blob_auth_token for new-device recovery (not reusing PIN reset_token).

### G3: Random Per-Video Keys (new D28 — CHANGED from original gate)
Original gate was "specify HKDF parameters for video key derivation." During review, the team decided: **random per-video keys**, not derived. Rationale: derived keys make library_key rotation (after recovery code compromise) require re-encrypting all video data. Random keys require only re-wrapping key blobs — cheap.

### G4: Two-Signature Model (clarification, no new decision)
Provenance signature vs upload integrity signature — clarify in architecture spec.

### H7: PIN Reset Mechanism (new D27)
HKDF commitment scheme for PIN reset after hard lockout.

---

## Edit 1: PRD — Amend R18 (Evidence Protection PIN)

**File:** `docs/prd/2026-02-09-prototype-prd.md`
**Location:** R18 row in Requirements table

**Current text (relevant excerpt):**
> Evidence protection PIN (D20). M1 scope. **Gated areas:** ... **Model:** Area-gate — PIN once to enter an area, all actions flow freely inside. PIN session invalidates on screen lock (police seizure threat model). Other invalidation triggers (app background, timeout) determined during M1 testing. **Verification:** Server-verified ... **Transport:** PIN transmitted in client-side encrypted payload.

**Proposed replacement for R18:**
> Evidence protection PIN (D20, D26). M1 scope. **Gated areas:** video library (browse, view, play, export, delete); trusted contacts (add, revoke, manage); sign out; change PIN. **Model:** Area-gate — PIN once to enter an area, server returns PIN session token (D26), all actions inside use the token. Sign out and change PIN are one-shot — require fresh PIN verification regardless of active session token. **Session token:** 256-bit opaque random. 5-minute lifetime refreshed on activity. Invalidates on app background OR screen lock OR timeout — any single trigger kills the session (threat model: phone leaves hand = assume taken). Server enforces expiry independently: rejects tokens where `last_activity + 5min < now` regardless of client behavior. Server-side session table. Token transmitted inside encrypted request body (CDN-blind — Cloudflare cannot see or replay tokens). PIN-gated requests require a request body even for reads (no naked GETs behind the PIN gate). **Verification:** Server-verified, no biometric alternative (Fifth Amendment). Rate-limited: 5 free attempts, escalating lockout, hard lock at 10. **Hard lockout recovery:** Recovery code derives reset_token via HKDF (D27). Server verifies hash. User creates new PIN. Recovery code never sent to server. **Setup:** PIN set during first-run onboarding (J0). **Transport:** PIN and session token transmitted in client-side encrypted payload (Section 6.2 Cloudflare mitigation). **Constraint:** No offline library access (all PIN-gated ops are server operations). **Offline tension:** Recording (J1) works offline, but reviewing recordings (J2) requires PIN verification which requires connectivity. At-quota recordings stored locally are not viewable until the device regains connectivity and the user enters their PIN. This is an accepted trade-off for Fifth Amendment protection — acknowledged, not a bug.

---

## Edit 2: PRD — Amend R9 (Recovery)

**File:** `docs/prd/2026-02-09-prototype-prd.md`
**Location:** R9 row in Requirements table

**Current text:**
> User can recover on a new device using their recovery code. Library key and contact metadata restored. New hardware keys generated. Full access to own video library (encrypted chunks remain on server indefinitely for prototype). Recovery restores only server-held content; un-uploaded chunks are permanently lost on device loss. User-initiated video deletion is M1 scope (J8, R18/D20).

**Proposed replacement:**
> User can recover on a new device using their recovery code. Library key and contact metadata restored. New hardware keys generated. Full access to own video library (encrypted chunks remain on server indefinitely for prototype). Recovery restores only server-held content; un-uploaded chunks are permanently lost on device loss. User-initiated video deletion is M1 scope (J8, R18/D20). **Recovery blob protection (G2):** `PUT /recovery/blobs/*` endpoints require device key signature (D16) or PIN session token (D26). Prevents password-only blob overwrite attack (attacker who knows victim's password cannot destroy recovery capability). **Edge case — recovery on new device:** User has no device key yet. Flow: authenticate → derive blob_auth_token from recovery code via HKDF (D27, `info="blob-auth-token"`) → server verifies blob_auth_token_hash → temporary blob write authorization (single-use, invalidated after recovery flow completes) → register new device key → update recovery blobs → subsequent blob updates require device key signature.

---

## Edit 3: PRD — Update Gate Status Table

**File:** `docs/prd/2026-02-09-prototype-prd.md`
**Location:** Pre-Implementation Security Gates table

**Proposed replacement:**

| Gate | Requirement | Milestone | Status |
|------|-------------|-----------|--------|
| G1 | PIN session token fully specified — D26 in decisions log, Section 6.4 in architecture spec. Format, lifetime, storage, invalidation triggers, CDN-blind transport. | M1 | **CLOSED** |
| G2 | Recovery blob endpoints require device key signature or PIN session token. Password-only access blocked. Separate blob_auth_token for new-device recovery. | M1 | **CLOSED** |
| G3 | Random per-video keys (D28). Keys generated randomly, wrapped by library_key for storage, wrapped per-contact for sharing. Enables cheap library_key rotation (re-wrap, not re-encrypt). Chunk keys derived from video_key via HKDF. | M1 | **CLOSED** |
| G4 | Two-signature model clarified. Provenance = Ed25519 sign plaintext before encryption (D2/D13). Upload integrity = Content-SHA256 header (transport-layer). | M1 | **CLOSED** |
| G5 | `IS_PRODUCTION=true` by default. All security controls active. | M2 | OPEN |

---

## Edit 4: PRD — Amend J0 server behavior

**File:** `docs/prd/2026-02-09-prototype-prd.md`
**Location:** Server behavioral requirements table, J0 row

**Current text:**
> Create account, store signing public key + X25519 public key + recovery-code-wrapped library key blob + PIN hash. Return success/failure. Rate-limit registration. Payload details in tech plan Phase 0.3

**Proposed replacement:**
> Create account, store signing public key + X25519 public key + recovery-code-wrapped library key blob + PIN hash + reset_token_hash (D27, for PIN lockout recovery) + blob_auth_token_hash (D27, for new-device recovery blob access). Return success/failure. Rate-limit registration. Payload details in tech plan Phase 0.3

---

## Edit 5: Decisions Log — New D26 (PIN Session Token)

**File:** `docs/specs/decisions-log.md`
**Location:** After D25 (Contact Identity Model)

**New entry:**

```
## D26: PIN Session Token

**Decision:** Opaque 256-bit random token with server-side session management. CDN-blind transport.

**Parameters:**
- **Format:** 256-bit cryptographically random, hex-encoded
- **Scope:** Global — one token covers all PIN-gated areas for doors 1 (video library) and 2 (trusted contacts). Doors 3 (sign out) and 4 (change PIN) are one-shot — they require fresh, dedicated PIN verification. An active session token does NOT satisfy doors 3 or 4.
- **Lifetime:** 5 minutes, refreshed on each PIN-gated request
- **Invalidation:** App background OR screen lock OR 5-minute inactivity timeout. Any single trigger kills the session. OR, not AND.
- **Server-side enforcement:** Server independently checks `last_activity + 5min < now` on every request. Server does NOT rely on client to discard tokens. Client-side discarding is defense in depth; server-side expiry is the authoritative check.
- **Storage:** Server-side session table (`pin_sessions`). Columns: session_id, user_id, token_hash (SHA-256), created_at, last_activity, invalidated_at
- **Transport:** Inside encrypted request body (Section 6.2 Cloudflare mitigation). NOT as an HTTP header. CDN terminates TLS and sees headers in plaintext — a CDN-level adversary (compromised employee, legal compulsion, breach) could replay a header-based token within its lifetime. Encrypted body means CDN sees ciphertext only.
- **Server validation:** Server decrypts request body → extracts session token → SHA-256 hash → constant-time comparison against pin_sessions lookup → verify not invalidated → verify `last_activity + 5min >= now` → refresh last_activity timestamp → process request

**Threat model:**
- Phone seized while app is open → app backgrounds → session immediately invalidated → attacker must know PIN
- CDN compromise → attacker sees encrypted request body only → cannot extract or replay session token
- Stolen auth token → attacker has API access but no PIN session → cannot perform PIN-gated operations
- Client bug fails to discard token → server-side expiry catches it within 5 minutes

**Rationale:** The D20 area-gate model needs an enforcement mechanism. Without a session token, the server cannot distinguish "user entered PIN 30 seconds ago" from "user never entered PIN." The token is the server-side state that makes area gates enforceable. Opaque random token (not JWT) because the server must be authoritative — instant revocation on any invalidation trigger, no client-side token validation.

**Constraint:** PIN-gated requests MUST have a request body (even reads). No GET endpoints behind the PIN gate. This is a consequence of CDN-blind transport — the token travels inside the encrypted body, not in headers.
```

---

## Edit 6: Decisions Log — New D27 (PIN Reset + Blob Auth via HKDF)

**File:** `docs/specs/decisions-log.md`
**Location:** After D26

**New entry:**

```
## D27: Recovery Code HKDF Derivations (PIN Reset + Blob Auth)

**Decision:** Recovery code derives two purpose-specific tokens via HKDF with different `info` strings. Each token has a dedicated use case. Server stores hashes of both during registration.

**Derivation 1 — PIN reset after hard lockout:**
- `reset_token = HKDF-SHA256(ikm=recovery_code_bytes, salt="witness-recovery-code-v1", info="reset-token", len=32)`
- Server stores `SHA-256(reset_token)` as `users.reset_token_hash`
- Used only when PIN is hard-locked (10 failed attempts)

**Derivation 2 — Blob auth on new device:**
- `blob_auth_token = HKDF-SHA256(ikm=recovery_code_bytes, salt="witness-recovery-code-v1", info="blob-auth-token", len=32)`
- Server stores `SHA-256(blob_auth_token)` as `users.blob_auth_token_hash`
- Used only during J6 recovery on a new device (no device key yet) to authorize recovery blob writes
- Single-use: authorization is invalidated after the recovery flow completes (device key registered AND recovery blobs updated with new device key wrapping). NOT invalidated on device key registration alone — the blob update step still needs it.

**Why two tokens:** reset_token is scoped to PIN lockout recovery. Reusing it for blob auth on new devices would expand its attack surface — a compromised reset_token would grant both PIN reset AND blob overwrite capability. Separate HKDF info strings produce independent tokens from the same recovery code, each scoped to one operation.

**PIN reset protocol:**

Account creation (J0):
1. Client generates recovery code (256-bit, Crockford Base32)
2. Client derives both tokens via HKDF (same salt, different info)
3. Client sends `SHA-256(reset_token)` and `SHA-256(blob_auth_token)` to server during registration
4. Server stores both hashes in users table

PIN reset after hard lockout:
1. User enters recovery code on device
2. Client derives reset_token from recovery code (same HKDF as above)
3. Client sends: `{ reset_token, new_pin }` (encrypted per Section 6.2)
4. Server checks account IS in hard-lockout state (`pin_attempts >= 10`). Rejects if not locked out.
5. Server computes SHA-256(reset_token), constant-time compares to stored hash
6. Match → server updates pin_hash to Argon2id(new_pin), resets pin_attempts to 0, clears pin_locked_until
7. No match → rejected (generic error, no oracle)

**Hard-lockout schema representation:** Escalating lockouts (attempts 6-9) use `pin_locked_until` as a future timestamp. Hard lockout at attempt 10 is `pin_attempts >= 10` — this is the authoritative hard-lock check. The server does NOT use `pin_locked_until` for hard-lock detection; `pin_attempts >= 10` is the canonical signal. `pin_locked_until` may be set to a far-future sentinel for display purposes but is not the lockout gate.

**Recovery code rotation:** When recovery code rotation ships (future), the server MUST recompute and replace both `reset_token_hash` and `blob_auth_token_hash` with derivations from the new recovery code. Old hashes become invalid. Until rotation is implemented, both hashes are permanent and tied to the original recovery code.

**Rationale:** The D20 hard lock at 10 attempts is a deliberate denial-of-service against the PIN (police burns 10 attempts → user locked out). Recovery must exist without sending the recovery code to the server. HKDF commitment scheme: the reset_token is derived from the recovery code but reveals nothing about the recovery code itself (HKDF is a PRF). Server can verify the client knows the recovery code without ever seeing it.

**Alternatives considered:**
- ZKP (zero-knowledge proof): Overkill for 256-bit entropy recovery code. Deferred to beta.
- One-time tokens generated at registration: Strictly worse — limited supply, storage overhead.
- OPAQUE for PIN reset: Solves a different problem.
- Single token for both PIN reset and blob auth: Unnecessary scope expansion. Different info strings are trivial.

**Schema:**
- `users.reset_token_hash TEXT` — SHA-256(HKDF-derived reset_token), set during registration
- `users.blob_auth_token_hash TEXT` — SHA-256(HKDF-derived blob_auth_token), set during registration

**Accepted risks:**
- Both hashes are commitments to the recovery code. An attacker with DB access who also has both hashes has hashes of HKDF outputs of a 256-bit input — not brute-forceable.
- If recovery code is compromised, attacker can reset PIN AND overwrite blobs. This is by design — recovery code is the root of trust.
```

---

## Edit 7: Decisions Log — New D28 (Random Per-Video Keys)

**File:** `docs/specs/decisions-log.md`
**Location:** After D27

**New entry:**

```
## D28: Random Per-Video Keys

**Decision:** Each video gets a random 32-byte key, wrapped by library_key for the user's own storage, and wrapped per-contact via X25519 (D8) for sharing. Replaces the derived key model (HKDF from library_key + video_id).

**Key lifecycle:**
1. Recording starts → `video_key = random(32)` generated inside Rust vault. Vault holds at most one video_key at a time.
2. `wrapped_video_key = AES-256-GCM(library_key, video_key)` → stored on server alongside video metadata. Format: `[nonce (12 bytes) || ciphertext || auth tag (16 bytes)]` (96-bit random nonce, same pattern as chunk encryption).
3. Per-contact: `contact_wrapped_key = X25519_wrap(contact_pubkey, video_key)` → stored per-contact (D8, D22). Note: video_key is internally held by vault — `wrap_current_video_key()` API does not expose raw key across FFI.
4. Chunk keys derived from video_key: `chunk_key = HKDF-SHA256(video_key, salt=video_id_bytes, info="witness-chunk-{index}")`
5. On playback: unwrap video_key from library_key → derive chunk keys → decrypt chunks

**Why not derived keys:**
Derived model: `video_key = HKDF(library_key, video_id)`. If library_key must rotate (recovery code compromise, contact revocation where contact obtained library_key), ALL video data must be re-encrypted — video_key changes because the input changed. With random keys, library_key rotation means re-wrapping the random video_key blobs with the new library_key. Video data stays untouched. The difference: re-wrap is O(n) small blob operations. Re-encrypt is O(n * video_size) — potentially gigabytes.

**Revocation implications:**
- Contact revocation (D11): unchanged — stop wrapping + delete. Contacts have individually wrapped video_keys (D8), not library_key.
- Library_key rotation (recovery code compromise): re-wrap all wrapped_video_key blobs with new library_key. No video re-encryption. Cheap.

**Storage cost:** One 32-byte wrapped blob per video (encrypted to ~60 bytes with AES-256-GCM overhead). Negligible compared to video data.

**Recovery:** Recover library_key from recovery code → unwrap all wrapped_video_key blobs → full access. Same as before, but requires the wrapped blobs to exist on server (they do — stored alongside video metadata).

**Schema:** Wrapped video key blobs stored in video metadata (e.g., `videos.wrapped_video_key TEXT`).

**Vault constraint:** The vault holds at most one video_key at a time. `generate_video_key()` or `load_video_key()` replaces any previously loaded video_key. This matches the one-active-recording model.

**Accepted risks:**
- If wrapped_video_key blob is corrupted/lost, that video is inaccessible even with library_key. Mitigated: server storage (Cloudflare R2/D1) provides durability. No single-device dependency for key blobs.
- Slightly more complex than derived model. Justified by the revocation and rotation benefits.
```

---

## Edit 8: Architecture Spec — Section 6.4 (PIN Session Token)

**File:** `docs/specs/architecture-overview.md`
**Location:** After existing Section 6.4 content (Evidence Protection PIN), add subsection

**Add after the "Offline implications" paragraph:**

```
### 6.4a PIN Session Token (D26)

The area-gate model requires server-side state to track "user has entered PIN for this area." A PIN session token provides this.

**Token lifecycle:**
1. User taps protected area (e.g., Videos tab) → PIN entry screen
2. User enters PIN → client sends PIN in encrypted request body → server verifies against Argon2id hash
3. Server generates 256-bit random token → stores SHA-256(token) in `pin_sessions` table → returns token in encrypted response body
4. Client holds token in memory (NOT persisted to disk)
5. Subsequent PIN-gated requests: client includes token in encrypted request body → server validates
6. Server refreshes `last_activity` on each valid request (extends 5-minute window)
7. App backgrounds / screen locks / 5-minute timeout → client discards token. Server enforces expiry independently: rejects tokens where `last_activity + 5min < now` regardless of client behavior. Periodic cleanup sweep removes stale sessions.

**Scope:** Global token covers doors 1 (video library) and 2 (trusted contacts). Doors 3 (sign out) and 4 (change PIN) require fresh, dedicated PIN verification — an active session token does NOT satisfy these.

**Invalidation triggers (OR — any one kills the session):**
- App enters background (OS lifecycle event)
- Screen locks (OS lifecycle event)
- 5-minute inactivity (no PIN-gated requests for 5 minutes) — server enforced independently

**Transport:** Token inside encrypted request body (Section 6.2 Cloudflare mitigation). NOT as HTTP header. CDN terminates TLS and sees headers in plaintext. A compromised CDN could replay a header-based token. Inside the encrypted body, CDN sees ciphertext only.

**Server schema:**
```sql
CREATE TABLE pin_sessions (
  session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL,  -- SHA-256(token)
  created_at INTEGER NOT NULL,
  last_activity INTEGER NOT NULL,
  invalidated_at INTEGER  -- null = active
);
```

**Server validation:** All hash comparisons use constant-time comparison to prevent timing side-channels.

**Constraint:** All PIN-gated endpoints accept POST only (request body required for encrypted token transport). No GET endpoints behind the PIN gate.

### 6.4b PIN Reset After Hard Lockout (D27)

When the PIN hard-locks at 10 failed attempts, the user recovers via their recovery code without sending it to the server.

**Protocol:**
1. During J0 (account creation): client derives `reset_token = HKDF-SHA256(recovery_code_bytes, salt="witness-recovery-code-v1", info="reset-token", len=32)`. Server stores `SHA-256(reset_token)` as `users.reset_token_hash`.
2. On hard lockout: user enters recovery code → client re-derives reset_token → client sends `{ reset_token, new_pin }` in encrypted body → server checks account IS in hard-lockout state (`pin_attempts >= 10`) → server verifies SHA-256(reset_token) matches stored hash (constant-time comparison) → server updates pin_hash to Argon2id(new_pin), resets counters.

**Security properties:**
- Recovery code never sent to server (locked constraint maintained)
- reset_token reveals nothing about recovery code (HKDF is a PRF)
- reset_token_hash is not brute-forceable (derived from 256-bit input)
- Generic error on mismatch (no oracle)
- Server rejects reset attempts when account is NOT in hard-lockout state (prevents using reset_token as a PIN bypass)
- All hash comparisons use constant-time comparison
```

---

## Edit 9: Architecture Spec — Section 2.1 (Key Hierarchy) + Section 3.6 (Chunk Encryption)

**File:** `docs/specs/architecture-overview.md`
**Location:** Section 2.1 table, row "Ephemeral"

**Current row:**
> | Ephemeral | Chunk keys, session keys | Memory only | Derived via HKDF, used, zeroed immediately |

**Proposed replacement — split into two rows:**

| Tier | Keys | Storage | Lifecycle |
|------|------|---------|-----------|
| Per-video | Video keys (32 bytes) | Wrapped by library_key on server (D28) | Random, generated at recording start, wrapped for storage + per-contact sharing |
| Ephemeral | Chunk keys, PIN session tokens | Memory only | Chunk keys: derived via HKDF, used, zeroed immediately. Session tokens: random, held in memory for session duration (max 5 min), zeroed on invalidation. |

**Section 3.6 — Chunk Encryption Envelope, key derivation block:**

**Current:**
```
Chunk key = HKDF-SHA256(video_key, salt=video_id_bytes, info="witness-chunk-{index}")
```

**Proposed replacement:**
```
Video key: random(32) — generated per video, wrapped by library_key for storage (D28)
Chunk key = HKDF-SHA256(video_key, salt=video_id_bytes, info="witness-chunk-{index}")
```

---

## Edit 10: Architecture Spec — Section 9.1 (Data Location Matrix)

**File:** `docs/specs/architecture-overview.md`
**Location:** Data Location Matrix, "Video keys" row

**Current:**
> | Video keys (per-recording) | Derived in memory, zeroed | No (wrapped per-contact only) | **NO** |

**Proposed replacement:**
> | Video keys (per-recording) | Rust vault (memory, zeroed after use) | Wrapped by library_key (D28) + wrapped per-contact (D8) | **NO** — wrapped blobs only, not readable by server |

---

## Edit 11: Architecture Spec — Appendix A (Cryptographic Specifications)

**File:** `docs/specs/architecture-overview.md`
**Location:** Appendix A, after the "Key Exchange (Contact Sharing)" section (line ~1127)

**Add new sections:**

```markdown
### Video Key Generation (D28)

| Parameter | Value |
|-----------|-------|
| Generation | 32 bytes cryptographically random (per video) |
| Wrapping | AES-256-GCM with library_key. Format: [nonce (12 bytes) ‖ ciphertext ‖ auth tag (16 bytes)] |
| Server storage | Alongside video metadata (`videos.wrapped_video_key`) |
| Sharing | Wrapped per-contact via X25519 ECDH (D8) |
| Recovery | Unwrapped from library_key after recovery code restores library_key |
| Vault constraint | At most one video_key loaded at a time |

### PIN Session Token (D26)

| Parameter | Value |
|-----------|-------|
| Generation | 256 bits cryptographically random |
| Lifetime | 5 minutes, refreshed on activity |
| Storage | SHA-256(token) in server-side `pin_sessions` table |
| Transport | Inside encrypted request body (CDN-blind) |
| Invalidation | App background OR screen lock OR 5-min timeout (any one) |
| Server enforcement | Server checks `last_activity + 5min < now` independently |
| Validation | Constant-time hash comparison |
| Scope | Doors 1-2 only. Doors 3-4 require fresh PIN verification. |

### PIN Reset Token (D27)

| Parameter | Value |
|-----------|-------|
| Derivation | HKDF-SHA256 |
| IKM | recovery_code_bytes (256 bits) |
| Salt | "witness-recovery-code-v1" (ASCII) |
| Info | "reset-token" (ASCII) |
| Output | 32 bytes |
| Storage | SHA-256(reset_token) in `users.reset_token_hash` |
| Precondition | Account must be in hard-lockout state (`pin_attempts >= 10`) |
| Validation | Constant-time hash comparison |

### Blob Auth Token (D27)

| Parameter | Value |
|-----------|-------|
| Derivation | HKDF-SHA256 |
| IKM | recovery_code_bytes (256 bits) |
| Salt | "witness-recovery-code-v1" (ASCII) |
| Info | "blob-auth-token" (ASCII) |
| Output | 32 bytes |
| Storage | SHA-256(blob_auth_token) in `users.blob_auth_token_hash` |
| Use case | New-device recovery — authorize blob writes before device key exists |
| Scope | Single-use: invalidated after recovery flow completes (device key + blob update). Rate-limited. |
| Validation | Constant-time hash comparison |

### Provenance and Upload Integrity (G4 clarification)

Two separate concerns per chunk:

**1. Provenance signature (inside encrypted chunk):**

| Parameter | Value |
|-----------|-------|
| Algorithm | Ed25519 |
| Signs | Plaintext payload (provenance + video bytes) before encryption (D2, D13) |
| Storage | Inside AES-256-GCM encrypted chunk |
| Purpose | Proves content authenticity and source |

**2. Upload integrity check (transport layer):**

| Parameter | Value |
|-----------|-------|
| Algorithm | SHA-256 |
| Computes | SHA-256(ciphertext) — hash of the encrypted chunk bytes |
| Transport | Content-SHA256 header (base64-encoded) |
| Purpose | Server verifies uploaded ciphertext wasn't corrupted in transit |
| Note | Transport verification only. Not stored. Not a provenance claim. AES-GCM auth tag also provides integrity, but Content-SHA256 catches corruption before the server stores the blob. |
```

---

## Edit 12: Architecture Spec — Amend Section 5.2 (Recovery Blob Endpoints)

**File:** `docs/specs/architecture-overview.md`
**Location:** Section 5.2, after the API line

**Current:**
> **API:** `PUT /recovery/blobs/contacts` + `GET /recovery/blobs` returns both.

**Proposed replacement:**
> **API:** `PUT /recovery/blobs/contacts` + `GET /recovery/blobs` returns both.
>
> **Protection (G2):** `PUT /recovery/blobs/*` requires device key signature (D16) or valid PIN session token (D26). Password-only access enables blob overwrite attack: attacker who knows victim's password could overwrite the recovery blob, destroying the victim's ability to recover their library key on a new device. This is evidence destruction without needing the PIN or device key.
>
> **Edge case — J6 recovery on new device:** User has no device key (new device, keys not yet generated). Flow: authenticate with email+password → enter recovery code → client derives blob_auth_token via HKDF (D27, `info="blob-auth-token"`) → server verifies SHA-256(blob_auth_token) against stored hash (constant-time, rate-limited) → server issues temporary authorization scoped to blob operations only (single-use, invalidated after recovery flow completes) → user registers new device key → updates recovery blobs → subsequent blob updates require device key signature.

---

## Edit 13: Tech Plan — Phase 0.3 Schema

**File:** `docs/planning/m1-tech-plan.md`
**Location:** Phase 0.3 section, under "Add (D20)" block

**Add after existing D20 columns:**

```
**Add (D26 — PIN session token):**
- New table `pin_sessions`:
  - `session_id TEXT PRIMARY KEY`
  - `user_id TEXT NOT NULL REFERENCES users(id)`
  - `token_hash TEXT NOT NULL` — SHA-256(token)
  - `created_at INTEGER NOT NULL`
  - `last_activity INTEGER NOT NULL`
  - `invalidated_at INTEGER` — null = active

**Add (D27 — PIN reset + blob auth):**
- `users.reset_token_hash TEXT` — SHA-256(HKDF-derived reset_token), set during registration
- `users.blob_auth_token_hash TEXT` — SHA-256(HKDF-derived blob_auth_token), set during registration

**Hard-lockout representation:** `pin_attempts >= 10` is the authoritative hard-lock check. Escalating lockouts (attempts 6-9) use `pin_locked_until` as a future timestamp. Hard lockout at 10 is permanent until recovery code reset — `pin_attempts >= 10` is the gate, not `pin_locked_until`.

**Add (D28 — random per-video keys):**
- `videos.wrapped_video_key TEXT` — video key wrapped by library_key (AES-256-GCM)
```

---

## Edit 14: Tech Plan — Phase 1.2 (CryptoVault)

**File:** `docs/planning/m1-tech-plan.md`
**Location:** Phase 1.2, CryptoVault API

**Replace `derive_video_key` and `derive_chunk_key` with:**

```
  - generate_video_key() → WrappedVideoKey  // Random 32 bytes, wrapped with library_key, returned for server storage. Replaces any previously loaded video_key.
  - load_video_key(wrapped_key: Vec<u8>) → internally stored  // Unwrap with library_key for playback. Replaces any previously loaded video_key.
  - derive_chunk_key(video_id: &str, index: u32) → internally stored  // HKDF from loaded video_key
  // Vault holds at most one video_key at a time. generate/load replaces previous.
```

**Replace test scenario "Key derivation produces deterministic output for same inputs" with:**

```
- `generate_video_key()` → returns wrapped blob, raw key NOT accessible outside vault
- `load_video_key(wrapped)` with correct library_key → video_key loaded internally
- `load_video_key(wrong_wrapped)` → CryptoError
- After `generate_video_key()`, chunk key derivation works
- Different `generate_video_key()` calls → different random keys (not deterministic from library_key)
- Chunk key derivation IS deterministic for same video_key + video_id + index
- Second `generate_video_key()` replaces first — old video_key zeroed
```

---

## Edit 15: Tech Plan — Phase 1.3 (Chunk Processing)

**File:** `docs/planning/m1-tech-plan.md`
**Location:** Phase 1.3, pipeline description

**Add clarification after pipeline step 1:**

```
Note on two-signature model (G4):
- **Provenance signature:** Ed25519 sign(plaintext_payload) — computed by native (Hardware Keystore) or Rust vault. Signature bytes passed into process_chunk() and included inside the encrypted payload.
- **Upload integrity:** After process_chunk() returns encrypted bytes, native computes Content-SHA256 = base64(SHA-256(ciphertext)) and includes as HTTP header on upload. Server verifies hash matches uploaded bytes. This is transport verification, not provenance.
```

---

## Edit 16: Tech Plan — Phase 5.1 (PIN Verification)

**File:** `docs/planning/m1-tech-plan.md`
**Location:** Phase 5.1, after rate limiting paragraph

**Add:**

```
**PIN session token (D26):**
On successful PIN verification, server generates 256-bit random token, stores SHA-256(token) in `pin_sessions`, returns token in encrypted response body. Client holds token in memory only (not persisted). Subsequent PIN-gated requests include token in encrypted body. Server validates token (constant-time hash comparison) AND checks `last_activity + 5min >= now` (server-side enforcement, independent of client behavior). Refreshes last_activity on valid request.

**Token scope:** Covers doors 1 (video library) and 2 (trusted contacts). Doors 3 (sign out) and 4 (change PIN) require fresh PIN verification — active session token does not satisfy.

**Transport:** All PIN-gated endpoints are POST-only (encrypted body required). No GET endpoints behind the PIN gate. Server decrypts body → extracts token → validates → processes request.

**Invalidation:** Client discards token on app background, screen lock, or 5-minute idle. Server enforces expiry independently: rejects tokens where `last_activity + 5min < now`. Periodic cleanup sweep removes stale sessions.

**PIN reset endpoint (D27):**
`POST /auth/pin/reset` — accepts `{ reset_token, new_pin }` in encrypted body. Server first checks account IS in hard-lockout state (`pin_attempts >= 10`) — rejects if not locked out. Then verifies SHA-256(reset_token) against stored hash (constant-time comparison). On match: update pin_hash to Argon2id(new_pin), reset pin_attempts to 0, clear pin_locked_until. On mismatch: generic error. Rate-limited (prevent brute-force of reset_token — though 256-bit input makes this academic).

**Test scenarios (additions):**
- Correct PIN → session token returned in encrypted response
- Token in subsequent request → operation proceeds
- Token covers both video library and contacts (global scope, doors 1-2)
- Sign-out with active session token → still requires fresh PIN (door 3 one-shot)
- Change-PIN with active session token → still requires fresh PIN (door 4 one-shot)
- Expired token (5 min) → rejected by server, must re-enter PIN
- Client sends stale token after background → server rejects (server-side enforcement)
- App backgrounds → token discarded by client → next request fails → PIN re-entry
- PIN reset with correct reset_token when locked out → new PIN set, counters reset
- PIN reset with correct reset_token when NOT locked out → rejected (lockout precondition)
- PIN reset with wrong reset_token → rejected, generic error
```

---

## Edit 17: Tech Plan — Phase 5.3 (Delete Evidence)

**File:** `docs/planning/m1-tech-plan.md`
**Location:** Phase 5.3, step 5

**Current:**
> 5. App sends: auth token (header) + device signature (header) + PIN session token (header) + video ID

**Proposed replacement:**
> 5. App sends: auth token (header) + device signature (header) + encrypted body containing PIN session token + video ID

---

## Edit 18: Tech Plan — Phase 5.4 (Recovery Blob Endpoints)

**File:** `docs/planning/m1-tech-plan.md`
**Location:** Phase 5.4

**Add after existing content:**

```
**Protection (G2):** Add `requireDeviceSignature()` or `requirePinSession()` middleware to `PUT /recovery/blobs/*`. Same pattern as delete operations. Blocks password-only blob overwrite attack.

**Edge case — new device recovery:** User authenticating on new device has no device key. Client derives blob_auth_token from recovery code via HKDF (D27, `info="blob-auth-token"`). Server verifies SHA-256(blob_auth_token) against stored hash (constant-time, rate-limited). On match: issue temporary authorization scoped to blob operations only (single-use, invalidated after the recovery flow completes — device key registered AND recovery blobs updated). This is NOT the same token as reset_token — separate HKDF info string prevents scope creep (D27).
```

---

## Edit 19: Architecture Spec — Section 13 (Feature-to-Architecture Map) [NEW in v2]

**File:** `docs/specs/architecture-overview.md`
**Location:** Section 13 table, "Video encryption" row (line ~963)

**Current:**
> | Video encryption | AES-256-GCM per chunk, HKDF-derived chunk keys | `ChunkEncryptor.kt`, `KeyManager.kt` | Implemented |

**Proposed replacement:**
> | Video encryption | AES-256-GCM per chunk, random per-video keys (D28) wrapped by library_key, HKDF-derived chunk keys from video_key | Rust vault (`generate_video_key`, `derive_chunk_key`) | Needs update — migrate to random video keys + Rust vault |

**Also in Section 13 table, "Destructive action PIN" row (line ~971):**

**Current:**
> | Destructive action PIN | Server-verified PIN, rate-limited, no biometric (D20) | N/A | GAP -- M1 scope |

**Proposed replacement:**
> | Evidence protection PIN | Server-verified PIN, rate-limited, no biometric (D20). PIN session token (D26). PIN reset via HKDF commitment (D27). | N/A | GAP — M1 scope |

---

## Edit 20: Architecture Spec — Appendix A "Key Derivation (Chunk Keys)" [NEW in v2]

**File:** `docs/specs/architecture-overview.md`
**Location:** Appendix A, "Key Derivation (Chunk Keys)" section (line ~1097)

**Current:**
```
### Key Derivation (Chunk Keys)

Algorithm: HKDF-SHA256
IKM:       Video key (32 bytes)
Salt:      video_id (32 bytes, ensures unique chunk keys per video even with same IKM)
Info:      "witness-chunk-{index}"
Output:    32 bytes
```

**Proposed replacement:**
```
### Key Derivation (Chunk Keys)

Algorithm: HKDF-SHA256
IKM:       Video key (32 bytes, random per video — see D28)
Salt:      video_id (32 bytes, ensures unique chunk keys per video)
Info:      "witness-chunk-{index}"
Output:    32 bytes

Note: Video key is random (D28), NOT derived from library_key. See "Video Key Generation (D28)" section above.
```

---

## Edit 21: Architecture Spec — D20 Area-Gate Table [NEW in v2]

**File:** `docs/specs/architecture-overview.md`
**Location:** Section 6.4, D20 area-gate table (line ~556)

**Current:**
```
| Door | What it protects | Session behavior |
|------|-----------------|-----------------|
| 1. Video library | Browse, view, play, export, delete (with confirmation) | PIN once to enter. All actions flow freely inside. Session ends on navigate away. |
| 2. Trusted contacts | Add, revoke, manage contacts | PIN once to enter. Session ends on navigate away. |
| 3. Sign out | Kills uploads, wipes local vault | One-shot PIN check. |
| 4. Change PIN | Update PIN | One-shot. Requires current PIN. |
```

**Proposed replacement:**
```
| Door | What it protects | Session behavior |
|------|-----------------|-----------------|
| 1. Video library | Browse, view, play, export, delete (with confirmation) | PIN once → server issues session token (D26). All actions use token. Token invalidates on app background OR screen lock OR 5-min timeout. |
| 2. Trusted contacts | Add, revoke, manage contacts | PIN once → server issues session token (D26). Same invalidation rules. |
| 3. Sign out | Kills uploads, wipes local vault | One-shot PIN check — active session token does NOT satisfy. Requires fresh PIN. |
| 4. Change PIN | Update PIN | One-shot — active session token does NOT satisfy. Requires current PIN (fresh verification). |
```

**Rationale for change:** The v1 table said "Session ends on navigate away" which contradicted the global token design (D26). With a global token, the session covers doors 1-2 and invalidates on app background/screen lock/timeout — not on navigating between areas. "Navigate away" as an invalidation trigger was from the pre-D26 model and is now stale. Doors 3-4 explicitly require fresh PIN verification for safety — sign-out is irreversible and change-PIN must verify current PIN.

---

## Edit 22: Tech Plan — Phase 1.4 + 4.3 + 6.1 (wrap_video_key API) [EXPANDED in v3]

**File:** `docs/planning/m1-tech-plan.md`

**Location 1 — Phase 1.4, `wrap_video_key` function signature (line ~403):**

**Current:**
```
wrap_video_key(
  vault: &CryptoVault,
  contact_pubkey: Vec<u8>,  // Contact's X25519 public key
  video_key: Vec<u8>,       // 32-byte video key to wrap
) → WrappedKey               // Encrypted video key for this contact
```

**Proposed replacement:**
```
wrap_current_video_key(
  vault: &CryptoVault,
  contact_pubkey: Vec<u8>,  // Contact's X25519 public key
) → WrappedKey               // Encrypted video key for this contact
  // Uses the currently loaded video_key inside the vault.
  // Raw video_key does NOT cross FFI boundary.

unwrap_contact_video_key(
  vault: &CryptoVault,
  wrapped_key: Vec<u8>,     // Contact-wrapped video key from inbox
) → ()                       // Loads video_key into vault (same as load_video_key)
  // Unwraps via X25519 ECDH with vault's private key.
  // Video key stays inside vault — NOT returned as raw bytes.
```

**Rationale:** With random per-video keys (D28), the vault generates and holds the video_key internally. The previous `wrap_video_key` API took `video_key: Vec<u8>` as a parameter from the native side, meaning the raw video key would cross the FFI boundary. The previous `unwrap_video_key` returned raw `Vec<u8>`, also leaking the key. Both now keep the video key vault-internal.

**Location 2 — Phase 4.3 (line ~923-925):**

**Current:**
> On each chunk upload, automatically wrap video key to all trusted contacts' X25519 public keys (D22). Use Rust vault `wrap_video_key()` for each contact.
> Modify `UploadManager`: after uploading encrypted chunk, call `wrap_video_key()` for each contact, then `POST /video_inbox` with wrapped keys.

**Proposed replacement:**
> On each chunk upload, automatically wrap video key to all trusted contacts' X25519 public keys (D22). Use Rust vault `wrap_current_video_key()` for each contact — video key stays inside the vault, never crosses FFI.
> Modify `UploadManager`: after uploading encrypted chunk, call `wrap_current_video_key()` for each contact, then `POST /video_inbox` with wrapped keys.

**Location 3 — Phase 6.1 D22 reference (if distinct from 4.3):**

Same change: `wrap_video_key()` → `wrap_current_video_key()` with note that video key never crosses FFI.

---

## Edit 23: Tech Plan — Phase 5.5 (PIN Setup and Entry) [NEW in v3]

**File:** `docs/planning/m1-tech-plan.md`
**Location:** Phase 5.5, test scenarios and verify line (lines ~1105-1116)

**Current test scenarios:**
```
- Setup 4-digit PIN → accepted
- Setup 6-digit PIN → accepted
- Setup 3-digit PIN → rejected (minimum 4)
- Tap Videos tab without PIN → PIN entry screen shown
- Enter correct PIN → library accessible, all actions (view, export, delete) work without re-entering PIN
- Navigate away from library → PIN required again on return
- Tap Trusted Contacts without PIN → PIN entry screen shown
- Tap Sign Out → PIN entry screen shown
- Wrong PIN → error message, counter visible

**Verify:** Set PIN on both platforms, verify all 4 area gates work, verify session ends on navigate away
```

**Proposed replacement:**
```
- Setup 4-digit PIN → accepted
- Setup 6-digit PIN → accepted
- Setup 3-digit PIN → rejected (minimum 4)
- Tap Videos tab without PIN → PIN entry screen shown
- Enter correct PIN → library accessible, all actions (view, export, delete) work without re-entering PIN
- Navigate from Videos to Contacts → same session token covers both, no re-entry (D26 global scope)
- App backgrounds → session token discarded → return to app → PIN required (D26 invalidation)
- Screen locks → session token discarded → unlock → PIN required (D26 invalidation)
- Wait 5 minutes idle → session token expired server-side → next request requires PIN re-entry
- Tap Trusted Contacts without PIN → PIN entry screen shown
- Tap Sign Out → PIN entry screen shown (even with active session token — door 3 one-shot)
- Tap Change PIN → PIN entry screen shown (even with active session token — door 4 one-shot)
- Wrong PIN → error message, counter visible

**Verify:** Set PIN on both platforms, verify all 4 area gates work, verify D26 session token invalidation on background/lock/timeout, verify doors 3-4 require fresh PIN regardless of active token
```

---

## Edit 24: Tech Plan — Phase 1.5 (Recovery Module HKDF Functions) [NEW in v3]

**File:** `docs/planning/m1-tech-plan.md`
**Location:** Phase 1.5, after existing FFI API (line ~450)

**Add to the FFI-exposed API:**

```
// Exposed over FFI (native can call):
derive_reset_token(code: &str) → Vec<u8>         // HKDF-SHA256(recovery_code_bytes, salt="witness-recovery-code-v1", info="reset-token", len=32)
derive_blob_auth_token(code: &str) → Vec<u8>     // HKDF-SHA256(recovery_code_bytes, salt="witness-recovery-code-v1", info="blob-auth-token", len=32)
  // Both return raw 32-byte tokens. Native hashes them (SHA-256) before sending to server during J0.
  // During PIN reset (J6 lockout), native sends raw reset_token in encrypted body.
  // During new-device recovery (J6), native sends raw blob_auth_token in encrypted body.
```

**Add test scenarios:**
```
- derive_reset_token(code) → 32 bytes, deterministic for same code
- derive_blob_auth_token(code) → 32 bytes, deterministic for same code
- derive_reset_token(code) ≠ derive_blob_auth_token(code) (different info strings → different outputs)
- derive_reset_token(wrong_code) → different 32 bytes (HKDF is a PRF)
```

---

## Edit 25: Tech Plan — Phase 5.6 (Recovery Code + Recovery Flow) [NEW in v3]

**File:** `docs/planning/m1-tech-plan.md`
**Location:** Phase 5.6, J0 and J6 descriptions (lines ~1125-1127)

**Current J0 description (line ~1125):**
> J0: Display Crockford Base32 recovery code during onboarding with guided storage instructions. Recommend password manager. Warn against shared accounts and plaintext storage.

**Proposed replacement:**
> J0: Display Crockford Base32 recovery code during onboarding with guided storage instructions. Recommend password manager. Warn against shared accounts and plaintext storage. **D27 token derivation:** During J0, after generating the recovery code, native calls `derive_reset_token(code)` and `derive_blob_auth_token(code)` (Phase 1.5 API), hashes both outputs with SHA-256, and includes `reset_token_hash` + `blob_auth_token_hash` in the registration request alongside the PIN hash and wrapped library key blob.

**Current J6 description (line ~1127):**
> J6: Recovery flow on new device. Enter recovery code → native passes encrypted blob + recovery code to `vault.initialize_from_recovery()` → Rust decrypts internally → vault initialized → contact backup blob also decrypted inside Rust → full access restored. Raw library key never in native memory.

**Proposed replacement:**
> J6: Recovery flow on new device. Enter recovery code → native passes encrypted blob + recovery code to `vault.initialize_from_recovery()` → Rust decrypts internally → vault initialized → contact backup blob also decrypted inside Rust → full access restored. Raw library key never in native memory. **G2 blob auth:** Before writing updated recovery blobs (with new device key), native derives `blob_auth_token` from recovery code (Phase 1.5 API), sends it in encrypted body to server for temporary blob write authorization (D27). Server verifies, grants single-use blob access. After new device key is registered, subsequent blob updates use device key signature.

**Add test scenarios:**
```
- J0: registration payload includes reset_token_hash and blob_auth_token_hash
- J6: new device → enter recovery code → blob_auth_token derived → server grants temp blob access → device key registered → blob access via device key
- J6: wrong recovery code → blob_auth_token mismatch → blob write rejected
```

---

## Edit 26: Architecture Spec — Section 5.3 (Device Loss Recovery Flow) [NEW in v3]

**File:** `docs/specs/architecture-overview.md`
**Location:** Section 5.3, recovery flow diagram (lines ~473-485)

**Current:**
```
Lost device
  --> New device
  --> Login (email + password --> API access)
  --> Enter recovery code
  --> Server sends encrypted blobs
  --> Client decrypts locally
  --> Library key restored
  --> Contact metadata restored (inbox_ids, pubkeys, revoke_tokens)
  --> Generate new X25519 keypair
  --> Generate new Ed25519 signing key
  --> Full access to own videos
```

**Proposed replacement:**
```
Lost device
  --> New device
  --> Login (email + password --> API access)
  --> Enter recovery code
  --> Server sends encrypted blobs (GET — no device key needed for reads)
  --> Client decrypts locally (library key + contact metadata)
  --> Library key restored
  --> Contact metadata restored (inbox_ids, pubkeys, revoke_tokens)
  --> Derive blob_auth_token from recovery code (D27, info="blob-auth-token")
  --> Server verifies blob_auth_token → grants temporary blob write access
  --> Generate new X25519 keypair
  --> Generate new Ed25519 signing key
  --> Register new device key with server
  --> Update recovery blobs with new device key wrapping (blob_auth_token authorization)
  --> blob_auth_token authorization invalidated (recovery flow complete: device key + blobs updated)
  --> Subsequent blob writes require device key signature (G2)
  --> Full access to own videos
```

---

## Edit 27: Architecture Spec — Header Decision Count [NEW in v3]

**File:** `docs/specs/architecture-overview.md`
**Location:** Line ~4, "Source of truth" line

**Current:**
> **Source of truth:** `docs/specs/decisions-log.md` (24 decisions + cross-cutting decisions from CTO Sessions 1-3 and product sessions)

**Proposed replacement:**
> **Source of truth:** `docs/specs/decisions-log.md` (28 decisions (D1-D28) + cross-cutting decisions from CTO Sessions 1-3 and product sessions)

---

## Edit 28: Architecture Spec — Appendix A "Content Encryption" [NEW in v3]

**File:** `docs/specs/architecture-overview.md`
**Location:** Appendix A, "Content Encryption" section (line ~1088-1095)

**Current:**
```
### Content Encryption

Algorithm: AES-256-GCM
Key size:  256 bits (per-video, HKDF-derived per-chunk)
Nonce:     96 bits (random per chunk)
Auth tag:  128 bits
```

**Proposed replacement:**
```
### Content Encryption

Algorithm: AES-256-GCM
Key size:  256 bits (random per-video key (D28), HKDF-derived per-chunk)
Nonce:     96 bits (random per chunk)
Auth tag:  128 bits
```

---

## Edit 29: PRD — Header Decision Count [NEW in v3-final]

**File:** `docs/prd/2026-02-09-prototype-prd.md`
**Location:** Near top of document, decision count reference

**Current:**
> 24 decisions locked

**Proposed replacement:**
> 28 decisions locked (D1-D28)

---

## Changes NOT Made (with rationale)

1. **D11 (Revocation model) not amended.** D11 describes contact revocation which is unchanged — contacts have individually wrapped video_keys (D8), not library_key. Library_key rotation is a separate operation (user-initiated, e.g., after recovery code compromise) covered by D28.

2. **D8 (Contact sharing model) not amended.** Per-contact X25519 wrapping works the same with random video keys. Only the source of the video key changes (random vs derived), not how it's wrapped for contacts.

3. **Architecture spec Section 4.1a (D22 before-the-fact sharing) not amended.** The sharing mechanism is unchanged — video keys wrapped per-contact on upload. The video key is now random instead of derived, but the wrapping operation is identical.

4. **G5 stays OPEN.** M2 gate — not relevant to this documentation pass.

---

## Cross-Document Consistency Checklist

After applying edits, verify:

**PRD:**
- [ ] R18 references D26 and D27. Mentions one-shot for doors 3-4.
- [ ] R9 references G2 protection, D27 blob_auth_token (not reset_token), and D26
- [ ] J0 server behavior mentions reset_token_hash AND blob_auth_token_hash
- [ ] Gates table shows G1-G4 CLOSED, G5 OPEN
- [ ] Header says "28 decisions locked" (not 24)

**Decisions Log:**
- [ ] D26, D27, D28 present with full rationale (no D25 collision)
- [ ] D26 specifies doors 3-4 one-shot, constant-time comparison
- [ ] D27 uses `pin_attempts >= 10` (not `pin_locked = true`), salt is `witness-recovery-code-v1`
- [ ] D27 includes blob_auth_token single-use scope and recovery code rotation note
- [ ] D28 includes nonce format for wrapped_video_key and vault single-key constraint

**Architecture Spec:**
- [ ] Header says "28 decisions" (not 24)
- [ ] Section 2.1 key hierarchy: Per-video + Ephemeral rows with correct lifecycle descriptions
- [ ] Section 3.6 shows random video_key → HKDF chunk_key
- [ ] Section 5.2 includes G2 blob protection with blob_auth_token (constant-time, rate-limited, single-use)
- [ ] Section 5.3 recovery flow includes blob_auth_token derivation step
- [ ] Section 6.4 D20 area-gate table: D26 token model, no "navigate away", doors 3-4 explicitly one-shot
- [ ] Section 6.4a matches D26 (scope, constant-time, server enforcement)
- [ ] Section 6.4b matches D27 (salt, `pin_attempts >= 10`, constant-time)
- [ ] Section 9.1 data location matrix updated for per-video keys
- [ ] Section 13 feature map: video encryption + evidence protection PIN rows updated
- [ ] Appendix A Content Encryption: "random per-video key (D28)"
- [ ] Appendix A Key Derivation: "random per video — see D28"
- [ ] Appendix A new sections: video key gen, session token, reset token, blob auth token, G4 clarification
- [ ] All Appendix A tables include constant-time validation where applicable

**Tech Plan:**
- [ ] Phase 0.3: pin_sessions table, reset_token_hash, blob_auth_token_hash, wrapped_video_key, hard-lockout note
- [ ] Phase 1.2: generate/load_video_key (not derive), vault single-key constraint
- [ ] Phase 1.3: two-signature model clarification
- [ ] Phase 1.4: wrap_current_video_key + unwrap_contact_video_key (both vault-internal, no FFI leak)
- [ ] Phase 1.5: derive_reset_token() and derive_blob_auth_token() functions + test scenarios
- [ ] Phase 4.3: wrap_current_video_key() (not wrap_video_key())
- [ ] Phase 5.1: session token with server-side enforcement, doors 3-4 one-shot, reset endpoint with `pin_attempts >= 10` precondition, constant-time
- [ ] Phase 5.3: encrypted body (not header) for PIN session token
- [ ] Phase 5.4: G2 blob protection with blob_auth_token (not reset_token), constant-time, rate-limited, single-use
- [ ] Phase 5.5: test scenarios use D26 model (background/lock/timeout invalidation, NOT navigate away), doors 3-4 one-shot tests
- [ ] Phase 5.6: J0 includes HKDF token derivation + hash submission; J6 includes blob_auth_token step
- [ ] Phase 6.1: wrap_current_video_key()

**Cross-cutting:**
- [ ] No remaining references to "derived video keys" or "HKDF(library_key, video_id)" for video key generation
- [ ] HKDF for chunk keys still references video_key (now random) as IKM — unchanged
- [ ] reset_token and blob_auth_token are separate tokens with separate HKDF info strings — no scope creep
- [ ] All HKDF salt strings are `witness-recovery-code-v1` (not `witness-pin-reset-v1`)
- [ ] Server-side enforcement of token expiry is explicit (not relying on client)
- [ ] PIN reset endpoint has lockout precondition (`pin_attempts >= 10`, not `pin_locked = true`)
- [ ] All hash comparisons specify constant-time
- [ ] blob_auth_token is single-use (invalidated after recovery flow completes — device key + blob update, NOT just registration)
- [ ] Doors 3 (sign out) and 4 (change PIN) require fresh PIN verification regardless of active session token
- [ ] No raw video_key crosses FFI boundary — generate/load/wrap/unwrap all vault-internal
