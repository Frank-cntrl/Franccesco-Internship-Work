# Witness M1 — Technical Plan

**Date:** 2026-02-10
**Status:** Approved (2026-02-10). Reformatted for `/iterative:implementing` consumption.
**PRD:** `docs/prd/2026-02-09-prototype-prd.md`
**Architecture:** `docs/specs/architecture-overview.md`
**Decisions:** `docs/specs/decisions-log.md`

## Overview

M1 is the architecture proof: Rust shared crypto core, both platforms (Android + iOS), all 9 user journeys (J0-J8), internal testers (the team + family).

The existing Android codebase has ~97 Kotlin files and a working recording pipeline (camera → fMP4 → encrypt → upload → playback). The backend is a Cloudflare Workers app with auth, inbox, and sharing routes. No iOS code exists. No Rust code exists in the main project (spike is in a separate worktree).

**What we're building:**
1. A Rust shared crypto core (D24) that owns all key material and crypto operations
2. Android app refactored to use Rust vault instead of Kotlin crypto
3. A new iOS app sharing the same Rust crypto core
4. Backend updates for D20 (PIN), D22 (before-the-fact sharing), capability-based inboxes
5. Both platforms complete all 9 journeys end-to-end (J0-J8)

**Scope change from original PRD:** M1 now includes both Android and iOS (PRD had M1=Android, M2=both). Rationale: the team has one Galaxy S9 and all-iOS family devices. Cross-platform sharing (Android sharer → iOS contact) is a stronger architecture proof than emulator testing. D24 (Rust shared core) makes this viable — crypto is written once.

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                    Rust Crypto Core                  │
│  ┌──────────┐ ┌──────────┐ ┌───────────┐           │
│  │CryptoVault│ │ChunkProc │ │ Recovery  │           │
│  │ - X25519  │ │ - Sign   │ │ - Crockford│          │
│  │ - LibKey  │ │ - Encrypt│ │ - Wrap/   │           │
│  │ - ChunkKey│ │ - Package│ │   Unwrap  │           │
│  │ - Zeroize │ │          │ │           │           │
│  └──────────┘ └──────────┘ └───────────┘           │
│              UniFFI (Kotlin + Swift)                 │
└────────────┬──────────────────────┬─────────────────┘
             │                      │
   ┌─────────▼──────────┐ ┌───────▼──────────────┐
   │    Android (Kotlin)  │ │     iOS (Swift)       │
   │ - Camera2/MediaCodec │ │ - AVFoundation        │
   │ - Hardware Keystore   │ │ - CryptoKit (sw Ed25519)│
   │ - OkHttp upload      │ │ - URLSession upload   │
   │ - ExoPlayer playback │ │ - AVPlayer playback   │
   │ - Material UI        │ │ - SwiftUI             │
   └─────────┬────────────┘ └───────┬───────────────┘
             │                      │
   ┌─────────▼──────────────────────▼─────────────────┐
   │           Cloudflare Workers Backend              │
   │ - Hono (TypeScript)  - D1 (SQLite)  - R2 (blobs) │
   │ - Auth + JWT         - Inboxes      - Chunks      │
   │ - PIN verification   - Key wrapping - Recovery     │
   └──────────────────────────────────────────────────┘
```

**FFI boundary (what crosses / what stays):**
- Native → Rust: raw video bytes, Ed25519 signature bytes, provenance fields, public keys, encrypted blobs (ciphertext), recovery code string (user input), cache key (from ESP/Keychain, on subsequent launches)
- Rust → Native: encrypted chunk bytes, public keys, recovery code string (display only, at generation), CacheBundle (encrypted_cache_blob + cache_key, on first login)
- NEVER crosses: library key, X25519 private keys, shared secrets, derived chunk keys

**Cache key bootstrap (summary — Phase 2.3 implements the full lifecycle):**

1. **First login** (recovery code entered once): Native passes encrypted library key blob + recovery code string → Rust decrypts internally → generates random cache key → re-encrypts library key with cache key → returns `CacheBundle { encrypted_cache_blob, cache_key }` to native. Native persists both in ESP/Keychain.
2. **Subsequent launches** (no user interaction): Native reads cache_key + encrypted_cache_blob from ESP/Keychain → passes to Rust → Rust decrypts → vault operational.

**Security guarantee:** The raw library key NEVER exists in native (managed/GC'd) memory. The cache key (NOT the library key) briefly touches managed memory during the ESP/Keychain → JNI/Swift → Rust handoff — this is the universal industry pattern (Signal, 1Password, Bitwarden, Element). See `docs/research/2026-02-10-vault-bootstrap-research.md` for full analysis.

---

## Execution Model

Each phase uses the appropriate skill from the iterative-engineering toolkit. Skills are Claude Code agent modes invoked via slash commands that constrain the agent's approach: `research` gathers information without writing code, `spike` produces throwaway code to answer a question, `implementing` produces production code with tests, and `code-review` audits before merge.

| Phase | Skill | Rationale |
|-------|-------|-----------|
| 0.2a iOS research | `/iterative:research` | Answers that can be **found** (docs, APIs, precedent) |
| 0.2b iOS spike | `/iterative:spike` | Answers that must be **built and experienced** (compile, run, test) |
| 0.1, 0.3, 1-7 | `/iterative:implementing` | Implementation from locked decisions |
| Pre-PR | `/iterative:code-review` | Review before merging each phase |

**Parallel execution timeline with effort estimates** (assumes agentic development with human review of security-critical paths, per PRD):

```
Week 1:
  0.0 Test infrastructure (half day) ────┐
  0.1 Security baseline (half day) ──────┤── All four run in parallel
  0.2a iOS research (half day) ──────────┤
  0.3 Backend schema migration (half day)┘
  0.2b iOS spike (2-3 days) ────────────── Starts after 0.2a, uses minimal Rust stub
  Phase 1: Rust core (3-4 days) ────────── Starts after 0.1, runs parallel with 0.2b

Week 2:
  Phase 2: Android integration (2-3 days)── Depends on Phase 1
  Phase 3: iOS app (2-3 days) ─────────── Depends on Phase 1 + 0.2b spike pass
  Phase 4: Sharing (2-3 days) ─────────── Depends on Phase 2+3

Week 3:
  Phase 5: PIN + recovery (3-4 days) ──── Depends on Phase 4
  Phase 6: Quick-start, export, bg (1-2 days) ── Depends on Phase 2+3
  Phase 7: Integration + validation (2-3 days) ── Depends on all above
