/**
 * Device Key Signature Verification Tests -- Task 5.2 (D16)
 *
 * REAL HTTP tests through a test-only Hono app with Miniflare D1.
 * Every test makes a real HTTP request via app.request() and asserts
 * on the actual response.
 *
 * Coverage:
 *   - Valid Ed25519 signature on request body -> operation proceeds (200)
 *   - Missing X-Device-Signature (no X-Temp-Token) -> 403
 *   - Invalid/corrupted signature -> 403
 *   - Signature with wrong key (different keypair) -> 403
 *   - Missing signing_public_key in user record -> 403
 *   - Valid X-Temp-Token (no device sig) -> allowed (new-device flow)
 *   - Invalid/expired X-Temp-Token -> 403
 *   - Empty request body with valid signature -> works
 *   - Precedence: valid device sig + expired temp token -> 200 (device sig wins)
 *   - Precedence: invalid device sig + valid temp token -> 403 (device sig checked first)
 *
 * Invariant tags: D16
 *
 * PRIVACY: No real email addresses, PII, or credentials. Opaque IDs only.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import {
  createTestEnv,
  applySchema,
  seedUser,
  authFetch,
  sha256Hex,
  generateEd25519Keypair,
  signRequestBody,
  generateP256Keypair,
  signRequestBodyP256,
  type TestEnv,
  type TestBindings,
} from './test-helpers';
import { authMiddleware } from '../../middleware/auth';
import { requireDeviceSignature, requireDeviceSignatureOrTempToken } from '../../middleware/deviceKey';
import type { Env, Variables } from '../../types/env';

// ============================================================================
// Test-Only Hono App
// ============================================================================

/**
 * Create a small test-only Hono app with two endpoints:
 *   /test-protected — uses STRICT requireDeviceSignature (device sig only)
 *   /test-permissive — uses requireDeviceSignatureOrTempToken (device sig OR temp token)
 *
 * CTO Review F1: Split middleware into strict (destructive ops) and permissive (recovery ops).
 */
function createTestApp(): InstanceType<typeof Hono<{ Bindings: Env; Variables: Variables }>> {
  const testApp = new Hono<{ Bindings: Env; Variables: Variables }>();

  // STRICT: device signature only (used for DELETE /videos)
  testApp.post('/test-protected', authMiddleware, requireDeviceSignature, async (c) => {
    return c.json({ ok: true }, 200);
  });

  // PERMISSIVE: device signature OR temp token (used for recovery endpoints)
  testApp.post('/test-permissive', authMiddleware, requireDeviceSignatureOrTempToken, async (c) => {
    return c.json({ ok: true }, 200);
  });

  return testApp;
}

// ============================================================================
// Request Helper for Test App
// ============================================================================

async function testFetch(
  testApp: InstanceType<typeof Hono<{ Bindings: Env; Variables: Variables }>>,
  env: TestBindings,
  token: string,
  init?: RequestInit & { headers?: Record<string, string> }
): Promise<Response> {
  const url = 'http://localhost/test-protected';
  const headers: Record<string, string> = {
    'Authorization': `Bearer ${token}`,
    ...(init?.headers || {}),
  };
  const req = new Request(url, { ...init, headers });
  return testApp.request(req, undefined, env);
}

// ============================================================================
// Test Lifecycle
// ============================================================================

let testEnv: TestEnv;
let db: D1Database;
let env: TestBindings;
let testApp: ReturnType<typeof createTestApp>;

beforeAll(async () => {
  testEnv = await createTestEnv();
  db = testEnv.db;
  env = testEnv.env;
  await applySchema(db);
  testApp = createTestApp();
}, 30000);

afterAll(async () => {
  if (testEnv) await testEnv.cleanup();
}, 10000);

// ============================================================================
// 1. Valid signature -> operation proceeds (200)
// ============================================================================

describe('requireDeviceSignature -- valid signatures', () => {
  it('1. valid Ed25519 signature on request body -> 200', async () => {
    const { publicKeyBase64, keypair } = await generateEd25519Keypair();

    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });

    const body = JSON.stringify({ action: 'test-operation' });
    const signature = await signRequestBody(body, keypair.privateKey);

    const res = await testFetch(testApp, env, user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Signature': signature,
      },
      body,
    });

    expect(res.status).toBe(200);
    const json = await res.json() as Record<string, unknown>;
    expect(json.ok).toBe(true);
  });
});

