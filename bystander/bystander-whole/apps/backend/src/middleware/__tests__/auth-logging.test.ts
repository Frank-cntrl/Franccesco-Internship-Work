/**
 * Tests for structured logging in auth middleware failure paths
 *
 * CRITICAL CONSTRAINT: No user-correlatable metadata in logs.
 * Logs can be subpoenaed. User activity timelines are weaponizable
 * against DV survivors. Log failure TYPES and aggregate counts --
 * never userId on failure events.
 *
 * Tests verify:
 * 1. Each failure path produces a structured log entry with correct event name
 * 2. Log entries contain path, method, and reason fields
 * 3. Log entries NEVER contain userId, email, token value, or IP address
 * 4. The JWT_SECRET missing case uses structured logging (not raw console.error)
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { authMiddleware } from '../auth';
import { observabilityMiddleware } from '../../observability';
import type { Env, Variables } from '../../types/env';

/** Parsed log entries captured from console.log during tests */
interface CapturedLog {
  event: string;
  level: string;
  requestId?: string;
  data?: Record<string, unknown>;
  [key: string]: unknown;
}

/**
 * Helper: create a Hono app wired with observability + auth middleware,
 * and a protected route that returns 200 on success.
 */
function createTestApp(envBindings?: Partial<Env>) {
  const app = new Hono<{ Bindings: Env; Variables: Variables }>();

  // Observability middleware sets up the logger on context
  app.use('*', observabilityMiddleware());

  // Auth middleware is the system under test
  app.use('/protected/*', authMiddleware);

  app.get('/protected/resource', (c) => {
    return c.json({ ok: true });
  });

  return { app, env: envBindings };
}

/**
 * Helper: make a request with optional env bindings (third arg to app.request).
 */
function makeRequest(
  app: Hono<{ Bindings: Env; Variables: Variables }>,
  headers?: Record<string, string>,
  env?: Partial<Env>,
) {
  return app.request(
    '/protected/resource',
    headers ? { headers } : undefined,
    env ? (env as unknown as Env) : undefined,
  );
}

/**
 * Helper: extract structured log entries from console.log spy calls.
 * The Logger.emit() method calls console.log(JSON.stringify(entry)),
 * so each call arg is a JSON string.
 */
function getCapturedLogs(consoleSpy: ReturnType<typeof vi.spyOn>): CapturedLog[] {
  const logs: CapturedLog[] = [];
  for (const call of consoleSpy.mock.calls) {
    for (const arg of call) {
      if (typeof arg === 'string') {
        try {
          const parsed = JSON.parse(arg);
          if (parsed && typeof parsed === 'object' && parsed.event) {
            logs.push(parsed as CapturedLog);
          }
        } catch {
          // Not JSON -- ignore (e.g. raw console.error from old code path)
        }
      }
    }
  }
  return logs;
}

/**
 * Helper: find log entries matching a specific event prefix.
 */
function findAuthLogs(logs: CapturedLog[]): CapturedLog[] {
  return logs.filter(l => typeof l.event === 'string' && l.event.startsWith('auth.'));
}

/**
 * PII fields that must NEVER appear in any auth failure log entry.
 * This is the hard safety requirement for DV survivor protection.
 */
const FORBIDDEN_LOG_FIELDS = ['userId', 'email', 'token', 'ipAddress', 'ip', 'authorization'];

function assertNoPII(log: CapturedLog): void {
  for (const field of FORBIDDEN_LOG_FIELDS) {
    expect(log).not.toHaveProperty(field);
    if (log.data) {
      expect(log.data).not.toHaveProperty(field);
    }
  }
}

