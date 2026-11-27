"use client";

import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { importKey, decryptChunk, parseChunkPayload } from "../../lib/crypto";

export default function DemoViewPage() {
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("s");
  const encodedKey = searchParams.get("k");

  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState("Loading...");
  const [error, setError] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [stats, setStats] = useState({ chunks: 0, bytes: 0 });

  useEffect(() => {
    if (!sessionId || !encodedKey) {
      setError("Missing session or key in URL. Scan the QR code from the recording device.");
      return;
    }

    async function loadAndDecrypt() {
      try {
        setStatus("Fetching encrypted video from server...");

        const res = await fetch(`/api/demo?id=${sessionId}`);
        if (!res.ok) {
          throw new Error("Video not found or expired");
        }

        const { chunks: base64Chunks } = await res.json();
        setStatus(`Downloaded ${base64Chunks.length} encrypted chunks. Decrypting...`);

        // Import the key from URL
        const key = await importKey(decodeURIComponent(encodedKey));

        // Decode base64 chunks to ArrayBuffers
        const encryptedChunks: ArrayBuffer[] = base64Chunks.map((b64: string) => {
          const binary = atob(b64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          return bytes.buffer;
        });

        // Decrypt each chunk
        let totalBytes = 0;
        const decryptedParts: ArrayBuffer[] = [];
        for (let i = 0; i < encryptedChunks.length; i++) {
          setStatus(`Decrypting chunk ${i + 1}/${encryptedChunks.length}...`);
          const { iv, ciphertext } = parseChunkPayload(encryptedChunks[i]);
          const decrypted = await decryptChunk(ciphertext, iv, key);
          decryptedParts.push(decrypted);
          totalBytes += encryptedChunks[i].byteLength;
        }

        setStats({ chunks: encryptedChunks.length, bytes: totalBytes });

        // Reassemble into playable video
        const blob = new Blob(decryptedParts, { type: "video/webm" });
        const url = URL.createObjectURL(blob);
        setVideoUrl(url);
        setStatus("Decryption complete!");
      } catch (err: any) {
        console.error(err);
        setError(err.message || "Failed to decrypt");
      }
    }

    loadAndDecrypt();
  }, [sessionId, encodedKey]);

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  };

  return (
    <main className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md">
        <h1 className="text-2xl font-bold text-center mb-2">Jotto Secure Viewer</h1>
        <p className="text-gray-400 text-center text-sm mb-6">
          This video was E2E encrypted. Decrypting on your device only.
        </p>

        {error && (
          <div className="bg-red-900/30 border border-red-700 rounded-lg p-4 text-red-300 text-sm mb-4">
            {error}
          </div>
        )}

        {!videoUrl && !error && (
          <div className="text-center py-12">
            <div className="animate-spin w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full mx-auto mb-4" />
            <p className="text-gray-400 text-sm">{status}</p>
          </div>
        )}

        {videoUrl && (
          <div>
            <div className="rounded-lg overflow-hidden border-2 border-green-600 mb-4">
              <video
                ref={videoRef}
                src={videoUrl}
                controls
                playsInline
                autoPlay
                className="w-full"
              />
            </div>
            <div className="bg-green-900/30 rounded-lg p-3 text-center">
              <div className="text-green-400 font-bold text-sm">Decrypted Successfully</div>
              <div className="text-gray-400 text-xs mt-1">
                {stats.chunks} chunks | {formatBytes(stats.bytes)} encrypted data
              </div>
              <div className="text-gray-500 text-xs mt-1">
                The key never left your device. The server only had encrypted noise.
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