// ============================================================================
// 2. Missing X-Device-Signature (no X-Temp-Token) -> 403
// ============================================================================

describe('requireDeviceSignature -- missing signature', () => {
  it('2. missing X-Device-Signature header (no X-Temp-Token) -> 403', async () => {
    const user = await seedUser(db);

    const body = JSON.stringify({ action: 'test-operation' });

    const res = await testFetch(testApp, env, user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });

    expect(res.status).toBe(403);
  });
});

// ============================================================================
// 3. Invalid/corrupted signature -> 403
// ============================================================================

describe('requireDeviceSignature -- invalid signature', () => {
  it('3. corrupted signature -> 403', async () => {
    const { publicKeyBase64 } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });

    const body = JSON.stringify({ action: 'test-operation' });

    // Create a corrupted signature (valid base64 but wrong content)
    const corruptedSig = btoa(String.fromCharCode(...new Uint8Array(64)));

    const res = await testFetch(testApp, env, user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Signature': corruptedSig,
      },
      body,
    });

    expect(res.status).toBe(403);
  });
});

// ============================================================================
// 4. Signature with wrong key -> 403
// ============================================================================

describe('requireDeviceSignature -- wrong key', () => {
  it('4. signature from different keypair -> 403', async () => {
    // Register user with key A
    const keyA = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: keyA.publicKeyBase64 });

    // Sign with key B (different keypair)
    const keyB = await generateEd25519Keypair();
    const body = JSON.stringify({ action: 'test-operation' });
    const signature = await signRequestBody(body, keyB.keypair.privateKey);

    const res = await testFetch(testApp, env, user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Signature': signature,
      },
      body,
    });

    expect(res.status).toBe(403);
  });
});

// ============================================================================
// 5. Missing signing_public_key in user record -> 403
// ============================================================================

describe('requireDeviceSignature -- no public key on user', () => {
  it('5. user has no signing_public_key -> 403', async () => {
    // Seed user with null/empty signing key
    // The default seedUser stores 'test-signing-pubkey' which is not a valid
    // 32-byte Ed25519 key. But we want to test the case where the column is NULL.
    // We need to explicitly set it to null after seeding, or use an override.
    const user = await seedUser(db);

    // Null out the signing key
    await db.prepare('UPDATE users SET signing_public_key = NULL WHERE id = ?')
      .bind(user.id).run();

    const { keypair } = await generateEd25519Keypair();
    const body = JSON.stringify({ action: 'test-operation' });
    const signature = await signRequestBody(body, keypair.privateKey);

    const res = await testFetch(testApp, env, user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Signature': signature,
      },
      body,
    });

    expect(res.status).toBe(403);
  });
});

// ============================================================================
// 6. Valid X-Temp-Token (no device sig) -> allowed
// ============================================================================

