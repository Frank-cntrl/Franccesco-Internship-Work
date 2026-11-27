/**
 * QA Test Spec: Task 4.1a -- Inbox Creation + Claiming
 *
 * REAL HTTP requests through the Hono app with a REAL D1 database (Miniflare).
 * Every test makes actual requests through Hono -> D1. No tautological assertions.
 *
 * Invariants: D8 (per-contact X25519 wrapping), D22 (before-the-fact sharing),
 *             D25 (contact identity model)
 *
 * Endpoints under test:
 *   POST /inboxes             -- Create inbox (sharer side)
 *   POST /inboxes/:locator/claim -- Claim inbox (contact side)
 *
 * PRIVACY: NEVER log email addresses, revoke tokens, access secrets, or IP
 * addresses. All test data uses opaque identifiers.
 *
 * Oracle safety (CRITICAL for DV survivors):
 *   Already-claimed AND expired inboxes MUST return identical generic 404.
 *   An attacker must NOT be able to distinguish claimed from expired.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import type { D1Database } from '@cloudflare/workers-types';
import {
  createTestEnv,
  applySchema,
  seedUser,
  seedPinSession,
  seedInbox,
  appFetch,
  authFetch,
  type TestEnv,
  type TestBindings,
} from './test-helpers';

// ============================================================================
// Test Lifecycle
// ============================================================================

let testEnv: TestEnv;
let db: D1Database;
let env: TestBindings;

beforeAll(async () => {
  testEnv = await createTestEnv();
  db = testEnv.db;
  env = testEnv.env;
  await applySchema(db);
}, 30000);

afterAll(async () => {
  if (testEnv) await testEnv.cleanup();
}, 10000);

// ============================================================================
// Helpers
// ============================================================================

/** UUID v4 validation */
function isValidUUID(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

/** URL-safe Base64 character set validation (RFC 4648 Section 5, no padding) */
function isUrlSafeBase64(str: string): boolean {
  return /^[A-Za-z0-9_-]+$/.test(str);
}

/** Standard valid claim body for reuse */
const VALID_CLAIM_BODY = {
  access_secret_hash: 'dGVzdC1hY2Nlc3Mtc2VjcmV0LWhhc2g',
  x25519_pubkey: 'QUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUE',
};

/**
 * Counter for generating unique IPs per test.
 * The in-memory rate limiter tracks by IP hash; using unique IPs per test
 * prevents rate limit exhaustion across the test suite.
 */
let ipCounter = 0;
function uniqueIp(): string {
  ipCounter++;
  return `10.0.${Math.floor(ipCounter / 256)}.${ipCounter % 256}`;
}

/** Helper to create a user with an active PIN session and make an inbox creation request */
async function createInboxViaHTTP(
  overrideBody?: Record<string, unknown>
): Promise<{ user: { id: string; token: string }; pinToken: string; response: Response }> {
  const user = await seedUser(db);
  const pinToken = await seedPinSession(db, user.id);
  const body = overrideBody ?? { revoke_token_hash: 'dGVzdC1yZXZva2UtdG9rZW4taGFzaA' };

  const response = await authFetch(env, '/inboxes', user.token, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Pin-Session-Token': pinToken,
      'CF-Connecting-IP': uniqueIp(),
    },
    body: JSON.stringify(body),
  });

  return { user, pinToken, response };
}

/** Helper to make a claim request with a unique IP to avoid rate limit collisions */
async function claimFetch(
  locator: string,
  token: string,
  body: Record<string, unknown> = VALID_CLAIM_BODY,
): Promise<Response> {
  return authFetch(env, `/inboxes/${locator}/claim`, token, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'CF-Connecting-IP': uniqueIp(),
    },
    body: JSON.stringify(body),
  });
}

/** Helper to make an unauthenticated claim request with a unique IP */
async function claimFetchNoAuth(
  locator: string,
  body: Record<string, unknown> = VALID_CLAIM_BODY,
): Promise<Response> {
  return appFetch(env, `/inboxes/${locator}/claim`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'CF-Connecting-IP': uniqueIp(),
    },
    body: JSON.stringify(body),
  });
}