```

**Total estimate:** ~3.5 weeks. **Critical path:** Phase 0 → Phase 1 → Phase 2/3 → Phase 4 → Phase 5 → Phase 7. Phase 5 expanded during review (5.7 sign-out flow, 5.8 contact backup blob lifecycle). iOS is the risk — if spike reveals blockers, Android M1 ships alone and iOS joins at M2.

**Scope cut levers** (if behind schedule): (1) Drop iOS from M1 (biggest savings — ~4-5 days). (2) Defer Phase 6.0 hold-to-stop to simple tap-to-stop. (3) Defer Phase 6.1 quick-start widget to M2. (4) Simplify Phase 7.4 profiling to crypto-blocks-recording check only.

---

## M1 UI Philosophy

M1 validates architecture and flow, not visual design. Design is working on UX in parallel — M2 integrates it.

| Layer | M1 | M2 |
|-------|----|----|
| 1. Rust core | Build + validate | Stable |
| 2. Backend | Build + validate | Stable |
| 3. Platform services (camera, upload, Keychain) | Build + validate | Stable |
| 4. ViewModels / state management | Build + validate | Stable |
| 5. Views (screens, layouts, brand) | **Functional minimum** | **Design integration** |

**Both platforms use MVVM:** Android = Compose + ViewModel, iOS = SwiftUI + ObservableObject. The ViewModel layer is the stable contract. At M2, design replaces the View layer without touching ViewModels or below.

**Default:** Stock components, no custom styling, no animations, no brand treatment.

**Exceptions (formatting matters for validation):**
- **Recovery code display (J0, J6):** Must render 13x4 grouped Crockford Base32 clearly. A badly formatted code causes write-down errors — that's a validation failure, not a polish issue. Use monospace font, clear group separators, adequate spacing.
- **PIN entry (J0, area gates):** Must have large touch targets for numeric input. Users enter PINs under stress (shaking hands, adrenaline). Use platform-native PIN input with full-width number pad, not a text field. PIN gates video library, trusted contacts, sign out, and change PIN (D20 area-gate model).

All other screens: stock components, functional minimum.

---

## Phase 0: Foundation

Security baseline fixes + test infrastructure + iOS research/spike + schema migration. These must complete before feature work.

#### 0.0 Test infrastructure setup

**Depends on:** none (runs in parallel with 0.1, 0.2a, 0.3)
**Skill:** `/iterative:implementing`
**Files:** `scripts/verify.sh`, `rust/witness-core/Cargo.toml` (proptest dep), `test-vectors/crypto-interop.json` (scaffold)

Set up the verification stack that all agents depend on. See `docs/process/execution-model.md` Section 8 for full spec.

1. **`scripts/verify.sh`** — Local CI script running all verification layers (build, lint, test, invariant, integration). Every agent runs this before committing.
2. **`proptest` dependency** — Add to Rust crate for property-based testing (Phase 1 uses it).
3. **Test vector scaffold** — `test-vectors/crypto-interop.json` with structure for cross-platform vectors. Phase 1 populates it.
4. **Invariant test directories** — Create `tests/invariants/` subdirectories in each project root.
5. **Conformance directory** — Create `docs/conformance/` for per-task conformance statements.
6. **Escalation directory** — Create `docs/escalations/` for structured escalation notes.

**Test scenarios:**
- `scripts/verify.sh` runs end-to-end (initially just Rust build + clippy since no other projects exist yet)
- Script exits non-zero on any layer failure

**Verify:** Run `scripts/verify.sh` — passes with empty project scaffold

---

#### 0.1 Fix IS_PRODUCTION security controls

**Depends on:** none
**Skill:** `/iterative:implementing`
**Files:** `witness-validation/backend/src/config/environment.ts`, `witness-validation/backend/src/config/environment.test.ts`

Backend audit NEW-13 (CRITICAL). `IS_PRODUCTION=false` disables rate limiting, password validation, and other security controls. Set `IS_PRODUCTION=true` by default with explicit dev override. Verify all security controls activate: rate limiting on auth endpoints, password complexity validation, token expiration enforcement.

**Test scenarios:** (`witness-validation/backend/src/routes/__tests__/auth-security.test.ts`)
- Default environment → IS_PRODUCTION=true, rate limiting active
- Signup with weak password → rejected (when IS_PRODUCTION=true)
- Login with 10 rapid attempts → rate limited
- Explicit `IS_PRODUCTION=false` in dev → controls disabled (for local development)

**Verify:** Deploy to staging, confirm rate limiting works on /auth/login

---

#### 0.2a iOS platform research

**Depends on:** none (runs in parallel with 0.1 and 0.3)
**Skill:** `/iterative:research`
**Files:** `docs/research/ios-platform-research.md` (output)

Research 6 questions to inform the iOS spike. These have findable answers (docs, APIs, precedent):

| # | Question | What to find |
|---|----------|-------------|
| R1 | UniFFI Swift binding maturity | Which UniFFI version generates Swift? Known issues? Signal/Firefox precedent? |
| R2 | AVFoundation chunk pipeline patterns | How do apps segment video into fixed-duration chunks? CMSampleBuffer vs AVAssetWriter? |
| R3 | CryptoKit Ed25519 availability | Is Curve25519.Signing software-only or Secure Enclave? Which iOS versions? |
| R4 | URLSession background upload patterns | Background transfer API constraints. Limits on payload size, session count, wake frequency? |
| R5 | iOS Keychain best practices | Secure storage equivalent to Android EncryptedSharedPreferences. kSecAttrAccessible options. |
| R6 | Minimum iOS version analysis | App Attest = iOS 14+. CryptoKit Curve25519 = iOS 13+. Active device share by iOS version? |

**Duration:** Half day
**Output:** Research report with findings per question, feeding 0.2b spike design.

**Verify:** Research report reviewed, spike questions refined based on findings

---

#### 0.2b iOS platform spike

**Depends on:** 0.2a (research findings inform spike design)
**Skill:** `/iterative:spike`
**Files:** `docs/spikes/ios-platform-spike/spike.md` (output), spike code in worktree

Build spike validating 6 questions. Uses a minimal Rust stub (not the full Phase 1 crate) — just enough to prove UniFFI + xcframework + opaque handle pattern.

| SQ | Question | GO criteria |
|----|----------|-------------|
| SQ1 | UniFFI Swift bindings + xcframework | Minimal Rust lib callable from Swift via UniFFI. Opaque vault handle works. |
| SQ2 | iOS camera → chunk pipeline | AVFoundation captures video, produces raw chunk data passable to Rust |
| SQ3 | Device signing key algorithm on iOS | R3 research confirmed: Secure Enclave = P-256 only. Ed25519 cannot be hardware-bound on iOS. Spike must prototype and evaluate: **(A)** P-256 device key in Secure Enclave (hardware-bound, but server/verifier must accept two algorithms), **(B)** Software Ed25519 in Keychain (same algorithm everywhere, weaker binding), **(C)** Ed25519 in Rust vault with vault key in Secure Enclave (non-extractable at rest, signing in software). Produce a recommendation with trade-off matrix covering: non-extractability, hardware attestation, verification complexity, cross-platform parity. This informs a new architecture decision (D29). |
| SQ4 | Background upload | URLSession background transfers drain chunk queue after app backgrounds. Identify API pattern. |
| SQ5 | Keychain integration | Store auth tokens + vault bootstrap data in iOS Keychain. Pattern for secure storage equivalent to Android EncryptedSharedPreferences. |
| SQ6 | Minimum iOS version | Determine floor based on 0.2a research. Target: iOS 15+ (covers ~95% active devices). |

**Duration:** 2-3 days (runs in parallel with Phase 1)
**Output:** Spike report with GO/NO-GO per question. If any question is NO-GO, escalate before proceeding to Phase 3.

**Verify:** Spike report reviewed and all SQs pass

---

#### 0.3 Backend schema migration (D5=B cleanup + D20 PIN)

**Depends on:** none (runs in parallel with 0.1 and 0.2a/0.2b)
**Skill:** `/iterative:implementing`
**Files:** `witness-validation/backend/migrations/017_d5b_cleanup_d20_pin.sql`, `witness-validation/backend/schema.sql`

Schema changes to align with locked architecture decisions:

**Remove (D5=B — no master key):**
- `users.master_key_salt` — DROP
- `users.encrypted_private_key` — DROP (X25519 private key lives in Rust vault)
- `users.encrypted_signing_private_key` — DROP (Ed25519 in Hardware Keystore or Rust vault)

**Add (D20 — evidence protection PIN):**
- `users.pin_hash TEXT` — Argon2id hash of PIN (separate from password_hash)
- `users.pin_attempts INTEGER DEFAULT 0` — failed attempt counter
- `users.pin_locked_until INTEGER` — lockout timestamp (null = not locked)

**Add (D26 — PIN session token):**
- New table `pin_sessions`:
  - `session_id TEXT PRIMARY KEY`
  - `user_id TEXT NOT NULL REFERENCES users(id)`
  - `token_hash TEXT NOT NULL` — SHA-256(token)
  - `created_at INTEGER NOT NULL`
  - `last_activity INTEGER NOT NULL`
  - `invalidated_at INTEGER` — null = active

**Add (D27 — PIN reset + blob auth):**
- `users.reset_token_hash TEXT` — SHA-256(HKDF-derived reset_token), set during registration, persistent (survives PIN resets)
- `users.blob_auth_token_hash TEXT` — SHA-256(HKDF-derived blob_auth_token), set during registration

**Add (temp_token — recovery session):**
- New table `recovery_sessions`:
  - `session_id TEXT PRIMARY KEY`
  - `user_id TEXT NOT NULL REFERENCES users(id)`
  - `token_hash TEXT NOT NULL` — SHA-256(temp_token)
  - `created_at INTEGER NOT NULL`
  - `invalidated_at INTEGER` — null = active; set after J6 step 10

**Add to `video_inbox` table (rename):**
- `video_inbox.wrapped_key` → `video_inbox.contact_wrapped_key` — X25519-wrapped video key for contact. Column rename aligns with API field name.

**Hard-lockout representation:** `pin_attempts >= 10` is the authoritative hard-lock check. Escalating lockouts (attempts 6-9) use `pin_locked_until` as a future timestamp. Hard lockout at 10 is permanent until recovery code reset — `pin_attempts >= 10` is the gate, not `pin_locked_until`.

**Add to `users` table (D16 — device key persistence, T3):**
- `users.signing_public_key TEXT` — Ed25519 public key for device key signature verification
- `users.x25519_pubkey TEXT` — X25519 public key for key exchange

**Add to `users` table (D6 — recovery blobs):**
- `users.library_key_blob TEXT` — recovery-code-encrypted library key
- `users.contact_backup_blob TEXT` — recovery-code-encrypted contact metadata
- `users.contact_backup_version INTEGER DEFAULT 0` — version counter

**Add to `videos` table (D28 — random per-video keys):**
- `videos.wrapped_video_key TEXT` — video key wrapped by library_key (AES-256-GCM)

**Update `inboxes` table for capability model:**
- `inboxes.revoke_token_hash TEXT` — sharer's revocation capability
- `inboxes.access_secret_hash TEXT` — contact's read capability
- `inboxes.x25519_pubkey TEXT` — contact's **per-inbox ephemeral** public key for key exchange (see privacy note below)
- `inboxes.locator TEXT NOT NULL UNIQUE` — URL-safe random string for invite links (distinct from inbox_id)
- `inboxes.claimed INTEGER DEFAULT 0` — claim status
- ~~`inboxes.push_token`~~ — **REMOVED from M1 schema.** Push tokens stored via separate notification relay at beta (not in main DB). Avoids social graph exposure under subpoena. M1 testers check app manually.

**Privacy: per-inbox ephemeral X25519 keys.** If the contact uses the same X25519 public key across multiple inboxes (from different sharers), the server can correlate them — "inbox A and inbox B were claimed by the same person." This reveals the contact's social graph. For DV survivors and activists, that's dangerous.

Mitigation: the contact generates a **new X25519 keypair per inbox** during claim. The contact's app derives per-inbox keys deterministically: `per_inbox_key = HKDF(root_x25519, salt=inbox_id, info="witness-inbox-key")`. Different public keys per inbox, no server-side correlation. The contact's app manages the mapping internally (inbox_id → derived keypair).

This adds complexity to the contact's key management but is critical for unlinkability. **Phase 1 approach:** Phase 1.2c implements `generate_x25519_keypair()` returning a root keypair. Phase 1.4 implements `derive_inbox_x25519_keypair(vault, inbox_id) → Vec<u8>` to derive per-inbox keys from the root. Phase 4.4/4.5 consumes the derivation API during inbox claiming.

Note: `inboxes.creator_id` is NOT added — avoids linking inbox to user on server. Combined with per-inbox ephemeral keys, neither the sharer nor the contact is identifiable from inbox metadata alone.

**Registration endpoint update:** Modify `POST /auth/signup` to accept and persist the new J0 fields: `pin_hash`, `reset_token_hash`, `blob_auth_token_hash`, `library_key_blob`, `signing_public_key`, `x25519_pubkey`. All fields optional in schema (backwards-compatible with existing tests) but required by 5.6a client flow.

**Invite code oracle-safe fix (R36):** The existing invite code validation (migration 015, `auth.ts`) returns distinct error messages for different failure reasons (`"Invite code is required"`, `"Invalid invite code"`, `"Invite code has expired"`, `"Invite code has reached its usage limit"`). Per R36 and the oracle protection pattern (consistent with J4/J6), **all invite code failures must return the same generic error** (e.g., `"Registration failed"`, 400). This prevents attackers from distinguishing missing vs. invalid vs. expired vs. exhausted codes. Contacts arriving via J4/J5 invite link are exempt from invite code validation — the invite link IS authorization.

**Test scenarios:** (`witness-validation/backend/src/routes/__tests__/migration.test.ts`)
- Migration applies cleanly to existing schema
- Old columns dropped successfully
- New columns exist with correct defaults
- Existing user data preserved (id, email, password_hash, public keys)
- `POST /auth/signup` accepts and stores new J0 fields
- Invite code validation returns generic error for all failure types (R36 oracle-safe)
- Missing invite code → same generic error as invalid/expired/exhausted
- Contact registration via invite link succeeds without invite code

**Verify:** `wrangler d1 migrations apply` succeeds on dev database. Signup with new fields stores all values. Invite code errors are indistinguishable.

---

## Phase 1: Rust Crypto Core

**Skill:** `/iterative:implementing`

Build the shared library that both platforms depend on. This is the critical path — nothing else can ship without it.

> **Path note (2026-02-10):** Rust crate lives at project root (`rust/witness-core/`), not under `witness-validation/`. The crypto core is shared by Android, iOS, and potentially the backend — it is not a validation artifact. `witness-validation/` contains the existing backend and test harness. Shared infrastructure (Rust core, scripts, test vectors) lives at project root.

#### 1.1 Create Rust workspace with witness-core crate

**Depends on:** 0.0 (crate scaffold already exists — this task expands it)
**Files:** `rust/Cargo.toml`, `rust/witness-core/Cargo.toml`, `rust/witness-core/src/lib.rs`, `rust/witness-core/build.rs`

Expand the 0.0 scaffold into a full Rust workspace. Crate structure:
```
rust/
├── Cargo.toml              (workspace)
├── witness-core/
│   ├── Cargo.toml          (library crate)
│   ├── build.rs            (UniFFI bindgen)
│   ├── src/
│   │   ├── lib.rs          (UniFFI exports)
│   │   ├── vault.rs        (CryptoVault)
│   │   ├── chunk.rs        (process_chunk)
│   │   ├── recovery.rs     (Crockford Base32)
│   │   ├── sharing.rs      (X25519 wrapping)
│   │   └── error.rs        (error types — Bitwarden pattern, see below)
│   └── uniffi/
│       └── witness_core.udl (UniFFI interface definition)
└── .cargo/
    └── config.toml          (ARM hardware AES: --cfg aes_armv8)
