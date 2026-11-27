/**
 * PIN Verification Middleware — Task 5.1a (D20), 5.1b (D26)
 *
 * Implements PIN verification for the area-gate model:
 * - POST /auth/pin/verify: verify PIN against Argon2id hash, return D26 session token
 * - requirePinSession: validates active PIN session token for doors 1-2
 * - requireFreshPin: requires PIN in request body for doors 3-4 (one-shot)
 * - invalidateAllPinSessions: bulk invalidation for sign-out safety
 * - Account-level rate limiting (survives worker restarts via DB)
 * - Escalating lockout schedule (5 free, then 1/5/15/30/60 min)
 * - Hard lock at 10 attempts (only recovery code can unlock)
 *
 * Privacy: NEVER log PIN values, PIN hashes, or email addresses.
 * Log only: userId (opaque), operation name, success/failure, lockout state.
 */

import { type Context, type Next } from 'hono';
import { verifyPassword } from '../services/auth';
import { getLogger, getMetrics } from '../observability';
import type { Env, Variables } from '../types/env';

// ---------------------------------------------------------------------------
// Constants: D20 escalating lockout schedule
// ---------------------------------------------------------------------------

/** Maximum free attempts before lockout kicks in */
const FREE_ATTEMPTS = 5;

/** Hard lock threshold: at this many attempts, only recovery code unlocks */
const HARD_LOCK_THRESHOLD = 10;

/** Maximum PIN length to accept (DoS protection against slow Argon2id) */
const MAX_PIN_LENGTH = 128;

/**
 * Lockout durations in seconds, keyed by attempt number.
 * Attempts 1-5: no lockout (free).
 * Attempts 6-10: escalating lockout.
 */
const LOCKOUT_SCHEDULE: Record<number, number> = {
  6: 1 * 60,       // 1 minute
  7: 5 * 60,       // 5 minutes
  8: 15 * 60,      // 15 minutes
  9: 30 * 60,      // 30 minutes
  10: 60 * 60,     // 1 hour (also triggers hard lock)
};

// ---------------------------------------------------------------------------
// PIN verification handler
// ---------------------------------------------------------------------------

/**
 * Handle POST /auth/pin/verify.
 *
 * Expects `authMiddleware` to have already run (sets c.get('userId')).
 * Body: { pin: string }
 *
 * Response codes:
 *   200 — correct PIN, counter reset, D26 session token returned
 *   400 — invalid input / PIN_NOT_SET
 *   401 — wrong PIN / user not found
 *   423 — hard locked (pin_attempts >= 10)
 *   429 — in lockout window, retry later
 */
