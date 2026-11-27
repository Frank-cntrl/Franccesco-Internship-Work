/**
 * Share-Inboxes PIN Session Tests -- Task 1.3 (D20 door 2)
 *
 * REAL HTTP tests through the production Hono app with Miniflare D1 + R2.
 * Verifies that POST /videos/:videoId/share-inboxes requires a valid
 * PIN session (X-Pin-Session-Token header) per the D20 area-gate model.
 *
 * Coverage:
 *   1. Without PIN session token -> 403 "PIN session required"
 *   2. With valid PIN session token -> 201 (success)
 *
 * Invariant tags: D20, D26
 *
 * PRIVACY: No real email addresses, PII, or credentials. Opaque IDs only.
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
  authFetch,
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
// 1. Without PIN session token -> 403
// ============================================================================

describe('POST /videos/:videoId/share-inboxes -- PIN session gate (D20)', () => {
  it('1. without X-Pin-Session-Token -> 403 "PIN session required"', async () => {
    const user = await seedUser(db);
    const { videoId } = await seedVideo(db, user.id);
    const inbox = await seedInbox(db);

    const body = JSON.stringify({
      shares: [
        {
          inbox_id: inbox.id,
          wrapped_key: 'test-wrapped-contact-key',
        },
      ],
    });

    const res = await authFetch(env, `/videos/${videoId}/share-inboxes`, user.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });

    expect(res.status).toBe(403);
    const json = await res.json() as Record<string, unknown>;
    expect(json.error).toBe('PIN session required');
  });

  // ============================================================================
  // 2. With valid PIN session token -> 201 (success)
  // ============================================================================

  it('2. with valid X-Pin-Session-Token -> 201 (success)', async () => {
    const user = await seedUser(db);
    const pinToken = await seedPinSession(db, user.id);
    const { videoId } = await seedVideo(db, user.id);
    const inbox = await seedInbox(db);

    const body = JSON.stringify({
      shares: [
        {
          inbox_id: inbox.id,
          wrapped_key: 'test-wrapped-contact-key',
        },
      ],
    });

    const res = await authFetch(env, `/videos/${videoId}/share-inboxes`, user.token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pin-Session-Token': pinToken,
      },
      body,
    });

    expect(res.status).toBe(201);
    const json = await res.json() as Record<string, unknown>;
    expect(json.video_id).toBe(videoId);
    expect(json.shared_count).toBe(1);
  });
});
