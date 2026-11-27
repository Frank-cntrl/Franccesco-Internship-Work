/**
 * Waitlist Routes for Marketing Site
 *
 * POST /waitlist - Add email to beta waitlist
 * POST /waitlist/organization - Submit organization partnership inquiry
 *
 * Both endpoints are public. No application-level rate limiting (S10 — deferred to Cloudflare WAF/Durable Objects before Beta).
 * Pattern follows inbox.ts public endpoint style.
 */

import { Hono } from 'hono';
import { isValidEmail } from '../services/auth';
import { getLogger } from '../observability';
import type { Env, Variables } from '../types/env';

const waitlist = new Hono<{ Bindings: Env; Variables: Variables }>();

/**
 * POST /waitlist
 * Add email to beta waitlist
 *
 * Request: { email: string, source?: string }
 * Response: { success: true }
 *
 * Duplicate emails are idempotent (return success).
 */
waitlist.post('/', async (c) => {
  const logger = getLogger(c);

  let body: {
    email?: string;
    source?: string;
  };

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { email, source } = body;

  // Validate email
  if (!email) {
    return c.json({ error: 'Email is required' }, 400);
  }

  if (!isValidEmail(email)) {
    return c.json({ error: 'Invalid email format' }, 400);
  }

  // Normalize email
  const normalizedEmail = email.toLowerCase().trim();

  // Check if already on waitlist (idempotent)
  const existing = await c.env.WITNESS_DB
    .prepare('SELECT id FROM waitlist WHERE email = ?')
    .bind(normalizedEmail)
    .first<{ id: string }>();

  if (existing) {
    // Already on waitlist - return success (idempotent)
    return c.json({ success: true });
  }

  // Add to waitlist
  const id = crypto.randomUUID();
  const now = Date.now();

  await c.env.WITNESS_DB
    .prepare(`
      INSERT INTO waitlist (id, email, created_at, source)
      VALUES (?, ?, ?, ?)
    `)
    .bind(id, normalizedEmail, now, source || null)
    .run();

  logger.info('waitlist.signup', { source: source || 'direct' });

  return c.json({ success: true }, 201);
});

/**
 * POST /waitlist/organization
 * Submit organization partnership inquiry
 *
 * Request: {
 *   org_name: string,
 *   org_size?: string,
 *   contact_name: string,
 *   email: string,
 *   role?: string,
 *   interest?: string
 * }
 * Response: { success: true }
 */
waitlist.post('/organization', async (c) => {
  const logger = getLogger(c);

  let body: {
    org_name?: string;
    org_size?: string;
    contact_name?: string;
    email?: string;
    role?: string;
    interest?: string;
  };

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const { org_name, org_size, contact_name, email, role, interest } = body;

  // Validate required fields
  if (!org_name) {
    return c.json({ error: 'Organization name is required' }, 400);
  }

  if (!contact_name) {
    return c.json({ error: 'Contact name is required' }, 400);
  }

  if (!email) {
    return c.json({ error: 'Email is required' }, 400);
  }

  if (!isValidEmail(email)) {
    return c.json({ error: 'Invalid email format' }, 400);
  }

  // Normalize email
  const normalizedEmail = email.toLowerCase().trim();

  // Add inquiry
  const id = crypto.randomUUID();
  const now = Date.now();

  await c.env.WITNESS_DB
    .prepare(`
      INSERT INTO organization_inquiries (id, org_name, org_size, contact_name, email, role, interest, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .bind(
      id,
      org_name.trim(),
      org_size || null,
      contact_name.trim(),
      normalizedEmail,
      role || null,
      interest || null,
      now
    )
    .run();

  logger.info('waitlist.organization_inquiry', { org_name: org_name.trim(), interest: interest || 'general' });

  return c.json({ success: true }, 201);
});

export { waitlist as waitlistRoutes };
