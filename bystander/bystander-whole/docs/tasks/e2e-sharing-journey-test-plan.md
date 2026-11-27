# E2E Sharing Journey Test Plan

**Status:** Planned — pick up after sharing feature is complete
**Date:** 2026-02-26
**Prerequisite:** Tasks 4.5 (done), 4.6 (revocation), and both bugs fixed (sharer name, post-share video visibility)

## Problem

Backend has solid per-route tests (inbox-claim: 23 tests, inbox-data: 16 tests, inbox-status-sharer: 7 tests) but **no test that chains the full multi-user sharing story**. Each route is tested in isolation — nobody verifies that data flows correctly between steps or that auth handoffs work across the full journey.

## What the Test Proves (That Per-Route Tests Don't)

1. **Data flows across steps** — inbox_id from creation works in claim, x25519_pubkey from claim is available for wrapping, wrapped_key from upload appears in recipient's video list
2. **Auth handoffs** — JWT for sharer, bearer access_secret for contact, PIN session threading
3. **Revocation cascades end-to-end** — after DELETE, contact is fully locked out (videos + chunks)
4. **Oracle safety across the journey** — revoked inbox returns same 404 as never-existed

## The Journey (13 API Calls, 2 Users)

```
User A (sharer)                          User B (contact)
─────────────────                        ─────────────────
1. POST /inboxes → inbox_id, locator
2.                    ──invite──→        3. POST /inboxes/:locator/claim
4. GET /inboxes/:id (claimed=true, get B's x25519 pubkey)
5. POST /videos (create video)
6. POST /videos/:id/chunks/0 (upload chunk)
7. POST /videos/:id/complete
8. POST /video_inbox (send wrapped key)
                                         9.  GET /inboxes/:id/videos (list, get wrapped_key)
                                         10. GET /inboxes/:id/videos/:vid/chunks (list chunks)
                                         11. GET /inboxes/:id/videos/:vid/chunks/0 (download binary)
12. DELETE /inboxes/:id (revoke)
                                         13. GET /inboxes/:id/videos → 404 (verify cut off)
```

## Test Scenarios

| # | Scenario | Steps | What It Proves |
|---|----------|-------|---------------|
| 1 | **Happy path** | All 13 | Full sharing works end-to-end |
| 2 | **Revoke before claim** | 1 → 12 → 3 (404) | Revocation blocks late claimers |
| 3 | **Expired inbox** | 1 → seed old created_at → 3 (404) | 72h expiry enforced |
| 4 | **Multi-contact** | 1+1 → 3+3 → 8+8 → 9+9 | Two contacts get independent wrapped keys |
| 5 | **Revoke one, keep other** | Revoke inbox A, verify B still works | Selective revocation |
| 6 | **Upload after share** | 5-8 → new video 5-8 → 9 sees both | New recordings appear for contact |
| 7 | **Chunk download tracking** | 11 twice → inbox_downloads has 1 record | First-download recording is idempotent |
| 8 | **Dual auth on chunks** | 11 via bearer, 11 via JWT | Both auth modes work |

## Implementation Notes

### File Location
`witness-validation/backend/src/routes/__tests__/e2e-sharing-journey.test.ts`

### Existing Helpers (test-helpers.ts)
All infrastructure exists — no new helpers needed:
- `seedUser()` — creates user with JWT
- `seedPinSession()` — creates PIN session, returns raw token
- `seedVideo()` — creates video record
- `seedInbox()` — creates inbox (but we'll use the API instead for e2e)
- `authFetch()` / `appFetch()` — HTTP through Hono app
- `sha256Hex()` — token hashing
- `generateEd25519Keypair()` / `generateP256Keypair()` — real key generation
- `signRequestBody()` / `signRequestBodyP256()` — device signature

### Structure
```typescript
describe('E2E Sharing Journey', () => {
  let env: TestEnv;
  let sharerUser, contactUser;  // seedUser()
  let sharerPin, contactPin;    // seedPinSession()

  beforeAll(async () => {
    env = await createTestEnv();
    await applySchema(env);
    // Seed both users
  }, 30_000);

  describe('Scenario 1: Happy path', () => {
    let inboxId, locator, revokeToken, accessSecret;
    let videoId, serverVideoId;

    it('sharer creates inbox', async () => { /* POST /inboxes */ });
    it('contact claims inbox', async () => { /* POST /inboxes/:locator/claim */ });
    it('sharer sees claim + pubkey', async () => { /* GET /inboxes/:id */ });
    it('sharer uploads video + chunk', async () => { /* POST /videos, chunks, complete */ });
    it('sharer shares wrapped key', async () => { /* POST /video_inbox */ });
    it('contact lists shared videos', async () => { /* GET /inboxes/:id/videos */ });
    it('contact downloads chunk', async () => { /* GET /inboxes/:id/videos/:vid/chunks/0 */ });
    it('sharer revokes', async () => { /* DELETE /inboxes/:id */ });
    it('contact is locked out', async () => { /* GET /inboxes/:id/videos → 404 */ });
  });

  // ... scenarios 2-8
});
```

### Estimated Size
~250-350 lines. 8 scenarios, ~20-25 test cases. Should add <1s to test suite.

### PIN Session Note
POST /inboxes and POST /video_inbox require PIN session (D20 door 2). Since D20 is deferred for client but backend middleware is still active, tests must use `seedPinSession()` + `X-Pin-Session-Token` header. When D20 is unwired, these headers become no-ops.

## Dependencies
- **4.6 (revocation)** — scenarios 2, 5 need revocation working end-to-end
- **Sharer name bug fix** — scenario 1 should verify metadata_blob contains correct sharer name
- **Post-share video bug fix** — scenario 6 is specifically about this
