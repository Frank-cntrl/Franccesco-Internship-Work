/**
 * Shared Test Helpers for Miniflare-backed Integration Tests
 *
 * Provides reusable infrastructure for writing REAL HTTP tests against
 * Miniflare D1 + Hono app.request(). Extracted and generalized from
 * integration-backend.test.ts.
 *
 * Usage:
 *   import { createTestEnv, applySchema, seedUser, seedPinSession, ... } from './test-helpers';
 *
 *   let env: TestEnv;
 *   beforeAll(async () => {
 *     env = await createTestEnv();
 *     await applySchema(env.db);
 *   }, 30000);
 *   afterAll(async () => { await env.cleanup(); }, 10000);
 *
 * PRIVACY: No real email addresses, PII, or credentials. All test data
 * uses opaque identifiers.
 */

import { Miniflare } from 'miniflare';
import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { generateAccessToken, hashPassword } from '../../services/auth';
import { computeHmac } from '../../services/hmac';
import app from '../../index';

// ============================================================================
// Constants
// ============================================================================

/** Default JWT secret for test environments. */
export const TEST_JWT_SECRET = 'test-jwt-secret-integration-12345';

/** Default HMAC sharing secret for test environments. */
export const TEST_SHARING_SECRET = 'test-sharing-secret-integration';

/** Default test PIN value. */
export const TEST_PIN = '1234';

// ============================================================================
// Types
// ============================================================================

/** Hono env bindings shape returned by createTestEnv. */
export interface TestBindings {
  WITNESS_DB: D1Database;
  CHUNKS_BUCKET: R2Bucket;
  JWT_SECRET: string;
  SHARING_SECRET: string;
  ENVIRONMENT: string;
}

/** Return type of createTestEnv(). */
export interface TestEnv {
  /** Hono-compatible env bindings to pass to app.request(). */
  env: TestBindings;
  /** Direct D1 database handle for seeding and assertions. */
  db: D1Database;
  /** Direct R2 bucket handle for seeding and assertions. */
  r2: R2Bucket;
  /** Call to dispose Miniflare resources. */
  cleanup: () => Promise<void>;
}

/** Overrides accepted by seedUser(). */
export interface SeedUserOverrides {
  id?: string;
  email?: string;
  pinHash?: string | null;
  pinAttempts?: number;
  pinLockedUntil?: number | null;
  signingPublicKey?: string;
  x25519Pubkey?: string;
  libraryKeyBlob?: string | null;
  contactBackupBlob?: string | null;
  contactBackupVersion?: number;
  blobAuthTokenHash?: string | null;
  resetTokenHash?: string | null;
}

/** Return type of seedUser(). */
export interface SeededUser {
  id: string;
  email: string;
  token: string;
  pinHash: string | null;
}

/** Overrides accepted by seedInbox(). */
export interface SeedInboxOverrides {
  id?: string;
  locator?: string;
  revokeTokenHash?: string;
  claimed?: number;
  createdAt?: number;
}

/** Return type of seedInbox(). */
export interface SeededInbox {
  id: string;
  locator: string;
  revokeTokenHash: string;
}

/** Options for seedPinSession(). */
export interface SeedPinSessionOptions {
  lastActivity?: number;
  invalidated?: boolean;
}

/** Options for seedRecoverySession(). */
export interface SeedRecoverySessionOptions {
  expiresAt?: number;
  invalidated?: boolean;
}

/** Overrides accepted by seedVideo(). */
export interface SeedVideoOverrides {
  id?: string;
  status?: string;
  wrappedVideoKey?: string | null;
  clientId?: string | null;
}

/** Return type of seedVideo(). */
export interface SeededVideo {
  videoId: string;
}

// ============================================================================
// Environment Setup
// ============================================================================

/**
 * Create a Miniflare instance with D1 + R2 bindings and return test handles.
 *
 * The caller is responsible for calling `cleanup()` in afterAll().
 *
 * @example
 * ```ts
 * let env: TestEnv;
 * beforeAll(async () => { env = await createTestEnv(); await applySchema(env.db); }, 30000);
 * afterAll(async () => { await env.cleanup(); }, 10000);
 * ```
 */
