/**
 * Device Key Middleware Structured Logging Tests -- Task 1.2
 *
 * Verifies that structured log entries are emitted on every failure path
 * in the device key middleware, and that NONE of them contain userId,
 * signature values, key material, or token values.
 *
 * CRITICAL CONSTRAINT: No user-correlatable metadata in logs.
 * Logs can be subpoenaed. User activity timelines are weaponizable
 * against DV survivors.
 *
 * Test approach:
 *   - Spy on console.log to capture structured JSON log entries
 *   - Each test triggers a specific failure path and asserts:
 *     (a) a log entry with the expected event name is emitted
 *     (b) the log entry contains path and reason fields
 *     (c) the log entry does NOT contain userId, signature, key, or token values
 *
 * Invariant tags: D16
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import {
  createTestEnv,
  applySchema,
  seedUser,
  sha256Hex,
  generateEd25519Keypair,
  signRequestBody,
  type TestEnv,
  type TestBindings,
} from './test-helpers';
import { authMiddleware } from '../../middleware/auth';
import { observabilityMiddleware } from '../../observability';
import { requireDeviceSignature, requireDeviceSignatureOrTempToken } from '../../middleware/deviceKey';
import type { Env, Variables } from '../../types/env';

// ============================================================================
// Helpers
// ============================================================================

/**
 * Parse all structured log entries from console.log spy calls.
 * The Logger emits JSON via console.log(JSON.stringify(entry)).
 */
function getLogEntries(spy: ReturnType<typeof vi.spyOn>): Array<Record<string, unknown>> {
  const entries: Array<Record<string, unknown>> = [];
  for (const call of spy.mock.calls) {
    if (typeof call[0] === 'string') {
      try {
        const parsed = JSON.parse(call[0]);
        if (parsed && typeof parsed === 'object' && 'event' in parsed) {
          entries.push(parsed as Record<string, unknown>);
        }
      } catch {
        // not JSON, skip
      }
    }
  }
  return entries;
}

/**
 * Find log entries matching a specific event name.
 */
function findLogsByEvent(entries: Array<Record<string, unknown>>, event: string): Array<Record<string, unknown>> {
  return entries.filter(e => e.event === event);
}

/**
 * Deep-search an object for any key or string value matching forbidden patterns.
 * Returns the first forbidden field name or value found, or null if clean.
 */
function findForbiddenFields(obj: Record<string, unknown>): string | null {
  /** Keys that must never appear with real values in log entries or nested data. */
  const forbiddenKeys = ['userId', 'user_id', 'signature', 'signingKey', 'signing_key', 'publicKey', 'public_key', 'tokenValue', 'token_value', 'tempToken', 'temp_token'];

  for (const [key, value] of Object.entries(obj)) {
    // Check if this key is forbidden (userId/user_id only if it has a real value)
    if (key === 'userId' || key === 'user_id') {
      if (value !== undefined && value !== null) {
        return `forbidden key "${key}" with value`;
      }
    } else if (forbiddenKeys.includes(key)) {
      return `forbidden key "${key}"`;
    }

    // Recurse into nested objects (including data sub-object)
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const found = findForbiddenFields(value as Record<string, unknown>);
      if (found) return found;
    }
  }

  return null;
}

// ============================================================================
// Test App (with observability middleware for requestId)
// ============================================================================

function createLoggingTestApp(): InstanceType<typeof Hono<{ Bindings: Env; Variables: Variables }>> {
  const testApp = new Hono<{ Bindings: Env; Variables: Variables }>();

  // Add observability middleware so logger and requestId are available
  testApp.use('*', observabilityMiddleware());

  // STRICT: device signature only
  testApp.post('/test-protected', authMiddleware, requireDeviceSignature, async (c) => {
    return c.json({ ok: true }, 200);
  });

  // PERMISSIVE: device signature OR temp token
  testApp.post('/test-permissive', authMiddleware, requireDeviceSignatureOrTempToken, async (c) => {
    return c.json({ ok: true }, 200);
  });

  return testApp;
}

