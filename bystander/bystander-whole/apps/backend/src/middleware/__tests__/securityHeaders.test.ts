/**
 * Tests for Security Headers Middleware
 *
 * Verifies that all security headers are correctly applied to responses.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import {
  getSecurityHeaders,
  SECURITY_HEADER_NAMES,
  securityHeaders,
} from '../securityHeaders';
import type { SecurityHeadersConfig } from '../securityHeaders';
import type { Env, Variables } from '../../types/env';

describe('Security Headers Middleware', () => {
  let app: Hono<{ Bindings: Env; Variables: Variables }>;

  beforeEach(() => {
    app = new Hono<{ Bindings: Env; Variables: Variables }>();
  });

  describe('Default Configuration', () => {
    beforeEach(() => {
      app.use('*', securityHeaders());
      app.get('/test', (c) => c.json({ message: 'ok' }));
    });

    it('adds Strict-Transport-Security header', async () => {
      const res = await app.request('/test');

      expect(res.headers.get('Strict-Transport-Security')).toBe(
        'max-age=31536000; includeSubDomains'
      );
    });

    it('adds X-Content-Type-Options header', async () => {
      const res = await app.request('/test');

      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    });

    it('adds X-Frame-Options header', async () => {
      const res = await app.request('/test');

      expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    });

    it('adds Content-Security-Policy header', async () => {
      const res = await app.request('/test');

      const csp = res.headers.get('Content-Security-Policy');
      expect(csp).toBeTruthy();
      expect(csp).toContain("default-src 'none'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("form-action 'none'");
      expect(csp).toContain("base-uri 'none'");
    });

    it('adds X-XSS-Protection header', async () => {
      const res = await app.request('/test');

      expect(res.headers.get('X-XSS-Protection')).toBe('1; mode=block');
    });

    it('adds Referrer-Policy header', async () => {
      const res = await app.request('/test');

      expect(res.headers.get('Referrer-Policy')).toBe(
        'strict-origin-when-cross-origin'
      );
    });

    it('adds Permissions-Policy header', async () => {
      const res = await app.request('/test');

      const policy = res.headers.get('Permissions-Policy');
      expect(policy).toBeTruthy();
      expect(policy).toContain('camera=()');
      expect(policy).toContain('microphone=()');
      expect(policy).toContain('geolocation=()');
      expect(policy).toContain('interest-cohort=()');
    });

    it('adds X-Permitted-Cross-Domain-Policies header', async () => {
      const res = await app.request('/test');

      expect(res.headers.get('X-Permitted-Cross-Domain-Policies')).toBe('none');
    });

    it('adds Cache-Control header', async () => {
      const res = await app.request('/test');

      expect(res.headers.get('Cache-Control')).toBe(
        'no-store, no-cache, must-revalidate'
      );
    });

    it('adds X-Download-Options header', async () => {
      const res = await app.request('/test');

      expect(res.headers.get('X-Download-Options')).toBe('noopen');
    });

    it('applies headers to all HTTP methods', async () => {
      app.post('/test', (c) => c.json({ message: 'posted' }));
      app.put('/test', (c) => c.json({ message: 'put' }));
      app.delete('/test', (c) => c.json({ message: 'deleted' }));

      const methods = ['GET', 'POST', 'PUT', 'DELETE'];

      for (const method of methods) {
        const res = await app.request('/test', { method });
        expect(res.headers.get('X-Frame-Options')).toBe('DENY');
        expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
      }
    });

    it('applies headers to all status codes', async () => {
      app.get('/error', (c) => c.json({ error: 'Not found' }, 404));
      app.get('/server-error', (c) => c.json({ error: 'Server error' }, 500));

      const errorRes = await app.request('/error');
      expect(errorRes.status).toBe(404);
      expect(errorRes.headers.get('X-Frame-Options')).toBe('DENY');

      const serverErrorRes = await app.request('/server-error');
      expect(serverErrorRes.status).toBe(500);
      expect(serverErrorRes.headers.get('X-Frame-Options')).toBe('DENY');
    });
  });

  describe('HSTS Configuration', () => {
    it('allows disabling HSTS', async () => {
      app.use('*', securityHeaders({ enableHSTS: false }));
      app.get('/test', (c) => c.json({ message: 'ok' }));

      const res = await app.request('/test');

      expect(res.headers.get('Strict-Transport-Security')).toBeNull();
    });

    it('allows custom HSTS max-age', async () => {
      app.use('*', securityHeaders({ hstsMaxAge: 63072000 })); // 2 years
      app.get('/test', (c) => c.json({ message: 'ok' }));

      const res = await app.request('/test');

      expect(res.headers.get('Strict-Transport-Security')).toContain(
        'max-age=63072000'
      );
    });

    it('allows disabling includeSubDomains', async () => {
      app.use('*', securityHeaders({ hstsIncludeSubdomains: false }));
      app.get('/test', (c) => c.json({ message: 'ok' }));

      const res = await app.request('/test');

      const hsts = res.headers.get('Strict-Transport-Security');
      expect(hsts).not.toContain('includeSubDomains');
    });

    it('allows enabling preload', async () => {
      app.use('*', securityHeaders({ hstsPreload: true }));
      app.get('/test', (c) => c.json({ message: 'ok' }));

      const res = await app.request('/test');

      expect(res.headers.get('Strict-Transport-Security')).toContain('preload');
    });

    it('builds full HSTS header with all options', async () => {
      app.use(
        '*',
        securityHeaders({
          hstsMaxAge: 63072000,
          hstsIncludeSubdomains: true,
          hstsPreload: true,
        })
      );
      app.get('/test', (c) => c.json({ message: 'ok' }));

      const res = await app.request('/test');

      expect(res.headers.get('Strict-Transport-Security')).toBe(
        'max-age=63072000; includeSubDomains; preload'
      );
    });
  });

  describe('CSP Configuration', () => {
    it('allows custom CSP directives', async () => {
      app.use(
        '*',
        securityHeaders({
          contentSecurityPolicy: {
            'script-src': "'self'",
            'style-src': "'self' 'unsafe-inline'",
          },
        })
      );
      app.get('/test', (c) => c.json({ message: 'ok' }));

      const res = await app.request('/test');

      const csp = res.headers.get('Content-Security-Policy');
      expect(csp).toContain("script-src 'self'");
      expect(csp).toContain("style-src 'self' 'unsafe-inline'");
      // Should still have default directives
      expect(csp).toContain("default-src 'none'");
    });

    it('allows disabling CSP', async () => {
      app.use('*', securityHeaders({ contentSecurityPolicy: null }));
      app.get('/test', (c) => c.json({ message: 'ok' }));

      const res = await app.request('/test');

      expect(res.headers.get('Content-Security-Policy')).toBeNull();
    });

    it('allows overriding default CSP directives', async () => {
      app.use(
        '*',
        securityHeaders({
          contentSecurityPolicy: {
            'default-src': "'self'",
          },
        })
      );
      app.get('/test', (c) => c.json({ message: 'ok' }));

      const res = await app.request('/test');

      const csp = res.headers.get('Content-Security-Policy');
      expect(csp).toContain("default-src 'self'");
      expect(csp).not.toContain("default-src 'none'");
    });
  });

  describe('XSS Protection Configuration', () => {
    it('allows disabling X-XSS-Protection', async () => {
      app.use('*', securityHeaders({ enableXSSProtection: false }));
      app.get('/test', (c) => c.json({ message: 'ok' }));

      const res = await app.request('/test');

      expect(res.headers.get('X-XSS-Protection')).toBeNull();
    });
  });

  describe('Permissions Policy Configuration', () => {
    it('allows custom permissions policy', async () => {
      app.use(
        '*',
        securityHeaders({
          permissionsPolicy: {
            'fullscreen': '(self)',
            'payment': '()', // Explicitly deny
          },
        })
      );
      app.get('/test', (c) => c.json({ message: 'ok' }));

      const res = await app.request('/test');

      const policy = res.headers.get('Permissions-Policy');
      expect(policy).toContain('fullscreen=(self)');
      expect(policy).toContain('payment=()');
    });

    it('merges custom policy with defaults', async () => {
      app.use(
        '*',
        securityHeaders({
          permissionsPolicy: {
            'fullscreen': '(self)',
          },
        })
      );
      app.get('/test', (c) => c.json({ message: 'ok' }));

      const res = await app.request('/test');

      const policy = res.headers.get('Permissions-Policy');
      expect(policy).toContain('fullscreen=(self)');
      // Default directives should still be present
      expect(policy).toContain('camera=()');
      expect(policy).toContain('microphone=()');
    });
  });

  describe('Cache Control Configuration', () => {
    it('allows custom cache control', async () => {
      app.use('*', securityHeaders({ cacheControl: 'private, max-age=0' }));
      app.get('/test', (c) => c.json({ message: 'ok' }));

      const res = await app.request('/test');

      expect(res.headers.get('Cache-Control')).toBe('private, max-age=0');
    });

    it('allows disabling cache control header', async () => {
      app.use('*', securityHeaders({ cacheControl: '' }));
      app.get('/test', (c) => c.json({ message: 'ok' }));

      const res = await app.request('/test');

      // Empty string means don't set the header
      expect(res.headers.get('Cache-Control')).toBeNull();
    });
  });
});

describe('getSecurityHeaders Helper', () => {
  it('returns all default headers as object', () => {
    const headers = getSecurityHeaders();

    expect(headers['Strict-Transport-Security']).toBe(
      'max-age=31536000; includeSubDomains'
    );
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Content-Security-Policy']).toBeTruthy();
    expect(headers['X-XSS-Protection']).toBe('1; mode=block');
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['Permissions-Policy']).toBeTruthy();
    expect(headers['X-Permitted-Cross-Domain-Policies']).toBe('none');
    expect(headers['Cache-Control']).toBe('no-store, no-cache, must-revalidate');
    expect(headers['X-Download-Options']).toBe('noopen');
  });

  it('respects configuration options', () => {
    const headers = getSecurityHeaders({
      enableHSTS: false,
      enableXSSProtection: false,
    });

    expect(headers['Strict-Transport-Security']).toBeUndefined();
    expect(headers['X-XSS-Protection']).toBeUndefined();
    // Other headers should still be present
    expect(headers['X-Frame-Options']).toBe('DENY');
  });

  it('matches middleware output', async () => {
    const config: SecurityHeadersConfig = {
      hstsMaxAge: 63072000,
      hstsPreload: true,
    };

    const expectedHeaders = getSecurityHeaders(config);

    const app = new Hono<{ Bindings: Env; Variables: Variables }>();
    app.use('*', securityHeaders(config));
    app.get('/test', (c) => c.json({ message: 'ok' }));

    const res = await app.request('/test');

    // Verify key headers match
    expect(res.headers.get('Strict-Transport-Security')).toBe(
      expectedHeaders['Strict-Transport-Security']
    );
    expect(res.headers.get('X-Frame-Options')).toBe(
      expectedHeaders['X-Frame-Options']
    );
  });
});

describe('SECURITY_HEADER_NAMES', () => {
  it('includes all security headers', () => {
    expect(SECURITY_HEADER_NAMES).toContain('Strict-Transport-Security');
    expect(SECURITY_HEADER_NAMES).toContain('X-Content-Type-Options');
    expect(SECURITY_HEADER_NAMES).toContain('X-Frame-Options');
    expect(SECURITY_HEADER_NAMES).toContain('Content-Security-Policy');
    expect(SECURITY_HEADER_NAMES).toContain('X-XSS-Protection');
    expect(SECURITY_HEADER_NAMES).toContain('Referrer-Policy');
    expect(SECURITY_HEADER_NAMES).toContain('Permissions-Policy');
    expect(SECURITY_HEADER_NAMES).toContain('X-Permitted-Cross-Domain-Policies');
    expect(SECURITY_HEADER_NAMES).toContain('Cache-Control');
    expect(SECURITY_HEADER_NAMES).toContain('X-Download-Options');
  });

  it('has correct count of headers', () => {
    expect(SECURITY_HEADER_NAMES.length).toBe(10);
  });
});

describe('Security Best Practices', () => {
  let app: Hono<{ Bindings: Env; Variables: Variables }>;

  beforeEach(() => {
    app = new Hono<{ Bindings: Env; Variables: Variables }>();
    app.use('*', securityHeaders());
    app.get('/test', (c) => c.json({ message: 'ok' }));
  });

  it('prevents clickjacking with X-Frame-Options DENY', async () => {
    const res = await app.request('/test');

    // DENY is more restrictive than SAMEORIGIN
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
  });

  it('prevents MIME sniffing', async () => {
    const res = await app.request('/test');

    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('enables XSS filter in blocking mode', async () => {
    const res = await app.request('/test');

    // mode=block is safer than mode=1 which can enable attack vectors
    expect(res.headers.get('X-XSS-Protection')).toBe('1; mode=block');
  });

  it('restricts referrer to same-origin for cross-origin requests', async () => {
    const res = await app.request('/test');

    // strict-origin-when-cross-origin is a good balance of privacy and functionality
    expect(res.headers.get('Referrer-Policy')).toBe(
      'strict-origin-when-cross-origin'
    );
  });

  it('disables FLoC/Topics API via Permissions-Policy', async () => {
    const res = await app.request('/test');

    const policy = res.headers.get('Permissions-Policy');
    expect(policy).toContain('interest-cohort=()');
  });

  it('prevents caching of sensitive data', async () => {
    const res = await app.request('/test');

    const cacheControl = res.headers.get('Cache-Control');
    expect(cacheControl).toContain('no-store');
    expect(cacheControl).toContain('no-cache');
  });

  it('has restrictive CSP by default for API backend', async () => {
    const res = await app.request('/test');

    const csp = res.headers.get('Content-Security-Policy');
    // API backend should have very restrictive CSP
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'none'");
  });
});

describe('Integration with Other Middleware', () => {
  it('security headers are applied after route handlers', async () => {
    const app = new Hono<{ Bindings: Env; Variables: Variables }>();

    app.use('*', securityHeaders());
    app.get('/custom', (c) => {
      // Route handler sets a custom header
      c.header('X-Custom', 'value');
      return c.json({ message: 'ok' });
    });

    const res = await app.request('/custom');

    // Both custom and security headers should be present
    expect(res.headers.get('X-Custom')).toBe('value');
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
  });

  it('works with multiple middleware', async () => {
    const app = new Hono<{ Bindings: Env; Variables: Variables }>();

    // First middleware
    app.use('*', async (c, next) => {
      c.header('X-First', 'first');
      await next();
    });

    // Security headers
    app.use('*', securityHeaders());

    // Last middleware
    app.use('*', async (c, next) => {
      c.header('X-Last', 'last');
      await next();
    });

    app.get('/test', (c) => c.json({ message: 'ok' }));

    const res = await app.request('/test');

    expect(res.headers.get('X-First')).toBe('first');
    expect(res.headers.get('X-Last')).toBe('last');
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
  });
});
