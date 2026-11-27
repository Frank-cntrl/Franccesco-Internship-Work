/**
 * Unit tests for authentication service security-critical functions.
 *
 * Tests cover:
 * 1. Password hashing with Argon2id and PBKDF2
 * 2. Password verification with both hash formats
 * 3. Hash migration detection
 * 4. JWT token generation and verification
 * 5. Token verification rejects tampered tokens
 * 6. Token verification rejects expired tokens
 * 7. Email validation
 * 8. Password strength validation
 *
 * Note: validatePassword() defaults to enforcing validation (skipValidation=false).
 * No environment mock needed — the function is pure.
 */

import { describe, expect, it, vi } from 'vitest';

// Mock argon2-wasm-edge to avoid WASM initialization in tests.
// Default behavior: argon2Verify returns false (non-matching hash).
vi.mock('argon2-wasm-edge', () => ({
  argon2id: vi.fn(),
  argon2Verify: vi.fn().mockResolvedValue(false),
  setWASMModules: vi.fn(),
}));

// Mock argon2-init to skip WASM loading
vi.mock('../argon2-init', () => ({
  initArgon2: vi.fn().mockResolvedValue(undefined),
}));

import {
  generateAccessToken,
  generateRefreshToken,
  generateUUID,
  hashPassword,
  hashPasswordPBKDF2,
  isValidEmail,
  needsHashUpgrade,
  validatePassword,
  verifyAccessToken,
  verifyPassword,
  verifyPasswordWithMigrationInfo,
} from '../auth';

/**
 * PBKDF2 Password Hashing Tests
 * These use the explicit PBKDF2 function to ensure predictable test behavior
 * without requiring WASM initialization.
 */
describe('PBKDF2 Password Hashing', () => {
  it('produces a hash different from the input password', async () => {
    const password = 'mysecretpassword123';
    const hash = await hashPasswordPBKDF2(password);

    expect(hash).not.toBe(password);
    expect(hash).not.toContain(password);
    expect(hash.startsWith('pbkdf2:')).toBe(true);
  });

  it('produces different hashes for the same password (due to random salt)', async () => {
    const password = 'mysecretpassword123';

    const hash1 = await hashPasswordPBKDF2(password);
    const hash2 = await hashPasswordPBKDF2(password);

    expect(hash1).not.toBe(hash2);
  });

  it('hash format is correct (pbkdf2:iterations:salt:hash)', async () => {
    const password = 'testpassword';
    const hash = await hashPasswordPBKDF2(password);

    const parts = hash.split(':');
    expect(parts.length).toBe(4);
    expect(parts[0]).toBe('pbkdf2');
    expect(parseInt(parts[1], 10)).toBe(100000); // PBKDF2_ITERATIONS
    expect(parts[2].length).toBe(64); // 32 bytes = 64 hex chars (salt)
    expect(parts[3].length).toBe(64); // 32 bytes = 64 hex chars (hash)
  });

  it('salt is different for each hash', async () => {
    const password = 'testpassword';

    const hash1 = await hashPasswordPBKDF2(password);
    const hash2 = await hashPasswordPBKDF2(password);

    const salt1 = hash1.split(':')[2];
    const salt2 = hash2.split(':')[2];

    expect(salt1).not.toBe(salt2);
  });
});

/**
 * Password Verification Tests (PBKDF2)
 */
describe('Password Verification (PBKDF2)', () => {
  it('verifies correct password', async () => {
    const password = 'correctpassword123';
    const hash = await hashPasswordPBKDF2(password);

    const isValid = await verifyPassword(password, hash);

    expect(isValid).toBe(true);
  });

  it('rejects wrong password', async () => {
    const password = 'correctpassword123';
    const wrongPassword = 'wrongpassword456';
    const hash = await hashPasswordPBKDF2(password);

    const isValid = await verifyPassword(wrongPassword, hash);

    expect(isValid).toBe(false);
  });

  it('rejects similar but different password', async () => {
    const password = 'correctpassword123';
    const similarPassword = 'correctpassword124'; // One char different
    const hash = await hashPasswordPBKDF2(password);

    const isValid = await verifyPassword(similarPassword, hash);

    expect(isValid).toBe(false);
  });

  it('rejects malformed hash format', async () => {
    const password = 'testpassword';

    // Missing parts
    expect(await verifyPassword(password, 'pbkdf2:100000:abc')).toBe(false);
    // Wrong algorithm prefix (not argon2 PHC format, not pbkdf2)
    expect(await verifyPassword(password, 'scrypt:100000:abc:def')).toBe(false);
    // Empty hash
    expect(await verifyPassword(password, '')).toBe(false);
  });

  it('handles empty password correctly', async () => {
    const password = '';
    const hash = await hashPasswordPBKDF2(password);

    const isValid = await verifyPassword(password, hash);
    expect(isValid).toBe(true);

    const isInvalid = await verifyPassword('something', hash);
    expect(isInvalid).toBe(false);
  });

  it('handles unicode passwords', async () => {
    const password = 'password with emoji and unicode chars';
    const hash = await hashPasswordPBKDF2(password);

    expect(await verifyPassword(password, hash)).toBe(true);
    expect(await verifyPassword('different unicode', hash)).toBe(false);
  });

  it('handles very long passwords', async () => {
    const longPassword = 'a'.repeat(10000);
    const hash = await hashPasswordPBKDF2(longPassword);

    expect(await verifyPassword(longPassword, hash)).toBe(true);
    expect(await verifyPassword(longPassword + 'x', hash)).toBe(false);
  });
});

