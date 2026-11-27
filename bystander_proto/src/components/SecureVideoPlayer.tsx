"use client";

import { useState, useEffect, useRef } from "react";
import { reassembleVideo } from "../lib/reassemble";
import { importKey } from "../lib/crypto";

interface SecureVideoPlayerProps {
  chunkUrls: { index: number; url: string }[];
  encryptionKey: CryptoKey | string;
}

export function SecureVideoPlayer({ chunkUrls, encryptionKey }: SecureVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;

    async function loadVideo() {
      try {
        setLoading(true);
        const key =
          typeof encryptionKey === "string"
            ? await importKey(encryptionKey)
            : encryptionKey;

        const blob = await reassembleVideo(chunkUrls, key);
        objectUrl = URL.createObjectURL(blob);

        if (videoRef.current) {
          videoRef.current.src = objectUrl;
        }
      } catch (err) {
        setError("Failed to decrypt video. Check your encryption key.");
      } finally {
        setLoading(false);
      }
    }

    if (chunkUrls.length > 0) {
      loadVideo();
    }

    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [chunkUrls, encryptionKey]);

  if (error) {
    return (
      <div className="bg-red-900/30 border border-red-700 rounded-lg p-4 text-red-300">
        {error}
      </div>
    );
  }

  return (
    <div className="relative rounded-lg overflow-hidden bg-black">
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-900">
          <div className="text-gray-400">Decrypting video...</div>
        </div>
      )}
      <video
        ref={videoRef}
        controls
        playsInline
        className="w-full"
      />
    </div>
  );
}
