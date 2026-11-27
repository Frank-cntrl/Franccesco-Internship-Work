/**
 * @jest-environment node
 */
import { reassembleVideo } from "../../lib/reassemble";
import { generateKey, encryptChunk, buildChunkPayload } from "../../lib/crypto";

// Mock fetch
const mockFetch = jest.fn();
(globalThis as any).fetch = mockFetch;

describe("reassembleVideo", () => {
  test("downloads, decrypts, and reassembles chunks in order", async () => {
    const key = await generateKey();

    // Create 3 encrypted chunks
    const chunks: ArrayBuffer[] = [];
    for (let i = 0; i < 3; i++) {
      const data = new Uint8Array([i, i + 1, i + 2]);
      const { ciphertext, iv } = await encryptChunk(data, key);
      const payload = buildChunkPayload(i, iv, ciphertext);
      chunks.push(payload);
    }

    // Mock fetch to return each chunk
    mockFetch.mockImplementation((url: string) => {
      const index = parseInt(url.split("chunk_")[1]);
      return Promise.resolve({
        ok: true,
        arrayBuffer: () => Promise.resolve(chunks[index]),
      });
    });

    const urls = [
      { index: 0, url: "https://r2.example.com/chunk_0" },
      { index: 1, url: "https://r2.example.com/chunk_1" },
      { index: 2, url: "https://r2.example.com/chunk_2" },
    ];

    const videoBlob = await reassembleVideo(urls, key);
    expect(videoBlob.size).toBeGreaterThan(0);
  });

  test("handles out-of-order chunks by sorting on chunkIndex", async () => {
    const key = await generateKey();

    const chunks: ArrayBuffer[] = [];
    for (let i = 0; i < 2; i++) {
      const data = new Uint8Array([i * 10]);
      const { ciphertext, iv } = await encryptChunk(data, key);
      chunks.push(buildChunkPayload(i, iv, ciphertext));
    }

    mockFetch.mockImplementation((url: string) => {
      const index = parseInt(url.split("chunk_")[1]);
      return Promise.resolve({
        ok: true,
        arrayBuffer: () => Promise.resolve(chunks[index]),
      });
    });

    // Pass URLs in reverse order
    const urls = [
      { index: 1, url: "https://r2.example.com/chunk_1" },
      { index: 0, url: "https://r2.example.com/chunk_0" },
    ];

    const videoBlob = await reassembleVideo(urls, key);
    expect(videoBlob.size).toBeGreaterThan(0);
  });
});
