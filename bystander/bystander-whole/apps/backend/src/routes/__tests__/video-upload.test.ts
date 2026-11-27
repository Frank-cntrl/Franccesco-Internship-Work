/**
 * Test: Video Registration (POST /videos) and Completion (POST /videos/:id/complete)
 *
 * Tests the offline-first pipeline backend changes:
 * 1.1: POST /videos accepts optional wrapped_video_key at registration
 * 1.2: POST /videos/:id/complete narrowed to verification only (total_chunks)
 *
 * wrapped_video_key moves from completion to registration, enabling contacts
 * to decrypt chunks as they arrive (before video completion).
 */

import { beforeEach, describe, expect, it } from 'vitest';
import app from '../../index';
import { generateAccessToken } from '../../services/auth';
import type { Env } from '../../types/env';

// ============================================================================
// TEST FIXTURES
// ============================================================================

const TEST_DATA = {
  user: {
    id: 'user-upload-1111-1111-4111-a111-111111111111',
    email: 'uploader@example.com',
    signing_public_key: null as string | null,
  },
  jwtSecret: 'test-jwt-secret-for-video-upload-testing-minimum-32-chars',
  wrappedLibraryKey: 'dGVzdC13cmFwcGVkLWxpYnJhcnkta2V5LWJhc2U2NA==', // base64 test value
  /** Ed25519 keypair — populated in beforeEach via initTestKeypair(). */
  keypair: null as CryptoKeyPair | null,
};

/**
 * Generate an Ed25519 keypair and set TEST_DATA fields.
 * Must be called in beforeEach so each test gets a fresh state.
 */
async function initTestKeypair(): Promise<void> {
  const keypair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  const publicKeyRaw = await crypto.subtle.exportKey('raw', keypair.publicKey);
  TEST_DATA.user.signing_public_key = btoa(String.fromCharCode(...new Uint8Array(publicKeyRaw)));
  TEST_DATA.keypair = keypair;
}

// ============================================================================
// IN-MEMORY D1 MOCK
// ============================================================================

interface VideoRow {
  id: string;
  user_id: string;
  status: string;
  created_at: number;
  completed_at: number | null;
  client_id: string | null;
  total_chunks: number | null;
  wrapped_video_key: string | null;
  encrypted_metadata: string | null;
}

interface ChunkRow {
  id: string;
  video_id: string;
  chunk_index: number;
  blob_key: string;
  size_bytes: number;
  uploaded_at: number;
}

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

