/**
 * Authentication Service
 *
 * Handles password hashing, verification, and token generation.
 *
 * Password Hashing Strategy:
 * - New passwords: Argon2id only, no fallback. If Argon2 fails, the operation fails.
 * - Verification: Supports both Argon2id and PBKDF2 formats for backward compatibility
 *   with legacy hashes during migration.
 *
 * Hash Format Versioning:
 * - Argon2id: Uses PHC format ($argon2id$v=19$m=...,t=...,p=...$salt$hash)
 * - PBKDF2: Uses custom format (pbkdf2:iterations:salt:hash) — verify only, never created
 *
 * Migration Path:
 * - New passwords: Always hashed with Argon2id
 * - Verification: Supports both formats for backward compatibility
 * - On successful login with PBKDF2 hash: Application can re-hash to Argon2id
 */

import { sign, verify } from 'hono/jwt';
import { argon2id, argon2Verify } from 'argon2-wasm-edge';
import { initArgon2 } from './argon2-init';
import { timingSafeEqualBytes } from './hmac';

// Argon2id Parameters (OWASP 2024 recommendations for edge environments)
// Note: Edge environments have memory constraints, so we use moderate settings
// that still provide strong protection against GPU attacks
const ARGON2_PARAMS = {
  parallelism: 1,      // Workers are single-threaded
  iterations: 3,       // Time cost (OWASP minimum for Argon2id)
  memorySize: 19456,   // 19 MB memory cost (safe for edge, provides memory-hardness)
  hashLength: 32,      // 256-bit output
  outputType: 'encoded' as const, // PHC format for self-describing hashes
};

// Salt length for Argon2id (16 bytes recommended)
const ARGON2_SALT_LENGTH = 16;

// PBKDF2 Constants (kept for backward compatibility with existing hashes)
const PBKDF2_ITERATIONS = 100000; // OWASP minimum recommendation
const SALT_LENGTH = 32; // 256 bits
const HASH_LENGTH = 32; // 256 bits
const ACCESS_TOKEN_EXPIRY = 15 * 60; // 15 minutes in seconds
const REFRESH_TOKEN_EXPIRY = 7 * 24 * 60 * 60 * 1000; // 7 days in ms

/**
 * Hash a password using Argon2id. No fallback — if Argon2 fails, this throws.
 *
 * Returns: Argon2id PHC format ($argon2id$v=19$m=...,t=...,p=...$salt$hash)
 *
 * @param password - The password to hash
 */
export async function hashPassword(password: string): Promise<string> {
  // Initialize Argon2 WASM modules
  await initArgon2();

  // Generate random salt
  const salt = crypto.getRandomValues(new Uint8Array(ARGON2_SALT_LENGTH));

  // Hash with Argon2id
  const hash = await argon2id({
    ...ARGON2_PARAMS,
    password,
    salt,
  });

  return hash;
}

/**
 * Hash a password using PBKDF2-SHA256 (legacy/fallback)
 * Returns format: "pbkdf2:iterations:salt:hash" (all hex encoded)
 */
export async function hashPasswordPBKDF2(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));

  // Import password as key material
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  // Derive hash
  const hashBuffer = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    HASH_LENGTH * 8 // bits
  );

  const hash = new Uint8Array(hashBuffer);

  // Encode as hex
  const saltHex = bufferToHex(salt);
  const hashHex = bufferToHex(hash);

  return `pbkdf2:${PBKDF2_ITERATIONS}:${saltHex}:${hashHex}`;
}

/**
 * Verify a password against a stored hash
 * Supports both Argon2id (PHC format) and PBKDF2 (legacy format)
 *
 * @param password - The password to verify
 * @param storedHash - The stored hash (Argon2id PHC format or PBKDF2 format)
 * @returns Object with isValid flag and needsRehash flag if using legacy PBKDF2
 */
export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const result = await verifyPasswordWithMigrationInfo(password, storedHash);
  return result.isValid;
}

/**
 * Verify a password and indicate if rehashing is needed
 * Use this when you want to implement hash migration on login
 */
