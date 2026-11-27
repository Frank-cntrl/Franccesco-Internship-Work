/**
 * Security Headers Middleware
 *
 * Adds security headers to all responses to protect against common web vulnerabilities.
 * Designed for Cloudflare Workers / Hono framework.
 *
 * Headers implemented:
 * - Strict-Transport-Security (HSTS): Force HTTPS connections
 * - X-Content-Type-Options: Prevent MIME-sniffing
 * - X-Frame-Options: Prevent clickjacking
 * - Content-Security-Policy: Control resource loading
 * - X-XSS-Protection: Legacy XSS filter (for older browsers)
 * - Referrer-Policy: Control referrer information
 * - Permissions-Policy: Control browser features
 * - X-Permitted-Cross-Domain-Policies: Control Adobe cross-domain policies
 * - Cache-Control: Prevent caching of sensitive data
 */

import type { Context, Next } from 'hono';
import type { Env, Variables } from '../types/env';

/**
 * Security header configuration options
 */
export interface SecurityHeadersConfig {
  /**
   * Enable/disable HSTS. Default: true
   * Should be enabled in production, may disable for local development.
   */
  enableHSTS?: boolean;

  /**
   * HSTS max-age in seconds. Default: 31536000 (1 year)
   */
  hstsMaxAge?: number;

  /**
   * Include subdomains in HSTS. Default: true
   */
  hstsIncludeSubdomains?: boolean;

  /**
   * Enable HSTS preload. Default: false (requires careful consideration)
   */
  hstsPreload?: boolean;

  /**
   * Custom CSP directives to override defaults.
   * Pass null to disable CSP entirely.
   */
  contentSecurityPolicy?: Record<string, string> | null;

  /**
   * Custom Permissions-Policy directives.
   */
  permissionsPolicy?: Record<string, string>;

  /**
   * Enable X-XSS-Protection header. Default: true
   * Note: Deprecated in modern browsers but still useful for legacy support.
   */
  enableXSSProtection?: boolean;

  /**
   * Custom cache control for API responses. Default: 'no-store, no-cache, must-revalidate'
   */
  cacheControl?: string;
}

/**
 * Default Content-Security-Policy directives for an API backend.
 * These are restrictive by default since this is a pure API, not serving HTML.
 */
const DEFAULT_CSP_DIRECTIVES: Record<string, string> = {
  'default-src': "'none'",
  'frame-ancestors': "'none'",
  'form-action': "'none'",
  'base-uri': "'none'",
};

/**
 * Default Permissions-Policy directives.
 * Disables all browser features since this is an API backend.
 */
const DEFAULT_PERMISSIONS_POLICY: Record<string, string> = {
  'accelerometer': '()',
  'camera': '()',
  'geolocation': '()',
  'gyroscope': '()',
  'magnetometer': '()',
  'microphone': '()',
  'payment': '()',
  'usb': '()',
  'interest-cohort': '()', // Disable FLoC
};

/**
 * Build Content-Security-Policy header value from directives object.
 */
function buildCSP(directives: Record<string, string>): string {
  return Object.entries(directives)
    .map(([key, value]) => `${key} ${value}`)
    .join('; ');
}

/**
 * Build Permissions-Policy header value from directives object.
 */
function buildPermissionsPolicy(directives: Record<string, string>): string {
  return Object.entries(directives)
    .map(([key, value]) => `${key}=${value}`)
    .join(', ');
}

/**
 * Security headers middleware factory.
 *
 * Returns middleware that adds security headers to all responses.
 *
 * @example
 * // Basic usage with defaults
 * app.use('*', securityHeaders());
 *
 * @example
 * // Custom configuration
 * app.use('*', securityHeaders({
 *   enableHSTS: true,
 *   hstsMaxAge: 63072000, // 2 years
 *   hstsPreload: true,
 * }));
 */