function createInMemoryD1() {
  const videos = new Map<string, VideoRow>();
  const chunks = new Map<string, ChunkRow>();
  const users = new Map<string, typeof TEST_DATA.user>([
    [TEST_DATA.user.id, { ...TEST_DATA.user }],
  ]);

  return {
    _videos: videos,
    _chunks: chunks,
    prepare: (sql: string) => {
      let boundParams: unknown[] = [];

      const statement: D1Statement = {
        bind: (...params: unknown[]) => {
          boundParams = params;
          return statement;
        },
        first: async <T>() => {
          // Handle PIN deferral check (requirePinSession middleware)
          // Match: SELECT pin_hash FROM users (does NOT include signing_public_key)
          if (sql.includes('FROM users') && sql.includes('pin_hash') && !sql.includes('signing_public_key')) {
            const userId = boundParams[0] as string;
            const user = users.get(userId);
            if (user) {
              return { pin_hash: null } as T; // No PIN configured — deferral passthrough
            }
            return null;
          }

          // Handle user lookup (signing_public_key for device signature middleware)
          if (sql.includes('FROM users') && sql.includes('signing_public_key') && !sql.includes('pin_hash')) {
            const userId = boundParams[0] as string;
            const user = users.get(userId);
            if (user) {
              return { signing_public_key: user.signing_public_key } as T;
            }
            return null;
          }

          // Handle video ownership check — must come before generic FROM videos
          // Matches: SELECT id FROM videos WHERE id = ? AND user_id = ?
          if (sql.includes('FROM videos') && sql.includes('WHERE id') && sql.includes('user_id')) {
            const videoId = boundParams[0] as string;
            const userId = boundParams[1] as string;
            const video = videos.get(videoId);
            if (video && video.user_id === userId) {
              return video as T;
            }
            return null;
          }

          // Handle chunk count for completeVideo
          if (sql.includes('COUNT(*)') && sql.includes('FROM chunks')) {
            const videoId = boundParams[0] as string;
            const count = Array.from(chunks.values()).filter(
              (c) => c.video_id === videoId
            ).length;
            return { count } as T;
          }

          return null;
        },
        all: async <T>() => {
          // Handle video list with COALESCE
          if (sql.includes('FROM videos') && sql.includes('COALESCE')) {
            const userId = boundParams[0] as string;
            const userVideos = Array.from(videos.values())
              .filter((v) => v.user_id === userId)
              .map((v) => {
                let actualChunkCount = v.total_chunks;
                if (actualChunkCount === null) {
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
                  completed_at: v.completed_at,
                  wrapped_video_key: v.wrapped_video_key,
                };
              })
              .sort((a, b) => b.created_at - a.created_at);

            return { results: userVideos as T[], success: true };
          }

          return { results: [] as T[], success: true };
        },
        run: async () => {
          // Handle INSERT INTO videos
          if (sql.includes('INSERT INTO videos')) {
            const id = boundParams[0] as string;
            const userId = boundParams[1] as string;
            const status = boundParams[2] as string;
            const createdAt = boundParams[3] as number;
            const clientId = boundParams[4] as string | null;
            // wrapped_video_key is the 6th param if present in the INSERT
            const wrappedLibraryKey = boundParams.length > 5 ? boundParams[5] as string | null : null;

            videos.set(id, {
              id,
              user_id: userId,
              status,
              created_at: createdAt,
              completed_at: null,
              client_id: clientId,
              total_chunks: null,
              wrapped_video_key: wrappedLibraryKey,
              encrypted_metadata: null,
            });
          }

          // Handle UPDATE videos SET status = 'complete'
          if (sql.includes('UPDATE videos') && sql.includes("status = 'complete'")) {
            const videoId = boundParams[boundParams.length - 1] as string;
            const video = videos.get(videoId);
            if (video) {
              video.status = 'complete';
              video.total_chunks = boundParams[0] as number;
              video.completed_at = boundParams[1] as number;
              // wrapped_video_key is set at create time, not at complete time
            }
          }

          // Handle UPDATE videos SET status = 'uploading'
          if (sql.includes("status = 'uploading'")) {
            const videoId = boundParams[0] as string;
            const video = videos.get(videoId);
            if (video) {
              video.status = 'uploading';
            }
          }

          return { success: true };
        },
      };

      return statement;
    },
  };
}

// ============================================================================
// HELPER: Create mock env and make authenticated requests
// ============================================================================

function createMockEnv(d1Mock: ReturnType<typeof createInMemoryD1>) {
  return {
    WITNESS_DB: d1Mock,
    JWT_SECRET: TEST_DATA.jwtSecret,
    CHUNKS_BUCKET: {
      put: async () => {},
      get: async () => null,
      delete: async () => {},
    },
    ANALYTICS: {
      writeDataPoint: () => {},
    },
  } as unknown as Env;
}

async function authRequest(
  method: string,
  path: string,
  env: Env,
  authToken: string,
  body?: Record<string, unknown>
) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${authToken}`,
  };

  const bodyString = body !== undefined ? JSON.stringify(body) : undefined;

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  // Sign the request body for device signature middleware
  if (TEST_DATA.keypair) {
    const bodyBytes = new TextEncoder().encode(bodyString ?? '');
    const hashBuffer = await crypto.subtle.digest('SHA-256', bodyBytes);
    const sigBuffer = await crypto.subtle.sign('Ed25519', TEST_DATA.keypair.privateKey, hashBuffer);
    headers['X-Device-Signature'] = btoa(String.fromCharCode(...new Uint8Array(sigBuffer)));
  }

  const req = new Request(`http://localhost${path}`, {
    method,
    headers,
    body: bodyString,
  });

  return app.fetch(req, env);
}

