/**
 * Signature Verification Service
 *
 * Verifies Ed25519 signatures on chunk hashes using WebCrypto API.
 *
 * Security model:
 * - Client signs SHA-256 hash of encrypted chunk with Ed25519 private key
 * - Client sends signature (64 bytes, Base64) with chunk metadata
 * - Backend verifies signature matches hash using stored Ed25519 public key
 * - Invalid/missing signatures are rejected (403)
 *
 * This prevents:
 * - Chunk tampering (hash mismatch)
 * - Impersonation (signature doesn't match user's public key)
 * - Replay attacks (each chunk has unique hash)
 */

/**
 * Verify an Ed25519 signature on a hash
 *
 * @param hashBase64 - Base64-encoded SHA-256 hash (32 bytes)
 * @param signatureBase64 - Base64-encoded Ed25519 signature (64 bytes)
 * @param publicKeyBase64 - Base64-encoded Ed25519 public key (32 bytes)
 * @returns true if signature is valid, false otherwise
 */
export async function verifyEd25519Signature(
  hashBase64: string,
  signatureBase64: string,
  publicKeyBase64: string
): Promise<boolean> {
  try {
    // Decode Base64 inputs
    const hashBytes = base64Decode(hashBase64);
    const signatureBytes = base64Decode(signatureBase64);
    const publicKeyBytes = base64Decode(publicKeyBase64);

    // Validate sizes — caller handles false return with request context
    if (hashBytes.length !== 32 || signatureBytes.length !== 64 || publicKeyBytes.length !== 32) {
      return false;
    }

    // Import Ed25519 public key
    // Note: Ed25519 support in WebCrypto requires runtime support
    // Cloudflare Workers added Ed25519 in 2023
    const publicKey = await crypto.subtle.importKey(
      'raw',
      publicKeyBytes,
      {
        name: 'Ed25519',
      },
      false,
      ['verify']
    );

    // Verify signature
    return await crypto.subtle.verify(
      'Ed25519',
      publicKey,
      signatureBytes,
      hashBytes
    );
  } catch {
    // Verification failed — caller handles false return
    return false;
  }
}

/**
 * Verify a P-256 ECDSA signature on a hash
 *
 * IMPORTANT: Double-hash contract. WebCrypto ECDSA verify() internally hashes the
 * input with SHA-256. Since the middleware passes SHA-256(body) as hashBase64, the
 * effective signed data is SHA-256(SHA-256(body)). The iOS Secure Enclave's
 * SecKeyCreateSignature with ecdsaSignatureMessageX962SHA256 also internally hashes,
 * so both sides match. This differs from Ed25519, which does NOT internally hash
 * (Ed25519 signs raw data). Both contracts are consistent — just different.
 *
 * @param hashBase64 - Base64-encoded SHA-256 hash (32 bytes)
 * @param signatureBase64 - Base64-encoded IEEE P1363 signature (r||s, 64 bytes)
 * @param publicKeyBase64 - Base64-encoded X9.62 uncompressed public key (65 bytes)
 * @returns true if signature is valid, false otherwise
 */
export async function verifyP256Signature(
  hashBase64: string,
  signatureBase64: string,
  publicKeyBase64: string
): Promise<boolean> {
  try {
    const hashBytes = base64Decode(hashBase64);
    const signatureBytes = base64Decode(signatureBase64);
    const publicKeyBytes = base64Decode(publicKeyBase64);

    // Validate sizes: hash=32, signature=64 (P1363 r||s), pubkey=65 (X9.62 uncompressed)
    if (hashBytes.length !== 32 || signatureBytes.length !== 64 || publicKeyBytes.length !== 65) {
      return false;
    }

    // Import P-256 public key (X9.62 uncompressed format)
    const publicKey = await crypto.subtle.importKey(
      'raw',
      publicKeyBytes,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );

    // Verify ECDSA signature.
    // NOTE: WebCrypto ECDSA with { hash: 'SHA-256' } internally hashes the input,
    // so the effective signed data is SHA-256(SHA-256(body)) — a double hash.
    // This differs from Ed25519 which signs SHA-256(body) directly (no internal hash).
    // The iOS Secure Enclave's ecdsaSignatureMessageX962SHA256 also internally hashes,
    // so both sides produce the same double-hash. This asymmetry between algorithms
    // is intentional and consistent.
    return await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      signatureBytes,
      hashBytes
    );
  } catch {
    return false;
  }
}

/**
 * Multi-algorithm signature verification dispatcher.
 * Selects Ed25519 or P-256 based on decoded public key length:
 *   - 32 bytes → Ed25519 (Android)
 *   - 65 bytes → P-256 ECDSA (iOS)
 */
export async function verifySignature(
  hashBase64: string,
  signatureBase64: string,
  publicKeyBase64: string
): Promise<boolean> {
  try {
    const publicKeyBytes = base64Decode(publicKeyBase64);

    if (publicKeyBytes.length === 32) {
      return verifyEd25519Signature(hashBase64, signatureBase64, publicKeyBase64);
    }
    if (publicKeyBytes.length === 65) {
      return verifyP256Signature(hashBase64, signatureBase64, publicKeyBase64);
    }

    // Unknown key length — reject
    return false;
  } catch {
    return false;
  }
}

/**
 * Decode Base64 string to Uint8Array
 */
export function base64Decode(base64: string): Uint8Array {
  // Handle URL-safe Base64 (replace - with + and _ with /)
  const normalized = base64.replace(/-/g, '+').replace(/_/g, '/');

  // Decode using atob (browser/worker standard)
  const binaryString = atob(normalized);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    // eslint-disable-next-line security/detect-object-injection -- i is a numeric loop variable, not user input
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

/**
 * Validate that a string is valid Base64
 */
export function isValidBase64(str: string): boolean {
  if (!str || str.length === 0) {
    return false;
  }
  // Base64 regex (standard and URL-safe)
  const base64Regex = /^[A-Za-z0-9+/\-_]+=*$/;
  return base64Regex.test(str);
}
