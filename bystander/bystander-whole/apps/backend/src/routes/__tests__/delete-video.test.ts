/**
 * Delete Video Endpoint Tests -- Task 5.3a (J8)
 *
 * REAL HTTP tests through the production Hono app with Miniflare D1 + R2.
 * Every test makes a real HTTP request via app.request() and asserts
 * on the actual response.
 *
 * Three-factor gate: auth token + device key signature + PIN session token.
 * Under the D20 area-gate model, the user is already inside the PIN-gated
 * video library when they delete. The confirmation dialog is the safety net.
 *
 * Coverage:
 *   1. All three factors correct -> video deleted, chunks removed from R2
 *   2. Missing auth token -> 401
 *   3. Missing device signature -> 403
 *   4. Missing/expired PIN session -> 403
 *   5. Delete nonexistent video -> 404
 *   6. Delete someone else's video -> 404 (no existence oracle)
 *   7. After deletion: video metadata gone from D1
 *   8. After deletion: chunks gone from D1 and R2
 *   9. After deletion: video_inbox entries gone
 *  11. CTO F6: R2 blobs missing -> still returns 200, D1 cleaned up
 *
 * Invariant tags: D16, D20, D26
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
  seedRecoverySession,
  seedInbox,
  authFetch,
  generateEd25519Keypair,
  signRequestBody,
  type TestEnv,
  type TestBindings,
} from './test-helpers';

// ============================================================================
// Seeding Helpers
// ============================================================================

interface SeededVideo {
  videoId: string;
  chunks: Array<{ blobKey: string; chunkIndex: number }>;
}

/**
 * Seed a video with chunks in D1 and (optionally) R2.
 *
 * When skipR2 is true, chunk metadata is created in D1 but NO data is stored
 * in R2. This simulates a degraded state (blobs already deleted, never
 * uploaded, or cleaned up by GC) for CTO F6 testing.
 */
