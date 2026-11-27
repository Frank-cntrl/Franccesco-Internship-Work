/**
 * Library Sharing Crypto Round-Trip Test
 *
 * Verifies the end-to-end crypto flow for library sharing:
 * 1. Android generates library_key, video_key, share_secret
 * 2. Android wraps video_key with library_key (AES-256-GCM)
 * 3. Android wraps library_key with share_secret (AES-256-GCM)
 * 4. Web unwraps library_key with share_secret
 * 5. Web unwraps video_key with library_key
 * 6. Web decrypts video chunks with video_key
 *
 * Wire format for wrapped keys: nonce(12 bytes) || ciphertext || gcmTag(16 bytes)
 * Base64 encoding: Standard base64 (not URL-safe) with padding
 *
 * CRITICAL PARAMETERS (verified from actual code):
 * - Nonce: 12 bytes (GCM standard)
 * - Tag: 16 bytes (128 bits)
 * - No AAD used for key wrapping
 * - AAD used for chunk encryption: "chunk-N" or none (fallback for compatibility)
 */

import { describe, expect, it } from 'vitest';

// ============================================================================
// Crypto Helpers (matching actual implementations)
// ============================================================================

/**
 * Convert Uint8Array to base64 string (standard base64 with padding)
 * Matches Android's Base64.NO_WRAP (= standard base64 without line breaks)
 */
function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

/**
 * Convert base64 string to Uint8Array
 */
function fromBase64(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
}

/**
 * Convert Uint8Array to hex string
 */
function toHex(bytes: Uint8Array): string {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Convert hex string to Uint8Array
 */
function fromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substr(i, 2), 16);
  }
  return bytes;
}

// ============================================================================
// Android-Side Operations (Key Wrapping)
// ============================================================================

/**
 * Wrap a key using AES-256-GCM (simulates Android MasterKeyManager.wrapKeyWith)
 * Wire format: nonce(12 bytes) || ciphertext || gcmTag(16 bytes)
 *
 * @param keyToWrap - The key to wrap (e.g., video_key, library_key)
 * @param wrappingKey - The key to wrap with (e.g., library_key, share_secret)
 * @returns Base64-encoded wrapped key
 */
async function wrapKey(keyToWrap: Uint8Array, wrappingKey: Uint8Array): Promise<string> {
  // Generate random 12-byte nonce
  const nonce = crypto.getRandomValues(new Uint8Array(12));

  // Import wrapping key for AES-256-GCM
  const key = await crypto.subtle.importKey(
    'raw',
    wrappingKey,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  // Encrypt with AES-256-GCM (no AAD for key wrapping)
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, tagLength: 128 }, // 128-bit tag = 16 bytes
    key,
    keyToWrap
  );

  // Combine: nonce || ciphertext (ciphertext already includes the tag)
  const wrapped = new Uint8Array(nonce.length + ciphertext.byteLength);
  wrapped.set(nonce, 0);
  wrapped.set(new Uint8Array(ciphertext), nonce.length);

  return toBase64(wrapped);
}

/**
 * Encrypt a video chunk using AES-256-GCM (simulates Android chunk encryption)
 * Wire format: nonce(12 bytes) || ciphertext || gcmTag(16 bytes)
 *
 * @param chunkData - The chunk data to encrypt
 * @param videoKey - The video encryption key
 * @param chunkIndex - The chunk index (used as AAD)
 * @returns Encrypted chunk bytes
 */
async function encryptChunk(
  chunkData: Uint8Array,
  videoKey: Uint8Array,
  chunkIndex: number
): Promise<Uint8Array> {
  // Generate random 12-byte nonce
  const nonce = crypto.getRandomValues(new Uint8Array(12));

  // Import video key
  const key = await crypto.subtle.importKey(
    'raw',
    videoKey,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  // AAD: "chunk-N"
  const aad = new TextEncoder().encode(`chunk-${chunkIndex}`);

  // Encrypt
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: aad, tagLength: 128 },
    key,
    chunkData
  );

  // Combine: nonce || ciphertext
  const encrypted = new Uint8Array(nonce.length + ciphertext.byteLength);
  encrypted.set(nonce, 0);
  encrypted.set(new Uint8Array(ciphertext), nonce.length);

  return encrypted;
}

// ============================================================================
// Web-Side Operations (Key Unwrapping & Decryption)
// ============================================================================

/**
 * Unwrap library_key using share_secret (simulates web crypto.js decryptShareBlob)
 * Wire format: nonce(12 bytes) || ciphertext || gcmTag(16 bytes)
 *
 * @param encryptedBlobBase64 - Base64-encoded wrapped library_key
 * @param shareSecretBytes - The share_secret (32 bytes)
 * @returns Unwrapped library_key
 */