export function securityHeaders(config: SecurityHeadersConfig = {}) {
  const {
    enableHSTS = true,
    hstsMaxAge = 31536000, // 1 year
    hstsIncludeSubdomains = true,
    hstsPreload = false,
    contentSecurityPolicy = DEFAULT_CSP_DIRECTIVES,
    permissionsPolicy = DEFAULT_PERMISSIONS_POLICY,
    enableXSSProtection = true,
    cacheControl = 'no-store, no-cache, must-revalidate',
  } = config;

  // Pre-build static header values for performance
  let hstsValue = '';
  if (enableHSTS) {
    hstsValue = `max-age=${hstsMaxAge}`;
    if (hstsIncludeSubdomains) {
      hstsValue += '; includeSubDomains';
    }
    if (hstsPreload) {
      hstsValue += '; preload';
    }
  }

  const cspValue = contentSecurityPolicy
    ? buildCSP({ ...DEFAULT_CSP_DIRECTIVES, ...contentSecurityPolicy })
    : null;

  const permissionsPolicyValue = buildPermissionsPolicy({
    ...DEFAULT_PERMISSIONS_POLICY,
    ...permissionsPolicy,
  });

  return async (
    c: Context<{ Bindings: Env; Variables: Variables }>,
    next: Next
  ) => {
    // Process the request first
    await next();

    // Add security headers to the response

    // HSTS - Force HTTPS connections
    // Only added when HTTPS is detected or in production
    // Cloudflare Workers always serve over HTTPS in production
    if (enableHSTS && hstsValue) {
      c.header('Strict-Transport-Security', hstsValue);
    }

    // Prevent MIME type sniffing
    c.header('X-Content-Type-Options', 'nosniff');

    // Prevent clickjacking - deny all framing
    c.header('X-Frame-Options', 'DENY');

    // Content Security Policy
    if (cspValue) {
      c.header('Content-Security-Policy', cspValue);
    }

    // XSS Protection (legacy, but still useful for older browsers)
    if (enableXSSProtection) {
      // mode=block is safer than sanitization which can introduce vulnerabilities
      c.header('X-XSS-Protection', '1; mode=block');
    }

    // Referrer Policy - Don't leak referrer to external sites
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');

    // Permissions Policy - Disable unnecessary browser features
    c.header('Permissions-Policy', permissionsPolicyValue);

    // Prevent Adobe cross-domain policy files from granting access
    c.header('X-Permitted-Cross-Domain-Policies', 'none');

    // Cache Control - Prevent caching of API responses
    // Important for authenticated endpoints to prevent credential leakage
    if (cacheControl) {
      c.header('Cache-Control', cacheControl);
    }

    // Prevent content type sniffing on downloads
    // Combined with X-Content-Type-Options for defense in depth
    c.header('X-Download-Options', 'noopen');
  };
}

/**
 * Get all security headers as an object.
 * Useful for testing or applying headers manually.
 */
export function getSecurityHeaders(config: SecurityHeadersConfig = {}): Record<string, string> {
  const {
    enableHSTS = true,
    hstsMaxAge = 31536000,
    hstsIncludeSubdomains = true,
    hstsPreload = false,
    contentSecurityPolicy = DEFAULT_CSP_DIRECTIVES,
    permissionsPolicy = DEFAULT_PERMISSIONS_POLICY,
    enableXSSProtection = true,
    cacheControl = 'no-store, no-cache, must-revalidate',
  } = config;

  const headers: Record<string, string> = {};

  // HSTS
  if (enableHSTS) {
    let hstsValue = `max-age=${hstsMaxAge}`;
    if (hstsIncludeSubdomains) {
      hstsValue += '; includeSubDomains';
    }
    if (hstsPreload) {
      hstsValue += '; preload';
    }
    headers['Strict-Transport-Security'] = hstsValue;
  }

  // Always-on headers
  headers['X-Content-Type-Options'] = 'nosniff';
  headers['X-Frame-Options'] = 'DENY';
  headers['Referrer-Policy'] = 'strict-origin-when-cross-origin';
  headers['X-Permitted-Cross-Domain-Policies'] = 'none';
  headers['X-Download-Options'] = 'noopen';

  // CSP
  if (contentSecurityPolicy) {
    headers['Content-Security-Policy'] = buildCSP({
      ...DEFAULT_CSP_DIRECTIVES,
      ...contentSecurityPolicy,
    });
  }

  // XSS Protection
  if (enableXSSProtection) {
    headers['X-XSS-Protection'] = '1; mode=block';
  }

  // Permissions Policy
  headers['Permissions-Policy'] = buildPermissionsPolicy({
    ...DEFAULT_PERMISSIONS_POLICY,
    ...permissionsPolicy,
  });

  // Cache Control
  if (cacheControl) {
    headers['Cache-Control'] = cacheControl;
  }

  return headers;
}

/**
 * List of all security header names for verification.
 */
export const SECURITY_HEADER_NAMES = [
  'Strict-Transport-Security',
  'X-Content-Type-Options',
  'X-Frame-Options',
  'Content-Security-Policy',
  'X-XSS-Protection',
  'Referrer-Policy',
  'Permissions-Policy',
  'X-Permitted-Cross-Domain-Policies',
  'Cache-Control',
  'X-Download-Options',
] as const;

export type SecurityHeaderName = (typeof SECURITY_HEADER_NAMES)[number];
