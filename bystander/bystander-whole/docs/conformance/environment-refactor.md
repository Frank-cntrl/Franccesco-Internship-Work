**Conformance: ENVIRONMENT refactor — replace IS_PRODUCTION, remove decorative rate limiting**

**Invariants touched:** D20 (PIN gates — rate limiting removal touches PIN endpoints), D5 (password hashing — PBKDF2 fallback removed)

**Verification layers:** Build (1), Lint (2), Unit (3)

**Autonomy level:** REVIEW (security-impacting, 15 files changed)

**Claims:**
- `IS_PRODUCTION` boolean replaced with `getEnvironment(env)` reading the `ENVIRONMENT` Worker binding. Three valid values: `'development'`, `'staging'`, `'production'`. Unrecognized or undefined defaults to `'development'` (safe default for local dev, explicit override required for production deploy via wrangler.toml `[env.production.vars]`).
- Case-insensitive matching: `getEnvironment()` calls `.toLowerCase()` before comparison. `"Production"`, `"PRODUCTION"`, `"production"` all resolve correctly. Prevents silent fallback to development mode in production.
- PBKDF2 fallback removed from `hashPassword()`. Argon2id failure is now a hard error. Legacy `hashPasswordPBKDF2()` and `verifyPBKDF2Password()` retained for migration of existing password hashes only.
- `validatePassword()` accepts `skipValidation` parameter. Callers pass `isDevelopment(c.env)` — password strength validation bypassed only in development. Will be enabled before M2.
- In-memory rate limiting (`rateLimit.ts`) deleted entirely. Maps don't survive Worker isolate restarts and don't work across Cloudflare's distributed edge — decorative only. Real brute-force protection is D1 account-level: `pin_attempts` counter with hard lock at 10 (implemented in 5.1a). Per-IP distributed rate limiting tracked as S10 in BACKLOG.md (Beta target, Durable Objects/KV).
- `wrangler.toml` has explicit `[env.staging.vars]` and `[env.production.vars]` sections. `wrangler deploy --env production` sets `ENVIRONMENT=production`, enforcing Argon2-only hashing and password validation.
- All `console.log` debug blocks replaced with structured `logger.debug()` calls — no IS_PRODUCTION gating needed, logging framework handles level filtering.
- `TestBindings` interface explicitly includes `ENVIRONMENT: string` and `createTestEnv()` sets it to `'development'` — no reliance on undefined-to-development default path.

**Test coverage:**
- `environment.test.ts` (11 tests): getEnvironment case-insensitive matching (Production, PRODUCTION, Staging, STAGING, Development, DEVELOPMENT), undefined defaults, unrecognized value defaults, isProduction true/false, isDevelopment true/false including unrecognized-defaults-to-true.
- Existing 852 tests continue passing (no regressions from rate limit removal or PBKDF2 fallback removal).

**Review findings fixed:**
- H1: Added `[env.staging.vars]` and `[env.production.vars]` to wrangler.toml
- H2: Added `.toLowerCase()` to getEnvironment()
- M1: Removed stale "rate limited" comments from waitlist.ts
- M2: Added ENVIRONMENT to TestBindings and createTestEnv()
- L1: Removed vacuous rate limit assertion from auth.test.ts
- L2 (deferred): pre-existing process.env.NODE_ENV in Logger — not introduced by this change

**Commits:** `5d55775` (refactor), `a42cd7c` (review fixes)
