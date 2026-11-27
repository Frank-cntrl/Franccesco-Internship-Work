/**
 * Device Key Signature Middleware -- Task 5.2 (D16) + CTO Review F1/F4
 *
 * Two middleware variants:
 *   1. requireDeviceSignature (STRICT) — Ed25519 device sig only. No temp_token fallback.
 *      Used for destructive operations (DELETE /videos) where three-factor gate (D16) is mandatory.
 *
 *   2. requireDeviceSignatureOrTempToken (PERMISSIVE) — Ed25519 device sig OR valid temp_token.
 *      Used for recovery endpoints (blob storage, key registration) where new-device flow
 *      requires temp_token access before the device has registered a signing key.
 *
 * CTO Review F1: temp_token must NOT satisfy device signature for destructive operations.
 * A temp_token downgrades the three-factor delete gate (JWT + device sig + PIN) to two-factor
 * (JWT + temp_token + PIN) during the 5-min recovery window. This is unacceptable because
 * an attacker with password + recovery code could delete evidence during recovery.
 *
 * CTO Review F4: recovery.ts had a stub G2 middleware (non-empty check only). Now both
 * recovery.ts and index.ts use the real Ed25519 verification from this module.
 *
 * Expects authMiddleware to have already run (sets c.get('userId')).
 *
 * Security:
 *   - Ed25519 verification via verifyEd25519Signature() (Web Crypto)
 *   - SHA-256 of request body is the signed data (not the raw body)
 *   - Generic 403 errors -- no information leakage about failure reason
 *   - PRIVACY: Never log signatures, public keys, or token values
 *
 * Invariant: D16 (destructive operations require device key signature)
 */

import { type Context, type Next } from 'hono';
import { verifySignature } from '../services/signature';
import { getLogger } from '../observability';
import type { Env, Variables } from '../types/env';

// ============================================================================
// Failure Reason Types (for structured logging)
// ============================================================================

/** Granular failure reasons from verifyDeviceSig. */
type DeviceSigFailure = 'no_signing_key' | 'verification_failed';

/** Granular failure reasons from verifyTempToken. */
type TempTokenFailure = 'not_found' | 'invalidated' | 'expired';

/** Human-readable reason strings for device sig failures (used in structured logs). */
const DEVICE_SIG_FAILURE_REASONS: Record<DeviceSigFailure, string> = {
  no_signing_key: 'User has no registered signing public key',
  verification_failed: 'Device signature verification failed',
};

// ============================================================================
// Crypto Utilities
// ============================================================================

/**
 * Compute SHA-256 hash of data, returned as Base64.
 */
async function sha256Base64(data: Uint8Array): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return btoa(String.fromCharCode(...new Uint8Array(hashBuffer)));
}

/**
 * Compute SHA-256 hash of a string, returned as lowercase hex.
 * Used for temp token lookups.
 */
async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = new Uint8Array(hashBuffer);
  return Array.from(hashArray).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ============================================================================
// Shared: Device Signature Verification
// ============================================================================

/**
 * Verify Ed25519 device signature on request body.
 * Returns null if signature is valid, or a failure reason string.
 *
 * PRIVACY: Never log userId, signature value, or key material.
 */
async function verifyDeviceSig(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  deviceSig: string
): Promise<DeviceSigFailure | null> {
  const userId = c.get('userId');

  // Look up the user's signing public key
  const user = await c.env.WITNESS_DB
    .prepare('SELECT signing_public_key FROM users WHERE id = ?')
    .bind(userId)
    .first<{ signing_public_key: string | null }>();

  if (!user || !user.signing_public_key) {
    return 'no_signing_key';
  }

  // Read request body and compute SHA-256 hash
  const bodyText = await c.req.text();
  const bodyBytes = new TextEncoder().encode(bodyText);
  const bodyHashBase64 = await sha256Base64(bodyBytes);

  // Verify device signature on the body hash (Ed25519 or P-256, auto-detected)
  const valid = await verifySignature(
    bodyHashBase64,
    deviceSig,
    user.signing_public_key
  );

  return valid ? null : 'verification_failed';
}

/**
 * Verify temp_token against recovery_sessions.
 * Returns null if token is valid, or a failure reason string.
 *
 * PRIVACY: Never log userId or token values.
 */
