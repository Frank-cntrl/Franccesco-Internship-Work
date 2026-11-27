/**
 * Environment bindings for Witness Cloudflare Worker
 */

import type { Logger, Metrics } from '../observability';

export interface Env {
  // D1 Database
  WITNESS_DB: D1Database;

  // R2 Bucket for video chunks
  CHUNKS_BUCKET: R2Bucket;

  // Secrets (set via wrangler secret put)
  JWT_SECRET: string;

  // HMAC secret for share token email verification
  // Used for computing HMAC-SHA256(secret, email) to prevent rainbow table attacks
  SHARING_SECRET: string;

  // Environment identifier (set via wrangler.toml [vars] or wrangler secret)
  // Controls security feature enforcement. Defaults to 'development' if unset.
  ENVIRONMENT?: string;

  // Feature flag for library sharing (AM3: uses c.env, not process.env)
  LIBRARY_SHARING_ENABLED?: string;

  // Legacy: API key for backward compatibility during migration
  UPLOAD_API_KEY?: string;
}

/**
 * Variables added to request context by middleware
 */
export interface Variables {
  userId: string;
  logger?: Logger;
  metrics?: Metrics;
  requestId?: string;
  startTime?: number;
}
