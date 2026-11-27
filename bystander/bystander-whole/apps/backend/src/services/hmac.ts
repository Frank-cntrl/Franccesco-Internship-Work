/**
 * HMAC Service — Server-side HMAC-SHA256 computation
 *
 * Extracted from shares.ts as part of Task 4.2 (HMAC migration).
 * The HMAC secret NEVER leaves the server. All computation is server-side.
 *
 * PRIVACY: This module must NOT log the secret, email addresses, or computed hashes.
 *
 * Uses Web Crypto API (available in Cloudflare Workers and Node.js 18+).
 */

/**
 * Compute HMAC-SHA256(secret, data) and return as lowercase hex string.
 *
 * @param secret - The HMAC secret key (from environment variable)
 * @param data - The data to sign (e.g., a lowercased email address)
 * @returns 64-character lowercase hex string (32 bytes)
 */
export async function computeHmac(secret: string, data: string): Promise<string> {
  const encoder = new TextEncoder();
  const keyData = encoder.encode(secret);
  const msgData = encoder.encode(data);

  const key = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', key, msgData);
  const hashArray = Array.from(new Uint8Array(signature));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Constant-time comparison to prevent timing attacks.
 *
 * Compares two strings without short-circuiting on the first difference.
 * Both strings must be the same length for a meaningful comparison.
 *
 * @param a - First string (e.g., computed HMAC)
 * @param b - Second string (e.g., stored HMAC from database)
 * @returns true if strings are equal, false otherwise
 */
export function timingSafeEqual(a: string, b: string): boolean {
  // Perform work even on length mismatch to prevent timing side-channel
  const minLen = Math.min(a.length, b.length);
  let diff = a.length ^ b.length; // Non-zero if lengths differ
  for (let i = 0; i < minLen; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Constant-time comparison for byte arrays to prevent timing attacks.
 *
 * Same safe pattern as timingSafeEqual (string variant): performs work even on
 * length mismatch to prevent timing side-channel leaks.
 *
 * @param a - First byte array (e.g., computed hash)
 * @param b - Second byte array (e.g., expected hash)
 * @returns true if arrays are equal, false otherwise
 */
export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  // Perform work even on length mismatch to prevent timing side-channel
  const minLen = Math.min(a.length, b.length);
  let diff = a.length ^ b.length; // Non-zero if lengths differ
  for (let i = 0; i < minLen; i++) {
    // eslint-disable-next-line security/detect-object-injection -- i is a numeric loop variable, not user input
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}
