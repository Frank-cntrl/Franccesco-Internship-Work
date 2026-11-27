/**
 * Argon2 WASM Initialization for Cloudflare Workers
 *
 * This module handles loading the Argon2 WASM modules in Cloudflare Workers.
 * The WASM modules must be imported and set before using any Argon2 functions.
 *
 * Cloudflare Workers use a non-standard WASM loading mechanism, requiring
 * explicit imports of .wasm files without the ?module suffix.
 */

import { setWASMModules } from 'argon2-wasm-edge';

// @ts-expect-error - Cloudflare Workers WASM import
import argon2WASM from 'argon2-wasm-edge/wasm/argon2.wasm';
// @ts-expect-error - Cloudflare Workers WASM import
import blake2bWASM from 'argon2-wasm-edge/wasm/blake2b.wasm';

let initialized = false;
let initPromise: Promise<void> | null = null;

/**
 * Initialize Argon2 WASM modules.
 * Safe to call multiple times - only initializes once.
 * Uses a promise lock to prevent race conditions.
 */
export async function initArgon2(): Promise<void> {
  if (initialized) {return;}

  // Use a shared promise to prevent race conditions
  if (!initPromise) {
    initPromise = (async (): Promise<void> => {
      await setWASMModules({ argon2WASM, blake2bWASM });
      initialized = true;
    })();
  }

  await initPromise;
}

/**
 * Check if Argon2 is initialized.
 */
export function isArgon2Initialized(): boolean {
  return initialized;
}
