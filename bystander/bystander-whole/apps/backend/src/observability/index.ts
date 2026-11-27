/**
 * Observability Module for Witness Backend
 *
 * Provides comprehensive observability for Cloudflare Workers:
 * - Structured logging with request context
 * - Metrics collection (counters, gauges, histograms)
 * - Request timing middleware
 * - Error categorization
 * - Health check utilities
 *
 * Designed to work within Cloudflare Workers constraints:
 * - No persistent storage (metrics are per-request)
 * - Uses console.log for logging (captured by Cloudflare)
 * - Minimal memory footprint
 */

import { type Context, type Next } from 'hono';
import type { Env, Variables } from '../types/env';

// ============================================================
// Types
// ============================================================

export interface RequestContext {
  requestId: string;
  userId?: string;
  videoId?: string;
  chunkIndex?: number;
  method: string;
  path: string;
  startTime: number;
}

export interface LogEntry {
  timestamp: string;
  level: 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';
  event: string;
  requestId?: string;
  userId?: string;
  videoId?: string;
  chunkIndex?: number;
  durationMs?: number;
  data?: Record<string, unknown>;
  error?: {
    type: string;
    message: string;
    stack?: string;
  };
}

export interface MetricsCollector {
  counters: Map<string, number>;
  histograms: Map<string, number[]>;
  timings: Map<string, number>;
}

export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  checks: {
    database: boolean;
    storage: boolean;
    auth: boolean;
  };
  timestamp: number;
}

export type ErrorCategory =
  | 'AUTH_INVALID'
  | 'AUTH_EXPIRED'
  | 'AUTH_MISSING'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'STORAGE_ERROR'
  | 'DATABASE_ERROR'
  | 'CRYPTO_ERROR'
  | 'INTERNAL_ERROR'
  | 'CLIENT_ERROR'
  | 'UNKNOWN';

// ============================================================
// Logger Class
// ============================================================

export class Logger {
  private context: Partial<RequestContext> = {};

  constructor(initialContext?: Partial<RequestContext>) {
    if (initialContext) {
      this.context = initialContext;
    }
  }

  setContext(ctx: Partial<RequestContext>): void {
    this.context = { ...this.context, ...ctx };
  }

  clearContext(): void {
    this.context = {};
  }

  private formatLog(
    level: LogEntry['level'],
    event: string,
    data?: Record<string, unknown>,
    error?: Error
  ): LogEntry {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      event,
      requestId: this.context.requestId,
      userId: this.context.userId,
      videoId: this.context.videoId,
      chunkIndex: this.context.chunkIndex,
    };

    if (data) {
      entry.data = this.sanitizeData(data);
    }

    if (error) {
      entry.error = {
        type: error.name || 'Error',
        message: error.message,
        // Only include stack in non-production for privacy
        stack: process.env.NODE_ENV !== 'production' ? error.stack : undefined,
      };
    }

    if (this.context.startTime) {
      entry.durationMs = Date.now() - this.context.startTime;
    }

    return entry;
  }

  private sanitizeData(data: Record<string, unknown>): Record<string, unknown> {
    const sanitized: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(data)) {
      // Skip sensitive fields
      if (['password', 'token', 'secret', 'key', 'authorization'].some(s =>
        key.toLowerCase().includes(s)
      )) {
        // eslint-disable-next-line security/detect-object-injection -- key comes from Object.entries of internal log data, not user input
        sanitized[key] = '[REDACTED]';
        continue;
      }

      // Sanitize email-like values
      if (typeof value === 'string' && value.includes('@')) {
        // eslint-disable-next-line security/detect-object-injection -- key comes from Object.entries of internal log data, not user input
        sanitized[key] = value.replace(
          /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
          '[EMAIL]'
        );
        continue;
      }

      // Truncate long strings
      if (typeof value === 'string' && value.length > 500) {
        // eslint-disable-next-line security/detect-object-injection -- key comes from Object.entries of internal log data, not user input
        sanitized[key] = value.substring(0, 500) + '...[truncated]';
        continue;
      }

      // eslint-disable-next-line security/detect-object-injection -- key comes from Object.entries of internal log data, not user input
      sanitized[key] = value;
    }

    return sanitized;
  }

  private emit(entry: LogEntry): void {
    // Use structured JSON logging - captured by Cloudflare Workers Logpush
    // eslint-disable-next-line no-console -- required for structured logging in Workers
    console.log(JSON.stringify(entry));
  }

  debug(event: string, data?: Record<string, unknown>): void {
    const entry = this.formatLog('DEBUG', event, data);
    this.emit(entry);
  }

  info(event: string, data?: Record<string, unknown>): void {
    const entry = this.formatLog('INFO', event, data);
    this.emit(entry);
  }

  warn(event: string, data?: Record<string, unknown>, error?: Error): void {
    const entry = this.formatLog('WARN', event, data, error);
    this.emit(entry);
  }

  error(event: string, error: Error, data?: Record<string, unknown>): void {
    const entry = this.formatLog('ERROR', event, data, error);
    this.emit(entry);
  }
}

