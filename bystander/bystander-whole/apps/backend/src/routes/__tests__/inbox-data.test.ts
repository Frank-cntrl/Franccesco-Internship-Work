/**
 * QA Test Spec: Task 4.1b -- Inbox Data Access + Revocation
 *
 * REAL HTTP requests through the Hono app with a REAL D1 database (Miniflare).
 * Every test makes actual requests through Hono -> D1. No tautological assertions.
 *
 * Invariants: D8 (per-contact X25519 wrapping), D22 (before-the-fact sharing),
 *             D25 (contact identity model), D28 (per-video random keys)
 *
 * Endpoints under test:
 *   POST /video_inbox                  -- Upload per-contact wrapped video key
 *   GET /inboxes/:inbox_id/videos      -- List videos via bearer access_secret
 *   DELETE /inboxes/:inbox_id          -- Revoke inbox via revoke_token
 *   POST /videos                       -- Accept optional wrapped_video_key (D28)
 *
 * PRIVACY: NEVER log email addresses, revoke tokens, access secrets, or IP
 * addresses. All test data uses opaque identifiers.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import {
  createTestEnv,
  applySchema,
  seedUser,
  seedPinSession,
  seedInbox,
  seedVideo,
  appFetch,
  authFetch,
  sha256Hex,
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
let r2: import('@cloudflare/workers-types').R2Bucket;

beforeAll(async () => {
  testEnv = await createTestEnv();
  db = testEnv.db;
  env = testEnv.env;
  r2 = testEnv.r2;
  await applySchema(db);
}, 30000);

afterAll(async () => {
  if (testEnv) await testEnv.cleanup();
}, 10000);

// ============================================================================
// Helpers
// ============================================================================

/**
 * Seed a claimed inbox with access_secret_hash and revoke_token_hash.
 * Returns the inbox_id, raw access_secret, and raw revoke_token.
 */
async function seedClaimedInbox(overrides: {
  accessSecret?: string;
  revokeToken?: string;
} = {}): Promise<{
  inboxId: string;
  accessSecret: string;
  revokeToken: string;
  revokeTokenHash: string;
  accessSecretHash: string;
}> {
  const accessSecret = overrides.accessSecret ?? `access-secret-${crypto.randomUUID()}`;
  const revokeToken = overrides.revokeToken ?? `revoke-token-${crypto.randomUUID()}`;

  const accessSecretHash = await sha256Hex(accessSecret);
  const revokeTokenHash = await sha256Hex(revokeToken);

  const inboxId = crypto.randomUUID();
  const locator = `loc-${crypto.randomUUID().slice(0, 16)}`;
  const now = Date.now();

  await db.prepare(`
    INSERT INTO inboxes (id, locator, revoke_token_hash, access_secret_hash, claimed, created_at)
    VALUES (?, ?, ?, ?, 1, ?)
  `).bind(inboxId, locator, revokeTokenHash, accessSecretHash, now).run();

  return { inboxId, accessSecret, revokeToken, revokeTokenHash, accessSecretHash };
}

/**
 * Seed a video_inbox record (wrapped key shared to inbox).
 */