async function unwrapLibraryKey(
  encryptedBlobBase64: string,
  shareSecretBytes: Uint8Array
): Promise<Uint8Array> {
  const encrypted = fromBase64(encryptedBlobBase64);

  if (encrypted.length < 28) { // 12 nonce + 16 tag minimum
    throw new Error('Invalid wrapped key: too short');
  }

  // Extract nonce and ciphertext
  const nonce = encrypted.slice(0, 12);
  const ciphertext = encrypted.slice(12); // includes tag

  // Import share_secret
  const key = await crypto.subtle.importKey(
    'raw',
    shareSecretBytes,
    { name: 'AES-GCM' },
    false,
    ['decrypt']
  );

  // Decrypt (no AAD for key wrapping)
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: nonce },
    key,
    ciphertext
  );

  return new Uint8Array(decrypted);
}

/**
 * Unwrap video_key using library_key (simulates web crypto.js unwrapVideoKeyWithLibraryKey)
 * Wire format: nonce(12 bytes) || ciphertext || gcmTag(16 bytes)
 *
 * @param wrappedKeyBase64 - Base64-encoded wrapped video_key
 * @param libraryKeyBytes - The library_key (32 bytes)
 * @returns Unwrapped video_key
 */
async function unwrapVideoKey(
  wrappedKeyBase64: string,
  libraryKeyBytes: Uint8Array
): Promise<Uint8Array> {
  // Same logic as unwrapLibraryKey
  return unwrapLibraryKey(wrappedKeyBase64, libraryKeyBytes);
}

/**
 * Decrypt a video chunk (simulates web crypto.js decryptChunk)
 * Wire format: nonce(12 bytes) || ciphertext || gcmTag(16 bytes)
 *
 * @param encryptedData - Encrypted chunk bytes
 * @param videoKey - The video decryption key
 * @param chunkIndex - The chunk index (used as AAD)
 * @returns Decrypted chunk data
 */
async function decryptChunk(
  encryptedData: Uint8Array,
  videoKey: Uint8Array,
  chunkIndex: number
): Promise<Uint8Array> {
  if (encryptedData.length < 28) { // 12 nonce + 16 tag minimum
    throw new Error(`Invalid chunk ${chunkIndex} format`);
  }

  // Extract nonce and ciphertext
  const nonce = encryptedData.slice(0, 12);
  const ciphertext = encryptedData.slice(12);

  // Import video key
  const key = await crypto.subtle.importKey(
    'raw',
    videoKey,
    { name: 'AES-GCM' },
    false,
    ['decrypt']
  );

  // Try with AAD first, then without (for compatibility)
  const aad = new TextEncoder().encode(`chunk-${chunkIndex}`);

  try {
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: aad },
      key,
      ciphertext
    );
    return new Uint8Array(decrypted);
  } catch (e) {
    // Try without AAD (fallback for older versions)
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: nonce },
      key,
      ciphertext
    );
    return new Uint8Array(decrypted);
  }
}

// ============================================================================
// Tests
// ============================================================================