// ============================================================
// Metrics Class (per-request)
// ============================================================

export class Metrics {
  private counters = new Map<string, number>();
  private histograms = new Map<string, number[]>();
  private timers = new Map<string, number>();

  increment(name: string, value = 1): void {
    const current = this.counters.get(name) || 0;
    this.counters.set(name, current + value);
  }

  recordValue(name: string, value: number): void {
    const values = this.histograms.get(name) || [];
    values.push(value);
    this.histograms.set(name, values);
  }

  startTimer(name: string): void {
    this.timers.set(name, Date.now());
  }

  endTimer(name: string): number | null {
    const start = this.timers.get(name);
    if (!start) {return null;}

    const duration = Date.now() - start;
    this.timers.delete(name);
    this.recordValue(`${name}_ms`, duration);
    return duration;
  }

  getSnapshot(): MetricsCollector {
    return {
      counters: new Map(this.counters),
      histograms: new Map(this.histograms),
      timings: new Map(this.timers),
    };
  }

  toJSON(): Record<string, unknown> {
    const result: Record<string, unknown> = {};

    // Counters
    for (const [key, value] of this.counters) {
      result[`counter.${key}`] = value;
    }

    // Histogram stats
    for (const [key, values] of this.histograms) {
      if (values.length === 0) {continue;}

      const sorted = [...values].sort((a, b) => a - b);
      result[`histogram.${key}`] = {
        count: values.length,
        min: sorted[0],
        max: sorted[sorted.length - 1],
        avg: values.reduce((a, b) => a + b, 0) / values.length,
        p50: sorted[Math.floor(sorted.length * 0.5)],
        p95: sorted[Math.floor(sorted.length * 0.95)],
        p99: sorted[Math.floor(sorted.length * 0.99)],
      };
    }

    return result;
  }
}

// ============================================================
// Observability Context (attached to Hono context)
// ============================================================

export interface ObservabilityContext {
  logger: Logger;
  metrics: Metrics;
  requestId: string;
  startTime: number;
}

// ============================================================
// Middleware
// ============================================================

/**
 * Observability middleware for Hono.
 * Attaches logger and metrics to request context.
 */
export function observabilityMiddleware() {
  return async (
    c: Context<{ Bindings: Env; Variables: Variables }>,
    next: Next
  ) => {
    const requestId = c.req.header('X-Request-ID') || generateRequestId();
    const startTime = Date.now();

    // Create observability context
    const logger = new Logger({
      requestId,
      method: c.req.method,
      path: c.req.path,
      startTime,
    });

    const metrics = new Metrics();
    metrics.startTimer('request');

    // Attach to context
    c.set('logger' as keyof Variables, logger as unknown as string);
    c.set('metrics' as keyof Variables, metrics as unknown as string);
    c.set('requestId' as keyof Variables, requestId);
    c.set('startTime' as keyof Variables, startTime as unknown as string);

    // Log request start
    logger.info('request.start', {
      method: c.req.method,
      path: c.req.path,
      userAgent: c.req.header('User-Agent'),
      contentLength: c.req.header('Content-Length'),
    });

    try {
      await next();

      // Log request complete
      const duration = metrics.endTimer('request');
      logger.info('request.complete', {
        status: c.res.status,
        durationMs: duration,
      });

      // Add timing header
      c.res.headers.set('X-Request-ID', requestId);
      c.res.headers.set('X-Response-Time', `${duration}ms`);
    } catch (error) {
      const duration = metrics.endTimer('request');

      logger.error('request.error', error as Error, {
        status: 500,
        durationMs: duration,
      });

      metrics.increment('errors');

      throw error;
    }
  };
}