describe('Auth Middleware Structured Logging', () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleSpy.mockRestore();
  });

  describe('Missing authorization header', () => {
    it('produces auth.missing_header log entry', async () => {
      const { app } = createTestApp();

      const res = await makeRequest(app);

      expect(res.status).toBe(401);

      const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
      expect(authLogs.length).toBeGreaterThanOrEqual(1);

      const entry = authLogs.find(l => l.event === 'auth.missing_header');
      expect(entry).toBeDefined();
    });

    it('includes path and method in log entry', async () => {
      const { app } = createTestApp();

      const res = await makeRequest(app);
      expect(res.status).toBe(401);

      const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
      const entry = authLogs.find(l => l.event === 'auth.missing_header');
      expect(entry).toBeDefined();
      expect(entry!.data).toBeDefined();
      expect(entry!.data!.path).toBe('/protected/resource');
      expect(entry!.data!.method).toBe('GET');
    });

    it('includes a reason in log entry', async () => {
      const { app } = createTestApp();

      await makeRequest(app);

      const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
      const entry = authLogs.find(l => l.event === 'auth.missing_header');
      expect(entry).toBeDefined();
      expect(entry!.data!.reason).toBeDefined();
      expect(typeof entry!.data!.reason).toBe('string');
    });

    it('uses WARN level', async () => {
      const { app } = createTestApp();

      await makeRequest(app);

      const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
      const entry = authLogs.find(l => l.event === 'auth.missing_header');
      expect(entry).toBeDefined();
      expect(entry!.level).toBe('WARN');
    });

    it('contains no PII in log entry', async () => {
      const { app } = createTestApp();

      await makeRequest(app);

      const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
      for (const log of authLogs) {
        assertNoPII(log);
      }
    });
  });

  describe('Invalid authorization format (non-Bearer)', () => {
    it('produces auth.invalid_format log entry', async () => {
      const { app } = createTestApp();

      const res = await makeRequest(app, { Authorization: 'Basic dXNlcjpwYXNz' });

      expect(res.status).toBe(401);

      const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
      const entry = authLogs.find(l => l.event === 'auth.invalid_format');
      expect(entry).toBeDefined();
    });

    it('includes path and method in log entry', async () => {
      const { app } = createTestApp();

      await makeRequest(app, { Authorization: 'Basic dXNlcjpwYXNz' });

      const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
      const entry = authLogs.find(l => l.event === 'auth.invalid_format');
      expect(entry).toBeDefined();
      expect(entry!.data).toBeDefined();
      expect(entry!.data!.path).toBe('/protected/resource');
      expect(entry!.data!.method).toBe('GET');
    });

    it('uses WARN level', async () => {
      const { app } = createTestApp();

      await makeRequest(app, { Authorization: 'Basic dXNlcjpwYXNz' });

      const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
      const entry = authLogs.find(l => l.event === 'auth.invalid_format');
      expect(entry).toBeDefined();
      expect(entry!.level).toBe('WARN');
    });

    it('does NOT log the authorization header value', async () => {
      const { app } = createTestApp();

      await makeRequest(app, { Authorization: 'Basic dXNlcjpwYXNz' });

      const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
      for (const log of authLogs) {
        assertNoPII(log);
        // Verify the actual header value does not leak into the log
        const logStr = JSON.stringify(log);
        expect(logStr).not.toContain('dXNlcjpwYXNz');
      }
    });
  });

  describe('JWT_SECRET not configured', () => {
    // Provide env object with empty JWT_SECRET (not undefined env object)
    // so c.env exists but c.env.JWT_SECRET is falsy.
    const envWithoutSecret: Partial<Env> = { JWT_SECRET: '' } as Partial<Env>;

    it('produces auth.config_error log entry with ERROR level', async () => {
      const { app } = createTestApp();

      const res = await makeRequest(
        app,
        { Authorization: 'Bearer some-token-value' },
        envWithoutSecret,
      );

      expect(res.status).toBe(500);

      const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
      const entry = authLogs.find(l => l.event === 'auth.config_error');
      expect(entry).toBeDefined();
      expect(entry!.level).toBe('ERROR');
    });

    it('does NOT use raw console.error for JWT_SECRET missing', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const { app } = createTestApp();

        await makeRequest(
          app,
          { Authorization: 'Bearer some-token-value' },
          envWithoutSecret,
        );

        // The old code used console.error('JWT_SECRET not configured').
        // After our change, it should use structured logging only.
        const rawConsoleErrorCalls = consoleErrorSpy.mock.calls.filter(call =>
          call.some(arg => typeof arg === 'string' && arg.includes('JWT_SECRET'))
        );
        expect(rawConsoleErrorCalls.length).toBe(0);
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('includes path and method in log entry', async () => {
      const { app } = createTestApp();

      await makeRequest(
        app,
        { Authorization: 'Bearer some-token-value' },
        envWithoutSecret,
      );

      const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
      const entry = authLogs.find(l => l.event === 'auth.config_error');
      expect(entry).toBeDefined();
      expect(entry!.data!.path).toBe('/protected/resource');
      expect(entry!.data!.method).toBe('GET');
    });

    it('does NOT log the token value', async () => {
      const { app } = createTestApp();

      await makeRequest(
        app,
        { Authorization: 'Bearer secret-token-value-12345' },
        envWithoutSecret,
      );

      const allLogs = getCapturedLogs(consoleSpy);
      for (const log of allLogs) {
        const logStr = JSON.stringify(log);
        expect(logStr).not.toContain('secret-token-value-12345');
      }
    });

    it('contains no PII', async () => {
      const { app } = createTestApp();

      await makeRequest(
        app,
        { Authorization: 'Bearer some-token-value' },
        envWithoutSecret,
      );

      const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
      for (const log of authLogs) {
        assertNoPII(log);
      }
    });
  });

  describe('Token verification failed (invalid/expired token)', () => {
    const envWithSecret = { JWT_SECRET: 'test-secret-for-verification' } as Partial<Env>;

    it('produces auth.verification_failed log entry', async () => {
      const { app } = createTestApp();

      const res = await makeRequest(
        app,
        { Authorization: 'Bearer invalid.jwt.token' },
        envWithSecret,
      );

      expect(res.status).toBe(401);

      const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
      const entry = authLogs.find(l => l.event === 'auth.verification_failed');
      expect(entry).toBeDefined();
    });

    it('uses WARN level', async () => {
      const { app } = createTestApp();

      await makeRequest(
        app,
        { Authorization: 'Bearer invalid.jwt.token' },
        envWithSecret,
      );

      const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
      const entry = authLogs.find(l => l.event === 'auth.verification_failed');
      expect(entry).toBeDefined();
      expect(entry!.level).toBe('WARN');
    });

    it('includes path and method in log entry', async () => {
      const { app } = createTestApp();

      await makeRequest(
        app,
        { Authorization: 'Bearer invalid.jwt.token' },
        envWithSecret,
      );

      const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
      const entry = authLogs.find(l => l.event === 'auth.verification_failed');
      expect(entry).toBeDefined();
      expect(entry!.data!.path).toBe('/protected/resource');
      expect(entry!.data!.method).toBe('GET');
    });

    it('does NOT log userId even if extractable from expired token', async () => {
      const { app } = createTestApp();

      await makeRequest(
        app,
        { Authorization: 'Bearer invalid.jwt.token' },
        envWithSecret,
      );

      const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
      for (const log of authLogs) {
        assertNoPII(log);
      }
    });

    it('does NOT log the token value', async () => {
      const { app } = createTestApp();
      const sensitiveToken = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTk5OSJ9.fakesig';

      await makeRequest(
        app,
        { Authorization: `Bearer ${sensitiveToken}` },
        envWithSecret,
      );

      const allLogs = getCapturedLogs(consoleSpy);
      for (const log of allLogs) {
        const logStr = JSON.stringify(log);
        expect(logStr).not.toContain(sensitiveToken);
        expect(logStr).not.toContain('user-999');
      }
    });
  });

  describe('Log entry requestId', () => {
    it('all auth failure logs include requestId from observability context', async () => {
      const { app } = createTestApp();

      await makeRequest(app);

      const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
      expect(authLogs.length).toBeGreaterThanOrEqual(1);

      for (const log of authLogs) {
        expect(log.requestId).toBeDefined();
        expect(typeof log.requestId).toBe('string');
        expect(log.requestId!.length).toBeGreaterThan(0);
      }
    });
  });

  describe('Cross-cutting PII safety across all failure paths', () => {
    it('no auth failure log in any scenario contains forbidden fields', async () => {
      const { app } = createTestApp();

      const scenarios: { headers?: Record<string, string>; env?: Partial<Env> }[] = [
        // Missing header
        { headers: undefined, env: { JWT_SECRET: 'test' } as Partial<Env> },
        // Invalid format
        { headers: { Authorization: 'Basic abc' }, env: { JWT_SECRET: 'test' } as Partial<Env> },
        // Invalid token (with JWT_SECRET)
        { headers: { Authorization: 'Bearer bad.token.here' }, env: { JWT_SECRET: 'test' } as Partial<Env> },
        // Missing JWT_SECRET (env exists but JWT_SECRET is empty)
        { headers: { Authorization: 'Bearer some-token' }, env: { JWT_SECRET: '' } as Partial<Env> },
      ];

      for (const scenario of scenarios) {
        consoleSpy.mockClear();

        await makeRequest(app, scenario.headers, scenario.env);

        const authLogs = findAuthLogs(getCapturedLogs(consoleSpy));
        for (const log of authLogs) {
          assertNoPII(log);
        }
      }
    });
  });

  describe('Response codes and messages are unchanged', () => {
    it('still returns 401 with correct message for missing header', async () => {
      const { app } = createTestApp();
      const res = await makeRequest(app);
      expect(res.status).toBe(401);
      const body = await res.json();
      expect(body.error).toBe('Missing authorization header');
    });

    it('still returns 401 with correct message for invalid format', async () => {
      const { app } = createTestApp();
      const res = await makeRequest(app, { Authorization: 'Basic abc' });
      expect(res.status).toBe(401);
      const body = await res.json();
      expect(body.error).toBe('Invalid authorization header format');
    });

    it('still returns 500 with correct message for missing JWT_SECRET', async () => {
      const { app } = createTestApp();
      // Provide env object with empty JWT_SECRET so c.env exists
      const res = await makeRequest(
        app,
        { Authorization: 'Bearer some-token' },
        { JWT_SECRET: '' } as Partial<Env>,
      );
      expect(res.status).toBe(500);
      const body = await res.json();
      expect(body.error).toBe('Server configuration error');
    });

    it('still returns 401 with correct message for invalid token', async () => {
      const { app } = createTestApp();

      const res = await makeRequest(
        app,
        { Authorization: 'Bearer invalid.jwt.token' },
        { JWT_SECRET: 'test-secret' } as Partial<Env>,
      );
      expect(res.status).toBe(401);
      const body = await res.json();
      expect(body.error).toBe('Invalid or expired token');
    });
  });
});