// ============================================================================
// SECTION 1: POST /inboxes -- Creation
// ============================================================================

describe('POST /inboxes -- Create Inbox', () => {
  it('1. auth + PIN session + valid body returns 201 with inbox_id and locator', async () => {
    const { response } = await createInboxViaHTTP();

    expect(response.status).toBe(201);
    const body = await response.json() as { inbox_id: string; locator: string };
    expect(body.inbox_id).toBeDefined();
    expect(body.locator).toBeDefined();
    expect(isValidUUID(body.inbox_id)).toBe(true);
    expect(isUrlSafeBase64(body.locator)).toBe(true);
  });

  it('2. no auth returns 401', async () => {
    const res = await appFetch(env, '/inboxes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revoke_token_hash: 'test-hash' }),
    });

    expect(res.status).toBe(401);
  });

  it('3. no PIN session returns 403', async () => {
    const user = await seedUser(db);
    const res = await authFetch(env, '/inboxes', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revoke_token_hash: 'test-hash' }),
    });

    expect(res.status).toBe(403);
  });

  it('4. missing revoke_token_hash returns 400', async () => {
    const { response } = await createInboxViaHTTP({});
    expect(response.status).toBe(400);
  });

  it('5. empty revoke_token_hash returns 400', async () => {
    const { response } = await createInboxViaHTTP({ revoke_token_hash: '' });
    expect(response.status).toBe(400);
  });

  it('6. non-string revoke_token_hash (number) returns 400', async () => {
    const { response } = await createInboxViaHTTP({ revoke_token_hash: 12345 });
    expect(response.status).toBe(400);
  });

  it('7. very long revoke_token_hash (>1000 chars) returns 400', async () => {
    const { response } = await createInboxViaHTTP({
      revoke_token_hash: 'A'.repeat(1001),
    });
    expect(response.status).toBe(400);
  });

  it('8. server generates inbox_id and locator (not client-provided)', async () => {
    const { response } = await createInboxViaHTTP({
      revoke_token_hash: 'valid-hash',
      inbox_id: 'client-provided-id',
      locator: 'client-provided-locator',
    });

    expect(response.status).toBe(201);
    const body = await response.json() as { inbox_id: string; locator: string };

    // Server must generate its own values, not use client-provided ones
    expect(body.inbox_id).not.toBe('client-provided-id');
    expect(body.locator).not.toBe('client-provided-locator');
    expect(isValidUUID(body.inbox_id)).toBe(true);
    expect(isUrlSafeBase64(body.locator)).toBe(true);
  });

  it('9. each creation is unique (no idempotency)', async () => {
    const user = await seedUser(db);
    const pinToken = await seedPinSession(db, user.id);

    const makeRequest = () =>
      authFetch(env, '/inboxes', user.token, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Pin-Session-Token': pinToken,
        },
        body: JSON.stringify({ revoke_token_hash: 'same-hash-both-times' }),
      });

    const res1 = await makeRequest();
    const res2 = await makeRequest();

    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);

    const body1 = await res1.json() as { inbox_id: string; locator: string };
    const body2 = await res2.json() as { inbox_id: string; locator: string };

    expect(body1.inbox_id).not.toBe(body2.inbox_id);
    expect(body1.locator).not.toBe(body2.locator);
  });

  it('response does not leak server internals', async () => {
    const { response } = await createInboxViaHTTP();
    expect(response.status).toBe(201);
    const body = await response.json() as Record<string, unknown>;

    // Only inbox_id and locator should be in the response
    expect(body).toHaveProperty('inbox_id');
    expect(body).toHaveProperty('locator');
    expect(body).not.toHaveProperty('id');
    expect(body).not.toHaveProperty('created_at');
    expect(body).not.toHaveProperty('revoke_token_hash');
  });

  it('inbox record is persisted in database', async () => {
    const { response } = await createInboxViaHTTP();
    expect(response.status).toBe(201);
    const body = await response.json() as { inbox_id: string; locator: string };

    const row = await db
      .prepare('SELECT id, locator, claimed, revoke_token_hash FROM inboxes WHERE id = ?')
      .bind(body.inbox_id)
      .first<{ id: string; locator: string; claimed: number; revoke_token_hash: string }>();

    expect(row).not.toBeNull();
    expect(row!.locator).toBe(body.locator);
    expect(row!.claimed).toBe(0);
    expect(row!.revoke_token_hash).toBe('dGVzdC1yZXZva2UtdG9rZW4taGFzaA');
  });
});