```

Dependencies: `aes-gcm 0.10`, `hkdf 0.12`, `sha2 0.10`, `ed25519-dalek 2.2`, `x25519-dalek 2.0`, `zeroize`, `uniffi 0.31`, `rand`, `crockford` (or implement Base32 encoding).

Follow patterns from spike at `/Users/<USER>/Projects/witness-project-spike-rust-crypto-core/spike-rust-core/`.

**CRITICAL:** `.cargo/config.toml` must include `--cfg aes_armv8` for `[target.aarch64-linux-android]`. Without this, RustCrypto silently falls back to software AES.

**Test scenarios:** (`rust/witness-core/tests/`)
- Crate compiles for host target
- Crate compiles for `aarch64-linux-android` (via cargo-ndk)
- Crate compiles for `aarch64-apple-ios` (after 0.2 spike confirms)
- UniFFI bindings generate without errors

**Verify:** `cargo build` and `cargo test` pass

---

#### 1.2a Vault struct + library key bootstrap

**Depends on:** 1.1
**Files:** `rust/witness-core/src/vault.rs`, `rust/witness-core/tests/vault_tests.rs`

Core `CryptoVault` struct exposed as opaque UniFFI object. Platform code holds only a handle (u64). All key material wrapped in `Zeroizing<Vec<u8>>`.

Define the struct with `library_key: Option<Zeroizing<[u8; 32]>>` and implement the cache key bootstrap pattern (see `docs/research/2026-02-10-vault-bootstrap-research.md`):

- `initialize_from_recovery(blob, code)` → Decrypts blob with recovery code INSIDE vault. Library key born in Rust. Returns `CacheBundle { encrypted_cache_blob, cache_key }` for native to persist. Library key NEVER crosses FFI.
- `initialize_from_cache(cache_blob, cache_key)` → Subsequent launches: Rust decrypts cache_blob with cache_key internally. Library key restored inside Rust.
- ~~`rotate_cache_key()`~~ — **Deferred (not M1).** No M1/M2 journey triggers cache key rotation. The existing `clear()` → recovery code → `initialize_from_recovery()` path generates a new CacheBundle, covering the same ground. Revisit when recovery code change is implemented (beta).

The cache key (NOT the library key) briefly touches managed memory during the ESP/Keychain → JNI → Rust handoff. This is the universal industry pattern (1Password, Bitwarden, Signal, Element). D21 addresses this attacker class at beta/MVP.

**Test scenarios:** (`rust/witness-core/tests/vault_tests.rs`)
- `initialize_from_recovery(blob, code)` with correct code → vault initialized, returns CacheBundle
- `initialize_from_recovery(blob, wrong_code)` → error, vault remains empty, no CacheBundle
- `initialize_from_cache(cache_blob, cache_key)` with correct cache_key → vault initialized
- `initialize_from_cache(cache_blob, wrong_key)` → error, vault remains empty
- `initialize_from_recovery()` twice → error (already initialized)

**Verify:** `cargo test vault` passes

---

#### 1.2b Video key operations

**Depends on:** 1.2a
**Files:** `rust/witness-core/src/vault.rs`, `rust/witness-core/tests/vault_tests.rs`

Add video key management to CryptoVault. Vault holds at most one video_key at a time — generate/load replaces previous.

- `generate_video_key()` → Random 32-byte video key, wrapped with library_key. Wire format: `nonce(12) || ciphertext || auth_tag(16)`. Returns `WrappedVideoKey` for native to upload via POST /videos.
- `load_video_key(wrapped_key)` → Unwrap with library_key for playback. Replaces any previously loaded video_key.
- `derive_chunk_key(video_id, index)` → HKDF from loaded video_key. Stored internally.

**Test scenarios:** (`rust/witness-core/tests/vault_tests.rs`)
- `generate_video_key()` → returns wrapped blob, raw key NOT accessible outside vault
- `load_video_key(wrapped)` with correct library_key → video_key loaded internally
- `load_video_key(wrong_wrapped)` → CryptoError
- After `generate_video_key()`, chunk key derivation works
- Different `generate_video_key()` calls → different random keys (D28: not deterministic from library_key)
- Chunk key derivation IS deterministic for same video_key + video_id + index
- Second `generate_video_key()` replaces first — old video_key zeroed

**Verify:** `cargo test vault` passes

---

#### 1.2c X25519 key management + lifecycle safety

**Depends on:** 1.2a
**Files:** `rust/witness-core/src/vault.rs`, `rust/witness-core/tests/vault_tests.rs`, `rust/witness-core/tests/invariants/`

Add X25519 keypair to vault and enforce lifecycle safety invariants.

- `generate_x25519_keypair()` → returns public key bytes. Private key (`Zeroizing<StaticSecret>`) stored in vault, NEVER crosses FFI.
- `clear()` → zeroes all keys (library_key, x25519_private, video_key).
- All key types use `Zeroizing` wrapper. On Drop: all material zeroed via `zeroize`.

Key material lifecycle summary:
- Library key: born in Rust, lives in Rust, zeroed in Rust. Never in native memory.
- Cache key: random 32 bytes, returned to native for ESP/Keychain. NOT the library key.
- X25519 private key: generated in vault, NEVER crosses FFI.
- Chunk keys: derived, used in encrypt/decrypt, zeroed immediately.

**Test scenarios:** (`rust/witness-core/tests/vault_tests.rs`, `rust/witness-core/tests/invariants/vault_invariants.rs`)
- `generate_x25519_keypair()` → returns 32-byte public key, private key NOT accessible
- `clear()` → subsequent operations fail (vault empty)
- No FFI function returns raw library key bytes (API surface review — invariant test)
- Zeroize on Drop verified (test struct lifecycle)

**Cross-subtask lifecycle tests** (verify vault state transitions across 1.2a/b/c boundaries):
- `initialize_from_recovery()` → `generate_video_key()` → succeeds (1.2a → 1.2b seam)
- `initialize_from_recovery()` → `generate_video_key()` → `generate_x25519_keypair()` → succeeds (full init)
- `initialize_from_recovery()` → `generate_video_key()` → `clear()` → `initialize_from_cache()` → `load_video_key(wrapped)` → succeeds (logout/re-login cycle)
- `clear()` → `initialize_from_cache()` → vault fully operational again (re-init after clear)
- `generate_video_key()` → `clear()` → stale video_key handle unusable (no dangling references)

**Verify:** `cargo test vault` and `cargo test invariant` pass

---

#### 1.3a Plaintext composition + chunk key derivation

**Depends on:** 1.2b
**Files:** `rust/witness-core/src/chunk.rs`, `rust/witness-core/tests/chunk_tests.rs`

Define the plaintext byte layout and HKDF chunk key derivation. This is the cross-platform wire format — MUST be identical on both platforms.

Plaintext layout: `[version (1 byte, 0x01) | signature_len (4 bytes LE) | signature | provenance_json_len (4 bytes LE) | provenance_json | video_bytes]`. Version byte per PRD R33.

Chunk key derivation: `HKDF-SHA256(video_key, salt=video_id.as_bytes(), info="witness-chunk-{index}")` — salt is UTF-8 encoding of video_id string (variable length; HKDF accepts any-length salt per RFC 5869).

Note on two-signature model (G4):
- **Provenance signature:** Ed25519 sign(`provenance_json_bytes || video_bytes`) — signing input is the content being attested to, NOT the full plaintext container.
- **Upload integrity:** Content-SHA256 header computed by native after encryption. Transport verification, not provenance.

**Test scenarios:** (`rust/witness-core/tests/chunk_tests.rs`)
- Chunk index 0 vs 1 → different chunk keys (HKDF produces unique keys)
- Same video_key + video_id + index → same chunk key (deterministic)
- Plaintext layout matches spec (version byte, length prefixes, correct byte positions)

**Verify:** `cargo test chunk` passes

---

#### 1.3b Encrypt/decrypt pipeline + wire format

**Depends on:** 1.3a
**Files:** `rust/witness-core/src/chunk.rs`, `rust/witness-core/tests/chunk_tests.rs`

Single FFI call `process_chunk()` composes plaintext (1.3a), derives chunk key, encrypts with AES-256-GCM (random 96-bit nonce), returns `EncryptedChunk`. Minimizes boundary crossings (spike showed 10% faster than multi-call).

```
process_chunk(vault, video_id, chunk_index, video_bytes, signature, provenance) → EncryptedChunk
```

Encrypted chunk wire format: `[nonce (12 bytes) || ciphertext || auth_tag (16 bytes)]`. Same pattern as `WrappedVideoKey`.

Corresponding `decrypt_chunk()` for playback — inverse operation.

**Signing workflow (who signs, when):**

The signing input is `provenance_json_bytes || video_bytes`. This creates a data dependency: Rust serializes provenance to JSON, but the signature must be computed before `process_chunk()` assembles the plaintext.

- **Software signing path (API 28-30, all iOS):** When `signature` is `None`, `process_chunk()` checks whether the vault holds a software Ed25519 key (from 1.6). If present, Rust serializes provenance → computes `provenance_json_bytes || video_bytes` → signs internally → assembles plaintext with signature. Single FFI call, no round-trip.
- **Hardware Keystore path (Android API 31+):** Two-step API. (1) Native calls `prepare_signing_input(vault, video_bytes, provenance)` → Rust serializes provenance, returns `provenance_json_bytes || video_bytes` as signing input. (2) Native signs with Hardware Keystore. (3) Native calls `process_chunk(vault, ..., signature)` with the external signature. Rust assembles plaintext.
- `process_chunk()` signature: `process_chunk(vault, video_id, chunk_index, video_bytes, provenance, signature: Option<Vec<u8>>) → EncryptedChunk`. If `signature` is `None` and vault has a software signing key, Rust signs internally. If `signature` is `Some(...)`, Rust uses the provided external signature. If `signature` is `None` and no software key, returns error.

Note: Witness intentionally does NOT use forward secrecy. Evidence preservation requires retroactive access via library key.

**Test scenarios:** (`rust/witness-core/tests/chunk_tests.rs`)
- Encrypt then decrypt → original payload recovered
- Wrong key → decryption fails (auth tag mismatch)
- Tampered ciphertext → decryption fails
- Random nonce → same plaintext produces different ciphertext each time

**Verify:** `cargo test chunk` passes

---

#### 1.3c ProvenanceData + cross-platform test vectors

**Depends on:** 1.3b
**Files:** `rust/witness-core/src/chunk.rs`, `rust/witness-core/tests/chunk_tests.rs`, `test-vectors/crypto-interop.json`

Define `ProvenanceData` typed struct. Serialized as JSON inside encrypted chunk (size difference vs CBOR negligible at ~200-500 bytes per 1MB chunk; debuggability wins).

```
struct ProvenanceData {
  session_id: String,
  chunk_index: u32,
  total: Option<u32>,       // null until final chunk
  os_timestamp: i64,
  gps_timestamp: Option<i64>,
  gps_lat: Option<f64>,
  gps_lon: Option<f64>,
  gps_accuracy: Option<f32>,
  gps_altitude: Option<f64>,
  algorithm: String,              // "Ed25519" or "P-256" (D29)
  device_public_key: String,      // base64url-encoded, no padding (RFC 4648 §5)
}
```

The `algorithm` and `device_public_key` fields are inside the signed payload, making each chunk independently verifiable. See D29 in decisions-log.md for encoding details.

Generate test vectors in `test-vectors/crypto-interop.json` for cross-platform validation.

**Test scenarios:** (`rust/witness-core/tests/chunk_tests.rs`)
- Provenance fields serialized correctly (round-trip through encrypt/decrypt)
- Null GPS fields → handled gracefully (JSON null)
- Final chunk (total != null) → total field present in payload
- `algorithm` field serializes as `"Ed25519"` or `"P-256"` (not enum variant names)
- `device_public_key` field is base64url-encoded (no padding), correct length per algorithm
- Cross-platform vectors: output matches `test-vectors/crypto-interop.json` format — must include at least one Ed25519 and one P-256 vector
- Test vector file generated with known inputs for Android/iOS validation

**Verify:** `cargo test chunk` passes. Test vectors written to file.

---

#### 1.4 Implement X25519 key wrapping for sharing

**Depends on:** 1.2a, 1.2c
**Files:** `rust/witness-core/src/sharing.rs`, `rust/witness-core/tests/sharing_tests.rs`

Per-contact X25519 key wrapping (D8). For each trusted contact, derive a shared secret via ECDH, then wrap the video key.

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
  inbox_id: Option<String>, // If Some, derives per-inbox keypair for ECDH
) → ()                       // Loads video_key into vault (same as load_video_key)
  // Unwraps via X25519 ECDH with vault's private key (root or per-inbox derived).
  // Video key stays inside vault — NOT returned as raw bytes.
```

Wrapping: `ECDH(our_x25519_private, contact_pubkey) → shared_secret → HKDF → AES-256-GCM wrap video_key`.

For D22 (before-the-fact sharing): at recording start, after `generate_video_key()`, caller invokes `wrap_current_video_key()` once per contact. The wrapped keys are uploaded with `POST /video_inbox` alongside the first chunk. If a contact is added mid-recording, wrap is called once for the new contact. Video key stays inside the vault, never crosses FFI.

**Per-inbox key derivation (unlinkability):** Also implement `derive_inbox_x25519_keypair(vault, inbox_id) → Vec<u8>` (returns derived public key). Derives per-inbox X25519 keypair deterministically: `HKDF(root_x25519_private, salt=inbox_id.as_bytes(), info="witness-inbox-key")`. Different public key per inbox prevents server-side correlation of a contact's inboxes across sharers. The contact's app calls this during inbox claiming (Phase 4.4/4.5) and uses the derived keypair for key exchange with that specific sharer. The `unwrap_contact_video_key()` function must accept an optional `inbox_id` parameter — if provided, derives the per-inbox key for ECDH instead of using the root keypair.

**Test scenarios:** (`rust/witness-core/tests/sharing_tests.rs`)
- Wrap then unwrap → original video key recovered
- Different contacts → different wrapped keys (different shared secrets)
- Wrong contact private key → unwrap fails
- Wrapping is fast (< 1ms per contact — validate sub-millisecond claim)
- `derive_inbox_x25519_keypair(vault, inbox_a)` ≠ `derive_inbox_x25519_keypair(vault, inbox_b)` (different keys per inbox)
- Wrap with root pubkey, unwrap with derived per-inbox key → fails (different keypairs, different shared secrets)
- Wrap with derived per-inbox pubkey, unwrap with same inbox_id → succeeds

**Verify:** `cargo test sharing` passes

---

#### 1.5 Implement recovery code generation and wrapping

**Depends on:** 1.2a
**Files:** `rust/witness-core/src/recovery.rs`, `rust/witness-core/tests/recovery_tests.rs`

Recovery code: 256-bit random → Crockford Base32 encoding → 52 characters + 1 check digit → grouped as 13×4.

**Recovery code wrapping KDF:** The recovery code (52 chars Crockford Base32) decodes to 256 bits of raw entropy. Use directly as AES-256-GCM key — no key stretching needed (the code IS 256 bits of high-entropy random, not a human-chosen password). Wire format for wrapped blobs: `nonce(12) || ciphertext || auth_tag(16)` (same pattern as `WrappedVideoKey` and `EncryptedChunk`). This connects `wrap_with_recovery_code()` (1.5) to `initialize_from_recovery()` (1.2a) — both use the same blob format.

```
// Exposed over FFI (native can call):
generate_recovery_code() → String       // "ABCD-EFGH-..." (13 groups of 4)
validate_recovery_code(code: &str) → bool // Check digit validation
wrap_with_recovery_code(
  plaintext: Vec<u8>,    // Library key or contact backup blob
  code: &str,
) → Vec<u8>              // AES-256-GCM encrypted blob (nonce || ciphertext || tag)

// D27 HKDF derivations (exposed over FFI — native calls during J0 and J6):
derive_reset_token(code: &str) → Vec<u8>         // HKDF-SHA256(recovery_code_bytes, salt="witness-recovery-code-v1", info="reset-token", len=32)
derive_blob_auth_token(code: &str) → Vec<u8>     // HKDF-SHA256(recovery_code_bytes, salt="witness-recovery-code-v1", info="blob-auth-token", len=32)
  // Both return raw 32-byte tokens. Native hashes them (SHA-256) before sending to server during J0.
  // During PIN reset (J6 lockout), native sends raw reset_token in encrypted body.
  // During new-device recovery (J6), native sends raw blob_auth_token in encrypted body.

// Exposed over FFI (native calls during J6 new-device recovery):
unwrap_contact_backup(
  blob: Vec<u8>,       // Recovery-code-encrypted contact backup blob
  code: &str,
) → String             // Decrypted JSON contact list returned to native
  // Uses unwrap_with_recovery_code() internally.
  // Unlike initialize_from_recovery() which keeps material in Rust,
  // this returns plaintext to native because contact metadata (display names,
  // inbox IDs, pubkeys, revoke tokens) must be managed by native code.

// Internal to Rust (NOT exposed over FFI — called by CryptoVault):
unwrap_with_recovery_code(
  ciphertext: Vec<u8>,
  code: &str,
) → Result<Zeroizing<Vec<u8>>>  // Decrypted plaintext, stays in Rust memory
```

`unwrap_with_recovery_code()` is called by `CryptoVault.initialize_from_recovery()` — native never sees the decrypted output. The raw library key is born inside Rust and stays there.

`wrap_with_recovery_code()` IS exposed over FFI because native needs to wrap the library key during onboarding (J0) before uploading the blob to the server. At onboarding, the library key is generated inside Rust, wrapped inside Rust, and only the encrypted blob crosses to native for upload.

Crockford Base32: excludes I, L, O, U. Error-tolerant decoding (`o`→`0`, `l`→`1`). Mod-37 check digit detects single-char errors and transpositions.

Recovery code never sent to server (locked constraint). Wrapping/unwrapping happens entirely client-side.

**Test scenarios:** (`rust/witness-core/tests/recovery_tests.rs`)
- Generated code is 53 characters (52 + check digit)
- Validate correct code → true
- Validate with single-char error → false (check digit catches it)
- Validate with common confusion (`o` for `0`) → true (error-tolerant decoding)
- Wrap then unwrap library key → original 32 bytes recovered
- Wrong recovery code → unwrap fails
- Generated code contains no I, L, O, U characters
- derive_reset_token(code) → 32 bytes, deterministic for same code
- derive_blob_auth_token(code) → 32 bytes, deterministic for same code
- derive_reset_token(code) ≠ derive_blob_auth_token(code) (different info strings → different outputs)
- derive_reset_token(wrong_code) → different 32 bytes (HKDF is a PRF)
- unwrap_contact_backup(blob, correct_code) → returns decrypted JSON string
- unwrap_contact_backup(blob, wrong_code) → CryptoError

**Verify:** `cargo test recovery` passes

---

#### 1.6 Ed25519 software signing

**Depends on:** 1.2a
**Files:** `rust/witness-core/src/signing.rs`, `rust/witness-core/tests/signing_tests.rs`

Software Ed25519 signing in Rust vault for devices without Hardware Keystore Ed25519 (Android API 28-30, all iOS devices).

```
generate_signing_keypair(vault: &CryptoVault) → Vec<u8>  // public key bytes
sign(vault: &CryptoVault, message: &[u8]) → Vec<u8>       // 64-byte signature
verify(public_key: &[u8], message: &[u8], signature: &[u8]) → bool
```

