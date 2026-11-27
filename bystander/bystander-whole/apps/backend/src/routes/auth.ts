/**
 * Authentication Routes
 *
 * POST /auth/signup - Create new account
 * POST /auth/register - Alias for signup (web viewer flow)
 * POST /auth/login - Authenticate and receive tokens
 * POST /auth/logout - Invalidate refresh token
 * POST /auth/refresh - Get new access token
 * POST /auth/change-password - Change password (requires current password)
 * POST /auth/forgot-password - Request password reset via email (web users)
 * POST /auth/recover - Verify recovery key and get password reset token (app users)
 * POST /auth/reset-password - Set new password using reset token
 * POST /auth/pin/verify - Verify PIN for area-gate access (D20)
 * DELETE /auth/account - Delete account and all associated data
 */

import { Hono } from 'hono';
import {
  generateAccessToken,
  generateRefreshToken,
  generateResetToken,
  generateTokenFamily,
  generateUUID,
  hashPassword,
  hashRecoveryKey,
  hashResetToken,
  isValidEmail,
  validatePassword,
  verifyPassword,
  verifyRecoveryKey,
} from '../services/auth';
import { authMiddleware } from '../middleware/auth';
import { verifyPin, requireFreshPin, invalidateAllPinSessions } from '../middleware/pin';
import { timingSafeEqual } from '../services/hmac';
import { isDevelopment } from '../config/environment';
import { events, getLogger } from '../observability';
import type { Env, Variables } from '../types/env';

const auth = new Hono<{ Bindings: Env; Variables: Variables }>();

/**
 * POST /auth/signup
 * Create a new user account
 *
 * D5=B: Password protects zero key material. No master_key_salt or encrypted_private_key.
 * New J0 fields: pin_hash, reset_token_hash, blob_auth_token_hash, library_key_blob, x25519_pubkey.
 */