async function seedVideoInbox(videoId: string, inboxId: string, wrappedKey: string): Promise<void> {
  const id = crypto.randomUUID();
  const now = Date.now();

  await db.prepare(`
    INSERT INTO video_inbox (id, video_id, inbox_id, contact_wrapped_key, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).bind(id, videoId, inboxId, wrappedKey, now).run();
}

/**
 * Base64url-encode a string (simulating what a mobile client would send).
 */
function base64urlEncode(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const base64 = btoa(String.fromCharCode(...bytes));
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Counter for unique IPs to avoid rate limit collisions */
let ipCounter = 1000;
function uniqueIp(): string {
  ipCounter++;
  return `10.1.${Math.floor(ipCounter / 256)}.${ipCounter % 256}`;
}

// ============================================================================
// SECTION 1: POST /video_inbox -- Upload wrapped key
// ============================================================================

describe('POST /video_inbox -- Upload contact_wrapped_key', () => {
  it('1. upload contact_wrapped_key returns 201 and is stored', async () => {
    const user = await seedUser(db);
    const pinToken = await seedPinSession(db, user.id);
    const { inboxId } = await seedClaimedInbox();
    const { videoId } = await seedVideo(db, user.id);

    const res = await authFetch(env, '/video_inbox', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinToken,
        'CF-Connecting-IP': uniqueIp(),
      },
      body: JSON.stringify({
        inbox_id: inboxId,
        video_id: videoId,
        contact_wrapped_key: 'wrapped-key-abc123',
      }),
    });

    expect(res.status).toBe(201);

    // Verify stored in DB
    const row = await db
      .prepare('SELECT contact_wrapped_key FROM video_inbox WHERE inbox_id = ? AND video_id = ?')
      .bind(inboxId, videoId)
      .first<{ contact_wrapped_key: string }>();

    expect(row).not.toBeNull();
    expect(row!.contact_wrapped_key).toBe('wrapped-key-abc123');
  });

  it('2. upload same (inbox_id, video_id) again returns 200 (upsert)', async () => {
    const user = await seedUser(db);
    const pinToken = await seedPinSession(db, user.id);
    const { inboxId } = await seedClaimedInbox();
    const { videoId } = await seedVideo(db, user.id);

    // First upload
    const res1 = await authFetch(env, '/video_inbox', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinToken,
        'CF-Connecting-IP': uniqueIp(),
      },
      body: JSON.stringify({
        inbox_id: inboxId,
        video_id: videoId,
        contact_wrapped_key: 'original-wrapped-key',
      }),
    });

    expect(res1.status).toBe(201);

    // Second upload (same inbox_id + video_id, different key)
    const res2 = await authFetch(env, '/video_inbox', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinToken,
        'CF-Connecting-IP': uniqueIp(),
      },
      body: JSON.stringify({
        inbox_id: inboxId,
        video_id: videoId,
        contact_wrapped_key: 'updated-wrapped-key',
      }),
    });

    expect(res2.status).toBe(200);

    // Verify the key was updated
    const row = await db
      .prepare('SELECT contact_wrapped_key FROM video_inbox WHERE inbox_id = ? AND video_id = ?')
      .bind(inboxId, videoId)
      .first<{ contact_wrapped_key: string }>();

    expect(row!.contact_wrapped_key).toBe('updated-wrapped-key');
  });

  it('3. upload without PIN session returns 403 (door 2)', async () => {
    const user = await seedUser(db);
    const { inboxId } = await seedClaimedInbox();
    const { videoId } = await seedVideo(db, user.id);

    const res = await authFetch(env, '/video_inbox', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': uniqueIp(),
      },
      body: JSON.stringify({
        inbox_id: inboxId,
        video_id: videoId,
        contact_wrapped_key: 'some-key',
      }),
    });

    expect(res.status).toBe(403);
  });

  it('4. upload for non-existent inbox returns 404', async () => {
    const user = await seedUser(db);
    const pinToken = await seedPinSession(db, user.id);
    const { videoId } = await seedVideo(db, user.id);
    const fakeInboxId = crypto.randomUUID();

    const res = await authFetch(env, '/video_inbox', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinToken,
        'CF-Connecting-IP': uniqueIp(),
      },
      body: JSON.stringify({
        inbox_id: fakeInboxId,
        video_id: videoId,
        contact_wrapped_key: 'some-key',
      }),
    });

    expect(res.status).toBe(404);
  });

  it('5. upload for another user\'s video returns 404 (ownership check)', async () => {
    // User A owns the video
    const userA = await seedUser(db);
    const { videoId } = await seedVideo(db, userA.id);

    // User B tries to attach a wrapped key to User A's video
    const userB = await seedUser(db);
    const pinTokenB = await seedPinSession(db, userB.id);
    const { inboxId } = await seedClaimedInbox();

    const res = await authFetch(env, '/video_inbox', userB.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinTokenB,
        'CF-Connecting-IP': uniqueIp(),
      },
      body: JSON.stringify({
        inbox_id: inboxId,
        video_id: videoId,
        contact_wrapped_key: 'attacker-key',
      }),
    });

    expect(res.status).toBe(404);
    const body = await res.json() as Record<string, unknown>;
    expect(body.error).toBe('Video not found');
  });
});

// ============================================================================
// SECTION 2: GET /inboxes/:inbox_id/videos -- Bearer access_secret auth
// ============================================================================

describe('GET /inboxes/:inbox_id/videos -- Bearer access_secret auth', () => {
  it('5. list videos with valid bearer access_secret returns contact_wrapped_key per video', async () => {
    const owner = await seedUser(db);
    const { inboxId, accessSecret } = await seedClaimedInbox();

    // Create a video and share it to the inbox
    const { videoId } = await seedVideo(db, owner.id);
    await seedVideoInbox(videoId, inboxId, 'wrapped-key-for-contact');

    // Access via bearer token (base64url of access_secret)
    const bearerToken = base64urlEncode(accessSecret);

    const res = await appFetch(env, `/inboxes/${inboxId}/videos`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${bearerToken}`,
      },
    });

    expect(res.status).toBe(200);
    const body = await res.json() as { videos: Array<{ video_id: string; wrapped_key: string }> };
    expect(body.videos).toHaveLength(1);
    expect(body.videos[0].video_id).toBe(videoId);
    expect(body.videos[0].wrapped_key).toBe('wrapped-key-for-contact');
  });

  it('5b. list videos response includes total_chunks and client_id', async () => {
    const owner = await seedUser(db);
    const { inboxId, accessSecret } = await seedClaimedInbox();

    // Create a video with client_id
    const { videoId } = await seedVideo(db, owner.id, { clientId: '20260226-120000-ABCD-001' });
    await seedVideoInbox(videoId, inboxId, 'wrapped-key-fields-test');

    const bearerToken = base64urlEncode(accessSecret);

    const res = await appFetch(env, `/inboxes/${inboxId}/videos`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${bearerToken}`,
      },
    });

    expect(res.status).toBe(200);
    const body = await res.json() as {
      videos: Array<{
        video_id: string;
        wrapped_key: string;
        total_chunks: number;
        client_id: string | null;
        created_at: number;
      }>;
    };
    expect(body.videos).toHaveLength(1);
    expect(body.videos[0].total_chunks).toBe(1);
    expect(body.videos[0].client_id).toBe('20260226-120000-ABCD-001');
    expect(typeof body.videos[0].created_at).toBe('number');
  });

  it('5c. list videos with null client_id returns null', async () => {
    const owner = await seedUser(db);
    const { inboxId, accessSecret } = await seedClaimedInbox();

    // Create a video without client_id
    const { videoId } = await seedVideo(db, owner.id);
    await seedVideoInbox(videoId, inboxId, 'wrapped-key-no-client-id');

    const bearerToken = base64urlEncode(accessSecret);

    const res = await appFetch(env, `/inboxes/${inboxId}/videos`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${bearerToken}`,
      },
    });

    expect(res.status).toBe(200);
    const body = await res.json() as {
      videos: Array<{ client_id: string | null; total_chunks: number }>;
    };
    expect(body.videos).toHaveLength(1);
    expect(body.videos[0].client_id).toBeNull();
    expect(body.videos[0].total_chunks).toBe(1);
  });

  it('6. list videos without access_secret returns 401', async () => {
    const owner = await seedUser(db);
    const { inboxId } = await seedClaimedInbox();
    const { videoId } = await seedVideo(db, owner.id);
    await seedVideoInbox(videoId, inboxId, 'some-key');

    // No Authorization header at all
    const res = await appFetch(env, `/inboxes/${inboxId}/videos`, {
      method: 'GET',
    });

    expect(res.status).toBe(401);
  });

  it('7. list videos with wrong access_secret returns 401', async () => {
    const owner = await seedUser(db);
    const { inboxId } = await seedClaimedInbox();
    const { videoId } = await seedVideo(db, owner.id);
    await seedVideoInbox(videoId, inboxId, 'some-key');

    // Wrong access secret
    const wrongToken = base64urlEncode('wrong-secret-definitely-not-matching');

    const res = await appFetch(env, `/inboxes/${inboxId}/videos`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${wrongToken}`,
      },
    });

    expect(res.status).toBe(401);
  });
});

// ============================================================================
// SECTION 3: DELETE /inboxes/:inbox_id -- Revoke with revoke_token
// ============================================================================

describe('DELETE /inboxes/:inbox_id -- Revoke with revoke_token', () => {
  it('8. revoke with valid revoke_token deletes inbox and wrapped keys (204)', async () => {
    const user = await seedUser(db);
    const pinToken = await seedPinSession(db, user.id);
    const { inboxId, revokeToken } = await seedClaimedInbox();

    // Share a video to this inbox
    const { videoId } = await seedVideo(db, user.id);
    await seedVideoInbox(videoId, inboxId, 'key-to-be-removed');

    const res = await authFetch(env, `/inboxes/${inboxId}`, user.token, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinToken,
        'CF-Connecting-IP': uniqueIp(),
      },
      body: JSON.stringify({ revoke_token: revokeToken }),
    });

    expect(res.status).toBe(204);

    // Verify inbox is revoked or deleted
    const inboxRow = await db
      .prepare('SELECT revoked_at FROM inboxes WHERE id = ?')
      .bind(inboxId)
      .first<{ revoked_at: number | null }>();

    // Either the inbox row is gone or revoked_at is set
    if (inboxRow) {
      expect(inboxRow.revoked_at).not.toBeNull();
    }

    // Verify video_inbox records are removed
    const videoInboxRow = await db
      .prepare('SELECT id FROM video_inbox WHERE inbox_id = ?')
      .bind(inboxId)
      .first();

    expect(videoInboxRow).toBeNull();
  });

  it('9. revoked inbox: video list returns 404', async () => {
    const user = await seedUser(db);
    const pinToken = await seedPinSession(db, user.id);
    const { inboxId, revokeToken, accessSecret } = await seedClaimedInbox();

    const { videoId } = await seedVideo(db, user.id);
    await seedVideoInbox(videoId, inboxId, 'key-for-revoke-test');

    // Revoke the inbox
    const revokeRes = await authFetch(env, `/inboxes/${inboxId}`, user.token, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinToken,
        'CF-Connecting-IP': uniqueIp(),
      },
      body: JSON.stringify({ revoke_token: revokeToken }),
    });

    expect(revokeRes.status).toBe(204);

    // Now try to list videos via bearer auth
    const bearerToken = base64urlEncode(accessSecret);
    const listRes = await appFetch(env, `/inboxes/${inboxId}/videos`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${bearerToken}`,
      },
    });

    expect(listRes.status).toBe(404);
  });

  it('revoke with wrong revoke_token returns 404 (oracle-safe)', async () => {
    const user = await seedUser(db);
    const pinToken = await seedPinSession(db, user.id);
    const { inboxId } = await seedClaimedInbox();

    const res = await authFetch(env, `/inboxes/${inboxId}`, user.token, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinToken,
        'CF-Connecting-IP': uniqueIp(),
      },
      body: JSON.stringify({ revoke_token: 'wrong-token-value' }),
    });

    expect(res.status).toBe(404);
  });

  it('revoke nonexistent inbox returns 404 (oracle-safe)', async () => {
    const user = await seedUser(db);
    const pinToken = await seedPinSession(db, user.id);
    const fakeInboxId = crypto.randomUUID();

    const res = await authFetch(env, `/inboxes/${fakeInboxId}`, user.token, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinToken,
        'CF-Connecting-IP': uniqueIp(),
      },
      body: JSON.stringify({ revoke_token: 'any-token' }),
    });

    expect(res.status).toBe(404);
  });
});

