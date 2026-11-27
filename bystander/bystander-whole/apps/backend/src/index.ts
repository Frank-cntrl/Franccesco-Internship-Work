/**
 * Witness Backend Worker
 *
 * Main entry point for the Cloudflare Worker.
 * Handles authentication, video chunk uploads, and video management.
 */

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { authRoutes } from './routes/auth';
import { inboxRoutes } from './routes/inbox';
import { waitlistRoutes } from './routes/waitlist';
import { recoveryRoutes, usersRoutes } from './routes/recovery';
import { authMiddleware } from './middleware/auth';
import { requirePinSession } from './middleware/pin';
import { requireDeviceSignature } from './middleware/deviceKey';
import { securityHeaders } from './middleware/securityHeaders';
import { isValidBase64, verifySignature } from './services/signature';
import { isProduction, isExplicitlyNonProduction } from './config/environment';
import {
  checkHealth,
  events,
  getLogger,
  getMetrics,
  observabilityMiddleware,
  timeOperation,
} from './observability';
import type { Env, Variables } from './types/env';

// Initialize Hono app with proper typing
const app = new Hono<{ Bindings: Env; Variables: Variables }>();

// Observability middleware (must be first)
app.use('*', observabilityMiddleware());

// Security headers middleware (applies to all responses)
app.use('*', securityHeaders());

// CORS middleware
app.use('*', cors({
  origin: [
    'https://witness.video',
    'https://www.witness.video',
    'https://view.witness.video',
    'https://witness-8nz.pages.dev',  // Keep for backwards compatibility during transition
    'http://localhost:3000',
    'http://localhost:8787',
    'http://localhost:5500',  // Live Server
    'http://127.0.0.1:5500',  // Live Server
  ],
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization', 'X-Client-Upload-Started', 'X-Chunk-Hash', 'X-Chunk-Signature', 'X-Request-ID', 'X-Device-Signature', 'X-Temp-Token', 'X-Pin-Session-Token'],
  exposeHeaders: ['X-Chunk-Nonce', 'X-Chunk-Hash', 'X-Chunk-Index', 'X-Request-ID', 'X-Response-Time'],
}));

// Health check (public) - with comprehensive status
app.get('/health', async (c) => {
  const healthStatus = await checkHealth(c);
  const statusCode = healthStatus.status === 'unhealthy' ? 503 : 200;

  return c.json({
    status: healthStatus.status,
    timestamp: Date.now(),
    service: 'witness-backend',
    checks: healthStatus.checks,
  }, statusCode);
});

// Auth routes (public)
app.route('/auth', authRoutes);

// Inbox routes (anonymous inbox system for trusted contacts)
app.route('/inboxes', inboxRoutes);

// Waitlist routes (public, for marketing site)
app.route('/waitlist', waitlistRoutes);

// Recovery blob routes (G2 protected — device sig or temp token)
app.route('/recovery', recoveryRoutes);

// User routes (device key registration, G2 protected)
app.route('/users', usersRoutes);

// ============================================
// POST /video_inbox — Upload per-contact wrapped video key (Task 4.1b)
// ============================================

/**
 * POST /video_inbox
 * Sharer uploads per-contact X25519-wrapped video key.
 *
 * Requires: authMiddleware (JWT) + requirePinSession (D20 door 2)
 *
 * Request body: { inbox_id, video_id, contact_wrapped_key }
 * Response: 201 on create, 200 on upsert (same inbox_id + video_id pair)
 *
 * UPSERT behavior: upload pipeline retries aggressively, so re-uploading
 * the same (inbox_id, video_id) pair updates the wrapped key.
 */