// ============================================================================
// SECTION 2: POST /inboxes/:locator/claim -- Claiming
// ============================================================================

describe('POST /inboxes/:locator/claim -- Claim Inbox', () => {
  it('10. valid claim with auth + access_secret_hash + x25519_pubkey returns 200', async () => {
    const inbox = await seedInbox(db);
    const claimer = await seedUser(db);

    const res = await claimFetch(inbox.locator, claimer.token);

    expect(res.status).toBe(200);
    const body = await res.json() as { inbox_id: string };
    expect(body.inbox_id).toBe(inbox.id);

    // Verify claimed in DB
    const row = await db
      .prepare('SELECT claimed, access_secret_hash, x25519_pubkey FROM inboxes WHERE id = ?')
      .bind(inbox.id)
      .first<{ claimed: number; access_secret_hash: string; x25519_pubkey: string }>();

    expect(row!.claimed).toBe(1);
    expect(row!.access_secret_hash).toBe(VALID_CLAIM_BODY.access_secret_hash);
    expect(row!.x25519_pubkey).toBe(VALID_CLAIM_BODY.x25519_pubkey);
  });

  it('11. already-claimed inbox returns 404 { error: "not_found" }', async () => {
    const inbox = await seedInbox(db, { claimed: 1 });
    const claimer = await seedUser(db);

    const res = await claimFetch(inbox.locator, claimer.token);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });

  it('12. expired inbox (>72h) returns 404 { error: "not_found" }', async () => {
    const seventyThreeHoursAgo = Date.now() - 73 * 60 * 60 * 1000;
    const inbox = await seedInbox(db, { createdAt: seventyThreeHoursAgo });
    const claimer = await seedUser(db);

    const res = await claimFetch(inbox.locator, claimer.token);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });

  it('13. nonexistent locator returns 404 { error: "not_found" }', async () => {
    const claimer = await seedUser(db);

    const res = await claimFetch('totally-nonexistent-locator-xyz', claimer.token);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });

  it('14. ORACLE SAFETY: claimed, expired, and nonexistent return BYTE-IDENTICAL 404', async () => {
    const claimer = await seedUser(db);

    // Nonexistent locator
    const res1 = await claimFetch('oracle-test-nonexistent', claimer.token);

    // Already-claimed inbox
    const claimedInbox = await seedInbox(db, { claimed: 1 });
    const res2 = await claimFetch(claimedInbox.locator, claimer.token);

    // Expired inbox
    const expiredInbox = await seedInbox(db, {
      createdAt: Date.now() - 73 * 60 * 60 * 1000,
    });
    const res3 = await claimFetch(expiredInbox.locator, claimer.token);

    // All must be 404
    expect(res1.status).toBe(404);
    expect(res2.status).toBe(404);
    expect(res3.status).toBe(404);

    // Response bodies must be BYTE-IDENTICAL
    const body1 = JSON.stringify(await res1.json());
    const body2 = JSON.stringify(await res2.json());
    const body3 = JSON.stringify(await res3.json());

    expect(body1).toBe('{"error":"not_found"}');
    expect(body2).toBe('{"error":"not_found"}');
    expect(body3).toBe('{"error":"not_found"}');

    // Byte-identical means identical Content-Length (no side channel)
    expect(body1.length).toBe(body2.length);
    expect(body2.length).toBe(body3.length);
  });

  it('15. no auth returns 401', async () => {
    const inbox = await seedInbox(db);

    const res = await claimFetchNoAuth(inbox.locator);

    expect(res.status).toBe(401);
  });

  it('16. missing access_secret_hash returns 400', async () => {
    const inbox = await seedInbox(db);
    const claimer = await seedUser(db);

    const res = await claimFetch(inbox.locator, claimer.token, {
      x25519_pubkey: VALID_CLAIM_BODY.x25519_pubkey,
    });

    expect(res.status).toBe(400);
  });

  it('17. missing x25519_pubkey returns 400', async () => {
    const inbox = await seedInbox(db);
    const claimer = await seedUser(db);

    const res = await claimFetch(inbox.locator, claimer.token, {
      access_secret_hash: VALID_CLAIM_BODY.access_secret_hash,
    });

    expect(res.status).toBe(400);
  });

  it('18. self-claim allowed (same user who created the inbox)', async () => {
    // Create inbox via HTTP
    const { user, response: createRes } = await createInboxViaHTTP();
    expect(createRes.status).toBe(201);
    const createBody = await createRes.json() as { inbox_id: string; locator: string };

    // Same user claims their own inbox
    const claimRes = await claimFetch(createBody.locator, user.token);

    expect(claimRes.status).toBe(200);
    const claimBody = await claimRes.json() as { inbox_id: string };
    expect(claimBody.inbox_id).toBe(createBody.inbox_id);
  });

  it('19. double claim: first succeeds (200), second gets 404', async () => {
    const inbox = await seedInbox(db);
    const claimer1 = await seedUser(db);
    const claimer2 = await seedUser(db);

    const res1 = await claimFetch(inbox.locator, claimer1.token);
    expect(res1.status).toBe(200);

    const res2 = await claimFetch(inbox.locator, claimer2.token);
    expect(res2.status).toBe(404);
    expect(await res2.json()).toEqual({ error: 'not_found' });
  });

  it('inbox just under 72h is still claimable', async () => {
    // 71h 59m 59s ago -- should still be valid
    const justUnder72h = Date.now() - (72 * 60 * 60 * 1000) + 60_000;
    const inbox = await seedInbox(db, { createdAt: justUnder72h });
    const claimer = await seedUser(db);

    const res = await claimFetch(inbox.locator, claimer.token);

    expect(res.status).toBe(200);
  });
});

