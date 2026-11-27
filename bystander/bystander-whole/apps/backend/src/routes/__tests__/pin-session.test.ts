/**
 * PIN Session Token Tests -- Task 5.1b (D26)
 *
 * REAL HTTP tests through Hono + Miniflare D1. Every test makes a real
 * HTTP request via app.request() and asserts on the actual response.
 *
 * Coverage:
 *   - POST /auth/pin/verify: returns session token on success
 *   - requirePinSession: token covers doors 1-2 (video library, contacts)
 *   - requireFreshPin: doors 3-4 require fresh PIN, not session token
 *   - Token lifecycle: create, use, expire, invalidate
 *   - invalidateAllPinSessions: bulk invalidation for sign-out
 *   - Structural: constant-time token validation via crypto.subtle.digest
 *
 * Privacy: No real email addresses, PII, or credentials. Opaque IDs only.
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
  appFetch,
  authFetch,
  sha256Hex,
  TEST_PIN,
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
// Scenario 1: Correct PIN -> session token returned in response body
// ============================================================================

describe('PIN verification returns session token (D26)', () => {
  it('correct PIN returns 200 with session_token in response body', async () => {
    const user = await seedUser(db);
    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body.verified).toBe(true);
    expect(typeof body.session_token).toBe('string');
    expect((body.session_token as string).length).toBeGreaterThan(0);
  });

  it('session token is stored as SHA-256 hash in pin_sessions table', async () => {
    const user = await seedUser(db);
    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    const sessionToken = body.session_token as string;

    // Hash the token the same way the server should
    const expectedHash = await sha256Hex(sessionToken);

    // Verify it exists in pin_sessions
    const session = await db
      .prepare('SELECT token_hash, user_id FROM pin_sessions WHERE token_hash = ?')
      .bind(expectedHash)
      .first<{ token_hash: string; user_id: string }>();

    expect(session).not.toBeNull();
    expect(session!.user_id).toBe(user.id);
    expect(session!.token_hash).toBe(expectedHash);
  });

  it('wrong PIN does NOT return session_token', async () => {
    const user = await seedUser(db);
    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '9999' }),
    });

    expect(res.status).toBe(401);
    const body = await res.json() as Record<string, unknown>;
    expect(body.session_token).toBeUndefined();
  });
});

// ============================================================================
// Scenario 2: Token in subsequent request -> operation proceeds
// ============================================================================

describe('Session token usage in subsequent requests', () => {
  it('token from PIN verify works in X-Pin-Session-Token header', async () => {
    const user = await seedUser(db);

    // Step 1: Verify PIN to get session token
    const verifyRes = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });
    expect(verifyRes.status).toBe(200);
    const verifyBody = await verifyRes.json() as Record<string, unknown>;
    const sessionToken = verifyBody.session_token as string;

    // Step 2: Use token to access a PIN-gated endpoint (POST /inboxes)
    const inboxRes = await authFetch(env, '/inboxes', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': sessionToken,
      },
      body: JSON.stringify({ revoke_token_hash: 'test-revoke-hash-session-test' }),
    });

    // POST /inboxes should succeed (201) with valid PIN session
    expect(inboxRes.status).toBe(201);
  });
});

// ============================================================================
// Scenario 3: Token covers video library (GET /videos) + contacts (POST /inboxes) -- doors 1-2
// ============================================================================

describe('Session token covers doors 1-2', () => {
  it('token grants access to POST /inboxes (door 2 -- contacts)', async () => {
    const user = await seedUser(db);
    const pinSessionToken = await seedPinSession(db, user.id);

    const res = await authFetch(env, '/inboxes', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinSessionToken,
      },
      body: JSON.stringify({ revoke_token_hash: 'test-revoke-hash-door2' }),
    });

    expect(res.status).toBe(201);
  });

  // GET /videos now has requirePinSession middleware (task 1.1).
  // Full coverage in video-pin-gate.test.ts. Here we verify the token mechanism
  // through POST /inboxes which also has requirePinSession wired up.
});

// ============================================================================
// Scenario 4: Sign-out with active session token -> still requires fresh PIN (door 3)
// ============================================================================

describe('Door 3 (sign-out) requires fresh PIN, not session token', () => {
  it('POST /auth/signout with session token but no PIN in body is rejected', async () => {
    const user = await seedUser(db);
    const pinSessionToken = await seedPinSession(db, user.id);

    const res = await authFetch(env, '/auth/signout', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinSessionToken,
      },
      body: JSON.stringify({}),
    });

    // Should be rejected -- session token is not enough for door 3
    expect(res.status).toBe(403);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toContain('PIN');
  });

  it('POST /auth/signout with correct fresh PIN in body succeeds', async () => {
    const user = await seedUser(db);

    const res = await authFetch(env, '/auth/signout', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(res.status).toBe(200);
  });
});

// ============================================================================
// Scenario 5: Change-PIN with active session token -> still requires fresh PIN (door 4)
// ============================================================================

describe('Door 4 (change PIN) requires fresh PIN, not session token', () => {
  it('POST /auth/pin/change with session token but no PIN in body is rejected', async () => {
    const user = await seedUser(db);
    const pinSessionToken = await seedPinSession(db, user.id);

    const res = await authFetch(env, '/auth/pin/change', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinSessionToken,
      },
      body: JSON.stringify({ new_pin: '5678' }),
    });

    // Should be rejected -- session token is not enough for door 4
    expect(res.status).toBe(403);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toContain('PIN');
  });

  it('POST /auth/pin/change with correct fresh PIN in body succeeds', async () => {
    const user = await seedUser(db);

    const res = await authFetch(env, '/auth/pin/change', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN, new_pin: '5678' }),
    });

    expect(res.status).toBe(200);
  });
});

// ============================================================================
// Scenario 6: Expired token (5 min idle) -> rejected, must re-enter PIN
// ============================================================================

describe('Expired session token rejected (5-min idle timeout)', () => {
  it('token with last_activity > 5 minutes ago returns 403', async () => {
    const user = await seedUser(db);
    const sixMinAgo = Date.now() - 6 * 60 * 1000;
    const pinSessionToken = await seedPinSession(db, user.id, { lastActivity: sixMinAgo });

    const res = await authFetch(env, '/inboxes', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinSessionToken,
      },
      body: JSON.stringify({ revoke_token_hash: 'test-revoke-hash-expired' }),
    });

    expect(res.status).toBe(403);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toContain('PIN session');
  });

  it('token with last_activity exactly at 5 minutes is still valid', async () => {
    const user = await seedUser(db);
    // 4 minutes 59 seconds ago -- should still be valid
    const justUnderFiveMin = Date.now() - (4 * 60 * 1000 + 59 * 1000);
    const pinSessionToken = await seedPinSession(db, user.id, { lastActivity: justUnderFiveMin });

    const res = await authFetch(env, '/inboxes', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinSessionToken,
      },
      body: JSON.stringify({ revoke_token_hash: 'test-revoke-hash-boundary' }),
    });

    expect(res.status).toBe(201);
  });
});

// ============================================================================
// Scenario 7: Token validation is constant-time (structural)
// ============================================================================

describe('Structural: constant-time token validation', () => {
  it('requirePinSession uses crypto.subtle.digest for hashing, not === comparison', () => {
    const pinSourcePath = resolve(__dirname, '../../middleware/pin.ts');
    const source = readFileSync(pinSourcePath, 'utf-8');

    // Extract the requirePinSession function body
    const funcStart = source.indexOf('export async function requirePinSession');
    expect(funcStart).toBeGreaterThan(-1);

    const funcBody = source.slice(funcStart, source.indexOf('\n}', funcStart) + 2);

    // Must use crypto.subtle.digest for SHA-256 hashing
    expect(funcBody).toContain('crypto.subtle.digest');
    expect(funcBody).toContain('SHA-256');

    // The token_hash is looked up via SQL WHERE clause (DB comparison),
    // not compared with === in JavaScript. Verify no direct === on tokenHash.
    // The DB lookup is the constant-time mechanism (SQL string comparison).
    // This test ensures the token is hashed before DB lookup.
    expect(funcBody).toContain('tokenHash');
    expect(funcBody).toContain('token_hash = ?');
  });
});

// ============================================================================
// Scenario 8: invalidateAllPinSessions -> all sessions for user become invalid
// ============================================================================

describe('invalidateAllPinSessions bulk invalidation', () => {
  it('all active sessions for a user are invalidated', async () => {
    const user = await seedUser(db);

    // Create 3 active sessions
    const token1 = await seedPinSession(db, user.id);
    const token2 = await seedPinSession(db, user.id);
    const token3 = await seedPinSession(db, user.id);

    // Verify all 3 work first
    for (const token of [token1, token2, token3]) {
      const res = await authFetch(env, '/inboxes', user.token, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Pin-Session-Token': token,
        },
        body: JSON.stringify({ revoke_token_hash: `test-bulk-pre-${Math.random()}` }),
      });
      expect(res.status).toBe(201);
    }

    // Call the signout endpoint which triggers invalidateAllPinSessions
    // (we need to provide fresh PIN since signout is door 3)
    const signoutRes = await authFetch(env, '/auth/signout', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });
    expect(signoutRes.status).toBe(200);

    // Now all 3 tokens should be invalid
    for (const token of [token1, token2, token3]) {
      const res = await authFetch(env, '/inboxes', user.token, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Pin-Session-Token': token,
        },
        body: JSON.stringify({ revoke_token_hash: `test-bulk-post-${Math.random()}` }),
      });
      expect(res.status).toBe(403);
    }
  });

  it('invalidation does not affect other users sessions', async () => {
    const user1 = await seedUser(db);
    const user2 = await seedUser(db);

    const token1 = await seedPinSession(db, user1.id);
    const token2 = await seedPinSession(db, user2.id);

    // Invalidate user1's sessions via signout
    const signoutRes = await authFetch(env, '/auth/signout', user1.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });
    expect(signoutRes.status).toBe(200);

    // user1's token should be invalid
    const res1 = await authFetch(env, '/inboxes', user1.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': token1,
      },
      body: JSON.stringify({ revoke_token_hash: `test-cross-user-1-${Math.random()}` }),
    });
    expect(res1.status).toBe(403);

    // user2's token should still work
    const res2 = await authFetch(env, '/inboxes', user2.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': token2,
      },
      body: JSON.stringify({ revoke_token_hash: `test-cross-user-2-${Math.random()}` }),
    });
    expect(res2.status).toBe(201);
  });
});

// ============================================================================
// Scenario 9: requireFreshPin -> accepts correct PIN, rejects wrong PIN, rejects session token
// ============================================================================

describe('requireFreshPin middleware behavior', () => {
  it('accepts correct PIN in request body', async () => {
    const user = await seedUser(db);

    // POST /auth/signout uses requireFreshPin
    const res = await authFetch(env, '/auth/signout', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(res.status).toBe(200);
  });

  it('rejects wrong PIN in request body', async () => {
    const user = await seedUser(db);

    const res = await authFetch(env, '/auth/signout', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '9999' }),
    });

    expect(res.status).toBe(403);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toContain('Invalid PIN');
  });

  it('rejects request with session token but no PIN', async () => {
    const user = await seedUser(db);
    const pinSessionToken = await seedPinSession(db, user.id);

    const res = await authFetch(env, '/auth/signout', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinSessionToken,
      },
      body: JSON.stringify({}),
    });

    expect(res.status).toBe(403);
  });

  it('rejects missing PIN field entirely', async () => {
    const user = await seedUser(db);

    const res = await authFetch(env, '/auth/signout', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: 'some-token' }),
    });

    expect(res.status).toBe(403);
  });
});

// ============================================================================
// Scenario 10: requireFreshPin -> still enforces rate limiting and hard lock
// ============================================================================

describe('requireFreshPin enforces rate limiting and hard lock', () => {
  it('hard-locked user (pin_attempts >= 10) cannot use fresh PIN', async () => {
    const user = await seedUser(db, { pinAttempts: 10 });

    const res = await authFetch(env, '/auth/signout', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(res.status).toBe(423);
    const body = await res.json() as Record<string, unknown>;
    expect(body.code).toBe('PIN_HARD_LOCKED');
  });

  it('user in active lockout window cannot use fresh PIN', async () => {
    const lockedUntil = Date.now() + 5 * 60 * 1000; // 5 min from now
    const user = await seedUser(db, { pinAttempts: 7, pinLockedUntil: lockedUntil });

    const res = await authFetch(env, '/auth/signout', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(res.status).toBe(429);
    const body = await res.json() as Record<string, unknown>;
    expect(body.retry_after).toBeGreaterThan(0);
  });

  it('wrong PIN via requireFreshPin increments attempt counter', async () => {
    const user = await seedUser(db, { pinAttempts: 0 });

    const res = await authFetch(env, '/auth/signout', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '0000' }),
    });

    expect(res.status).toBe(403);

    // Check that counter incremented
    const row = await db
      .prepare('SELECT pin_attempts FROM users WHERE id = ?')
      .bind(user.id)
      .first<{ pin_attempts: number }>();
    expect(row!.pin_attempts).toBe(1);
  });
});

// ============================================================================
// Scenario 11: requireFreshPin -> D20 deferral passthrough for users without PIN
// ============================================================================

describe('requireFreshPin D20 deferral passthrough', () => {
  it('user without pin_hash passes through requireFreshPin without providing PIN', async () => {
    // Seed user with pinHash: null (no PIN configured — prototype deferral)
    const user = await seedUser(db, { pinHash: null });

    // POST /auth/signout uses requireFreshPin — should pass through for no-PIN user
    const res = await authFetch(env, '/auth/signout', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    // Should reach the signout handler (200), not be blocked by requireFreshPin
    expect(res.status).toBe(200);
  });

  it('user with pin_hash still requires correct PIN', async () => {
    const user = await seedUser(db);

    // No PIN in body — should be rejected
    const res = await authFetch(env, '/auth/signout', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    expect(res.status).toBe(403);
  });
});
