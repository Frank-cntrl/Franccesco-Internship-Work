/**
 * Recovery Blob Routes — Task 5.4 + CTO Review F3/F4
 *
 * Endpoints for recovery blob management (D5/D6/D27):
 *   PUT  /recovery/blobs/library    — Store library key blob
 *   PUT  /recovery/blobs/contacts   — Store contact backup blob
 *   GET  /recovery/blobs            — Retrieve both blobs
 *   POST /recovery/blobs/auth       — Exchange blob_auth_token for temp_token
 *   PUT  /users/signing_key         — Register device keys (temp_token NOT invalidated)
 *
 * Security:
 *   - G2 middleware: requireDeviceSignatureOrTempToken() from deviceKey.ts (real Ed25519, CTO F4)
 *   - Constant-time comparison for all token verifications
 *   - 8KB blob size limit (8192 bytes)
 *   - Prior recovery sessions invalidated on new temp_token issuance (CTO F3)
 *   - Rate limiting: deferred to S10 backlog (256-bit entropy prevents brute force)
 *   - PRIVACY: Never log blob contents, auth tokens, signing keys, or emails
 *
 * Invariants: D5 (password protects zero key material),
 *             D6 (recovery blobs enable recovery),
 *             D27 (blob_auth_token requires recovery code knowledge)
 */

import { Hono } from 'hono';
import { authMiddleware } from '../middleware/auth';
import { requireDeviceSignatureOrTempToken } from '../middleware/deviceKey';
import { getLogger } from '../observability';
import type { Env, Variables } from '../types/env';
import { timingSafeEqual } from '../services/hmac';

// ============================================================================
// Constants
// ============================================================================

const MAX_BLOB_SIZE = 8192; // 8KB
const TEMP_TOKEN_EXPIRY_SECONDS = 300; // 5 minutes

// ============================================================================
// Crypto Utilities
// ============================================================================

/**
 * Compute SHA-256 hash of a string, returned as hex.
 * Uses Web Crypto API (available in Cloudflare Workers).
 */
async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = new Uint8Array(hashBuffer);
  return Array.from(hashArray).map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Generate a 256-bit (32-byte) cryptographically random token as base64url.
 */
function generate256BitToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  // Convert to base64url (no padding)
  const base64 = btoa(String.fromCharCode(...bytes));
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// ============================================================================
// Recovery Routes
// ============================================================================

const recovery = new Hono<{ Bindings: Env; Variables: Variables }>();

// --------------------------------------------------------------------------
// PUT /recovery/blobs/library — Store library key blob
// --------------------------------------------------------------------------