// ============================================================================
// SECTION 3b: Chunk endpoints -- Bearer access_secret auth
// ============================================================================

/**
 * Seed a chunk record in DB + R2 for a given video.
 */
async function seedChunk(videoId: string, chunkIndex: number): Promise<string> {
  const chunkId = crypto.randomUUID();
  const blobKey = `${videoId}/chunk_${chunkIndex.toString().padStart(5, '0')}.enc`;
  const now = Date.now();

  await db.prepare(`
    INSERT INTO chunks (id, video_id, chunk_index, blob_key, size_bytes, uploaded_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).bind(chunkId, videoId, chunkIndex, blobKey, 1024, now).run();

  // Store actual data in R2 so chunk download returns 200
  await r2.put(blobKey, new Uint8Array([0xDE, 0xAD, 0xBE, 0xEF]));

  return blobKey;
}

describe('GET /inboxes/:inbox_id/videos/:video_id/chunks/:chunk_index -- Bearer auth', () => {
  it('chunk download with valid access_secret bearer returns 200 + binary data', async () => {
    const owner = await seedUser(db);
    const { inboxId, accessSecret } = await seedClaimedInbox();
    const { videoId } = await seedVideo(db, owner.id);
    await seedVideoInbox(videoId, inboxId, 'wrapped-key-chunk-test');
    await seedChunk(videoId, 0);

    const bearerToken = base64urlEncode(accessSecret);

    const res = await appFetch(env, `/inboxes/${inboxId}/videos/${videoId}/chunks/0`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${bearerToken}`,
        'CF-Connecting-IP': uniqueIp(),
      },
    });

    expect(res.status).toBe(200);
    const body = await res.arrayBuffer();
    expect(new Uint8Array(body)).toEqual(new Uint8Array([0xDE, 0xAD, 0xBE, 0xEF]));
  });

  it('chunk download without bearer or JWT returns 401', async () => {
    const owner = await seedUser(db);
    const { inboxId } = await seedClaimedInbox();
    const { videoId } = await seedVideo(db, owner.id);
    await seedVideoInbox(videoId, inboxId, 'wrapped-key-no-auth');
    await seedChunk(videoId, 0);

    const res = await appFetch(env, `/inboxes/${inboxId}/videos/${videoId}/chunks/0`, {
      method: 'GET',
      headers: {
        'CF-Connecting-IP': uniqueIp(),
      },
    });

    expect(res.status).toBe(401);
  });

  it('chunk download with wrong access_secret returns 401', async () => {
    const owner = await seedUser(db);
    const { inboxId } = await seedClaimedInbox();
    const { videoId } = await seedVideo(db, owner.id);
    await seedVideoInbox(videoId, inboxId, 'wrapped-key-wrong-secret');
    await seedChunk(videoId, 0);

    const wrongToken = base64urlEncode('wrong-secret-not-matching');

    const res = await appFetch(env, `/inboxes/${inboxId}/videos/${videoId}/chunks/0`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${wrongToken}`,
        'CF-Connecting-IP': uniqueIp(),
      },
    });

    expect(res.status).toBe(401);
  });

  it('chunk download with valid JWT (inbox claimer) returns 200', async () => {
    const owner = await seedUser(db);
    const claimer = await seedUser(db);
    const { inboxId } = await seedClaimedInbox();
    const { videoId } = await seedVideo(db, owner.id);
    await seedVideoInbox(videoId, inboxId, 'wrapped-key-jwt-test');
    await seedChunk(videoId, 0);

    // Create a share_token record for the claimer
    const shareTokenId = crypto.randomUUID();
    const now = Date.now();
    await db.prepare(`
      INSERT INTO share_tokens (id, inbox_id, recipient_email_hash, claimed_by_user_id, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(shareTokenId, inboxId, 'fake-email-hash', claimer.id, now).run();

    const res = await authFetch(env, `/inboxes/${inboxId}/videos/${videoId}/chunks/0`, claimer.token, {
      method: 'GET',
      headers: {
        'CF-Connecting-IP': uniqueIp(),
      },
    });

    expect(res.status).toBe(200);
    const body = await res.arrayBuffer();
    expect(new Uint8Array(body)).toEqual(new Uint8Array([0xDE, 0xAD, 0xBE, 0xEF]));
  });
});