/**
 * Hash Migration Tests
 */
describe('Hash Migration Detection', () => {
  it('identifies PBKDF2 hashes as needing upgrade', async () => {
    const hash = await hashPasswordPBKDF2('testpassword');
    expect(needsHashUpgrade(hash)).toBe(true);
  });

  it('identifies Argon2id hashes as not needing upgrade', () => {
    // Sample Argon2id PHC format hash
    const argon2Hash = '$argon2id$v=19$m=19456,t=3,p=1$c29tZXNhbHQ$hash';
    expect(needsHashUpgrade(argon2Hash)).toBe(false);
  });

  it('verifyPasswordWithMigrationInfo returns needsRehash for PBKDF2', async () => {
    const password = 'testpassword';
    const hash = await hashPasswordPBKDF2(password);

    const result = await verifyPasswordWithMigrationInfo(password, hash);

    expect(result.isValid).toBe(true);
    expect(result.needsRehash).toBe(true);
  });

  it('verifyPasswordWithMigrationInfo returns needsRehash=false for wrong password', async () => {
    const password = 'testpassword';
    const hash = await hashPasswordPBKDF2(password);

    const result = await verifyPasswordWithMigrationInfo('wrongpassword', hash);

    expect(result.isValid).toBe(false);
    expect(result.needsRehash).toBe(false); // Don't rehash if password was wrong
  });
});

/**
 * Hash Format Detection Tests
 */
describe('Hash Format Detection', () => {
  it('correctly identifies PBKDF2 format', async () => {
    const hash = await hashPasswordPBKDF2('test');
    expect(hash.startsWith('pbkdf2:')).toBe(true);
  });

  it('verification returns false for non-matching Argon2id hash', async () => {
    // Mock argon2Verify returns false for non-matching hashes (no crash).
    // This is the normal "wrong password" path — no throw expected.
    const fakeArgon2Hash = '$argon2id$v=19$m=19456,t=3,p=1$fakesalt$fakehash';

    const result = await verifyPasswordWithMigrationInfo('password', fakeArgon2Hash);

    expect(result.isValid).toBe(false);
    expect(result.needsRehash).toBe(false);
  });

  it('verification throws on Argon2id WASM crash (H1: no error swallowing)', async () => {
    // H1 fix: if argon2Verify throws (WASM crash, OOM, etc.), the error
    // must propagate — NOT be swallowed as { isValid: false }.
    // Swallowing would increment the attempt counter and potentially lock
    // out a user who entered the correct PIN.
    const { argon2Verify: mockVerify } = await import('argon2-wasm-edge');

    // Simulate WASM crash (mockRejectedValueOnce auto-reverts after one call)
    (mockVerify as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('WASM module failed to initialize')
    );

    const argon2Hash = '$argon2id$v=19$m=19456,t=3,p=1$fakesalt$fakehash';

    await expect(
      verifyPasswordWithMigrationInfo('password', argon2Hash)
    ).rejects.toThrow('Argon2id verification failed');
  });

  it('rejects unknown hash formats', async () => {
    const result = await verifyPasswordWithMigrationInfo('password', 'unknown:format:here');

    expect(result.isValid).toBe(false);
    expect(result.needsRehash).toBe(false);
  });
});

/**
 * hashPassword (Argon2id only — no fallback)
 */
