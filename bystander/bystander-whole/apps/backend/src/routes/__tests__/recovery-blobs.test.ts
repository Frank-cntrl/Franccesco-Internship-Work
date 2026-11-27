/**
 * QA tests for Task 5.4 -- Recovery blob endpoints
 *
 * REAL HTTP requests through the Hono app with a REAL D1 database (Miniflare).
 *
 * Contract tests for:
 *   PUT  /recovery/blobs/library    -- store library key blob
 *   PUT  /recovery/blobs/contacts   -- store contact backup blob (versioned)
 *   GET  /recovery/blobs            -- retrieve both blobs
 *   POST /recovery/blobs/auth       -- exchange blob_auth_token for temp_token
 *   PUT  /users/signing_key         -- register device keys
 *
 * Invariant tags: D5, D27
 *
 * CTO Review F4: G2 middleware now uses REAL Ed25519 verification from deviceKey.ts
 * (replaces non-empty stub). Tests use temp_tokens via seedRecoverySession() or
 * obtainTempToken() — matching the actual recovery flow.
 *
 * CTO Review F3: New temp_token issuance invalidates all prior recovery sessions.
 * Test 30 verifies this behavior.
 *
 * RESOLVED AMBIGUITIES (2026-02-11, project lead decisions):
 *
 *   1. Temp token invalidation timing:
 *      RESOLVED: Temp token is NOT invalidated on device key registration.
 *      It remains valid for subsequent blob updates (J6 steps 8-9) and
 *      expires naturally after 5 minutes. D27 is the authoritative source.
 *
 *   2. Contact blob version enforcement:
 *      RESOLVED: Version must be strictly current + 1 (no gaps allowed).
 *      Adding a contact requires internet (POST /inboxes), so no offline
 *      batching scenario exists. Strictly +1 catches client version bugs.
 *
 * PRIVACY: No real email addresses, PII, or credentials. All test data
 * uses opaque identifiers.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import {
  createTestEnv,
  applySchema,
  seedUser,
  seedRecoverySession,
  appFetch,
  authFetch,
  sha256Hex,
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
// Helper: obtain a temp_token for a user via blob_auth_token exchange
// ============================================================================

async function obtainTempToken(
  userToken: string,
  rawBlobAuthToken: string,
): Promise<string> {
  const res = await authFetch(env, '/recovery/blobs/auth', userToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ blob_auth_token: rawBlobAuthToken }),
  });
  expect(res.status).toBe(200);
  const body = await res.json() as { temp_token: string };
  return body.temp_token;
}

// ============================================================================
// 1. PUT /recovery/blobs/library
// ============================================================================

describe('PUT /recovery/blobs/library', () => {
  it('1. auth + temp_token + valid blob returns 200', async () => {
    const user = await seedUser(db);
    const tempToken = await seedRecoverySession(db, user.id);

    const res = await authFetch(env, '/recovery/blobs/library', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: 'dGVzdC1saWJyYXJ5LWJsb2I=' }),
    });

    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body.ok).toBe(true);

    // Verify stored in DB
    const row = await db.prepare('SELECT library_key_blob FROM users WHERE id = ?')
      .bind(user.id).first<{ library_key_blob: string | null }>();
    expect(row!.library_key_blob).toBe('dGVzdC1saWJyYXJ5LWJsb2I=');
  });

  it('2. overwrites existing blob', async () => {
    const user = await seedUser(db, { libraryKeyBlob: 'first-blob' });
    const tempToken = await seedRecoverySession(db, user.id);

    const res = await authFetch(env, '/recovery/blobs/library', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: 'second-blob' }),
    });

    expect(res.status).toBe(200);

    const row = await db.prepare('SELECT library_key_blob FROM users WHERE id = ?')
      .bind(user.id).first<{ library_key_blob: string | null }>();
    expect(row!.library_key_blob).toBe('second-blob');
  });

  it('3. no auth returns 401', async () => {
    const res = await appFetch(env, '/recovery/blobs/library', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blob: 'dGVzdA==' }),
    });
    expect(res.status).toBe(401);
  });

  it('4. no device sig and no temp_token (G2) returns 403', async () => {
    const user = await seedUser(db);
    const res = await authFetch(env, '/recovery/blobs/library', user.token, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blob: 'dGVzdA==' }),
    });
    expect(res.status).toBe(403);
  });

  it('5. empty blob returns 400', async () => {
    const user = await seedUser(db);
    const tempToken = await seedRecoverySession(db, user.id);

    const res = await authFetch(env, '/recovery/blobs/library', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: '' }),
    });
    expect(res.status).toBe(400);
  });

  it('6. blob > 8KB returns 413', async () => {
    const user = await seedUser(db);
    const tempToken = await seedRecoverySession(db, user.id);
    const largeBlob = 'A'.repeat(9000);

    const res = await authFetch(env, '/recovery/blobs/library', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: largeBlob }),
    });
    expect(res.status).toBe(413);
  });

  it('7. missing blob field returns 400', async () => {
    const user = await seedUser(db);
    const tempToken = await seedRecoverySession(db, user.id);

    const res = await authFetch(env, '/recovery/blobs/library', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ not_blob: 'test' }),
    });
    expect(res.status).toBe(400);
  });
});

// ============================================================================
// 2. PUT /recovery/blobs/contacts (versioned)
// ============================================================================

describe('PUT /recovery/blobs/contacts', () => {
  it('8. version = current + 1 returns 200', async () => {
    const user = await seedUser(db, { contactBackupVersion: 2 });
    const tempToken = await seedRecoverySession(db, user.id);

    const res = await authFetch(env, '/recovery/blobs/contacts', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: 'updated-contacts', version: 3 }),
    });

    expect(res.status).toBe(200);

    const row = await db.prepare('SELECT contact_backup_blob, contact_backup_version FROM users WHERE id = ?')
      .bind(user.id).first<{ contact_backup_blob: string; contact_backup_version: number }>();
    expect(row!.contact_backup_blob).toBe('updated-contacts');
    expect(row!.contact_backup_version).toBe(3);
  });

  it('9. version = current + 2 (gap) returns 409 with expected_version', async () => {
    const user = await seedUser(db, { contactBackupVersion: 2 });
    const tempToken = await seedRecoverySession(db, user.id);

    const res = await authFetch(env, '/recovery/blobs/contacts', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: 'blob-data', version: 4 }),
    });

    expect(res.status).toBe(409);
    const body = await res.json() as Record<string, unknown>;
    expect(body.current_version).toBe(2);
    expect(body.expected_version).toBe(3);
  });

  it('10. version <= current (rollback) returns 409', async () => {
    const user = await seedUser(db, { contactBackupVersion: 3 });
    const tempToken = await seedRecoverySession(db, user.id);

    const res = await authFetch(env, '/recovery/blobs/contacts', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: 'blob-data', version: 2 }),
    });

    expect(res.status).toBe(409);
    const body = await res.json() as Record<string, unknown>;
    expect(body.current_version).toBe(3);
    expect(body.expected_version).toBe(4);
  });

  it('11. version = 1 when no previous version returns 200', async () => {
    const user = await seedUser(db);
    const tempToken = await seedRecoverySession(db, user.id);

    const res = await authFetch(env, '/recovery/blobs/contacts', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: 'first-contact-blob', version: 1 }),
    });

    expect(res.status).toBe(200);

    const row = await db.prepare('SELECT contact_backup_blob, contact_backup_version FROM users WHERE id = ?')
      .bind(user.id).first<{ contact_backup_blob: string; contact_backup_version: number }>();
    expect(row!.contact_backup_blob).toBe('first-contact-blob');
    expect(row!.contact_backup_version).toBe(1);
  });

  it('12. version = 0 returns 409', async () => {
    const user = await seedUser(db);
    const tempToken = await seedRecoverySession(db, user.id);

    const res = await authFetch(env, '/recovery/blobs/contacts', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: 'blob-data', version: 0 }),
    });

    expect(res.status).toBe(409);
    const body = await res.json() as Record<string, unknown>;
    expect(body.current_version).toBe(0);
    expect(body.expected_version).toBe(1);
  });
});

// ============================================================================
// 3. GET /recovery/blobs
// ============================================================================

describe('GET /recovery/blobs', () => {
  it('13. returns both blobs with version when both exist', async () => {
    const user = await seedUser(db, {
      libraryKeyBlob: 'lib-blob-13',
      contactBackupBlob: 'contact-blob-13',
      contactBackupVersion: 5,
    });
    const tempToken = await seedRecoverySession(db, user.id);

    const res = await authFetch(env, '/recovery/blobs', user.token, {
      method: 'GET',
      headers: { 'X-Temp-Token': tempToken },
    });

    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body.library_key_blob).toBe('lib-blob-13');
    expect(body.contact_backup_blob).toBe('contact-blob-13');
    expect(body.contact_backup_version).toBe(5);
  });

  it('14. returns null for missing blobs', async () => {
    const user = await seedUser(db);
    const tempToken = await seedRecoverySession(db, user.id);

    const res = await authFetch(env, '/recovery/blobs', user.token, {
      method: 'GET',
      headers: { 'X-Temp-Token': tempToken },
    });

    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body.library_key_blob).toBeNull();
    expect(body.contact_backup_blob).toBeNull();
    expect(body.contact_backup_version).toBe(0);
  });

  it('15. requires G2 auth (no device sig or temp token returns 403)', async () => {
    const user = await seedUser(db);
    const res = await authFetch(env, '/recovery/blobs', user.token, {
      method: 'GET',
    });
    expect(res.status).toBe(403);
  });
});

// ============================================================================
// 4. POST /recovery/blobs/auth -- blob_auth_token exchange
// ============================================================================

describe('POST /recovery/blobs/auth', () => {
  it('16. correct blob_auth_token returns 200 with temp_token and expires_in', async () => {
    const rawToken = 'test-blob-auth-token-16';
    const tokenHash = await sha256Hex(rawToken);
    const user = await seedUser(db, { blobAuthTokenHash: tokenHash });

    const res = await authFetch(env, '/recovery/blobs/auth', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blob_auth_token: rawToken }),
    });

    expect(res.status).toBe(200);
    const body = await res.json() as { temp_token: string; expires_in: number };
    expect(body.temp_token).toBeDefined();
    expect(body.temp_token.length).toBeGreaterThan(0);
    expect(body.expires_in).toBe(300);
  });

  it('17. wrong blob_auth_token returns 401', async () => {
    const tokenHash = await sha256Hex('correct-token-17');
    const user = await seedUser(db, { blobAuthTokenHash: tokenHash });

    const res = await authFetch(env, '/recovery/blobs/auth', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blob_auth_token: 'wrong-token' }),
    });

    expect(res.status).toBe(401);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('unauthorized');
  });

  it('18. no blob_auth_token_hash stored returns 401 (IDENTICAL to wrong token -- oracle safety)', async () => {
    const user = await seedUser(db, { blobAuthTokenHash: null });

    const res = await authFetch(env, '/recovery/blobs/auth', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blob_auth_token: 'any-token' }),
    });

    expect(res.status).toBe(401);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('unauthorized');
  });

  // Test 19 removed: in-memory rate limiting was removed (decorative on Workers).
  // Rate limiting deferred to S10 backlog.
});

// ============================================================================
// 5. Temp token lifecycle
// ============================================================================

describe('Temp token lifecycle', () => {
  it('20. temp_token grants GET /recovery/blobs access', async () => {
    const rawToken = 'test-blob-auth-token-20';
    const tokenHash = await sha256Hex(rawToken);
    const user = await seedUser(db, {
      blobAuthTokenHash: tokenHash,
      libraryKeyBlob: 'lib-blob-20',
    });

    const tempToken = await obtainTempToken(user.token, rawToken);

    const res = await authFetch(env, '/recovery/blobs', user.token, {
      method: 'GET',
      headers: { 'X-Temp-Token': tempToken },
    });

    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body.library_key_blob).toBe('lib-blob-20');
  });

  it('21. temp_token grants PUT /recovery/blobs/library access', async () => {
    const rawToken = 'test-blob-auth-token-21';
    const tokenHash = await sha256Hex(rawToken);
    const user = await seedUser(db, { blobAuthTokenHash: tokenHash });

    const tempToken = await obtainTempToken(user.token, rawToken);

    const res = await authFetch(env, '/recovery/blobs/library', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: 'updated-via-temp-token' }),
    });

    expect(res.status).toBe(200);
  });

  it('22. temp_token grants PUT /recovery/blobs/contacts access', async () => {
    const rawToken = 'test-blob-auth-token-22';
    const tokenHash = await sha256Hex(rawToken);
    const user = await seedUser(db, { blobAuthTokenHash: tokenHash });

    const tempToken = await obtainTempToken(user.token, rawToken);

    const res = await authFetch(env, '/recovery/blobs/contacts', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: 'contact-blob-via-temp', version: 1 }),
    });

    expect(res.status).toBe(200);
  });

  it('23. temp_token grants PUT /users/signing_key access', async () => {
    const rawToken = 'test-blob-auth-token-23';
    const tokenHash = await sha256Hex(rawToken);
    const user = await seedUser(db, { blobAuthTokenHash: tokenHash });

    const tempToken = await obtainTempToken(user.token, rawToken);

    const res = await authFetch(env, '/users/signing_key', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({
        signing_public_key: 'new-ed25519-key-23',
        x25519_pubkey: 'new-x25519-key-23',
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body.ok).toBe(true);

    // Verify in DB
    const row = await db.prepare('SELECT signing_public_key, x25519_pubkey FROM users WHERE id = ?')
      .bind(user.id).first<{ signing_public_key: string; x25519_pubkey: string }>();
    expect(row!.signing_public_key).toBe('new-ed25519-key-23');
    expect(row!.x25519_pubkey).toBe('new-x25519-key-23');
  });

  it('23b. PUT /users/signing_key without x25519_pubkey preserves existing x25519 key', async () => {
    const rawToken = 'test-blob-auth-token-23b';
    const tokenHash = await sha256Hex(rawToken);
    const user = await seedUser(db, {
      blobAuthTokenHash: tokenHash,
      x25519Pubkey: 'existing-android-x25519-key',
    });

    const tempToken = await obtainTempToken(user.token, rawToken);

    // iOS recovery: sends only signing_public_key, omits x25519_pubkey
    const res = await authFetch(env, '/users/signing_key', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({
        signing_public_key: 'new-p256-key-23b',
      }),
    });

    expect(res.status).toBe(200);

    // Verify: signing key updated, x25519 preserved
    const row = await db.prepare('SELECT signing_public_key, x25519_pubkey FROM users WHERE id = ?')
      .bind(user.id).first<{ signing_public_key: string; x25519_pubkey: string }>();
    expect(row!.signing_public_key).toBe('new-p256-key-23b');
    expect(row!.x25519_pubkey).toBe('existing-android-x25519-key');
  });

  it('24. expired temp_token returns 403', async () => {
    const user = await seedUser(db);

    // Seed a recovery session with expires_at in the past
    const expiredToken = await seedRecoverySession(db, user.id, {
      expiresAt: Date.now() - 1000,
    });

    const res = await authFetch(env, '/recovery/blobs', user.token, {
      method: 'GET',
      headers: { 'X-Temp-Token': expiredToken },
    });

    expect(res.status).toBe(403);
  });

  it('25. temp_token NOT invalidated after PUT /users/signing_key (D27)', async () => {
    const rawToken = 'test-blob-auth-token-25';
    const tokenHash = await sha256Hex(rawToken);
    const user = await seedUser(db, { blobAuthTokenHash: tokenHash });

    const tempToken = await obtainTempToken(user.token, rawToken);

    // Step 1: Register new device keys
    const keyRes = await authFetch(env, '/users/signing_key', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({
        signing_public_key: 'new-key-25',
        x25519_pubkey: 'new-x25519-25',
      }),
    });
    expect(keyRes.status).toBe(200);

    // Step 2: Use SAME temp_token to update library blob (must still work)
    const blobRes = await authFetch(env, '/recovery/blobs/library', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: 'blob-after-key-registration' }),
    });
    expect(blobRes.status).toBe(200);
  });
});

// ============================================================================
// 6. J6 FULL FLOW (CRITICAL -- temp_token across 5 endpoints)
// ============================================================================

describe('J6 Full Recovery Flow', () => {
  it('26. complete J6 flow: auth -> get blobs -> register keys -> update blobs', async () => {
    const rawBlobAuthToken = 'test-blob-auth-token-j6-flow';
    const blobAuthTokenHash = await sha256Hex(rawBlobAuthToken);
    const user = await seedUser(db, {
      blobAuthTokenHash,
      libraryKeyBlob: 'old-library-blob',
      contactBackupBlob: 'old-contacts-blob',
      contactBackupVersion: 2,
    });

    // Step 1: POST /recovery/blobs/auth -- get temp_token
    const authRes = await authFetch(env, '/recovery/blobs/auth', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blob_auth_token: rawBlobAuthToken }),
    });
    expect(authRes.status).toBe(200);
    const { temp_token: tempToken } = await authRes.json() as { temp_token: string };
    expect(tempToken).toBeDefined();

    // Step 2: GET /recovery/blobs -- retrieve blobs with temp_token
    const getRes = await authFetch(env, '/recovery/blobs', user.token, {
      method: 'GET',
      headers: { 'X-Temp-Token': tempToken },
    });
    expect(getRes.status).toBe(200);
    const blobs = await getRes.json() as Record<string, unknown>;
    expect(blobs.library_key_blob).toBe('old-library-blob');
    expect(blobs.contact_backup_blob).toBe('old-contacts-blob');
    expect(blobs.contact_backup_version).toBe(2);

    // Step 3: PUT /users/signing_key -- register new device keys
    const keyRes = await authFetch(env, '/users/signing_key', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({
        signing_public_key: 'new-device-ed25519-key',
        x25519_pubkey: 'new-device-x25519-key',
      }),
    });
    expect(keyRes.status).toBe(200);

    // Step 4: PUT /recovery/blobs/library -- update library blob
    const libRes = await authFetch(env, '/recovery/blobs/library', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: 'new-library-blob-j6' }),
    });
    expect(libRes.status).toBe(200);

    // Step 5: PUT /recovery/blobs/contacts -- update contacts blob (version + 1)
    const contactRes = await authFetch(env, '/recovery/blobs/contacts', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: 'new-contacts-blob-j6', version: 3 }),
    });
    expect(contactRes.status).toBe(200);

    // All 5 requests used the SAME temp_token. Verify final state in DB.
    const finalUser = await db.prepare(
      `SELECT signing_public_key, x25519_pubkey, library_key_blob,
              contact_backup_blob, contact_backup_version
       FROM users WHERE id = ?`
    ).bind(user.id).first<{
      signing_public_key: string;
      x25519_pubkey: string;
      library_key_blob: string;
      contact_backup_blob: string;
      contact_backup_version: number;
    }>();

    expect(finalUser!.signing_public_key).toBe('new-device-ed25519-key');
    expect(finalUser!.x25519_pubkey).toBe('new-device-x25519-key');
    expect(finalUser!.library_key_blob).toBe('new-library-blob-j6');
    expect(finalUser!.contact_backup_blob).toBe('new-contacts-blob-j6');
    expect(finalUser!.contact_backup_version).toBe(3);
  });
});

// ============================================================================
// 7. D5 Invariants -- blobs are opaque, no plaintext key material
// ============================================================================

describe('D5 Invariants', () => {
  it('27. blobs stored and returned as opaque strings (no server parsing)', async () => {
    const opaqueBlob = 'eNpzSS0u0VNILC5RKM8vyklRBAASVgTH';
    const user = await seedUser(db);
    const tempToken = await seedRecoverySession(db, user.id);

    const putRes = await authFetch(env, '/recovery/blobs/library', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: opaqueBlob }),
    });
    expect(putRes.status).toBe(200);

    // Retrieve and verify byte-for-byte identity
    const getRes = await authFetch(env, '/recovery/blobs', user.token, {
      method: 'GET',
      headers: { 'X-Temp-Token': tempToken },
    });
    expect(getRes.status).toBe(200);
    const body = await getRes.json() as Record<string, unknown>;
    expect(body.library_key_blob).toBe(opaqueBlob);
  });

  it('28. no plaintext key material in any response', async () => {
    const user = await seedUser(db, {
      libraryKeyBlob: 'encrypted-blob-28',
      contactBackupBlob: 'encrypted-contacts-28',
      contactBackupVersion: 1,
    });
    const tempToken = await seedRecoverySession(db, user.id);

    const res = await authFetch(env, '/recovery/blobs', user.token, {
      method: 'GET',
      headers: { 'X-Temp-Token': tempToken },
    });
    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;

    // Response must only contain the three expected fields
    const keys = Object.keys(body).sort();
    expect(keys).toEqual(['contact_backup_blob', 'contact_backup_version', 'library_key_blob']);

    // No sensitive fields leaked
    expect(body).not.toHaveProperty('email');
    expect(body).not.toHaveProperty('pin_hash');
    expect(body).not.toHaveProperty('password_hash');
    expect(body).not.toHaveProperty('blob_auth_token_hash');
    expect(body).not.toHaveProperty('reset_token_hash');
  });
});

// ============================================================================
// 8. D27 Invariants -- oracle safety
// ============================================================================

describe('D27 Invariants', () => {
  it('29. wrong token and no hash stored return IDENTICAL 401 (oracle safety)', async () => {
    // User WITH blob_auth_token_hash, wrong token
    const correctHash = await sha256Hex('correct-token-29');
    const userWithHash = await seedUser(db, { blobAuthTokenHash: correctHash });

    const res1 = await authFetch(env, '/recovery/blobs/auth', userWithHash.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blob_auth_token: 'wrong-token' }),
    });

    // User WITHOUT blob_auth_token_hash
    const userNoHash = await seedUser(db, { blobAuthTokenHash: null });

    const res2 = await authFetch(env, '/recovery/blobs/auth', userNoHash.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blob_auth_token: 'any-token' }),
    });

    // Both must return 401 with identical body
    expect(res1.status).toBe(401);
    expect(res2.status).toBe(401);

    const body1 = JSON.stringify(await res1.json());
    const body2 = JSON.stringify(await res2.json());
    expect(body1).toBe(body2);
    expect(body1).toBe('{"error":"unauthorized"}');
  });
});

// ============================================================================
// 9. CTO F3 -- Prior sessions invalidated on new temp_token
// ============================================================================

describe('CTO F3: Session invalidation', () => {
  it('30. new temp_token invalidates prior recovery sessions', async () => {
    const rawBlobAuthToken = 'test-blob-auth-token-30';
    const blobAuthTokenHash = await sha256Hex(rawBlobAuthToken);
    const user = await seedUser(db, { blobAuthTokenHash });

    // Get first temp_token
    const tempToken1 = await obtainTempToken(user.token, rawBlobAuthToken);

    // Get second temp_token (should invalidate first)
    const tempToken2 = await obtainTempToken(user.token, rawBlobAuthToken);

    // First temp_token should be invalidated
    const res1 = await authFetch(env, '/recovery/blobs', user.token, {
      method: 'GET',
      headers: { 'X-Temp-Token': tempToken1 },
    });
    expect(res1.status).toBe(403);

    // Second temp_token should still work
    const res2 = await authFetch(env, '/recovery/blobs', user.token, {
      method: 'GET',
      headers: { 'X-Temp-Token': tempToken2 },
    });
    expect(res2.status).toBe(200);
  });

  it('33. invalidation failure check: source code guards against unchecked UPDATE (structural)', async () => {
    // WHY THIS IS A STRUCTURAL TEST:
    // Miniflare D1 does not support injecting failures for specific SQL statements
    // within a request. We cannot force the UPDATE recovery_sessions to fail while
    // keeping the INSERT working. This test verifies the code structure instead:
    // the invalidation UPDATE result MUST be checked before the INSERT executes.
    //
    // If this test fails, it means someone removed the .success check on the
    // invalidation result — which would allow concurrent valid sessions (the
    // exact bug CTO Review F3 was designed to prevent).
    const { readFileSync } = await import('fs');
    const { resolve } = await import('path');
    const source = readFileSync(
      resolve(__dirname, '../../routes/recovery.ts'),
      'utf-8',
    );

    // Find the POST /blobs/auth handler body: between the two route definitions
    // We look for the invalidation UPDATE followed by a .success check BEFORE
    // the INSERT into recovery_sessions.
    const invalidateIdx = source.indexOf('UPDATE recovery_sessions');
    const insertIdx = source.indexOf('INSERT INTO recovery_sessions');

    // Both statements must exist
    expect(invalidateIdx).toBeGreaterThan(-1);
    expect(insertIdx).toBeGreaterThan(-1);

    // The invalidation must come BEFORE the insert
    expect(invalidateIdx).toBeLessThan(insertIdx);

    // Between the UPDATE and INSERT, there must be a .success check
    const between = source.slice(invalidateIdx, insertIdx);
    expect(between).toContain('invalidateResult.success');
    // And it must return 500 on failure (not silently continue)
    expect(between).toContain("return c.json({ error: 'Internal server error' }, 500)");
  });
});

// ============================================================================
// 10. CTO FD -- reset_token vs blob_auth_token isolation (D27)
// ============================================================================

describe('CTO FD: Token isolation — reset_token cannot be used as blob_auth_token', () => {
  it('31. reset_token presented as blob_auth_token -> 401 (separate HKDF derivations)', async () => {
    // User has BOTH tokens derived from recovery code via separate HKDF info strings
    const resetToken = 'test-reset-token-31';
    const resetTokenHash = await sha256Hex(resetToken);
    const blobAuthToken = 'test-blob-auth-token-31';
    const blobAuthTokenHash = await sha256Hex(blobAuthToken);

    const user = await seedUser(db, {
      resetTokenHash,
      blobAuthTokenHash,
    });

    // Attempt to use reset_token as blob_auth_token — must fail
    const res = await authFetch(env, '/recovery/blobs/auth', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blob_auth_token: resetToken }),
    });

    expect(res.status).toBe(401);
    const json = await res.json() as Record<string, unknown>;
    expect(json.error).toBe('unauthorized');
  });

  it('32. blob_auth_token presented as reset_token in PIN reset -> 401', async () => {
    const resetToken = 'test-reset-token-32';
    const resetTokenHash = await sha256Hex(resetToken);
    const blobAuthToken = 'test-blob-auth-token-32';
    const blobAuthTokenHash = await sha256Hex(blobAuthToken);

    const user = await seedUser(db, {
      resetTokenHash,
      blobAuthTokenHash,
    });

    // Attempt to use blob_auth_token as reset_token in PIN reset — must fail
    const res = await authFetch(env, '/auth/pin/reset', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reset_token: blobAuthToken,
        new_pin: '9999',
      }),
    });

    expect(res.status).toBe(401);
  });
});