// ============================================================================
// SECTION 1.1 TESTS: POST /videos accepts wrapped_video_key
// ============================================================================

describe('POST /videos — video registration', () => {
  let d1Mock: ReturnType<typeof createInMemoryD1>;
  let env: Env;
  let authToken: string;

  beforeEach(async () => {
    await initTestKeypair();
    d1Mock = createInMemoryD1();
    env = createMockEnv(d1Mock);
    const tokenResult = await generateAccessToken(TEST_DATA.user.id, TEST_DATA.jwtSecret);
    authToken = tokenResult.token;
  });

  it('accepts client_id and wrapped_video_key, returns 201 with key stored', async () => {
    const response = await authRequest('POST', '/videos', env, authToken, {
      client_id: '20260212-120000-abcd-m0500',
      wrapped_video_key: TEST_DATA.wrappedLibraryKey,
    });

    expect(response.status).toBe(201);
    const json = await response.json() as { video_id: string; client_id: string };
    expect(json.video_id).toBeDefined();
    expect(json.client_id).toBe('20260212-120000-abcd-m0500');

    // Verify key was stored in DB
    const storedVideo = d1Mock._videos.get(json.video_id);
    expect(storedVideo).toBeDefined();
    expect(storedVideo!.wrapped_video_key).toBe(TEST_DATA.wrappedLibraryKey);
  });

  it('accepts client_id only (no wrapped_video_key), returns 201 with key NULL', async () => {
    const response = await authRequest('POST', '/videos', env, authToken, {
      client_id: '20260212-130000-efgh-m0500',
    });

    expect(response.status).toBe(201);
    const json = await response.json() as { video_id: string };

    const storedVideo = d1Mock._videos.get(json.video_id);
    expect(storedVideo).toBeDefined();
    expect(storedVideo!.wrapped_video_key).toBeNull();
    expect(storedVideo!.client_id).toBe('20260212-130000-efgh-m0500');
  });

  it('accepts no body, returns 201 with both fields NULL', async () => {
    const response = await authRequest('POST', '/videos', env, authToken);

    expect(response.status).toBe(201);
    const json = await response.json() as { video_id: string };

    const storedVideo = d1Mock._videos.get(json.video_id);
    expect(storedVideo).toBeDefined();
    expect(storedVideo!.client_id).toBeNull();
    expect(storedVideo!.wrapped_video_key).toBeNull();
  });

  it('GET /videos returns wrapped_video_key after registration with key', async () => {
    // Register video with wrapped_video_key
    const createResponse = await authRequest('POST', '/videos', env, authToken, {
      client_id: '20260212-140000-ijkl-m0500',
      wrapped_video_key: TEST_DATA.wrappedLibraryKey,
    });
    expect(createResponse.status).toBe(201);

    // List videos
    const listResponse = await authRequest('GET', '/videos', env, authToken);
    expect(listResponse.status).toBe(200);

    const listJson = await listResponse.json() as {
      videos: Array<{
        wrapped_video_key: string | null;
      }>;
    };
    expect(listJson.videos.length).toBe(1);

    // API returns wrapped_video_key in response
    expect(listJson.videos[0].wrapped_video_key).toBe(TEST_DATA.wrappedLibraryKey);
    // Old internal column name should not leak to API
    expect((listJson.videos[0] as Record<string, unknown>).wrapped_library_key).toBeUndefined();
  });
});

// ============================================================================
// SECTION 1.2 TESTS: POST /videos/:id/complete narrowed to verification
// ============================================================================