app.post('/video_inbox', authMiddleware, requirePinSession, async (c) => {
  const logger = getLogger(c);
  const userId = c.get('userId');

  let body: Record<string, unknown>;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { inbox_id, video_id, contact_wrapped_key } = body;

  // Validate required fields
  if (!inbox_id || typeof inbox_id !== 'string') {
    return c.json({ error: 'inbox_id is required' }, 400);
  }
  if (!video_id || typeof video_id !== 'string') {
    return c.json({ error: 'video_id is required' }, 400);
  }
  if (!contact_wrapped_key || typeof contact_wrapped_key !== 'string') {
    return c.json({ error: 'contact_wrapped_key is required' }, 400);
  }

  // Verify video belongs to user (prevents writing wrapped keys to other users' videos)
  const videoRecord = await c.env.WITNESS_DB
    .prepare('SELECT id FROM videos WHERE id = ? AND user_id = ?')
    .bind(video_id as string, userId)
    .first();

  if (!videoRecord) {
    return c.json({ error: 'Video not found' }, 404);
  }

  // Verify inbox exists
  const inboxRecord = await c.env.WITNESS_DB
    .prepare('SELECT id FROM inboxes WHERE id = ?')
    .bind(inbox_id as string)
    .first();

  if (!inboxRecord) {
    return c.json({ error: 'Inbox not found' }, 404);
  }

  // Check if record already exists (for upsert status code)
  const existing = await c.env.WITNESS_DB
    .prepare('SELECT id FROM video_inbox WHERE video_id = ? AND inbox_id = ?')
    .bind(video_id as string, inbox_id as string)
    .first();

  const now = Date.now();
  const linkId = crypto.randomUUID();

  // UPSERT: insert or update on conflict
  const result = await c.env.WITNESS_DB
    .prepare(`
      INSERT INTO video_inbox (id, video_id, inbox_id, contact_wrapped_key, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (video_id, inbox_id) DO UPDATE SET
        contact_wrapped_key = excluded.contact_wrapped_key
    `)
    .bind(linkId, video_id as string, inbox_id as string, contact_wrapped_key as string, now)
    .run();

  if (!result.success) {
    logger.error('video_inbox.write_failed', new Error('UPSERT failed'), { userId, operation: 'video_inbox_upload' });
    return c.json({ error: 'Internal server error' }, 500);
  }

  const statusCode = existing ? 200 : 201;
  logger.info('video_inbox.uploaded', { userId, inbox_id, video_id });

  return c.json({ success: true }, statusCode);
});

// ============================================
// Protected routes (require authentication)
// ============================================

