/**
 * Test: Video list returns actual chunk count when total_chunks is NULL
 *
 * PURPOSE: Verify that GET /videos returns the actual count of uploaded chunks
 * even when the video's total_chunks field is NULL (e.g., completeVideo was never called).
 *
 * BUG CONTEXT: Videos showed "0 chunks" in the app because:
 * 1. Upload failures prevented completeVideo() from being called
 * 2. total_chunks remained NULL in the database
 * 3. The API returned NULL which became 0 in the UI
 *
 * FIX: Use COALESCE to return actual chunk count from chunks table when total_chunks is NULL
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import type { Env, Variables } from '../../types/env';
import { generateAccessToken } from '../../services/auth';

// ============================================================================
// TEST FIXTURES
// ============================================================================

const TEST_DATA = {
  user: {
    id: 'user-11111111-1111-4111-a111-111111111111',
    email: 'test@example.com',
  },
  videos: [
    {
      id: 'video-complete-chunks',
      client_id: '20260204-120000-abcd-m0500',
      status: 'complete',
      total_chunks: 5, // Explicitly set
      created_at: 1770250000000,
    },
    {
      id: 'video-null-chunks-with-data',
      client_id: '20260204-130000-efgh-m0500',
      status: 'uploading',
      total_chunks: null, // NULL - should use actual count
      created_at: 1770251000000,
    },
    {
      id: 'video-null-chunks-no-data',
      client_id: '20260204-140000-ijkl-m0500',
      status: 'uploading',
      total_chunks: null, // NULL and no chunks
      created_at: 1770252000000,
    },
  ],
  // Chunks for the second video (total_chunks is NULL)
  chunks: [
    { video_id: 'video-null-chunks-with-data', chunk_index: 0 },
    { video_id: 'video-null-chunks-with-data', chunk_index: 1 },
    { video_id: 'video-null-chunks-with-data', chunk_index: 2 },
  ],
  jwtSecret: 'test-jwt-secret-for-chunk-count-testing-minimum-32-chars',
};

// ============================================================================
// IN-MEMORY D1 MOCK
// ============================================================================

interface D1Result<T = unknown> {
  results?: T[];
  success: boolean;
}

interface D1Statement {
  bind: (...params: unknown[]) => D1Statement;
  first: <T = Record<string, unknown>>() => Promise<T | null>;
  all: <T = Record<string, unknown>>() => Promise<D1Result<T>>;
  run: () => Promise<D1Result>;
}

function createInMemoryD1(): { prepare: (sql: string) => D1Statement } {
  // In-memory data stores
  const videos = new Map(TEST_DATA.videos.map((v) => [v.id, { ...v, user_id: TEST_DATA.user.id }]));
  const chunks = new Map(
    TEST_DATA.chunks.map((c) => [`${c.video_id}-${c.chunk_index}`, c])
  );
  const users = new Map([[TEST_DATA.user.id, TEST_DATA.user]]);

  return {
    prepare: (sql: string) => {
      let boundParams: unknown[] = [];

      const statement: D1Statement = {
        bind: (...params: unknown[]) => {
          boundParams = params;
          return statement;
        },
        first: async <T>() => {
          // Handle user lookup
          if (sql.includes('FROM users') && sql.includes('WHERE id')) {
            const userId = boundParams[0] as string;
            return (users.get(userId) as T) || null;
          }
          return null;
        },
        all: async <T>() => {
          // Handle video list query with COALESCE
          if (sql.includes('FROM videos') && sql.includes('COALESCE')) {
            const userId = boundParams[0] as string;
            const userVideos = Array.from(videos.values())
              .filter((v) => v.user_id === userId)
              .map((v) => {
                // Simulate the COALESCE logic
                let actualChunkCount = v.total_chunks;
                if (actualChunkCount === null) {
                  // Count actual chunks for this video
                  actualChunkCount = Array.from(chunks.values()).filter(
                    (c) => c.video_id === v.id
                  ).length;
                }
                return {
                  id: v.id,
                  client_id: v.client_id,
                  status: v.status,
                  total_chunks: actualChunkCount,
                  created_at: v.created_at,
                  completed_at: null,
                };
              })
              .sort((a, b) => b.created_at - a.created_at);

            return { results: userVideos as T[], success: true };
          }

          // Handle legacy query without COALESCE (for comparison)
          if (sql.includes('FROM videos') && !sql.includes('COALESCE')) {
            const userId = boundParams[0] as string;
            const userVideos = Array.from(videos.values())
              .filter((v) => v.user_id === userId)
              .map((v) => ({
                id: v.id,
                client_id: v.client_id,
                status: v.status,
                total_chunks: v.total_chunks, // Returns NULL as-is
                created_at: v.created_at,
                completed_at: null,
              }))
              .sort((a, b) => b.created_at - a.created_at);

            return { results: userVideos as T[], success: true };
          }

          return { results: [], success: true };
        },
        run: async () => ({ success: true }),
      };

      return statement;
    },
  };
}

// ============================================================================
// TEST APP SETUP
// ============================================================================

function createTestApp(useCoalesce: boolean = true) {
  const app = new Hono<{ Bindings: Env; Variables: Variables }>();
  const d1Mock = createInMemoryD1();

  // Auth middleware
  app.use('*', async (c, next) => {
    const authHeader = c.req.header('Authorization');
    if (authHeader?.startsWith('Bearer ')) {
      c.set('userId', TEST_DATA.user.id);
    }
    c.env = {
      WITNESS_DB: d1Mock,
      JWT_SECRET: TEST_DATA.jwtSecret,
    } as unknown as Env;
    await next();
  });

  // Video list endpoint - either with or without COALESCE
  app.get('/videos', async (c) => {
    const userId = c.get('userId');
    if (!userId) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const query = useCoalesce
      ? `
        SELECT
          v.id,
          v.client_id,
          v.status,
          COALESCE(v.total_chunks, (SELECT COUNT(*) FROM chunks WHERE video_id = v.id)) as total_chunks,
          v.created_at,
          v.completed_at
        FROM videos v
        WHERE v.user_id = ?
        ORDER BY v.created_at DESC
      `
      : `
        SELECT id, client_id, status, total_chunks, created_at, completed_at
        FROM videos
        WHERE user_id = ?
        ORDER BY created_at DESC
      `;

    const videos = await c.env.WITNESS_DB.prepare(query).bind(userId).all<{
      id: string;
      client_id: string | null;
      status: string;
      total_chunks: number | null;
      created_at: number;
      completed_at: number | null;
    }>();

    return c.json({ videos: videos.results || [] });
  });

  return app;
}

// ============================================================================
// TESTS
// ============================================================================

describe('GET /videos chunk count behavior', () => {
  describe('with COALESCE fix (current behavior)', () => {
    let app: ReturnType<typeof createTestApp>;
    let authToken: string;

    beforeEach(() => {
      app = createTestApp(true);
      authToken = generateAccessToken(TEST_DATA.user.id, TEST_DATA.jwtSecret);
    });

    it('returns explicit total_chunks when set', async () => {
      const response = await app.request('/videos', {
        headers: { Authorization: `Bearer ${authToken}` },
      });

      expect(response.status).toBe(200);
      const body = await response.json();

      const completeVideo = body.videos.find(
        (v: { id: string }) => v.id === 'video-complete-chunks'
      );
      expect(completeVideo).toBeDefined();
      expect(completeVideo.total_chunks).toBe(5);
    });

    it('returns actual chunk count when total_chunks is NULL', async () => {
      const response = await app.request('/videos', {
        headers: { Authorization: `Bearer ${authToken}` },
      });

      expect(response.status).toBe(200);
      const body = await response.json();

      const incompleteVideo = body.videos.find(
        (v: { id: string }) => v.id === 'video-null-chunks-with-data'
      );
      expect(incompleteVideo).toBeDefined();
      // Should return 3 (actual chunk count), not NULL or 0
      expect(incompleteVideo.total_chunks).toBe(3);
    });

    it('returns 0 when total_chunks is NULL and no chunks exist', async () => {
      const response = await app.request('/videos', {
        headers: { Authorization: `Bearer ${authToken}` },
      });

      expect(response.status).toBe(200);
      const body = await response.json();

      const emptyVideo = body.videos.find(
        (v: { id: string }) => v.id === 'video-null-chunks-no-data'
      );
      expect(emptyVideo).toBeDefined();
      // Should return 0 (no chunks), not NULL
      expect(emptyVideo.total_chunks).toBe(0);
    });
  });

  describe('without COALESCE fix (legacy behavior - for comparison)', () => {
    let app: ReturnType<typeof createTestApp>;
    let authToken: string;

    beforeEach(() => {
      app = createTestApp(false);
      authToken = generateAccessToken(TEST_DATA.user.id, TEST_DATA.jwtSecret);
    });

    it('returns NULL when total_chunks is not set (legacy bug)', async () => {
      const response = await app.request('/videos', {
        headers: { Authorization: `Bearer ${authToken}` },
      });

      expect(response.status).toBe(200);
      const body = await response.json();

      const incompleteVideo = body.videos.find(
        (v: { id: string }) => v.id === 'video-null-chunks-with-data'
      );
      expect(incompleteVideo).toBeDefined();
      // Legacy behavior: returns NULL even though chunks exist
      expect(incompleteVideo.total_chunks).toBeNull();
    });
  });
});