// ============================================================================
// Test Lifecycle
// ============================================================================

let testEnv: TestEnv;
let db: D1Database;
let env: TestBindings;
let testApp: ReturnType<typeof createLoggingTestApp>;
let consoleSpy: ReturnType<typeof vi.spyOn>;

beforeAll(async () => {
  testEnv = await createTestEnv();
  db = testEnv.db;
  env = testEnv.env;
  await applySchema(db);
  testApp = createLoggingTestApp();
}, 30000);

afterAll(async () => {
  if (testEnv) await testEnv.cleanup();
}, 10000);

beforeEach(() => {
  consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  consoleSpy.mockRestore();
});

// ============================================================================
// STRICT middleware logging tests
// ============================================================================

describe('requireDeviceSignature -- structured logging on failure', () => {
  it('logs device_sig.missing_header when X-Device-Signature is absent', async () => {
    const user = await seedUser(db);
    const body = JSON.stringify({ action: 'test' });

    const req = new Request('http://localhost/test-protected', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
      },
      body,
    });
    const res = await testApp.request(req, undefined, env);
    expect(res.status).toBe(403);

    const logs = getLogEntries(consoleSpy);
    const sigLogs = findLogsByEvent(logs, 'device_sig.missing_header');
    expect(sigLogs.length).toBeGreaterThanOrEqual(1);

    // Verify no userId in any device_sig log
    for (const log of sigLogs) {
      expect(findForbiddenFields(log)).toBeNull();
    }
  });

  it('logs device_sig.missing_header when X-Device-Signature is empty string', async () => {
    const user = await seedUser(db);
    const body = JSON.stringify({ action: 'test' });

    const req = new Request('http://localhost/test-protected', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
        'X-Device-Signature': '',
      },
      body,
    });
    const res = await testApp.request(req, undefined, env);
    expect(res.status).toBe(403);

    const logs = getLogEntries(consoleSpy);
    const sigLogs = findLogsByEvent(logs, 'device_sig.missing_header');
    expect(sigLogs.length).toBeGreaterThanOrEqual(1);
  });

  it('logs device_sig.no_signing_key when user has no public key', async () => {
    const user = await seedUser(db);
    await db.prepare('UPDATE users SET signing_public_key = NULL WHERE id = ?')
      .bind(user.id).run();

    const { keypair } = await generateEd25519Keypair();
    const body = JSON.stringify({ action: 'test' });
    const signature = await signRequestBody(body, keypair.privateKey);

    const req = new Request('http://localhost/test-protected', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
        'X-Device-Signature': signature,
      },
      body,
    });
    const res = await testApp.request(req, undefined, env);
    expect(res.status).toBe(403);

    const logs = getLogEntries(consoleSpy);
    const sigLogs = findLogsByEvent(logs, 'device_sig.no_signing_key');
    expect(sigLogs.length).toBeGreaterThanOrEqual(1);

    for (const log of sigLogs) {
      expect(findForbiddenFields(log)).toBeNull();
    }
  });

  it('logs device_sig.verification_failed when signature is invalid', async () => {
    const { publicKeyBase64 } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });

    const body = JSON.stringify({ action: 'test' });
    const corruptedSig = btoa(String.fromCharCode(...new Uint8Array(64)));

    const req = new Request('http://localhost/test-protected', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
        'X-Device-Signature': corruptedSig,
      },
      body,
    });
    const res = await testApp.request(req, undefined, env);
    expect(res.status).toBe(403);

    const logs = getLogEntries(consoleSpy);
    const sigLogs = findLogsByEvent(logs, 'device_sig.verification_failed');
    expect(sigLogs.length).toBeGreaterThanOrEqual(1);

    for (const log of sigLogs) {
      expect(findForbiddenFields(log)).toBeNull();
    }
  });
});

// ============================================================================
// PERMISSIVE middleware logging tests
// ============================================================================