auth.post('/signup', async (c) => {
  let body: {
    email?: string;
    password?: string;
    signing_public_key?: string;
    encrypted_pin?: string;
    recovery_key_hash?: string;  // SHA-256 hash of recovery key (client generates key, sends hash)
    recovery_wrapped_master_key?: string;  // Master key wrapped with recovery key (for password reset)
    pin_hash?: string;              // D20: server-verified PIN hash
    reset_token_hash?: string;      // D27: HKDF-derived reset token hash
    blob_auth_token_hash?: string;  // D27: HKDF-derived blob auth token hash
    library_key_blob?: string;      // D6: encrypted library key blob
    x25519_pubkey?: string;         // D16: device X25519 public key
  };

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { email, password, signing_public_key, encrypted_pin, recovery_key_hash, recovery_wrapped_master_key, pin_hash, reset_token_hash, blob_auth_token_hash, library_key_blob, x25519_pubkey } = body;

  // Validate required fields
  if (!email || !password) {
    return c.json({ error: 'Email and password are required' }, 400);
  }

  // Validate email format
  if (!isValidEmail(email)) {
    return c.json({ error: 'Invalid email format' }, 400);
  }

  // Validate password strength (bypassed in development)
  const passwordError = validatePassword(password, isDevelopment(c.env));
  if (passwordError) {
    return c.json({ error: passwordError }, 400);
  }

  // Validate signing_public_key format if provided (32=Ed25519, 65=P-256)
  if (signing_public_key) {
    if (typeof signing_public_key !== 'string' || signing_public_key.length === 0) {
      return c.json({ error: 'signing_public_key must be a non-empty string' }, 400);
    }
    try {
      const keyBytes = Uint8Array.from(atob(signing_public_key), (ch) => ch.charCodeAt(0));
      if (keyBytes.length !== 32 && keyBytes.length !== 65) {
        return c.json({ error: 'Invalid signing key format' }, 400);
      }
    } catch {
      return c.json({ error: 'signing_public_key must be valid Base64' }, 400);
    }
  }

  // Normalize email to lowercase
  const normalizedEmail = email.toLowerCase().trim();

  // Check if email already exists
  const existingUser = await c.env.WITNESS_DB
    .prepare('SELECT id FROM users WHERE email = ?')
    .bind(normalizedEmail)
    .first();

  if (existingUser) {
    return c.json({ error: 'Email already registered' }, 409);
  }

  // Hash password
  const passwordHash = await hashPassword(password);

  // Generate user ID
  const userId = generateUUID();
  const now = Date.now();

  // Insert user
  await c.env.WITNESS_DB
    .prepare(`
      INSERT INTO users (
        id, email, password_hash, signing_public_key, encrypted_pin,
        recovery_key_hash, recovery_wrapped_master_key,
        pin_hash, reset_token_hash, blob_auth_token_hash,
        library_key_blob, x25519_pubkey, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .bind(
      userId,
      normalizedEmail,
      passwordHash,
      signing_public_key || null,
      encrypted_pin || null,
      recovery_key_hash || null,
      recovery_wrapped_master_key || null,
      pin_hash || null,
      reset_token_hash || null,
      blob_auth_token_hash || null,
      library_key_blob || null,
      x25519_pubkey || null,
      now,
      now
    )
    .run();

  // Generate tokens
  const { token: accessToken, expiresIn } = await generateAccessToken(userId, c.env.JWT_SECRET);
  const { token: refreshToken, expiresAt: refreshExpiresAt } = generateRefreshToken();
  const tokenFamily = generateTokenFamily();

  // Store refresh token with token family
  await c.env.WITNESS_DB
    .prepare(`
      INSERT INTO refresh_tokens (id, user_id, token_family, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `)
    .bind(refreshToken, userId, tokenFamily, refreshExpiresAt, now)
    .run();

  // Log signup event
  const logger = getLogger(c);
  events.authSignup(logger, userId, !!signing_public_key);

  return c.json({
    user_id: userId,
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_in: expiresIn,
  }, 201);
});

/**
 * POST /auth/register
 * Alias for /auth/signup (used by web viewer flow)
 *
 * Web viewers use email + password authentication (no device keypairs).
 * This endpoint creates an account and returns tokens.
 * Note: Email verification is required before claiming shares (see #44).
 */
auth.post('/register', async (c) => {
  let body: {
    email?: string;
    password?: string;
    inviteCode?: string;
  };

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { email, password, inviteCode } = body;

  // Validate required fields
  if (!email || !password) {
    return c.json({ error: 'Email and password are required' }, 400);
  }

  // Validate invite code (required for beta)
  if (!inviteCode) {
    return c.json({ error: 'Invite code is required' }, 400);
  }

  const now = Date.now();
  const invite = await c.env.WITNESS_DB
    .prepare('SELECT code, max_uses, use_count, expires_at FROM invite_codes WHERE code = ?')
    .bind(inviteCode.trim().toUpperCase())
    .first<{ code: string; max_uses: number; use_count: number; expires_at: number | null }>();

  if (!invite) {
    return c.json({ error: 'Invalid invite code' }, 400);
  }

  if (invite.expires_at && invite.expires_at < now) {
    return c.json({ error: 'Invite code has expired' }, 400);
  }

  if (invite.use_count >= invite.max_uses) {
    return c.json({ error: 'Invite code has reached its usage limit' }, 400);
  }

  // Validate email format
  if (!isValidEmail(email)) {
    return c.json({ error: 'Invalid email format' }, 400);
  }

  // Validate password strength (bypassed in development)
  const passwordError = validatePassword(password, isDevelopment(c.env));
  if (passwordError) {
    return c.json({ error: passwordError }, 400);
  }

  // Normalize email to lowercase
  const normalizedEmail = email.toLowerCase().trim();

  // Check if email already exists
  const existingUser = await c.env.WITNESS_DB
    .prepare('SELECT id FROM users WHERE email = ?')
    .bind(normalizedEmail)
    .first();

  if (existingUser) {
    return c.json({ error: 'Email already registered' }, 409);
  }

  // Hash password
  const passwordHash = await hashPassword(password);

  // Generate user ID
  const userId = generateUUID();

  // Insert user (web user - no keypairs)
  // email_verified defaults to 0; will be set to 1 after email verification (#44)
  await c.env.WITNESS_DB
    .prepare(`
      INSERT INTO users (
        id, email, password_hash, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?)
    `)
    .bind(userId, normalizedEmail, passwordHash, now, now)
    .run();

  // Increment invite code usage
  await c.env.WITNESS_DB
    .prepare('UPDATE invite_codes SET use_count = use_count + 1 WHERE code = ?')
    .bind(inviteCode.trim().toUpperCase())
    .run();

  // Generate tokens
  const { token: accessToken, expiresIn } = await generateAccessToken(userId, c.env.JWT_SECRET);
  const { token: refreshToken, expiresAt: refreshExpiresAt } = generateRefreshToken();
  const tokenFamily = generateTokenFamily();

  // Store refresh token with token family
  await c.env.WITNESS_DB
    .prepare(`
      INSERT INTO refresh_tokens (id, user_id, token_family, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `)
    .bind(refreshToken, userId, tokenFamily, refreshExpiresAt, now)
    .run();

  // Log signup event
  const logger = getLogger(c);
  events.authSignup(logger, userId, false);

  // Return success with tokens
  // Note: In production, should also trigger verification email (#44)
  return c.json({
    success: true,
    message: 'Account created. Please verify your email.',
    user_id: userId,
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_in: expiresIn,
  }, 201);
});

/**
 * POST /auth/login
 * Authenticate and receive tokens
 */
auth.post('/login', async (c) => {
  let body: {
    email?: string;
    password?: string;
    require_verified?: boolean; // Optional: require email_verified for share claiming
    signing_public_key?: string; // iOS sends P-256 device signing key at login
  };

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { email, password, require_verified } = body;

  if (!email || !password) {
    return c.json({ error: 'Email and password are required' }, 400);
  }

  // Normalize email
  const normalizedEmail = email.toLowerCase().trim();

  // Find user by email
  const user = await c.env.WITNESS_DB
    .prepare(`
      SELECT id, password_hash, email_verified, signing_public_key,
             x25519_pubkey, encrypted_pin
      FROM users WHERE email = ?
    `)
    .bind(normalizedEmail)
    .first<{
      id: string;
      password_hash: string;
      email_verified: number;
      signing_public_key: string | null;
      x25519_pubkey: string | null;
      encrypted_pin: string | null;
    }>();

  // Use same error message for both invalid email and password
  // to prevent email enumeration
  if (!user) {
    // Still perform a password hash to maintain constant timing
    await hashPassword(password);
    const logger = getLogger(c);
    events.authLoginFailed(logger, 'user_not_found');
    return c.json({ error: 'Invalid credentials' }, 401);
  }

  // Verify password
  const passwordValid = await verifyPassword(password, user.password_hash);

  if (!passwordValid) {
    const logger = getLogger(c);
    events.authLoginFailed(logger, 'invalid_password');
    return c.json({ error: 'Invalid credentials' }, 401);
  }

  // Check email verification if required (for web viewer share claiming)
  // This prevents unverified accounts from accessing shared videos
  if (require_verified && !user.email_verified) {
    const logger = getLogger(c);
    events.authLoginFailed(logger, 'email_not_verified');
    return c.json({
      error: 'Please verify your email before continuing',
      code: 'EMAIL_NOT_VERIFIED'
    }, 403);
  }

  // Update device signing key if provided (iOS sends P-256 key at login)
  if (body.signing_public_key) {
    if (typeof body.signing_public_key !== 'string' || body.signing_public_key.length === 0) {
      return c.json({ error: 'signing_public_key must be a non-empty string' }, 400);
    }
    // Validate key decodes to a recognized algorithm length (32=Ed25519, 65=P-256)
    try {
      const keyBytes = Uint8Array.from(atob(body.signing_public_key), c => c.charCodeAt(0));
      if (keyBytes.length !== 32 && keyBytes.length !== 65) {
        return c.json({ error: 'Invalid signing key format' }, 400);
      }
    } catch {
      return c.json({ error: 'signing_public_key must be valid Base64' }, 400);
    }
    await c.env.WITNESS_DB
      .prepare('UPDATE users SET signing_public_key = ?, updated_at = ? WHERE id = ?')
      .bind(body.signing_public_key, Date.now(), user.id)
      .run();
  }

  // Generate tokens
  const { token: accessToken, expiresIn } = await generateAccessToken(user.id, c.env.JWT_SECRET);
  const { token: refreshToken, expiresAt: refreshExpiresAt } = generateRefreshToken();
  const tokenFamily = generateTokenFamily();
  const now = Date.now();

  // Store refresh token with token family
  await c.env.WITNESS_DB
    .prepare(`
      INSERT INTO refresh_tokens (id, user_id, token_family, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `)
    .bind(refreshToken, user.id, tokenFamily, refreshExpiresAt, now)
    .run();

  // Log successful login
  const logger = getLogger(c);
  events.authLogin(logger, user.id, true);

  return c.json({
    user_id: user.id,
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_in: expiresIn,
    email_verified: !!user.email_verified,
    signing_public_key: body.signing_public_key ?? user.signing_public_key,
    x25519_pubkey: user.x25519_pubkey,
    encrypted_pin: user.encrypted_pin,
  });
});

/**
 * POST /auth/logout
 * Invalidate refresh token
 */
auth.post('/logout', authMiddleware, async (c) => {
  let body: {
    refresh_token?: string;
  };

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { refresh_token } = body;

  if (!refresh_token) {
    return c.json({ error: 'refresh_token is required' }, 400);
  }

  const userId = c.get('userId');
  const now = Date.now();

  // Revoke the refresh token (only if it belongs to this user)
  await c.env.WITNESS_DB
    .prepare(`
      UPDATE refresh_tokens
      SET revoked_at = ?
      WHERE id = ? AND user_id = ? AND revoked_at IS NULL
    `)
    .bind(now, refresh_token, userId)
    .run();

  // Return success even if token wasn't found (idempotent)
  return c.json({ success: true });
});

/**
 * POST /auth/refresh
 * Get new access token using refresh token
 *
 * Security: Implements refresh token rotation to detect token theft.
 * - Each use generates a new refresh token and invalidates the old one
 * - Reuse of an old token indicates theft and invalidates the entire token family
 * - Prevents indefinite session extension with stolen tokens
 */
auth.post('/refresh', async (c) => {
  let body: {
    refresh_token?: string;
  };

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { refresh_token } = body;

  if (!refresh_token) {
    return c.json({ error: 'refresh_token is required' }, 400);
  }

  const now = Date.now();

  // Find the refresh token
  const token = await c.env.WITNESS_DB
    .prepare(`
      SELECT user_id, token_family, expires_at, revoked_at, replaced_by
      FROM refresh_tokens
      WHERE id = ?
    `)
    .bind(refresh_token)
    .first<{
      user_id: string;
      token_family: string;
      expires_at: number;
      revoked_at: number | null;
      replaced_by: string | null;
    }>();

  if (!token) {
    return c.json({ error: 'Invalid refresh token' }, 401);
  }

  // SECURITY: Detect token reuse (indicates theft)
  // If a token that was already replaced is being reused, it means:
  // 1. Attacker stole an old token and is trying to use it
  // 2. OR legitimate user has multiple sessions (shouldn't happen with rotation)
  // Either way, invalidate the entire token family to force re-authentication
  if (token.replaced_by) {
    // Token reuse detected - invalidate entire family
    await c.env.WITNESS_DB
      .prepare(`
        UPDATE refresh_tokens
        SET revoked_at = ?
        WHERE token_family = ? AND revoked_at IS NULL
      `)
      .bind(now, token.token_family)
      .run();

    // Log security event
    const logger = getLogger(c);
    events.authTokenReuse(logger, token.user_id, token.token_family);

    return c.json({
      error: 'Token reuse detected. All sessions have been invalidated. Please log in again.',
      code: 'TOKEN_REUSE_DETECTED'
    }, 401);
  }

  // Check if token is already revoked (manual logout)
  if (token.revoked_at) {
    return c.json({ error: 'Refresh token has been revoked' }, 401);
  }

  // Check if token is expired
  if (token.expires_at < now) {
    return c.json({ error: 'Refresh token has expired' }, 401);
  }

  // Token is valid - perform rotation
  // 1. Generate new tokens
  const { token: accessToken, expiresIn } = await generateAccessToken(
    token.user_id,
    c.env.JWT_SECRET
  );
  const { token: newRefreshToken, expiresAt: newRefreshExpiresAt } = generateRefreshToken();

  // 2. Insert new refresh token with same family
  await c.env.WITNESS_DB
    .prepare(`
      INSERT INTO refresh_tokens (id, user_id, token_family, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `)
    .bind(newRefreshToken, token.user_id, token.token_family, newRefreshExpiresAt, now)
    .run();

  // 3. Mark old token as replaced (not revoked - so we can detect reuse)
  await c.env.WITNESS_DB
    .prepare(`
      UPDATE refresh_tokens
      SET replaced_by = ?
      WHERE id = ?
    `)
    .bind(newRefreshToken, refresh_token)
    .run();

  // Log refresh event
  const logger = getLogger(c);
  events.authRefresh(logger, token.user_id, true);

  // Return new tokens
  return c.json({
    access_token: accessToken,
    refresh_token: newRefreshToken,
    expires_in: expiresIn,
  });
});

/**
 * POST /auth/change-password
 * Change user's password (D5=B: no key re-wrapping needed)
 *
 * Security: This endpoint requires:
 * - Valid access token (user is authenticated)
 * - Current password verification (prevent unauthorized changes)
 *
 * D5=B simplification: Password protects zero key material, so password change
 * only updates the password hash. No master_key_salt or key re-wrapping.
 */
auth.post('/change-password', authMiddleware, async (c) => {
  let body: {
    current_password?: string;
    new_password?: string;
  };

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { current_password, new_password } = body;

  // Validate required fields
  if (!current_password || !new_password) {
    return c.json({ error: 'Current password and new password are required' }, 400);
  }

  // Validate new password strength (bypassed in development)
  const passwordError = validatePassword(new_password, isDevelopment(c.env));
  if (passwordError) {
    return c.json({ error: passwordError }, 400);
  }

  const userId = c.get('userId');

  // Get current password hash
  const user = await c.env.WITNESS_DB
    .prepare('SELECT password_hash FROM users WHERE id = ?')
    .bind(userId)
    .first<{ password_hash: string }>();

  if (!user) {
    return c.json({ error: 'User not found' }, 404);
  }

  // Verify current password
  const passwordValid = await verifyPassword(current_password, user.password_hash);
  if (!passwordValid) {
    return c.json({ error: 'Current password is incorrect' }, 401);
  }

  // Hash new password
  const newPasswordHash = await hashPassword(new_password);
  const now = Date.now();

  // Update password hash only (D5=B: no key material to re-wrap)
  await c.env.WITNESS_DB
    .prepare(`
      UPDATE users
      SET password_hash = ?, updated_at = ?
      WHERE id = ?
    `)
    .bind(newPasswordHash, now, userId)
    .run();

  // Invalidate all existing refresh tokens (force re-login on other devices)
  await c.env.WITNESS_DB
    .prepare(`
      UPDATE refresh_tokens
      SET revoked_at = ?
      WHERE user_id = ? AND revoked_at IS NULL
    `)
    .bind(now, userId)
    .run();

  return c.json({ success: true });
});

/**
 * POST /auth/forgot-password
 * Request a password reset email (web users)
 *
 * This endpoint is for web users who don't have recovery keys.
 * It creates a reset token and would send an email with the reset link.
 *
 * Security:
 * - Rate limited to 3 requests per hour per email
 * - Always returns success (prevents email enumeration)
 * - Reset token expires in 15 minutes
 * - Token is hashed before storage
 *
 * Note: Actual email sending requires Task #44 (email service integration)
 */
auth.post('/forgot-password', async (c) => {
  let body: {
    email?: string;
  };

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { email } = body;

  if (!email) {
    return c.json({ error: 'Email is required' }, 400);
  }

  // Validate email format
  if (!isValidEmail(email)) {
    // Still return success to prevent enumeration
    return c.json({ success: true });
  }

  // Normalize email
  const normalizedEmail = email.toLowerCase().trim();

  // Find user by email
  // Note: We look up the user but return success regardless to prevent enumeration
  const user = await c.env.WITNESS_DB
    .prepare('SELECT id FROM users WHERE email = ?')
    .bind(normalizedEmail)
    .first<{ id: string }>();

  // Always return success (prevent email enumeration)
  // But only create a reset token if user exists
  if (user) {
    // Generate reset token
    const resetToken = generateResetToken();
    const resetTokenHash = await hashResetToken(resetToken);
    const resetTokenId = generateUUID();
    const now = Date.now();
    const expiresAt = now + 15 * 60 * 1000; // 15 minutes

    // Store reset token
    await c.env.WITNESS_DB
      .prepare(`
        INSERT INTO recovery_tokens (id, user_id, token_hash, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?)
      `)
      .bind(resetTokenId, user.id, resetTokenHash, expiresAt, now)
      .run();

    // TODO: Send password reset email (#44)
    // Email would contain: https://view.witness.app/reset-password?token={resetToken}
    // For now, we log this for debugging (in dev only)
    const logger = getLogger(c);
    logger.info('auth.forgot_password', { userId: user.id, expiresIn: '15m' });
  }

  // Always return success (prevents email enumeration)
  return c.json({ success: true });
});

/**
 * POST /auth/recover
 * Verify recovery key and issue a password reset token
 *
 * Security:
 * - Rate limited to prevent brute force
 * - Recovery key verification uses constant-time comparison
 * - Reset token expires in 15 minutes
 * - Same error message for invalid email or recovery key (prevent enumeration)
 */
auth.post('/recover', async (c) => {
  let body: {
    email?: string;
    recovery_key?: string;
  };

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { email, recovery_key } = body;

  if (!email || !recovery_key) {
    return c.json({ error: 'Email and recovery key are required' }, 400);
  }

  // Normalize email
  const normalizedEmail = email.toLowerCase().trim();

  // Find user by email (include recovery_wrapped_master_key for key recovery)
  const user = await c.env.WITNESS_DB
    .prepare('SELECT id, recovery_key_hash, recovery_wrapped_master_key FROM users WHERE email = ?')
    .bind(normalizedEmail)
    .first<{ id: string; recovery_key_hash: string | null; recovery_wrapped_master_key: string | null }>();

  // Use same error message to prevent email enumeration
  if (!user || !user.recovery_key_hash) {
    // Simulate work to prevent timing attacks
    await hashRecoveryKey(recovery_key);
    return c.json({ error: 'Invalid email or recovery key' }, 401);
  }

  // Verify recovery key
  const isValid = await verifyRecoveryKey(recovery_key, user.recovery_key_hash);

  if (!isValid) {
    return c.json({ error: 'Invalid email or recovery key' }, 401);
  }

  // Generate reset token
  const resetToken = generateResetToken();
  const resetTokenHash = await hashResetToken(resetToken);
  const resetTokenId = generateUUID();
  const now = Date.now();
  const expiresAt = now + 15 * 60 * 1000; // 15 minutes

  // Store reset token
  await c.env.WITNESS_DB
    .prepare(`
      INSERT INTO recovery_tokens (id, user_id, token_hash, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `)
    .bind(resetTokenId, user.id, resetTokenHash, expiresAt, now)
    .run();

  // Return reset token and wrapped master key for key recovery
  // The client will:
  // 1. Unwrap master key using recovery key (on device)
  // 2. Derive new master key from new password (Argon2id, on device)
  // 3. Re-wrap per-video keys with new master key (on device)
  // 4. Send updated key metadata to server
  return c.json({
    reset_token: resetToken,
    expires_in: 900, // 15 minutes in seconds
    recovery_wrapped_master_key: user.recovery_wrapped_master_key, // May be null for old accounts
  });
});

/**
 * POST /auth/reset-password
 * Set a new password using a reset token
 *
 * D5=B simplification: Password protects zero key material, so password reset
 * only updates password_hash. No master_key_salt or key re-wrapping needed.
 * Both app users and web users follow the same path.
 */
auth.post('/reset-password', async (c) => {
  let body: {
    reset_token?: string;
    new_password?: string;
    recovery_key_hash?: string;           // New recovery key hash (optional)
    recovery_wrapped_master_key?: string; // Master key wrapped with recovery key (optional)
  };

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { reset_token, new_password, recovery_key_hash, recovery_wrapped_master_key } = body;

  // Validate required fields
  if (!reset_token || !new_password) {
    return c.json({ error: 'Reset token and new password are required' }, 400);
  }

  // Validate new password strength (bypassed in development)
  const passwordError = validatePassword(new_password, isDevelopment(c.env));
  if (passwordError) {
    return c.json({ error: passwordError }, 400);
  }

  const now = Date.now();

  // Hash the provided reset token
  const resetTokenHash = await hashResetToken(reset_token);

  // Find valid reset token
  const tokenRecord = await c.env.WITNESS_DB
    .prepare(`
      SELECT id, user_id, expires_at, used_at
      FROM recovery_tokens
      WHERE token_hash = ?
    `)
    .bind(resetTokenHash)
    .first<{ id: string; user_id: string; expires_at: number; used_at: number | null }>();

  if (!tokenRecord) {
    return c.json({ error: 'Invalid or expired reset token' }, 401);
  }

  // Check if token is expired
  if (tokenRecord.expires_at < now) {
    return c.json({ error: 'Reset token has expired' }, 401);
  }

  // Check if token was already used
  if (tokenRecord.used_at) {
    return c.json({ error: 'Reset token has already been used' }, 401);
  }

  // Hash new password
  const newPasswordHash = await hashPassword(new_password);

  // D5=B: Just update password hash (no key material to re-wrap)
  await c.env.WITNESS_DB
    .prepare(`
      UPDATE users
      SET password_hash = ?,
          recovery_key_hash = COALESCE(?, recovery_key_hash),
          recovery_wrapped_master_key = COALESCE(?, recovery_wrapped_master_key),
          updated_at = ?
      WHERE id = ?
    `)
    .bind(
      newPasswordHash,
      recovery_key_hash || null,
      recovery_wrapped_master_key || null,
      now,
      tokenRecord.user_id
    )
    .run();

  // Mark token as used
  await c.env.WITNESS_DB
    .prepare('UPDATE recovery_tokens SET used_at = ? WHERE id = ?')
    .bind(now, tokenRecord.id)
    .run();

  // Invalidate all existing refresh tokens (force re-login on all devices)
  await c.env.WITNESS_DB
    .prepare(`
      UPDATE refresh_tokens
      SET revoked_at = ?
      WHERE user_id = ? AND revoked_at IS NULL
    `)
    .bind(now, tokenRecord.user_id)
    .run();

  return c.json({ success: true });
});

/**
 * DELETE /auth/account
 * Delete user account and all associated data (GDPR/CCPA compliance)
 *
 * Security:
 * - Requires valid access token (user is authenticated)
 * - Requires password confirmation (prevent unauthorized deletion)
 *
 * Deletes:
 * - User record from users table
 * - All videos metadata
 * - All chunks from R2 bucket
 * - All refresh tokens
 * - All recovery tokens
 * - All inbox entries (where user is owner)
 * - All video_inbox_links entries (shares)
 * - All inbox_downloads
 * - Contact backups
 *
 * Note: Most deletions cascade via foreign keys, but R2 blobs must be deleted explicitly
 */
auth.delete('/account', authMiddleware, async (c) => {
  let body: {
    password?: string;
  };

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { password } = body;

  // Validate password is provided
  if (!password) {
    return c.json({ error: 'Password confirmation is required' }, 400);
  }

  const userId = c.get('userId');

  // Get user's password hash
  const user = await c.env.WITNESS_DB
    .prepare('SELECT password_hash, email FROM users WHERE id = ?')
    .bind(userId)
    .first<{ password_hash: string; email: string }>();

  if (!user) {
    return c.json({ error: 'User not found' }, 404);
  }

  // Verify password
  const passwordValid = await verifyPassword(password, user.password_hash);
  if (!passwordValid) {
    return c.json({ error: 'Incorrect password' }, 401);
  }

  // Password verified - proceed with deletion

  // 1. Get all videos to delete chunks from R2
  const videos = await c.env.WITNESS_DB
    .prepare('SELECT id FROM videos WHERE user_id = ?')
    .bind(userId)
    .all<{ id: string }>();

  // 2. For each video, get all chunks and delete from R2
  if (videos.results && videos.results.length > 0) {
    for (const video of videos.results) {
      const chunks = await c.env.WITNESS_DB
        .prepare('SELECT blob_key FROM chunks WHERE video_id = ?')
        .bind(video.id)
        .all<{ blob_key: string }>();

      // Delete chunks from R2
      if (chunks.results && chunks.results.length > 0) {
        const deletePromises = chunks.results.map(chunk =>
          c.env.CHUNKS_BUCKET.delete(chunk.blob_key)
        );
        await Promise.all(deletePromises);
      }
    }
  }

  // 3. Delete user record (cascades to most related tables via foreign keys)
  // Cascades automatically delete:
  // - refresh_tokens (FOREIGN KEY user_id ON DELETE CASCADE)
  // - recovery_tokens (FOREIGN KEY user_id ON DELETE CASCADE)
  // - videos (FOREIGN KEY user_id ON DELETE CASCADE)
  //   - chunks (FOREIGN KEY video_id ON DELETE CASCADE)
  //   - video_inbox_links (FOREIGN KEY video_id ON DELETE CASCADE)
  // - contact_backup_blob on users (deleted with user row)
  // - pin_sessions (FOREIGN KEY user_id ON DELETE CASCADE)
  // - recovery_sessions (FOREIGN KEY user_id ON DELETE CASCADE)
  await c.env.WITNESS_DB
    .prepare('DELETE FROM users WHERE id = ?')
    .bind(userId)
    .run();

  // Account successfully deleted
  return c.json({
    success: true,
    message: 'Account and all associated data have been permanently deleted',
  });
});

/**
 * POST /auth/pin/verify
 * Verify PIN for area-gate access (D20)
 *
 * Requires JWT auth. Body: { pin: string }
 * Verifies PIN against Argon2id hash with account-level rate limiting.
 * Returns D26 session token on success (task 5.1b).
 * See middleware/pin.ts for full implementation.
 */
auth.post('/pin/verify', authMiddleware, verifyPin);

/**
 * POST /auth/signout
 * Sign out with full PIN session invalidation (D26 door 3)
 *
 * Requires JWT auth + fresh PIN in body (requireFreshPin middleware).
 * Session tokens do NOT satisfy this — user must re-enter PIN.
 * Invalidates all active PIN sessions for the user (sign-out safety).
 *
 * Body: { pin: string, refresh_token?: string }
 */
auth.post('/signout', authMiddleware, requireFreshPin, async (c) => {
  const userId = c.get('userId');
  const now = Date.now();

  // Invalidate all PIN sessions for this user (D26 safety)
  await invalidateAllPinSessions(c.env.WITNESS_DB, userId);

  // Optionally revoke refresh token if provided
  let body: Record<string, unknown> = {};
  try {
    body = await c.req.json();
  } catch {
    // Body already consumed by requireFreshPin — re-parse may fail
    // That's fine; refresh_token is optional
  }

  if (body.refresh_token && typeof body.refresh_token === 'string') {
    await c.env.WITNESS_DB
      .prepare(`
        UPDATE refresh_tokens
        SET revoked_at = ?
        WHERE id = ? AND user_id = ? AND revoked_at IS NULL
      `)
      .bind(now, body.refresh_token, userId)
      .run();
  }

  const logger = getLogger(c);
  logger.info('auth.signout', { userId });

  return c.json({ success: true });
});

/**
 * POST /auth/pin/change
 * Change PIN (D26 door 4)
 *
 * Requires JWT auth + fresh PIN in body (requireFreshPin middleware).
 * Session tokens do NOT satisfy this — user must re-enter current PIN.
 *
 * Body: { pin: string, new_pin: string }
 */
auth.post('/pin/change', authMiddleware, requireFreshPin, async (c) => {
  const userId = c.get('userId');

  let body: Record<string, unknown> = {};
  try {
    body = await c.req.json();
  } catch {
    // Body already consumed by requireFreshPin — re-parse may fail
  }

  const newPin = body.new_pin;

  if (!newPin || typeof newPin !== 'string' || newPin.length === 0) {
    return c.json({ error: 'new_pin is required' }, 400);
  }

  if (newPin.length > 128) {
    return c.json({ error: 'Invalid PIN format' }, 400);
  }

  // Hash the new PIN
  const newPinHash = await hashPassword(newPin);
  const now = Date.now();

  await c.env.WITNESS_DB
    .prepare('UPDATE users SET pin_hash = ?, updated_at = ? WHERE id = ?')
    .bind(newPinHash, now, userId)
    .run();

  // Invalidate all PIN sessions (new PIN = new sessions).
  // PIN is already changed — if session invalidation fails, sessions expire in <=5 min.
  const logger = getLogger(c);
  try {
    await invalidateAllPinSessions(c.env.WITNESS_DB, userId);
  } catch (err) {
    logger.error('pin.change_session_invalidation_failed', err as Error, { userId });
  }

  logger.info('auth.pin_changed', { userId });

  return c.json({ success: true });
});

/**
 * POST /auth/pin/reset
 * Reset PIN after hard lockout using recovery reset token (D27)
 *
 * Requires JWT auth. Body: { reset_token: string, new_pin: string }
 *
 * Precondition: account must be in hard lockout (pin_attempts >= 10).
 * Verifies SHA-256(reset_token) against stored reset_token_hash (constant-time).
 * On match: hash new_pin with Argon2id, update pin_hash, reset counters.
 * On mismatch: generic error (oracle-safe — same error for wrong token and non-locked).
 * reset_token_hash is persistent — NOT deleted after use (D27).
 *
 * Security:
 * - Oracle-safe: identical error for wrong token, non-locked account, no reset_token_hash
 * - Constant-time comparison prevents timing side-channel
 * - PIN hash uses same Argon2id path as /auth/pin/verify
 */
auth.post('/pin/reset', authMiddleware, async (c) => {
  const logger = getLogger(c);
  const userId = c.get('userId');

  // ---- Parse and validate request body ----
  let body: Record<string, unknown>;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { reset_token, new_pin } = body;

  // Validate required fields
  if (!reset_token || typeof reset_token !== 'string') {
    return c.json({ error: 'reset_token is required' }, 400);
  }

  if (!new_pin || typeof new_pin !== 'string' || new_pin.length === 0) {
    return c.json({ error: 'new_pin is required' }, 400);
  }

  if (new_pin.length > 128) {
    return c.json({ error: 'Invalid PIN format' }, 400);
  }

  // ---- Fetch user state ----
  const user = await c.env.WITNESS_DB
    .prepare('SELECT pin_attempts, reset_token_hash FROM users WHERE id = ?')
    .bind(userId)
    .first<{
      pin_attempts: number;
      reset_token_hash: string | null;
    }>();

  if (!user) {
    // Defense-in-depth: JWT was valid but user row is gone
    logger.warn('pin.reset_user_not_found', { userId });
    return c.json({ error: 'Invalid reset credentials' }, 401);
  }

  // ---- Oracle-safe validation: check lockout AND token in constant time ----
  // We compute the SHA-256 hash of the provided token regardless of lockout
  // state, to prevent timing side-channel leaks about the account's state.

  const isLockedOut = (user.pin_attempts ?? 0) >= 10;

  // Compute SHA-256(reset_token) for comparison
  const encoder = new TextEncoder();
  const tokenData = encoder.encode(reset_token);
  const hashBuffer = await crypto.subtle.digest('SHA-256', tokenData);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const computedHash = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

  // Constant-time comparison against stored hash
  // If no reset_token_hash is stored, compare against a dummy to maintain timing
  const storedHash = user.reset_token_hash || '0'.repeat(64);
  const hasStoredHash = !!user.reset_token_hash;

  const tokenMatch = timingSafeEqual(computedHash, storedHash) && hasStoredHash;

  // Oracle-safe: reject if EITHER condition fails, with identical error
  if (!isLockedOut || !tokenMatch) {
    logger.info('pin.reset_rejected', { userId });
    return c.json({ error: 'Invalid reset credentials' }, 401);
  }

  // ---- Token verified + account is locked: perform reset ----

  // Hash the new PIN using the same Argon2id path as normal PIN verification
  const newPinHash = await hashPassword(new_pin);
  const now = Date.now();

  // Update pin_hash, reset counters, clear lockout — single atomic write
  const updateResult = await c.env.WITNESS_DB
    .prepare(`
      UPDATE users
      SET pin_hash = ?, pin_attempts = 0, pin_locked_until = NULL, updated_at = ?
      WHERE id = ?
    `)
    .bind(newPinHash, now, userId)
    .run();

  if (!updateResult.success || (updateResult.meta?.changes ?? 0) === 0) {
    logger.error('pin.reset_update_failed', new Error('DB write failed'), { userId });
    return c.json({ error: 'Internal server error' }, 500);
  }

  // Invalidate all existing PIN sessions (new PIN = new sessions).
  // PIN is already reset — if session invalidation fails, sessions expire in <=5 min.
  try {
    await invalidateAllPinSessions(c.env.WITNESS_DB, userId);
  } catch (err) {
    logger.error('pin.reset_session_invalidation_failed', err as Error, { userId });
  }

  logger.info('pin.reset_success', { userId });

  return c.json({ success: true });
});

export { auth as authRoutes };
