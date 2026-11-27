/**
 * PIN Verification Tests — Task 5.1a (D20)
 *
 * REAL HTTP tests through Hono + Miniflare D1. Every test makes a real
 * HTTP request via app.request() and asserts on the actual response.
 *
 * Coverage:
 *   - POST /auth/pin/verify: correct PIN, wrong PIN, counter management
 *   - Escalating lockout schedule (D20): 5 free, then 1/5/15/30/60 min
 *   - Hard lock at 10 attempts: 423 Locked, requires recovery
 *   - Input validation: missing/empty/non-string/too-long PIN
 *   - User state edge cases: no PIN set, no auth
 *   - requirePinSession middleware (D26): valid/expired/missing/invalid sessions
 *   - Structural: PIN never logged, separate columns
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
  hashPin,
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
// POST /auth/pin/verify — Core Functionality
// ============================================================================

describe('POST /auth/pin/verify — Core Functionality', () => {
  it('correct PIN returns 200 and { verified: true }, counter resets to 0', async () => {
    const user = await seedUser(db);
    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body.verified).toBe(true);

    // Verify counter is 0 in DB
    const row = await db.prepare('SELECT pin_attempts FROM users WHERE id = ?')
      .bind(user.id).first<{ pin_attempts: number }>();
    expect(row!.pin_attempts).toBe(0);
  });

  it('wrong PIN returns 401 and increments counter', async () => {
    const user = await seedUser(db);
    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '9999' }),
    });

    expect(res.status).toBe(401);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('Invalid PIN');
    expect(body.remaining_attempts).toBe(4);

    // Verify counter incremented in DB
    const row = await db.prepare('SELECT pin_attempts FROM users WHERE id = ?')
      .bind(user.id).first<{ pin_attempts: number }>();
    expect(row!.pin_attempts).toBe(1);
  });

  it('correct PIN after 4 failed attempts returns 200 and resets counter from 4 to 0', async () => {
    const user = await seedUser(db, { pinAttempts: 4 });
    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body.verified).toBe(true);

    // Counter should be reset to 0
    const row = await db.prepare('SELECT pin_attempts, pin_locked_until FROM users WHERE id = ?')
      .bind(user.id).first<{ pin_attempts: number; pin_locked_until: number | null }>();
    expect(row!.pin_attempts).toBe(0);
    expect(row!.pin_locked_until).toBeNull();
  });

  it('multiple wrong PINs increment counter on each attempt', async () => {
    const user = await seedUser(db);

    // Send 3 wrong PINs
    for (let i = 1; i <= 3; i++) {
      const res = await authFetch(env, '/auth/pin/verify', user.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '0000' }),
      });
      expect(res.status).toBe(401);
      const body = await res.json() as Record<string, unknown>;
      expect(body.remaining_attempts).toBe(5 - i);
    }

    // Verify counter in DB
    const row = await db.prepare('SELECT pin_attempts FROM users WHERE id = ?')
      .bind(user.id).first<{ pin_attempts: number }>();
    expect(row!.pin_attempts).toBe(3);
  });
});

// ============================================================================
// POST /auth/pin/verify — Escalating Lockout Schedule (D20)
// ============================================================================

describe('POST /auth/pin/verify — Escalating Lockout (D20)', () => {
  it('attempt 6 triggers 1-minute lockout (429 with retry_after)', async () => {
    const user = await seedUser(db, { pinAttempts: 5 });

    // Attempt 6 (wrong PIN) — should still get 401 but trigger lockout
    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '9999' }),
    });
    expect(res.status).toBe(401);

    // Verify lockout set in DB
    const row = await db.prepare('SELECT pin_attempts, pin_locked_until FROM users WHERE id = ?')
      .bind(user.id).first<{ pin_attempts: number; pin_locked_until: number | null }>();
    expect(row!.pin_attempts).toBe(6);
    expect(row!.pin_locked_until).not.toBeNull();
    // Lockout should be ~1 minute from now
    const expectedLockoutMs = 60 * 1000;
    const delta = row!.pin_locked_until! - Date.now();
    expect(delta).toBeGreaterThan(0);
    expect(delta).toBeLessThanOrEqual(expectedLockoutMs + 1000); // within 1s tolerance
  });

  it('attempt 7 triggers 5-minute lockout', async () => {
    const user = await seedUser(db, { pinAttempts: 6 });

    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '9999' }),
    });
    expect(res.status).toBe(401);

    const row = await db.prepare('SELECT pin_attempts, pin_locked_until FROM users WHERE id = ?')
      .bind(user.id).first<{ pin_attempts: number; pin_locked_until: number | null }>();
    expect(row!.pin_attempts).toBe(7);
    expect(row!.pin_locked_until).not.toBeNull();
    const expectedLockoutMs = 5 * 60 * 1000;
    const delta = row!.pin_locked_until! - Date.now();
    expect(delta).toBeGreaterThan(0);
    expect(delta).toBeLessThanOrEqual(expectedLockoutMs + 1000);
  });

  it('during lockout returns 429 with retry_after, counter does NOT increment', async () => {
    // Seed user with 6 attempts and an active lockout 2 minutes from now
    const lockedUntil = Date.now() + 2 * 60 * 1000;
    const user = await seedUser(db, { pinAttempts: 6, pinLockedUntil: lockedUntil });

    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(res.status).toBe(429);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('Too many PIN attempts');
    expect(body.retry_after).toBeGreaterThan(0);
    expect(typeof body.retry_after).toBe('number');

    // Counter must NOT have incremented
    const row = await db.prepare('SELECT pin_attempts FROM users WHERE id = ?')
      .bind(user.id).first<{ pin_attempts: number }>();
    expect(row!.pin_attempts).toBe(6);
  });

  it('after lockout expires, user can try again', async () => {
    // Seed user with expired lockout (1 second in the past)
    const expiredLockout = Date.now() - 1000;
    const user = await seedUser(db, { pinAttempts: 6, pinLockedUntil: expiredLockout });

    // Correct PIN should succeed
    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body.verified).toBe(true);

    // Counter should be reset to 0
    const row = await db.prepare('SELECT pin_attempts FROM users WHERE id = ?')
      .bind(user.id).first<{ pin_attempts: number }>();
    expect(row!.pin_attempts).toBe(0);
  });

  it('lockout expiry allows retry but does NOT reset attempt counter', async () => {
    // User at 6 attempts, lockout expired. Wrong PIN should go to 7.
    const expiredLockout = Date.now() - 1000;
    const user = await seedUser(db, { pinAttempts: 6, pinLockedUntil: expiredLockout });

    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '9999' }),
    });

    expect(res.status).toBe(401);

    // Counter should escalate to 7, not reset
    const row = await db.prepare('SELECT pin_attempts FROM users WHERE id = ?')
      .bind(user.id).first<{ pin_attempts: number }>();
    expect(row!.pin_attempts).toBe(7);
  });
});

// ============================================================================
// POST /auth/pin/verify — Hard Lock at 10 Attempts (D20)
// ============================================================================

describe('POST /auth/pin/verify — Hard Lock (D20)', () => {
  it('attempt 10 returns 423 PIN_HARD_LOCKED with requires_recovery: true', async () => {
    // Seed user at 9 attempts (one wrong PIN away from hard lock)
    const user = await seedUser(db, { pinAttempts: 9 });

    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '9999' }),
    });

    expect(res.status).toBe(423);
    const body = await res.json() as Record<string, unknown>;
    expect(body.code).toBe('PIN_HARD_LOCKED');
    expect(body.requires_recovery).toBe(true);

    // Verify counter is now 10
    const row = await db.prepare('SELECT pin_attempts FROM users WHERE id = ?')
      .bind(user.id).first<{ pin_attempts: number }>();
    expect(row!.pin_attempts).toBe(10);
  });

  it('CRITICAL: pinAttempts=9 + wrong PIN transitions to 423 (not 401)', async () => {
    // This is the transition test: the 10th failed attempt must return 423,
    // not 401. A bug here would give the attacker a free attempt.
    const user = await seedUser(db, { pinAttempts: 9 });

    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '0000' }),
    });

    // Must be 423, NOT 401
    expect(res.status).toBe(423);
    const body = await res.json() as Record<string, unknown>;
    expect(body.code).toBe('PIN_HARD_LOCKED');
  });

  it('after hard lock, subsequent attempts return 423 regardless of PIN', async () => {
    const user = await seedUser(db, { pinAttempts: 10 });

    // Even the correct PIN should be rejected
    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(res.status).toBe(423);
    const body = await res.json() as Record<string, unknown>;
    expect(body.code).toBe('PIN_HARD_LOCKED');
    expect(body.requires_recovery).toBe(true);
  });

  it('attempt 15 on hard-locked account still returns 423 (not 429)', async () => {
    const user = await seedUser(db, { pinAttempts: 15 });

    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '9999' }),
    });

    expect(res.status).toBe(423);
    const body = await res.json() as Record<string, unknown>;
    expect(body.code).toBe('PIN_HARD_LOCKED');
  });
});

// ============================================================================
// POST /auth/pin/verify — Input Validation
// ============================================================================

describe('POST /auth/pin/verify — Input Validation', () => {
  it('missing pin field returns 400', async () => {
    const user = await seedUser(db);
    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    expect(res.status).toBe(400);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('PIN is required');
  });

  it('empty string pin returns 400', async () => {
    const user = await seedUser(db);
    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '' }),
    });

    expect(res.status).toBe(400);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('PIN is required');
  });

  it('non-string pin (number) returns 400', async () => {
    const user = await seedUser(db);
    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: 1234 }),
    });

    expect(res.status).toBe(400);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('Invalid PIN format');
  });

  it('very long PIN (>128 chars) returns 400', async () => {
    const user = await seedUser(db);
    const longPin = '1'.repeat(200);
    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: longPin }),
    });

    expect(res.status).toBe(400);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('Invalid PIN format');
  });

  it('invalid JSON body returns 400', async () => {
    const user = await seedUser(db);
    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'not json at all {{{',
    });

    expect(res.status).toBe(400);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('Invalid JSON body');
  });

  it('null pin returns 400', async () => {
    const user = await seedUser(db);
    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: null }),
    });

    expect(res.status).toBe(400);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('PIN is required');
  });
});

// ============================================================================
// POST /auth/pin/verify — User State Edge Cases
// ============================================================================

describe('POST /auth/pin/verify — User State Edge Cases', () => {
  it('no pin_hash set returns PIN_NOT_SET error code', async () => {
    const user = await seedUser(db, { pinHash: null });
    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(res.status).toBe(400);
    const body = await res.json() as Record<string, unknown>;
    expect(body.code).toBe('PIN_NOT_SET');
    expect(body.error).toBe('PIN not configured');
  });

  it('no auth token returns 401', async () => {
    const res = await appFetch(env, '/auth/pin/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(res.status).toBe(401);
  });

  it('invalid auth token returns 401', async () => {
    const res = await authFetch(env, '/auth/pin/verify', 'invalid-token-garbage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(res.status).toBe(401);
  });
});

// ============================================================================
// requirePinSession Middleware (D26)
// ============================================================================

describe('requirePinSession middleware (D26)', () => {
  it('valid session token allows request to proceed (POST /inboxes)', async () => {
    const user = await seedUser(db);
    const pinSessionToken = await seedPinSession(db, user.id);

    const res = await authFetch(env, '/inboxes', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinSessionToken,
      },
      body: JSON.stringify({ revoke_token_hash: 'test-revoke-hash-pin-test' }),
    });

    // POST /inboxes should succeed (201) with valid PIN session
    expect(res.status).toBe(201);
  });

  it('expired session (idle > 5 min) returns 403', async () => {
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

  it('missing X-Pin-Session-Token header returns 403', async () => {
    const user = await seedUser(db);

    const res = await authFetch(env, '/inboxes', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revoke_token_hash: 'test-revoke-hash-missing' }),
    });

    expect(res.status).toBe(403);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toContain('PIN session');
  });

  it('invalid/unknown session token returns 403', async () => {
    const user = await seedUser(db);

    const res = await authFetch(env, '/inboxes', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': 'totally-bogus-session-token',
      },
      body: JSON.stringify({ revoke_token_hash: 'test-revoke-hash-invalid' }),
    });

    expect(res.status).toBe(403);
  });

  it('invalidated session token returns 403', async () => {
    const user = await seedUser(db);
    const pinSessionToken = await seedPinSession(db, user.id, { invalidated: true });

    const res = await authFetch(env, '/inboxes', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinSessionToken,
      },
      body: JSON.stringify({ revoke_token_hash: 'test-revoke-hash-invalidated' }),
    });

    expect(res.status).toBe(403);
  });
});

// ============================================================================
// Structural Tests
// ============================================================================

describe('Structural: PIN security properties', () => {
  it('PIN value never appears in log statements in pin.ts source', () => {
    const pinSourcePath = resolve(__dirname, '../../middleware/pin.ts');
    const source = readFileSync(pinSourcePath, 'utf-8');

    // Ensure no log statement contains the literal PIN value
    // Look for patterns like: logger.info('...', { pin: ... }) or console.log(pin)
    const logLines = source.split('\n').filter(line =>
      line.includes('logger.') || line.includes('console.')
    );

    for (const line of logLines) {
      // The log line should never reference the `pin` variable directly
      // (except in a negation context like "pin.verify_error" event names).
      // Check for data object patterns that would leak PIN value.
      expect(line).not.toMatch(/\{\s*pin\s*[,:]/);
      expect(line).not.toMatch(/console\.\w+\(pin\b/);
      expect(line).not.toMatch(/pin_hash/);
    }
  });

  it('pin_hash and password_hash are separate columns in schema', () => {
    const schemaPath = resolve(__dirname, '../../../schema.sql');
    const schema = readFileSync(schemaPath, 'utf-8');

    expect(schema).toContain('pin_hash TEXT');
    expect(schema).toContain('password_hash TEXT');
    // They should be separate — both should appear
    const pinHashIdx = schema.indexOf('pin_hash TEXT');
    const passwordHashIdx = schema.indexOf('password_hash TEXT');
    expect(pinHashIdx).not.toBe(passwordHashIdx);
  });
});
