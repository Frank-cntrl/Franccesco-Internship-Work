/**
 * Mock for argon2-wasm-edge
 *
 * This mock provides test implementations that avoid loading WASM in Node.js.
 * Tests that use this mock will NOT actually test Argon2 hashing - they test
 * the business logic around authentication while mocking the crypto.
 */

import { vi } from 'vitest';

// Track mock calls
const mockHash = vi.fn().mockImplementation(async ({ password, salt }) => {
  // Return a fake PHC format hash for testing
  const saltBase64 = Buffer.from(salt).toString('base64');
  const fakeHashBase64 = Buffer.from(`mock_hash_${password}`).toString('base64');
  return `$argon2id$v=19$m=19456,t=3,p=1$${saltBase64}$${fakeHashBase64}`;
});

const mockVerify = vi.fn().mockImplementation(async ({ password, hash }) => {
  // Extract the password from the mock hash format
  const match = hash.match(/\$([^$]+)$/);
  if (!match) {
    return false;
  }
  const storedPasswordPart = Buffer.from(match[1], 'base64').toString();
  return storedPasswordPart === `mock_hash_${password}`;
});

const mockSetWASMModules = vi.fn().mockResolvedValue(undefined);

export const argon2id = mockHash;
export const argon2Verify = mockVerify;
export const setWASMModules = mockSetWASMModules;