export async function verifyPin(
  c: Context<{ Bindings: Env; Variables: Variables }>
): Promise<Response> {
  const logger = getLogger(c);
  const metrics = getMetrics(c);
  const userId = c.get('userId');

  // ---- Parse and validate request body ----
  let body: Record<string, unknown>;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { pin } = body;

  // Validate PIN field presence and type
  if (pin === undefined || pin === null) {
    return c.json({ error: 'PIN is required' }, 400);
  }

  if (typeof pin !== 'string') {
    return c.json({ error: 'Invalid PIN format' }, 400);
  }

  if (pin.length === 0) {
    return c.json({ error: 'PIN is required' }, 400);
  }

  if (pin.length > MAX_PIN_LENGTH) {
    return c.json({ error: 'Invalid PIN format' }, 400);
  }

  // ---- Fetch user state ----
  const user = await c.env.WITNESS_DB
    .prepare('SELECT pin_hash, pin_attempts, pin_locked_until FROM users WHERE id = ?')
    .bind(userId)
    .first<{
      pin_hash: string | null;
      pin_attempts: number;
      pin_locked_until: number | null;
    }>();

  if (!user) {
    // Defense-in-depth: authMiddleware validated the JWT, but user row is gone.
    // Generic error, no user enumeration.
    logger.warn('pin.verify_user_not_found', { userId });
    return c.json({ error: 'Invalid credentials' }, 401);
  }

  // ---- Check if PIN is configured ----
  if (!user.pin_hash) {
    logger.info('pin.not_configured', { userId });
    return c.json({ error: 'PIN not configured', code: 'PIN_NOT_SET' }, 400);
  }

  const pinAttempts = user.pin_attempts ?? 0;
  const pinLockedUntil = user.pin_locked_until;
  const now = Date.now();

  // ---- Check hard lock (D20: pin_attempts >= 10) ----
  if (pinAttempts >= HARD_LOCK_THRESHOLD) {
    logger.warn('pin.hard_locked', { userId, pinAttempts });
    metrics.increment('pin.hard_lock_rejected');
    return c.json({
      error: 'Account PIN locked',
      code: 'PIN_HARD_LOCKED',
      requires_recovery: true,
    }, 423);
  }

  // ---- Check active lockout window ----
  if (pinLockedUntil && pinLockedUntil > now) {
    const retryAfterMs = pinLockedUntil - now;
    const retryAfterSeconds = Math.ceil(retryAfterMs / 1000);

    logger.info('pin.lockout_rejected', { userId, retryAfterSeconds });
    metrics.increment('pin.lockout_rejected');
    return c.json({
      error: 'Too many PIN attempts',
      retry_after: retryAfterSeconds,
    }, 429);
  }

  // ---- Verify PIN against Argon2id hash ----
  // Uses the same verifyPassword function as password auth (D20: "same algorithm as password").
  // PIN hash is stored in Argon2id PHC format, identical to password_hash.
  let pinValid = false;
  try {
    pinValid = await verifyPassword(pin, user.pin_hash);
  } catch (err) {
    logger.error('pin.verify_error', err as Error, { userId });
    return c.json({ error: 'Internal server error' }, 500);
  }

  // ---- Handle result ----
  if (pinValid) {
    // Correct PIN: reset counter and clear lockout
    const resetResult = await c.env.WITNESS_DB
      .prepare('UPDATE users SET pin_attempts = 0, pin_locked_until = NULL WHERE id = ?')
      .bind(userId)
      .run();

    if (!resetResult.success || (resetResult.meta?.changes ?? 0) === 0) {
      // MUST NOT return verified:true if counter didn't reset —
      // next wrong attempt could trigger hard lock despite correct PIN
      logger.error('pin.counter_reset_failed', new Error('DB write failed'), { userId });
      return c.json({ error: 'Internal server error' }, 500);
    }

    // ---- Generate D26 session token ----
    // 256-bit random token (32 bytes), hex-encoded for transport
    const tokenBytes = new Uint8Array(32);
    crypto.getRandomValues(tokenBytes);
    const sessionToken = Array.from(tokenBytes).map(b => b.toString(16).padStart(2, '0')).join('');

    // Store SHA-256(token) in pin_sessions — server never stores raw token
    const tokenData = new TextEncoder().encode(sessionToken);
    const hashBuffer = await crypto.subtle.digest('SHA-256', tokenData);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const tokenHash = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

    const sessionId = crypto.randomUUID();
    const sessionNow = Date.now();

    const insertResult = await c.env.WITNESS_DB
      .prepare(`
        INSERT INTO pin_sessions (session_id, user_id, token_hash, created_at, last_activity)
        VALUES (?, ?, ?, ?, ?)
      `)
      .bind(sessionId, userId, tokenHash, sessionNow, sessionNow)
      .run();

    if (!insertResult.success) {
      // Session creation failed — still return verified:true but without token.
      // The user proved they know the PIN; they can retry to get a token.
      logger.error('pin.session_create_failed', new Error('DB write failed'), { userId });
      return c.json({ verified: true }, 200);
    }

    logger.info('pin.verified', { userId, success: true });
    metrics.increment('pin.success');

    return c.json({ verified: true, session_token: sessionToken }, 200);
  }

  // Wrong PIN: atomic increment to prevent TOCTOU race.
  // Two concurrent requests reading pin_attempts=9 could both write 10,
  // counting only 1 attempt instead of 2. SQL increment is atomic.

  // Determine lockout duration for the next attempt count.
  // We compute the lockout for pinAttempts+1 here; the actual new count
  // is confirmed after the atomic increment.
  const expectedNewAttempts = pinAttempts + 1;
  let newLockedUntil: number | null = null;
  if (expectedNewAttempts > FREE_ATTEMPTS && expectedNewAttempts <= HARD_LOCK_THRESHOLD) {
    const lockoutSeconds = LOCKOUT_SCHEDULE[expectedNewAttempts];
    if (lockoutSeconds) {
      newLockedUntil = now + lockoutSeconds * 1000; // store as ms (matches schema)
    }
  }

  // Atomic increment: pin_attempts = pin_attempts + 1
  const incResult = await c.env.WITNESS_DB
    .prepare('UPDATE users SET pin_attempts = pin_attempts + 1, pin_locked_until = ? WHERE id = ?')
    .bind(newLockedUntil, userId)
    .run();

  if (!incResult.success || (incResult.meta?.changes ?? 0) === 0) {
    // MUST NOT reveal PIN correctness if counter didn't increment
    logger.error('pin.counter_increment_failed', new Error('DB write failed'), { userId });
    return c.json({ error: 'Internal server error' }, 500);
  }

  // Read back actual attempt count (may differ from expectedNewAttempts under concurrency)
  const updatedUser = await c.env.WITNESS_DB
    .prepare('SELECT pin_attempts FROM users WHERE id = ?')
    .bind(userId)
    .first<{ pin_attempts: number }>();
  const newAttempts = updatedUser?.pin_attempts ?? expectedNewAttempts;

  logger.info('pin.failed', { userId, success: false, pinAttempts: newAttempts });
  metrics.increment('pin.failure');

  // Check if this attempt triggered hard lock
  if (newAttempts >= HARD_LOCK_THRESHOLD) {
    logger.warn('pin.hard_lock_triggered', { userId, pinAttempts: newAttempts });
    metrics.increment('pin.hard_lock_triggered');
    return c.json({
      error: 'Account PIN locked',
      code: 'PIN_HARD_LOCKED',
      requires_recovery: true,
    }, 423);
  }

  // Build wrong-PIN response
  const remaining = newAttempts <= FREE_ATTEMPTS
    ? FREE_ATTEMPTS - newAttempts
    : undefined;

  const response: Record<string, unknown> = { error: 'Invalid PIN' };
  if (remaining !== undefined) {
    response.remaining_attempts = remaining;
  }

  return c.json(response, 401);
}

