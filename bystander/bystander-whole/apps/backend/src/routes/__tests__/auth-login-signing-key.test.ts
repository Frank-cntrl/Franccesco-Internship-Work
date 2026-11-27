/**
 * Login Signing Key Integration Tests
 *
 * REAL HTTP tests through the full Hono app with Miniflare D1.
 * Verifies that POST /auth/login correctly stores and returns
 * signing_public_key when provided in the request body.
 *
 * Coverage:
 *   - Login with signing_public_key → 200, key persisted in DB, returned in response
 *   - Login without signing_public_key → 200, existing key unchanged
 *   - Login with signing_public_key replaces previous key
 *   - Login with invalid signing_public_key type → 400
 *
 * PRIVACY: No real email addresses, PII, or credentials. Opaque IDs only.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import {
  createTestEnv,
  applySchema,
  appFetch,
  generateP256Keypair,
  type TestEnv,
  type TestBindings,
} from './test-helpers';
import { hashPassword } from '../../services/auth';

let testEnv: TestEnv;
let db: D1Database;
let env: TestBindings;

const TEST_PASSWORD = 'testpassword';
let passwordHash: string;
let userCounter = 0;

async function seedLoginUser(signingKey?: string): Promise<{ id: string; email: string }> {
  userCounter++;
  const id = `login-test-${userCounter}-${Date.now()}`;
  const email = `login-${userCounter}-${Date.now()}@test.local`;
  const now = Date.now();

  await db.prepare(`
    INSERT INTO users (id, email, password_hash, signing_public_key, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).bind(id, email, passwordHash, signingKey ?? null, now, now).run();

  return { id, email };
}

async function loginRequest(
  email: string,
  password: string,
  extraBody?: Record<string, unknown>
): Promise<Response> {
  return appFetch(env, '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, ...extraBody }),
  });
}

describe('Login signing_public_key integration', () => {
  beforeAll(async () => {
    testEnv = await createTestEnv();
    db = testEnv.db;
    env = testEnv.env;
    await applySchema(db);
    passwordHash = await hashPassword(TEST_PASSWORD);
  }, 30_000);

  afterAll(async () => {
    await testEnv.cleanup();
  }, 10_000);

  it('should store signing_public_key in DB when provided at login', async () => {
    const { publicKeyBase64 } = await generateP256Keypair();
    const { email } = await seedLoginUser();

    const res = await loginRequest(email, TEST_PASSWORD, {
      signing_public_key: publicKeyBase64,
    });

    expect(res.status).toBe(200);

    const body = await res.json() as Record<string, unknown>;
    expect(body.signing_public_key).toBe(publicKeyBase64);

    // Verify DB was updated
    const row = await db.prepare('SELECT signing_public_key FROM users WHERE email = ?')
      .bind(email)
      .first<{ signing_public_key: string | null }>();
    expect(row?.signing_public_key).toBe(publicKeyBase64);
  });

  it('should not change existing signing_public_key when not provided', async () => {
    const existingKey = 'existing-key-value';
    const { email } = await seedLoginUser(existingKey);

    const res = await loginRequest(email, TEST_PASSWORD);

    expect(res.status).toBe(200);

    const body = await res.json() as Record<string, unknown>;
    expect(body.signing_public_key).toBe(existingKey);

    // Verify DB unchanged
    const row = await db.prepare('SELECT signing_public_key FROM users WHERE email = ?')
      .bind(email)
      .first<{ signing_public_key: string | null }>();
    expect(row?.signing_public_key).toBe(existingKey);
  });

  it('should replace previous signing_public_key on re-login', async () => {
    const { publicKeyBase64: oldKey } = await generateP256Keypair();
    const { publicKeyBase64: newKey } = await generateP256Keypair();
    const { email } = await seedLoginUser(oldKey);

    const res = await loginRequest(email, TEST_PASSWORD, {
      signing_public_key: newKey,
    });

    expect(res.status).toBe(200);

    const body = await res.json() as Record<string, unknown>;
    expect(body.signing_public_key).toBe(newKey);

    // Verify DB has the new key
    const row = await db.prepare('SELECT signing_public_key FROM users WHERE email = ?')
      .bind(email)
      .first<{ signing_public_key: string | null }>();
    expect(row?.signing_public_key).toBe(newKey);
  });

  it('should reject non-string signing_public_key with 400', async () => {
    const { email } = await seedLoginUser();

    const res = await loginRequest(email, TEST_PASSWORD, {
      signing_public_key: 12345,
    });

    expect(res.status).toBe(400);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toMatch(/signing_public_key/);
  });
});