/**
 * Generate a unique request ID.
 */
function generateRequestId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);
  return `${timestamp}-${random}`;
}

// ============================================================
// Helper Functions
// ============================================================

/**
 * Get logger from Hono context.
 */
export function getLogger(c: Context<{ Bindings: Env; Variables: Variables }>): Logger {
  return (c.get('logger' as keyof Variables) as unknown as Logger) || new Logger();
}

/**
 * Get metrics from Hono context.
 */
export function getMetrics(c: Context<{ Bindings: Env; Variables: Variables }>): Metrics {
  return (c.get('metrics' as keyof Variables) as unknown as Metrics) || new Metrics();
}

/**
 * Categorize an error for logging/metrics.
 */
export function categorizeError(error: Error, statusCode?: number): ErrorCategory {
  const message = error.message.toLowerCase();

  if (statusCode === 401) {return 'AUTH_INVALID';}
  if (statusCode === 403) {return 'AUTH_EXPIRED';}
  if (statusCode === 404) {return 'NOT_FOUND';}
  if (statusCode === 429) {return 'RATE_LIMITED';}
  if (statusCode === 400) {return 'VALIDATION_ERROR';}

  if (message.includes('auth') || message.includes('token')) {return 'AUTH_INVALID';}
  if (message.includes('not found')) {return 'NOT_FOUND';}
  if (message.includes('database') || message.includes('d1')) {return 'DATABASE_ERROR';}
  if (message.includes('storage') || message.includes('r2')) {return 'STORAGE_ERROR';}
  if (message.includes('crypto') || message.includes('signature')) {return 'CRYPTO_ERROR';}

  if (statusCode && statusCode >= 400 && statusCode < 500) {return 'CLIENT_ERROR';}
  if (statusCode && statusCode >= 500) {return 'INTERNAL_ERROR';}

  return 'UNKNOWN';
}

/**
 * Time an async operation.
 */
export async function timeOperation<T>(
  name: string,
  metrics: Metrics,
  logger: Logger,
  operation: () => Promise<T>
): Promise<{ result: T; durationMs: number }> {
  metrics.startTimer(name);
  const start = Date.now();

  try {
    const result = await operation();
    const durationMs = metrics.endTimer(name) || Date.now() - start;

    logger.debug(`${name}.complete`, { durationMs });

    return { result, durationMs };
  } catch (error) {
    const durationMs = metrics.endTimer(name) || Date.now() - start;

    logger.error(`${name}.error`, error as Error, { durationMs });

    throw error;
  }
}

// ============================================================
// Specific Event Loggers
// ============================================================

