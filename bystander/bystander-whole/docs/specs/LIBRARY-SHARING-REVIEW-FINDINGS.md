# Library Sharing - Consolidated Review Findings

**Date:** 2026-02-05
**Reviews completed:** 8/8 (Security, PM, DevOps, TPM, Android, QA, LLM/Agent, Abuse Prevention)

---

## Tier 1: ARCHITECTURE BLOCKERS (must resolve before any implementation)

These are design-level gaps. No amount of good implementation fixes them.

### A1. `wrapped_video_key` has no storage location
**Flagged by:** DevOps, TPM, Android, LLM/Agent (4 reviews)

The access endpoint queries `SELECT wrapped_video_key FROM videos` but:
- The `videos` table has no such column
- No migration adds it
- The recording pipeline never wraps video keys with `library_key`
- No backfill strategy for existing videos

**Impact:** The entire "recipient views videos" flow is dead on arrival.

**Decision needed:** Where do library-key-wrapped video keys live? Options:
1. New column on `videos` table + modify recording pipeline to populate it
2. New table `video_library_keys(video_id, wrapped_key)`
3. Client-side wrapping at share time (bundle all wrapped keys in manifest)

### A2. `owner_id` on shares undermines the privacy model
**Flagged by:** Abuse Prevention

`SELECT * FROM shares WHERE owner_id = ?` reveals:
- How many people this witness shared evidence with
- When each share was created
- Whether each was claimed
- Push tokens of all recipients (→ cross-reference with Google → identify recipients)

This is the exact query law enforcement would use. The `owner_id` field collapses the privacy architecture against the adversary the app is designed to resist.

**Decision needed:** Accept this risk, or redesign with blinded tokens where the server can't link shares to users.

### A3. Recording pipeline not modified
**Flagged by:** TPM, Android (2 reviews)

`RecordingSession.kt` currently wraps video keys per-contact via `VideoKeyWrapper.wrapKeyForContacts()`. The new model requires wrapping with `library_key`. But no phase modifies the recording or upload flow. New videos recorded after shipping won't be accessible via library sharing.

**This is a missing phase in the implementation plan.**

### A4. No iOS/web claim path
**Flagged by:** PM

~55% of US smartphone users are on iPhone. If the trusted contact doesn't have Android, they can't view anything. The core value proposition fails for more than half of potential trusted contacts.

**Decision needed:** Is Android-only acceptable for alpha? If so, document it. If not, web viewer claim flow needs scoping.

---

## Tier 2: LAUNCH BLOCKERS (must fix before implementation starts)

These are concrete bugs in the spec/plan that will cause agent failures.

### B1. `CryptoUtils` class doesn't exist
**Flagged by:** TPM, Android, QA, LLM/Agent (4 reviews)

Referenced 6+ times across both Android agents' tasks. No agent owns creating it. Existing AES-GCM logic is split across `SecureKeyStorage.kt`, `MasterKeyManager.kt`, and `VideoKeyWrapper.kt` with different formats.

**Fix:** Create `CryptoUtils.kt` as Phase 0 before agents start. Extract from existing `MasterKeyManager.wrapKeyWith()/unwrapKeyWith()`. Define exact wire format: `nonce(12) || ciphertext || gcmTag(16)`, standard base64 no-wrap encoding.

### B2. `Buffer` doesn't exist in Cloudflare Workers
**Flagged by:** DevOps, TPM, Android, LLM/Agent (4 reviews)

All backend code samples use Node.js `Buffer.from()`. Workers use V8 isolate with Web Standards APIs. TypeScript compiles (because `@types/node` in devDeps) but crashes at runtime.

**Fix:** Rewrite all backend code samples to use `Uint8Array`, `TextEncoder`, Web Crypto API, and `c.env` instead of `process.env`. Follow existing patterns in `index.ts`.

### B3. Feature flag broken on both platforms
**Flagged by:** DevOps, TPM (2 reviews)

- Backend: `process.env.LIBRARY_SHARING_ENABLED` → always `undefined`. Workers use `c.env`.
- Android: `RemoteConfig.getBoolean()` → Firebase Remote Config not integrated. Use `BuildConfig` flag instead.

### B4. TOCTOU race condition in claim
**Flagged by:** Security, DevOps (2 reviews)

SELECT then UPDATE is not atomic. Two concurrent claims both succeed, second overwrites first's `credential_hash`. First claimant permanently locked out.

**Fix:** `UPDATE shares SET claimed = 1, credential_hash = ? WHERE token = ? AND claimed = 0 RETURNING *`. Check `meta.changes === 0`.

