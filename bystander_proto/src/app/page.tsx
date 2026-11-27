"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { RecordButton } from "../components/RecordButton";
import { PanicWipeButton } from "../components/PanicWipeButton";
import { DecoyScreen } from "../components/DecoyScreen";
import { executePanicWipe } from "../lib/wipe";
import { ChunkedRecorder } from "../lib/recorder";
import { ChunkStreamer } from "../lib/stream";
import {
  encryptChunk,
  decryptChunk,
  buildChunkPayload,
  parseChunkPayload,
  generateKey,
  exportKey,
} from "../lib/crypto";
import QRCode from "qrcode";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://bystander-o8pr.onrender.com";
const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "wss://bystander-o8pr.onrender.com";

export default function Home() {
  const [isRecording, setIsRecording] = useState(false);
  const [isWiped, setIsWiped] = useState(false);
  const [chunksSent, setChunksSent] = useState(0);
  const [chunkSize, setChunkSize] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const [encryptedUrl, setEncryptedUrl] = useState<string | null>(null);
  const [decrypting, setDecrypting] = useState(false);
  const [hexPreview, setHexPreview] = useState<string>("");
  const [showProof, setShowProof] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [phoneUrl, setPhoneUrl] = useState<string | null>(null);

  const recorderRef = useRef<ChunkedRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const streamersRef = useRef<Map<string, ChunkStreamer>>(new Map());
  const encryptedChunksRef = useRef<ArrayBuffer[]>([]);
  const demoKeyRef = useRef<CryptoKey | null>(null);

  useEffect(() => {
    if (videoPreviewRef.current && streamRef.current && isRecording) {
      videoPreviewRef.current.srcObject = streamRef.current;
    }
  }, [isRecording]);

  const handleStart = useCallback(async () => {
    setError(null);
    setChunksSent(0);
    setChunkSize(0);
    setPlaybackUrl(null);
    setEncryptedUrl(null);
    setHexPreview("");
    setShowProof(false);
    encryptedChunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      streamRef.current = stream;

      const demoKey = await generateKey();
      demoKeyRef.current = demoKey;

      let sessionId = "demo-" + Date.now();
      let serverConnected = false;
      try {
        const res = await fetch(`${API_URL}/sessions`, {
          method: "POST",
          headers: {
            Authorization: "Bearer demo",
            "Content-Type": "application/json",
          },
        });
        if (res.ok) {
          const session = await res.json();
          sessionId = session.id;
          serverConnected = true;
        }
      } catch {
        // Demo mode
      }

      const recorder = new ChunkedRecorder(stream, async (blob, index) => {
        const arrayBuffer = await blob.arrayBuffer();
        const data = new Uint8Array(arrayBuffer);

        const { ciphertext, iv } = await encryptChunk(data, demoKey);
        const payload = buildChunkPayload(index, iv, ciphertext);

        encryptedChunksRef.current.push(payload);

        // Update hex preview with first chunk's encrypted bytes
        if (index === 0) {
          const bytes = new Uint8Array(payload);
          const hex = Array.from(bytes.slice(0, 64))
            .map((b) => b.toString(16).padStart(2, "0"))
            .join(" ");
          setHexPreview(hex);
        }

        if (serverConnected) {
          const streamer = streamersRef.current.get("demo");
          streamer?.sendChunk(payload);
        }

        setChunksSent((prev) => prev + 1);
        setChunkSize((prev) => prev + payload.byteLength);
      });

      if (serverConnected) {
        const streamer = new ChunkStreamer(
          `${WS_URL}/ws/chunks?sessionId=${sessionId}&userId=demo`
        );
        streamersRef.current.set("demo", streamer);
      }

      recorder.start();
      recorderRef.current = recorder;
      setIsRecording(true);
    } catch (err: any) {
      setError(err.message || "Failed to start recording");
    }
  }, []);

  const handleStop = useCallback(async () => {
    recorderRef.current?.stop();
    recorderRef.current = null;

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    for (const streamer of Array.from(streamersRef.current.values())) {
      streamer.close();
    }
    streamersRef.current.clear();

    setIsRecording(false);

    const chunks = encryptedChunksRef.current;
    const key = demoKeyRef.current;
    if (chunks.length > 0 && key) {
      setDecrypting(true);
      try {
        // Step 1: Create a blob from the RAW ENCRYPTED data (this won't play)
        const encryptedBlob = new Blob(chunks, { type: "video/webm" });
        setEncryptedUrl(URL.createObjectURL(encryptedBlob));

        // Step 2: Decrypt each chunk and reassemble (this WILL play)
        const decryptedParts: ArrayBuffer[] = [];
        for (const payload of chunks) {
          const { iv, ciphertext } = parseChunkPayload(payload);
          const decrypted = await decryptChunk(ciphertext, iv, key);
          decryptedParts.push(decrypted);
        }
        const decryptedBlob = new Blob(decryptedParts, { type: "video/webm" });
        setPlaybackUrl(URL.createObjectURL(decryptedBlob));
        setShowProof(true);

        // Upload encrypted chunks to demo API for phone viewing
        try {
          const keyStr = await exportKey(key);
          const sessionId = "demo-" + Date.now();
          const base64Chunks = chunks.map((buf) => {
            const bytes = new Uint8Array(buf);
            let binary = "";
            for (let i = 0; i < bytes.length; i++) {
              binary += String.fromCharCode(bytes[i]);
            }
            return btoa(binary);
          });

          await fetch("/api/demo", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId, chunks: base64Chunks, key: keyStr }),
          });

          // Build phone URL using computer's local IP
          const host = window.location.hostname;
          const port = window.location.port;
          const viewUrl = `http://${host}:${port}/demo-view?s=${sessionId}&k=${encodeURIComponent(keyStr)}`;
          setPhoneUrl(viewUrl);

          const qr = await QRCode.toDataURL(viewUrl, { width: 256, margin: 2 });
          setQrDataUrl(qr);
        } catch (err) {
          console.error("Failed to generate share link:", err);
        }
      } catch (err: any) {
        console.error("Decryption failed:", err);
        setError("Failed to decrypt video: " + (err.message || err));
      } finally {
        setDecrypting(false);
      }
    }
  }, []);

  const handleWipe = useCallback(async () => {
    recorderRef.current?.stop();
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    for (const streamer of Array.from(streamersRef.current.values())) {
      streamer.close();
    }
    streamersRef.current.clear();

    encryptedChunksRef.current = [];
    demoKeyRef.current = null;
    setPlaybackUrl(null);
    setEncryptedUrl(null);

    await executePanicWipe();
    setIsWiped(true);
  }, []);

  const handleDismissPlayback = useCallback(() => {
    if (playbackUrl) URL.revokeObjectURL(playbackUrl);
    if (encryptedUrl) URL.revokeObjectURL(encryptedUrl);
    setPlaybackUrl(null);
    setEncryptedUrl(null);
    setShowProof(false);
    setHexPreview("");
    setQrDataUrl(null);
    setPhoneUrl(null);
    encryptedChunksRef.current = [];
    setChunksSent(0);
    setChunkSize(0);
  }, [playbackUrl, encryptedUrl]);

  if (isWiped) {
    return <DecoyScreen />;
  }

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  };

  return (
    <main className="min-h-screen bg-gray-950 text-white flex flex-col items-center p-6">
      <div className="text-center mt-8">
        <h1 className="text-2xl font-bold">Jotto</h1>
        <p className="text-gray-400 mt-2">
          {decrypting
            ? "Decrypting video..."
            : isRecording
            ? `Recording — ${chunksSent} chunks encrypted (${formatBytes(chunkSize)})`
            : showProof
            ? "Encryption proof — compare below"
            : "Tap to start recording"}
        </p>
        {error && <p className="text-red-400 mt-2 text-sm">{error}</p>}
      </div>

      {/* Live camera preview while recording */}
      {isRecording && (
        <div className="w-full max-w-md my-4">
          <div className="rounded-lg overflow-hidden border-2 border-red-600">
            <video
              ref={videoPreviewRef}
              autoPlay
              muted
              playsInline
              className="w-full"
            />
            <div className="bg-red-600 text-center py-1 text-xs font-bold animate-pulse">
              RECORDING — ENCRYPTING LIVE
            </div>
          </div>

          {/* Show encrypted bytes in real-time */}
          {hexPreview && (
            <div className="mt-3 bg-gray-900 rounded-lg p-3 border border-gray-700">
              <div className="text-xs text-yellow-400 font-bold mb-1">
                Encrypted chunk data (hex):
              </div>
              <div className="font-mono text-[10px] text-gray-400 break-all leading-relaxed">
                {hexPreview}...
              </div>
              <div className="text-[10px] text-gray-600 mt-1">
                This is what the server sees — random gibberish without the key
              </div>
            </div>
          )}
        </div>
      )}

      {/* ENCRYPTION PROOF: side-by-side comparison */}
      {showProof && !isRecording && (
        <div className="w-full max-w-lg my-4 space-y-4">

          {/* Encrypted data hex dump */}
          {hexPreview && (
            <div className="bg-gray-900 rounded-lg p-4 border border-red-800">
              <div className="text-sm font-bold text-red-400 mb-2">
                Raw Encrypted Data (what the server stores)
              </div>
              <div className="font-mono text-[10px] text-gray-400 break-all leading-relaxed bg-black p-3 rounded">
                {hexPreview}...
              </div>
              <div className="text-xs text-gray-500 mt-2">
                Without the encryption key, this is meaningless noise
              </div>
            </div>
          )}

          {/* Try to play encrypted data — it won't work */}
          {encryptedUrl && (
            <div className="rounded-lg overflow-hidden border-2 border-red-800">
              <div className="bg-red-900/50 text-center py-2 text-sm font-bold text-red-400">
                Attempt to play ENCRYPTED data (won't work)
              </div>
              <div className="bg-black p-4">
                <video
                  src={encryptedUrl}
                  controls
                  playsInline
                  className="w-full"
                />
              </div>
              <div className="bg-red-900/30 text-center py-2 text-xs text-red-300">
                The video player can't read this — it's AES-256-GCM encrypted garbage
              </div>
            </div>
          )}

          {/* Play decrypted data — this works */}
          {playbackUrl && (
            <div className="rounded-lg overflow-hidden border-2 border-green-600">
              <div className="bg-green-900/50 text-center py-2 text-sm font-bold text-green-400">
                DECRYPTED with key — plays perfectly
              </div>
              <video
                src={playbackUrl}
                controls
                playsInline
                className="w-full"
              />
              <div className="bg-green-900/30 text-center py-2 text-xs text-green-300">
                {chunksSent} chunks decrypted ({formatBytes(chunkSize)} encrypted data)
              </div>
            </div>
          )}

          {/* QR code to view on phone */}
          {qrDataUrl && (
            <div className="bg-gray-900 rounded-lg p-4 border border-blue-700">
              <div className="text-sm font-bold text-blue-400 mb-2 text-center">
                View on your phone
              </div>
              <p className="text-xs text-gray-400 text-center mb-3">
                Scan this QR code with your phone (same WiFi network).
                The encrypted video will be sent to your phone and decrypted there.
              </p>
              <div className="flex justify-center">
                <img src={qrDataUrl} alt="QR Code" className="rounded" />
              </div>
              {phoneUrl && (
                <div className="mt-3">
                  <input
                    readOnly
                    value={phoneUrl}
                    onClick={(e) => (e.target as HTMLInputElement).select()}
                    className="w-full bg-black text-gray-400 text-[10px] p-2 rounded border border-gray-700 font-mono"
                  />
                </div>
              )}
            </div>
          )}

          <button
            onClick={handleDismissPlayback}
            className="w-full py-2 bg-gray-800 rounded text-sm text-gray-400 hover:bg-gray-700"
          >
            Dismiss & Record Again
          </button>
        </div>
      )}

      {/* Record button */}
      {!showProof && !isRecording && (
        <div className="flex-1 flex items-center justify-center">
          <RecordButton
            onStart={handleStart}
            onStop={handleStop}
            isRecording={isRecording}
          />
        </div>
      )}

      {isRecording && (
        <div className="my-4">
          <RecordButton
            onStart={handleStart}
            onStop={handleStop}
            isRecording={isRecording}
          />
        </div>
      )}

      <div className="w-full max-w-sm mb-8 space-y-4">
        <PanicWipeButton onWipe={handleWipe} />
        <p className="text-gray-600 text-xs text-center">
          {isRecording
            ? "Each chunk is AES-256-GCM encrypted in real-time"
            : "Video is encrypted on-device before streaming"}
        </p>
      </div>
    </main>
  );
}
