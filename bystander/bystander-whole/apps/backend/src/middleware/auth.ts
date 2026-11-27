/**
 * Authentication Middleware
 *
 * Validates JWT access tokens and extracts user ID for protected routes.
 *
 * CRITICAL: No user-correlatable metadata in failure logs.
 * Logs can be subpoenaed. User activity timelines are weaponizable
 * against DV survivors. We log failure TYPES and aggregate counts —
 * never userId, email, token values, or IP addresses on failure events.
 */

import { type Context, type Next } from 'hono';
import { verifyAccessToken } from '../services/auth';
import { getLogger } from '../observability';
import type { Env, Variables } from '../types/env';

/**
 * Middleware that requires a valid JWT access token.
 * On success, sets c.get('userId') with the authenticated user's ID.
 * On failure, returns 401 Unauthorized with structured logging.
 *
 * Logged fields per failure: event, reason, path, method, requestId.
 * NEVER logged: userId, email, token value, IP address, authorization header.
 */
export async function authMiddleware(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  next: Next
): Promise<Response | undefined> {
  const logger = getLogger(c);
  const authHeader = c.req.header('Authorization');

  if (!authHeader) {
    logger.warn('auth.missing_header', {
      reason: 'No Authorization header present',
      path: c.req.path,
      method: c.req.method,
    });
    return c.json({ error: 'Missing authorization header' }, 401);
  }

  if (!authHeader.startsWith('Bearer ')) {
    logger.warn('auth.invalid_format', {
      reason: 'Authorization header does not use Bearer scheme',
      path: c.req.path,
      method: c.req.method,
    });
    return c.json({ error: 'Invalid authorization header format' }, 401);
  }

  const token = authHeader.slice(7); // Remove "Bearer " prefix

  if (!token) {
    logger.warn('auth.missing_token', {
      reason: 'Bearer prefix present but token is empty',
      path: c.req.path,
      method: c.req.method,
    });
    return c.json({ error: 'Missing token' }, 401);
  }

  const jwtSecret = c.env.JWT_SECRET;
  if (!jwtSecret) {
    logger.error('auth.config_error', new Error('JWT_SECRET not configured'), {
      reason: 'JWT_SECRET environment variable is not set',
      path: c.req.path,
      method: c.req.method,
    });
    return c.json({ error: 'Server configuration error' }, 500);
  }

  const userId = await verifyAccessToken(token, jwtSecret);

  if (!userId) {
    logger.warn('auth.verification_failed', {
      reason: 'Token verification failed (invalid or expired)',
      path: c.req.path,
      method: c.req.method,
    });
    return c.json({ error: 'Invalid or expired token' }, 401);
  }

  // Set userId in context for route handlers
  c.set('userId', userId);

  await next();
}

/**
 * Optional auth middleware - doesn't fail if no token provided,
 * but sets userId if valid token is present.
 * Useful for endpoints that behave differently for authenticated vs anonymous users.
 */
export async function optionalAuthMiddleware(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  next: Next
): Promise<void> {
  const authHeader = c.req.header('Authorization');

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    const jwtSecret = c.env.JWT_SECRET;

    if (token && jwtSecret) {
      const userId = await verifyAccessToken(token, jwtSecret);
      if (userId) {
        c.set('userId', userId);
      }
    }
  }

  await next();
}
