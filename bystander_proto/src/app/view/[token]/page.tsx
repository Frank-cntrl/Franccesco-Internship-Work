"use client";

import { useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { SecureVideoPlayer } from "../../../components/SecureVideoPlayer";
import { importKey } from "../../../lib/crypto";

export default function SecureViewerPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const sessionId = params.token as string;
  const contactId = searchParams.get("contact") || "";

  const [keyInput, setKeyInput] = useState("");
  const [viewing, setViewing] = useState<{
    chunkUrls: { index: number; url: string }[];
    key: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleDecrypt = async () => {
    setLoading(true);
    setError(null);

    try {
      // Verify the key is valid
      await importKey(keyInput);

      const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://bystander-o8pr.onrender.com";
      const res = await fetch(`${API_URL}/download/${sessionId}/${contactId}`);

      if (!res.ok) {
        throw new Error("Video not found or expired");
      }

      const { chunks } = await res.json();
      setViewing({ chunkUrls: chunks, key: keyInput });

      // Confirm download
      await fetch(`${API_URL}/download/${sessionId}/${contactId}/confirm`, {
        method: "POST",
      });
    } catch (err: any) {
      setError(err.message || "Invalid key or video not found");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-gray-950 text-white flex items-center justify-center p-6">
      <div className="w-full max-w-md">
        <h1 className="text-2xl font-bold text-center mb-2">Jotto Secure Viewer</h1>
        <p className="text-gray-400 text-center text-sm mb-8">
          Enter your decryption key to view the emergency video. The video is decrypted in your browser — the key never leaves your device.
        </p>

        {viewing ? (
          <SecureVideoPlayer
            chunkUrls={viewing.chunkUrls}
            encryptionKey={viewing.key}
          />
        ) : (
          <div className="space-y-4">
            <textarea
              placeholder="Paste your decryption key here..."
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              className="w-full bg-gray-800 text-white p-4 rounded-lg border border-gray-700 h-24 font-mono text-sm"
            />
            {error && (
              <div className="text-red-400 text-sm">{error}</div>
            )}
            <button
              onClick={handleDecrypt}
              disabled={loading || !keyInput.trim()}
              className="w-full py-3 bg-blue-600 rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 transition-all"
            >
              {loading ? "Loading..." : "Decrypt & View"}
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