// Create a new video session
app.post('/videos', authMiddleware, requireDeviceSignature, async (c) => {
  const logger = getLogger(c);
  const metrics = getMetrics(c);
  const userId = c.get('userId');
  const videoId = crypto.randomUUID();
  const now = Date.now();

  // Get optional fields from request body
  let clientId: string | null = null;
  let wrappedVideoKey: string | null = null;
  try {
    const body = await c.req.json<{ client_id?: string; wrapped_video_key?: string }>();
    clientId = body.client_id || null;
    wrappedVideoKey = body.wrapped_video_key || null;
  } catch (err) {
    // If client sent Content-Type: application/json, they intended a body —
    // treat parse failure as 400 to prevent silent wrapped_video_key loss.
    const contentType = c.req.header('content-type');
    if (contentType?.includes('application/json')) {
      logger.warn('videos.create_body_parse_failed', { userId, error: String(err) });
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    // No body at all (no Content-Type header) — optional fields remain null
  }

  logger.setContext({ userId, videoId });

  const { durationMs } = await timeOperation('db.insert_video', metrics, logger, async () => {
    await c.env.WITNESS_DB
      .prepare(`
        INSERT INTO videos (id, user_id, status, created_at, client_id, wrapped_video_key)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .bind(videoId, userId, 'recording', now, clientId, wrappedVideoKey)
      .run();
  });

  events.videoCreate(logger, videoId, userId);
  events.dbQuery(logger, metrics, 'INSERT', 'videos', durationMs);

  return c.json({
    video_id: videoId,
    client_id: clientId,
    upload_url_template: `/videos/${videoId}/chunks/{chunk_index}`,
  }, 201);
});

// Upload a chunk
app.post('/videos/:videoId/chunks/:chunkIndex', authMiddleware, async (c) => {
  const logger = getLogger(c);
  const metrics = getMetrics(c);
  const userId = c.get('userId');
  const { videoId, chunkIndex } = c.req.param();
  const chunkNum = parseInt(chunkIndex, 10);

  logger.setContext({ userId, videoId, chunkIndex: chunkNum });

  if (isNaN(chunkNum) || chunkNum < 0) {
    logger.warn('chunk.invalid_index', { chunkIndex });
    return c.json({ error: 'Invalid chunk index' }, 400);
  }

  // Get signature verification headers
  const chunkHash = c.req.header('X-Chunk-Hash');
  const chunkSignature = c.req.header('X-Chunk-Signature');

  if (!chunkHash || !chunkSignature) {
    logger.warn('chunk.missing_signature');
    metrics.increment('chunk.validation_errors');
    return c.json({ error: 'Missing chunk hash or signature' }, 400);
  }

  // Validate Base64 format
  if (!isValidBase64(chunkHash) || !isValidBase64(chunkSignature)) {
    logger.warn('chunk.invalid_base64');
    metrics.increment('chunk.validation_errors');
    return c.json({ error: 'Invalid Base64 encoding in hash or signature' }, 400);
  }

  // Start upload tracking
  events.chunkUploadStart(logger, metrics, videoId, chunkNum, 0);

  // Verify video belongs to user
  const { result: video, durationMs: videoQueryMs } = await timeOperation(
    'db.select_video',
    metrics,
    logger,
    async () => c.env.WITNESS_DB
      .prepare('SELECT id, status FROM videos WHERE id = ? AND user_id = ?')
      .bind(videoId, userId)
      .first<{ id: string; status: string }>()
  );

  events.dbQuery(logger, metrics, 'SELECT', 'videos', videoQueryMs);

  if (!video) {
    logger.warn('chunk.video_not_found');
    events.chunkUploadFailed(logger, metrics, videoId, chunkNum, 'Video not found');
    return c.json({ error: 'Video not found' }, 404);
  }

  // Get user's signing public key
  const { result: user, durationMs: userQueryMs } = await timeOperation(
    'db.select_user_key',
    metrics,
    logger,
    async () => c.env.WITNESS_DB
      .prepare('SELECT signing_public_key FROM users WHERE id = ?')
      .bind(userId)
      .first<{ signing_public_key: string | null }>()
  );

  events.dbQuery(logger, metrics, 'SELECT', 'users', userQueryMs);

  if (!isExplicitlyNonProduction(c.env)) {
    // Production (or unset ENVIRONMENT — fail-closed): require signing key and verify Ed25519 signature
    if (!user || !user.signing_public_key) {
      logger.warn('chunk.missing_signing_key');
      events.chunkUploadFailed(logger, metrics, videoId, chunkNum, 'Missing signing key');
      return c.json({ error: 'User signing public key not found. Please re-register.' }, 403);
    }

    const { result: signatureValid, durationMs: sigVerifyMs } = await timeOperation(
      'crypto.verify_signature',
      metrics,
      logger,
      async () => verifySignature(chunkHash, chunkSignature, user.signing_public_key!)
    );

    metrics.recordValue('crypto.signature_verify_ms', sigVerifyMs);

    if (!signatureValid) {
      logger.warn('chunk.invalid_signature');
      metrics.increment('chunk.signature_failures');
      events.chunkUploadFailed(logger, metrics, videoId, chunkNum, 'Invalid signature');
      return c.json({ error: 'Invalid chunk signature' }, 403);
    }
  } else {
    // Dev/staging mode (explicitly set): skip signature verification
    // iOS uses P-256 (Secure Enclave) but backend only verifies Ed25519.
    // TODO: Implement multi-algorithm verification (D29)
    logger.info('chunk.signature_skip_dev_mode');
    // Note: signatureVerified metadata below will be 'skipped' in dev/staging mode
  }

  // Get chunk data
  const body = await c.req.arrayBuffer();

  if (body.byteLength === 0) {
    logger.warn('chunk.empty');
    events.chunkUploadFailed(logger, metrics, videoId, chunkNum, 'Empty chunk');
    return c.json({ error: 'Empty chunk' }, 400);
  }

  if (body.byteLength > 100 * 1024 * 1024) { // 100MB limit
    logger.warn('chunk.too_large', { sizeBytes: body.byteLength });
    events.chunkUploadFailed(logger, metrics, videoId, chunkNum, 'Chunk too large');
    return c.json({ error: 'Chunk too large (max 100MB)' }, 413);
  }

  // Store in R2 with verified signature metadata
  const blobKey = `${videoId}/chunk_${chunkNum.toString().padStart(5, '0')}.enc`;
  const serverReceived = Date.now();

  const { durationMs: r2PutMs } = await timeOperation('r2.put', metrics, logger, async () => {
    await c.env.CHUNKS_BUCKET.put(blobKey, body, {
      customMetadata: {
        videoId,
        chunkIndex: chunkNum.toString(),
        uploadedAt: new Date().toISOString(),
        hash: chunkHash,
        signature: chunkSignature,
        signatureVerified: isExplicitlyNonProduction(c.env) ? 'skipped' : 'true',
      },
    });
  });

  events.r2Upload(logger, metrics, blobKey, body.byteLength, r2PutMs);

  const serverStored = Date.now();

  // Record in database (upsert)
  const chunkId = crypto.randomUUID();
  const { durationMs: dbInsertMs } = await timeOperation('db.upsert_chunk', metrics, logger, async () => {
    await c.env.WITNESS_DB
      .prepare(`
        INSERT INTO chunks (id, video_id, chunk_index, blob_key, size_bytes, uploaded_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (video_id, chunk_index) DO UPDATE SET
          blob_key = excluded.blob_key,
          size_bytes = excluded.size_bytes,
          uploaded_at = excluded.uploaded_at
      `)
      .bind(chunkId, videoId, chunkNum, blobKey, body.byteLength, serverStored)
      .run();
  });

  events.dbQuery(logger, metrics, 'UPSERT', 'chunks', dbInsertMs);

  // Update video status if still recording
  if (video.status === 'recording') {
    const statusResult = await c.env.WITNESS_DB
      .prepare("UPDATE videos SET status = 'uploading' WHERE id = ?")
      .bind(videoId)
      .run();

    if (!statusResult.success) {
      logger.error('video.status_update_failed', new Error('UPDATE failed'), { videoId });
    }
  }

  // Get client timing header if present
  const clientUploadStarted = parseInt(c.req.header('X-Client-Upload-Started') || '0', 10);
  const networkLatencyMs = clientUploadStarted > 0 ? serverReceived - clientUploadStarted : null;
  const storageLatencyMs = serverStored - serverReceived;

  events.chunkUploadComplete(logger, metrics, videoId, chunkNum, body.byteLength, storageLatencyMs);

  return c.json({
    chunk_index: chunkNum,
    size_bytes: body.byteLength,
    stored_at: serverStored,
    network_latency_ms: networkLatencyMs,
    storage_latency_ms: storageLatencyMs,
  }, 201);
});

// Mark video as complete
app.post('/videos/:videoId/complete', authMiddleware, requireDeviceSignature, async (c) => {
  const userId = c.get('userId');
  const { videoId } = c.req.param();

  let body: { total_chunks?: number };
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }

  // Verify video belongs to user
  const video = await c.env.WITNESS_DB
    .prepare('SELECT id FROM videos WHERE id = ? AND user_id = ?')
    .bind(videoId, userId)
    .first();

  if (!video) {
    return c.json({ error: 'Video not found' }, 404);
  }

  // Count chunks if total not provided
  let totalChunks = body.total_chunks;
  if (totalChunks === undefined) {
    const countResult = await c.env.WITNESS_DB
      .prepare('SELECT COUNT(*) as count FROM chunks WHERE video_id = ?')
      .bind(videoId)
      .first<{ count: number }>();
    totalChunks = countResult?.count || 0;
  }

  const now = Date.now();

  // Update video status — wrapped_video_key is set at create time, not here.
  const completeResult = await c.env.WITNESS_DB
    .prepare(`
      UPDATE videos
      SET status = 'complete', total_chunks = ?, completed_at = ?
      WHERE id = ?
    `)
    .bind(totalChunks, now, videoId)
    .run();

  if (!completeResult.success) {
    const logger = getLogger(c);
    logger.error('video.completion_update_failed', new Error('UPDATE failed'), { videoId });
    return c.json({ error: 'Internal server error' }, 500);
  }

  return c.json({
    video_id: videoId,
    status: 'complete',
    total_chunks: totalChunks,
  });
});

// List user's videos
app.get('/videos', authMiddleware, requirePinSession, async (c) => {
  const userId = c.get('userId');

  // Use subquery to get actual chunk count if total_chunks is NULL
  // This handles videos where completeVideo() was never called
  const videos = await c.env.WITNESS_DB
    .prepare(`
      SELECT
        v.id,
        v.client_id,
        v.status,
        COALESCE(v.total_chunks, (SELECT COUNT(*) FROM chunks WHERE video_id = v.id)) as total_chunks,
        v.created_at,
        v.completed_at,
        v.wrapped_video_key
      FROM videos v
      WHERE v.user_id = ?
      ORDER BY v.created_at DESC
    `)
    .bind(userId)
    .all<{
      id: string;
      client_id: string | null;
      status: string;
      total_chunks: number | null;
      created_at: number;
      completed_at: number | null;
      wrapped_video_key: string | null;
    }>();

  // Debug logging for e2e verification
  const listLogger = getLogger(c);
  listLogger.debug('videos_list', { userId, count: videos.results?.length || 0 });

  return c.json({
    videos: videos.results || [],
  });
});

// Get video details and chunks
app.get('/videos/:videoId', authMiddleware, requirePinSession, async (c) => {
  const userId = c.get('userId');
  const { videoId } = c.req.param();

  // Check if user owns video
  const video = await c.env.WITNESS_DB
    .prepare(`
      SELECT id, status, total_chunks, created_at, completed_at, user_id
      FROM videos
      WHERE id = ? AND user_id = ?
    `)
    .bind(videoId, userId)
    .first<{
      id: string;
      status: string;
      total_chunks: number | null;
      created_at: number;
      completed_at: number | null;
      user_id: string;
    }>();

  if (!video) {
    return c.json({ error: 'Video not found' }, 404);
  }

  // Get chunks
  const chunks = await c.env.WITNESS_DB
    .prepare(`
      SELECT chunk_index, blob_key, size_bytes, uploaded_at
      FROM chunks
      WHERE video_id = ?
      ORDER BY chunk_index
    `)
    .bind(videoId)
    .all<{
      chunk_index: number;
      blob_key: string;
      size_bytes: number;
      uploaded_at: number;
    }>();

  return c.json({
    video_id: video.id,
    status: video.status,
    total_chunks: video.total_chunks,
    created_at: video.created_at,
    completed_at: video.completed_at,
    is_owner: video.user_id === userId,
    chunks: chunks.results || [],
  });
});

// Download a chunk
app.get('/videos/:videoId/chunks/:chunkIndex', authMiddleware, requirePinSession, async (c) => {
  const userId = c.get('userId');
  const { videoId, chunkIndex } = c.req.param();
  const chunkNum = parseInt(chunkIndex, 10);

  if (isNaN(chunkNum) || chunkNum < 0) {
    return c.json({ error: 'Invalid chunk index' }, 400);
  }

  // Check if user owns video
  const hasAccess = await c.env.WITNESS_DB
    .prepare('SELECT 1 FROM videos WHERE id = ? AND user_id = ?')
    .bind(videoId, userId)
    .first();

  if (!hasAccess) {
    return c.json({ error: 'Access denied' }, 403);
  }

  // Get chunk from R2
  const blobKey = `${videoId}/chunk_${chunkNum.toString().padStart(5, '0')}.enc`;
  const object = await c.env.CHUNKS_BUCKET.get(blobKey);

  if (!object) {
    return c.json({ error: 'Chunk not found' }, 404);
  }

  const headers = new Headers();
  headers.set('Content-Type', 'application/octet-stream');
  headers.set('Content-Length', object.size.toString());

  if (object.customMetadata) {
    if (object.customMetadata.nonce) {
      headers.set('X-Chunk-Nonce', object.customMetadata.nonce);
    }
    if (object.customMetadata.hash) {
      headers.set('X-Chunk-Hash', object.customMetadata.hash);
    }
    headers.set('X-Chunk-Index', chunkNum.toString());
  }

  return new Response(object.body, { headers });
});


// Share video with anonymous inboxes (trusted contacts)
// This is the new privacy-preserving share mechanism
// Request: { shares: [{ inbox_id: string, wrapped_key: string, metadata_blob?: string }] }
app.post('/videos/:videoId/share-inboxes', authMiddleware, requirePinSession, async (c) => {
  const userId = c.get('userId');
  const { videoId } = c.req.param();

  let body: { shares?: { inbox_id: string; wrapped_key: string; metadata_blob?: string }[] };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { shares } = body;

  if (!shares || !Array.isArray(shares) || shares.length === 0) {
    return c.json({ error: 'shares array is required' }, 400);
  }

  // Validate all entries have required fields
  for (const share of shares) {
    if (!share.inbox_id || !share.wrapped_key) {
      return c.json({ error: 'Each share must have inbox_id and wrapped_key' }, 400);
    }
  }

  // Verify video belongs to user
  const video = await c.env.WITNESS_DB
    .prepare('SELECT id FROM videos WHERE id = ? AND user_id = ?')
    .bind(videoId, userId)
    .first();

  if (!video) {
    return c.json({ error: 'Video not found' }, 404);
  }

  const now = Date.now();
  const results: { inbox_id: string; status: string }[] = [];

  // Process each share
  for (const share of shares) {
    try {
      // Check if inbox exists (create if not - contact may not have registered yet)
      const existingInbox = await c.env.WITNESS_DB
        .prepare('SELECT id FROM inboxes WHERE id = ?')
        .bind(share.inbox_id)
        .first();

      if (!existingInbox) {
        // Create inbox on-the-fly (contact hasn't registered yet)
        // revoked_at = NULL means active
        await c.env.WITNESS_DB
          .prepare(`
            INSERT INTO inboxes (id, created_at)
            VALUES (?, ?)
          `)
          .bind(share.inbox_id, now)
          .run();
      }

      // Insert video_inbox record (upsert)
      const linkId = crypto.randomUUID();
      const shareLogger = getLogger(c);

      shareLogger.debug('share_inboxes_metadata', {
        videoId,
        inbox_id: share.inbox_id,
        metadata_blob: share.metadata_blob ? 'present' : 'absent',
      });

      await c.env.WITNESS_DB
        .prepare(`
          INSERT INTO video_inbox (id, video_id, inbox_id, contact_wrapped_key, metadata_blob, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT (video_id, inbox_id) DO UPDATE SET
            contact_wrapped_key = excluded.contact_wrapped_key,
            metadata_blob = excluded.metadata_blob
        `)
        .bind(linkId, videoId, share.inbox_id, share.wrapped_key, share.metadata_blob || null, now)
        .run();

      shareLogger.debug('share_inboxes_stored', { videoId, inbox_id: share.inbox_id });

      results.push({ inbox_id: share.inbox_id, status: 'success' });
    } catch (e) {
      const shareLogger = getLogger(c);
      shareLogger.error('share_inboxes_failed', e as Error, { inbox_id: share.inbox_id });
      results.push({ inbox_id: share.inbox_id, status: 'error' });
    }
  }

  return c.json({
    video_id: videoId,
    shared_count: results.filter(r => r.status === 'success').length,
    results,
  }, 201);
});


// ============================================
// DELETE /videos/:videoId — Three-factor evidence deletion (Task 5.3a, J8)
// ============================================

/**
 * DELETE /videos/:videoId
 * Three-factor gate: auth token (D16) + device key signature (D16) + PIN session (D20/D26).
 *
 * CTO Review F1: requireDeviceSignature is STRICT (device sig only, no temp_token).
 * temp_token cannot satisfy this gate — prevents recovery window from downgrading
 * the three-factor gate to two factors.
 *
 * Under the D20 area-gate model, the user is already inside the PIN-gated
 * video library when they delete. The confirmation dialog is the safety net.
 * If a DV survivor's abuser finds the app, the library entry PIN gate prevents
 * even viewing evidence, let alone deleting it.
 *
 * CTO Review F6: Deletion order reversed — D1 first, then R2.
 *   1. Verify ownership (user_id match)
 *   2. Get chunk blob_keys for R2 cleanup
 *   3. Delete D1 records atomically (video_inbox, inbox_downloads, chunks, videos)
 *   4. Delete chunks from R2 (cleanup — orphaned encrypted blobs are harmless)
 *
 * If D1 fails: return 500, video intact.
 * If R2 fails after D1 success: log error, return success. Orphaned encrypted
 * blobs have no key material and are invisible to users.
 *
 * Error responses:
 *   401 — missing/invalid auth token
 *   403 — missing device signature, missing/expired PIN session, or video belongs to another user
 *   404 — video not found
 *   500 — D1 deletion failure
 */
app.delete('/videos/:videoId', authMiddleware, requireDeviceSignature, requirePinSession, async (c) => {
  const logger = getLogger(c);
  const userId = c.get('userId');
  const { videoId } = c.req.param();

  // Step 1: Check video exists AND belongs to user (single check — no existence oracle)
  const video = await c.env.WITNESS_DB
    .prepare('SELECT id, user_id FROM videos WHERE id = ?')
    .bind(videoId)
    .first<{ id: string; user_id: string }>();

  if (!video || video.user_id !== userId) {
    return c.json({ error: 'Video not found' }, 404);
  }

  // Step 2: Get all chunk blob_keys for R2 cleanup (before D1 deletes them)
  const chunks = await c.env.WITNESS_DB
    .prepare('SELECT blob_key FROM chunks WHERE video_id = ?')
    .bind(videoId)
    .all<{ blob_key: string }>();

  // Step 3: Delete all D1 records atomically via batch (CTO F6: D1 first)
  // D1 batch executes all statements in a single transaction.
  // If this fails, return 500 — video remains intact.
  const batchResults = await c.env.WITNESS_DB.batch([
    c.env.WITNESS_DB.prepare('DELETE FROM video_inbox WHERE video_id = ?').bind(videoId),
    c.env.WITNESS_DB.prepare('DELETE FROM inbox_downloads WHERE video_id = ?').bind(videoId),
    c.env.WITNESS_DB.prepare('DELETE FROM chunks WHERE video_id = ?').bind(videoId),
    c.env.WITNESS_DB.prepare('DELETE FROM videos WHERE id = ?').bind(videoId),
  ]);

  const batchFailed = batchResults.some(r => !r.success);
  if (batchFailed) {
    logger.error('video.d1_batch_deletion_failed', new Error('D1 batch DELETE failed'), { videoId, userId });
    return c.json({ error: 'Failed to delete video metadata' }, 500);
  }

  // Step 4: Delete chunks from R2 (cleanup — best effort after D1 success)
  // Orphaned encrypted blobs are harmless: no key material, invisible to users.
  if (chunks.results && chunks.results.length > 0) {
    try {
      const deletePromises = chunks.results.map(chunk =>
        c.env.CHUNKS_BUCKET.delete(chunk.blob_key)
      );
      await Promise.all(deletePromises);
    } catch (err) {
      // CTO F6: R2 failure after D1 success is non-fatal.
      // Video is already gone from user's perspective. Encrypted orphans are harmless.
      logger.error('video.r2_cleanup_failed', err as Error, { videoId, userId });
    }
  }

  logger.info('video.deleted', { videoId, userId, chunksDeleted: chunks.results?.length ?? 0 });

  return c.json({ deleted: true });
});

// 404 handler
app.notFound((c) => {
  const logger = getLogger(c);
  logger.warn('not_found', { path: c.req.path });

  return c.json({ error: 'Not found' }, 404);
});

// Error handler
app.onError((err, c) => {
  const logger = getLogger(c);
  const metrics = getMetrics(c);

  logger.error('unhandled_error', err as Error);
  metrics.increment('errors.unhandled');

  return c.json({ error: 'Internal server error' }, 500);
});

export default app;