On Android API 31+ with KeyMint HAL v2, signing uses Hardware Keystore instead (native Kotlin code generates key and signs). On all other devices, this Rust implementation is used. The caller decides which path based on API level detection in native code.

**Test scenarios:** (`rust/witness-core/tests/signing_tests.rs`)
- Sign then verify → true
- Tampered message → verify fails
- Tampered signature → verify fails
- Public key matches known Ed25519 test vectors
- Signature matches known Ed25519 test vectors (from `test-vectors/crypto-interop.json`)

**Verify:** `cargo test signing` passes

---

#### 1.7 UniFFI interface definition and binding generation

**Depends on:** 1.2a, 1.2b, 1.2c, 1.3a, 1.3b, 1.3c, 1.4, 1.5, 1.6
**Files:** `rust/witness-core/uniffi/witness_core.udl`, `rust/witness-core/build.rs`

Define the UniFFI interface that generates both Kotlin and Swift bindings. All types, enums, error types, and the `CryptoVault` opaque object.

The .udl file defines what crosses the FFI boundary. Keep it minimal — only what platforms need to call. Internal Rust types stay internal.

**Test scenarios:**
- `cargo build` generates `witness_core.kt` bindings
- `cargo build` generates `witness_core.swift` bindings
- Generated bindings compile in Kotlin (verified in Phase 2)
- Generated bindings compile in Swift (verified in Phase 3)

**Verify:** Bindings generate and compile

---

#### 1.8 Error handling pattern (all modules)

**Depends on:** 1.1
**Files:** `rust/witness-core/src/error.rs`

Adopt the Bitwarden pattern: `#[derive(uniffi::Error, thiserror::Error)]`. A single top-level `WitnessError` enum is the only error type that crosses FFI.

```
#[derive(uniffi::Error, thiserror::Error, Debug)]
pub enum WitnessError {
    CryptoError,        // Single variant for ALL crypto failures (prevents decryption oracle)
    VaultNotInitialized,
    VaultAlreadyInitialized,
    InvalidRecoveryCode, // Check digit failed (safe to distinguish — not a crypto oracle)
    InvalidInput(String), // Malformed arguments
    InternalError,       // Unexpected failure (log internally, generic message externally)
}
```

**CRITICAL security requirement:** All crypto failures (wrong key, corrupted ciphertext, tag mismatch, padding error) map to the SAME `CryptoError` variant across FFI. Different error types for different crypto failure modes create a decryption oracle. Internally in Rust, log the specific failure for debugging. Externally, it's all `CryptoError`.