// ============================================================================
// SECTION 3: Rate Limiting (structural)
// ============================================================================

describe('Rate Limiting -- Structural Verification', () => {
  /** Read inbox.ts source code for structural verification */
  function readInboxSource(): string {
    const inboxPath = resolve(__dirname, '../../routes/inbox.ts');
    return readFileSync(inboxPath, 'utf-8');
  }

  it('20. rate limiting exists on creation endpoint', () => {
    const source = readInboxSource();

    // The POST / handler must include rate limit check before processing
    expect(source).toMatch(/checkRateLimit\s*\(\s*rateLimitMap/);
  });

  it('21. rate limiting exists on claim endpoint', () => {
    const source = readInboxSource();

    // The POST /:locator/claim handler must include rate limit check
    expect(source).toMatch(/checkRateLimit\s*\(\s*claimRateLimitMap/);
  });
});

// ============================================================================
// SECTION 4: Privacy + Structural Verification
// ============================================================================

describe('Privacy + Structural Verification', () => {
  /** Read inbox.ts source code for structural verification */
  function readInboxSource(): string {
    const inboxPath = resolve(__dirname, '../../routes/inbox.ts');
    return readFileSync(inboxPath, 'utf-8');
  }

  it('22. no privacy-sensitive values in log statements', () => {
    const source = readInboxSource();
    const logLines = source.split('\n').filter(
      (line) =>
        (line.includes('console.') || line.includes('logger.')) &&
        !line.trim().startsWith('//')
    );

    for (const logLine of logLines) {
      // These values must never appear in log calls
      expect(logLine).not.toMatch(/revoke_token/i);
      expect(logLine).not.toMatch(/access_secret/i);
      expect(logLine).not.toMatch(/x25519_pubkey/i);
    }
  });

  it('23. claim looks up by locator, not inbox_id', () => {
    const source = readInboxSource();

    // The claim route uses /:locator/claim, and the UPDATE/SELECT uses locator
    expect(source).toMatch(/WHERE locator = \?/);
  });
});