export async function verifyPasswordWithMigrationInfo(
  password: string,
  storedHash: string
): Promise<{ isValid: boolean; needsRehash: boolean }> {
  // Detect hash format by prefix
  if (storedHash.startsWith('$argon2')) {
    // Argon2id PHC format
    return verifyArgon2Password(password, storedHash);
  } else if (storedHash.startsWith('pbkdf2:')) {
    // Legacy PBKDF2 format - mark for rehash
    const isValid = await verifyPBKDF2Password(password, storedHash);
    return { isValid, needsRehash: isValid }; // Only rehash if password was correct
  } else {
    // Unknown format
    return { isValid: false, needsRehash: false };
  }
}

/**
 * Verify a password against an Argon2id hash
 */
async function verifyArgon2Password(
  password: string,
  storedHash: string
): Promise<{ isValid: boolean; needsRehash: boolean }> {
  try {
    // Initialize Argon2 WASM modules
    await initArgon2();

    const isValid = await argon2Verify({
      password,
      hash: storedHash,
    });

    return { isValid, needsRehash: false };
  } catch (error) {
    // DO NOT return false — this hides crypto failures as "wrong password/PIN"
    // and causes the attempt counter to increment, potentially locking out
    // a user who entered the correct PIN. Callers (pin.ts, auth routes)
    // handle errors by returning 500.
    throw new Error(`Argon2id verification failed: ${(error as Error).message}`);
  }
}

/**
 * Verify a password against a PBKDF2-SHA256 hash (legacy)
 * Uses constant-time comparison to prevent timing attacks
 */
async function verifyPBKDF2Password(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');

  if (parts.length !== 4 || parts[0] !== 'pbkdf2') {
    // Invalid PBKDF2 format
    return false;
  }

  const iterations = parseInt(parts[1], 10);
  const salt = hexToBuffer(parts[2]);
  const expectedHash = hexToBuffer(parts[3]);

  const encoder = new TextEncoder();

  // Import password as key material
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  // Derive hash with same parameters
  const hashBuffer = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt,
      iterations: iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    expectedHash.length * 8 // bits
  );

  const computedHash = new Uint8Array(hashBuffer);

  // Constant-time comparison
  return timingSafeEqualBytes(computedHash, expectedHash);
}

/**
 * Check if a hash needs to be upgraded to Argon2id
 */
export function needsHashUpgrade(storedHash: string): boolean {
  return storedHash.startsWith('pbkdf2:');
}

// JWT algorithm - explicitly set to prevent algorithm confusion attacks
const JWT_ALGORITHM = 'HS256';

/**
 * Generate a JWT access token
 */
export async function generateAccessToken(
  userId: string,
  secret: string
): Promise<{ token: string; expiresIn: number }> {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + ACCESS_TOKEN_EXPIRY;

  const payload = {
    sub: userId,
    iat: now,
    exp: exp,
  };

  // Explicitly specify algorithm to prevent algorithm confusion attacks
  const token = await sign(payload, secret, JWT_ALGORITHM);

  return {
    token,
    expiresIn: ACCESS_TOKEN_EXPIRY,
  };
}

/**
 * Verify a JWT access token and return the user ID
 */
export async function verifyAccessToken(
  token: string,
  secret: string
): Promise<string | null> {
  try {
    // Explicitly specify algorithm to prevent algorithm confusion attacks
    const payload = await verify(token, secret, JWT_ALGORITHM);
    return payload.sub as string;
  } catch {
    return null;
  }
}

/**
 * Generate a refresh token (random string stored in database)
 */
export function generateRefreshToken(): { token: string; expiresAt: number } {
  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = bufferToHex(tokenBytes);
  const expiresAt = Date.now() + REFRESH_TOKEN_EXPIRY;

  return { token, expiresAt };
}

/**
 * Generate a token family ID for tracking related refresh tokens
 */
export function generateTokenFamily(): string {
  return generateUUID();
}

/**
 * Generate a UUID v4
 */
export function generateUUID(): string {
  return crypto.randomUUID();
}

/**
 * Validate email format
 */
export function isValidEmail(email: string): boolean {
  // Simple regex that catches most invalid formats
  // Not perfect, but email validation is ultimately done by sending an email
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email) && email.length <= 254;
}

