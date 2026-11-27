import { parseChunkPayload, decryptChunk } from "./crypto";

interface ChunkUrl {
  index: number;
  url: string;
}

export async function reassembleVideo(
  chunkUrls: ChunkUrl[],
  key: CryptoKey
): Promise<Blob> {
  // Download all chunks in parallel
  const downloads = await Promise.all(
    chunkUrls.map(async ({ url }) => {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to download chunk: ${response.status}`);
      }
      return response.arrayBuffer();
    })
  );

  // Parse and sort by chunk index
  const parsed = downloads.map((payload) => parseChunkPayload(payload));
  parsed.sort((a, b) => a.chunkIndex - b.chunkIndex);

  // Decrypt each chunk
  const decryptedParts: ArrayBuffer[] = [];
  for (const chunk of parsed) {
    const decrypted = await decryptChunk(chunk.ciphertext, chunk.iv as Uint8Array<ArrayBuffer>, key);
    decryptedParts.push(decrypted);
  }

  return new Blob(decryptedParts, { type: "video/webm" });
}
