/**
 * PIN Reset Tests — Task 5.1c (D27)
 *
 * REAL HTTP tests through Hono + Miniflare D1. Every test makes a real
 * HTTP request via app.request() and asserts on the actual response.
 *
 * Coverage:
 *   - POST /auth/pin/reset: correct reset_token when locked out
 *   - Lockout precondition enforcement
 *   - Wrong reset_token → generic error (oracle-safe)
 *   - Missing/empty fields
 *   - After reset: new PIN works, old PIN does not
 *
 * Privacy: No real email addresses, PII, or credentials. Opaque IDs only.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import {
  createTestEnv,
  applySchema,
  seedUser,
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
// Helpers
// ============================================================================

/**
 * Seed a locked-out user with a known reset_token_hash.
 * Returns the user, raw reset token, and its SHA-256 hash.
 */
async function seedLockedUser(overrides: { pinAttempts?: number } = {}) {
  const rawResetToken = 'test-reset-token-' + crypto.randomUUID();
  const resetTokenHash = await sha256Hex(rawResetToken);

  const user = await seedUser(db, {
    pinAttempts: overrides.pinAttempts ?? 10,
    resetTokenHash,
  });

  return { user, rawResetToken, resetTokenHash };
}

// ============================================================================
// POST /auth/pin/reset — Core Functionality
// ============================================================================

describe('POST /auth/pin/reset — Core Functionality', () => {
  it('correct reset_token when locked out → new PIN set, counters reset', async () => {
    const { user, rawResetToken } = await seedLockedUser();

    const res = await authFetch(env, '/auth/pin/reset', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset_token: rawResetToken, new_pin: '9999' }),
    });

    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body.success).toBe(true);

    // Verify DB state: pin_attempts reset, pin_locked_until cleared
    const row = await db.prepare(
      'SELECT pin_attempts, pin_locked_until, pin_hash FROM users WHERE id = ?'
    ).bind(user.id).first<{
      pin_attempts: number;
      pin_locked_until: number | null;
      pin_hash: string;
    }>();

    expect(row!.pin_attempts).toBe(0);
    expect(row!.pin_locked_until).toBeNull();
    // pin_hash should be updated (different from original)
    expect(row!.pin_hash).not.toBe(user.pinHash);
    expect(row!.pin_hash).toBeTruthy();
  });

  it('reset_token_hash is NOT deleted after successful reset (persistent)', async () => {
    const { user, rawResetToken } = await seedLockedUser();

    await authFetch(env, '/auth/pin/reset', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset_token: rawResetToken, new_pin: '5678' }),
    });

    // Verify reset_token_hash is still in the database
    const row = await db.prepare(
      'SELECT reset_token_hash FROM users WHERE id = ?'
    ).bind(user.id).first<{ reset_token_hash: string | null }>();

    expect(row!.reset_token_hash).toBeTruthy();
  });
});

// ============================================================================
// POST /auth/pin/reset — Lockout Precondition
// ============================================================================

describe('POST /auth/pin/reset — Lockout Precondition', () => {
  it('rejects when NOT locked out (pin_attempts < 10)', async () => {
    const { user, rawResetToken } = await seedLockedUser({ pinAttempts: 5 });

    const res = await authFetch(env, '/auth/pin/reset', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset_token: rawResetToken, new_pin: '9999' }),
    });

    // Oracle-safe: same generic error as wrong token
    expect(res.status).toBe(401);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('Invalid reset credentials');
  });

  it('rejects when pin_attempts is 0 (no failures)', async () => {
    const rawResetToken = 'test-reset-token-' + crypto.randomUUID();
    const resetTokenHash = await sha256Hex(rawResetToken);

    const user = await seedUser(db, {
      pinAttempts: 0,
      resetTokenHash,
    });

    const res = await authFetch(env, '/auth/pin/reset', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset_token: rawResetToken, new_pin: '9999' }),
    });

    expect(res.status).toBe(401);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('Invalid reset credentials');
  });
});

// ============================================================================
// POST /auth/pin/reset — Wrong Token (Oracle-Safe)
// ============================================================================

