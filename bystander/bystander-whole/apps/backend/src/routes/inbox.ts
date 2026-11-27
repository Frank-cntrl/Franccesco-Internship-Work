/**
 * Inbox Routes for Trusted Contacts Feature — Task 4.1a
 *
 * POST /inboxes - Create inbox (requires auth + PIN session, D20 door 2)
 * POST /inboxes/:locator/claim - Claim inbox (requires auth, D25)
 * GET /inboxes/:inbox_id - Check inbox claim status (X-Revoke-Token auth)
 * GET /inboxes/:inbox_id/videos - List videos for this inbox
 * DELETE /inboxes/:inbox_id - Revoke an inbox (requires auth)
 *
 * Design: Inboxes are anonymous - we store inbox_id but never link it to contact identity.
 * The locator is used for inbox discovery; access_secret_hash for future bearer auth.
 * See docs/specs/decisions-log.md D8, D22, D25 for full design.
 *
 * Database Schema (schema.sql):
 * - inboxes: id (PK), revoke_token_hash, access_secret_hash, x25519_pubkey, locator, claimed, created_at, revoked_at, last_checked_at
 * - video_inbox: id, video_id, inbox_id, contact_wrapped_key, created_at
 * - inbox_downloads: id, inbox_id, video_id, fetched_at
 *
 * Oracle safety (CRITICAL for DV survivors):
 * Already-claimed, expired, and nonexistent inboxes MUST return identical
 * 404 + { error: "not_found" }. An attacker must NOT be able to distinguish
 * these states. See oracle-safe claim handler below.
 *
 * Note: push_token removed in migration 016 (deferred to notification relay at beta).
 */

import { Hono } from 'hono';
import { authMiddleware, optionalAuthMiddleware } from '../middleware/auth';
import { requirePinSession } from '../middleware/pin';
import { timingSafeEqual } from '../services/hmac';
import { getLogger } from '../observability';
import type { Env, Variables } from '../types/env';

const inbox = new Hono<{ Bindings: Env; Variables: Variables }>();

// ---------------------------------------------------------------------------
// Rate limiting
// ---------------------------------------------------------------------------

// Rate limiting constants
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX = 10; // max 10 requests per minute per IP

// Simple in-memory rate limiters (for production, use Durable Objects or KV)
// Separate maps for creation and claim endpoints
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const claimRateLimitMap = new Map<string, { count: number; resetAt: number }>();

/**
 * UUID v4 validation regex
 * Format: xxxxxxxx-xxxx-4xxx-[89ab]xxx-xxxxxxxxxxxx
 */
function isValidUUID(id: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(id);
}

/**
 * URL-safe Base64 validation (RFC 4648 Section 5, no padding)
 */
function isUrlSafeBase64(str: string): boolean {
  return /^[A-Za-z0-9_-]+$/.test(str);
}

/**
 * Check rate limit against a specific map
 * Returns true if request should be allowed, false if rate limited
 */