describe('POST /videos/:id/complete — narrowed to verification', () => {
  let d1Mock: ReturnType<typeof createInMemoryD1>;
  let env: Env;
  let authToken: string;
  let videoId: string;

  beforeEach(async () => {
    await initTestKeypair();
    d1Mock = createInMemoryD1();
    env = createMockEnv(d1Mock);
    const tokenResult = await generateAccessToken(TEST_DATA.user.id, TEST_DATA.jwtSecret);
    authToken = tokenResult.token;

    // Create a video first (with wrapped_video_key at registration)
    const createResponse = await authRequest('POST', '/videos', env, authToken, {
      client_id: '20260212-150000-mnop-m0500',
      wrapped_video_key: TEST_DATA.wrappedLibraryKey,
    });
    const json = await createResponse.json() as { video_id: string };
    videoId = json.video_id;
  });

  it('completes with just total_chunks, returns 200', async () => {
    const response = await authRequest('POST', `/videos/${videoId}/complete`, env, authToken, {
      total_chunks: 5,
    });

    expect(response.status).toBe(200);
    const json = await response.json() as { video_id: string; status: string; total_chunks: number };
    expect(json.status).toBe('complete');
    expect(json.total_chunks).toBe(5);

    // Verify DB state
    const storedVideo = d1Mock._videos.get(videoId);
    expect(storedVideo).toBeDefined();
    expect(storedVideo!.status).toBe('complete');
    expect(storedVideo!.total_chunks).toBe(5);
    expect(storedVideo!.completed_at).not.toBeNull();
  });

  it('ignores extra wrapped_video_key in body — does NOT overwrite registration value', async () => {
    const response = await authRequest('POST', `/videos/${videoId}/complete`, env, authToken, {
      total_chunks: 5,
      wrapped_video_key: 'SHOULD-NOT-OVERWRITE',
    });

    expect(response.status).toBe(200);

    // The wrapped_video_key from registration should be preserved
    const storedVideo = d1Mock._videos.get(videoId);
    expect(storedVideo).toBeDefined();
    expect(storedVideo!.wrapped_video_key).toBe(TEST_DATA.wrappedLibraryKey);
  });

  it('video registered with key, then completed — GET returns key from registration', async () => {
    // Complete the video
    await authRequest('POST', `/videos/${videoId}/complete`, env, authToken, {
      total_chunks: 3,
    });

    // GET /videos should return the key that was set at registration
    const listResponse = await authRequest('GET', '/videos', env, authToken);
    const listJson = await listResponse.json() as {
      videos: Array<{ wrapped_video_key: string | null }>;
    };

    expect(listJson.videos.length).toBe(1);
    expect(listJson.videos[0].wrapped_video_key).toBe(TEST_DATA.wrappedLibraryKey);
  });

  it('completes with no body — total_chunks derived from chunks count', async () => {
    // Add some chunks to the mock
    for (let i = 0; i < 3; i++) {
      d1Mock._chunks.set(`${videoId}-${i}`, {
        id: `chunk-${i}`,
        video_id: videoId,
        chunk_index: i,
        blob_key: `${videoId}/chunk_${i.toString().padStart(5, '0')}.enc`,
        size_bytes: 1000,
        uploaded_at: Date.now(),
      });
    }

    const response = await authRequest('POST', `/videos/${videoId}/complete`, env, authToken);

    expect(response.status).toBe(200);
    const json = await response.json() as { total_chunks: number };
    expect(json.total_chunks).toBe(3);
  });

  it('legacy video without key at registration — completeVideo still succeeds', async () => {
    // Create a legacy video WITHOUT wrapped_video_key
    const legacyResponse = await authRequest('POST', '/videos', env, authToken, {
      client_id: '20260212-160000-qrst-m0500',
    });
    const legacyJson = await legacyResponse.json() as { video_id: string };
    const legacyVideoId = legacyJson.video_id;

    // Complete it
    const completeResponse = await authRequest(
      'POST',
      `/videos/${legacyVideoId}/complete`,
      env,
      authToken,
      { total_chunks: 2 }
    );

    expect(completeResponse.status).toBe(200);

    const storedVideo = d1Mock._videos.get(legacyVideoId);
    expect(storedVideo!.status).toBe('complete');
    expect(storedVideo!.wrapped_video_key).toBeNull();
  });
});