describe('requireDeviceSignatureOrTempToken -- structured logging on failure', () => {
  it('logs device_sig.missing_credentials when neither header is present', async () => {
    const user = await seedUser(db);
    const body = JSON.stringify({ action: 'test' });

    const req = new Request('http://localhost/test-permissive', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
      },
      body,
    });
    const res = await testApp.request(req, undefined, env);
    expect(res.status).toBe(403);

    const logs = getLogEntries(consoleSpy);
    const sigLogs = findLogsByEvent(logs, 'device_sig.missing_credentials');
    expect(sigLogs.length).toBeGreaterThanOrEqual(1);

    for (const log of sigLogs) {
      expect(findForbiddenFields(log)).toBeNull();
    }
  });

  it('logs device_sig.verification_failed when device sig fails on permissive endpoint', async () => {
    const { publicKeyBase64 } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });

    const body = JSON.stringify({ action: 'test' });
    const corruptedSig = btoa(String.fromCharCode(...new Uint8Array(64)));

    const req = new Request('http://localhost/test-permissive', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
        'X-Device-Signature': corruptedSig,
      },
      body,
    });
    const res = await testApp.request(req, undefined, env);
    expect(res.status).toBe(403);

    const logs = getLogEntries(consoleSpy);
    const sigLogs = findLogsByEvent(logs, 'device_sig.verification_failed');
    expect(sigLogs.length).toBeGreaterThanOrEqual(1);

    for (const log of sigLogs) {
      expect(findForbiddenFields(log)).toBeNull();
    }
  });

  it('logs temp_token.not_found when temp token has no matching session', async () => {
    const user = await seedUser(db);
    const body = JSON.stringify({ action: 'test' });

    const req = new Request('http://localhost/test-permissive', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
        'X-Temp-Token': 'bogus-token-no-session',
      },
      body,
    });
    const res = await testApp.request(req, undefined, env);
    expect(res.status).toBe(403);

    const logs = getLogEntries(consoleSpy);
    const sigLogs = findLogsByEvent(logs, 'temp_token.not_found');
    expect(sigLogs.length).toBeGreaterThanOrEqual(1);

    for (const log of sigLogs) {
      expect(findForbiddenFields(log)).toBeNull();
    }
  });

  it('logs temp_token.expired when temp token session is expired', async () => {
    const user = await seedUser(db);

    const rawTempToken = crypto.randomUUID();
    const tokenHash = await sha256Hex(rawTempToken);
    const now = Date.now();
    const expiresAt = now - 1000; // expired

    await db.prepare(`
      INSERT INTO recovery_sessions (id, user_id, token_hash, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), user.id, tokenHash, now - 600000, expiresAt).run();

    const body = JSON.stringify({ action: 'test' });

    const req = new Request('http://localhost/test-permissive', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
        'X-Temp-Token': rawTempToken,
      },
      body,
    });
    const res = await testApp.request(req, undefined, env);
    expect(res.status).toBe(403);

    const logs = getLogEntries(consoleSpy);
    const sigLogs = findLogsByEvent(logs, 'temp_token.expired');
    expect(sigLogs.length).toBeGreaterThanOrEqual(1);

    for (const log of sigLogs) {
      expect(findForbiddenFields(log)).toBeNull();
    }
  });

  it('logs temp_token.invalidated when temp token session was invalidated', async () => {
    const user = await seedUser(db);

    const rawTempToken = crypto.randomUUID();
    const tokenHash = await sha256Hex(rawTempToken);
    const now = Date.now();
    const expiresAt = now + 5 * 60 * 1000;

    await db.prepare(`
      INSERT INTO recovery_sessions (id, user_id, token_hash, created_at, expires_at, invalidated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), user.id, tokenHash, now, expiresAt, now).run();

    const body = JSON.stringify({ action: 'test' });

    const req = new Request('http://localhost/test-permissive', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
        'X-Temp-Token': rawTempToken,
      },
      body,
    });
    const res = await testApp.request(req, undefined, env);
    expect(res.status).toBe(403);

    const logs = getLogEntries(consoleSpy);
    const sigLogs = findLogsByEvent(logs, 'temp_token.invalidated');
    expect(sigLogs.length).toBeGreaterThanOrEqual(1);

    for (const log of sigLogs) {
      expect(findForbiddenFields(log)).toBeNull();
    }
  });
});

