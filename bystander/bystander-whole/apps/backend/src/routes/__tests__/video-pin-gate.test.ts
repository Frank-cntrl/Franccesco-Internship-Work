/**
 * Video PIN Gate Tests -- Task 1.1 (D20 door 1)
 *
 * REAL HTTP tests through the production Hono app with Miniflare D1 + R2.
 * Verifies that GET /videos, GET /videos/:videoId, and
 * GET /videos/:videoId/chunks/:chunkIndex all require a valid PIN session
 * token (X-Pin-Session-Token header) per the D20 area-gate model.
 *
 * The requirePinSession middleware is already implemented and tested
 * in pin-session.test.ts. This file tests that it is wired to the
 * video read endpoints.
 *
 * Coverage:
 *   1. GET /videos without PIN session token -> 403
 *   2. GET /videos with valid PIN session token -> 200
 *   3. GET /videos/:videoId without PIN session token -> 403
 *   4. GET /videos/:videoId with valid PIN session token -> 200
 *   5. GET /videos/:videoId/chunks/:chunkIndex without PIN session token -> 403
 *   6. GET /videos/:videoId/chunks/:chunkIndex with valid PIN session token -> 200
 *
 * Invariant tags: D20, D26
 *
 * PRIVACY: No real email addresses, PII, or credentials. Opaque IDs only.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import {
  createTestEnv,
  applySchema,
  seedUser,
  seedPinSession,
  authFetch,
  type TestEnv,
  type TestBindings,
} from './test-helpers';

// ============================================================================
// Seeding Helpers
// ============================================================================

/**
 * Seed a video with optional chunks in D1 and R2.
 */
