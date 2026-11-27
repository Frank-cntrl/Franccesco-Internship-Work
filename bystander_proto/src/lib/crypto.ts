export async function generateKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );
}

export async function exportKey(key: CryptoKey): Promise<string> {
  const raw = await crypto.subtle.exportKey("raw", key);
  return btoa(Array.from(new Uint8Array(raw), (b) => String.fromCharCode(b)).join(""));
}

export async function importKey(base64: string): Promise<CryptoKey> {
  const raw = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
}

export async function encryptChunk(
  data: Uint8Array<ArrayBuffer>,
  key: CryptoKey
): Promise<{ ciphertext: ArrayBuffer; iv: Uint8Array }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    data
  );
  return { ciphertext, iv };
}

export async function decryptChunk(
  ciphertext: ArrayBuffer,
  iv: Uint8Array<ArrayBuffer>,
  key: CryptoKey
): Promise<ArrayBuffer> {
  return crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
}

// Chunk payload format:
// [4-byte chunk index (big-endian)][12-byte IV][encrypted data with GCM auth tag]
export function buildChunkPayload(
  chunkIndex: number,
  iv: Uint8Array,
  ciphertext: ArrayBuffer
): ArrayBuffer {
  const buffer = new ArrayBuffer(4 + 12 + ciphertext.byteLength);
  const view = new DataView(buffer);

  view.setUint32(0, chunkIndex, false); // big-endian

  const byteArray = new Uint8Array(buffer);
  byteArray.set(iv, 4);
  byteArray.set(new Uint8Array(ciphertext), 16);

  return buffer;
}

export function parseChunkPayload(payload: ArrayBuffer): {
  chunkIndex: number;
  iv: Uint8Array;
  ciphertext: ArrayBuffer;
} {
  const view = new DataView(payload);
  const chunkIndex = view.getUint32(0, false);
  // Make copies (not views) — Web Crypto requires owned buffers
  const iv = new Uint8Array(payload.slice(4, 16));
  const ciphertext = payload.slice(16);

  return { chunkIndex, iv, ciphertext };
}
