# Password Hashing Audit — Detailed Findings

**Date:** 2026-02-10
**Status:** COMPLETE. Decision: Argon2id only. All docs updated or archived.

---

## What the Code Actually Implements

### Backend (Cloudflare Workers) — `backend/src/services/auth.ts`

**Dual-algorithm system:** Argon2id primary, PBKDF2-SHA256 silent fallback.

- **Primary:** Argon2id via WASM (`argon2-wasm-edge`), params: m=19456 KB (19 MB), t=3, p=1, hashLength=32, salt=16 bytes
- **Fallback:** PBKDF2-SHA256 via WebCrypto, params: iterations=100,000, salt=32 bytes, output=32 bytes
- New passwords hashed with Argon2id by default. If WASM init fails, silently falls back to PBKDF2.
- Verification supports both formats. PBKDF2 hashes flagged `needsRehash=true` for transparent migration.
- Hash format detection: `$argon2id$...` prefix = Argon2id, `pbkdf2:...` prefix = PBKDF2.

WASM init module: `backend/src/services/argon2-init.ts` (loads `argon2-wasm-edge` with blake2b).

Database schema (`backend/schema.sql`, line 16) comments: `-- Argon2id or PBKDF2 hash`.

### Android Client — `app/src/main/java/com/witness/validation/crypto/MasterKeyManager.kt`

Argon2id via BouncyCastle for client-side password-to-master-key derivation. Params: m=19456 KB, t=3, p=1, output=32 bytes.

**DEAD CODE.** Per D5=B (LOCKED), password protects zero key material. MasterKeyManager is slated for deletion. Not part of the new architecture.

### Web Viewer

No password hashing code.

---

## Decision

**Argon2id only. No PBKDF2 fallback. Hard fail if Argon2id WASM unavailable.**

Parameters: m=19456 KB, t=3, p=1.

Rationale:
- Silent fallback to weaker algorithm is a security anti-pattern
- The WASM compatibility issues that motivated PBKDF2 fallback (DECISION-LOG T1) are resolved
- Prototype is new database, new users — no legacy PBKDF2 hashes to migrate
- Even though D5=B means password protects zero key material, API access enables evidence deletion

---

## Documents Needing Updates

| # | Document | Path | What's Wrong | Fix | Status |
|---|----------|------|-------------|-----|--------|
| 1 | **auth-system.md** | `docs/archive/auth-system.md` | Self-contradictory: Section 1 says PBKDF2-SHA256 | N/A | **ARCHIVED** (2026-02-10) |
| 2 | **pii-protection.md** | `docs/archive/pii-protection.md` | Diagram: "PBKDF2 hash" | N/A | **ARCHIVED** (2026-02-10) |
| 3 | **DECISION-INVENTORY.md** | `docs/archive/DECISION-INVENTORY.md` | "PBKDF2-SHA256 (Argon2id reserved)" | N/A | **ARCHIVED** (2026-02-10) |
| 4 | **DECISION-LOG.md** | `docs/archive/DECISION-LOG.md` | "Decision: PBKDF2-SHA256" | N/A | **ARCHIVED** (2026-02-10) |
| 5 | **persona-security.md** | `docs/process/persona-security.md` | Claims Argon2id m=64MB (lines 21, 41) | Correct to m=19456 KB (19 MB) | **DONE** (2026-02-10) |
| 6 | **stack-cloudflare-workers.md** | `.claude/skills/stack-cloudflare-workers.md` | Code example uses `m=65536` (64MB) | Correct to m=19456 | **DONE** (2026-02-10) |
| 7 | **architecture-overview.md** | `docs/specs/architecture-overview.md` | Appendix A (line 1009-1015): "algorithm TBD" | Fill in: Argon2id, m=19456, t=3, p=1. No PBKDF2 fallback. | **DONE** (2026-02-10) |
| 8 | **SECURITY-MODEL.md** | `docs/archive/SECURITY-MODEL.md` | Appendix A claims client-side Argon2id m=64MB | N/A | **ARCHIVED** (2026-02-10) |
| 9 | **MVP-BUILD-SPEC.md** | `docs/archive/MVP-BUILD-SPEC.md` | Schema says Argon2id — already correct | N/A | **ARCHIVED** (2026-02-10) |

**Update 2026-02-10:** 5 of 9 docs archived during doc cleanup. 3 active docs fixed (#5, #6, #7). **All password hashing docs are now correct or archived.**