describe('POST /auth/pin/reset — Wrong Token (Oracle-Safe)', () => {
  it('wrong reset_token returns same error as non-locked account', async () => {
    const { user } = await seedLockedUser();

    const res = await authFetch(env, '/auth/pin/reset', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset_token: 'totally-wrong-token', new_pin: '9999' }),
    });

    expect(res.status).toBe(401);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('Invalid reset credentials');
  });

  it('oracle-safe: identical error for wrong token and non-locked account', async () => {
    // Case 1: locked + wrong token
    const { user: lockedUser } = await seedLockedUser();
    const resLocked = await authFetch(env, '/auth/pin/reset', lockedUser.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset_token: 'wrong-token', new_pin: '9999' }),
    });

    // Case 2: not locked + correct token
    const rawToken = 'test-reset-token-' + crypto.randomUUID();
    const tokenHash = await sha256Hex(rawToken);
    const notLockedUser = await seedUser(db, {
      pinAttempts: 3,
      resetTokenHash: tokenHash,
    });
    const resNotLocked = await authFetch(env, '/auth/pin/reset', notLockedUser.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset_token: rawToken, new_pin: '9999' }),
    });

    // Both should return identical status and error
    expect(resLocked.status).toBe(resNotLocked.status);
    const bodyLocked = await resLocked.json() as Record<string, unknown>;
    const bodyNotLocked = await resNotLocked.json() as Record<string, unknown>;
    expect(bodyLocked.error).toBe(bodyNotLocked.error);
  });
});

// ============================================================================
// POST /auth/pin/reset — Input Validation
// ============================================================================

describe('POST /auth/pin/reset — Input Validation', () => {
  it('rejects when reset_token is missing', async () => {
    const { user } = await seedLockedUser();

    const res = await authFetch(env, '/auth/pin/reset', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ new_pin: '9999' }),
    });

    expect(res.status).toBe(400);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBeDefined();
  });

  it('rejects when new_pin is missing', async () => {
    const { user, rawResetToken } = await seedLockedUser();

    const res = await authFetch(env, '/auth/pin/reset', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset_token: rawResetToken }),
    });

    expect(res.status).toBe(400);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBeDefined();
  });

  it('rejects when new_pin is empty string', async () => {
    const { user, rawResetToken } = await seedLockedUser();

    const res = await authFetch(env, '/auth/pin/reset', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset_token: rawResetToken, new_pin: '' }),
    });

    expect(res.status).toBe(400);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBeDefined();
  });

  it('requires authentication (no JWT)', async () => {
    const res = await authFetch(env, '/auth/pin/reset', 'invalid-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset_token: 'some-token', new_pin: '9999' }),
    });

    expect(res.status).toBe(401);
  });
});

// ============================================================================
// POST /auth/pin/reset — Post-Reset PIN Verification
// ============================================================================

describe('POST /auth/pin/reset — Post-Reset PIN Verification', () => {
  it('after PIN reset: can verify with new PIN', async () => {
    const newPin = '5678';
    const { user, rawResetToken } = await seedLockedUser();

    // Reset the PIN
    const resetRes = await authFetch(env, '/auth/pin/reset', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset_token: rawResetToken, new_pin: newPin }),
    });
    expect(resetRes.status).toBe(200);

    // Now verify with the new PIN
    const verifyRes = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: newPin }),
    });

    expect(verifyRes.status).toBe(200);
    const body = await verifyRes.json() as Record<string, unknown>;
    expect(body.verified).toBe(true);
  });

  it('after PIN reset: old PIN no longer works', async () => {
    const { user, rawResetToken } = await seedLockedUser();

    // Reset the PIN
    const resetRes = await authFetch(env, '/auth/pin/reset', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset_token: rawResetToken, new_pin: '5678' }),
    });
    expect(resetRes.status).toBe(200);

    // Try the old PIN — should fail
    const verifyRes = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(verifyRes.status).toBe(401);
    const body = await verifyRes.json() as Record<string, unknown>;
    expect(body.error).toBe('Invalid PIN');
  });
});
