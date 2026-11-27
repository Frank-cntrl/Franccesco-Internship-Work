/**
 * Video Route Device Signature Tests -- Task 1.2 (D16)
 *
 * REAL HTTP tests through the production Hono app with Miniflare D1 + R2.
 * Verifies that POST /videos and POST /videos/:videoId/complete require
 * a valid Ed25519 device signature (X-Device-Signature header).
 *
 * Coverage:
 *   1. POST /videos without X-Device-Signature -> 403
 *   2. POST /videos with valid device signature -> 201
 *   3. POST /videos/:videoId/complete without X-Device-Signature -> 403
 *   4. POST /videos/:videoId/complete with valid device signature -> 200
 *
 * Invariant tags: D16
 *
 * PRIVACY: No real email addresses, PII, or credentials. Opaque IDs only.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import {
  createTestEnv,
  applySchema,
  seedUser,
  seedVideo,
  authFetch,
  generateEd25519Keypair,
  signRequestBody,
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
// 1. POST /videos without X-Device-Signature -> 403
// ============================================================================

describe('POST /videos -- device signature required (D16)', () => {
  it('1. POST /videos without X-Device-Signature -> 403', async () => {
    const user = await seedUser(db);

    const body = JSON.stringify({ wrapped_video_key: 'test-key' });

    const res = await authFetch(env, '/videos', user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });

    expect(res.status).toBe(403);
    const json = await res.json() as { error: string };
    expect(json.error).toBe('Device signature required');
  });

  // ============================================================================
  // 2. POST /videos with valid device signature -> 201
  // ============================================================================

  it('2. POST /videos with valid device signature -> 201', async () => {
    const { publicKeyBase64, keypair } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });

    const body = JSON.stringify({ wrapped_video_key: 'test-key' });
    const signature = await signRequestBody(body, keypair.privateKey);

    const res = await authFetch(env, '/videos', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Signature': signature,
      },
      body,
    });

    expect(res.status).toBe(201);
    const json = await res.json() as { video_id: string; upload_url_template: string };
    expect(json.video_id).toBeDefined();
    expect(json.upload_url_template).toContain(json.video_id);
  });
});

// ============================================================================
// 3. POST /videos/:videoId/complete without X-Device-Signature -> 403
// ============================================================================

describe('POST /videos/:videoId/complete -- device signature required (D16)', () => {
  it('3. POST /videos/:videoId/complete without X-Device-Signature -> 403', async () => {
    const user = await seedUser(db);
    const { videoId } = await seedVideo(db, user.id, { status: 'uploading' });

    const body = JSON.stringify({ total_chunks: 1 });

    const res = await authFetch(env, `/videos/${videoId}/complete`, user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });

    expect(res.status).toBe(403);
    const json = await res.json() as { error: string };
    expect(json.error).toBe('Device signature required');
  });

  // ============================================================================
  // 4. POST /videos/:videoId/complete with valid device signature -> 200
  // ============================================================================

  it('4. POST /videos/:videoId/complete with valid device signature -> 200', async () => {
    const { publicKeyBase64, keypair } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });
    const { videoId } = await seedVideo(db, user.id, { status: 'uploading' });

    const body = JSON.stringify({ total_chunks: 1 });
    const signature = await signRequestBody(body, keypair.privateKey);

    const res = await authFetch(env, `/videos/${videoId}/complete`, user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Signature': signature,
      },
      body,
    });

    expect(res.status).toBe(200);
    const json = await res.json() as { video_id: string; status: string };
    expect(json.video_id).toBe(videoId);
    expect(json.status).toBe('complete');
  });
});