// ---------------------------------------------------------------------------
// PIN session middleware (D26) — validates active PIN session token
// ---------------------------------------------------------------------------

/** PIN session idle timeout: 5 minutes (D26) */
const PIN_SESSION_IDLE_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Middleware that requires a valid, non-expired PIN session.
 *
 * Expects `authMiddleware` to have already run (sets c.get('userId')).
 * Reads the X-Pin-Session-Token header, hashes it, and checks the
 * pin_sessions table for a valid, non-idle, non-invalidated session
 * belonging to the authenticated user.
 *
 * On success: updates last_activity and calls next().
 * On failure: returns 403 Forbidden.
 */
export async function requirePinSession(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  next: Next
): Promise<Response | void> {
  const userId = c.get('userId');

  // D20 deferral: if user has no PIN configured, skip the gate entirely.
  // All prototype users lack PINs (PIN UI deferred to beta).
  // Once PIN setup is implemented (task 5.5), this passthrough stops firing.
  const logger = getLogger(c);
  let user: { pin_hash: string | null } | null;
  try {
    user = await c.env.WITNESS_DB
      .prepare('SELECT pin_hash FROM users WHERE id = ?')
      .bind(userId)
      .first<{ pin_hash: string | null }>();
  } catch (err) {
    logger.error('pin.deferral_query_failed', err as Error, { userId });
    return c.json({ error: 'Internal server error' }, 500);
  }

  if (!user) {
    // User row missing despite valid JWT — deleted between auth and PIN check.
    logger.warn('pin.session_user_not_found', { userId });
    return c.json({ error: 'PIN session required' }, 403);
  }

  if (!user.pin_hash) {
    logger.info('pin.deferral_passthrough', { userId });
    await next();
    return;
  }

  const sessionToken = c.req.header('X-Pin-Session-Token');

  if (!sessionToken) {
    return c.json({ error: 'PIN session required' }, 403);
  }

  // Hash the token to look up in DB (server stores hashes only)
  const tokenData = new TextEncoder().encode(sessionToken);
  const hashBuffer = await crypto.subtle.digest('SHA-256', tokenData);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const tokenHash = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

  const now = Date.now();

  // Single query: find a valid session for this user
  const session = await c.env.WITNESS_DB
    .prepare(`
      SELECT session_id, last_activity
      FROM pin_sessions
      WHERE token_hash = ?
        AND user_id = ?
        AND invalidated_at IS NULL
    `)
    .bind(tokenHash, userId)
    .first<{ session_id: string; last_activity: number }>();

  if (!session) {
    return c.json({ error: 'PIN session required' }, 403);
  }

  // Check idle timeout (5-min)
  if (now - session.last_activity > PIN_SESSION_IDLE_TIMEOUT_MS) {
    // Invalidate the expired session — check success but don't block the 403 response
    const invalidateResult = await c.env.WITNESS_DB
      .prepare('UPDATE pin_sessions SET invalidated_at = ? WHERE session_id = ?')
      .bind(now, session.session_id)
      .run();
    if (!invalidateResult.success) {
      // Log failure but still return 403 (session is expired regardless)
      logger.error('pin.session_invalidation_failed', new Error('DB write failed'), { sessionId: session.session_id });
    }
    return c.json({ error: 'PIN session expired' }, 403);
  }

  // Update last_activity (touch) — if this fails, the session's idle timer
  // won't reset, which could cause unexpected expiry mid-operation.
  // Fail the request rather than proceed with a stale timestamp.
  const touchResult = await c.env.WITNESS_DB
    .prepare('UPDATE pin_sessions SET last_activity = ? WHERE session_id = ?')
    .bind(now, session.session_id)
    .run();
  if (!touchResult.success) {
    logger.error('pin.session_touch_failed', new Error('DB write failed'), { sessionId: session.session_id });
    return c.json({ error: 'Internal server error' }, 500);
  }

  await next();
}

