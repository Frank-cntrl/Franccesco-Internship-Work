/**
 * QA Test Spec: Task 4.5 Subtask 1.2 -- Inbox Status (Sharer Side)
 *
 * REAL HTTP requests through the Hono app with a REAL D1 database (Miniflare).
 * Every test makes actual requests through Hono -> D1. No tautological assertions.
 *
 * Endpoint under test:
 *   GET /inboxes/:inbox_id -- Sharer checks inbox claim status via X-Revoke-Token
 *
 * Auth model: X-Revoke-Token header (base64url-encoded raw bytes).
 * Server computes SHA-256(raw_bytes) -> hex and compares against stored revoke_token_hash.
 * No JWT required -- revoke_token is sufficient proof of ownership.
 *
 * Oracle safety: all failure cases return identical 404 { error: "not_found" }.
 *
 * PRIVACY: NEVER log email addresses, revoke tokens, access secrets, or IP
 * addresses. All test data uses opaque identifiers.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import {
  createTestEnv,
  applySchema,
  appFetch,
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
 * Generate random bytes and return both raw Uint8Array and base64url-encoded string.
 */
function generateRawToken(length = 32): { raw: Uint8Array; base64url: string } {
  const raw = new Uint8Array(length);
  crypto.getRandomValues(raw);
  const base64 = btoa(String.fromCharCode(...raw));
  const base64url = base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return { raw, base64url };
}

/**
 * Compute SHA-256 of raw bytes, returned as lowercase hex.
 * This matches what the server does with sha256HexBytes().
 */
async function sha256HexFromBytes(data: Uint8Array): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Seed an inbox with a known revoke_token_hash (SHA-256 of raw bytes).
 * Returns inbox_id, raw token bytes, and base64url-encoded token.
 */
async function seedInboxWithRawRevokeToken(opts: {
  claimed?: boolean;
  x25519Pubkey?: string | null;
  revoked?: boolean;
} = {}): Promise<{
  inboxId: string;
  revokeTokenBase64url: string;
  revokeTokenHash: string;
}> {
  const { raw, base64url } = generateRawToken(32);
  const revokeTokenHash = await sha256HexFromBytes(raw);
  const inboxId = crypto.randomUUID();
  const locator = `loc-${crypto.randomUUID().slice(0, 16)}`;
  const now = Date.now();
  const claimed = opts.claimed ? 1 : 0;
  const x25519Pubkey = opts.x25519Pubkey ?? (opts.claimed ? 'test-x25519-pubkey-base64url' : null);
  const revokedAt = opts.revoked ? now : null;

  await db.prepare(`
    INSERT INTO inboxes (id, locator, revoke_token_hash, claimed, x25519_pubkey, created_at, revoked_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(inboxId, locator, revokeTokenHash, claimed, x25519Pubkey, now, revokedAt).run();

  return { inboxId, revokeTokenBase64url: base64url, revokeTokenHash };
}

// ============================================================================
// GET /inboxes/:inbox_id -- Sharer inbox status check
// ============================================================================

describe('GET /inboxes/:inbox_id -- Sharer inbox status via X-Revoke-Token', () => {
  it('valid revoke_token + unclaimed inbox returns { claimed: false, x25519_pubkey: null }', async () => {
    const { inboxId, revokeTokenBase64url } = await seedInboxWithRawRevokeToken({
      claimed: false,
    });

    const res = await appFetch(env, `/inboxes/${inboxId}`, {
      method: 'GET',
      headers: {
        'X-Revoke-Token': revokeTokenBase64url,
      },
    });

    expect(res.status).toBe(200);
    const body = await res.json() as { claimed: boolean; x25519_pubkey: string | null };
    expect(body.claimed).toBe(false);
    expect(body.x25519_pubkey).toBeNull();
  });

  it('valid revoke_token + claimed inbox returns { claimed: true, x25519_pubkey: "<value>" }', async () => {
    const pubkey = 'claimed-contact-x25519-pubkey-abc123';
    const { inboxId, revokeTokenBase64url } = await seedInboxWithRawRevokeToken({
      claimed: true,
      x25519Pubkey: pubkey,
    });

    const res = await appFetch(env, `/inboxes/${inboxId}`, {
      method: 'GET',
      headers: {
        'X-Revoke-Token': revokeTokenBase64url,
      },
    });

    expect(res.status).toBe(200);
    const body = await res.json() as { claimed: boolean; x25519_pubkey: string | null };
    expect(body.claimed).toBe(true);
    expect(body.x25519_pubkey).toBe(pubkey);
  });

  it('wrong revoke_token returns 404 (oracle-safe)', async () => {
    const { inboxId } = await seedInboxWithRawRevokeToken({ claimed: false });

    // Generate a different token
    const { base64url: wrongToken } = generateRawToken(32);

    const res = await appFetch(env, `/inboxes/${inboxId}`, {
      method: 'GET',
      headers: {
        'X-Revoke-Token': wrongToken,
      },
    });

    expect(res.status).toBe(404);
    const body = await res.json() as { error: string };
    expect(body.error).toBe('not_found');
  });

  it('nonexistent inbox_id returns 404 (same as wrong token)', async () => {
    const { base64url: someToken } = generateRawToken(32);
    const fakeInboxId = crypto.randomUUID();

    const res = await appFetch(env, `/inboxes/${fakeInboxId}`, {
      method: 'GET',
      headers: {
        'X-Revoke-Token': someToken,
      },
    });

    expect(res.status).toBe(404);
    const body = await res.json() as { error: string };
    expect(body.error).toBe('not_found');
  });

  it('revoked inbox + valid revoke_token returns 404', async () => {
    const { inboxId, revokeTokenBase64url } = await seedInboxWithRawRevokeToken({
      claimed: true,
      revoked: true,
    });

    const res = await appFetch(env, `/inboxes/${inboxId}`, {
      method: 'GET',
      headers: {
        'X-Revoke-Token': revokeTokenBase64url,
      },
    });

    expect(res.status).toBe(404);
    const body = await res.json() as { error: string };
    expect(body.error).toBe('not_found');
  });

  it('missing X-Revoke-Token header returns 404', async () => {
    const { inboxId } = await seedInboxWithRawRevokeToken({ claimed: false });

    const res = await appFetch(env, `/inboxes/${inboxId}`, {
      method: 'GET',
      // No X-Revoke-Token header
    });

    expect(res.status).toBe(404);
    const body = await res.json() as { error: string };
    expect(body.error).toBe('not_found');
  });

  it('no JWT required (revoke_token is sufficient proof of ownership)', async () => {
    const { inboxId, revokeTokenBase64url } = await seedInboxWithRawRevokeToken({
      claimed: false,
    });

    // No Authorization header, just X-Revoke-Token
    const res = await appFetch(env, `/inboxes/${inboxId}`, {
      method: 'GET',
      headers: {
        'X-Revoke-Token': revokeTokenBase64url,
      },
    });

    // Should succeed without JWT
    expect(res.status).toBe(200);
    const body = await res.json() as { claimed: boolean; x25519_pubkey: string | null };
    expect(body.claimed).toBe(false);
  });
});