This pattern is validated by Signal (generic error for crypto failures), Bitwarden (uniffi::Error derive), and OWASP (don't leak crypto failure details).

**Test scenarios:**
- Wrong decryption key → `CryptoError` (not "wrong key" or "tag mismatch")
- Corrupted ciphertext → `CryptoError` (same as wrong key)
- Invalid recovery code → `InvalidRecoveryCode` (safe — check digit, not crypto)
- Vault operations before init → `VaultNotInitialized`

**Verify:** No crypto failure mode distinguishable from another across FFI boundary

---

#### 1.9 Fuzz targets for untrusted input

**Depends on:** 1.3b, 1.5
**Files:** `rust/witness-core/fuzz/`, `rust/witness-core/fuzz/Cargo.toml`

Set up `cargo-fuzz` with fuzz targets for all functions that accept untrusted input. Signal uses cargo-fuzz as standard tooling. Any code parsing data from the network or user input must handle malformed data gracefully — no panics, no undefined behavior.

Fuzz targets:
- `fuzz_decrypt_chunk()` — random bytes as encrypted chunk input
- `fuzz_validate_recovery_code()` — random strings as recovery code
- `fuzz_unwrap_contact_video_key()` — random bytes as wrapped key

**Duration:** Half day setup, runs continuously in CI

**Test scenarios:**
- Fuzz for 10 minutes with no panics or crashes
- All fuzz targets handle malformed input by returning `WitnessError::CryptoError`

**Verify:** `cargo fuzz run fuzz_decrypt_chunk -- -max_total_time=600` completes cleanly

---

## Phase 2: Android Platform Integration

**Skill:** `/iterative:implementing`

Refactor existing Android app to use Rust crypto core. Lead platform — moves first.

#### 2.1 Gradle + cargo-ndk build integration

**Depends on:** 1.7
**Files:** `witness-validation/app/build.gradle.kts`, `rust/` (symlink or path reference)

Integrate Rust build into Gradle: `./gradlew assembleDebug` triggers `cargo-ndk build` for ARM64 + x86_64 (emulator), copies .so + generated Kotlin bindings into app/src/main.

Follow pattern from spike (`/Users/<USER>/Projects/witness-project-spike-rust-crypto-core/`). Key elements:
- Custom Gradle task calling `cargo ndk -t arm64-v8a -t x86_64 build`
- Copy `libwitness_core.so` to `witness-validation/app/src/main/jniLibs/{abi}/`
- Copy generated `witness_core.kt` to `witness-validation/app/src/main/java/.../`

**Test scenarios:**
- `./gradlew assembleDebug` succeeds end-to-end
- APK contains `libwitness_core.so` for arm64-v8a
- Kotlin can instantiate `CryptoVault` from generated bindings
- Incremental Rust build < 3 seconds (spike showed 2.3s)

**Verify:** Build APK, install on Galaxy S9, app launches and creates vault

---

#### 2.2 Delete deprecated Kotlin crypto classes

**Depends on:** 2.1
**Files:** `witness-validation/app/src/.../crypto/MasterKeyManager.kt` (DELETE), `witness-validation/app/src/.../crypto/RecoveryKeyManager.kt` (DELETE), `witness-validation/app/src/.../crypto/SessionKeyHolder.kt` (DELETE), `witness-validation/app/src/.../crypto/KeyManager.kt` (partial DELETE — remove `generateSigningKeyPair()`)

D5=B deletes the master key concept. These classes implement password-derived key wrapping which no longer exists.

Also remove: `LegacyVideoKeyStorage.kt` (old key storage pattern). Keep `VideoKeyStorage` interface and `LibraryVideoKeyStorage` — refactor to use Rust vault.

Update all callers to use Rust vault equivalents. Compile errors are the guide — fix each one by routing through the vault.

**Test scenarios:**
- App compiles with deleted classes removed
- No references to MasterKeyManager, RecoveryKeyManager, SessionKeyHolder in codebase
- Existing tests updated (delete tests for deleted classes, update tests that referenced them)

**Verify:** `./gradlew assembleDebug` succeeds. `./gradlew test` passes (with updated tests).

---

#### 2.3a VaultManager singleton + first login path

**Depends on:** 2.2
**Files:** `witness-validation/app/src/.../WitnessApplication.kt`, `witness-validation/app/src/.../crypto/VaultManager.kt` (NEW), `witness-validation/app/src/.../auth/LoginActivity.kt`

Create `VaultManager` singleton that holds the `CryptoVault` instance. Implement the first-login path (see `docs/research/2026-02-10-vault-bootstrap-research.md`):

1. **App launch** → create empty vault
2. **First login** (recovery code entered once):
   - Server sends encrypted library key blob
   - User enters recovery code
   - Native passes encrypted blob + recovery code string to `vault.initialize_from_recovery()`
   - Rust decrypts internally → library key born in Rust → vault operational
   - Rust returns `CacheBundle { encrypted_cache_blob, cache_key }` via FFI
   - Native stores both in EncryptedSharedPreferences (Keystore-backed)
   - Native zeros the `cache_key` byte array after persisting

**Test scenarios:** (`witness-validation/app/src/test/.../crypto/VaultManagerTest.kt`)
- First login with recovery code → vault initializes → CacheBundle returned and persisted
- First login with wrong recovery code → vault remains empty → no CacheBundle
- No raw library key material accessible from Kotlin (only vault handle)

**Verify:** Login on Galaxy S9, vault initializes, CacheBundle persisted in ESP

---

#### 2.3b Subsequent launch path (cache bootstrap)

**Depends on:** 2.3a
**Files:** `witness-validation/app/src/.../crypto/VaultManager.kt`, `witness-validation/app/src/.../WitnessApplication.kt`

Implement the cache key bootstrap for subsequent launches (no user interaction):

1. Native reads `cache_key` from ESP → **cache key touches managed memory briefly**
2. Native reads `encrypted_cache_blob` from ESP
3. Native passes both to `vault.initialize_from_cache(cache_blob, cache_key)`
4. Rust decrypts internally → library key restored → vault operational
5. Native zeros `cache_key` byte array immediately after FFI call

Error handling: if cache path fails (corrupted blob, wrong key), fall back to recovery code prompt.

**Security note:** Cache key briefly touches Java heap during ESP → JNI handoff. Universal industry pattern (1Password, Bitwarden, Signal, Element). Library key NEVER touches native memory.

**Test scenarios:** (`witness-validation/app/src/test/.../crypto/VaultManagerTest.kt`)
- App restart → vault re-initialized from cache (no recovery code needed)
- App restart with corrupted cache_blob → falls back to recovery code prompt
- App restart with wrong cache_key → falls back to recovery code prompt
- Verify: no Kotlin variable holds raw library key ByteArray

**Verify:** Kill app, relaunch, vault re-initializes from cache without recovery code prompt

---

#### 2.3c Lifecycle events (logout, deletion, rotation)

**Depends on:** 2.3a
**Files:** `witness-validation/app/src/.../crypto/VaultManager.kt`

Implement lifecycle management for the vault:

- **Logout/app close** → `vault.clear()` zeroes all keys. Cache bundle remains in ESP for next launch.
- **Account deletion / recovery code change** → `vault.clear()` + delete cache bundle from ESP. User must re-enter recovery code.

**Test scenarios:** (`witness-validation/app/src/test/.../crypto/VaultManagerTest.kt`)
- Logout → vault cleared → operations fail → cache bundle preserved for next launch
- Account deletion → vault cleared → cache bundle deleted → recovery code required
- Re-login after logout → vault re-initialized from cache (no recovery code)

**Verify:** Logout and re-login on Galaxy S9, verify vault restored from cache

---

#### 2.4 Adapt recording pipeline to use Rust process_chunk()

**Depends on:** 2.3a
**Files:** `witness-validation/app/src/.../crypto/ChunkEncryptor.kt`, `witness-validation/app/src/.../recording/RecordingSession.kt`, `witness-validation/app/src/.../provenance/ProvenanceProvider.kt`

Replace Kotlin AES-256-GCM encryption with Rust `process_chunk()` call. The recording pipeline stays in Kotlin (Camera2 → MediaCodec → fMP4 → raw chunk bytes). Only the crypto step changes.

Current flow: `RecordingSession` → `ChunkEncryptor.encrypt()` (Kotlin AES) → upload
New flow: `RecordingSession` → `CryptoVault.process_chunk()` (Rust) → upload

`ProvenanceProvider` collects GPS, timestamps, sensors and passes as typed `ProvenanceData` to Rust.

**Test scenarios:** (`witness-validation/app/src/test/.../recording/RecordingPipelineTest.kt`)
- Record 10 seconds → 5 encrypted chunks produced (2s each)
- Each chunk decryptable with correct key via Rust vault
- Provenance data round-trips (encrypt → decrypt → same provenance)
- Chunk index is sequential (0, 1, 2, ...)
- GPS fields null when no fix → chunk still encrypts successfully
- Performance: process_chunk() < 10ms for 1MB chunk (spike showed 0.2% of 2000ms budget)

**Verify:** Record on Galaxy S9, chunks upload, download and decrypt one chunk manually

---

#### 2.5 Consolidate signing to single Ed25519 keypair

**Depends on:** 2.3a
**Files:** `witness-validation/app/src/.../crypto/UserKeyManager.kt`, `witness-validation/app/src/.../crypto/KeyManager.kt`

D2: consolidate two parallel signing systems. Remove `KeyManager.generateSigningKeyPair()`. Use `UserKeyManager.sign()` everywhere.

On API 31+ with KeyMint HAL v2: Ed25519 key in Hardware Keystore. `UserKeyManager` calls Keystore to sign.
On API 28-30: Ed25519 key in Rust vault. `UserKeyManager` calls Rust vault to sign.

Detection: check `Build.VERSION.SDK_INT >= 31` AND verify KeyMint HAL v2 is available (some API 31 devices may not have it).

Sign plaintext [provenance + video] before encryption (D2/D13). Signature bytes are passed to `process_chunk()` and included inside the encrypted payload.

**Test scenarios:** (`witness-validation/app/src/test/.../crypto/SigningConsolidationTest.kt`)
- API 31+ path: signature from Hardware Keystore
- API 28-30 path: signature from Rust vault
- Both paths produce valid Ed25519 signatures
- Signature verifiable with corresponding public key
- No references to `KeyManager.generateSigningKeyPair()` remain

**Verify:** Sign and verify on Galaxy S9 (API 29 — exercises Rust vault path)

---

#### 2.6 Adapt playback to use Rust vault

**Depends on:** 2.4
**Files:** `witness-validation/app/src/.../viewer/playback/DecryptingDataSource.kt`, `witness-validation/app/src/.../viewer/VideoReconstructor.kt`

Playback currently uses Kotlin crypto to decrypt chunks. Adapt to use Rust vault `decrypt_chunk()`.

`DecryptingDataSource` feeds ExoPlayer. It reads encrypted chunks and decrypts on-the-fly. Replace the Kotlin decrypt call with Rust vault call.

**Test scenarios:** (`witness-validation/app/src/test/.../viewer/PlaybackTest.kt`)
- Play back a recording made with Rust pipeline → video plays correctly
- Seek to middle of recording → correct chunk decrypted
- Invalid chunk (tampered) → decryption fails, error shown

**Verify:** Record on Galaxy S9, close app, reopen, play back recording

---

#### 2.7 Front/back camera toggle

**Depends on:** 2.4
**Files:** `witness-validation/app/src/.../camera/CameraManager.kt`, layout XML

M1 requirement. Currently uses single camera. Add a toggle button to switch between front and back cameras during recording.

Follow existing `CameraManager` pattern. Camera switch requires stopping and restarting the camera preview — this creates a brief gap in recording. Handle by finalizing current chunk and starting a new segment.

**Test scenarios:**
- Toggle camera → preview switches
- Toggle during recording → recording continues (new segment)
- Front camera → correct orientation in output video

**Verify:** Toggle camera on Galaxy S9 during recording, verify both views captured

---

## Phase 3: iOS App

**Skill:** `/iterative:implementing`

New iOS app sharing the Rust crypto core. Depends on Phase 0.2b (iOS spike) for platform integration patterns.

#### 3.1 Xcode project + xcframework integration

**Depends on:** 1.7, 0.2b (iOS spike)
**Files:** `witness-validation/ios/Witness.xcodeproj/`, `witness-validation/ios/Witness/`, build scripts

Create iOS project. Integrate Rust library as xcframework (pattern from spike). Build script compiles Rust for `aarch64-apple-ios` + `aarch64-apple-ios-sim`, creates xcframework, copies Swift bindings.

Minimum iOS: 15+ (confirm from spike SQ6).

**Test scenarios:**
- Xcode project builds
- Swift can import and use `CryptoVault`
- Basic vault operations work from Swift

**Verify:** Build and run on iOS Simulator

---

#### 3.2 iOS auth flow

**Depends on:** 3.1
**Files:** `witness-validation/ios/Witness/Auth/LoginView.swift`, `witness-validation/ios/Witness/Auth/SignupView.swift`, `witness-validation/ios/Witness/Auth/TokenManager.swift`

Login, signup, token management. Use same backend API as Android. Store tokens in iOS Keychain.

SwiftUI for UI. URLSession for networking. Pattern: match Android's AuthService but idiomatic Swift.

**Test scenarios:**
- Signup → account created, tokens stored in Keychain
- Login → tokens stored, vault initialized with library key
- Token refresh → new access token, seamless to user
- Logout → tokens cleared, vault cleared

**Verify:** Signup + login on iOS Simulator

---

#### 3.3 iOS camera + recording pipeline

**Depends on:** 3.1
**Files:** `witness-validation/ios/Witness/Camera/CameraManager.swift`, `witness-validation/ios/Witness/Recording/RecordingSession.swift`

**Post-spike detail:** This section will be refined after Phase 0.2b spike completes. The spike must answer: (1) fMP4 segmenting approach — match Android's pattern or use iOS-native `AVAssetWriter` segment output? (2) Chunk duration synchronization with Android. (3) Audio+video muxing approach.

AVFoundation for camera capture. Produce raw video chunks (approach determined by 0.2b spike). Pass chunks to Rust `process_chunk()`.

Front/back camera toggle included from the start.

**Test scenarios:**
- Camera preview shows
- Recording produces encrypted chunks
- Chunks match expected format (decryptable by Rust vault)
- Front/back camera toggle works
- 30 second recording produces expected number of chunks

**Verify:** Record on iPhone (physical device via family), verify chunks

---

#### 3.4 iOS upload pipeline

**Depends on:** 3.3
**Files:** `witness-validation/ios/Witness/Upload/UploadManager.swift`

**Post-spike detail:** Upload strategy depends on 0.2b spike findings. The spike must answer: (1) URLSession background transfer limits and constraints. (2) Upload resume behavior after app termination. (3) Progress reporting from background transfers.

URLSession background uploads (pattern from spike SQ4). Chunks queue locally, drain when connectivity available. Background upload continues when app backgrounds.

**Test scenarios:**
- Chunks upload to backend
- App backgrounds → upload continues
- Network loss → chunks queue, drain on reconnect
- Upload progress visible to user

**Verify:** Record, background app, verify chunks arrive at backend

---

#### 3.5 iOS video playback

**Depends on:** 3.1
**Files:** `witness-validation/ios/Witness/Viewer/VideoPlayerView.swift`, `witness-validation/ios/Witness/Viewer/VideoListView.swift`

Download encrypted chunks, decrypt via Rust vault, play with AVPlayer.

**Test scenarios:**
- List own recordings
- Play recording → video plays correctly
- Decrypt shared video (from contact) → plays correctly

**Verify:** Record, then play back on same device

---

#### 3.6 iOS onboarding + permissions

**Depends on:** 3.2
**Files:** `witness-validation/ios/Witness/Onboarding/OnboardingView.swift`

Camera, microphone, location permissions. Recovery code display + guided storage. PIN setup. Same flow as Android J0.

**Test scenarios:**
- First launch → onboarding shows
- Permissions requested → appropriate dialogs
- Recovery code displayed → Crockford Base32 format, 13×4 groups
- PIN setup → 4-6 digits accepted

**Verify:** Fresh install on iPhone, complete onboarding

---

## Phase 4: Sharing Architecture

**Skill:** `/iterative:implementing`

Per-contact X25519 wrapping, before-the-fact auto-sharing, invite links, and revocation. Both platforms + backend.

#### 4.1a Backend: Inbox creation + claiming

**Depends on:** 0.3
**Files:** `witness-validation/backend/src/routes/inbox.ts`, `witness-validation/backend/src/routes/__tests__/inbox-claim.test.ts`

Implement Q2 decision: `https://witness.app/invite/<inbox_locator>#<base64url(claim_bundle)>`. Locator in path (server routes), crypto material in fragment (never sent to server).

**`claim_bundle` contents** (JSON, base64url-encoded in fragment):

| Field | Type | Size | Generated by | Encoding |
|-------|------|------|-------------|----------|
| `access_secret` | Random bytes | 32 bytes | Sharer app | base64url |
| `inbox_id` | UUID v4 | 36 chars | Server | string |
| `sharer_x25519_pubkey` | X25519 public key | 32 bytes | Rust vault | base64url |
| `sharer_display_name` | UTF-8 string | max 64 bytes | Sharer app | string |

**Separately generated (not in claim_bundle):** The sharer also generates a 32-byte random `revoke_token`, retained locally (and in the contact backup blob, Phase 5.8). `SHA-256(revoke_token)` is sent to the server during `POST /inboxes` creation. The `revoke_token` is NOT included in the invite link or claim_bundle — it is the sharer's revocation capability.

Endpoints:

`POST /inboxes` — Create inbox.
```json
// Request:
{ "revoke_token_hash": "<base64url(SHA-256(revoke_token))>" }
// Response 201:
{ "inbox_id": "<uuid>", "locator": "<base64url-safe random string>" }
```
Sharer constructs `claim_bundle` using the returned `inbox_id` (needed by contact for per-inbox key derivation in `derive_inbox_x25519_keypair`) and `locator` (used in URL path for server routing). The `inbox_id` in the URL fragment never reaches the server — it stays client-side for the contact's cryptographic operations.

`POST /inboxes/:locator/claim` — **Requires auth (D25).** First-come-first-serve. Inbox locks after claim.
```json
// Request:
{ "access_secret_hash": "<base64url(SHA-256(access_secret))>",
  "x25519_pubkey": "<base64url(per-inbox derived public key)>" }
// Response 200:
{ "inbox_id": "<uuid>" }
// Response 404 (oracle-safe — same for already-claimed AND expired):
{ "error": "not_found" }
```

Rate limiting: 10 claims per IP per minute. 72-hour expiry on unclaimed inboxes.

**Oracle-safe errors:** Claim on already-claimed inbox and claim on expired inbox MUST return the same generic 404. Distinguishable errors let an attacker probe claim status — critical for DV survivors.

**Test scenarios:** (`witness-validation/backend/src/routes/__tests__/inbox-claim.test.ts`)
- Create inbox → returns locator + inbox_id
- Claim with valid credentials → success, inbox locked
- Claim already-claimed inbox → generic 404 (same as expired)
- Claim after 72 hours → generic 404 (same as already-claimed)
- Rate limiting enforced (10/min/IP)
- Claim without auth → rejected (D25)

**Verify:** Create inbox, claim it via curl

---

#### 4.1b Backend: Inbox data access + revocation

**Depends on:** 4.1a
**Files:** `witness-validation/backend/src/routes/inbox.ts`, `witness-validation/backend/src/routes/__tests__/inbox-claim.test.ts`

Implement per-contact wrapped key upload, capability-based video access, and sharer revocation.

- `POST /video_inbox` — Sharer uploads per-contact X25519-wrapped video key. Request: `{ inbox_id, video_id, contact_wrapped_key }`. Requires auth + PIN session (door 2). Called by UploadManager after each `wrap_current_video_key()` per contact. This is the D22 before-the-fact sharing mechanism — wrapping happens automatically at recording time. Response: `201` on create, `200` on upsert (same inbox_id + video_id pair). UPSERT behavior is required — upload pipeline retries aggressively.
- `GET /inboxes/:inbox_id/videos` — Contact reads shared videos. Bearer `access_secret` (header: `Authorization: Bearer <base64url(access_secret)>`). Server validates by computing `SHA-256(access_secret)` and comparing (constant-time) against stored `access_secret_hash` — raw secret is never stored. Returns `[{ video_id, contact_wrapped_key, chunk_count, created_at }]`. The `contact_wrapped_key` is the X25519-wrapped video key (from `wrap_current_video_key()`). Capability-based — no auth beyond access_secret.
- `DELETE /inboxes/:inbox_id` — Revoke with `revoke_token` in request body: `{ revoke_token: "<base64url>" }`. Server validates `SHA-256(revoke_token)` against stored hash. Response: `204` on success, `404` on mismatch or nonexistent inbox (oracle-safe — same error for wrong token and missing inbox).
- `POST /videos` modification — Accept optional `wrapped_video_key` field (D28: library-key-wrapped video key) in the create-video request. Store in `videos.wrapped_video_key` column. This is the sharer's own key for later playback.

Contact's app parses fragment → uses `access_secret` for bearer auth, `sharer_x25519_pubkey` for key exchange, `sharer_display_name` for UI. Sharer retains `revoke_token` locally and in contact backup blob (Phase 5.8).

**Test scenarios:** (`witness-validation/backend/src/routes/__tests__/inbox-data.test.ts`)
- Upload contact_wrapped_key via POST /video_inbox → stored (201)
- Upload same (inbox_id, video_id) again → upsert (200)
- Upload without PIN session → rejected (door 2)
- Upload for non-existent inbox → 404
- List videos for claimed inbox → returns contact_wrapped_key per video
- List videos without access_secret → rejected
- List videos with wrong access_secret → rejected
- Revoke with valid revoke_token → inbox deleted, wrapped keys removed
- Revoked inbox → video list returns 404
- POST /videos with wrapped_video_key → stored in videos.wrapped_video_key

**Verify:** Full flow via curl — create, claim, upload wrapped keys, list videos, revoke, verify access gone

---

#### 4.2 Backend: HMAC migration (remove client secret exposure)

**Depends on:** 0.3
**Files:** `witness-validation/backend/src/routes/shares.ts`, `witness-validation/backend/src/services/hmac.ts` (NEW)

Backend audit NEW-1 (CRITICAL). `GET /shares/config/secret` exposes HMAC secret to clients. Remove this endpoint. Server computes HMAC server-side.

New flow: Client sends email (encrypted per Cloudflare mitigation). Server computes HMAC internally, returns match/no-match. HMAC secret never leaves server.

**Test scenarios:** (`witness-validation/backend/src/routes/__tests__/hmac-migration.test.ts`)
- `GET /shares/config/secret` → 404 (removed)
- `POST /shares/match-email` → server computes HMAC, returns match/no-match
- Same email → same HMAC (deterministic)
- Different emails → different HMACs

**Verify:** Old endpoint gone, new endpoint works

---

#### 4.3 Android: Per-contact wrapping + before-the-fact sharing

**Depends on:** 2.4, 4.1a, 4.1b
**Files:** `witness-validation/app/src/.../contacts/WrappedKeyUploader.kt`, `witness-validation/app/src/.../upload/UploadManager.kt`

On each chunk upload, automatically wrap video key to all trusted contacts' X25519 public keys (D22). Use Rust vault `wrap_current_video_key()` for each contact — video key stays inside the vault, never crosses FFI.

Modify `UploadManager`: after uploading encrypted chunk, call `wrap_current_video_key()` for each contact, then `POST /video_inbox` with wrapped keys.

**Test scenarios:** (`witness-validation/app/src/test/.../contacts/AutoWrapTest.kt`)
- Upload with 0 contacts → no wrapping (just upload)
- Upload with 2 contacts → 2 wrapped keys uploaded
- Contact added mid-recording → new chunks wrapped to new contact
- Wrapping adds < 5ms per contact per chunk (sub-millisecond per wrap)

**Verify:** Record on Galaxy S9 with a contact configured, verify wrapped keys in database

---

#### 4.4 Android: Invite link flow (sharer + contact sides)

**Depends on:** 4.1a, 4.3
**Files:** `witness-validation/app/src/.../contacts/AddContactActivity.kt`, `witness-validation/app/src/.../contacts/InviteAcceptActivity.kt`

Sharer side: Create inbox via API, generate fragment-based invite link, share via Android share sheet.
Contact side: Deep link handler for `witness.app/invite/*`. Parse fragment, claim inbox, store credentials.

**Contact claiming flow (per-inbox unlinkability):**
1. Parse invite URL fragment → extract `inbox_id`, `access_secret`, `sharer_x25519_pubkey`, `sharer_display_name`
2. Call `derive_inbox_x25519_keypair(vault, inbox_id)` → get derived per-inbox public key (1.4)
3. Send `POST /inboxes/:locator/claim` with `{ access_secret_hash, x25519_pubkey: derived_pubkey }`
4. Persist locally: `{ inbox_id, access_secret, sharer_x25519_pubkey, sharer_display_name }` — the `inbox_id` is needed for future `unwrap_contact_video_key(wrapped_key, inbox_id)` calls to derive the correct per-inbox keypair for ECDH

**Test scenarios:**
- Generate invite link → contains locator in path, crypto material in fragment
- Share via share sheet → link shared
- Contact opens link → app handles deep link
- Contact claims inbox → derived per-inbox pubkey sent (NOT root pubkey)
- Different inboxes → different pubkeys submitted to server
- Contact sees shared videos (unwrap uses inbox_id for per-inbox key derivation)

**Verify:** Generate invite on Galaxy S9, claim on second device (or emulator for Android-Android test)

---

#### 4.5 iOS: Mirror sharing flows

**Depends on:** 3.2, 4.1a, 4.1b
**Files:** `witness-validation/ios/Witness/Contacts/` (multiple files)

Same sharing architecture on iOS. Per-contact X25519 wrapping via Rust vault. Invite link generation and claiming. Before-the-fact auto-wrapping in upload pipeline.

iOS Universal Links for deep link handling. Contact claiming flow mirrors Android 4.4: parse fragment → `derive_inbox_x25519_keypair(vault, inbox_id)` → claim with derived pubkey → persist inbox_id for future key derivation.

**Test scenarios:** (mirror Android tests)
- Create contact, generate invite
- Claim invite from iOS → derived per-inbox pubkey sent
- Auto-wrapping works on iOS uploads
- Revocation works from iOS

**Verify:** Cross-platform test: Galaxy S9 invites → iPhone claims → shared video visible

---

#### 4.6 Revocation (both platforms + backend)

**Depends on:** 4.3, 4.5
**Files:** backend inbox routes, Android contacts, iOS contacts

D11: stop wrapping + delete. Revoke with `revoke_token`. Server validates hash, deletes wrapped keys and inbox. Forward-only.

UX: "Stop sharing with [name]" — plain language, not "revoke." Clearly communicates that already-downloaded content remains accessible.

**Test scenarios:**
- Revoke contact → no new wrapping for that contact
- Revoke → existing wrapped keys deleted from server
- Revoked contact cannot fetch new videos
- Sharer's other contacts unaffected

**Verify:** Add contact, share videos, revoke, verify no new access

---

## Phase 5: Destructive Operations + Recovery

**Skill:** `/iterative:implementing`

PIN protection, device key signatures, recovery code, and new-device recovery.

#### 5.1a Backend: PIN verification middleware + rate limiting

**Depends on:** 0.3
**Files:** `witness-validation/backend/src/middleware/pin.ts` (NEW), `witness-validation/backend/src/routes/auth.ts`, `witness-validation/backend/src/routes/__tests__/pin-verification.test.ts`

New middleware: `requirePin()`. Server verifies PIN against stored Argon2id hash. D20 area-gate model: client sends PIN once when entering a protected area; server validates and returns a PIN session token (see 5.1b).

**M1 transport:** PIN sent in POST body over TLS (the team + family on trusted networks). R14 client-side field encryption ships at M2.

Rate limiting: 5 free attempts → escalating lockout (1min, 5min, 15min, 30min, 1hr) → hard lock at 10 attempts. Counter resets only on correct entry. Account-level, not device-level.

**Test scenarios:** (`witness-validation/backend/src/routes/__tests__/pin-verification.test.ts`)
- Correct PIN → operation proceeds, counter reset to 0
- Wrong PIN → rejected, counter incremented
- 5 wrong attempts → 1 minute lockout
- 6, 7, 8, 9 wrong → escalating lockout (5min, 15min, 30min, 1hr)
- 10 wrong attempts → hard lock (requires recovery code reset)
- Attempt during lockout period → rejected with remaining time

**Verify:** Test all 10 lockout escalation steps

---

#### 5.1b Backend: PIN session token (D26)

**Depends on:** 5.1a
**Files:** `witness-validation/backend/src/middleware/pin.ts`, `witness-validation/backend/src/routes/auth.ts`, `witness-validation/backend/src/routes/__tests__/pin-session.test.ts`

On successful PIN verification, generate 256-bit random token. Store SHA-256(token) in `pin_sessions`. Return token in response body. Server validates token (constant-time hash comparison) — no idle timeout check (D32).

**D32 changes to existing implementation:**
- Remove `last_activity + 5min >= now` idle timeout check from `requirePinSession`
- Remove `last_activity` refresh on each valid request
- No per-door scoping — single session token covers all gated endpoints
- Client sends `HMAC-SHA256(device_secret, PIN)` instead of raw PIN (D32 device-bound PIN)

**Token scope:** Single token covers doors 1 (video library) and 2 (contacts/settings). Doors 3 (sign out) and 4 (change PIN) require fresh PIN — active session token does NOT satisfy.

**Fresh PIN mechanism (doors 3-4):** Implement a separate `requireFreshPin()` middleware. Client sends HMAC'd PIN directly in the request body (not a session token). Server verifies against Argon2id hash using the same rate limiting as 5.1a. On success, the operation proceeds immediately — no session token is issued or accepted. See endpoint mapping table in 5.1c for which endpoints use which middleware.

**Transport:** All PIN-gated endpoints are POST-only. No GET endpoints behind the PIN gate.

**Invalidation (D32 — navigation-based, no timeout):** Client discards token on app background, screen lock, or navigation away from gated area (library → recording, settings → recording). Server does not enforce idle timeout. Periodic cleanup sweep removes orphaned sessions.

**Bulk invalidation (sign-out):** Implement `invalidateAllPinSessions(userId)` — sets `invalidated_at` on all active sessions for a user. Called by `POST /auth/signout` (5.7) to ensure no PIN sessions survive sign-out.

**Test scenarios:** (`witness-validation/backend/src/routes/__tests__/pin-session.test.ts`)
- Correct HMAC'd PIN → session token returned
- Token in subsequent request → operation proceeds
- Token covers video library + contacts (doors 1-2)
- Sign-out with active session token → still requires fresh PIN (door 3 one-shot)
- Change-PIN with active session token → still requires fresh PIN (door 4 one-shot)
- Token with no idle timeout → remains valid indefinitely until invalidated
- Token validation is constant-time (no timing oracle)

**Verify:** Test D26 session token lifecycle — create, use, invalidate, reject

---

#### 5.1c Backend: PIN reset + endpoint mapping

**Depends on:** 5.1b
**Files:** `witness-validation/backend/src/routes/auth.ts`, `witness-validation/backend/src/routes/__tests__/pin-reset.test.ts`

**PIN reset (D27):** `POST /auth/pin/reset` — accepts `{ reset_token, new_pin }` in body. Server checks account IS in hard-lockout (`pin_attempts >= 10`) — rejects if not locked. Verifies SHA-256(reset_token) against stored hash (constant-time). On match: update pin_hash, reset counters. On mismatch: generic error. **`reset_token_hash` is persistent** — not deleted after use. Users can reset their PIN unlimited times with the same recovery code. Immutable for M1 (written once during J0 registration). Recovery code rotation and corresponding hash rotation deferred to beta.

**Endpoint → middleware mapping** (all PIN-gated, signature-gated, and core data endpoints).
*Security audit reference. Each endpoint task applies its own middleware per this table. If an implementing agent discovers a mismatch, update this table. Phase 7 verifies full compliance.*

| Endpoint | requireAuth | requireDeviceSignature | PIN (server-side) | Notes |
|----------|-------------|----------------------|-------------------|-------|
| `DELETE /videos/:id` | yes | yes | inline (beta) | Destructive. Device sig prevents remote abuse. PIN inline at beta (D31: deferred for prototype). |
| `POST /videos` | yes | yes | no | Create video + upload wrapped_video_key |
| `POST /videos/:videoId/chunks/:index` | yes | yes | no | Chunk upload — auth + device sig |
| `POST /videos/:videoId/complete` | yes | yes | no | Mark video complete |
| `POST /inboxes` | yes | yes (D32) | no | Add contact. Device sig prevents remote contact manipulation (D32). |
| `DELETE /inboxes/:inbox_id` | yes | yes (D32) | no | Revoke contact. Also requires `revoke_token` in body. Device sig required (D32). |
| `POST /video_inbox` | yes | yes | no | Per-contact wrapped key upload (D22 auto-sharing) |
| `POST /auth/signout` | yes | yes | inline (beta) | Kills uploads = evidence destruction. Device sig + PIN inline at beta. |
| `POST /auth/pin/change` | yes | yes | inline (beta) | Change PIN. Device sig + PIN inline at beta. |
| `GET /videos` (library list) | yes | no | no | Client-side PIN gate only. Works offline. |
| `GET /videos/:videoId` | yes | no | no | Client-side PIN gate only. |
| `GET /videos/:videoId/chunks/:index` | yes | no | no | Chunk download. Client-side PIN gate only. |
| `POST /videos/:videoId/share-inboxes` | yes | yes | no | Share video. Device sig required. |
| `PUT /recovery/blobs/*` | yes | yes * | no | G2. * New-device: temp_token fallback |
| `GET /recovery/blobs/*` | yes | yes * | no | * Same new-device temp_token fallback |
| `POST /recovery/blobs/auth` | yes | no | no | Exchanges blob_auth_token for temp_token (J6). Rate-limited 5/hr/user |
| `PUT /users/signing_key` | yes | yes * | no | * New-device: temp_token. Normal: device sig |
| `POST /auth/pin/reset` | yes | no | no | Requires hard-lockout precondition. Constant-time token check |
| `POST /inboxes/:locator/claim` | yes | no | no | D25. Contact claiming — no device sig (contact's first action) |
| `POST /auth/pin/verify` | yes | no | no | Rate-limited PIN check. Used by client before showing gated UI. |
| `GET /inboxes/:inbox_id/videos` | no | no | no | Capability-based: Bearer access_secret only |

**PIN model refinements (D32):** Three changes: (1) Client sends `HMAC-SHA256(device_secret, PIN)` instead of raw PIN — server never sees the PIN, preventing subpoena-based PIN recovery. (2) No idle timeout on PIN sessions — invalidation is navigation-based (app background, screen lock, leave gated area). (3) Device signature added to contact management endpoints (`POST /inboxes`, `DELETE /inboxes/:inbox_id`) — stolen JWT alone cannot manipulate contacts. See D32 in decisions log.

**Test scenarios:** (`witness-validation/backend/src/routes/__tests__/pin-reset.test.ts`)
- PIN reset with correct reset_token when locked out → new PIN set, counters reset
- PIN reset when NOT locked out → rejected (lockout precondition)
- PIN reset with wrong reset_token → rejected, generic error
- All endpoints in mapping table correctly enforce their middleware stack

**Verify:** Test D27 PIN reset flow. Verify endpoint middleware mapping.

---

#### 5.2 Backend: Device key signature verification

**Depends on:** 5.1a
**Files:** `witness-validation/backend/src/middleware/deviceKey.ts` (NEW), `witness-validation/backend/src/services/signature.ts`

D16: destructive operations require Ed25519 device key signature in addition to auth token and PIN. Prevents stolen auth token from enabling evidence destruction.

Client signs the request body with device Ed25519 key. Server verifies signature against stored `signing_public_key`.

**Test scenarios:** (`witness-validation/backend/src/routes/__tests__/device-key.test.ts`)
- Valid signature → operation proceeds
- Missing signature → rejected
- Invalid signature → rejected
- Signature with wrong key → rejected

**Verify:** End-to-end test: sign request on device, verify on server

---

#### 5.3a Backend: Delete video endpoint (J8)

**Depends on:** 5.1b, 5.2
**Files:** `witness-validation/backend/src/routes/videos.ts`, `witness-validation/backend/src/routes/__tests__/delete-video.test.ts`

`DELETE /videos/:id` — **Two-factor gate for prototype (D31):** auth token + device key signature. PIN session token deferred per D31 (D20 PIN deferred to beta/MVP). Server verifies auth + device sig, then deletes encrypted chunks from R2, metadata from D1, wrapped keys from video_inbox.

**D31 note:** Original spec was three-factor (auth + device sig + PIN session). With PIN deferred, the PIN layer is removed for prototype. Restore `requirePinSession` when D20 ships at beta. The confirmation dialog remains the UX safety net.

**Test scenarios:** (`witness-validation/backend/src/routes/__tests__/delete-video.test.ts`)
- Auth + device sig correct → video deleted, chunks removed from R2
- Missing auth token → rejected (401)
- Missing device signature → rejected (403)
- Delete nonexistent video → 404
- Delete someone else's video → 403
- After deletion: chunks no longer downloadable by contacts

**Verify:** Delete via curl with all three factors, verify chunks gone from R2

---

#### 5.3b Both platforms: Delete evidence UI

**Depends on:** 5.3a, 5.5, 2.5 (Android device signing), 2.3a (Android), 3.2 (iOS)
**Files:** Android: `witness-validation/app/src/.../viewer/DeleteVideoActivity.kt`, iOS: `witness-validation/ios/Witness/Viewer/DeleteVideoView.swift`

Platform delete flow:
1. User selects video → taps delete → confirmation dialog
2. User confirms → app signs request body with device Ed25519 key
3. App sends: auth token + device signature + PIN session token + video ID
4. Server confirms deletion → app removes video from local library view

**Test scenarios:** (platform unit tests)
- Confirmation dialog shown before server request
- Delete succeeds → video removed from library view
- Server rejects (expired session) → error shown, user must re-enter PIN at library gate
- After deletion: video no longer visible in library

**Verify:** End-to-end on both platforms: enter library with PIN → record → delete with confirmation → verify gone

---

#### 5.4 Backend: Recovery blob endpoints

**Depends on:** 0.3
**Files:** `witness-validation/backend/src/routes/recovery.ts` (NEW)

Endpoints:

`PUT /recovery/blobs/library` — store recovery-code-encrypted library key blob
`PUT /recovery/blobs/contacts` — store recovery-code-encrypted contact backup blob
`GET /recovery/blobs` — returns both blobs: `{ library_key_blob, contact_backup_blob, contact_backup_version }`

These are opaque encrypted blobs — server stores but cannot read.

`POST /recovery/blobs/auth` — Exchange `blob_auth_token` for temporary scoped authorization during new-device recovery (J6 step 3).
```json
// Request:
{ "blob_auth_token": "<base64url(raw 32-byte token)>" }
// Response 200:
{ "temp_token": "<opaque 256-bit random>", "expires_in": 300 }
// Response 401 (wrong token — constant-time comparison, rate-limited):
{ "error": "unauthorized" }
```
Temp token: 256-bit opaque random, SHA-256 stored in `recovery_sessions` table. Scoped to blob read + write + device key registration only. Valid for multiple API calls within its window (J6 steps 4, 8, 9 all use it). Invalidated after J6 step 10 completes (device key registered + blobs updated). Expires after 5 minutes if not used. Rate limit: 5 attempts per hour per user (prevents brute-force on blob_auth_token).

`PUT /users/signing_key` — Register new device Ed25519 public key.
```json
// Request (auth: JWT + temp_token during recovery, or JWT + device sig normally):
{ "signing_public_key": "<base64url(32 bytes)>",
  "x25519_pubkey": "<base64url(32 bytes)>" }
// Response 200:
{ "ok": true }
```
Replaces existing keys (device replacement scenario). During J6 recovery, authorized by temp_token from `POST /recovery/blobs/auth`. After initial registration, authorized by existing device signature.

**Test scenarios:** (`witness-validation/backend/src/routes/__tests__/recovery-blobs.test.ts`)
- Store library key blob → success
- Store contact backup blob → success
- Get blobs → both returned with version
- Version counter increments on contact blob update
- Unauthenticated request → rejected
- `POST /recovery/blobs/auth` with correct blob_auth_token → temp_token returned
- `POST /recovery/blobs/auth` with wrong token → 401 (constant-time)
- `POST /recovery/blobs/auth` rate limited (5/hr/user)
- Temp token grants blob read/write access
- Temp token does NOT grant non-blob operations
- Temp token invalidated after device key registration
- `PUT /users/signing_key` with temp_token → keys registered
- `PUT /users/signing_key` with device signature → keys updated

**Protection (G2):** `requireDeviceSignature()` middleware on `PUT /recovery/blobs/*`. Blocks password-only blob overwrite. **Exception:** new-device recovery uses temp_token from `POST /recovery/blobs/auth` instead of device signature (no device key exists yet). Implement as `requireDeviceSignatureOrTempToken()` — single middleware with branching check.

**Verify:** Store and retrieve blobs via curl. Test G2 protection. Test full blob_auth_token → temp_token → register keys → invalidate flow.

---

#### 5.5 Android + iOS: PIN setup and entry

**Depends on:** 5.1b, 2.3a (Android), 3.2 (iOS)
**Files:** Android: `witness-validation/app/src/.../auth/PinSetupActivity.kt`, `witness-validation/app/src/.../auth/PinEntryActivity.kt`. iOS: `witness-validation/ios/Witness/Auth/PinSetupView.swift`, `witness-validation/ios/Witness/Auth/PinEntryView.swift`

PIN setup during onboarding (J0). 4-6 digit numeric, user's choice. PIN entry gates protected areas (D20 area-gate model): video library, trusted contacts, sign out, change PIN. Use platform-native PIN input (not custom keypad).

Android: existing PIN UI exists (`PinSetupActivity.kt`, `PinEntryActivity.kt`, `PinChangeActivity.kt`). Adapt to use server-verified PIN instead of local verification. Add PIN gate at library entry and contacts entry.

iOS: new PIN UI. Match Android behavior.

**Test scenarios:**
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

---

#### 5.6a Both platforms: J0 recovery code display + token registration

**Depends on:** 5.4, 1.5
**Files:** Android: `witness-validation/app/src/.../auth/RecoveryKeyDisplayActivity.kt`. iOS: `witness-validation/ios/Witness/Auth/RecoveryCodeView.swift`

Display Crockford Base32 recovery code during onboarding (J0) with guided storage instructions. Recommend password manager. Warn against shared accounts and plaintext storage.

**D27 token derivation:** After generating the recovery code, native calls `derive_reset_token(code)` and `derive_blob_auth_token(code)` (Phase 1.5 API), hashes both with SHA-256, includes `reset_token_hash` + `blob_auth_token_hash` in the registration request alongside PIN hash and wrapped library key blob.

**Registration endpoint contract (backend — modify in 0.3):** `POST /auth/signup` must accept and persist the new J0 fields: `pin_hash`, `reset_token_hash`, `blob_auth_token_hash`, `library_key_blob`, `signing_public_key`, `x25519_pubkey`. Phase 0.3 creates the columns; the same task modifies the signup handler to accept them.

Android: existing `RecoveryKeyDisplayActivity.kt` exists. Adapt to use Crockford Base32 format from Rust recovery module.

**Test scenarios:**
- Recovery code displayed in 13×4 groups (Crockford Base32)
- Copy to clipboard works
- Recovery code wraps library key → blob stored on server
- J0 registration payload includes reset_token_hash and blob_auth_token_hash
- Wrong recovery code → error (check digit catches typos before server round-trip)

**Verify:** Complete J0 on both platforms, verify token hashes in registration payload

---

#### 5.6b Both platforms: J6 new device recovery flow

**Depends on:** 5.6a
**Files:** Android: `witness-validation/app/src/.../auth/RecoveryActivity.kt` (NEW). iOS: `witness-validation/ios/Witness/Auth/RecoveryView.swift` (NEW)

Recovery flow on new device (J6). Two blobs must be decrypted: library key blob (vault access) and contact backup blob (trusted contact relationships). Without the contact blob, a DV survivor recovering on a new device loses their entire contact network.

**Step-by-step recovery sequence:**
1. User logs in with email/password on new device → server returns JWT
2. Native derives `blob_auth_token` from recovery code via `derive_blob_auth_token(code)` (Phase 1.5 API)
3. Native sends `blob_auth_token` to `POST /recovery/blobs/auth` → server verifies SHA-256 hash (constant-time, rate-limited) → returns temporary scoped authorization token
4. Native fetches both blobs via `GET /recovery/blobs` using temporary auth → receives `{ library_key_blob, contact_backup_blob }`
5. Native passes `library_key_blob` + recovery code string to `vault.initialize_from_recovery(blob, code)` → Rust decrypts internally → library key born in Rust → vault operational → returns `CacheBundle` for native to persist
6. Native passes `contact_backup_blob` + recovery code string to `vault.unwrap_contact_backup(blob, code)` → Rust decrypts using same recovery code wrapping (1.5) → returns decrypted contact JSON to native
7. Native parses contact list → restores contact metadata (display names, inbox IDs, X25519 pubkeys, revoke tokens)
8. Native generates new device Ed25519 keypair (Rust vault 1.6 or Hardware Keystore) → registers public key with server via `PUT /users/signing_key`
9. Native updates recovery blobs (re-encrypt with recovery code, include new device context) via `PUT /recovery/blobs/*` using temporary auth
10. Temporary auth invalidated after device key registered + blobs updated

**Error handling:** If step 5 fails (wrong recovery code), stop — do not attempt step 6. If step 6 fails (corrupted contact blob), vault is still operational — continue with empty contact list, log warning. If step 8-9 fails (network), vault is operational but device key not registered — retry on next app launch.

**G2 blob auth:** The `blob_auth_token` flow (steps 2-4) prevents a password-only attacker from overwriting recovery blobs on a new device. The token proves knowledge of the recovery code without exposing it. Temporary auth is scoped to blob operations only (read + write), single-use, invalidated after step 10.

**Test scenarios:**
- Enter correct recovery code → library key restored, vault operational
- Contact metadata restored from contact backup blob (display names, inbox IDs present)
- Contact backup blob missing (new user, no contacts) → graceful empty state
- Contact backup blob corrupted → vault operational, empty contact list, warning shown
- blob_auth_token derived → server grants temp blob access → device key registered
- Wrong recovery code → vault init fails, recovery stops (no partial state)
- After recovery: can view existing recordings, contacts restored, new recordings work
- Temporary auth invalidated after device key registration

**Verify:** Setup on Galaxy S9, wipe app data, recover with recovery code. Verify library key + contacts restored. Verify G2 blob_auth_token flow.

---

#### 5.7 Android + iOS: Sign-out flow (R31)

**Depends on:** 5.1b, 5.5, 2.3a (Android), 3.2 (iOS)
**Files:** Android: `witness-validation/app/src/.../auth/SignOutActivity.kt`. iOS: `witness-validation/ios/Witness/Auth/SignOutView.swift`. Backend: `witness-validation/backend/src/routes/auth.ts` (sign-out endpoint must call `invalidateAllPinSessions` from 5.1b)

R31: Sign-out is a PIN-gated destructive operation (door 3 — always requires fresh PIN, regardless of active session token). It kills uploads and wipes the vault, which is evidence destruction if un-uploaded chunks exist.

Flow:
1. User taps sign out → fresh PIN entry (door 3 one-shot)
2. PIN verified → flush contact backup blob if dirty (cross-ref Phase 5.8 — ensures contact list survives recovery after sign-out)
3. Check for un-uploaded chunks
4. If un-uploaded chunks exist: warning dialog — "You have [N] recordings that haven't finished uploading. Signing out will stop uploads. Your recordings are still encrypted on this device and will resume uploading when you sign back in."
5. User confirms → `POST /auth/signout` to server
6. **Server-side:** Invalidate refresh token + all active PIN sessions for this user. Return 200.
7. Kill upload pipeline (cancel active uploads, stop WorkManager/URLSession tasks)
8. `vault.clear()` → zeroes all key material in memory
9. Cache bundle PRESERVED in ESP/Keychain (R31: re-login on same device restores access without recovery code)
10. Navigate to sign-in screen

**Offline edge case:** If `POST /auth/signout` fails (network down, timeout), client still proceeds with steps 7-10 (local vault clear + upload kill). Server token expires naturally via JWT TTL. On next launch, cache path restores vault; expired server token triggers re-auth. This is safety-critical: a user whose phone is about to be seized must be able to sign out without network.

**Test scenarios:**
- Sign out with no pending uploads → clean sign-out, no warning
- Sign out with pending uploads → warning dialog shown, user must confirm
- Warning dialog cancel → sign-out cancelled, uploads continue
- After sign-out: vault cleared, operations fail
- After sign-out: cache bundle still in ESP/Keychain
- Re-login on same device → vault re-initialized from cache (no recovery code needed)
- Upload pipeline fully stopped (no background tasks running after sign-out)
- Sign out after J4 add-contact → contact backup blob flushed to server before vault wipe (verify via J6 recovery)
- Sign out with no network → vault cleared locally, server token expires via TTL, re-login triggers re-auth
- Server-side: refresh token invalidated, PIN sessions cleared after sign-out

**Verify:** Both platforms — record, partially upload, sign out, verify warning, re-login, verify vault restored from cache. Also: add contact, sign out, recover on new device, verify contact list restored.

---

#### 5.8 Both platforms: Contact backup blob lifecycle

**Depends on:** 5.4, 4.3 (Android), 4.5 (iOS)
**Files:** Android: `witness-validation/app/src/.../contacts/ContactBackupManager.kt` (NEW). iOS: `witness-validation/ios/Witness/Contacts/ContactBackupManager.swift` (NEW)

The contact backup blob stores encrypted contact metadata so J6 (recovery on new device) can restore trusted contact relationships — not just the library key. Without this, recovery loses all contacts and the user must re-invite everyone.

**Write triggers:**
- J4 (add contact): After successful inbox creation + contact claim, encrypt updated contact list with recovery code via Rust vault, upload to `PUT /recovery/blobs/contacts`. Increment version.
- J7 (revoke contact): After successful revocation, encrypt updated contact list, upload new blob. Increment version.
- J0 (initial setup): Empty contact list blob written at registration (version 0).

**Blob contents:** Encrypted JSON array of `{ display_name, inbox_id, x25519_pubkey, revoke_token }` per contact (matches architecture spec Section 4.5). The sharer stores `revoke_token` (not `access_secret` — that is the contact's capability, given via invite link). Encrypted client-side with recovery code — server stores opaque blob. Without `revoke_token` in the blob, recovery loses the ability to revoke contacts.

**Test scenarios:**
- Add first contact → contact backup blob written (version 1)
- Add second contact → blob updated (version 2)
- Revoke contact → blob updated (version decremented contact list)
- J6 recovery → contact list restored from blob → contacts visible, shared videos accessible
- J6 recovery with no contacts blob → graceful empty state (no contacts, user re-invites)

**Verify:** Add contacts, "lose" device, recover, verify contacts restored without re-inviting

---

## Phase 6: Quick-Start, Export, Background

**Skill:** `/iterative:implementing`

#### 6.0 Hold-to-stop recording interaction (both platforms)

**Depends on:** 2.4 (Android), 3.3 (iOS)
**Files:** Android: `witness-validation/app/src/.../recording/RecordingFragment.kt`. iOS: `witness-validation/ios/Witness/Recording/RecordingView.swift`

Safety-critical: M1 uses hold-to-stop (1-second long press on recording eye button to end recording). Prevents accidental stop during police encounters. White ring fills clockwise around button over 1 second; haptic feedback on touch start with accelerating ticks. Release before 1 second cancels the stop.

**Test scenarios:**
- Hold for full 1 second → recording stops
- Release before 1 second → recording continues (stop cancelled)
- Visual ring indicator completes in 1 second
- Haptic feedback fires on touch start
- No accidental stop from brief tap

**Verify:** Both platforms — record, attempt brief tap (should NOT stop), then hold 1 second (should stop)

---

#### 6.1 Quick-start widget + flag button (both platforms) — DEFERRED TO M2

> **Deferred (2026-02-12):** R21 moved to M2 scope. Notification delivery (R22) is M2 — building the trigger (widget/flag) without the delivery mechanism has zero user value. The in-recording flag button (standard UI element) remains in M1 scope under 6.1b if separated, but the widget + full quick-start flow is M2.

**Depends on:** 2.4 (Android), 3.3 (iOS)
**Files:** Android: widget XML + provider. iOS: widget extension.
**SPIKE REQUIRED (SP1):** iOS WidgetKit severely constrains widget capabilities (no camera/mic access, limited interactivity). Android AppWidgetProvider more capable but still constrained. Run feasibility spike on both platforms BEFORE implementing. Fallback options: notification action, lock screen shortcut, or app shortcut. See `docs/planning/BACKLOG.md` SP1.

D23: One-tap widget/shortcut starts recording + marks for notification. In-recording flag button marks for notification. For M1, intent is marked but push delivery is deferred to M2. **Note:** The in-recording flag button is NOT blocked by the widget spike — it's a standard UI element inside the app.

**Test scenarios:**
- Quick-start → recording starts + marked as "notify contacts"
- Flag during recording → recording marked as "notify contacts"
- Regular record → NOT marked for notification
- Quick-start from lock screen → recording starts

**Verify:** Quick-start on both platforms, verify intent marked in chunk metadata

---

#### 6.2 Export video as MP4 (both platforms)

**Depends on:** 2.6 (Android), 3.5 (iOS)
**Files:** Android: `witness-validation/app/src/.../viewer/ExportActivity.kt`. iOS: `witness-validation/ios/Witness/Viewer/ExportView.swift`

J3: Select video, decrypt locally via Rust vault, export as standard playable MP4. Share sheet / save to files.

**Test scenarios:**
- Export recording → playable MP4 file
- Exported file plays in standard video player (VLC, Photos, etc.)
- Export shared video (from contact) → same result

**Verify:** Export on both platforms, play exported MP4 in external player

---

#### 6.3 Background behavior (both platforms)

**Depends on:** 2.4 (Android), 3.4 (iOS)
**Files:** Android: `witness-validation/app/src/.../recording/RecordingSession.kt`. iOS: `witness-validation/ios/Witness/Recording/RecordingSession.swift`

PRD: Recording stops on background/interruption. Finalize current segment. Continue uploading queued chunks. User must manually restart on foreground return.

Android: foreground service notification during upload drain.
iOS: URLSession background transfer for upload drain.

**Test scenarios:**
- Background during recording → recording stops, current chunk finalized
- Upload continues in background
- Foreground return → clear indication recording stopped
- No ambiguity — user never believes they're recording when they're not

**Verify:** Record, press home, wait, reopen — verify behavior on both platforms

---

## Phase 7: Integration + Validation

**Skill:** `/iterative:implementing` + manual testing

#### 7.1 Cross-platform sharing test

**Depends on:** 4.3, 4.5
**Files:** test documentation

**THE key M1 validation test:** Galaxy S9 (sharer) → family iPhone (contact).

1. the team records on Galaxy S9
2. the team adds family member's iPhone as trusted contact (invite link)
3. Family member claims invite on iPhone
4. the team records another video
5. Family member opens Witness app → video visible → plays correctly

This validates D24 (Rust shared core), D8 (per-contact X25519 wrapping), D22 (before-the-fact sharing), and the full cross-platform architecture.

**Verify:** Video recorded on Android plays on iOS after sharing

---

#### 7.2 Full journey verification (J0-J8)

**Depends on:** all previous phases
**Files:** test checklist document

All 9 journeys verified on both platforms:
- J0: Register + first run (key gen, recovery code, PIN, onboarding)
- J1: Record and preserve (encrypt, sign, upload)
- J2: Review own videos (decrypt, play)
- J3: Export video (decrypt, export MP4)
- J4: Manage trusted contacts (invite, claim)
- J5: Receive and view (contact decrypts, plays)
- J6: Recover on new device (recovery code)
- J7: Revoke contact (stop wrapping, delete keys)
- J8: Delete evidence (three-factor gate: auth + device key + PIN → server deletes chunks + metadata + wrapped keys)

---

#### 7.3 Crypto correctness verification

**Depends on:** 1.3c
**Files:** test vectors, automated tests

Every cryptographic operation has a test asserting correctness against architecture spec Appendix A parameters:
- AES-256-GCM: 256-bit key, 96-bit nonce, 128-bit auth tag
- HKDF-SHA256: `info="witness-chunk-{index}"`
- Ed25519: 64-byte signatures, 32-byte keys
- X25519: 256-bit keys
- Recovery code: 256-bit entropy, Crockford Base32

Cross-platform vectors: same inputs produce same outputs on Android (Kotlin via Rust), iOS (Swift via Rust), and backend (if applicable).

---

#### 7.4 Performance profiling

**Depends on:** 2.4, 3.3
**Files:** profiling documentation

M1 acceptance criteria:
- Crypto+sign+store pipeline does not block recording loop
- Cold start latency measured
- Battery drain measured
- Thermal behavior measured
- All metrics establish M2 baselines

---

## Testing Strategy

- **Unit tests (Rust):** Every crypto operation, vault lifecycle, recovery code generation/validation, key wrapping/unwrapping. Run via `cargo test`.
- **Unit tests (Android):** Updated existing 54 test files + new tests for Rust vault integration. Run via `./gradlew test`.
- **Unit tests (iOS):** New tests matching Android test coverage. Run via `xcodebuild test`.
- **Cross-platform vectors:** `test-vectors/crypto-interop.json` extended with new test vectors. All three platforms (Rust, Android via Rust, iOS via Rust) must produce identical outputs for same inputs.
- **Integration tests:** Backend route tests updated for new endpoints (PIN, inbox claim, recovery blobs). Run via `npm test`.
- **Manual verification:** Cross-platform sharing (Galaxy S9 → iPhone). All 9 journeys (J0-J8) on both platforms.

## Risks and Mitigations

| Risk | Mitigation |
|------|------------|
| iOS spike reveals blocker (Secure Enclave, AVFoundation, or UniFFI Swift issue) | Spike runs first (Phase 0.2b). If NO-GO, escalate before committing to iOS for M1. Fallback: M1 Android-only, iOS joins at M2. |
| Rust build system complexity on iOS (xcframework, Xcode integration) | Follow Signal/1Password precedent. Spike validates build before feature work. |
| Galaxy S9 (API 29) has no Hardware Keystore Ed25519 | Rust vault software signing is the designed fallback. API 28-30 path is explicitly supported. |
| Two platforms for solo developer | Android leads, iOS ASAP after Rust core API stabilizes. Ship both near each other. Rust core is shared — iOS effort is platform shell only (UI, camera, upload). If iOS falls behind, it doesn't block Android M1. |
| Backend schema migration breaks existing data | Migration adds columns and drops unused ones. No data loss for active fields (id, email, password_hash, public keys). Test on dev database first. |
| Cross-platform crypto interop failure | Shared Rust core eliminates this by design. Both platforms call the same Rust code. Test vectors catch any integration issues early. |
| M2 transport hardening not planned here | Certificate pinning (R13) and client-side API field encryption (R14) are M2 hard gates — not in M1 scope. PRD: "shipping crypto software to vulnerable users without transport hardening is irresponsible." These MUST be Phase 0 of the M2 tech plan. M1 testers are the team + family on trusted networks; M2 testers are real activists and DV advocates. |

## Backlog Items Triage (M1-targeted)

Items from `docs/planning/BACKLOG.md` marked M1. Each is either incorporated into a phase above or explicitly deferred with rationale. **Summary:** Of 18 backlog items triaged: 12 incorporated, 4 deferred to M2, 1 superseded, 1 noted.

| ID | Issue | Disposition | Phase/Note |
|----|-------|-------------|------------|
| S1 | PIN lockout not implemented | **Incorporated** | Phase 5.1 (rate limiting + hard lock at 10) |
| S3 | Security claims need re-verification | **Incorporated** | Phase 0.1 security baseline — audit 30 claims against D1-D28 architecture as part of R12 verification |
| S4 | Key zeroing never tested | **Incorporated** | Phase 1.2 test: "clear() → subsequent operations fail" + zeroize on Drop |
| S5 | Video key lingers after playback | **Incorporated** | Phase 1.2: "Vault holds at most one video_key at a time. generate/load replaces previous." + Phase 2.6 playback test must verify key cleared after playback ends |
| S6 | StrongBox claims vs code gap | **Incorporated** | Phase 2.1 — Rust vault replaces Kotlin crypto entirely. Hardware Keystore additive on API 31+ |
| S8 | PBKDF2 fallback still active | **Incorporated** | Phase 0.1 security baseline — verify Argon2id-only, remove PBKDF2 fallback code path |
| S9 | App metadata not encrypted at rest | **Deferred to M2** | M1 testers are the team + family on personal devices. Metadata encryption (EncryptedSharedPreferences / iOS Data Protection) adds to every platform task. Incorporate at M2 when real activists test. |
| U1 | Recovery button obscured by nav bar | **Incorporated** | Phase 5.6 — recovery UI built from scratch on both platforms with proper insets |
| U7 | Video rotation metadata | **Incorporated** | Phase 2.4/3.3 — capture rotation metadata in provenance during recording |
| U9 | PIN entry layout bugs | **Incorporated** | Phase 5.5 — PIN UI rebuilt (Android: adapt existing, iOS: new). Platform-native PIN input avoids custom layout bugs |
| T3 | Signing key persistence on server | **Incorporated** | Phase 0.3 schema migration — `users.signing_public_key` column |
| U2 | Contact invite flow confusing | **Superseded** | Phase 4.4 rebuilds invite flow from scratch with new inbox model. Old UX bugs don't carry forward. |
| U3 | Silent invite failure on some devices | **Incorporated** | Phase 4.4 — test scenario: share sheet reports failure when messaging app unavailable (no false "invite sent") |
| U4 | Sync status shows approximation | **Deferred to M2** | Upload progress UX decisions (U13) deferred. M1 uses text-based chunk count. |
| U5 | Orphan videos after account deletion | **Deferred to M2** | Account deletion is M2 scope (F2/R35). Orphan cleanup ships with deletion. |
| U13 | Multi-upload progress — 5 open UX questions | **Deferred to M2** | 5 UX decisions (priority order, bar during recording, network loss state, failure handling, "+N" semantics) unanswered. M1 uses text-based "Chunks: X/Y" status. M2 designs and builds the waterfall progress bar. |
| U14 | Ghost circle on recording screen | **Noted** | CSS artifact in design mockup. Implementing agent should not reproduce it — build from spec, not pixel-match the ghost. |

## Resolved Questions (from review 2026-02-10)

- **Inbox contact limit:** 3 (provisional, server-side config). Keeps D22 wrapping cost low for M1. Re-evaluate at M2 based on user feedback.
- **Payload serialization format:** JSON. Size difference vs CBOR is negligible at provenance scale (~200-500 bytes per 1MB chunk). Debuggability wins.
- **iOS minimum version:** iOS 15+ **confirmed by spike (0.2b)**. Covers ~97%+ active devices. All required APIs available at iOS 15: AVAssetWriter fragmented MP4 (iOS 14+), CryptoKit (iOS 13+), SecureEnclave P-256 (iOS 13+), URLSession background (iOS 7+), Swift Concurrency (iOS 15+). Resumable uploads (iOS 17+) are nice-to-have, not required.
- **iOS device signing key (D29):** P-256 via Secure Enclave. Hardware-bound, non-extractable. Server verifies both P-256 (iOS) and Ed25519 (Android). See decisions log D29.
- **iOS build pipeline notes (from 0.2b spike):** UniFFI modulemap must use `framework module` (not `module`) inside `.framework` bundle. Run `uniffi-bindgen generate` from host .dylib, not cross-compiled .a. See `docs/spikes/ios-platform-spike/spike.md` for full build script pattern.
- **Web viewer disposition:** Deferred. Focus Android then iOS. Recreate if needed for verification.

## Open Questions

- None. All review items decided 2026-02-10.

## Prerequisites

- **Apple Developer Program enrollment** ($99/year). Required for building to physical iOS devices, TestFlight distribution, push notification certificates (beta), and App Attest (D21). Approval can take 24-48 hours. Enroll before iOS spike.

## Upload Pipeline: Lift Existing Code

Investigation (2026-02-10) confirmed the existing Android upload pipeline is **production-ready** and should be lifted directly, not rebuilt:

| Component | File | Quality | M1 Action |
|-----------|------|---------|-----------|
| Chunk uploader | `ChunkUploader.kt` | Production | Lift — token refresh, dynamic timeouts, signature verification |
| Retry policy | `RetryPolicy.kt` | Production | Lift — exponential backoff (1-32s), jitter, error-type aware, hostile network mode |
| Upload queue | `UploadManager.kt` | Production | Lift — concurrent workers, bounded queue, priority (first chunk ASAP), network-aware |
| DB persistence | `UploadJobEntity.kt` + `UploadJobDao.kt` | Production | Lift — survives app kill, resumes on restart |
| Persistent wrapper | `PersistentUploadManager.kt` | Production | Lift — glue between UploadManager and Room DB |
| Resume worker | `UploadWorker.kt` | Production | Lift — WorkManager integration, resets stale jobs |
| Foreground service | `UploadCompletionService.kt` | Production | Lift — wake lock, background upload completion |
| Network speed tracker | `NetworkSpeedTracker.kt` | Production | Lift — rolling average, dynamic timeouts (30s-5min) |
| Backend idempotency | `witness-validation/backend/src/index.ts` | Production | Already exists — UPSERT makes retries safe |

**Modification point:** Where chunks enter the pipeline. Currently raw video gets encrypted in Kotlin; with M1 it goes through Rust `process_chunk()` first. The upload/retry/persistence/resume layers stay intact.

## Telemetry / Observability Approach

Each phase proposes its own observability at build time. Privacy model for logs: no PII, opaque UUIDs, 72hr Tier 1 retention (from METADATA-AUDIT).

---

*This plan assumes agentic development with human review of all security-critical paths (crypto operations, key management, PIN verification).*