async function seedVideo(
  db: D1Database,
  r2: R2Bucket,
  userId: string,
  opts: { chunkCount?: number; videoId?: string } = {}
): Promise<{ videoId: string }> {
  const videoId = opts.videoId ?? crypto.randomUUID();
  const now = Date.now();
  const chunkCount = opts.chunkCount ?? 0;

  await db.prepare(`
    INSERT INTO videos (id, user_id, status, created_at, wrapped_video_key)
    VALUES (?, ?, 'complete', ?, 'test-wrapped-key')
  `).bind(videoId, userId, now).run();

  for (let i = 0; i < chunkCount; i++) {
    const blobKey = `${videoId}/chunk_${i.toString().padStart(5, '0')}.enc`;
    const chunkId = crypto.randomUUID();

    await db.prepare(`
      INSERT INTO chunks (id, video_id, chunk_index, blob_key, size_bytes, uploaded_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(chunkId, videoId, i, blobKey, 1024, now).run();

    // Store actual data in R2 so chunk download returns 200
    await r2.put(blobKey, new Uint8Array([0x00, 0x01, 0x02, 0x03]));
  }

  return { videoId };
}

// ============================================================================
// Test Lifecycle
// ============================================================================

let testEnv: TestEnv;
let db: D1Database;
let r2: R2Bucket;
let env: TestBindings;

beforeAll(async () => {
  testEnv = await createTestEnv();
  db = testEnv.db;
  r2 = testEnv.r2;
  env = testEnv.env;
  await applySchema(db);
}, 30000);

afterAll(async () => {
  if (testEnv) await testEnv.cleanup();
}, 10000);

// ============================================================================
// 1. GET /videos without PIN session token -> 403
// ============================================================================

describe('GET /videos -- PIN gate (D20 door 1)', () => {
  it('1. without PIN session token -> 403 "PIN session required"', async () => {
    const user = await seedUser(db);

    const res = await authFetch(env, '/videos', user.token, {
      method: 'GET',
    });

    expect(res.status).toBe(403);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('PIN session required');
  });

  // ============================================================================
  // 2. GET /videos with valid PIN session token -> 200
  // ============================================================================

  it('2. with valid PIN session token -> 200 (returns video list)', async () => {
    const user = await seedUser(db);
    const pinSessionToken = await seedPinSession(db, user.id);

    // Seed a video so the list isn't empty
    await seedVideo(db, r2, user.id);

    const res = await authFetch(env, '/videos', user.token, {
      method: 'GET',
      headers: {
        'X-Pin-Session-Token': pinSessionToken,
      },
    });

    expect(res.status).toBe(200);
    const body = await res.json() as { videos: unknown[] };
    expect(body.videos).toBeDefined();
    expect(Array.isArray(body.videos)).toBe(true);
    expect(body.videos.length).toBeGreaterThanOrEqual(1);
  });
});

// ============================================================================
// 3. GET /videos/:videoId without PIN session token -> 403
// ============================================================================

describe('GET /videos/:videoId -- PIN gate (D20 door 1)', () => {
  it('3. without PIN session token -> 403', async () => {
    const user = await seedUser(db);
    const { videoId } = await seedVideo(db, r2, user.id);

    const res = await authFetch(env, `/videos/${videoId}`, user.token, {
      method: 'GET',
    });

    expect(res.status).toBe(403);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('PIN session required');
  });

  // ============================================================================
  // 4. GET /videos/:videoId with valid PIN session token -> 200
  // ============================================================================

  it('4. with valid PIN session token -> 200 (returns video details)', async () => {
    const user = await seedUser(db);
    const pinSessionToken = await seedPinSession(db, user.id);
    const { videoId } = await seedVideo(db, r2, user.id, { chunkCount: 1 });

    const res = await authFetch(env, `/videos/${videoId}`, user.token, {
      method: 'GET',
      headers: {
        'X-Pin-Session-Token': pinSessionToken,
      },
    });

    expect(res.status).toBe(200);
    const body = await res.json() as { video_id: string; status: string };
    expect(body.video_id).toBe(videoId);
    expect(body.status).toBe('complete');
  });
});

// ============================================================================
// 5. GET /videos/:videoId/chunks/:chunkIndex without PIN session token -> 403
// ============================================================================

describe('GET /videos/:videoId/chunks/:chunkIndex -- PIN gate (D20 door 1)', () => {
  it('5. without PIN session token -> 403', async () => {
    const user = await seedUser(db);
    const { videoId } = await seedVideo(db, r2, user.id, { chunkCount: 1 });

    const res = await authFetch(env, `/videos/${videoId}/chunks/0`, user.token, {
      method: 'GET',
    });

    expect(res.status).toBe(403);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('PIN session required');
  });

  // ============================================================================
  // 6. GET /videos/:videoId/chunks/:chunkIndex with valid PIN session token -> 200
  // ============================================================================

  it('6. with valid PIN session token -> 200 (returns chunk data)', async () => {
    const user = await seedUser(db);
    const pinSessionToken = await seedPinSession(db, user.id);
    const { videoId } = await seedVideo(db, r2, user.id, { chunkCount: 1 });

    const res = await authFetch(env, `/videos/${videoId}/chunks/0`, user.token, {
      method: 'GET',
      headers: {
        'X-Pin-Session-Token': pinSessionToken,
      },
    });

    expect(res.status).toBe(200);
  });
});

// ============================================================================
// 7. D20 deferral: user without PIN configured skips gate
// ============================================================================

describe('GET /videos -- PIN deferral passthrough (D20)', () => {
  it('7. user without pin_hash gets 200 without X-Pin-Session-Token', async () => {
    // Seed user with pinHash: null (no PIN configured — prototype deferral)
    const user = await seedUser(db, { pinHash: null });

    // Seed a video so the list isn't empty
    await seedVideo(db, r2, user.id);

    const res = await authFetch(env, '/videos', user.token, {
      method: 'GET',
    });

    expect(res.status).toBe(200);
    const body = await res.json() as { videos: unknown[] };
    expect(body.videos).toBeDefined();
    expect(Array.isArray(body.videos)).toBe(true);
    expect(body.videos.length).toBeGreaterThanOrEqual(1);
  });

  it('8. user with pin_hash still requires PIN session token -> 403', async () => {
    // Seed user WITH pin_hash (PIN configured)
    const user = await seedUser(db);

    const res = await authFetch(env, '/videos', user.token, {
      method: 'GET',
    });

    expect(res.status).toBe(403);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('PIN session required');
  });

  it('9. deleted user (valid JWT, missing row) -> 403', async () => {
    // Seed user, get their token, then delete the row
    const user = await seedUser(db, { pinHash: null });
    await db.prepare('DELETE FROM users WHERE id = ?').bind(user.id).run();

    const res = await authFetch(env, '/videos', user.token, {
      method: 'GET',
    });

    expect(res.status).toBe(403);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('PIN session required');
  });
});
