/**
 * @jest-environment node
 */
import {
  generateKey,
  exportKey,
  importKey,
  encryptChunk,
  decryptChunk,
  buildChunkPayload,
  parseChunkPayload,
} from "../../lib/crypto";

// Polyfill Web Crypto for Node test environment
import { webcrypto } from "crypto";
if (!globalThis.crypto) {
  (globalThis as any).crypto = webcrypto;
}

describe("crypto", () => {
  test("generateKey returns a CryptoKey", async () => {
    const key = await generateKey();
    expect(key).toBeDefined();
    expect(key.algorithm).toMatchObject({ name: "AES-GCM", length: 256 });
  });

  test("exportKey and importKey round-trip", async () => {
    const key = await generateKey();
    const exported = await exportKey(key);
    expect(typeof exported).toBe("string");
    expect(exported.length).toBeGreaterThan(0);

    const reimported = await importKey(exported);
    expect(reimported.algorithm).toMatchObject({ name: "AES-GCM", length: 256 });
  });

  test("encryptChunk and decryptChunk round-trip", async () => {
    const key = await generateKey();
    const plaintext = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);

    const { ciphertext, iv } = await encryptChunk(plaintext, key);
    expect(ciphertext.byteLength).toBeGreaterThan(plaintext.byteLength);

    const decrypted = await decryptChunk(ciphertext, iv, key);
    expect(new Uint8Array(decrypted)).toEqual(plaintext);
  });

  test("each encryption produces a unique IV", async () => {
    const key = await generateKey();
    const data = new Uint8Array([1, 2, 3]);

    const result1 = await encryptChunk(data, key);
    const result2 = await encryptChunk(data, key);

    expect(result1.iv).not.toEqual(result2.iv);
  });

  test("buildChunkPayload and parseChunkPayload round-trip", async () => {
    const key = await generateKey();
    const plaintext = new Uint8Array([10, 20, 30, 40, 50]);
    const chunkIndex = 42;

    const { ciphertext, iv } = await encryptChunk(plaintext, key);
    const payload = buildChunkPayload(chunkIndex, iv, ciphertext);

    expect(payload instanceof ArrayBuffer).toBe(true);

    const parsed = parseChunkPayload(payload);
    expect(parsed.chunkIndex).toBe(42);
    expect(parsed.iv.byteLength).toBe(12);
    expect(parsed.ciphertext.byteLength).toBe(ciphertext.byteLength);

    const decrypted = await decryptChunk(parsed.ciphertext, parsed.iv, key);
    expect(new Uint8Array(decrypted)).toEqual(plaintext);
  });

  test("decryption with wrong key fails", async () => {
    const key1 = await generateKey();
    const key2 = await generateKey();
    const plaintext = new Uint8Array([1, 2, 3]);

    const { ciphertext, iv } = await encryptChunk(plaintext, key1);
    await expect(decryptChunk(ciphertext, iv, key2)).rejects.toThrow();
  });
});