### B5. No expiry check on claim endpoint
**Flagged by:** Security, QA (2 reviews)

`GET /:token` checks `expires_at` but `POST /:token/claim` does not. Expired shares can still be claimed.

**Fix:** Add `AND expires_at > datetime('now')` to claim query.

### B6. Route conflict: `/access` and `/mine` vs `/:token`
**Flagged by:** Android, LLM/Agent (2 reviews)

Hono matches `/:token` first, treating "access" and "mine" as token values. Routes defined in wrong order.

**Fix:** Define `/access` and `/mine` BEFORE `/:token` in the route file.

### B7. Phase ordering wrong
**Flagged by:** TPM

Phase 6 (share creation) calls `secureKeyStorage.getLibraryKey()` which requires Phase 8 (library key generation at registration). But Phase 8 comes after Phase 6.

**Fix:** Move library key generation into Phase 5 (ManifestManager) or create a separate early phase.

### B8. No existing user migration
**Flagged by:** TPM, QA (2 reviews)

Existing users have no `library_key`. `getLibraryKey()` returns null. No generation-on-login logic exists.

**Fix:** Add `ensureLibraryKey()` that generates on first access if missing.

### B9. Deep link intent filter missing
**Flagged by:** Android

AndroidManifest has no handler for `witness.video/share/*`. App won't intercept share links.

**Fix:** Add intent filter with `android:pathPrefix="/share"` for both `witness.video` and `witness.app`.

### B10. DiagnosticLogger API mismatch
**Flagged by:** Android, QA, LLM/Agent (3 reviews)

Plan defines `DiagnosticLogger.log(TAG, "STEP", "key" to value)` with vararg pairs. Actual class has `d(tag, message)` with simple strings. 8 existing files import it.

**Fix:** Either extend existing class with new `log()` method, or update plan to use existing `.d()` API.

---

## Tier 3: SECURITY ISSUES (must fix before launch)

### S1. Credential sent in plaintext in Authorization header
**Flagged by:** Security

`Authorization: ShareCredential <credential>` sent on every request. Visible in Cloudflare logs, WAF, CDN edge logging. The credential IS the long-lived access token.

**Options:**
1. Hash client-side before sending (but hash becomes the credential)
2. Challenge-response protocol
3. Document risk and accept for alpha

### S2. No rate limiting on new endpoints
**Flagged by:** Security, DevOps, Android (3 reviews)

Existing routes have rate limits (login: 5/15min, signup: 3/hr). New library-shares routes have zero. Unauthenticated `GET /:token` is wide open.

**Fix:** Add per-IP rate limiting matching existing patterns.

### S3. `credential_hash` comparison not constant-time
**Flagged by:** QA

Old code uses `timingSafeEqual()`. New code uses SQL `WHERE credential_hash = ?`. Timing attack regression.

**Fix:** Fetch by owner_id or token, then compare hash with `timingSafeEqual()` in application code.

### S4. No server-side contact limit enforcement
**Flagged by:** Abuse Prevention

`POST /api/library-shares` has no count check. Unlimited shares possible.

**Fix:** `SELECT COUNT(*) FROM shares WHERE owner_id = ? AND revoked = 0` before creating.

### S5. Push token registration abuse
**Flagged by:** Abuse Prevention

No limit on push tokens per share. Attacker with valid credential can register thousands.

**Fix:** Cap at 5 per share.

### S6. Error messages leak share state
**Flagged by:** DevOps

Different HTTP codes for "never existed" (404), "claimed" (410), "expired" (410). Attacker can enumerate share states.

**Fix:** Return same response for all invalid states.

---

## Tier 4: PRODUCT DECISIONS (need the team's call)

### P1. 7-day link expiry too short
**Flagged by:** PM

User detained, contact on vacation for 8 days → link dies. System fails at its most critical moment.

**Options:** 90 days, no expiry (rely on single-use claim), or aggressive nag + auto-regenerate before expiry.

### P2. Account creation required before claim
**Flagged by:** PM

Non-technical trusted contact hits signup wall. Massive drop-off risk.

**Question:** Can claim work with lighter auth (device-bound credential, passphrase-only)?

### P3. "sharerName: Unknown" in claim flow
**Flagged by:** PM

Hardcoded TODO. Recipient can't identify who shared with them.

**Fix:** Include sharer name in encrypted_blob or share message text.

### P4. No push notification implementation
**Flagged by:** PM, QA

`// TODO: Send push notification` ships as dead code. Contact never knows there's new evidence.

**Question:** Is this required for alpha or post-alpha?

