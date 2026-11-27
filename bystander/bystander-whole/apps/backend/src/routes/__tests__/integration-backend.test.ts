/**
 * Integration Tests: Tasks 5.1a, 4.1a, 5.4
 *
 * REAL HTTP requests through the Hono app with a REAL D1 database (Miniflare).
 * These tests catch bugs that structural/contract tests miss: wrong SQL,
 * middleware ordering, oracle safety at the HTTP level, runtime logic errors.
 *
 * Approach: Miniflare D1 + Hono app.request() (Option A).
 *
 * PRIVACY: No real email addresses, PII, or credentials in test data.
 * All test data uses opaque identifiers.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import {
  createTestEnv,
  applySchema,
  seedUser,
  seedPinSession,
  seedRecoverySession,
  seedInbox,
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
// 5.1a: PIN Verification Middleware
// ============================================================================

describe('5.1a: POST /auth/pin/verify -- Integration', () => {
  it('1. correct PIN returns 200 + { verified: true }', async () => {
    const user = await seedUser(db);
    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body.verified).toBe(true);
  });

  it('2. wrong PIN returns 401 + increments pin_attempts', async () => {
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

    // Verify counter in DB
    const row = await db.prepare('SELECT pin_attempts FROM users WHERE id = ?')
      .bind(user.id).first<{ pin_attempts: number }>();
    expect(row!.pin_attempts).toBe(1);
  });

  it('3. hard-locked user (10 attempts) returns 423 regardless of PIN', async () => {
    const user = await seedUser(db, { pinAttempts: 10 });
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

  it('4. lockout schedule: attempt 6 triggers lockout, attempt during lockout returns 429', async () => {
    const user = await seedUser(db, { pinAttempts: 5 });

    // Attempt 6 (wrong PIN) triggers lockout
    const res1 = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '9999' }),
    });
    expect(res1.status).toBe(401);

    // Verify lockout is set in DB
    const row = await db.prepare('SELECT pin_attempts, pin_locked_until FROM users WHERE id = ?')
      .bind(user.id).first<{ pin_attempts: number; pin_locked_until: number | null }>();
    expect(row!.pin_attempts).toBe(6);
    expect(row!.pin_locked_until).not.toBeNull();
    expect(row!.pin_locked_until!).toBeGreaterThan(Date.now());

    // Attempt during lockout returns 429
    const res2 = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });
    expect(res2.status).toBe(429);
    const body2 = await res2.json() as Record<string, unknown>;
    expect(body2.retry_after).toBeGreaterThan(0);
  });

  it('5. no auth returns 401', async () => {
    const res = await appFetch(env, '/auth/pin/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });
    expect(res.status).toBe(401);
  });

  it('6. PIN session: valid token allows POST /inboxes', async () => {
    const user = await seedUser(db);
    const pinSessionToken = await seedPinSession(db, user.id);

    const res = await authFetch(env, '/inboxes', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinSessionToken,
      },
      body: JSON.stringify({ revoke_token_hash: 'test-revoke-token-hash-6' }),
    });

    expect(res.status).toBe(201);
    const body = await res.json() as { inbox_id: string; locator: string };
    expect(body.inbox_id).toBeDefined();
    expect(body.locator).toBeDefined();
  });

  it('7. expired PIN session returns 403', async () => {
    const user = await seedUser(db);
    const sixMinAgo = Date.now() - 6 * 60 * 1000;
    const pinSessionToken = await seedPinSession(db, user.id, { lastActivity: sixMinAgo });

    const res = await authFetch(env, '/inboxes', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinSessionToken,
      },
      body: JSON.stringify({ revoke_token_hash: 'test-revoke-token-hash-7' }),
    });

    expect(res.status).toBe(403);
  });
});

// ============================================================================
// 4.1a: Inbox Creation + Claiming
// ============================================================================

describe('4.1a: Inbox Creation + Claiming -- Integration', () => {
  it('8. POST /inboxes with auth + PIN session returns 201', async () => {
    const user = await seedUser(db);
    const pinSessionToken = await seedPinSession(db, user.id);

    const res = await authFetch(env, '/inboxes', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinSessionToken,
      },
      body: JSON.stringify({ revoke_token_hash: 'test-revoke-hash-8' }),
    });

    expect(res.status).toBe(201);
    const body = await res.json() as { inbox_id: string; locator: string };
    expect(body.inbox_id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
    expect(body.locator).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('9. POST /inboxes without auth returns 401', async () => {
    const res = await appFetch(env, '/inboxes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revoke_token_hash: 'test-hash' }),
    });
    expect(res.status).toBe(401);
  });

  it('10. POST /inboxes without PIN session returns 403', async () => {
    const user = await seedUser(db);
    const res = await authFetch(env, '/inboxes', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revoke_token_hash: 'test-hash' }),
    });
    expect(res.status).toBe(403);
  });

  it('11. POST /inboxes/:locator/claim with valid credentials returns 200', async () => {
    const inbox = await seedInbox(db);
    const claimer = await seedUser(db);

    const res = await authFetch(env, `/inboxes/${inbox.locator}/claim`, claimer.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        access_secret_hash: 'dGVzdC1hY2Nlc3Mtc2VjcmV0LWhhc2g',
        x25519_pubkey: 'QUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUE',
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json() as { inbox_id: string };
    expect(body.inbox_id).toBe(inbox.id);

    // Verify claimed in DB
    const row = await db.prepare('SELECT claimed FROM inboxes WHERE id = ?')
      .bind(inbox.id).first<{ claimed: number }>();
    expect(row!.claimed).toBe(1);
  });

  it('12. Claim already-claimed inbox returns 404', async () => {
    const inbox = await seedInbox(db, { claimed: 1 });
    const claimer = await seedUser(db);

    const res = await authFetch(env, `/inboxes/${inbox.locator}/claim`, claimer.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        access_secret_hash: 'dGVzdC1hY2Nlc3Mtc2VjcmV0LWhhc2g',
        x25519_pubkey: 'QUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUE',
      }),
    });

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });

  it('13. Claim expired inbox (>72h) returns 404', async () => {
    const seventyThreeHoursAgo = Date.now() - 73 * 60 * 60 * 1000;
    const inbox = await seedInbox(db, { createdAt: seventyThreeHoursAgo });
    const claimer = await seedUser(db);

    const res = await authFetch(env, `/inboxes/${inbox.locator}/claim`, claimer.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        access_secret_hash: 'dGVzdC1hY2Nlc3Mtc2VjcmV0LWhhc2g',
        x25519_pubkey: 'QUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUE',
      }),
    });

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });

  it('14. ORACLE SAFETY: claimed, expired, and nonexistent are BYTE-IDENTICAL', async () => {
    const claimer = await seedUser(db);

    // Already-claimed inbox
    const claimedInbox = await seedInbox(db, { claimed: 1 });
    const res1 = await authFetch(env, `/inboxes/${claimedInbox.locator}/claim`, claimer.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        access_secret_hash: 'dGVzdC1hY2Nlc3Mtc2VjcmV0LWhhc2g',
        x25519_pubkey: 'QUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUE',
      }),
    });

    // Expired inbox
    const expiredInbox = await seedInbox(db, { createdAt: Date.now() - 73 * 60 * 60 * 1000 });
    const res2 = await authFetch(env, `/inboxes/${expiredInbox.locator}/claim`, claimer.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        access_secret_hash: 'dGVzdC1hY2Nlc3Mtc2VjcmV0LWhhc2g',
        x25519_pubkey: 'QUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUE',
      }),
    });

    // Nonexistent locator
    const res3 = await authFetch(env, '/inboxes/totally-nonexistent-locator-xyz/claim', claimer.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        access_secret_hash: 'dGVzdC1hY2Nlc3Mtc2VjcmV0LWhhc2g',
        x25519_pubkey: 'QUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUE',
      }),
    });

    // All must be 404
    expect(res1.status).toBe(404);
    expect(res2.status).toBe(404);
    expect(res3.status).toBe(404);

    // Response bodies must be BYTE-IDENTICAL
    const body1 = JSON.stringify(await res1.json());
    const body2 = JSON.stringify(await res2.json());
    const body3 = JSON.stringify(await res3.json());

    expect(body1).toBe(body2);
    expect(body2).toBe(body3);
    expect(body1).toBe('{"error":"not_found"}');
  });

  it('15. Claim without auth returns 401', async () => {
    const inbox = await seedInbox(db);
    const res = await appFetch(env, `/inboxes/${inbox.locator}/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        access_secret_hash: 'dGVzdC1hY2Nlc3Mtc2VjcmV0LWhhc2g',
        x25519_pubkey: 'QUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUE',
      }),
    });
    expect(res.status).toBe(401);
  });

  it('16. Double-claim: first succeeds, second gets 404', async () => {
    const inbox = await seedInbox(db);
    const claimer1 = await seedUser(db);
    const claimer2 = await seedUser(db);

    const claimBody = JSON.stringify({
      access_secret_hash: 'dGVzdC1hY2Nlc3Mtc2VjcmV0LWhhc2g',
      x25519_pubkey: 'QUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUE',
    });

    const res1 = await authFetch(env, `/inboxes/${inbox.locator}/claim`, claimer1.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: claimBody,
    });
    expect(res1.status).toBe(200);

    const res2 = await authFetch(env, `/inboxes/${inbox.locator}/claim`, claimer2.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: claimBody,
    });
    expect(res2.status).toBe(404);
    expect(await res2.json()).toEqual({ error: 'not_found' });
  });
});

// ============================================================================
// 5.4: Recovery Blob Endpoints
// ============================================================================

describe('5.4: Recovery Blob Endpoints -- Integration', () => {
  it('17. PUT /recovery/blobs/library with auth + temp_token returns 200', async () => {
    const user = await seedUser(db);
    const tempToken = await seedRecoverySession(db, user.id);

    const res = await authFetch(env, '/recovery/blobs/library', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: 'test-library-key-blob-base64' }),
    });

    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body.ok).toBe(true);

    // Verify in DB
    const row = await db.prepare('SELECT library_key_blob FROM users WHERE id = ?')
      .bind(user.id).first<{ library_key_blob: string | null }>();
    expect(row!.library_key_blob).toBe('test-library-key-blob-base64');
  });

  it('18. GET /recovery/blobs returns both blobs', async () => {
    const user = await seedUser(db, {
      libraryKeyBlob: 'lib-blob-data',
      contactBackupBlob: 'contact-blob-data',
      contactBackupVersion: 3,
    });
    const tempToken = await seedRecoverySession(db, user.id);

    const res = await authFetch(env, '/recovery/blobs', user.token, {
      method: 'GET',
      headers: { 'X-Temp-Token': tempToken },
    });

    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body.library_key_blob).toBe('lib-blob-data');
    expect(body.contact_backup_blob).toBe('contact-blob-data');
    expect(body.contact_backup_version).toBe(3);
  });

  it('19. PUT /recovery/blobs/contacts with version = current + 1 returns 200', async () => {
    const user = await seedUser(db, { contactBackupVersion: 2 });
    const tempToken = await seedRecoverySession(db, user.id);

    const res = await authFetch(env, '/recovery/blobs/contacts', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: 'updated-contact-blob', version: 3 }),
    });

    expect(res.status).toBe(200);

    const row = await db.prepare('SELECT contact_backup_blob, contact_backup_version FROM users WHERE id = ?')
      .bind(user.id).first<{ contact_backup_blob: string; contact_backup_version: number }>();
    expect(row!.contact_backup_blob).toBe('updated-contact-blob');
    expect(row!.contact_backup_version).toBe(3);
  });

  it('20. PUT /recovery/blobs/contacts with version gap returns 409', async () => {
    const user = await seedUser(db, { contactBackupVersion: 2 });
    const tempToken = await seedRecoverySession(db, user.id);

    const res = await authFetch(env, '/recovery/blobs/contacts', user.token, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Temp-Token': tempToken,
      },
      body: JSON.stringify({ blob: 'blob-data', version: 5 }),
    });

    expect(res.status).toBe(409);
    const body = await res.json() as Record<string, unknown>;
    expect(body.current_version).toBe(2);
    expect(body.expected_version).toBe(3);
  });

  it('21. PUT /recovery/blobs/contacts with version replay returns 409', async () => {
    const user = await seedUser(db, { contactBackupVersion: 2 });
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
  });

  it('22. POST /recovery/blobs/auth with valid blob_auth_token returns 200 + temp_token', async () => {
    const rawBlobAuthToken = 'test-blob-auth-token-22';
    const blobAuthTokenHash = await sha256Hex(rawBlobAuthToken);
    const user = await seedUser(db, { blobAuthTokenHash });

    const res = await authFetch(env, '/recovery/blobs/auth', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blob_auth_token: rawBlobAuthToken }),
    });

    expect(res.status).toBe(200);
    const body = await res.json() as { temp_token: string; expires_in: number };
    expect(body.temp_token).toBeDefined();
    expect(body.temp_token.length).toBeGreaterThan(0);
    expect(body.expires_in).toBe(300);
  });

  it('23. Use temp_token instead of device sig for GET /recovery/blobs', async () => {
    const rawBlobAuthToken = 'test-blob-auth-token-23';
    const blobAuthTokenHash = await sha256Hex(rawBlobAuthToken);
    const user = await seedUser(db, {
      blobAuthTokenHash,
      libraryKeyBlob: 'lib-blob-23',
    });

    // Exchange blob_auth_token for temp_token
    const authRes = await authFetch(env, '/recovery/blobs/auth', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blob_auth_token: rawBlobAuthToken }),
    });
    expect(authRes.status).toBe(200);
    const { temp_token } = await authRes.json() as { temp_token: string };

    // Use temp_token to GET blobs (no device sig)
    const blobRes = await authFetch(env, '/recovery/blobs', user.token, {
      method: 'GET',
      headers: { 'X-Temp-Token': temp_token },
    });

    expect(blobRes.status).toBe(200);
    const body = await blobRes.json() as Record<string, unknown>;
    expect(body.library_key_blob).toBe('lib-blob-23');
  });

  it('24. PUT with > 8KB blob returns 413', async () => {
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
});

// ============================================================================
// Additional Integration: Cross-cutting Concerns
// ============================================================================

describe('Cross-cutting: Middleware Chain Verification', () => {
  it('30. Correct PIN resets counter even after 4 failed attempts', async () => {
    const user = await seedUser(db, { pinAttempts: 4 });

    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(res.status).toBe(200);

    const row = await db.prepare('SELECT pin_attempts, pin_locked_until FROM users WHERE id = ?')
      .bind(user.id).first<{ pin_attempts: number; pin_locked_until: number | null }>();
    expect(row!.pin_attempts).toBe(0);
    expect(row!.pin_locked_until).toBeNull();
  });

  it('31. PIN verify with no pin_hash returns 400 + PIN_NOT_SET', async () => {
    const user = await seedUser(db, { pinHash: null });

    const res = await authFetch(env, '/auth/pin/verify', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: TEST_PIN }),
    });

    expect(res.status).toBe(400);
    const body = await res.json() as Record<string, unknown>;
    expect(body.code).toBe('PIN_NOT_SET');
  });

  it('32. POST /recovery/blobs/auth with wrong token returns 401', async () => {
    const rawBlobAuthToken = 'correct-token-32';
    const blobAuthTokenHash = await sha256Hex(rawBlobAuthToken);
    const user = await seedUser(db, { blobAuthTokenHash });

    const res = await authFetch(env, '/recovery/blobs/auth', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blob_auth_token: 'wrong-token' }),
    });

    expect(res.status).toBe(401);
  });

  it('33. POST /recovery/blobs/auth with no blob_auth_token_hash in DB returns 401', async () => {
    const user = await seedUser(db, { blobAuthTokenHash: null });

    const res = await authFetch(env, '/recovery/blobs/auth', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blob_auth_token: 'any-token' }),
    });

    expect(res.status).toBe(401);
  });

  it('34. Recovery blobs without auth returns 401', async () => {
    const res = await appFetch(env, '/recovery/blobs', { method: 'GET' });
    expect(res.status).toBe(401);
  });

  it('35. Recovery blobs with auth but no device sig or temp token returns 403', async () => {
    const user = await seedUser(db);
    const res = await authFetch(env, '/recovery/blobs', user.token, { method: 'GET' });
    expect(res.status).toBe(403);
  });
});