describe('Library Sharing Crypto Round-Trip', () => {
  it('should round-trip library_key wrapping with share_secret', async () => {
    // 1. Generate keys (simulating Android)
    const libraryKey = crypto.getRandomValues(new Uint8Array(32));
    const shareSecret = crypto.getRandomValues(new Uint8Array(32));

    // 2. Wrap library_key with share_secret (Android)
    const wrappedLibraryKey = await wrapKey(libraryKey, shareSecret);

    // 3. Verify base64 format
    expect(wrappedLibraryKey).toMatch(/^[A-Za-z0-9+/]+=*$/);

    // 4. Unwrap library_key with share_secret (Web)
    const unwrappedLibraryKey = await unwrapLibraryKey(wrappedLibraryKey, shareSecret);

    // 5. Verify round-trip
    expect(toHex(unwrappedLibraryKey)).toBe(toHex(libraryKey));
  });

  it('should round-trip video_key wrapping with library_key', async () => {
    // 1. Generate keys
    const videoKey = crypto.getRandomValues(new Uint8Array(32));
    const libraryKey = crypto.getRandomValues(new Uint8Array(32));

    // 2. Wrap video_key with library_key (Android)
    const wrappedVideoKey = await wrapKey(videoKey, libraryKey);

    // 3. Unwrap video_key with library_key (Web)
    const unwrappedVideoKey = await unwrapVideoKey(wrappedVideoKey, libraryKey);

    // 4. Verify round-trip
    expect(toHex(unwrappedVideoKey)).toBe(toHex(videoKey));
  });

  it('should complete full E2E flow: share_secret → library_key → video_key → chunk', async () => {
    // 1. Android: Generate all keys
    const shareSecret = crypto.getRandomValues(new Uint8Array(32));
    const libraryKey = crypto.getRandomValues(new Uint8Array(32));
    const videoKey = crypto.getRandomValues(new Uint8Array(32));

    // 2. Android: Wrap video_key with library_key
    const wrappedVideoKey = await wrapKey(videoKey, libraryKey);

    // 3. Android: Wrap library_key with share_secret
    const wrappedLibraryKey = await wrapKey(libraryKey, shareSecret);

    // 4. Android: Encrypt a sample chunk
    const chunkData = new TextEncoder().encode('This is a test video chunk');
    const encryptedChunk = await encryptChunk(chunkData, videoKey, 0);

    // --- Data flows over network ---
    // Server stores: wrappedLibraryKey (encrypted_blob), wrappedVideoKey (on videos table)
    // URL contains: shareSecret (in fragment #s=...)

    // 5. Web: Unwrap library_key using share_secret
    const unwrappedLibraryKey = await unwrapLibraryKey(wrappedLibraryKey, shareSecret);
    expect(toHex(unwrappedLibraryKey)).toBe(toHex(libraryKey));

    // 6. Web: Unwrap video_key using library_key
    const unwrappedVideoKey = await unwrapVideoKey(wrappedVideoKey, unwrappedLibraryKey);
    expect(toHex(unwrappedVideoKey)).toBe(toHex(videoKey));

    // 7. Web: Decrypt chunk using video_key
    const decryptedChunk = await decryptChunk(encryptedChunk, unwrappedVideoKey, 0);
    expect(new TextDecoder().decode(decryptedChunk)).toBe('This is a test video chunk');
  });

  it('should fail unwrapping with wrong share_secret', async () => {
    const libraryKey = crypto.getRandomValues(new Uint8Array(32));
    const shareSecret = crypto.getRandomValues(new Uint8Array(32));
    const wrongSecret = crypto.getRandomValues(new Uint8Array(32));

    const wrappedLibraryKey = await wrapKey(libraryKey, shareSecret);

    await expect(
      unwrapLibraryKey(wrappedLibraryKey, wrongSecret)
    ).rejects.toThrow();
  });

  it('should fail unwrapping with wrong library_key', async () => {
    const videoKey = crypto.getRandomValues(new Uint8Array(32));
    const libraryKey = crypto.getRandomValues(new Uint8Array(32));
    const wrongLibraryKey = crypto.getRandomValues(new Uint8Array(32));

    const wrappedVideoKey = await wrapKey(videoKey, libraryKey);

    await expect(
      unwrapVideoKey(wrappedVideoKey, wrongLibraryKey)
    ).rejects.toThrow();
  });

  it('should fail with corrupted wrapped key (tampered ciphertext)', async () => {
    const libraryKey = crypto.getRandomValues(new Uint8Array(32));
    const shareSecret = crypto.getRandomValues(new Uint8Array(32));

    const wrappedLibraryKey = await wrapKey(libraryKey, shareSecret);

    // Tamper with the ciphertext
    const bytes = fromBase64(wrappedLibraryKey);
    bytes[20] ^= 0xFF; // Flip bits in middle of ciphertext
    const corruptedWrappedKey = toBase64(bytes);

    await expect(
      unwrapLibraryKey(corruptedWrappedKey, shareSecret)
    ).rejects.toThrow();
  });

  it('should fail with corrupted wrapped key (tampered tag)', async () => {
    const libraryKey = crypto.getRandomValues(new Uint8Array(32));
    const shareSecret = crypto.getRandomValues(new Uint8Array(32));

    const wrappedLibraryKey = await wrapKey(libraryKey, shareSecret);

    // Tamper with the GCM tag (last 16 bytes)
    const bytes = fromBase64(wrappedLibraryKey);
    bytes[bytes.length - 1] ^= 0x01; // Flip last bit of tag
    const corruptedWrappedKey = toBase64(bytes);

    await expect(
      unwrapLibraryKey(corruptedWrappedKey, shareSecret)
    ).rejects.toThrow();
  });

  it('should fail with truncated wrapped key (too short)', async () => {
    const shareSecret = crypto.getRandomValues(new Uint8Array(32));

    // Create a wrapped key that's too short (less than 12 nonce + 16 tag)
    const tooShort = toBase64(new Uint8Array(20)); // Only 20 bytes

    await expect(
      unwrapLibraryKey(tooShort, shareSecret)
    ).rejects.toThrow('too short');
  });

  it('should handle empty data gracefully (edge case)', async () => {
    const wrappingKey = crypto.getRandomValues(new Uint8Array(32));

    // Wrap empty data
    const emptyData = new Uint8Array(0);
    const wrappedEmpty = await wrapKey(emptyData, wrappingKey);

    // Unwrap should succeed and return empty
    const unwrapped = await unwrapLibraryKey(wrappedEmpty, wrappingKey);
    expect(unwrapped.length).toBe(0);
  });

  it('should handle single-byte data (edge case)', async () => {
    const wrappingKey = crypto.getRandomValues(new Uint8Array(32));

    // Wrap single byte
    const singleByte = new Uint8Array([0x42]);
    const wrappedSingle = await wrapKey(singleByte, wrappingKey);

    // Unwrap should succeed
    const unwrapped = await unwrapLibraryKey(wrappedSingle, wrappingKey);
    expect(unwrapped.length).toBe(1);
    expect(unwrapped[0]).toBe(0x42);
  });

  it('should verify wire format structure (nonce + ciphertext + tag)', async () => {
    const libraryKey = crypto.getRandomValues(new Uint8Array(32));
    const shareSecret = crypto.getRandomValues(new Uint8Array(32));

    const wrappedLibraryKey = await wrapKey(libraryKey, shareSecret);
    const wrappedBytes = fromBase64(wrappedLibraryKey);

    // Verify structure: 12 (nonce) + 32 (plaintext) + 16 (tag) = 60 bytes
    expect(wrappedBytes.length).toBe(60);

    // Nonce is first 12 bytes (should be random, not all zeros)
    const nonce = wrappedBytes.slice(0, 12);
    const allZeros = nonce.every(b => b === 0);
    expect(allZeros).toBe(false);
  });

  it('should decrypt chunks without AAD (fallback compatibility)', async () => {
    // Simulate old chunk encryption without AAD
    const videoKey = crypto.getRandomValues(new Uint8Array(32));
    const chunkData = new TextEncoder().encode('Old chunk without AAD');

    // Encrypt without AAD
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    const key = await crypto.subtle.importKey(
      'raw',
      videoKey,
      { name: 'AES-GCM' },
      false,
      ['encrypt']
    );

    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, tagLength: 128 }, // No AAD
      key,
      chunkData
    );

    const encrypted = new Uint8Array(nonce.length + ciphertext.byteLength);
    encrypted.set(nonce, 0);
    encrypted.set(new Uint8Array(ciphertext), nonce.length);

    // Decrypt should succeed (fallback to no AAD)
    const decrypted = await decryptChunk(encrypted, videoKey, 0);
    expect(new TextDecoder().decode(decrypted)).toBe('Old chunk without AAD');
  });

  it('should use different nonces for each wrapping operation', async () => {
    const libraryKey = crypto.getRandomValues(new Uint8Array(32));
    const shareSecret = crypto.getRandomValues(new Uint8Array(32));

    // Wrap the same key twice
    const wrapped1 = await wrapKey(libraryKey, shareSecret);
    const wrapped2 = await wrapKey(libraryKey, shareSecret);

    // The wrapped keys should be different (due to random nonces)
    expect(wrapped1).not.toBe(wrapped2);

    // But both should unwrap to the same key
    const unwrapped1 = await unwrapLibraryKey(wrapped1, shareSecret);
    const unwrapped2 = await unwrapLibraryKey(wrapped2, shareSecret);
    expect(toHex(unwrapped1)).toBe(toHex(libraryKey));
    expect(toHex(unwrapped2)).toBe(toHex(libraryKey));
  });

  it('should handle keys of correct length (32 bytes)', async () => {
    const videoKey = crypto.getRandomValues(new Uint8Array(32));
    const libraryKey = crypto.getRandomValues(new Uint8Array(32));
    const shareSecret = crypto.getRandomValues(new Uint8Array(32));

    expect(videoKey.length).toBe(32);
    expect(libraryKey.length).toBe(32);
    expect(shareSecret.length).toBe(32);

    // All wrapping operations should work
    const wrappedVideo = await wrapKey(videoKey, libraryKey);
    const wrappedLibrary = await wrapKey(libraryKey, shareSecret);

    expect(wrappedVideo).toBeDefined();
    expect(wrappedLibrary).toBeDefined();
  });
});