describe('requireDeviceSignature (STRICT) -- temp token rejected', () => {
  it('6. valid X-Temp-Token (no device sig) -> 403 on STRICT endpoint (CTO F1)', async () => {
    const user = await seedUser(db);

    // Create a valid recovery session with a temp token
    const rawTempToken = crypto.randomUUID();
    const tokenHash = await sha256Hex(rawTempToken);
    const now = Date.now();
    const expiresAt = now + 5 * 60 * 1000; // 5 min from now

    await db.prepare(`
      INSERT INTO recovery_sessions (id, user_id, token_hash, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), user.id, tokenHash, now, expiresAt).run();

    const body = JSON.stringify({ action: 'test-operation' });

    // STRICT endpoint: temp token must be rejected
    const res = await testFetch(testApp, env, user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': rawTempToken,
      },
      body,
    });

    expect(res.status).toBe(403);
  });
});

// ============================================================================
// 6b. requireDeviceSignatureOrTempToken (PERMISSIVE) -- temp token accepted
// ============================================================================

describe('requireDeviceSignatureOrTempToken (PERMISSIVE) -- temp token accepted', () => {
  it('6b. valid X-Temp-Token (no device sig) -> 200 on PERMISSIVE endpoint', async () => {
    const user = await seedUser(db);

    // Create a valid recovery session with a temp token
    const rawTempToken = crypto.randomUUID();
    const tokenHash = await sha256Hex(rawTempToken);
    const now = Date.now();
    const expiresAt = now + 5 * 60 * 1000;

    await db.prepare(`
      INSERT INTO recovery_sessions (id, user_id, token_hash, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), user.id, tokenHash, now, expiresAt).run();

    const body = JSON.stringify({ action: 'test-operation' });

    // PERMISSIVE endpoint: temp token should be accepted
    const url = 'http://localhost/test-permissive';
    const req = new Request(url, {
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
    const json = await res.json() as Record<string, unknown>;
    expect(json.ok).toBe(true);
  });
});

// ============================================================================
// 7. Invalid/expired X-Temp-Token -> 403
// ============================================================================

describe('requireDeviceSignatureOrTempToken (PERMISSIVE) -- invalid/expired/invalidated temp tokens', () => {
  it('7a. invalid X-Temp-Token (no matching session) -> 403', async () => {
    const user = await seedUser(db);

    const body = JSON.stringify({ action: 'test-operation' });

    const url = 'http://localhost/test-permissive';
    const req = new Request(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
        'X-Temp-Token': 'bogus-token-that-does-not-exist',
      },
      body,
    });
    const res = await testApp.request(req, undefined, env);

    expect(res.status).toBe(403);
  });

  it('7b. expired X-Temp-Token -> 403', async () => {
    const user = await seedUser(db);

    // Create an expired recovery session
    const rawTempToken = crypto.randomUUID();
    const tokenHash = await sha256Hex(rawTempToken);
    const now = Date.now();
    const expiresAt = now - 1000; // expired 1 second ago

    await db.prepare(`
      INSERT INTO recovery_sessions (id, user_id, token_hash, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), user.id, tokenHash, now - 600000, expiresAt).run();

    const body = JSON.stringify({ action: 'test-operation' });

    const url = 'http://localhost/test-permissive';
    const req = new Request(url, {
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
  });

  it('7c. invalidated X-Temp-Token -> 403', async () => {
    const user = await seedUser(db);

    // Create an invalidated recovery session
    const rawTempToken = crypto.randomUUID();
    const tokenHash = await sha256Hex(rawTempToken);
    const now = Date.now();
    const expiresAt = now + 5 * 60 * 1000;

    await db.prepare(`
      INSERT INTO recovery_sessions (id, user_id, token_hash, created_at, expires_at, invalidated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), user.id, tokenHash, now, expiresAt, now).run();

    const body = JSON.stringify({ action: 'test-operation' });

    const url = 'http://localhost/test-permissive';
    const req = new Request(url, {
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
  });
});

// ============================================================================
// 8. Empty request body with valid signature -> works
// ============================================================================

describe('requireDeviceSignature -- empty body', () => {
  it('8. empty request body with valid signature -> 200', async () => {
    const { publicKeyBase64, keypair } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });

    // Sign empty body
    const body = '';
    const signature = await signRequestBody(body, keypair.privateKey);

    const res = await testFetch(testApp, env, user.token, {
      method: 'POST',
      headers: {
        'X-Device-Signature': signature,
      },
      body,
    });

    expect(res.status).toBe(200);
    const json = await res.json() as Record<string, unknown>;
    expect(json.ok).toBe(true);
  });
});

// ============================================================================
// 9. Precedence: device signature checked before temp token (PERMISSIVE)
// ============================================================================