export const events = {
  // Auth events
  authSignup: (logger: Logger, userId: string, hasPublicKey: boolean) => {
    logger.info('auth.signup', { userId, hasPublicKey });
  },

  authLogin: (logger: Logger, userId: string, success: boolean) => {
    logger.info('auth.login', { userId, success });
  },

  authLoginFailed: (logger: Logger, reason: string) => {
    logger.warn('auth.login_failed', { reason });
  },

  authRefresh: (logger: Logger, userId: string, success: boolean) => {
    logger.info('auth.refresh', { userId, success });
  },

  authTokenReuse: (logger: Logger, userId: string, tokenFamily: string) => {
    logger.warn('auth.token_reuse_detected', { userId, tokenFamily });
  },

  // Video events
  videoCreate: (logger: Logger, videoId: string, userId: string) => {
    logger.info('video.create', { videoId, userId });
  },

  videoComplete: (logger: Logger, videoId: string, totalChunks: number) => {
    logger.info('video.complete', { videoId, totalChunks });
  },

  videoDelete: (logger: Logger, videoId: string, chunksDeleted: number) => {
    logger.info('video.delete', { videoId, chunksDeleted });
  },

  // Chunk events
  chunkUploadStart: (
    logger: Logger,
    metrics: Metrics,
    videoId: string,
    chunkIndex: number,
    sizeBytes: number
  ) => {
    logger.setContext({ videoId, chunkIndex });
    logger.info('chunk.upload_start', { sizeBytes });
    metrics.increment('chunk.uploads');
    metrics.startTimer('chunk.upload');
  },

  chunkUploadComplete: (
    logger: Logger,
    metrics: Metrics,
    videoId: string,
    chunkIndex: number,
    sizeBytes: number,
    storageLatencyMs: number
  ) => {
    const uploadDuration = metrics.endTimer('chunk.upload');
    logger.info('chunk.upload_complete', {
      sizeBytes,
      storageLatencyMs,
      uploadDurationMs: uploadDuration,
    });
    metrics.recordValue('chunk.size_bytes', sizeBytes);
    metrics.recordValue('chunk.storage_latency_ms', storageLatencyMs);
  },

  chunkUploadFailed: (
    logger: Logger,
    metrics: Metrics,
    videoId: string,
    chunkIndex: number,
    error: string
  ) => {
    metrics.endTimer('chunk.upload');
    logger.warn('chunk.upload_failed', { error });
    metrics.increment('chunk.upload_failures');
  },

  // Share events
  videoShare: (logger: Logger, videoId: string, inboxCount: number) => {
    logger.info('video.share', { videoId, inboxCount });
  },

  // Emergency events
  emergencyAlert: (logger: Logger, userId: string, videoId: string, contactCount: number) => {
    logger.info('emergency.alert', { userId, videoId, contactCount });
  },

  // Database events
  dbQuery: (logger: Logger, metrics: Metrics, operation: string, table: string, durationMs: number) => {
    logger.debug('db.query', { operation, table, durationMs });
    metrics.recordValue('db.query_ms', durationMs);
  },

  dbError: (logger: Logger, operation: string, error: Error) => {
    logger.error('db.error', error, { operation });
  },

  // Storage events
  r2Upload: (logger: Logger, metrics: Metrics, key: string, sizeBytes: number, durationMs: number) => {
    logger.debug('r2.upload', { key, sizeBytes, durationMs });
    metrics.recordValue('r2.upload_bytes', sizeBytes);
    metrics.recordValue('r2.upload_ms', durationMs);
  },

  r2Download: (logger: Logger, metrics: Metrics, key: string, sizeBytes: number, durationMs: number) => {
    logger.debug('r2.download', { key, sizeBytes, durationMs });
    metrics.recordValue('r2.download_bytes', sizeBytes);
    metrics.recordValue('r2.download_ms', durationMs);
  },

  r2Delete: (logger: Logger, key: string) => {
    logger.debug('r2.delete', { key });
  },

  r2Error: (logger: Logger, operation: string, key: string, error: Error) => {
    logger.error('r2.error', error, { operation, key });
  },
};

// ============================================================
// Health Check
// ============================================================

export async function checkHealth(
  c: Context<{ Bindings: Env; Variables: Variables }>
): Promise<HealthStatus> {
  const checks = {
    database: false,
    storage: false,
    auth: false,
  };

  // Check database
  try {
    const result = await c.env.WITNESS_DB
      .prepare('SELECT 1')
      .first();
    checks.database = result !== null;
  } catch {
    checks.database = false;
  }

  // Check R2 storage (list operation is cheap)
  try {
    await c.env.CHUNKS_BUCKET.list({ limit: 1 });
    checks.storage = true;
  } catch {
    checks.storage = false;
  }

  // Check auth (JWT secret is configured)
  checks.auth = !!c.env.JWT_SECRET;

  const allHealthy = Object.values(checks).every(v => v);
  const anyHealthy = Object.values(checks).some(v => v);

  return {
    status: allHealthy ? 'healthy' : anyHealthy ? 'degraded' : 'unhealthy',
    checks,
    timestamp: Date.now(),
  };
}