async function seedVideo(
  db: D1Database,
  r2: R2Bucket,
  userId: string,
  opts: { chunkCount?: number; videoId?: string; skipR2?: boolean } = {}
): Promise<SeededVideo> {
  const videoId = opts.videoId ?? crypto.randomUUID();
  const now = Date.now();
  const chunkCount = opts.chunkCount ?? 2;

  await db.prepare(`
    INSERT INTO videos (id, user_id, status, created_at, wrapped_video_key)
    VALUES (?, ?, 'complete', ?, 'test-wrapped-key')
  `).bind(videoId, userId, now).run();

  const chunks: Array<{ blobKey: string; chunkIndex: number }> = [];

  for (let i = 0; i < chunkCount; i++) {
    const blobKey = `${videoId}/chunk_${i.toString().padStart(5, '0')}.enc`;
    const chunkId = crypto.randomUUID();

    await db.prepare(`
      INSERT INTO chunks (id, video_id, chunk_index, blob_key, size_bytes, uploaded_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(chunkId, videoId, i, blobKey, 1024, now).run();

    if (!opts.skipR2) {
      await r2.put(blobKey, new Uint8Array([0x00, 0x01, 0x02, 0x03]));
    }

    chunks.push({ blobKey, chunkIndex: i });
  }

  return { videoId, chunks };
}

/**
 * Seed a video_inbox entry for a video.
 */
async function seedVideoInbox(
  db: D1Database,
  videoId: string,
  inboxId: string
): Promise<void> {
  const linkId = crypto.randomUUID();
  const now = Date.now();

  await db.prepare(`
    INSERT INTO video_inbox (id, video_id, inbox_id, contact_wrapped_key, created_at)
    VALUES (?, ?, ?, 'test-wrapped-contact-key', ?)
  `).bind(linkId, videoId, inboxId, now).run();
}

// ============================================================================
// Three-Factor Request Helper
// ============================================================================

/**
 * Make a DELETE request with all three factors.
 */
async function deleteVideoRequest(
  env: TestBindings,
  videoId: string,
  token: string,
  opts: {
    deviceSignature?: string;
    pinSessionToken?: string;
    skipDeviceSig?: boolean;
    skipPinSession?: boolean;
    skipAuth?: boolean;
  } = {}
): Promise<Response> {
  const headers: Record<string, string> = {};

  if (!opts.skipAuth) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (opts.deviceSignature && !opts.skipDeviceSig) {
    headers['X-Device-Signature'] = opts.deviceSignature;
  }
  if (opts.pinSessionToken && !opts.skipPinSession) {
    headers['X-Pin-Session-Token'] = opts.pinSessionToken;
  }

  const { default: app } = await import('../../index');
  const url = `http://localhost/videos/${videoId}`;
  const req = new Request(url, { method: 'DELETE', headers });
  return app.request(req, undefined, env);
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
// 1. All three factors correct -> video deleted, chunks removed from R2
// ============================================================================

describe('DELETE /videos/:id -- three-factor gate', () => {
  it('1. all three factors correct -> 200, video deleted', async () => {
    const { publicKeyBase64, keypair } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });
    const pinToken = await seedPinSession(db, user.id);
    const { videoId, chunks } = await seedVideo(db, r2, user.id);

    // Sign empty body (DELETE has no body)
    const signature = await signRequestBody('', keypair.privateKey);

    const res = await deleteVideoRequest(env, videoId, user.token, {
      deviceSignature: signature,
      pinSessionToken: pinToken,
    });

    expect(res.status).toBe(200);
    const json = await res.json() as Record<string, unknown>;
    expect(json.deleted).toBe(true);

    // Verify video is gone from D1
    const videoRow = await db.prepare('SELECT id FROM videos WHERE id = ?')
      .bind(videoId).first();
    expect(videoRow).toBeNull();

    // Verify chunks are gone from D1
    const chunkRows = await db.prepare('SELECT id FROM chunks WHERE video_id = ?')
      .bind(videoId).all();
    expect(chunkRows.results?.length ?? 0).toBe(0);

    // Verify chunks are gone from R2
    for (const chunk of chunks) {
      const r2Obj = await r2.get(chunk.blobKey);
      expect(r2Obj).toBeNull();
    }
  });
});

// ============================================================================
// 2. Missing auth token -> 401
// ============================================================================

describe('DELETE /videos/:id -- missing auth', () => {
  it('2. missing auth token -> 401', async () => {
    const videoId = crypto.randomUUID();

    const res = await deleteVideoRequest(env, videoId, '', {
      skipAuth: true,
    });

    expect(res.status).toBe(401);
  });
});

// ============================================================================
// 3. Missing device signature -> 403
// ============================================================================

describe('DELETE /videos/:id -- missing device signature', () => {
  it('3. missing device signature -> 403', async () => {
    const user = await seedUser(db);
    const pinToken = await seedPinSession(db, user.id);
    const { videoId } = await seedVideo(db, r2, user.id);

    const res = await deleteVideoRequest(env, videoId, user.token, {
      pinSessionToken: pinToken,
      skipDeviceSig: true,
    });

    expect(res.status).toBe(403);
  });
});

// ============================================================================
// 4. Missing/expired PIN session -> 403
// ============================================================================

describe('DELETE /videos/:id -- missing/expired PIN session', () => {
  it('4a. missing PIN session token -> 403', async () => {
    const { publicKeyBase64, keypair } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });
    const { videoId } = await seedVideo(db, r2, user.id);

    const signature = await signRequestBody('', keypair.privateKey);

    const res = await deleteVideoRequest(env, videoId, user.token, {
      deviceSignature: signature,
      skipPinSession: true,
    });

    expect(res.status).toBe(403);
  });

  it('4b. expired PIN session -> 403', async () => {
    const { publicKeyBase64, keypair } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });
    const { videoId } = await seedVideo(db, r2, user.id);

    // Seed an expired PIN session (last activity > 5 min ago)
    const expiredToken = await seedPinSession(db, user.id, {
      lastActivity: Date.now() - 6 * 60 * 1000, // 6 min ago (past 5-min idle timeout)
    });

    const signature = await signRequestBody('', keypair.privateKey);

    const res = await deleteVideoRequest(env, videoId, user.token, {
      deviceSignature: signature,
      pinSessionToken: expiredToken,
    });

    expect(res.status).toBe(403);
  });
});

// ============================================================================
// 5. Delete nonexistent video -> 404
// ============================================================================