export async function createTestEnv(): Promise<TestEnv> {
  const mf = new Miniflare({
    modules: true,
    script: 'export default { fetch() { return new Response("ok"); } }',
    d1Databases: { WITNESS_DB: 'test-db' },
    r2Buckets: { CHUNKS_BUCKET: 'test-bucket' },
  });

  const db = await mf.getD1Database('WITNESS_DB') as unknown as D1Database;
  const r2 = await mf.getR2Bucket('CHUNKS_BUCKET') as unknown as R2Bucket;

  const env: TestBindings = {
    WITNESS_DB: db,
    CHUNKS_BUCKET: r2,
    JWT_SECRET: TEST_JWT_SECRET,
    SHARING_SECRET: TEST_SHARING_SECRET,
    ENVIRONMENT: 'development',
  };

  return {
    env,
    db,
    r2,
    cleanup: () => mf.dispose(),
  };
}

/**
 * Apply the full database schema to a fresh D1 instance.
 *
 * Uses schema.sql (final state) rather than incremental migrations.
 * Splits statements individually because Miniflare's exec() has bugs
 * with complex multi-statement SQL.
 *
 * Also creates the invite_codes table used by the auth register flow
 * (not in schema.sql base).
 */
export async function applySchema(database: D1Database): Promise<void> {
  const schemaPath = resolve(__dirname, '../../../schema.sql');
  const schema = readFileSync(schemaPath, 'utf-8');

  // Strip SQL line-level -- comments
  const cleanedSchema = schema
    .split('\n')
    .map(line => {
      const commentIdx = line.indexOf('--');
      if (commentIdx >= 0) {
        return line.slice(0, commentIdx);
      }
      return line;
    })
    .join('\n');

  // Split into individual statements and run each via prepare().run()
  const stmts = cleanedSchema.split(';').map(s => s.trim()).filter(s => s.length > 0);
  for (const stmt of stmts) {
    await database.prepare(stmt).run();
  }

  // invite_codes table (used by auth register flow, not in schema.sql base)
  await database.prepare(`
    CREATE TABLE IF NOT EXISTS invite_codes (
      code TEXT PRIMARY KEY,
      max_uses INTEGER DEFAULT 100,
      use_count INTEGER DEFAULT 0,
      expires_at INTEGER
    )
  `).run();
}

// ============================================================================
// Seed Helpers
// ============================================================================

let userCounter = 0;

/**
 * Seed a test user in the database and return their ID, email, JWT, and PIN hash.
 *
 * All fields have sensible defaults. Override any field via the overrides parameter.
 * User IDs and emails are unique per call (counter + timestamp).
 *
 * The JWT is generated using the test JWT secret constant and is valid for 15 minutes.
 */