describe('GET /inboxes/:inbox_id/videos/:video_id/chunks -- Chunk list bearer auth', () => {
  it('chunk list with valid access_secret bearer returns 200', async () => {
    const owner = await seedUser(db);
    const { inboxId, accessSecret } = await seedClaimedInbox();
    const { videoId } = await seedVideo(db, owner.id);
    await seedVideoInbox(videoId, inboxId, 'wrapped-key-list-test');
    await seedChunk(videoId, 0);

    const bearerToken = base64urlEncode(accessSecret);

    const res = await appFetch(env, `/inboxes/${inboxId}/videos/${videoId}/chunks`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${bearerToken}`,
        'CF-Connecting-IP': uniqueIp(),
      },
    });

    expect(res.status).toBe(200);
    const body = await res.json() as { chunks: Array<{ chunk_index: number }> };
    expect(body.chunks).toHaveLength(1);
    expect(body.chunks[0].chunk_index).toBe(0);
  });

  it('chunk list without bearer or JWT returns 401', async () => {
    const owner = await seedUser(db);
    const { inboxId } = await seedClaimedInbox();
    const { videoId } = await seedVideo(db, owner.id);
    await seedVideoInbox(videoId, inboxId, 'wrapped-key-list-no-auth');
    await seedChunk(videoId, 0);

    const res = await appFetch(env, `/inboxes/${inboxId}/videos/${videoId}/chunks`, {
      method: 'GET',
      headers: {
        'CF-Connecting-IP': uniqueIp(),
      },
    });

    expect(res.status).toBe(401);
  });

  it('chunk list with wrong access_secret returns 401', async () => {
    const owner = await seedUser(db);
    const { inboxId } = await seedClaimedInbox();
    const { videoId } = await seedVideo(db, owner.id);
    await seedVideoInbox(videoId, inboxId, 'wrapped-key-list-wrong');
    await seedChunk(videoId, 0);

    const wrongToken = base64urlEncode('wrong-secret-list-test');

    const res = await appFetch(env, `/inboxes/${inboxId}/videos/${videoId}/chunks`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${wrongToken}`,
        'CF-Connecting-IP': uniqueIp(),
      },
    });

    expect(res.status).toBe(401);
  });
});

