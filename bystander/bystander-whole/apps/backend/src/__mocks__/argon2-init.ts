/**
 * Mock for argon2-init.ts
 *
 * This mock provides test implementations that avoid loading WASM in Node.js.
 */

import { vi } from 'vitest';

// Track initialization state
let initialized = false;

export const initArgon2 = vi.fn().mockImplementation(async () => {
  initialized = true;
});

export const isArgon2Initialized = vi.fn().mockImplementation(() => {
  return initialized;
});
