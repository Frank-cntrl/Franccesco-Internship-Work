/**
 * Environment Configuration
 *
 * Reads the ENVIRONMENT variable from Cloudflare Worker bindings.
 * Defaults to 'development' if unset.
 *
 * Usage in route handlers (where `c.env` is available):
 *   import { getEnvironment, isProduction, isDevelopment } from '../config/environment';
 *   const env = getEnvironment(c.env);
 *   if (isDevelopment(c.env)) { ... }
 *
 * Usage in services (where Worker env is not available):
 *   Pass the result as a parameter from the route handler.
 */

export type Environment = 'development' | 'staging' | 'production';

/**
 * Read the ENVIRONMENT binding from the Worker env.
 * Returns 'development' if unset or unrecognized.
 * Logs a warning when ENVIRONMENT is unset — a deployed Worker without
 * the binding is a misconfiguration that causes security checks to
 * use development defaults.
 */
export function getEnvironment(env: { ENVIRONMENT?: string }): Environment {
  const raw = env?.ENVIRONMENT?.toLowerCase();
  if (raw === 'production') return 'production';
  if (raw === 'staging') return 'staging';
  if (!raw) {
    console.warn('ENVIRONMENT binding not set, defaulting to development');
  }
  return 'development';
}

/**
 * Returns true when ENVIRONMENT is explicitly 'development' or 'staging'.
 * Fail-closed: if ENVIRONMENT is unset, returns false (treat as production).
 * Use this for security-sensitive gates (e.g., signature verification skip)
 * where defaulting to "skip" on misconfiguration would be dangerous.
 */
export function isExplicitlyNonProduction(env: { ENVIRONMENT?: string }): boolean {
  const raw = env?.ENVIRONMENT?.toLowerCase();
  return raw === 'development' || raw === 'staging';
}

/**
 * Returns true when ENVIRONMENT is 'production'.
 */
export function isProduction(env: { ENVIRONMENT?: string }): boolean {
  return getEnvironment(env) === 'production';
}

/**
 * Returns true when ENVIRONMENT is 'development' (or unset).
 */
export function isDevelopment(env: { ENVIRONMENT?: string }): boolean {
  return getEnvironment(env) === 'development';
}