function checkRateLimit(map: Map<string, { count: number; resetAt: number }>, ipHash: string): boolean {
  const now = Date.now();
  const entry = map.get(ipHash);

  if (!entry || now > entry.resetAt) {
    // Reset or create new entry
    map.set(ipHash, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }

  if (entry.count >= RATE_LIMIT_MAX) {
    return false;
  }

  entry.count++;
  return true;
}

/**
 * Hash an IP address for rate limiting
 * Uses SHA-256 to avoid storing raw IPs
 */
async function hashIp(ip: string): Promise<string> {
  const data = new TextEncoder().encode(ip);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

/**
 * Generate a URL-safe random locator string.
 * Uses crypto.getRandomValues for 24 bytes (192 bits), base64url-encoded.
 */
function generateLocator(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  // Convert to base64url (no padding)
  const base64 = btoa(String.fromCharCode(...bytes));
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// ---------------------------------------------------------------------------
// Inbox expiry constant
// ---------------------------------------------------------------------------

/** Unclaimed inboxes expire after 72 hours (in milliseconds) */
const INBOX_EXPIRY_MS = 72 * 60 * 60 * 1000;


// ============================================================================
// POST /inboxes — Create inbox (sharer side)
// ============================================================================

/**
 * POST /inboxes
 * Create a new inbox for a trusted contact relationship.
 *
 * Requires: authMiddleware (JWT) + requirePinSession (D20 door 2)
 *
 * Request body: { revoke_token_hash: string }
 * Response 201: { inbox_id: string, locator: string }
 *
 * Server generates both inbox_id (UUID v4) and locator (URL-safe random).
 * Rate limited to 10/min/IP.
 */
inbox.post('/', authMiddleware, requirePinSession, async (c) => {
  // Get client IP for rate limiting
  const clientIp = c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For') || 'unknown';
  const ipHash = await hashIp(clientIp);

  // Check rate limit
  if (!checkRateLimit(rateLimitMap, ipHash)) {
    return c.json({ error: 'Rate limit exceeded. Please try again later.' }, 429);
  }

  let body: Record<string, unknown>;

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { revoke_token_hash } = body;

  // Validate revoke_token_hash: required, non-empty string, max 1000 chars
  if (revoke_token_hash === undefined || revoke_token_hash === null) {
    return c.json({ error: 'revoke_token_hash is required' }, 400);
  }

  if (typeof revoke_token_hash !== 'string') {
    return c.json({ error: 'revoke_token_hash must be a string' }, 400);
  }

  if (revoke_token_hash.length === 0) {
    return c.json({ error: 'revoke_token_hash is required' }, 400);
  }

  if (revoke_token_hash.length > 1000) {
    return c.json({ error: 'Invalid request' }, 400);
  }

  // Server generates inbox_id and locator
  const inbox_id = crypto.randomUUID();
  const locator = generateLocator();
  const now = Date.now();

  const logger = getLogger(c);
  const userId = c.get('userId');

  // Create inbox record
  const result = await c.env.WITNESS_DB
    .prepare(`
      INSERT INTO inboxes (id, revoke_token_hash, locator, created_at)
      VALUES (?, ?, ?, ?)
    `)
    .bind(inbox_id, revoke_token_hash as string, locator, now)
    .run();

  if (!result.success) {
    logger.error('inbox.write_failed', new Error('INSERT failed'), { userId, operation: 'inbox_create' });
    return c.json({ error: 'Internal server error' }, 500);
  }

  logger.info('inbox.created', { userId, inbox_id });

  return c.json({ inbox_id, locator }, 201);
});


// ============================================================================
// POST /inboxes/:locator/claim — Claim inbox (contact side)
// ============================================================================

/**
 * POST /inboxes/:locator/claim
 * Claim an inbox as a trusted contact.
 *
 * Requires: authMiddleware (D25 — full account required, no PIN session)
 *
 * Request body: {
 *   access_secret_hash: string,
 *   x25519_pubkey: string
 * }
 * Response 200: { inbox_id: string }
 * Response 404: { error: "not_found" } — SAME for already-claimed, expired, nonexistent
 *
 * Oracle safety: single code path for all failure cases.
 * First-come-first-serve: atomic UPDATE ... WHERE claimed = 0.
 */
inbox.post('/:locator/claim', authMiddleware, async (c) => {
  // Get client IP for rate limiting
  const clientIp = c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For') || 'unknown';
  const ipHash = await hashIp(clientIp);

  // Check rate limit (10 claims/min/IP)
  if (!checkRateLimit(claimRateLimitMap, ipHash)) {
    return c.json({ error: 'Rate limit exceeded. Please try again later.' }, 429);
  }

  const { locator } = c.req.param();

  // Parse and validate request body
  let body: Record<string, unknown>;

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { access_secret_hash, x25519_pubkey } = body;

  // Validate access_secret_hash: required, non-empty string, valid base64url
  if (!access_secret_hash || typeof access_secret_hash !== 'string' || access_secret_hash.length === 0) {
    return c.json({ error: 'access_secret_hash is required' }, 400);
  }

  if (!isUrlSafeBase64(access_secret_hash as string)) {
    return c.json({ error: 'access_secret_hash must be valid base64url' }, 400);
  }

  // Validate x25519_pubkey: required, non-empty string, valid base64url
  if (!x25519_pubkey || typeof x25519_pubkey !== 'string' || x25519_pubkey.length === 0) {
    return c.json({ error: 'x25519_pubkey is required' }, 400);
  }

  if (!isUrlSafeBase64(x25519_pubkey as string)) {
    return c.json({ error: 'x25519_pubkey must be valid base64url' }, 400);
  }

  // Oracle-safe claim: single query, single code path for all failures.
  // Atomic UPDATE: only succeeds if inbox exists, is unclaimed, and is not expired.
  // If 0 rows affected -> generic 404 (could be nonexistent, claimed, or expired).
  const now = Date.now();
  const expiryThreshold = now - INBOX_EXPIRY_MS;

  const result = await c.env.WITNESS_DB
    .prepare(`
      UPDATE inboxes
      SET claimed = 1,
          access_secret_hash = ?,
          x25519_pubkey = ?
      WHERE locator = ?
        AND claimed = 0
        AND created_at > ?
    `)
    .bind(
      access_secret_hash as string,
      x25519_pubkey as string,
      locator,
      expiryThreshold
    )
    .run();

  const logger = getLogger(c);
  const userId = c.get('userId');

  // Oracle-safe: single code path for all "not available" cases
  if (!result.meta?.changes || result.meta.changes === 0) {
    logger.info('inbox.claim_not_found', { userId });
    return c.json({ error: 'not_found' }, 404);
  }

  // Claim succeeded — look up the inbox_id to return it
  const claimed = await c.env.WITNESS_DB
    .prepare('SELECT id FROM inboxes WHERE locator = ?')
    .bind(locator)
    .first<{ id: string }>();

  if (!claimed) {
    // Race condition: claim succeeded but inbox disappeared
    logger.error('inbox.write_failed', new Error('claim lookup failed'), { userId, operation: 'inbox_claim_lookup' });
    return c.json({ error: 'Internal server error' }, 500);
  }

  logger.info('inbox.claimed', { userId, inbox_id: claimed.id });

  return c.json({ inbox_id: claimed.id }, 200);
});


// ============================================================================
// GET /inboxes/:inbox_id — Sharer checks inbox claim status (Task 4.5/1.2)
// ============================================================================

/**
 * GET /inboxes/:inbox_id
 * Sharer checks inbox claim status and retrieves contact's X25519 pubkey.
 *
 * Auth: X-Revoke-Token header (base64url-encoded raw bytes).
 * Server computes SHA-256(raw_bytes) -> hex and compares (constant-time)
 * against stored revoke_token_hash. No JWT required.
 *
 * Oracle-safe: all failure cases return identical 404 { error: "not_found" }.
 *
 * Response 200: { claimed: true, x25519_pubkey: "<value>" }
 *            or { claimed: false, x25519_pubkey: null }
 * Response 404: { error: "not_found" } (missing token, wrong token, nonexistent, revoked)
 */
inbox.get('/:inbox_id', async (c) => {
  const { inbox_id } = c.req.param();

  // Validate inbox_id format
  if (!isValidUUID(inbox_id)) {
    return c.json({ error: 'Invalid inbox_id format' }, 400);
  }

  // Read X-Revoke-Token header — if missing -> 404
  const revokeTokenHeader = c.req.header('X-Revoke-Token');
  if (!revokeTokenHeader) {
    return c.json({ error: 'not_found' }, 404);
  }

  // Fetch inbox from D1
  const inboxRecord = await c.env.WITNESS_DB
    .prepare('SELECT id, revoke_token_hash, claimed, x25519_pubkey, revoked_at FROM inboxes WHERE id = ?')
    .bind(inbox_id)
    .first<{
      id: string;
      revoke_token_hash: string | null;
      claimed: number;
      x25519_pubkey: string | null;
      revoked_at: number | null;
    }>();

  // Not found OR revoked -> 404
  if (!inboxRecord || inboxRecord.revoked_at !== null) {
    return c.json({ error: 'not_found' }, 404);
  }

  if (!inboxRecord.revoke_token_hash) {
    return c.json({ error: 'not_found' }, 404);
  }

  // base64url-decode the X-Revoke-Token to get raw bytes
  let rawBytes: Uint8Array;
  try {
    rawBytes = base64urlDecode(revokeTokenHeader);
  } catch {
    return c.json({ error: 'not_found' }, 404);
  }

  // Compute SHA-256(rawBytes) -> hex
  const computedHash = await sha256HexBytes(rawBytes);

  // Constant-time comparison — mismatch -> 404 (oracle-safe)
  if (!timingSafeEqual(computedHash, inboxRecord.revoke_token_hash)) {
    return c.json({ error: 'not_found' }, 404);
  }

  // Return claim status
  if (inboxRecord.claimed === 1) {
    return c.json({ claimed: true, x25519_pubkey: inboxRecord.x25519_pubkey });
  }

  return c.json({ claimed: false, x25519_pubkey: null });
});

// ============================================================================
// Existing endpoints (preserved from pre-4.1a)
// ============================================================================

/**
 * GET /inboxes/:inbox_id/status
 * Check if an inbox exists and is active
 *
 * Oracle-safe: Returns uniform 404 for not-found AND revoked inboxes.
 * An attacker must NOT be able to distinguish these states.
 *
 * Response: { active: true } or 404 { error: "not_found" }
 */
inbox.get('/:inbox_id/status', async (c) => {
  const { inbox_id } = c.req.param();

  // Validate inbox_id format
  if (!isValidUUID(inbox_id)) {
    return c.json({ error: 'Invalid inbox_id format' }, 400);
  }

  // Get inbox status
  const inboxRecord = await c.env.WITNESS_DB
    .prepare('SELECT id, revoked_at FROM inboxes WHERE id = ?')
    .bind(inbox_id)
    .first<{ id: string; revoked_at: number | null }>();

  // Oracle-safe: not found OR revoked → same 404
  if (!inboxRecord || inboxRecord.revoked_at !== null) {
    return c.json({ error: 'not_found' }, 404);
  }

  return c.json({ active: true });
});

/**
 * Compute SHA-256 hash of raw bytes, returned as lowercase hex.
 * Used for bearer token validation (access_secret, revoke_token).
 */
async function sha256HexBytes(data: Uint8Array): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Decode base64url string to raw bytes.
 * RFC 4648 Section 5: URL-safe base64 without padding.
 */
function base64urlDecode(input: string): Uint8Array {
  // Convert base64url to standard base64
  let base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  // Add padding if needed
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * GET /inboxes/:inbox_id/videos
 * List videos available to this inbox
 *
 * Response: { videos: [{ video_id, created_at, duration, wrapped_key }] }
 *
 * Access control (dual-mode):
 * - Bearer access_secret (mobile app contacts): Authorization: Bearer <base64url(access_secret)>
 *   Server computes SHA-256(access_secret) and compares (constant-time) against stored access_secret_hash.
 * - JWT auth (web users): verify user has claimed a share_token for this inbox
 *
 * If neither auth method is provided, returns 401.
 */
inbox.get('/:inbox_id/videos', optionalAuthMiddleware, async (c) => {
  const { inbox_id } = c.req.param();
  const userId = c.get('userId'); // May be undefined if not JWT-authenticated

  // Validate inbox_id format
  if (!isValidUUID(inbox_id)) {
    return c.json({ error: 'Invalid inbox_id format' }, 400);
  }

  // Check if inbox exists and get auth data
  const inboxRecord = await c.env.WITNESS_DB
    .prepare('SELECT id, revoked_at, access_secret_hash FROM inboxes WHERE id = ?')
    .bind(inbox_id)
    .first<{ id: string; revoked_at: number | null; access_secret_hash: string | null }>();

  if (!inboxRecord) {
    return c.json({ error: 'not_found' }, 404);
  }

  // Check if revoked — return 404 (oracle-safe, same as nonexistent)
  if (inboxRecord.revoked_at !== null) {
    return c.json({ error: 'not_found' }, 404);
  }

  // --- AUTH CHECK ---
  // Try bearer access_secret first (mobile app contacts)
  const authHeader = c.req.header('Authorization');
  let bearerAuthed = false;

  if (authHeader && authHeader.startsWith('Bearer ') && !userId) {
    // This is a bearer access_secret request (not JWT — userId would be set by optionalAuthMiddleware)
    const bearerToken = authHeader.slice(7);
    if (bearerToken && inboxRecord.access_secret_hash) {
      try {
        const rawBytes = base64urlDecode(bearerToken);
        const computedHash = await sha256HexBytes(rawBytes);

        // Constant-time comparison to prevent timing attacks
        if (timingSafeEqual(computedHash, inboxRecord.access_secret_hash)) {
          bearerAuthed = true;
        }
      } catch {
        // Invalid base64url — fall through to 401
      }
    }

    if (!bearerAuthed) {
      return c.json({ error: 'Invalid access credentials' }, 401);
    }
  } else if (userId) {
    // JWT-authenticated web user — verify they have claimed a share for this inbox
    const claimedShare = await c.env.WITNESS_DB
      .prepare(`
        SELECT id FROM share_tokens
        WHERE inbox_id = ?
          AND claimed_by_user_id = ?
          AND revoked_at IS NULL
        LIMIT 1
      `)
      .bind(inbox_id, userId)
      .first();

    if (!claimedShare) {
      return c.json({ error: 'You do not have access to this inbox' }, 403);
    }
  } else {
    // No auth at all
    return c.json({ error: 'Authorization required' }, 401);
  }

  // Get all videos linked to this inbox with video metadata
  const videos = await c.env.WITNESS_DB
    .prepare(`
      SELECT
        vi.video_id,
        vi.created_at,
        vi.contact_wrapped_key,
        vi.metadata_blob,
        v.total_chunks,
        v.completed_at,
        v.client_id
      FROM video_inbox vi
      JOIN videos v ON vi.video_id = v.id
      WHERE vi.inbox_id = ?
      ORDER BY vi.created_at DESC
    `)
    .bind(inbox_id)
    .all<{
      video_id: string;
      created_at: number;
      contact_wrapped_key: string;
      metadata_blob: string | null;
      total_chunks: number | null;
      completed_at: number | null;
      client_id: string | null;
    }>();

  // Debug logging for metadata_blob tracking
  const logger = getLogger(c);
  const withMetadata = videos.results?.filter(v => v.metadata_blob).length || 0;
  logger.debug('inbox_videos_list', { inbox_id, total: videos.results?.length || 0, with_metadata: withMetadata });

  // Transform to match the expected response format
  // Note: API response uses wrapped_key for backwards compat, DB column is contact_wrapped_key
  const result = (videos.results || []).map(v => ({
    video_id: v.video_id,
    created_at: v.created_at,
    duration: null,
    wrapped_key: v.contact_wrapped_key,
    metadata_blob: v.metadata_blob || null,
    total_chunks: v.total_chunks || 0,
    client_id: v.client_id || null,
  }));

  return c.json({
    videos: result,
  });
});

/**
 * DELETE /inboxes/:inbox_id
 * Revoke an inbox using revoke_token.
 *
 * Requires: authMiddleware (JWT) + requirePinSession (D20 door 2)
 *
 * Request body: { revoke_token: "<base64url>" }
 * Server validates SHA-256(revoke_token) against stored revoke_token_hash (constant-time).
 *
 * Oracle-safe: Returns 404 for both wrong revoke_token AND nonexistent inbox.
 * On success: Sets revoked_at, deletes video_inbox records, returns 204.
 */
inbox.delete('/:inbox_id', authMiddleware, requirePinSession, async (c) => {
  const userId = c.get('userId');
  const { inbox_id } = c.req.param();

  // Validate inbox_id format
  if (!isValidUUID(inbox_id)) {
    return c.json({ error: 'Invalid inbox_id format' }, 400);
  }

  // Parse request body for revoke_token
  let body: Record<string, unknown>;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'not_found' }, 404);
  }

  const { revoke_token } = body;

  if (!revoke_token || typeof revoke_token !== 'string') {
    return c.json({ error: 'not_found' }, 404);
  }

  // Fetch inbox record (including revoke_token_hash)
  const inboxRecord = await c.env.WITNESS_DB
    .prepare('SELECT id, revoke_token_hash, revoked_at FROM inboxes WHERE id = ?')
    .bind(inbox_id)
    .first<{ id: string; revoke_token_hash: string | null; revoked_at: number | null }>();

  // Oracle-safe: nonexistent inbox -> 404
  if (!inboxRecord || !inboxRecord.revoke_token_hash) {
    return c.json({ error: 'not_found' }, 404);
  }

  // Compute SHA-256(revoke_token) and compare against stored hash (constant-time)
  const tokenData = new TextEncoder().encode(revoke_token as string);
  const computedHash = await sha256HexBytes(tokenData);

  // Constant-time comparison to prevent timing attacks
  if (!timingSafeEqual(computedHash, inboxRecord.revoke_token_hash)) {
    // Oracle-safe: wrong token -> same 404 as nonexistent
    return c.json({ error: 'not_found' }, 404);
  }

  const logger = getLogger(c);
  const now = Date.now();

  // Delete video_inbox records (remove wrapped keys)
  await c.env.WITNESS_DB
    .prepare('DELETE FROM video_inbox WHERE inbox_id = ?')
    .bind(inbox_id)
    .run();

  // Set revoked_at timestamp (soft delete)
  const revokeResult = await c.env.WITNESS_DB
    .prepare('UPDATE inboxes SET revoked_at = ? WHERE id = ?')
    .bind(now, inbox_id)
    .run();

  if (!revokeResult.success || (revokeResult.meta?.changes ?? 0) === 0) {
    logger.error('inbox.write_failed', new Error('UPDATE failed'), { userId, operation: 'inbox_revoke' });
    return c.json({ error: 'Internal server error' }, 500);
  }

  logger.info('inbox.revoked', { userId, inbox_id });

  return new Response(null, { status: 204 });
});

// Note: PUT /inboxes/:inbox_id/push-token removed in migration 016.
// Push notifications deferred to separate notification relay service at beta.

/**
 * Validate bearer access_secret or JWT auth for inbox data endpoints.
 * Returns null if authorized, or a Response to return on auth failure.
 *
 * Dual-mode auth (matches GET /inboxes/:inbox_id/videos pattern):
 * - Bearer access_secret (mobile app contacts): Authorization: Bearer <base64url(access_secret)>
 *   Server computes SHA-256(access_secret) and compares (constant-time) against stored access_secret_hash.
 * - JWT auth (web users): verify user has claimed a share_token for this inbox
 * - No auth at all: 401
 */
async function validateBearerOrJwtAccess(
  c: import('hono').Context<{ Bindings: Env; Variables: Variables }>,
  inbox_id: string,
  userId: string | undefined,
  accessSecretHash: string | null,
): Promise<Response | null> {
  const authHeader = c.req.header('Authorization');

  if (authHeader && authHeader.startsWith('Bearer ') && !userId) {
    // Bearer access_secret path (mobile app contacts)
    const bearerToken = authHeader.slice(7);
    if (bearerToken && accessSecretHash) {
      try {
        const rawBytes = base64urlDecode(bearerToken);
        const computedHash = await sha256HexBytes(rawBytes);

        if (timingSafeEqual(computedHash, accessSecretHash)) {
          return null; // Authorized
        }
      } catch {
        // Invalid base64url — fall through to 401
      }
    }
    return c.json({ error: 'Invalid access credentials' }, 401);
  } else if (userId) {
    // JWT-authenticated web user — verify they have claimed a share for this inbox
    const claimedShare = await c.env.WITNESS_DB
      .prepare(`
        SELECT id FROM share_tokens
        WHERE inbox_id = ?
          AND claimed_by_user_id = ?
          AND revoked_at IS NULL
        LIMIT 1
      `)
      .bind(inbox_id, userId)
      .first();

    if (!claimedShare) {
      return c.json({ error: 'You do not have access to this inbox' }, 403);
    }
    return null; // Authorized
  } else {
    // No auth at all
    return c.json({ error: 'Authorization required' }, 401);
  }
}

/**
 * GET /inboxes/:inbox_id/videos/:video_id/chunks
 * List chunks for a video accessible via this inbox
 *
 * Response: { chunks: [{ chunk_index, size_bytes, url }] }
 *
 * Access control (dual-mode):
 * - Bearer access_secret (mobile app contacts): Authorization: Bearer <base64url(access_secret)>
 *   Server computes SHA-256(access_secret) and compares (constant-time) against stored access_secret_hash.
 * - JWT auth (web users): verify user has claimed a share_token for this inbox
 * - No auth at all: 401
 */
inbox.get('/:inbox_id/videos/:video_id/chunks', optionalAuthMiddleware, async (c) => {
  const { inbox_id, video_id } = c.req.param();
  const userId = c.get('userId'); // May be undefined if not authenticated

  // Validate inbox_id format
  if (!isValidUUID(inbox_id)) {
    return c.json({ error: 'Invalid inbox_id format' }, 400);
  }

  // Validate video_id format
  if (!isValidUUID(video_id)) {
    return c.json({ error: 'Invalid video_id format' }, 400);
  }

  // Check if inbox exists and get auth data
  const inboxRecord = await c.env.WITNESS_DB
    .prepare('SELECT id, revoked_at, access_secret_hash FROM inboxes WHERE id = ?')
    .bind(inbox_id)
    .first<{ id: string; revoked_at: number | null; access_secret_hash: string | null }>();

  if (!inboxRecord) {
    return c.json({ error: 'Inbox not found' }, 404);
  }

  if (inboxRecord.revoked_at !== null) {
    return c.json({ error: 'Inbox has been revoked' }, 410);
  }

  // --- AUTH CHECK ---
  const authError = await validateBearerOrJwtAccess(c, inbox_id, userId, inboxRecord.access_secret_hash);
  if (authError) return authError;

  // Check if this inbox has access to this video
  const videoAccess = await c.env.WITNESS_DB
    .prepare(`
      SELECT vi.contact_wrapped_key
      FROM video_inbox vi
      WHERE vi.inbox_id = ? AND vi.video_id = ?
    `)
    .bind(inbox_id, video_id)
    .first<{ contact_wrapped_key: string }>();

  if (!videoAccess) {
    return c.json({ error: 'Video not accessible to this inbox' }, 403);
  }

  // Get all chunks for this video
  const chunks = await c.env.WITNESS_DB
    .prepare(`
      SELECT chunk_index, blob_key, size_bytes
      FROM chunks
      WHERE video_id = ?
      ORDER BY chunk_index ASC
    `)
    .bind(video_id)
    .all<{ chunk_index: number; blob_key: string; size_bytes: number }>();

  // Build chunk list with download URLs
  const result = (chunks.results || []).map(chunk => ({
    chunk_index: chunk.chunk_index,
    size_bytes: chunk.size_bytes,
    // URL for fetching via inbox system
    url: `/inboxes/${inbox_id}/videos/${video_id}/chunks/${chunk.chunk_index}`,
  }));

  return c.json({
    chunks: result,
    wrapped_key: videoAccess.contact_wrapped_key,
  });
});

/**
 * GET /inboxes/:inbox_id/videos/:video_id/chunks/:chunk_index
 * Download a specific chunk for a video accessible via this inbox
 *
 * Response: Binary data (encrypted chunk)
 *
 * Access control (dual-mode):
 * - Bearer access_secret (mobile app contacts): Authorization: Bearer <base64url(access_secret)>
 *   Server computes SHA-256(access_secret) and compares (constant-time) against stored access_secret_hash.
 * - JWT auth (web users): verify user has claimed a share_token for this inbox
 * - No auth at all: 401
 */
inbox.get('/:inbox_id/videos/:video_id/chunks/:chunk_index', optionalAuthMiddleware, async (c) => {
  const { inbox_id, video_id, chunk_index } = c.req.param();
  const chunkNum = parseInt(chunk_index, 10);
  const userId = c.get('userId'); // May be undefined if not authenticated

  // Validate inbox_id format
  if (!isValidUUID(inbox_id)) {
    return c.json({ error: 'Invalid inbox_id format' }, 400);
  }

  // Validate video_id format
  if (!isValidUUID(video_id)) {
    return c.json({ error: 'Invalid video_id format' }, 400);
  }

  if (isNaN(chunkNum) || chunkNum < 0) {
    return c.json({ error: 'Invalid chunk index' }, 400);
  }

  // Check if inbox exists and get auth data
  const inboxRecord = await c.env.WITNESS_DB
    .prepare('SELECT id, revoked_at, access_secret_hash FROM inboxes WHERE id = ?')
    .bind(inbox_id)
    .first<{ id: string; revoked_at: number | null; access_secret_hash: string | null }>();

  if (!inboxRecord) {
    return c.json({ error: 'Inbox not found' }, 404);
  }

  if (inboxRecord.revoked_at !== null) {
    return c.json({ error: 'Inbox has been revoked' }, 410);
  }

  // --- AUTH CHECK ---
  const authError = await validateBearerOrJwtAccess(c, inbox_id, userId, inboxRecord.access_secret_hash);
  if (authError) return authError;

  // Check if this inbox has access to this video
  const videoAccess = await c.env.WITNESS_DB
    .prepare(`
      SELECT vi.video_id
      FROM video_inbox vi
      WHERE vi.inbox_id = ? AND vi.video_id = ?
    `)
    .bind(inbox_id, video_id)
    .first();

  if (!videoAccess) {
    return c.json({ error: 'Video not accessible to this inbox' }, 403);
  }

  // Get chunk from R2
  const blobKey = `${video_id}/chunk_${chunkNum.toString().padStart(5, '0')}.enc`;
  const object = await c.env.CHUNKS_BUCKET.get(blobKey);

  if (!object) {
    return c.json({ error: 'Chunk not found' }, 404);
  }

  // Record download if first time (track per inbox-video pair)
  const downloadId = crypto.randomUUID();
  const now = Date.now();
  const downloadResult = await c.env.WITNESS_DB
    .prepare(`
      INSERT OR IGNORE INTO inbox_downloads (id, inbox_id, video_id, fetched_at)
      VALUES (?, ?, ?, ?)
    `)
    .bind(downloadId, inbox_id, video_id, now)
    .run();

  if (!downloadResult.success) {
    // Log but don't fail the request — download tracking is non-critical
    const logger = getLogger(c);
    logger.error('inbox.write_failed', new Error('INSERT failed'), { operation: 'download_tracking' });
  }

  const headers = new Headers();
  headers.set('Content-Type', 'application/octet-stream');
  headers.set('Content-Length', object.size.toString());
  headers.set('X-Chunk-Index', chunkNum.toString());

  return new Response(object.body, { headers });
});

export { inbox as inboxRoutes };