recovery.put('/blobs/library', authMiddleware, requireDeviceSignatureOrTempToken, async (c) => {
  const logger = getLogger(c);
  const userId = c.get('userId');

  let body: { blob?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  // Validate blob field
  if (!body || body.blob === undefined || body.blob === null) {
    return c.json({ error: 'blob is required' }, 400);
  }

  if (typeof body.blob !== 'string') {
    return c.json({ error: 'blob must be a string' }, 400);
  }

  if (body.blob.length === 0) {
    return c.json({ error: 'blob must not be empty' }, 400);
  }

  // Check blob size (base64 string length, not decoded bytes — conservative)
  if (body.blob.length > MAX_BLOB_SIZE) {
    return c.json({ error: 'Blob exceeds maximum size limit' }, 413);
  }

  // Store blob (atomic UPDATE — last write wins)
  const now = Date.now();
  const storeResult = await c.env.WITNESS_DB
    .prepare('UPDATE users SET library_key_blob = ?, updated_at = ? WHERE id = ?')
    .bind(body.blob, now, userId)
    .run();

  if (!storeResult.success || (storeResult.meta?.changes ?? 0) === 0) {
    logger.error('recovery.library_blob_store_failed', new Error('DB write failed'), { userId });
    return c.json({ error: 'Internal server error' }, 500);
  }

  logger.info('recovery.library_blob_updated', { userId });

  return c.json({ ok: true }, 200);
});

// --------------------------------------------------------------------------
// PUT /recovery/blobs/contacts — Store contact backup blob
// --------------------------------------------------------------------------

recovery.put('/blobs/contacts', authMiddleware, requireDeviceSignatureOrTempToken, async (c) => {
  const logger = getLogger(c);
  const userId = c.get('userId');

  let body: { blob?: unknown; version?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  // Validate blob field
  if (!body || body.blob === undefined || body.blob === null) {
    return c.json({ error: 'blob is required' }, 400);
  }

  if (typeof body.blob !== 'string') {
    return c.json({ error: 'blob must be a string' }, 400);
  }

  if (body.blob.length === 0) {
    return c.json({ error: 'blob must not be empty' }, 400);
  }

  // Validate version field
  if (body.version === undefined || body.version === null) {
    return c.json({ error: 'version is required' }, 400);
  }

  if (typeof body.version !== 'number' || !Number.isInteger(body.version)) {
    return c.json({ error: 'version must be an integer' }, 400);
  }

  if (body.version < 0) {
    return c.json({ error: 'version must be non-negative' }, 400);
  }

  // Check blob size
  if ((body.blob as string).length > MAX_BLOB_SIZE) {
    return c.json({ error: 'Blob exceeds maximum size limit' }, 413);
  }

  const submittedVersion = body.version as number;

  // Atomic version-guarded UPDATE (H6: TOCTOU fix).
  // Single statement checks version AND updates in one operation.
  // COALESCE handles NULL (first-ever write): NULL → 0, so submittedVersion must be 1.
  // Version must be strictly current + 1 (no gaps allowed).
  // Resolved 2026-02-11: Adding a contact requires internet (POST /inboxes),
  // so no offline batching scenario exists. Strictly +1 catches version tracking bugs.
  const now = Date.now();
  const updateResult = await c.env.WITNESS_DB
    .prepare(`UPDATE users SET contact_backup_blob = ?, contact_backup_version = ?, updated_at = ?
              WHERE id = ? AND COALESCE(contact_backup_version, 0) = ?`)
    .bind(body.blob, submittedVersion, now, userId, submittedVersion - 1)
    .run();

  if (!updateResult.success || (updateResult.meta?.changes ?? 0) === 0) {
    // Either user doesn't exist or version mismatch — get current version for error
    const user = await c.env.WITNESS_DB
      .prepare('SELECT contact_backup_version FROM users WHERE id = ?')
      .bind(userId)
      .first<{ contact_backup_version: number | null }>();
    const currentVersion = user?.contact_backup_version ?? 0;
    return c.json({
      error: 'Version must be exactly current_version + 1',
      current_version: currentVersion,
      expected_version: currentVersion + 1,
    }, 409);
  }

  logger.info('recovery.contact_blob_updated', { userId, version: submittedVersion });

  return c.json({ ok: true }, 200);
});

// --------------------------------------------------------------------------
// GET /recovery/blobs — Retrieve both blobs
// --------------------------------------------------------------------------

recovery.get('/blobs', authMiddleware, requireDeviceSignatureOrTempToken, async (c) => {
  const userId = c.get('userId');

  const user = await c.env.WITNESS_DB
    .prepare(`
      SELECT library_key_blob, contact_backup_blob, contact_backup_version
      FROM users WHERE id = ?
    `)
    .bind(userId)
    .first<{
      library_key_blob: string | null;
      contact_backup_blob: string | null;
      contact_backup_version: number | null;
    }>();

  if (!user) {
    // Should not happen if authMiddleware passed, but defend against it
    return c.json({ error: 'User not found' }, 404);
  }

  return c.json({
    library_key_blob: user.library_key_blob ?? null,
    contact_backup_blob: user.contact_backup_blob ?? null,
    contact_backup_version: user.contact_backup_version ?? 0,
  }, 200);
});

// --------------------------------------------------------------------------
// POST /recovery/blobs/auth — Exchange blob_auth_token for temp_token
// --------------------------------------------------------------------------

recovery.post('/blobs/auth', authMiddleware, async (c) => {
  const logger = getLogger(c);
  const userId = c.get('userId');

  let body: { blob_auth_token?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  // Validate blob_auth_token field
  if (!body || body.blob_auth_token === undefined || body.blob_auth_token === null) {
    return c.json({ error: 'blob_auth_token is required' }, 400);
  }

  if (typeof body.blob_auth_token !== 'string') {
    return c.json({ error: 'blob_auth_token must be a string' }, 400);
  }

  if (body.blob_auth_token.length === 0) {
    return c.json({ error: 'blob_auth_token must not be empty' }, 400);
  }

  // Get stored blob_auth_token_hash for user
  const user = await c.env.WITNESS_DB
    .prepare('SELECT blob_auth_token_hash FROM users WHERE id = ?')
    .bind(userId)
    .first<{ blob_auth_token_hash: string | null }>();

  // User has no blob_auth_token_hash (legacy account or not set)
  if (!user || !user.blob_auth_token_hash) {
    // Same error as wrong token — no oracle about hash existence
    return c.json({ error: 'unauthorized' }, 401);
  }

  // Compute SHA-256 of the provided token
  const providedHash = await sha256Hex(body.blob_auth_token as string);

  // Constant-time comparison
  if (!timingSafeEqual(providedHash, user.blob_auth_token_hash)) {
    return c.json({ error: 'unauthorized' }, 401);
  }

  // Token verified. Generate temp_token.
  const tempToken = generate256BitToken();
  const tempTokenHash = await sha256Hex(tempToken);
  const sessionId = crypto.randomUUID();
  const now = Date.now();
  const expiresAt = now + (TEMP_TOKEN_EXPIRY_SECONDS * 1000);

  // CTO Review F3: Invalidate all prior recovery sessions for this user
  // before creating a new one. Prevents concurrent temp_tokens.
  // MUST check .success — if invalidation fails, we must NOT issue a new
  // token, or we risk concurrent valid sessions (the exact bug F3 prevents).
  const invalidateResult = await c.env.WITNESS_DB
    .prepare(`
      UPDATE recovery_sessions
      SET invalidated_at = ?
      WHERE user_id = ? AND invalidated_at IS NULL
    `)
    .bind(now, userId)
    .run();

  if (!invalidateResult.success) {
    logger.error('recovery.prior_session_invalidation_failed', new Error('DB write failed'), { userId });
    return c.json({ error: 'Internal server error' }, 500);
  }

  // Store in recovery_sessions — do NOT return temp_token if session wasn't stored
  const insertResult = await c.env.WITNESS_DB
    .prepare(`
      INSERT INTO recovery_sessions (id, user_id, token_hash, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `)
    .bind(sessionId, userId, tempTokenHash, now, expiresAt)
    .run();

  if (!insertResult.success) {
    logger.error('recovery.session_insert_failed', new Error('DB write failed'), { userId });
    return c.json({ error: 'Internal server error' }, 500);
  }

  logger.info('recovery.temp_token_issued', { userId });

  return c.json({
    temp_token: tempToken,
    expires_in: TEMP_TOKEN_EXPIRY_SECONDS,
  }, 200);
});

// ============================================================================
// Signing Key Routes (separate sub-app, mounted at /users in index.ts)
// ============================================================================

const users = new Hono<{ Bindings: Env; Variables: Variables }>();

// --------------------------------------------------------------------------
// PUT /users/signing_key — Register device keys
// --------------------------------------------------------------------------

users.put('/signing_key', authMiddleware, requireDeviceSignatureOrTempToken, async (c) => {
  const logger = getLogger(c);
  const userId = c.get('userId');

  let body: { signing_public_key?: unknown; x25519_pubkey?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  // Validate signing_public_key
  if (!body || body.signing_public_key === undefined || body.signing_public_key === null) {
    return c.json({ error: 'signing_public_key is required' }, 400);
  }

  if (typeof body.signing_public_key !== 'string') {
    return c.json({ error: 'signing_public_key must be a string' }, 400);
  }

  if (body.signing_public_key.length === 0) {
    return c.json({ error: 'signing_public_key must not be empty' }, 400);
  }

  // Validate x25519_pubkey if provided (optional — iOS doesn't send it)
  if (body.x25519_pubkey !== undefined && body.x25519_pubkey !== null) {
    if (typeof body.x25519_pubkey !== 'string') {
      return c.json({ error: 'x25519_pubkey must be a string' }, 400);
    }

    if (body.x25519_pubkey.length === 0) {
      return c.json({ error: 'x25519_pubkey must not be empty' }, 400);
    }
  }

  // Update user's signing keys — conditional SQL to avoid nullifying existing x25519_pubkey
  const now = Date.now();
  let keyResult;
  if (body.x25519_pubkey) {
    keyResult = await c.env.WITNESS_DB
      .prepare(`
        UPDATE users
        SET signing_public_key = ?, x25519_pubkey = ?, updated_at = ?
        WHERE id = ?
      `)
      .bind(body.signing_public_key, body.x25519_pubkey, now, userId)
      .run();
  } else {
    keyResult = await c.env.WITNESS_DB
      .prepare(`
        UPDATE users
        SET signing_public_key = ?, updated_at = ?
        WHERE id = ?
      `)
      .bind(body.signing_public_key, now, userId)
      .run();
  }

  if (!keyResult.success || (keyResult.meta?.changes ?? 0) === 0) {
    logger.error('recovery.signing_key_update_failed', new Error('DB write failed'), { userId });
    return c.json({ error: 'Internal server error' }, 500);
  }

  // Temp token is NOT invalidated on key registration.
  // Resolved 2026-02-11: J6 flow requires temp_token for subsequent blob updates
  // (steps 8-9). Token expires naturally after 5-min TTL. D27 is authoritative:
  // "NOT invalidated on device key registration alone."

  logger.info('recovery.signing_key_registered', { userId });

  return c.json({ ok: true }, 200);
});

export { recovery as recoveryRoutes, users as usersRoutes };