async function verifyTempToken(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  tempToken: string
): Promise<TempTokenFailure | null> {
  const userId = c.get('userId');
  const tokenHash = await sha256Hex(tempToken);
  const now = Date.now();

  const session = await c.env.WITNESS_DB
    .prepare(`
      SELECT id, expires_at, invalidated_at
      FROM recovery_sessions
      WHERE user_id = ? AND token_hash = ?
    `)
    .bind(userId, tokenHash)
    .first<{
      id: string;
      expires_at: number;
      invalidated_at: number | null;
    }>();

  if (!session) return 'not_found';
  if (session.invalidated_at !== null) return 'invalidated';
  if (now > session.expires_at) return 'expired';

  return null;
}

// ============================================================================
// STRICT: requireDeviceSignature (device sig only, NO temp_token)
// ============================================================================

/**
 * STRICT middleware: requires a valid Ed25519 device key signature.
 * Does NOT accept temp_token fallback.
 *
 * Used for destructive operations (DELETE /videos) where the three-factor
 * gate must not be downgraded during the recovery window.
 *
 * CTO Review F1: This is the critical fix. Without this split, a temp_token
 * (obtainable with password + recovery code) could satisfy the device signature
 * requirement on DELETE, reducing the three-factor gate to two factors.
 */
export async function requireDeviceSignature(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  next: Next
): Promise<Response | undefined> {
  const logger = getLogger(c);
  const deviceSig = c.req.header('X-Device-Signature');

  if (!deviceSig || deviceSig.trim().length === 0) {
    logger.warn('device_sig.missing_header', {
      reason: 'X-Device-Signature header missing or empty',
      path: c.req.path,
    });
    return c.json({ error: 'Device signature required' }, 403);
  }

  const failure = await verifyDeviceSig(c, deviceSig);
  if (failure) {
    logger.warn(`device_sig.${failure}`, {
      reason: DEVICE_SIG_FAILURE_REASONS[failure],
      path: c.req.path,
    });
    return c.json({ error: 'Device signature verification failed' }, 403);
  }

  await next();
}

// ============================================================================
// PERMISSIVE: requireDeviceSignatureOrTempToken (device sig OR temp_token)
// ============================================================================

/**
 * PERMISSIVE middleware: requires either a valid Ed25519 device key signature
 * OR a valid temp_token from the recovery flow.
 *
 * Used for recovery endpoints (blob storage, key registration) where a
 * recovering device doesn't yet have a registered signing key.
 *
 * Device signature takes precedence when both headers are present.
 */
export async function requireDeviceSignatureOrTempToken(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  next: Next
): Promise<Response | undefined> {
  const logger = getLogger(c);
  const deviceSig = c.req.header('X-Device-Signature');
  const tempToken = c.req.header('X-Temp-Token');

  // Path 1: Device signature verification (takes precedence)
  if (deviceSig && deviceSig.trim().length > 0) {
    const failure = await verifyDeviceSig(c, deviceSig);
    if (failure) {
      logger.warn(`device_sig.${failure}`, {
        reason: DEVICE_SIG_FAILURE_REASONS[failure],
        path: c.req.path,
      });
      return c.json({ error: 'Device signature verification failed' }, 403);
    }
    await next();
    return;
  }

  // Path 2: Temp token fallback (new-device recovery flow)
  if (tempToken && tempToken.trim().length > 0) {
    const failure = await verifyTempToken(c, tempToken);
    if (failure) {
      const reasons: Record<TempTokenFailure, string> = {
        not_found: 'No matching recovery session found',
        invalidated: 'Recovery session has been invalidated',
        expired: 'Recovery session has expired',
      };
      logger.warn(`temp_token.${failure}`, {
        reason: reasons[failure],
        path: c.req.path,
      });
      return c.json({ error: 'Device signature or recovery token required' }, 403);
    }
    await next();
    return;
  }

  // Path 3: Neither header present
  logger.warn('device_sig.missing_credentials', {
    reason: 'Neither X-Device-Signature nor X-Temp-Token header present',
    path: c.req.path,
  });
  return c.json({ error: 'Device signature or recovery token required' }, 403);
}