// ============================================================================
// Integration Test: Multi-Video Scenario
// ============================================================================

describe('Library Sharing - Multi-Video Scenario', () => {
  it('should handle multiple videos with one library_key', async () => {
    // 1. One share_secret and library_key per share
    const shareSecret = crypto.getRandomValues(new Uint8Array(32));
    const libraryKey = crypto.getRandomValues(new Uint8Array(32));

    // 2. Multiple videos, each with own video_key
    const video1Key = crypto.getRandomValues(new Uint8Array(32));
    const video2Key = crypto.getRandomValues(new Uint8Array(32));
    const video3Key = crypto.getRandomValues(new Uint8Array(32));

    // 3. Wrap all video keys with the same library_key
    const wrappedVideo1 = await wrapKey(video1Key, libraryKey);
    const wrappedVideo2 = await wrapKey(video2Key, libraryKey);
    const wrappedVideo3 = await wrapKey(video3Key, libraryKey);

    // 4. Wrap library_key with share_secret
    const wrappedLibraryKey = await wrapKey(libraryKey, shareSecret);

    // --- Web side ---

    // 5. Unwrap library_key once
    const unwrappedLibraryKey = await unwrapLibraryKey(wrappedLibraryKey, shareSecret);

    // 6. Unwrap all video keys with the same library_key
    const unwrappedVideo1 = await unwrapVideoKey(wrappedVideo1, unwrappedLibraryKey);
    const unwrappedVideo2 = await unwrapVideoKey(wrappedVideo2, unwrappedLibraryKey);
    const unwrappedVideo3 = await unwrapVideoKey(wrappedVideo3, unwrappedLibraryKey);

    // 7. Verify all keys match
    expect(toHex(unwrappedVideo1)).toBe(toHex(video1Key));
    expect(toHex(unwrappedVideo2)).toBe(toHex(video2Key));
    expect(toHex(unwrappedVideo3)).toBe(toHex(video3Key));

    // 8. Decrypt chunks from different videos
    const chunk1 = new TextEncoder().encode('Video 1 chunk');
    const chunk2 = new TextEncoder().encode('Video 2 chunk');
    const chunk3 = new TextEncoder().encode('Video 3 chunk');

    const encrypted1 = await encryptChunk(chunk1, video1Key, 0);
    const encrypted2 = await encryptChunk(chunk2, video2Key, 0);
    const encrypted3 = await encryptChunk(chunk3, video3Key, 0);

    const decrypted1 = await decryptChunk(encrypted1, unwrappedVideo1, 0);
    const decrypted2 = await decryptChunk(encrypted2, unwrappedVideo2, 0);
    const decrypted3 = await decryptChunk(encrypted3, unwrappedVideo3, 0);

    expect(new TextDecoder().decode(decrypted1)).toBe('Video 1 chunk');
    expect(new TextDecoder().decode(decrypted2)).toBe('Video 2 chunk');
    expect(new TextDecoder().decode(decrypted3)).toBe('Video 3 chunk');
  });

  it('should isolate different shares (different share_secrets)', async () => {
    // Share 1
    const shareSecret1 = crypto.getRandomValues(new Uint8Array(32));
    const libraryKey1 = crypto.getRandomValues(new Uint8Array(32));
    const videoKey1 = crypto.getRandomValues(new Uint8Array(32));

    // Share 2
    const shareSecret2 = crypto.getRandomValues(new Uint8Array(32));
    const libraryKey2 = crypto.getRandomValues(new Uint8Array(32));
    const videoKey2 = crypto.getRandomValues(new Uint8Array(32));

    // Wrap keys
    const wrappedLibrary1 = await wrapKey(libraryKey1, shareSecret1);
    const wrappedVideo1 = await wrapKey(videoKey1, libraryKey1);

    const wrappedLibrary2 = await wrapKey(libraryKey2, shareSecret2);
    const wrappedVideo2 = await wrapKey(videoKey2, libraryKey2);

    // Share 1 secret should NOT unwrap Share 2 library
    await expect(
      unwrapLibraryKey(wrappedLibrary2, shareSecret1)
    ).rejects.toThrow();

    // Share 1 library should NOT unwrap Share 2 video
    const unwrappedLibrary1 = await unwrapLibraryKey(wrappedLibrary1, shareSecret1);
    await expect(
      unwrapVideoKey(wrappedVideo2, unwrappedLibrary1)
    ).rejects.toThrow();

    // But correct combinations should work
    const unwrappedLibrary2 = await unwrapLibraryKey(wrappedLibrary2, shareSecret2);
    const unwrappedVideo2 = await unwrapVideoKey(wrappedVideo2, unwrappedLibrary2);
    expect(toHex(unwrappedVideo2)).toBe(toHex(videoKey2));
  });
});