export async function seedUser(
  db: D1Database,
  overrides: SeedUserOverrides = {}
): Promise<SeededUser> {
  userCounter++;
  const id = overrides.id ?? `user-integ-${userCounter}-${Date.now()}`;
  const email = overrides.email ?? `integ-${userCounter}-${Date.now()}@test.local`;
  const passwordHash = await hashPassword('testpassword');
  const pinHash = overrides.pinHash !== undefined
    ? overrides.pinHash
    : await hashPassword(TEST_PIN);
  const now = Date.now();

  await db.prepare(`
    INSERT INTO users (
      id, email, password_hash, pin_hash, pin_attempts, pin_locked_until,
      signing_public_key, x25519_pubkey,
      blob_auth_token_hash, library_key_blob, contact_backup_blob, contact_backup_version,
      reset_token_hash, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    id, email, passwordHash,
    pinHash,
    overrides.pinAttempts ?? 0,
    overrides.pinLockedUntil ?? null,
    overrides.signingPublicKey ?? 'test-signing-pubkey',
    overrides.x25519Pubkey ?? 'test-x25519-pubkey',
    overrides.blobAuthTokenHash ?? null,
    overrides.libraryKeyBlob ?? null,
    overrides.contactBackupBlob ?? null,
    overrides.contactBackupVersion ?? 0,
    overrides.resetTokenHash ?? null,
    now, now,
  ).run();

  const { token } = await generateAccessToken(id, TEST_JWT_SECRET);
  return { id, email, token, pinHash };
}

/**
 * Seed a valid PIN session for a user. Returns the raw (unhashed) session token.
 *
 * The raw token should be sent as the X-Pin-Session-Token header. The DB stores
 * a SHA-256 hash of the token -- matching the production verification path.
 */
export async function seedPinSession(
  db: D1Database,
  userId: string,
  opts: SeedPinSessionOptions = {}
): Promise<string> {
  const sessionId = crypto.randomUUID();
  const rawToken = crypto.randomUUID();
  const tokenHash = await sha256Hex(rawToken);
  const now = Date.now();

  await db.prepare(`
    INSERT INTO pin_sessions (session_id, user_id, token_hash, created_at, last_activity, invalidated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).bind(
    sessionId,
    userId,
    tokenHash,
    now,
    opts.lastActivity ?? now,
    opts.invalidated ? now : null,
  ).run();

  return rawToken;
}

/**
 * Seed a valid recovery session for a user. Returns the raw (unhashed) temp token.
 *
 * The raw token should be sent as the X-Temp-Token header. The DB stores
 * a SHA-256 hash of the token -- matching the production verification path.
 */
export async function seedRecoverySession(
  db: D1Database,
  userId: string,
  opts: SeedRecoverySessionOptions = {}
): Promise<string> {
  const sessionId = crypto.randomUUID();
  const rawToken = crypto.randomUUID();
  const tokenHash = await sha256Hex(rawToken);
  const now = Date.now();
  const expiresAt = opts.expiresAt ?? (now + 300_000); // 5 minutes default

  await db.prepare(`
    INSERT INTO recovery_sessions (id, user_id, token_hash, created_at, expires_at, invalidated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).bind(
    sessionId,
    userId,
    tokenHash,
    now,
    expiresAt,
    opts.invalidated ? now : null,
  ).run();

  return rawToken;
}

/**
 * Seed an anonymous inbox. Returns the inbox ID, locator, and revoke token hash.
 */
export async function seedInbox(
  db: D1Database,
  overrides: SeedInboxOverrides = {}
): Promise<SeededInbox> {
  const id = overrides.id ?? crypto.randomUUID();
  const locator = overrides.locator ?? `loc-${crypto.randomUUID().slice(0, 16)}`;
  const revokeTokenHash = overrides.revokeTokenHash ?? 'test-revoke-hash';
  const now = overrides.createdAt ?? Date.now();

  await db.prepare(`
    INSERT INTO inboxes (id, locator, revoke_token_hash, claimed, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).bind(
    id,
    locator,
    revokeTokenHash,
    overrides.claimed ?? 0,
    now,
  ).run();

  return { id, locator, revokeTokenHash };
}

/**
 * Seed a video owned by a user. Returns the video ID.
 *
 * Defaults: status='complete', wrappedVideoKey=null. Override any field.
 */
export async function seedVideo(
  db: D1Database,
  userId: string,
  overrides: SeedVideoOverrides = {}
): Promise<SeededVideo> {
  const videoId = overrides.id ?? crypto.randomUUID();
  const now = Date.now();

  await db.prepare(`
    INSERT INTO videos (id, user_id, status, wrapped_video_key, created_at, completed_at, total_chunks, client_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    videoId,
    userId,
    overrides.status ?? 'complete',
    overrides.wrappedVideoKey ?? null,
    now,
    now,
    1,
    overrides.clientId ?? null,
  ).run();

  return { videoId };
}

// ============================================================================
// Request Helpers
// ============================================================================

/**
 * Make an unauthenticated request through the Hono app with env bindings.
 *
 * This uses app.request() which runs the full middleware chain (CORS,
 * security headers, auth middleware, route handlers) -- identical to production.
 */
export async function appFetch(
  env: TestBindings,
  path: string,
  init?: RequestInit
): Promise<Response> {
  const url = `http://localhost${path}`;
  const req = new Request(url, init);
  return app.request(req, undefined, env);
}

/**
 * Make an authenticated request through the Hono app.
 *
 * Adds Authorization: Bearer header automatically. Supports additional
 * custom headers (X-Pin-Session-Token, X-Device-Signature, X-Temp-Token)
 * via the init.headers parameter.
 */
export async function authFetch(
  env: TestBindings,
  path: string,
  token: string,
  init?: RequestInit & { headers?: Record<string, string> }
): Promise<Response> {
  const headers: Record<string, string> = {
    'Authorization': `Bearer ${token}`,
    ...(init?.headers || {}),
  };
  return appFetch(env, path, { ...init, headers });
}

// ============================================================================
// Crypto Helpers
// ============================================================================

/**
 * Compute SHA-256 hash of a string, returned as lowercase hex.
 *
 * Used for token hashes (PIN sessions, blob auth tokens, etc.) that are
 * stored as SHA-256 in the database and compared server-side.
 */
export async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = new Uint8Array(hashBuffer);
  return Array.from(hashArray).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ============================================================================
// Ed25519 Helpers
// ============================================================================

/**
 * Generate a real Ed25519 keypair using Web Crypto API.
 * Returns the raw public key as base64 and the CryptoKeyPair for signing.
 */
export async function generateEd25519Keypair(): Promise<{
  publicKeyBase64: string;
  keypair: CryptoKeyPair;
}> {
  const keypair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  const publicKeyRaw = await crypto.subtle.exportKey('raw', keypair.publicKey);
  const publicKeyBase64 = btoa(String.fromCharCode(...new Uint8Array(publicKeyRaw)));
  return { publicKeyBase64, keypair };
}

/**
 * Sign a request body with an Ed25519 private key.
 *
 * The middleware computes SHA-256 of the body, then verifies the Ed25519
 * signature on that hash. So we sign the SHA-256 hash here.
 */
export async function signRequestBody(
  body: string,
  privateKey: CryptoKey
): Promise<string> {
  const bodyBytes = new TextEncoder().encode(body);
  const hashBuffer = await crypto.subtle.digest('SHA-256', bodyBytes);
  const signatureBuffer = await crypto.subtle.sign('Ed25519', privateKey, hashBuffer);
  return btoa(String.fromCharCode(...new Uint8Array(signatureBuffer)));
}

// ============================================================================
// P-256 Helpers
// ============================================================================

/**
 * Generate a real P-256 (ECDSA) keypair using Web Crypto API.
 * Returns the raw uncompressed public key (65 bytes) as base64 and the CryptoKeyPair for signing.
 */
export async function generateP256Keypair(): Promise<{
  publicKeyBase64: string;
  keypair: CryptoKeyPair;
}> {
  const keypair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const publicKeyRaw = await crypto.subtle.exportKey('raw', keypair.publicKey);
  const publicKeyBase64 = btoa(String.fromCharCode(...new Uint8Array(publicKeyRaw)));
  return { publicKeyBase64, keypair };
}

/**
 * Sign a request body with a P-256 private key (ECDSA with SHA-256).
 *
 * The middleware computes SHA-256 of the body, then verifies the ECDSA
 * signature on that hash. So we sign the SHA-256 hash here.
 */
export async function signRequestBodyP256(
  body: string,
  privateKey: CryptoKey
): Promise<string> {
  const bodyBytes = new TextEncoder().encode(body);
  const hashBuffer = await crypto.subtle.digest('SHA-256', bodyBytes);
  const signatureBuffer = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    hashBuffer
  );
  return btoa(String.fromCharCode(...new Uint8Array(signatureBuffer)));
}

/**
 * Sign a raw hash with a P-256 private key (ECDSA with SHA-256).
 *
 * Unlike signRequestBodyP256 which takes a request body string and hashes it
 * first, this takes pre-computed hash bytes — for testing the low-level
 * verify functions directly.
 */
export async function signP256Hash(
  privateKey: CryptoKey,
  hashBytes: Uint8Array
): Promise<string> {
  const signatureBuffer = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    hashBytes
  );
  return btoa(String.fromCharCode(...new Uint8Array(signatureBuffer)));
}

/**
 * Compute HMAC-SHA256 for test email matching.
 *
 * Delegates to the production computeHmac() service to ensure test assertions
 * match real behavior.
 */
export async function computeTestHmac(secret: string, data: string): Promise<string> {
  return computeHmac(secret, data);
}

// ============================================================================
// JWT Helper
// ============================================================================

/**
 * Generate a valid JWT for a user ID using the test JWT secret.
 *
 * Delegates to the production generateAccessToken() to ensure the token
 * format matches what the auth middleware expects.
 */
export async function getTestToken(userId: string): Promise<string> {
  const { token } = await generateAccessToken(userId, TEST_JWT_SECRET);
  return token;
}

// ============================================================================
// PIN Helper
// ============================================================================

/**
 * Hash a PIN using the same path as production (Argon2id with PBKDF2 fallback).
 *
 * In tests, this typically falls back to PBKDF2 since Argon2id WASM is mocked.
 */
export async function hashPin(pin: string): Promise<string> {
  return hashPassword(pin);
}

// ============================================================================
// Re-exports
// ============================================================================

/** Re-export the Hono app for direct use in tests. */
export { default as app } from '../../index';