// ============================================================================
// SECTION 4: POST /videos -- Accept wrapped_video_key (D28)
// ============================================================================

describe('POST /videos -- wrapped_video_key (D28)', () => {
  it('10. POST /videos with wrapped_video_key stores in videos.wrapped_video_key', async () => {
    const { publicKeyBase64, keypair } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });

    const requestBody = JSON.stringify({
      wrapped_video_key: 'encrypted-video-key-base64',
    });
    const signature = await signRequestBody(requestBody, keypair.privateKey);

    const res = await authFetch(env, '/videos', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Signature': signature,
      },
      body: requestBody,
    });

    expect(res.status).toBe(201);
    const body = await res.json() as { video_id: string };
    expect(body.video_id).toBeDefined();

    // Verify stored in DB
    const row = await db
      .prepare('SELECT wrapped_video_key FROM videos WHERE id = ?')
      .bind(body.video_id)
      .first<{ wrapped_video_key: string | null }>();

    expect(row).not.toBeNull();
    expect(row!.wrapped_video_key).toBe('encrypted-video-key-base64');
  });

  it('POST /videos without wrapped_video_key still works (null)', async () => {
    const { publicKeyBase64, keypair } = await generateEd25519Keypair();
    const user = await seedUser(db, { signingPublicKey: publicKeyBase64 });

    const requestBody = JSON.stringify({});
    const signature = await signRequestBody(requestBody, keypair.privateKey);

    const res = await authFetch(env, '/videos', user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Signature': signature,
      },
      body: requestBody,
    });

    expect(res.status).toBe(201);
    const body = await res.json() as { video_id: string };

    const row = await db
      .prepare('SELECT wrapped_video_key FROM videos WHERE id = ?')
      .bind(body.video_id)
      .first<{ wrapped_video_key: string | null }>();

    expect(row).not.toBeNull();
    expect(row!.wrapped_video_key).toBeNull();
  });
});