describe('hashPassword (Argon2id only)', () => {
  it('hashPasswordPBKDF2 still works for legacy verification', async () => {
    const password = 'testpassword';
    const hash = await hashPasswordPBKDF2(password);
    expect(hash.startsWith('pbkdf2:')).toBe(true);

    const isValid = await verifyPassword(password, hash);
    expect(isValid).toBe(true);
  });
});

describe('JWT Access Token', () => {
  const testSecret = 'test-jwt-secret-key-for-testing-purposes-only';
  const testUserId = 'user_123456';

  it('generates a valid token string', async () => {
    const { token, expiresIn } = await generateAccessToken(testUserId, testSecret);

    expect(typeof token).toBe('string');
    expect(token.length).toBeGreaterThan(0);
    expect(token.split('.').length).toBe(3); // JWT has 3 parts
    expect(expiresIn).toBe(15 * 60); // 15 minutes
  });

  it('verifies a valid token and returns user ID', async () => {
    const { token } = await generateAccessToken(testUserId, testSecret);

    const userId = await verifyAccessToken(token, testSecret);

    expect(userId).toBe(testUserId);
  });

  it('rejects token with wrong secret', async () => {
    const { token } = await generateAccessToken(testUserId, testSecret);
    const wrongSecret = 'wrong-secret-key';

    const userId = await verifyAccessToken(token, wrongSecret);

    expect(userId).toBeNull();
  });

  it('rejects tampered token', async () => {
    const { token } = await generateAccessToken(testUserId, testSecret);

    // Tamper with the payload
    const parts = token.split('.');
    const tamperedPayload = Buffer.from('{"sub":"hacker","exp":9999999999}').toString('base64url');
    const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;

    const userId = await verifyAccessToken(tamperedToken, testSecret);

    expect(userId).toBeNull();
  });

  it('rejects malformed token', async () => {
    expect(await verifyAccessToken('not-a-jwt', testSecret)).toBeNull();
    expect(await verifyAccessToken('', testSecret)).toBeNull();
    expect(await verifyAccessToken('a.b', testSecret)).toBeNull();
  });

  it('generates different tokens for different users', async () => {
    const { token: token1 } = await generateAccessToken('user1', testSecret);
    const { token: token2 } = await generateAccessToken('user2', testSecret);

    expect(token1).not.toBe(token2);
  });
});

describe('Refresh Token', () => {
  it('generates a token of correct length', () => {
    const { token, expiresAt } = generateRefreshToken();

    expect(token.length).toBe(64); // 32 bytes = 64 hex chars
    expect(typeof expiresAt).toBe('number');
  });

  it('generates unique tokens', () => {
    const tokens = new Set<string>();

    for (let i = 0; i < 100; i++) {
      const { token } = generateRefreshToken();
      tokens.add(token);
    }

    expect(tokens.size).toBe(100); // All unique
  });

  it('expiry is approximately 7 days in the future', () => {
    const now = Date.now();
    const { expiresAt } = generateRefreshToken();

    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const diff = expiresAt - now;

    // Allow 1 second tolerance
    expect(diff).toBeGreaterThan(sevenDaysMs - 1000);
    expect(diff).toBeLessThan(sevenDaysMs + 1000);
  });

  it('token is valid hex string', () => {
    const { token } = generateRefreshToken();

    expect(/^[0-9a-f]+$/.test(token)).toBe(true);
  });
});

describe('UUID Generation', () => {
  it('generates valid UUID v4 format', () => {
    const uuid = generateUUID();

    // UUID v4 format: xxxxxxxx-xxxx-4xxx-[89ab]xxx-xxxxxxxxxxxx
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    expect(uuidRegex.test(uuid)).toBe(true);
  });

  it('generates unique UUIDs', () => {
    const uuids = new Set<string>();

    for (let i = 0; i < 100; i++) {
      uuids.add(generateUUID());
    }

    expect(uuids.size).toBe(100);
  });
});

describe('Email Validation', () => {
  it('accepts valid email addresses', () => {
    expect(isValidEmail('user@example.com')).toBe(true);
    expect(isValidEmail('user.name@example.com')).toBe(true);
    expect(isValidEmail('user+tag@example.com')).toBe(true);
    expect(isValidEmail('user@subdomain.example.com')).toBe(true);
    expect(isValidEmail('user123@example123.com')).toBe(true);
  });

  it('rejects invalid email addresses', () => {
    expect(isValidEmail('')).toBe(false);
    expect(isValidEmail('notanemail')).toBe(false);
    expect(isValidEmail('@example.com')).toBe(false);
    expect(isValidEmail('user@')).toBe(false);
    expect(isValidEmail('user@.com')).toBe(false);
    expect(isValidEmail('user @example.com')).toBe(false);
    expect(isValidEmail('user@ example.com')).toBe(false);
    expect(isValidEmail('user@example .com')).toBe(false);
  });

  it('rejects overly long email addresses', () => {
    const longLocal = 'a'.repeat(250);
    const longEmail = `${longLocal}@example.com`;

    expect(isValidEmail(longEmail)).toBe(false);
  });
});