/**
 * List of common passwords to block.
 * NIST 800-63B recommends checking against breach databases and common password lists.
 * This is a minimal starter list; in production, integrate with HaveIBeenPwned API
 * or use a more comprehensive list (e.g., rockyou, facebook, linkedin lists).
 */
const COMMON_PASSWORDS = new Set([
  'password',
  '123456',
  'password123',
  '12345678',
  'qwerty',
  '123456789',
  '12345',
  '1234567',
  '1234567890',
  'abc123',
  'password1',
  '111111',
  '1111111',
  'admin',
  'welcome',
  'login',
  'monkey',
  'dragon',
  'master',
  'sunshine',
  'princess',
  'trustno1',
  'letmein',
  'shadow',
  '123123',
  'superman',
  'batman',
  'qazwsx',
  'michael',
  'football',
]);

/**
 * Validate password strength per NIST 800-63B guidelines.
 *
 * Requirements:
 * - Minimum 15 characters (for password-only auth; with MFA could be 8)
 * - No maximum length restriction
 * - No complexity rules (uppercase, lowercase, digits not enforced)
 * - Reject common passwords
 *
 * Rationale:
 * - NIST updated guidance favors length over complexity
 * - Users are better served by simple passphrases than complex requirements
 * - We check against HaveIBeenPwned via client; this list provides server-side protection
 *
 * Returns null if valid, or an error message if invalid
 *
 * @param password - The password to validate
 * @param skipValidation - When true, only checks non-empty (for development/testing).
 *   Callers pass `isDevelopment(c.env)` to bypass in development.
 */
export function validatePassword(password: string, skipValidation = false): string | null {
  // Bypass full validation in development mode (still require non-empty)
  if (skipValidation) {
    if (!password) {
      return 'Password is required';
    }
    return null;
  }

  // Check for empty password
  if (!password) {
    return 'Password is required';
  }

  // Check minimum length (aligned with NIST 800-63B for password-only auth)
  if (password.length < 15) {
    return 'Password must be at least 15 characters';
  }

  // Check against common/breached passwords (case-insensitive)
  const lowerPassword = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lowerPassword)) {
    return 'This password is too common. Please choose a stronger password';
  }

  // No maximum length - the hash handles any length
  // No complexity requirements per NIST 800-63B
  return null;
}

// Helper functions

function bufferToHex(buffer: Uint8Array): string {
  return Array.from(buffer)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBuffer(hex: string): Uint8Array {
  const matches = hex.match(/.{1,2}/g);
  if (!matches) {
    return new Uint8Array(0);
  }
  return new Uint8Array(matches.map(byte => parseInt(byte, 16)));
}


// ============================================================================
// RECOVERY KEY FUNCTIONS
// ============================================================================

/**
 * Hash a recovery key for storage
 *
 * Uses SHA-256 since recovery keys are already high-entropy (256-bit random).
 * No need for Argon2id/PBKDF2 - the key is not derived from a password.
 *
 * @param recoveryKey - The recovery key (base58 or hex encoded)
 * @returns SHA-256 hash as hex string
 */
export async function hashRecoveryKey(recoveryKey: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(recoveryKey);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return bufferToHex(new Uint8Array(hashBuffer));
}

/**
 * Verify a recovery key against stored hash
 *
 * @param recoveryKey - The provided recovery key
 * @param storedHash - The stored SHA-256 hash (hex)
 * @returns true if the recovery key matches
 */
export async function verifyRecoveryKey(recoveryKey: string, storedHash: string): Promise<boolean> {
  const computedHash = await hashRecoveryKey(recoveryKey);
  const computed = hexToBuffer(computedHash);
  const stored = hexToBuffer(storedHash);
  return timingSafeEqualBytes(computed, stored);
}

/**
 * Generate a password reset token
 *
 * @returns Random 32-byte token as hex string
 */
export function generateResetToken(): string {
  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  return bufferToHex(tokenBytes);
}

/**
 * Hash a reset token for storage
 *
 * @param resetToken - The reset token (hex encoded)
 * @returns SHA-256 hash as hex string
 */
export async function hashResetToken(resetToken: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(resetToken);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return bufferToHex(new Uint8Array(hashBuffer));
}