describe('DELETE /videos/:id -- nonexistent video', () => {
  it('5. delete nonexistent video -> 404', async () => {
    const { publicKeyBase64, keypair } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });
    const pinToken = await seedPinSession(db, user.id);

    const fakeVideoId = crypto.randomUUID();
    const signature = await signRequestBody('', keypair.privateKey);

    const res = await deleteVideoRequest(env, fakeVideoId, user.token, {
      deviceSignature: signature,
      pinSessionToken: pinToken,
    });

    expect(res.status).toBe(404);
  });
});

// ============================================================================
// 6. Delete someone else's video -> 404 (no existence oracle)
// ============================================================================

describe('DELETE /videos/:id -- authorization', () => {
  it('6. delete another user\'s video -> 404 (no existence oracle)', async () => {
    // User A owns the video
    const userA = await seedUser(db);
    const { videoId } = await seedVideo(db, r2, userA.id);

    // User B tries to delete it — gets 404, same as non-existent video
    const { publicKeyBase64, keypair } = await generateEd25519Keypair();
    const userB = await seedUser(db, { signingPublicKey: publicKeyBase64 });
    const pinToken = await seedPinSession(db, userB.id);

    const signature = await signRequestBody('', keypair.privateKey);

    const res = await deleteVideoRequest(env, videoId, userB.token, {
      deviceSignature: signature,
      pinSessionToken: pinToken,
    });

    expect(res.status).toBe(404);
  });
});

// ============================================================================
// 7. After deletion: video metadata gone from D1
// ============================================================================

describe('DELETE /videos/:id -- post-deletion verification', () => {
  it('7. after deletion, video metadata gone from D1', async () => {
    const { publicKeyBase64, keypair } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });
    const pinToken = await seedPinSession(db, user.id);
    const { videoId } = await seedVideo(db, r2, user.id);

    // Verify video exists before deletion
    const beforeVideo = await db.prepare('SELECT id FROM videos WHERE id = ?')
      .bind(videoId).first();
    expect(beforeVideo).not.toBeNull();

    const signature = await signRequestBody('', keypair.privateKey);
    const res = await deleteVideoRequest(env, videoId, user.token, {
      deviceSignature: signature,
      pinSessionToken: pinToken,
    });

    expect(res.status).toBe(200);

    // Verify video metadata is gone
    const afterVideo = await db.prepare('SELECT id FROM videos WHERE id = ?')
      .bind(videoId).first();
    expect(afterVideo).toBeNull();
  });

  // ============================================================================
  // 8. After deletion: chunks gone from D1 and R2
  // ============================================================================

  it('8. after deletion, chunks gone from D1 and R2', async () => {
    const { publicKeyBase64, keypair } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });
    const pinToken = await seedPinSession(db, user.id);
    const { videoId, chunks } = await seedVideo(db, r2, user.id, { chunkCount: 3 });

    // Verify chunks exist before deletion
    const beforeChunks = await db.prepare('SELECT id FROM chunks WHERE video_id = ?')
      .bind(videoId).all();
    expect(beforeChunks.results?.length).toBe(3);

    for (const chunk of chunks) {
      const r2Obj = await r2.get(chunk.blobKey);
      expect(r2Obj).not.toBeNull();
    }

    const signature = await signRequestBody('', keypair.privateKey);
    const res = await deleteVideoRequest(env, videoId, user.token, {
      deviceSignature: signature,
      pinSessionToken: pinToken,
    });

    expect(res.status).toBe(200);

    // Verify chunks gone from D1
    const afterChunks = await db.prepare('SELECT id FROM chunks WHERE video_id = ?')
      .bind(videoId).all();
    expect(afterChunks.results?.length ?? 0).toBe(0);

    // Verify chunks gone from R2
    for (const chunk of chunks) {
      const r2Obj = await r2.get(chunk.blobKey);
      expect(r2Obj).toBeNull();
    }
  });

  // ============================================================================
  // 9. After deletion: video_inbox entries gone
  // ============================================================================

  it('9. after deletion, video_inbox entries gone', async () => {
    const { publicKeyBase64, keypair } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });
    const pinToken = await seedPinSession(db, user.id);
    const { videoId } = await seedVideo(db, r2, user.id);

    // Seed two inboxes with video_inbox entries
    const inbox1 = await seedInbox(db);
    const inbox2 = await seedInbox(db);
    await seedVideoInbox(db, videoId, inbox1.id);
    await seedVideoInbox(db, videoId, inbox2.id);

    // Verify video_inbox entries exist
    const beforeEntries = await db.prepare(
      'SELECT id FROM video_inbox WHERE video_id = ?'
    ).bind(videoId).all();
    expect(beforeEntries.results?.length).toBe(2);

    const signature = await signRequestBody('', keypair.privateKey);
    const res = await deleteVideoRequest(env, videoId, user.token, {
      deviceSignature: signature,
      pinSessionToken: pinToken,
    });

    expect(res.status).toBe(200);

    // Verify video_inbox entries are gone
    const afterEntries = await db.prepare(
      'SELECT id FROM video_inbox WHERE video_id = ?'
    ).bind(videoId).all();
    expect(afterEntries.results?.length ?? 0).toBe(0);
  });
});