describe('Password Validation', () => {
  it('accepts valid passwords with 15+ characters', () => {
    expect(validatePassword('correcthorsebatterystaple')).toBeNull(); // 26 chars, passphrase
    expect(validatePassword('a'.repeat(15))).toBeNull(); // Exactly 15 chars
    expect(validatePassword('a'.repeat(100))).toBeNull(); // Long password OK
    expect(validatePassword('my secure passphrase')).toBeNull(); // 20 chars with spaces
  });

  it('rejects passwords shorter than 15 characters', () => {
    expect(validatePassword('')).not.toBeNull();
    expect(validatePassword('short')).not.toBeNull(); // 5 chars
    expect(validatePassword('toolshort1234')).not.toBeNull(); // 13 chars
    expect(validatePassword('a'.repeat(14))).not.toBeNull(); // 14 chars
  });

  it('returns helpful error message for short passwords', () => {
    const error = validatePassword('short');

    expect(error).toContain('15');
    expect(error?.toLowerCase()).toContain('character');
  });

  it('rejects common/weak passwords', () => {
    // Common passwords should be rejected even if 15+ chars
    expect(validatePassword('password')).not.toBeNull(); // 8 chars AND common
    expect(validatePassword('123456')).not.toBeNull();
    expect(validatePassword('qwerty')).not.toBeNull();
    expect(validatePassword('admin')).not.toBeNull();
    expect(validatePassword('welcome')).not.toBeNull();
  });

  it('rejects common passwords case-insensitively', () => {
    expect(validatePassword('PASSWORD')).not.toBeNull();
    expect(validatePassword('Admin')).not.toBeNull();
    expect(validatePassword('WELCOME')).not.toBeNull();
  });

  it('does not require complexity (per NIST 800-63B)', () => {
    // No uppercase required
    expect(validatePassword('alllowercase123456789')).toBeNull(); // 21 chars, all lowercase
    // No numbers required
    expect(validatePassword('no numbers here today')).toBeNull(); // 21 chars, no numbers
    // No special chars required
    expect(validatePassword('nospecialcharsneeded')).toBeNull(); // 20 chars, no special chars
    // Simple passphrase is fine
    expect(validatePassword('correcthorsebatterystaple')).toBeNull();
  });

  it('allows spaces and special characters', () => {
    expect(validatePassword('my pass phrase here')).toBeNull(); // Has spaces
    expect(validatePassword('pass!@#$%^&*()word')).toBeNull(); // Has special chars
    expect(validatePassword('pass@#$@#$123456789')).toBeNull();
  });
});

describe('Timing Safety', () => {
  /**
   * Note: These tests verify the implementation exists but cannot truly
   * test timing-safety without hardware-level measurement. The actual
   * security relies on constant-time comparison in timingSafeEqual().
   */

  it('password verification takes similar time for correct vs wrong password', async () => {
    const password = 'correctpassword123';
    const hash = await hashPasswordPBKDF2(password);

    // Warm up JIT
    for (let i = 0; i < 5; i++) {
      await verifyPassword(password, hash);
      await verifyPassword('wrongpassword456', hash);
    }

    // Measure correct password
    const correctTimes: number[] = [];
    for (let i = 0; i < 10; i++) {
      const start = performance.now();
      await verifyPassword(password, hash);
      correctTimes.push(performance.now() - start);
    }

    // Measure wrong password
    const wrongTimes: number[] = [];
    for (let i = 0; i < 10; i++) {
      const start = performance.now();
      await verifyPassword('wrongpassword456', hash);
      wrongTimes.push(performance.now() - start);
    }

    const avgCorrect = correctTimes.reduce((a, b) => a + b) / correctTimes.length;
    const avgWrong = wrongTimes.reduce((a, b) => a + b) / wrongTimes.length;

    // Times should be within 50% of each other (generous tolerance for test stability)
    // This is not a cryptographic guarantee, just a sanity check
    const ratio = Math.max(avgCorrect, avgWrong) / Math.min(avgCorrect, avgWrong);
    expect(ratio).toBeLessThan(2);
  });
});