describe('requireDeviceSignatureOrTempToken -- precedence when both headers present', () => {
  it('9a. valid device sig + expired temp token -> 200 (device sig takes precedence)', async () => {
    const { publicKeyBase64, keypair } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });

    // Create an expired recovery session
    const rawTempToken = crypto.randomUUID();
    const tokenHash = await sha256Hex(rawTempToken);
    const now = Date.now();
    const expiresAt = now - 1000; // expired 1 second ago

    await db.prepare(`
      INSERT INTO recovery_sessions (id, user_id, token_hash, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), user.id, tokenHash, now - 600000, expiresAt).run();

    const body = JSON.stringify({ action: 'test-precedence-valid-sig' });
    const signature = await signRequestBody(body, keypair.privateKey);

    // Send BOTH headers: valid device sig + expired temp token
    const url = 'http://localhost/test-permissive';
    const req = new Request(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
        'X-Device-Signature': signature,
        'X-Temp-Token': rawTempToken,
      },
      body,
    });
    const res = await testApp.request(req, undefined, env);

    // Device sig is valid -> 200, expired temp token is never checked
    expect(res.status).toBe(200);
    const json = await res.json() as Record<string, unknown>;
    expect(json.ok).toBe(true);
  });

  it('9b. invalid device sig + valid temp token -> 403 (device sig checked first, fails)', async () => {
    const { publicKeyBase64 } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });

    // Create a valid recovery session
    const rawTempToken = crypto.randomUUID();
    const tokenHash = await sha256Hex(rawTempToken);
    const now = Date.now();
    const expiresAt = now + 5 * 60 * 1000; // 5 min from now

    await db.prepare(`
      INSERT INTO recovery_sessions (id, user_id, token_hash, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), user.id, tokenHash, now, expiresAt).run();

    const body = JSON.stringify({ action: 'test-precedence-invalid-sig' });

    // Create a corrupted signature (valid base64 but wrong content)
    const corruptedSig = btoa(String.fromCharCode(...new Uint8Array(64)));

    // Send BOTH headers: corrupted device sig + valid temp token
    const url = 'http://localhost/test-permissive';
    const req = new Request(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
        'X-Device-Signature': corruptedSig,
        'X-Temp-Token': rawTempToken,
      },
      body,
    });
    const res = await testApp.request(req, undefined, env);

    // Device sig is checked first and fails -> 403, valid temp token never reached
    expect(res.status).toBe(403);
  });
});

// ============================================================================
// 10. P-256 (ECDSA) device signature -- multi-algorithm support (iOS)
// ============================================================================

describe('requireDeviceSignature -- P-256 (ECDSA) signatures', () => {
  it('10a. valid P-256 signature on request body -> 200', async () => {
    const { publicKeyBase64, keypair } = await generateP256Keypair();

    // 65-byte raw public key triggers P-256 path in verifySignature()
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });

    const body = JSON.stringify({ action: 'test-p256-valid' });
    const signature = await signRequestBodyP256(body, keypair.privateKey);

    const res = await testFetch(testApp, env, user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Signature': signature,
      },
      body,
    });

    expect(res.status).toBe(200);
    const json = await res.json() as Record<string, unknown>;
    expect(json.ok).toBe(true);
  });

  it('10b. wrong P-256 signature -> 403', async () => {
    const { publicKeyBase64 } = await generateP256Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });

    // Sign with a different P-256 key
    const otherKey = await generateP256Keypair();
    const body = JSON.stringify({ action: 'test-p256-wrong-key' });
    const signature = await signRequestBodyP256(body, otherKey.keypair.privateKey);

    const res = await testFetch(testApp, env, user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Signature': signature,
      },
      body,
    });

    expect(res.status).toBe(403);
  });

  it('10c. P-256 public key + Ed25519 signature -> 403 (algorithm mismatch)', async () => {
    const p256Key = await generateP256Keypair();
    const user = await seedUser(db, { signingPublicKey: p256Key.publicKeyBase64 });

    // Sign with Ed25519 (wrong algorithm for this user's key)
    const ed25519Key = await generateEd25519Keypair();
    const body = JSON.stringify({ action: 'test-algorithm-mismatch' });
    const signature = await signRequestBody(body, ed25519Key.keypair.privateKey);

    const res = await testFetch(testApp, env, user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Signature': signature,
      },
      body,
    });

    expect(res.status).toBe(403);
  });

  it('10d. Ed25519 public key + P-256 signature -> 403 (algorithm mismatch)', async () => {
    const ed25519Key = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: ed25519Key.publicKeyBase64 });

    // Sign with P-256 (wrong algorithm for this user's key)
    const p256Key = await generateP256Keypair();
    const body = JSON.stringify({ action: 'test-reverse-mismatch' });
    const signature = await signRequestBodyP256(body, p256Key.keypair.privateKey);

    const res = await testFetch(testApp, env, user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Signature': signature,
      },
      body,
    });

    expect(res.status).toBe(403);
  });

  it('10e. P-256 empty body with valid signature -> 200', async () => {
    const { publicKeyBase64, keypair } = await generateP256Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });

    const body = '';
    const signature = await signRequestBodyP256(body, keypair.privateKey);

    const res = await testFetch(testApp, env, user.token, {
      method: 'POST',
      headers: {
        'X-Device-Signature': signature,
      },
      body,
    });

    expect(res.status).toBe(200);
    const json = await res.json() as Record<string, unknown>;
    expect(json.ok).toBe(true);
  });
});