// ============================================================================
// 10. CTO Review FB: temp_token cannot satisfy DELETE /videos (STRICT gate)
// ============================================================================

describe('DELETE /videos/:videoId -- CTO F1/FB: temp_token rejected by strict middleware', () => {
  it('10. valid temp_token with valid PIN session -> 403 (strict rejects temp_token)', async () => {
    const { publicKeyBase64 } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });
    const pinToken = await seedPinSession(db, user.id);
    const tempToken = await seedRecoverySession(db, user.id);
    const { videoId } = await seedVideo(db, r2, user.id);

    // Send temp_token instead of device signature — strict middleware must reject
    const { default: app } = await import('../../index');
    const url = `http://localhost/videos/${videoId}`;
    const res = await app.request(
      new Request(url, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${user.token}`,
          'X-Temp-Token': tempToken,
          'X-Pin-Session-Token': pinToken,
        },
      }),
      undefined,
      env,
    );

    expect(res.status).toBe(403);

    // Verify video still exists (not deleted)
    const videoRow = await db.prepare('SELECT id FROM videos WHERE id = ?').bind(videoId).first();
    expect(videoRow).not.toBeNull();
  });
});

// ============================================================================
// 11. CTO F6: D1-first deletion order — R2 blobs missing
// ============================================================================

describe('DELETE /videos/:videoId -- CTO F6: D1-first deletion order', () => {
  it('11. R2 blobs missing (already deleted/never uploaded) -> still returns 200, D1 cleaned up', async () => {
    // Setup: user with Ed25519 key + active PIN session
    const { publicKeyBase64, keypair } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });
    const pinToken = await seedPinSession(db, user.id);

    // Seed video with D1 metadata but NO R2 blobs — simulates degraded state
    // where blobs were already cleaned up, never uploaded, or GC'd.
    const { videoId, chunks } = await seedVideo(db, r2, user.id, { chunkCount: 3, skipR2: true });

    // Verify D1 records exist before deletion
    const beforeVideo = await db.prepare('SELECT id FROM videos WHERE id = ?')
      .bind(videoId).first();
    expect(beforeVideo).not.toBeNull();

    const beforeChunks = await db.prepare('SELECT id FROM chunks WHERE video_id = ?')
      .bind(videoId).all();
    expect(beforeChunks.results?.length).toBe(3);

    // Verify R2 blobs do NOT exist (sanity check on our seeding)
    for (const chunk of chunks) {
      const r2Obj = await r2.get(chunk.blobKey);
      expect(r2Obj).toBeNull();
    }

    // DELETE with all three factors
    const signature = await signRequestBody('', keypair.privateKey);
    const res = await deleteVideoRequest(env, videoId, user.token, {
      deviceSignature: signature,
      pinSessionToken: pinToken,
    });

    // CTO F6: D1 deletion succeeds; R2 delete on non-existent keys is non-fatal
    expect(res.status).toBe(200);
    const json = await res.json() as Record<string, unknown>;
    expect(json.deleted).toBe(true);

    // Verify D1 video record is gone
    const afterVideo = await db.prepare('SELECT id FROM videos WHERE id = ?')
      .bind(videoId).first();
    expect(afterVideo).toBeNull();

    // Verify D1 chunk records are gone
    const afterChunks = await db.prepare('SELECT id FROM chunks WHERE video_id = ?')
      .bind(videoId).all();
    expect(afterChunks.results?.length ?? 0).toBe(0);
  });
});