### P5. Revocation is access-control only, not cryptographic
**Flagged by:** Security, PM, QA, Abuse

Recipient already has `library_key`. Server-side revocation only prevents API access. Cached content still decryptable. Video copy during grace period creates permanent unrevocable copies.

**Decision:** Document this honestly. True cryptographic revocation requires key rotation (future enhancement).

---

## Tier 5: AGENT EXECUTION RISKS (add to agent prompts)

### E1. Cross-platform crypto format
**Flagged by:** LLM/Agent

Java `Cipher.doFinal()` appends GCM tag to ciphertext. Node.js keeps them separate. Wire format must be explicit: `nonce(12) || ciphertext+tag`. Both platforms must produce identical output for same inputs.

**Fix:** Include concrete test vectors with known inputs/outputs in agent prompts.

### E2. Base64 encoding variants
**Flagged by:** LLM/Agent

Codebase uses 3 variants: standard, URL-safe no-padding, URL-safe with no-wrap. Plan mixes them.

**Fix:** Specify per usage: URL fragments = URL-safe no-padding. API bodies = standard no-wrap. Wrapped keys in prefs = standard no-wrap with `mk:` prefix.

### E3. No shared interface contract
**Flagged by:** TPM, LLM/Agent

No TypeScript interface file or Kotlin data class file that all agents reference. `encrypted_blob` vs `encryptedBlob` style mismatches likely.

**Fix:** Backend agent produces `types/library-shares.ts` as Phase 1 output. Android agents reference it for API contracts.

### E4. Manifest sync has no conflict resolution
**Flagged by:** PM, DevOps, TPM, Android, QA (5 reviews)

Fire-and-forget with `CoroutineScope(Dispatchers.IO)`. No retry, no versioning, no merge logic. Last-write-wins on server. Multi-device usage loses data.

**Fix for alpha:** Add version counter. Use `If-Match` / ETag on server. Accept last-write-wins with conflict detection logging.

### E5. Password change corrupts library keys
**Flagged by:** Android

`rewrapAllVideoKeys()` only re-wraps keys with `vk_` prefix. Library keys use different prefix. They'll fail to decrypt after password change.

**Fix:** Update `rewrapAllVideoKeys()` to include library key entries.

### E6. R8/Proguard strips new data classes
**Flagged by:** Android

`ClientManifest`, `ShareCreated`, etc. serialized via Gson reflection. R8 full mode will rename/strip fields. Release build crashes.

**Fix:** Add Proguard keep rules for new data classes.

### E7. Claim flow doesn't survive process death
**Flagged by:** Android

`shareToken`, `shareSecret`, `encryptedBlob` stored as instance vars. OS kills process during auth → all lost.

**Fix:** Persist to `savedInstanceState` Bundle or re-parse from intent URI on restore.

### E8. E2E test helpers are stubs
**Flagged by:** QA, LLM/Agent

`createTestAccount()` and `createTestVideo()` have empty bodies. E2E test fails immediately.

**Fix:** Backend agent implements these as part of Phase 3.

---

## Summary Statistics

| Metric | Count |
|--------|-------|
| Total unique findings | 68 |
| Architecture blockers | 4 |
| Launch blockers | 10 |
| Security issues | 6 |
| Product decisions needed | 5 |
| Agent execution risks | 8 |
| Cross-validated findings (2+ reviews) | 18 |
| Single-review findings | 50 |

## Recommended Action Sequence

1. **the team decides:** A1 (wrapped_video_key storage), A2 (owner_id risk acceptance), A4 (iOS/web for alpha?), P1-P5
2. **Update spec:** Fix A1, A3, B1-B10 in LIBRARY-SHARING-IMPLEMENTATION.md
3. **Update agent prompts:** Add E1-E8 constraints
4. **Then spawn agents** with corrected plan

---

## Review Sources

| Review | Agent ID | Key Finding |
|--------|----------|-------------|
| Security | a8c15ea | Credential in headers, TOCTOU, not-truly-anonymous |
| PM | aaed4fb | No iOS path, 7-day too short, signup wall |
| DevOps | a4aba74 | wrapped_video_key missing, Buffer not in Workers |
| TPM | af56b61 | CryptoUtils missing, phase ordering, recording pipeline |
| Android | a87b0b9 | Process death, password change corruption, route conflict |
| QA | a193b21 | Self-sharing, timing attack regression, unbounded manifest |
| LLM/Agent | a62e497 | Crypto format mismatch, circular testing, Base64 variants |
| Abuse | ae19db8 | owner_id is Achilles' heel, framing attack, compelled modification |