// ---------------------------------------------------------------------------
// Fresh PIN middleware (D26) — doors 3-4 (sign out, change PIN)
// ---------------------------------------------------------------------------

/**
 * Middleware that requires a fresh PIN directly in the request body.
 *
 * For doors 3 (sign out) and 4 (change PIN), an active session token does
 * NOT suffice. The client must provide the PIN in the request body, which
 * is verified against the Argon2id hash using the same rate limiting and
 * hard lock logic as verifyPin.
 *
 * On success: the request proceeds to the next handler (one-shot, no token issued).
 * On failure: returns 403 (wrong PIN), 423 (hard locked), or 429 (lockout).
 *
 * The request body is re-parsed by the downstream handler. Hono caches
 * the parsed body, so this does not cause a double-read issue.
 */
export async function requireFreshPin(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  next: Next
): Promise<Response | void> {
  const logger = getLogger(c);
  const metrics = getMetrics(c);
  const userId = c.get('userId');

  // D20 deferral: if user has no PIN configured, skip the gate entirely.
  // Matches requirePinSession deferral — prototype users can reach all endpoints.
  let freshUser: { pin_hash: string | null } | null;
  try {
    freshUser = await c.env.WITNESS_DB
      .prepare('SELECT pin_hash FROM users WHERE id = ?')
      .bind(userId)
      .first<{ pin_hash: string | null }>();
  } catch (err) {
    logger.error('pin.fresh_deferral_query_failed', err as Error, { userId });
    return c.json({ error: 'Internal server error' }, 500);
  }

  if (!freshUser) {
    logger.warn('pin.fresh_user_not_found_preflight', { userId });
    return c.json({ error: 'Fresh PIN required', code: 'FRESH_PIN_REQUIRED' }, 403);
  }

  if (!freshUser.pin_hash) {
    logger.info('pin.fresh_deferral_passthrough', { userId });
    await next();
    return;
  }

  // ---- Parse PIN from request body ----
  let body: Record<string, unknown>;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Fresh PIN required', code: 'FRESH_PIN_REQUIRED' }, 403);
  }

  const { pin } = body;

  if (!pin || typeof pin !== 'string' || pin.length === 0) {
    return c.json({ error: 'Fresh PIN required', code: 'FRESH_PIN_REQUIRED' }, 403);
  }

  if (pin.length > MAX_PIN_LENGTH) {
    return c.json({ error: 'Invalid PIN format' }, 403);
  }

  // ---- Fetch user state ----
  const user = await c.env.WITNESS_DB
    .prepare('SELECT pin_hash, pin_attempts, pin_locked_until FROM users WHERE id = ?')
    .bind(userId)
    .first<{
      pin_hash: string | null;
      pin_attempts: number;
      pin_locked_until: number | null;
    }>();

  if (!user) {
    logger.warn('pin.fresh_user_not_found', { userId });
    return c.json({ error: 'Invalid credentials' }, 403);
  }

  if (!user.pin_hash) {
    return c.json({ error: 'PIN not configured', code: 'PIN_NOT_SET' }, 403);
  }

  const pinAttempts = user.pin_attempts ?? 0;
  const pinLockedUntil = user.pin_locked_until;
  const now = Date.now();

  // ---- Check hard lock (D20: pin_attempts >= 10) ----
  if (pinAttempts >= HARD_LOCK_THRESHOLD) {
    logger.warn('pin.fresh_hard_locked', { userId, pinAttempts });
    metrics.increment('pin.fresh_hard_lock_rejected');
    return c.json({
      error: 'Account PIN locked',
      code: 'PIN_HARD_LOCKED',
      requires_recovery: true,
    }, 423);
  }

  // ---- Check active lockout window ----
  if (pinLockedUntil && pinLockedUntil > now) {
    const retryAfterMs = pinLockedUntil - now;
    const retryAfterSeconds = Math.ceil(retryAfterMs / 1000);

    logger.info('pin.fresh_lockout_rejected', { userId, retryAfterSeconds });
    metrics.increment('pin.fresh_lockout_rejected');
    return c.json({
      error: 'Too many PIN attempts',
      retry_after: retryAfterSeconds,
    }, 429);
  }

  // ---- Verify PIN against Argon2id hash ----
  let pinValid = false;
  try {
    pinValid = await verifyPassword(pin, user.pin_hash);
  } catch (err) {
    logger.error('pin.fresh_verify_error', err as Error, { userId });
    return c.json({ error: 'Internal server error' }, 500);
  }

  if (pinValid) {
    // Correct PIN: reset counter and proceed
    const resetResult = await c.env.WITNESS_DB
      .prepare('UPDATE users SET pin_attempts = 0, pin_locked_until = NULL WHERE id = ?')
      .bind(userId)
      .run();

    if (!resetResult.success || (resetResult.meta?.changes ?? 0) === 0) {
      // MUST NOT proceed if counter didn't reset —
      // next wrong attempt could trigger hard lock despite correct PIN
      logger.error('pin.fresh_counter_reset_failed', new Error('DB write failed'), { userId });
      return c.json({ error: 'Internal server error' }, 500);
    }

    logger.info('pin.fresh_verified', { userId, success: true });
    metrics.increment('pin.fresh_success');

    await next();
    return;
  }

  // Wrong PIN: increment counter (same logic as verifyPin)
  const expectedNewAttempts = pinAttempts + 1;
  let newLockedUntil: number | null = null;
  if (expectedNewAttempts > FREE_ATTEMPTS && expectedNewAttempts <= HARD_LOCK_THRESHOLD) {
    const lockoutSeconds = LOCKOUT_SCHEDULE[expectedNewAttempts];
    if (lockoutSeconds) {
      newLockedUntil = now + lockoutSeconds * 1000;
    }
  }

  const incResult = await c.env.WITNESS_DB
    .prepare('UPDATE users SET pin_attempts = pin_attempts + 1, pin_locked_until = ? WHERE id = ?')
    .bind(newLockedUntil, userId)
    .run();

  if (!incResult.success || (incResult.meta?.changes ?? 0) === 0) {
    // MUST NOT reveal PIN correctness if counter didn't increment
    logger.error('pin.fresh_counter_increment_failed', new Error('DB write failed'), { userId });
    return c.json({ error: 'Internal server error' }, 500);
  }

  logger.info('pin.fresh_failed', { userId, success: false });
  metrics.increment('pin.fresh_failure');

  return c.json({ error: 'Invalid PIN' }, 403);
}

// ---------------------------------------------------------------------------
// Bulk session invalidation (D26) — for sign-out safety
// ---------------------------------------------------------------------------

/**
 * Invalidate all active PIN sessions for a user.
 *
 * Sets `invalidated_at` on all non-invalidated sessions. Called by
 * POST /auth/signout (task 5.7) to ensure no PIN sessions survive sign-out.
 *
 * Without this, a stolen session token remains valid for up to 5 minutes
 * after sign-out — dangerous if a user signs out because their phone is
 * being seized.
 */
export async function invalidateAllPinSessions(
  db: { prepare: (sql: string) => { bind: (...args: unknown[]) => { run: () => Promise<{ success: boolean }> } } },
  userId: string
): Promise<void> {
  const now = Date.now();
  const result = await db
    .prepare('UPDATE pin_sessions SET invalidated_at = ? WHERE user_id = ? AND invalidated_at IS NULL')
    .bind(now, userId)
    .run();

  if (!result.success) {
    throw new Error('Failed to invalidate PIN sessions');
  }
}