// ============================================================================
// Privacy: no userId in ANY device key failure log
// ============================================================================

describe('privacy -- no userId in any device key failure log', () => {
  it('no failure log from device key middleware contains userId', async () => {
    const user = await seedUser(db);
    const body = JSON.stringify({ action: 'test' });

    // Trigger a failure to generate logs
    const req = new Request('http://localhost/test-protected', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
      },
      body,
    });
    await testApp.request(req, undefined, env);

    const logs = getLogEntries(consoleSpy);
    const deviceKeyLogs = logs.filter(e =>
      typeof e.event === 'string' && (
        e.event.startsWith('device_sig.') || e.event.startsWith('temp_token.')
      )
    );

    expect(deviceKeyLogs.length).toBeGreaterThan(0);

    for (const log of deviceKeyLogs) {
      const forbidden = findForbiddenFields(log);
      expect(forbidden).toBeNull();
    }
  });

  it('log entries contain path and requestId fields', async () => {
    const user = await seedUser(db);
    const body = JSON.stringify({ action: 'test' });

    const req = new Request('http://localhost/test-protected', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
      },
      body,
    });
    await testApp.request(req, undefined, env);

    const logs = getLogEntries(consoleSpy);
    const deviceKeyLogs = logs.filter(e =>
      typeof e.event === 'string' && e.event.startsWith('device_sig.')
    );

    expect(deviceKeyLogs.length).toBeGreaterThan(0);

    for (const log of deviceKeyLogs) {
      expect(log.requestId).toBeDefined();
      // Check that path is in the data sub-object
      const data = log.data as Record<string, unknown> | undefined;
      expect(data).toBeDefined();
      expect(data?.path).toBeDefined();
    }
  });
});

// ============================================================================
// Verify response codes are unchanged (non-regression)
// ============================================================================

describe('logging does not change response behavior', () => {
  it('valid signature still returns 200 on strict endpoint', async () => {
    const { publicKeyBase64, keypair } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });

    const body = JSON.stringify({ action: 'test' });
    const signature = await signRequestBody(body, keypair.privateKey);

    const req = new Request('http://localhost/test-protected', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
        'X-Device-Signature': signature,
      },
      body,
    });
    const res = await testApp.request(req, undefined, env);
    expect(res.status).toBe(200);

    // No failure logs should be emitted on success
    const logs = getLogEntries(consoleSpy);
    const failureLogs = logs.filter(e =>
      typeof e.event === 'string' && (
        e.event.startsWith('device_sig.') || e.event.startsWith('temp_token.')
      )
    );
    expect(failureLogs.length).toBe(0);
  });

  it('valid temp token still returns 200 on permissive endpoint', async () => {
    const user = await seedUser(db);

    const rawTempToken = crypto.randomUUID();
    const tokenHash = await sha256Hex(rawTempToken);
    const now = Date.now();
    const expiresAt = now + 5 * 60 * 1000;

    await db.prepare(`
      INSERT INTO recovery_sessions (id, user_id, token_hash, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), user.id, tokenHash, now, expiresAt).run();

    const body = JSON.stringify({ action: 'test' });

    const req = new Request('http://localhost/test-permissive', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
        'X-Temp-Token': rawTempToken,
      },
      body,
    });
    const res = await testApp.request(req, undefined, env);
    expect(res.status).toBe(200);

    // No failure logs should be emitted on success
    const logs = getLogEntries(consoleSpy);
    const failureLogs = logs.filter(e =>
      typeof e.event === 'string' && (
        e.event.startsWith('device_sig.') || e.event.startsWith('temp_token.')
      )
    );
    expect(failureLogs.length).toBe(0);
  });
});
