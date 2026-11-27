/* eslint-disable jsx-a11y/media-has-caption */
"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { removeBackground } from "@imgly/background-removal";

import {
  connectToExtension,
  disconnectExtension,
  tryReconnect,
  isConnected,
  storeVideoInExtension,
  addToExtensionQueue,
  startExtensionPlayback,
  stopExtensionPlayback,
} from "../../lib/extension";
import {
  createRoom,
  joinRoom,
  leaveRoom,
  uploadVideo,
  addToQueue as relayAddToQueue,
  getQueue as relayGetQueue,
  deleteFromQueue as relayDeleteFromQueue,
  setPlayback as relaySetPlayback,
  getPlayback as relayGetPlayback,
  setOverlayConfig as relaySetOverlayConfig,
} from "../../lib/relay";
import { needsConversion, convertToWebM } from "../../lib/video-convert";
import { subscribeToRoom } from "../../lib/relay-sse";
import type { DragAction, EditorState } from "./types";
import { useHistory } from "./use-history";
import {
  buildKeepSegmentsForTimeline,
  mapEditedToSourceTime,
  mapSourceToEditedTime,
} from "./timeline-utils";
import { Timeline } from "./Timeline";
import { VideoPreview } from "./VideoPreview";
import { WatermarkPanel } from "./WatermarkPanel";
import { CutSegmentsList } from "./CutSegmentsList";

export default function EditorPageWrapper() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0f0f1a] flex items-center justify-center text-white">Loading...</div>}>
      <EditorPage />
    </Suspense>
  );
}

function EditorPage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoContainerRef = useRef<HTMLDivElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const [videoSrc, setVideoSrc] = useState<string | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [introUrl, setIntroUrl] = useState<string | null>(null);
  const [outroUrl, setOutroUrl] = useState<string | null>(null);
  const [watermarkUrl, setWatermarkUrl] = useState<string | null>(null);
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [currentEditedTime, setCurrentEditedTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isRemovingBg, setIsRemovingBg] = useState(false);
  const [bgRemovalProgress, setBgRemovalProgress] = useState("");
  const [originalWatermarkUrl, setOriginalWatermarkUrl] = useState<string | null>(null);
  const [processedWatermarkUrl, setProcessedWatermarkUrl] = useState<string | null>(null);
  const [timelineMode, setTimelineMode] = useState<"scrub" | "cut">("scrub");
  const [selectedCutId, setSelectedCutId] = useState<string | null>(null);
  const [sidebarTab, setSidebarTab] = useState<"media" | "cuts" | "watermark" | "queue" | "responses">("media");
  const [extensionConnected, setExtensionConnected] = useState(false);
  const [isAddingToQueue, setIsAddingToQueue] = useState(false);
  const [queueStatus, setQueueStatus] = useState<string | null>(null);
  const [isPlayingQueue, setIsPlayingQueue] = useState(false);
  const [playingIndex, setPlayingIndex] = useState(0);
  const [isVideoPaused, setIsVideoPaused] = useState(true);
  const [overlayPosX, setOverlayPosX] = useState(15);
  const [overlayPosY, setOverlayPosY] = useState(80);
  const [overlaySize, setOverlaySize] = useState(25);
  const [overlayOpacity, setOverlayOpacity] = useState(100);
  const [remoteQueue, setRemoteQueue] = useState<Array<{ videoId: string; title: string; editConfig?: unknown }>>([]);
  // Per-item upload status: "uploading" | "queued" | "syncing" | "ready" | "error" | "too-large"
  const [itemStatus, setItemStatus] = useState<Record<string, { status: string; progress?: number }>>({});

  // ── Response feed state ──
  const [webhookConfig, setWebhookConfig] = useState<{ url: string; token: string; connected: boolean }>({ url: "", token: "", connected: false });
  const [responses, setResponses] = useState<Array<{ id: number; survey_name?: string; respondent_name?: string; respondent_email?: string; prompt_text?: string; content_type?: string; content?: string; transcript?: string; media_url?: string; created_at?: string }>>([]);
  const [responseLastId, setResponseLastId] = useState<number | null>(null);
  const responsePollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [newResponseCount, setNewResponseCount] = useState(0);
  const [isConverting, setIsConverting] = useState(false);
  const [convertProgress, setConvertProgress] = useState("");

  const originalWatermarkFile = useRef<File | null>(null);
  const processedWatermarkFile = useRef<File | null>(null);
  const dragAction = useRef<DragAction | null>(null);
  const wasPlayingBeforeDrag = useRef(false);
  const rafId = useRef<number | null>(null);
  const watermarkDrag = useRef<{ startX: number; startY: number; startWmX: number; startWmY: number } | null>(null);

  const {
    state: editorState,
    setState: setEditorState,
    pushSnapshot,
    undo,
    redo,
    canUndo,
    canRedo,
  } = useHistory({
    videoFile: null,
    startTime: 0,
    endTime: 0,
    cutSegments: [],
    introClip: null,
    outroClip: null,
    watermarkFile: null,
    watermarkEnabled: false,
    watermarkOpacity: 0.8,
    watermarkX: 85,
    watermarkY: 85,
    resolution: "1080p",
  } as EditorState);

  // Revoke all blob URLs on unmount only — individual handlers revoke old URLs when replacing them
  const urlsRef = useRef({ objectUrl, introUrl, outroUrl, watermarkUrl, originalWatermarkUrl, processedWatermarkUrl });
  urlsRef.current = { objectUrl, introUrl, outroUrl, watermarkUrl, originalWatermarkUrl, processedWatermarkUrl };
  useEffect(() => {
    return () => {
      const urls = urlsRef.current;
      const seen = new Set<string>();
      for (const url of Object.values(urls)) {
        if (url && !seen.has(url)) {
          seen.add(url);
          URL.revokeObjectURL(url);
        }
      }
      if (playbackRafId.current != null) cancelAnimationFrame(playbackRafId.current);
    };
  }, []);

  const clampToDuration = (value: number) => {
    if (videoDuration == null) return Math.max(0, value);
    return Math.min(Math.max(0, value), videoDuration);
  };

  // ── Connection state: "local" (same device) or "remote" (cross-device via relay) ──
  type ConnectionMode = "local" | "remote";
  const [connectionMode, setConnectionMode] = useState<ConnectionMode | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [pairCode, setPairCode] = useState<string | null>(null);
  const [remoteExtensionJoined, setRemoteExtensionJoined] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Auto-connect via ?code= URL parameter (from Connect tab QR scan)
  // Also auto-connect webhook via ?wh_url= and ?wh_token= params
  const searchParams = useSearchParams();
  const autoConnectCode = searchParams.get("code");
  const autoWhUrl = searchParams.get("wh_url");
  const autoWhToken = searchParams.get("wh_token");

  useEffect(() => {
    if (!autoConnectCode || connectionMode) return;
    let cancelled = false;
    const autoConnect = async () => {
      setIsConnecting(true);
      try {
        await joinRoom(autoConnectCode);
        if (cancelled) return;
        setPairCode(autoConnectCode);
        setConnectionMode("remote");

        // Auto-connect webhook if params provided
        if (autoWhUrl && autoWhToken) {
          try {
            const base = autoWhUrl.replace(/\/+$/, "");
            const resp = await fetch(`${base}/api/responses/${autoWhToken}`, { headers: { "ngrok-skip-browser-warning": "true" } });
            if (resp.ok) {
              const data = await resp.json();
              if (!cancelled) {
                setWebhookConfig({ url: autoWhUrl, token: autoWhToken, connected: true });
                if (data.responses?.length) setResponses(data.responses.slice(0, 50));
              }
            }
          } catch { /* webhook auto-connect failed silently */ }
        }
      } catch (err) {
        if (!cancelled) {
          setQueueStatus(`Failed to join: ${err instanceof Error ? err.message : "Room not found"}`);
          setTimeout(() => setQueueStatus(null), 4000);
        }
      } finally {
        if (!cancelled) setIsConnecting(false);
      }
    };
    autoConnect();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoConnectCode]);

  // Try to restore local connection on mount
  useEffect(() => {
    let cancelled = false;
    const restore = async () => {
      if (isConnected()) {
        const ok = await tryReconnect();
        if (!cancelled && ok) {
          setExtensionConnected(true);
          setConnectionMode("local");
        }
      }
    };
    restore();
    return () => { cancelled = true; };
  }, []);

  // Subscribe to real-time SSE events when paired (replaces polling)
  useEffect(() => {
    if (!pairCode) return;
    const unsubscribe = subscribeToRoom(pairCode, {
      onPlayback: (p) => {
        setIsPlayingQueue(p.active);
        setPlayingIndex(p.queueIndex);
        setIsVideoPaused(!p.playing);
      },
      onQueue: (q) => setRemoteQueue(q),
      onStatus: (s) => {
        setRemoteExtensionJoined(s.extension_active);
        setExtensionConnected(s.extension_active);
      },
      onError: () => {
        // EventSource auto-reconnects — only clear state if room truly expired
      },
    });
    return unsubscribe;
  }, [pairCode]);

  // ── Local connect (same device, postMessage) ──
  const handleLocalConnect = async () => {
    setIsConnecting(true);
    const ok = await connectToExtension(3000);
    setExtensionConnected(ok);
    if (ok) setConnectionMode("local");
    setIsConnecting(false);
    if (!ok) {
      setQueueStatus("Extension not found on this device");
      setTimeout(() => setQueueStatus(null), 4000);
    }
  };

  // ── Remote connect (cross-device, creates a pairing room) ──
  const handleRemoteConnect = async () => {
    setIsConnecting(true);
    // Clean up any previous pairing state
    if (pollRef.current) clearInterval(pollRef.current);
    setConnectionMode(null);
    setPairCode(null);
    setRemoteExtensionJoined(false);
    setExtensionConnected(false);
    try {
      const code = await createRoom();
      setPairCode(code);
      setConnectionMode("remote");
    } catch (err) {
      setQueueStatus(
        `Failed: ${err instanceof Error ? err.message : "Server error"}`
      );
      setTimeout(() => setQueueStatus(null), 4000);
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnect = () => {
    if (connectionMode === "local") {
      disconnectExtension();
    } else if (connectionMode === "remote" && pairCode) {
      leaveRoom(pairCode);
    }
    if (pollRef.current) clearInterval(pollRef.current);
    setExtensionConnected(false);
    setConnectionMode(null);
    setPairCode(null);
    setRemoteExtensionJoined(false);
    setIsPlayingQueue(false);
  };

  // ── Playback controls ──
  const handlePlayAt = async (index: number) => {
    // Optimistic UI update
    setIsPlayingQueue(true);
    setPlayingIndex(index);
    setIsVideoPaused(true);
    try {
      if (connectionMode === "local") {
        await startExtensionPlayback();
      } else if (connectionMode === "remote" && pairCode) {
        await relaySetPlayback(pairCode, true, index, false);
      }
    } catch {
      // Retry once on failure
      try {
        if (connectionMode === "remote" && pairCode) {
          await relaySetPlayback(pairCode, true, index, false);
        }
      } catch {
        setIsPlayingQueue(false);
        setPlayingIndex(0);
      }
    }
  };

  const handleTogglePlay = async () => {
    if (!isPlayingQueue && remoteQueue.length > 0) {
      // Nothing active yet — start playback from current index (or 0)
      await handlePlayAt(playingIndex);
      // Now toggle to actually play
      setIsVideoPaused(false);
      try {
        if (connectionMode === "remote" && pairCode) {
          await relaySetPlayback(pairCode, true, playingIndex, true);
        }
      } catch {
        try {
          if (connectionMode === "remote" && pairCode) {
            await relaySetPlayback(pairCode, true, playingIndex, true);
          }
        } catch { setIsVideoPaused(true); }
      }
      return;
    }

    const newPlaying = isVideoPaused;
    // Optimistic UI update — revert on failure
    setIsVideoPaused(!newPlaying);
    try {
      if (connectionMode === "local") {
        // TODO: add local play/pause support
      } else if (connectionMode === "remote" && pairCode) {
        await relaySetPlayback(pairCode, true, playingIndex, newPlaying);
      }
    } catch {
      // Revert on failure and retry once
      setIsVideoPaused(newPlaying);
      try {
        if (connectionMode === "remote" && pairCode) {
          await relaySetPlayback(pairCode, true, playingIndex, newPlaying);
          setIsVideoPaused(!newPlaying);
        }
      } catch { /* second attempt failed — stay reverted */ }
    }
  };

  const handleStop = async () => {
    setIsPlayingQueue(false);
    setPlayingIndex(0);
    setIsVideoPaused(true);
    try {
      if (connectionMode === "local") {
        await stopExtensionPlayback();
      } else if (connectionMode === "remote" && pairCode) {
        await relaySetPlayback(pairCode, false, 0, false);
      }
    } catch {
      try {
        if (connectionMode === "remote" && pairCode) {
          await relaySetPlayback(pairCode, false, 0, false);
        }
      } catch { /* second attempt failed */ }
    }
  };

  const handleDeleteFromQueue = async (videoId: string) => {
    if (connectionMode === "remote" && pairCode) {
      try {
        await relayDeleteFromQueue(pairCode, videoId);
        setRemoteQueue((q) => q.filter((item) => item.videoId !== videoId));
        setItemStatus((s) => { const n = { ...s }; delete n[videoId]; return n; });
      } catch { /* ignore */ }
    }
  };

  // ── Overlay config (remote only — local uses extension popup) ──
  // Throttle to one in-flight request at a time for smooth live dragging
  const overlayInFlight = useRef(false);
  const overlayPending = useRef<{ posX?: number; posY?: number; size?: number; opacity?: number } | null>(null);
  const sendOverlayConfig = (config: { posX?: number; posY?: number; size?: number; opacity?: number }) => {
    if (connectionMode !== "remote" || !pairCode) return;
    if (overlayInFlight.current) {
      // Queue the latest value — only the most recent position matters
      overlayPending.current = config;
      return;
    }
    overlayInFlight.current = true;
    relaySetOverlayConfig(pairCode, config).catch(() => {}).finally(() => {
      overlayInFlight.current = false;
      // Send queued update if any
      if (overlayPending.current) {
        const pending = overlayPending.current;
        overlayPending.current = null;
        sendOverlayConfig(pending);
      }
    });
  };

  // ── Response feed polling ──
  const fetchResponses = useCallback(async () => {
    if (!webhookConfig.url || !webhookConfig.token) return;
    try {
      const base = webhookConfig.url.replace(/\/+$/, "");
      const url = responseLastId
        ? `${base}/api/responses/${webhookConfig.token}?since_id=${responseLastId}`
        : `${base}/api/responses/${webhookConfig.token}`;
      const resp = await fetch(url, { headers: { "ngrok-skip-browser-warning": "true" } });
      if (!resp.ok) return;
      const data = await resp.json();
      const fetched = (data.responses || []) as typeof responses;
      if (fetched.length > 0) {
        setResponses((prev) => {
          const ids = new Set(prev.map((r) => r.id));
          const fresh = fetched.filter((r) => !ids.has(r.id));
          if (fresh.length > 0 && sidebarTab !== "responses") {
            setNewResponseCount((c) => c + fresh.length);
          }
          return [...fresh, ...prev].slice(0, 50);
        });
        const maxId = Math.max(...fetched.map((r) => r.id));
        setResponseLastId((prev) => (prev === null ? maxId : Math.max(prev, maxId)));
      }
    } catch { /* network error */ }
  }, [webhookConfig.url, webhookConfig.token, responseLastId, sidebarTab]);

  useEffect(() => {
    if (!webhookConfig.connected) return;
    fetchResponses();
    responsePollRef.current = setInterval(fetchResponses, 3000);
    return () => { if (responsePollRef.current) clearInterval(responsePollRef.current); };
  }, [webhookConfig.connected, fetchResponses]);

  const handleAddResponseToQueue = async (r: typeof responses[0]) => {
    const ct = r.content_type || "text";
    const isAudio = ct === "audio" && r.media_url;
    const id = isAudio ? `audio-response-${r.id}` : `text-response-${r.id}`;
    const item = {
      videoId: id,
      type: isAudio ? "audio" : "text",
      title: r.survey_name || (isAudio ? "Audio Response" : "Response"),
      textContent: r.content || r.transcript || "",
      respondent: r.respondent_name || "Anonymous",
      survey: r.survey_name || "Survey",
      prompt: r.prompt_text || "",
      contentType: ct,
      ...(isAudio ? { mediaUrl: r.media_url } : {}),
    };
    // Push to relay (works for both remote and will be synced to extension)
    if (pairCode) {
      try {
        const resp = await fetch(`https://jotto-integration-portal.onrender.com/api/pair/${pairCode}/queue`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "true" },
          body: JSON.stringify(item),
        });
        if (resp.ok) {
          setRemoteQueue((q) => q.some((i) => i.videoId === id) ? q : [...q, { videoId: id, title: item.title }]);
        }
      } catch { /* ignore */ }
    }
  };

  // ── Add to queue: works via either local or remote path ──
  const handleAddToQueue = async () => {
    if (!editorState.videoFile) return;
    setIsAddingToQueue(true);
    setQueueStatus(null);
    try {
      const videoId = `editor-${Date.now()}`;
      const title = editorState.videoFile.name.replace(/\.[^.]+$/, "");
      const fileSizeMB = editorState.videoFile.size / (1024 * 1024);
      console.log("[Jotto Editor] Adding to queue:", videoId, title, fileSizeMB.toFixed(1) + "MB");
      const editConfig = {
        startTime: editorState.startTime,
        endTime: editorState.endTime,
        cutSegments: editorState.cutSegments.map(({ start, end }) => ({
          start,
          end,
        })),
      };

      // Optimistically add to local queue display
      setRemoteQueue((q) => [...q, { videoId, title }]);

      if (connectionMode === "local") {
        setItemStatus((s) => ({ ...s, [videoId]: { status: "uploading" } }));
        const storeResult = await storeVideoInExtension(
          editorState.videoFile,
          videoId,
          title
        );
        if (storeResult.error) {
          setItemStatus((s) => ({ ...s, [videoId]: { status: "error" } }));
          setQueueStatus(`Failed: ${storeResult.error}`);
          return;
        }
        setItemStatus((s) => ({ ...s, [videoId]: { status: "queued" } }));
        await addToExtensionQueue(videoId, editConfig, title);
        setItemStatus((s) => ({ ...s, [videoId]: { status: "ready" } }));
      } else if (connectionMode === "remote" && pairCode) {
        if (fileSizeMB > 50) {
          setItemStatus((s) => ({ ...s, [videoId]: { status: "too-large" } }));
          setQueueStatus(`Video too large (${fileSizeMB.toFixed(1)}MB)`);
          setTimeout(() => setQueueStatus(null), 4000);
          return;
        }
        // Upload with progress feedback
        setItemStatus((s) => ({ ...s, [videoId]: { status: "uploading", progress: 0 } }));
        setQueueStatus(`Uploading ${fileSizeMB.toFixed(1)}MB...`);
        console.log("[Jotto Editor] Uploading video to relay...");
        await uploadVideo(pairCode, editorState.videoFile, videoId, title);
        console.log("[Jotto Editor] Upload complete, adding to relay queue...");
        setItemStatus((s) => ({ ...s, [videoId]: { status: "queued" } }));
        setQueueStatus("Adding to queue...");
        await relayAddToQueue(pairCode, videoId, editConfig, title);
        console.log("[Jotto Editor] Added to relay queue, waiting for extension sync");
        setItemStatus((s) => ({ ...s, [videoId]: { status: "syncing" } }));
        // After a few seconds, assume extension has synced
        setTimeout(() => {
          setItemStatus((s) => ({ ...s, [videoId]: { status: "ready" } }));
        }, 5000);
      }

      setQueueStatus(null);
    } catch (err) {
      console.error("[Jotto Editor] Queue error:", err);
      setQueueStatus(
        `Failed: ${err instanceof Error ? err.message : "Unknown error"}`
      );
    } finally {
      setIsAddingToQueue(false);
    }
  };

  // ── File handlers ──

  const loadVideoFile = (file: File) => {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    setVideoSrc(url);
    setVideoDuration(null);
    setEditorState((prev) => ({
      ...prev,
      videoFile: file,
      startTime: 0,
      endTime: 0,
      cutSegments: [],
    }));
    setCurrentEditedTime(0);
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsConverting(true);
    setConvertProgress("Checking format...");
    const requiresConversion = await needsConversion(file);
    if (requiresConversion) {
      setConvertProgress(`Converting ${file.name}...`);
      try {
        const converted = await convertToWebM(file, (p) => {
          if (p.phase === "loading") setConvertProgress("Loading video...");
          else if (p.phase === "converting") setConvertProgress(`Converting... ${p.percent}%`);
          else setConvertProgress("");
        });
        loadVideoFile(converted);
      } catch (err) {
        setConvertProgress(`Conversion failed: ${err instanceof Error ? err.message : "Unknown error"}. Trying original file...`);
        setTimeout(() => {
          loadVideoFile(file);
          setConvertProgress("");
        }, 2000);
      } finally {
        setIsConverting(false);
      }
    } else {
      setIsConverting(false);
      setConvertProgress("");
      loadVideoFile(file);
    }
  };

  const handleLoadedMetadata = () => {
    if (!videoRef.current) return;
    const duration = videoRef.current.duration || 0;
    setVideoDuration(duration);
    setEditorState((prev) => ({ ...prev, startTime: 0, endTime: duration }));
  };

  const handleStartTimeChange = (value: string) => {
    const numeric = Number(value);
    if (Number.isNaN(numeric)) return;
    const clampedStart = clampToDuration(numeric);
    setEditorState((prev) => ({
      ...prev,
      startTime: Math.min(clampedStart, prev.endTime),
    }));
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = clampedStart;
    }
  };

  const handleEndTimeChange = (value: string) => {
    const numeric = Number(value);
    if (Number.isNaN(numeric)) return;
    const clampedEnd = clampToDuration(numeric);
    setEditorState((prev) => ({
      ...prev,
      endTime: Math.max(prev.startTime, clampedEnd),
    }));
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = clampedEnd;
    }
  };

  const handleIntroFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    if (introUrl) URL.revokeObjectURL(introUrl);
    const nextUrl = file ? URL.createObjectURL(file) : null;
    setIntroUrl(nextUrl);
    setEditorState((prev) => ({ ...prev, introClip: file }));
  };

  const handleOutroFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    if (outroUrl) URL.revokeObjectURL(outroUrl);
    const nextUrl = file ? URL.createObjectURL(file) : null;
    setOutroUrl(nextUrl);
    setEditorState((prev) => ({ ...prev, outroClip: file }));
  };

  // ── Watermark ──

  const handleWatermarkFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    if (watermarkUrl) URL.revokeObjectURL(watermarkUrl);
    if (originalWatermarkUrl) URL.revokeObjectURL(originalWatermarkUrl);
    if (processedWatermarkUrl) URL.revokeObjectURL(processedWatermarkUrl);
    if (!file) {
      setWatermarkUrl(null);
      setOriginalWatermarkUrl(null);
      setProcessedWatermarkUrl(null);
      originalWatermarkFile.current = null;
      processedWatermarkFile.current = null;
      setEditorState((prev) => ({ ...prev, watermarkFile: null, watermarkEnabled: false }));
      return;
    }
    const origUrl = URL.createObjectURL(file);
    originalWatermarkFile.current = file;
    processedWatermarkFile.current = null;
    setOriginalWatermarkUrl(origUrl);
    setProcessedWatermarkUrl(null);
    setWatermarkUrl(origUrl);
    setEditorState((prev) => ({ ...prev, watermarkFile: file }));
  };

  const handleRemoveBackground = async () => {
    const file = originalWatermarkFile.current;
    if (!file) return;

    // If we already have a processed version, just switch to it
    if (processedWatermarkFile.current && processedWatermarkUrl) {
      setWatermarkUrl(processedWatermarkUrl);
      setEditorState((prev) => ({ ...prev, watermarkFile: processedWatermarkFile.current! }));
      return;
    }

    setIsRemovingBg(true);
    setBgRemovalProgress("Loading model...");
    try {
      const blob = await removeBackground(file, {
        progress: (_key: string, current: number, total: number) => {
          if (total > 0) {
            const pct = Math.round((current / total) * 100);
            setBgRemovalProgress(`Processing... ${pct}%`);
          }
        },
      });
      const processed = new File([blob], file.name.replace(/\.[^.]+$/, "-nobg.png"), {
        type: "image/png",
      });
      const processedUrl = URL.createObjectURL(processed);
      processedWatermarkFile.current = processed;
      setProcessedWatermarkUrl(processedUrl);
      setWatermarkUrl(processedUrl);
      setEditorState((prev) => ({ ...prev, watermarkFile: processed }));
      setBgRemovalProgress("");
    } catch (err) {
      console.error("[bg-removal] Failed:", err);
      setBgRemovalProgress("Failed — using original");
      setTimeout(() => setBgRemovalProgress(""), 3000);
    } finally {
      setIsRemovingBg(false);
    }
  };

  const useOriginalWatermark = () => {
    const file = originalWatermarkFile.current;
    if (!file || !originalWatermarkUrl) return;
    setWatermarkUrl(originalWatermarkUrl);
    setEditorState((prev) => ({ ...prev, watermarkFile: file }));
  };

  const toggleWatermarkEnabled = () => {
    pushSnapshot();
    setEditorState((prev) => ({ ...prev, watermarkEnabled: !prev.watermarkEnabled }));
  };

  const handleWatermarkOpacityChange = (value: string) => {
    const numeric = Number(value);
    if (Number.isNaN(numeric)) return;
    const clamped = Math.min(1, Math.max(0, numeric));
    setEditorState((prev) => ({ ...prev, watermarkOpacity: clamped }));
  };

  // ── Cut segments ──

  const deleteCutSegment = (id: string) => {
    pushSnapshot();
    setEditorState((prev) => ({
      ...prev,
      cutSegments: prev.cutSegments.filter((s) => s.id !== id),
    }));
  };

  const clearAllCuts = () => {
    pushSnapshot();
    setEditorState((prev) => ({ ...prev, cutSegments: [] }));
    setSelectedCutId(null);
  };

  // ── Timeline computed values ──

  const keepSegments = useMemo(
    () =>
      buildKeepSegmentsForTimeline(
        editorState.startTime,
        editorState.endTime,
        editorState.cutSegments,
        videoDuration,
      ),
    [editorState.startTime, editorState.endTime, editorState.cutSegments, videoDuration],
  );

  const editedDuration = useMemo(
    () => keepSegments.reduce((total, s) => total + (s.end - s.start), 0),
    [keepSegments],
  );

  // ── Playback ──

  const playbackRafId = useRef<number | null>(null);
  const keepSegmentsRef = useRef(keepSegments);
  keepSegmentsRef.current = keepSegments;
  const editedDurationRef = useRef(editedDuration);
  editedDurationRef.current = editedDuration;

  // Enforce cut gaps at ~60fps via rAF while playing
  const skipCutGaps = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.paused || video.ended) {
      playbackRafId.current = null;
      return;
    }

    const segs = keepSegmentsRef.current;
    const edDur = editedDurationRef.current;
    const current = video.currentTime;

    if (Number.isFinite(current) && segs.length > 0) {
      const first = segs[0];
      const last = segs[segs.length - 1];

      if (current < first.start) {
        video.currentTime = first.start;
      } else if (current >= last.end) {
        video.pause();
        setIsPlaying(false);
        setCurrentEditedTime(edDur);
        playbackRafId.current = null;
        return;
      } else {
        let insideKeep = false;
        for (const seg of segs) {
          if (current >= seg.start && current < seg.end) {
            insideKeep = true;
            break;
          }
        }
        if (!insideKeep) {
          for (const seg of segs) {
            if (seg.start >= current) {
              video.currentTime = seg.start;
              break;
            }
          }
        }
      }

      setCurrentEditedTime(
        edDur > 0 ? mapSourceToEditedTime(video.currentTime, segs) : 0,
      );
    }

    playbackRafId.current = requestAnimationFrame(skipCutGaps);
  }, []);

  // handleTimeUpdate still updates the edited time display for non-playing states (scrub, seek)
  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video || isPlaying) return;
    const current = video.currentTime;
    if (!Number.isFinite(current)) return;
    if (editedDuration > 0 && keepSegments.length > 0) {
      setCurrentEditedTime(mapSourceToEditedTime(current, keepSegments));
    }
  };

  const seekToEditedTime = (editedTime: number) => {
    if (!videoRef.current || editedDuration <= 0 || keepSegments.length === 0) return;
    const clampedEdited = Math.max(0, Math.min(editedTime, editedDuration));
    const sourceTime = mapEditedToSourceTime(clampedEdited, keepSegments);
    videoRef.current.currentTime = sourceTime;
    setCurrentEditedTime(clampedEdited);
  };

  const safePlay = (video: HTMLVideoElement) => {
    video.play().catch(() => {
      // Interrupted by a subsequent pause — safe to ignore.
    });
  };

  const startPlaybackLoop = () => {
    if (playbackRafId.current != null) cancelAnimationFrame(playbackRafId.current);
    playbackRafId.current = requestAnimationFrame(skipCutGaps);
  };

  const stopPlaybackLoop = () => {
    if (playbackRafId.current != null) {
      cancelAnimationFrame(playbackRafId.current);
      playbackRafId.current = null;
    }
  };

  const handlePlayPause = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused || video.ended) {
      safePlay(video);
      setIsPlaying(true);
      startPlaybackLoop();
    } else {
      video.pause();
      setIsPlaying(false);
      stopPlaybackLoop();
    }
  };

  // ── Unified timeline drag ──

  const clientXToSourceTime = (clientX: number): number => {
    if (!timelineRef.current || !videoDuration || videoDuration <= 0) return 0;
    const rect = timelineRef.current.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * videoDuration;
  };

  const handleDragMove = (clientX: number) => {
    const action = dragAction.current;
    if (!action) return;
    const sourceTime = clientXToSourceTime(clientX);

    switch (action.type) {
      case "scrub": {
        if (editedDuration <= 0 || keepSegments.length === 0) return;
        seekToEditedTime(mapSourceToEditedTime(sourceTime, keepSegments));
        break;
      }
      case "cut-create": {
        const anchor = action.anchorTime;
        const cutStart = Math.max(0, Math.min(anchor, sourceTime));
        const cutEnd = Math.max(anchor, sourceTime);
        setEditorState((prev) => ({
          ...prev,
          cutSegments: prev.cutSegments.map((s) =>
            s.id === action.id ? { ...s, start: cutStart, end: cutEnd } : s,
          ),
        }));
        if (videoRef.current) videoRef.current.currentTime = sourceTime;
        break;
      }
      case "cut-resize": {
        setEditorState((prev) => ({
          ...prev,
          cutSegments: prev.cutSegments.map((s) => {
            if (s.id !== action.id) return s;
            if (action.edge === "start") {
              return { ...s, start: Math.min(clampToDuration(sourceTime), s.end) };
            }
            return { ...s, end: Math.max(clampToDuration(sourceTime), s.start) };
          }),
        }));
        if (videoRef.current) videoRef.current.currentTime = sourceTime;
        break;
      }
      case "trim": {
        const clamped = clampToDuration(sourceTime);
        setEditorState((prev) => {
          if (action.edge === "start") {
            return { ...prev, startTime: Math.min(clamped, prev.endTime) };
          }
          return { ...prev, endTime: Math.max(clamped, prev.startTime) };
        });
        if (videoRef.current) videoRef.current.currentTime = clamped;
        break;
      }
    }
  };

  const startDrag = (clientX: number, action: DragAction) => {
    if (action.type === "cut-create" || action.type === "cut-resize") pushSnapshot();
    dragAction.current = action;
    wasPlayingBeforeDrag.current = isPlaying;
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
      setIsPlaying(false);
      stopPlaybackLoop();
    }
    handleDragMove(clientX);
    setSelectedCutId((prev) => prev);
  };

  const stopDrag = () => {
    const action = dragAction.current;
    if (!action) return;
    if (action.type === "cut-create") {
      setEditorState((prev) => ({
        ...prev,
        cutSegments: prev.cutSegments.filter(
          (s) => s.id !== action.id || s.end - s.start > 0.05,
        ),
      }));
    }
    dragAction.current = null;
    if (wasPlayingBeforeDrag.current && videoRef.current) {
      safePlay(videoRef.current);
      setIsPlaying(true);
      startPlaybackLoop();
    }
  };

  // ── Watermark drag handlers ──
  const startWatermarkDrag = (clientX: number, clientY: number) => {
    pushSnapshot();
    watermarkDrag.current = {
      startX: clientX,
      startY: clientY,
      startWmX: editorState.watermarkX,
      startWmY: editorState.watermarkY,
    };
  };

  const handleWatermarkDragMove = (clientX: number, clientY: number) => {
    const drag = watermarkDrag.current;
    const container = videoContainerRef.current;
    if (!drag || !container) return;
    const rect = container.getBoundingClientRect();
    const deltaXPct = ((clientX - drag.startX) / rect.width) * 100;
    const deltaYPct = ((clientY - drag.startY) / rect.height) * 100;
    const newX = Math.max(0, Math.min(100, drag.startWmX + deltaXPct));
    const newY = Math.max(0, Math.min(100, drag.startWmY + deltaYPct));
    setEditorState((prev) => ({ ...prev, watermarkX: newX, watermarkY: newY }));
  };

  const stopWatermarkDrag = () => {
    watermarkDrag.current = null;
  };

  const handleWatermarkMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    startWatermarkDrag(e.clientX, e.clientY);
  };

  const handleWatermarkTouchStart = (e: React.TouchEvent) => {
    e.stopPropagation();
    const touch = e.touches[0];
    if (!touch) return;
    startWatermarkDrag(touch.clientX, touch.clientY);
  };

  const handleTimelineMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).dataset.handle) return;
    event.preventDefault();
    const sourceTime = clientXToSourceTime(event.clientX);
    if (timelineMode === "cut" && videoDuration && videoDuration > 0) {
      const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      setEditorState((prev) => ({
        ...prev,
        cutSegments: [...prev.cutSegments, { id, start: sourceTime, end: sourceTime }],
      }));
      setSelectedCutId(id);
      startDrag(event.clientX, { type: "cut-create", id, anchorTime: sourceTime });
    } else {
      startDrag(event.clientX, { type: "scrub" });
    }
  };

  const handleTimelineTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).dataset.handle) return;
    const touch = event.touches[0];
    if (!touch) return;
    const sourceTime = clientXToSourceTime(touch.clientX);
    if (timelineMode === "cut" && videoDuration && videoDuration > 0) {
      const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      setEditorState((prev) => ({
        ...prev,
        cutSegments: [...prev.cutSegments, { id, start: sourceTime, end: sourceTime }],
      }));
      setSelectedCutId(id);
      startDrag(touch.clientX, { type: "cut-create", id, anchorTime: sourceTime });
    } else {
      startDrag(touch.clientX, { type: "scrub" });
    }
  };

  // Document-level drag listeners
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (watermarkDrag.current) {
        e.preventDefault();
        handleWatermarkDragMove(e.clientX, e.clientY);
        return;
      }
      if (!dragAction.current) return;
      e.preventDefault();
      if (rafId.current != null) return;
      rafId.current = requestAnimationFrame(() => {
        handleDragMove(e.clientX);
        rafId.current = null;
      });
    };
    const onMouseUp = () => { stopWatermarkDrag(); stopDrag(); };
    const onTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;
      if (watermarkDrag.current) {
        handleWatermarkDragMove(touch.clientX, touch.clientY);
        return;
      }
      if (!dragAction.current) return;
      if (rafId.current != null) return;
      rafId.current = requestAnimationFrame(() => {
        handleDragMove(touch.clientX);
        rafId.current = null;
      });
    };
    const onTouchEnd = () => { stopWatermarkDrag(); stopDrag(); };

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("touchend", onTouchEnd);

    return () => {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("touchend", onTouchEnd);
      if (rafId.current != null) {
        cancelAnimationFrame(rafId.current);
        rafId.current = null;
      }
    };
  });

  // Keyboard shortcuts: Delete cut, Undo, Redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.key === "Delete" || e.key === "Backspace") && selectedCutId) {
        if (document.activeElement?.tagName === "INPUT") return;
        e.preventDefault();
        deleteCutSegment(selectedCutId);
        setSelectedCutId(null);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "z" && !e.shiftKey) {
        if (document.activeElement?.tagName === "INPUT") return;
        e.preventDefault();
        undo();
        return;
      }
      if (
        ((e.ctrlKey || e.metaKey) && e.key === "z" && e.shiftKey) ||
        ((e.ctrlKey || e.metaKey) && e.key === "y")
      ) {
        if (document.activeElement?.tagName === "INPUT") return;
        e.preventDefault();
        redo();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCutId, undo, redo]);

  const sidebarTabs = [
    { id: "media" as const, label: "Media" },
    { id: "cuts" as const, label: "Cuts", badge: editorState.cutSegments.length || undefined },
    { id: "watermark" as const, label: "Watermark" },
    { id: "queue" as const, label: "Queue" },
    { id: "responses" as const, label: "Responses", badge: newResponseCount || undefined },
  ];

  return (
    <main className="flex min-h-screen md:h-screen md:items-center justify-center bg-jotto-primary p-0 md:p-4 text-slate-50">
     <div className="flex min-h-screen md:min-h-0 md:h-[min(88vh,780px)] w-full max-w-[1200px] flex-col overflow-visible md:overflow-hidden rounded-none md:rounded-2xl border-0 md:border border-jotto-tertiary bg-jotto-tertiary/20 shadow-2xl shadow-black/40">
      {/* Auto-connect banner */}
      {autoConnectCode && (
        <div className={`shrink-0 px-4 py-2 text-center text-[12px] font-medium ${
          extensionConnected ? "bg-emerald-900/40 text-emerald-300" :
          isConnecting ? "bg-amber-900/40 text-amber-300" :
          connectionMode === "remote" ? "bg-jotto-highlight/20 text-jotto-highlight" :
          "bg-jotto-tertiary text-slate-300"
        }`}>
          {extensionConnected ? `Connected via QR (${pairCode})` :
           isConnecting ? "Connecting..." :
           connectionMode === "remote" ? `Paired: ${pairCode} — waiting for sync...` :
           queueStatus ? queueStatus :
           `Code: ${autoConnectCode} — connecting...`}
        </div>
      )}

      {/* ── Top bar ── */}
      <header className="flex shrink-0 items-center justify-between gap-2 sm:gap-3 border-b border-jotto-tertiary px-3 sm:px-4 py-2">
        <div className="flex items-center gap-3">
          <h1 className="text-sm font-semibold tracking-tight">Jotto Editor</h1>
          {videoDuration != null && (
            <span className="text-[11px] text-slate-500">
              {videoDuration.toFixed(1)}s
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-1 mr-2">
            <button
              type="button"
              onClick={undo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              className="inline-flex items-center justify-center rounded-md border border-jotto-tertiary bg-jotto-tertiary p-1.5 text-slate-200 transition hover:bg-jotto-tertiary disabled:cursor-not-allowed disabled:border-jotto-tertiary disabled:text-slate-600"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="1 4 1 10 7 10" />
                <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
              </svg>
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={!canRedo}
              title="Redo (Ctrl+Shift+Z)"
              className="inline-flex items-center justify-center rounded-md border border-jotto-tertiary bg-jotto-tertiary p-1.5 text-slate-200 transition hover:bg-jotto-tertiary disabled:cursor-not-allowed disabled:border-jotto-tertiary disabled:text-slate-600"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="23 4 23 10 17 10" />
                <path d="M20.49 15a9 9 0 1 1-2.13-9.36L23 10" />
              </svg>
            </button>
          </div>

          {extensionConnected ? (
            <button
              type="button"
              onClick={handleAddToQueue}
              disabled={!editorState.videoFile || isAddingToQueue}
              className="inline-flex items-center gap-2 rounded-full bg-jotto-highlight px-4 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:bg-jotto-highlight/80 disabled:cursor-not-allowed disabled:bg-jotto-tertiary disabled:text-slate-300"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
              {isAddingToQueue ? "Sending..." : "Add to Queue"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSidebarTab("queue")}
              className="inline-flex items-center gap-2 rounded-full border border-jotto-highlight/40 bg-jotto-highlight/10 px-4 py-1.5 text-[11px] font-semibold text-jotto-highlight transition hover:bg-jotto-highlight/20"
            >
              Connect
            </button>
          )}
        </div>
      </header>

      {/* ── Main content ── */}
      <div className="flex flex-1 flex-col md:flex-row overflow-visible md:overflow-hidden">
        {/* ── Center: Preview + Timeline ── */}
        <div className="flex flex-1 flex-col overflow-visible md:overflow-hidden min-h-0">
          {/* Video preview */}
          <div ref={videoContainerRef} className="relative flex min-h-0 max-h-[35vh] sm:max-h-none sm:flex-1 items-center justify-center bg-black/40 p-2 sm:p-3">
            {videoSrc ? (
              <>
                <video
                  ref={videoRef}
                  src={videoSrc}
                  onLoadedMetadata={handleLoadedMetadata}
                  onTimeUpdate={handleTimeUpdate}
                  onEnded={() => { setIsPlaying(false); stopPlaybackLoop(); }}
                  className="max-h-full max-w-full rounded-lg bg-black object-contain"
                />

                {editorState.watermarkEnabled && watermarkUrl && (
                  <div
                    className="absolute cursor-grab rounded bg-black/20 p-1 select-none active:cursor-grabbing"
                    style={{
                      left: `${editorState.watermarkX}%`,
                      top: `${editorState.watermarkY}%`,
                      transform: "translate(-50%, -50%)",
                    }}
                    onMouseDown={handleWatermarkMouseDown}
                    onTouchStart={handleWatermarkTouchStart}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={watermarkUrl}
                      alt="Watermark"
                      className="pointer-events-none max-h-12 max-w-[20vw] object-contain"
                      style={{ opacity: editorState.watermarkOpacity }}
                      draggable={false}
                    />
                  </div>
                )}

                {/* Play/pause overlay button */}
                <button
                  type="button"
                  onClick={handlePlayPause}
                  className="absolute bottom-4 left-4 flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition hover:bg-black/80"
                >
                  {isPlaying ? (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" /><rect x="14" y="4" width="4" height="16" /></svg>
                  ) : (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21" /></svg>
                  )}
                </button>
              </>
            ) : isConverting ? (
              <div className="flex flex-col items-center justify-center gap-3 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-jotto-highlight/30 bg-jotto-highlight/10">
                  <div className="h-6 w-6 animate-spin rounded-full border-2 border-jotto-highlight/30 border-t-jotto-highlight" />
                </div>
                <div>
                  <p className="text-sm text-jotto-highlight">{convertProgress || "Converting..."}</p>
                  <p className="text-[11px] text-slate-500">Converting video to a compatible format</p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-dashed border-jotto-tertiary bg-jotto-tertiary/20">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-slate-500">
                    <rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18" />
                    <line x1="7" y1="2" x2="7" y2="22" />
                    <line x1="17" y1="2" x2="17" y2="22" />
                    <line x1="2" y1="12" x2="22" y2="12" />
                    <line x1="2" y1="7" x2="7" y2="7" />
                    <line x1="2" y1="17" x2="7" y2="17" />
                    <line x1="17" y1="7" x2="22" y2="7" />
                    <line x1="17" y1="17" x2="22" y2="17" />
                  </svg>
                </div>
                <div>
                  <p className="text-sm text-slate-300">No video loaded</p>
                  <p className="text-[11px] text-slate-600">Upload a video from the Media tab to get started</p>
                </div>
              </div>
            )}
          </div>

          {/* Timeline */}
          <div className="shrink-0 border-t border-jotto-tertiary bg-jotto-primary/80 px-3 sm:px-4 py-2 sm:py-3">
            <Timeline
              timelineRef={timelineRef}
              videoDuration={videoDuration}
              timelineMode={timelineMode}
              setTimelineMode={setTimelineMode}
              keepSegments={keepSegments}
              cutSegments={editorState.cutSegments}
              selectedCutId={selectedCutId}
              setSelectedCutId={setSelectedCutId}
              startTime={editorState.startTime}
              endTime={editorState.endTime}
              currentEditedTime={currentEditedTime}
              editedDuration={editedDuration}
              startDrag={startDrag}
              clientXToSourceTime={clientXToSourceTime}
              onTimelineMouseDown={handleTimelineMouseDown}
              onTimelineTouchStart={handleTimelineTouchStart}
            />
          </div>
        </div>

        {/* ── Right sidebar: Tabbed panels (bottom on mobile, right on desktop) ── */}
        <aside className="flex w-full md:w-64 shrink-0 flex-col border-t md:border-t-0 md:border-l border-jotto-tertiary bg-jotto-tertiary/20 md:overflow-hidden">
          {/* Tab buttons */}
          <div className="flex shrink-0 border-b border-jotto-tertiary overflow-x-auto">
            {sidebarTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => { setSidebarTab(tab.id); if (tab.id === "responses") setNewResponseCount(0); }}
                className={`relative flex-1 px-1 py-2.5 text-[11px] font-medium transition ${
                  sidebarTab === tab.id
                    ? "text-jotto-highlight"
                    : "text-slate-500 hover:text-slate-200"
                }`}
              >
                {tab.label}
                {tab.badge ? (
                  <span className="ml-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500/80 px-1 text-[9px] font-bold text-white">
                    {tab.badge}
                  </span>
                ) : null}
                {sidebarTab === tab.id && (
                  <span className="absolute bottom-0 left-1 right-1 h-[2px] rounded-full bg-jotto-highlight" />
                )}
              </button>
            ))}
          </div>

          {/* Tab content */}
          <div className="flex-1 overflow-y-auto p-3">
            {/* ── Media tab ── */}
            {sidebarTab === "media" && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="block text-[11px] font-medium text-slate-200">Main video</label>
                  <input
                    type="file"
                    accept="video/*,.mkv,.avi,.mov,.wmv,.flv"
                    onChange={handleFileChange}
                    disabled={isConverting}
                    className="block w-full text-[11px] text-slate-200 file:mr-2 file:rounded-md file:border-0 file:bg-jotto-highlight file:px-3 file:py-1.5 file:text-[11px] file:font-medium file:text-jotto-primary file:hover:bg-jotto-highlight disabled:opacity-50"
                  />
                  {convertProgress && (
                    <p className="text-[10px] text-jotto-highlight mt-1">{convertProgress}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="block text-[11px] font-medium text-slate-200">Intro clip</label>
                  <input
                    type="file"
                    accept="video/*,image/*"
                    onChange={handleIntroFileChange}
                    className="block w-full text-[11px] text-slate-200 file:mr-2 file:rounded-md file:border-0 file:bg-jotto-tertiary file:px-3 file:py-1.5 file:text-[11px] file:font-medium file:text-slate-200 file:hover:bg-jotto-tertiary/80"
                  />
                  {editorState.introClip && (
                    <p className="truncate text-[11px] text-slate-300">{editorState.introClip.name}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="block text-[11px] font-medium text-slate-200">Outro clip</label>
                  <input
                    type="file"
                    accept="video/*,image/*"
                    onChange={handleOutroFileChange}
                    className="block w-full text-[11px] text-slate-200 file:mr-2 file:rounded-md file:border-0 file:bg-jotto-tertiary file:px-3 file:py-1.5 file:text-[11px] file:font-medium file:text-slate-200 file:hover:bg-jotto-tertiary/80"
                  />
                  {editorState.outroClip && (
                    <p className="truncate text-[11px] text-slate-300">{editorState.outroClip.name}</p>
                  )}
                </div>

                {/* Trim range */}
                <div className="space-y-2 border-t border-jotto-tertiary pt-3">
                  <span className="text-[11px] font-medium text-slate-200">Trim range</span>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="block text-[10px] text-slate-500">Start (s)</label>
                      <input
                        type="number"
                        min={0}
                        max={videoDuration ?? undefined}
                        step="0.1"
                        value={editorState.startTime}
                        onChange={(e) => handleStartTimeChange(e.target.value)}
                        className="w-full rounded-md border border-jotto-tertiary bg-jotto-primary px-2 py-1.5 text-[11px] text-slate-100 outline-none focus:border-jotto-highlight"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] text-slate-500">End (s)</label>
                      <input
                        type="number"
                        min={0}
                        max={videoDuration ?? undefined}
                        step="0.1"
                        value={editorState.endTime}
                        onChange={(e) => handleEndTimeChange(e.target.value)}
                        className="w-full rounded-md border border-jotto-tertiary bg-jotto-primary px-2 py-1.5 text-[11px] text-slate-100 outline-none focus:border-jotto-highlight"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── Cuts tab ── */}
            {sidebarTab === "cuts" && (
              <CutSegmentsList
                cutSegments={editorState.cutSegments}
                selectedCutId={selectedCutId}
                videoRef={videoRef}
                setSelectedCutId={setSelectedCutId}
                deleteCutSegment={deleteCutSegment}
                clearAllCuts={clearAllCuts}
              />
            )}

            {/* ── Watermark tab ── */}
            {sidebarTab === "watermark" && (
              <WatermarkPanel
                watermarkUrl={watermarkUrl}
                originalWatermarkUrl={originalWatermarkUrl}
                processedWatermarkUrl={processedWatermarkUrl}
                watermarkEnabled={editorState.watermarkEnabled}
                watermarkOpacity={editorState.watermarkOpacity}
                watermarkFile={editorState.watermarkFile}
                isRemovingBg={isRemovingBg}
                bgRemovalProgress={bgRemovalProgress}
                onFileChange={handleWatermarkFileChange}
                onToggleEnabled={toggleWatermarkEnabled}
                onOpacityChange={handleWatermarkOpacityChange}
                onUseOriginal={useOriginalWatermark}
                onRemoveBackground={handleRemoveBackground}
              />
            )}

            {/* ── Queue tab ── */}
            {sidebarTab === "queue" && (
              <div className="space-y-3">
                {extensionConnected && (
                  <>
                    <div className="flex items-center justify-between rounded-lg border border-jotto-highlight/30 bg-jotto-highlight/10 px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                        <span className="text-[11px] font-medium text-jotto-highlight">{connectionMode === "remote" ? `Remote (${pairCode})` : "Connected"}</span>
                      </div>
                      <button type="button" onClick={handleDisconnect} className="text-[10px] text-slate-500 hover:text-slate-200 transition">Disconnect</button>
                    </div>
                    <button type="button" onClick={handleAddToQueue} disabled={!editorState.videoFile || isAddingToQueue} className="flex w-full items-center justify-center gap-2 rounded-lg bg-jotto-highlight py-2.5 text-[12px] font-semibold text-white transition hover:bg-jotto-highlight/80 disabled:cursor-not-allowed disabled:bg-jotto-tertiary disabled:text-slate-300">
                      {isAddingToQueue && <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />}
                      {isAddingToQueue ? (queueStatus || "Sending...") : "Add to Queue"}
                    </button>
                    {remoteQueue.length > 0 && (
                      <div className="flex items-center justify-center gap-3 py-2">
                        <button type="button" onClick={async () => { if (playingIndex > 0) { const idx = playingIndex - 1; setPlayingIndex(idx); setIsVideoPaused(true); if (pairCode) { try { await relaySetPlayback(pairCode, true, idx, false); setIsPlayingQueue(true); } catch {} } } }} disabled={!isPlayingQueue || playingIndex <= 0} className="flex h-9 w-9 items-center justify-center rounded-full bg-jotto-tertiary text-slate-200 transition hover:bg-jotto-tertiary disabled:opacity-30 disabled:cursor-default" title="Previous">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/></svg>
                        </button>
                        <button type="button" onClick={handleTogglePlay} className={`flex h-12 w-12 items-center justify-center rounded-full text-white shadow-lg transition ${isVideoPaused ? "bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-300" : "bg-amber-500 hover:bg-amber-400 active:bg-amber-300"}`} title={isVideoPaused ? "Play" : "Pause"}>
                          {isVideoPaused
                            ? <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 3 20 12 6 21"/></svg>
                            : <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>}
                        </button>
                        <button type="button" onClick={async () => { if (playingIndex < remoteQueue.length - 1) { const idx = playingIndex + 1; setPlayingIndex(idx); setIsVideoPaused(true); if (pairCode) { try { await relaySetPlayback(pairCode, true, idx, false); setIsPlayingQueue(true); } catch {} } } }} disabled={!isPlayingQueue || playingIndex >= remoteQueue.length - 1} className="flex h-9 w-9 items-center justify-center rounded-full bg-jotto-tertiary text-slate-200 transition hover:bg-jotto-tertiary disabled:opacity-30 disabled:cursor-default" title="Next">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>
                        </button>
                        <button type="button" onClick={handleStop} disabled={!isPlayingQueue} className="flex h-9 w-9 items-center justify-center rounded-full bg-red-600/80 text-white transition hover:bg-red-500 disabled:opacity-30 disabled:cursor-default" title="Stop">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
                        </button>
                      </div>
                    )}
                    {/* Seek slider */}
                    {isPlayingQueue && (
                      <div className="px-1 pb-1">
                        <input
                          type="range"
                          min="0"
                          max="100"
                          step="0.5"
                          defaultValue="0"
                          className="w-full accent-[#00E5FF] h-1.5 cursor-pointer"
                          onChange={(e) => {
                            // Convert percentage to rough seek time — we don't know exact duration,
                            // so send the percentage and let the extension calculate from its video duration
                            const pct = Number(e.target.value);
                            if (pairCode) {
                              // Send as a fraction (0-1) — extension will multiply by duration
                              relaySetPlayback(pairCode, true, playingIndex, !isVideoPaused, pct / 100).catch(() => {});
                            }
                          }}
                          style={{ touchAction: "none" }}
                        />
                        <div className="flex justify-between text-[9px] text-slate-600 mt-0.5">
                          <span>0%</span>
                          <span>Scrub</span>
                          <span>100%</span>
                        </div>
                      </div>
                    )}
                    <div>
                      <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500 mb-2">Queue {remoteQueue.length > 0 && `(${remoteQueue.length})`}</p>
                      {remoteQueue.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-jotto-tertiary py-6 text-center">
                          <p className="text-[11px] text-slate-600">No videos in queue</p>
                          <p className="text-[10px] text-slate-700 mt-1">Upload a video and click &quot;Add to Queue&quot;</p>
                        </div>
                      ) : (
                        <div className="space-y-1.5 max-h-[280px] overflow-y-auto">
                          {remoteQueue.map((item, index) => {
                            const isActive = isPlayingQueue && playingIndex === index;
                            const iStatus = itemStatus[item.videoId];
                            const phase = iStatus?.status;
                            const isUploading = phase === "uploading";
                            const isSyncing = phase === "syncing";
                            const isQueued = phase === "queued";
                            const isReady = !phase || phase === "ready";
                            const isError = phase === "error";
                            const isTooLarge = phase === "too-large";
                            const canPlay = isReady && !isUploading && !isSyncing;

                            // Status label
                            let statusText = "";
                            let statusColor = "text-slate-500";
                            if (isActive && !isVideoPaused) { statusText = "Playing"; statusColor = "text-emerald-400"; }
                            else if (isActive && isVideoPaused) { statusText = "Frozen"; statusColor = "text-amber-400"; }
                            else if (isUploading) { statusText = "Uploading..."; statusColor = "text-jotto-highlight"; }
                            else if (isQueued) { statusText = "Queued"; statusColor = "text-amber-400"; }
                            else if (isSyncing) { statusText = "Syncing to extension..."; statusColor = "text-jotto-highlight"; }
                            else if (isError) { statusText = "Upload failed"; statusColor = "text-red-400"; }
                            else if (isTooLarge) { statusText = "Too large"; statusColor = "text-red-400"; }

                            return (
                              <div key={item.videoId} className={`group flex items-center gap-2 rounded-lg border p-2 transition ${isActive ? "border-jotto-highlight/40 bg-jotto-highlight/10" : isUploading || isSyncing ? "border-jotto-highlight/30 bg-jotto-highlight/5" : isError || isTooLarge ? "border-red-800/30 bg-red-950/10" : "border-jotto-tertiary bg-jotto-tertiary/20 hover:border-jotto-tertiary"}`}>
                                <button type="button" onClick={() => canPlay && handlePlayAt(index)} disabled={!canPlay} className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition ${isActive ? "bg-jotto-highlight text-white" : !canPlay ? "bg-jotto-tertiary/50 text-slate-600 cursor-default" : "bg-jotto-tertiary text-slate-300 hover:bg-jotto-highlight hover:text-white"}`} title={!canPlay ? statusText : isActive ? "Reload on camera" : "Load on camera"}>
                                  {isUploading || isSyncing ? (
                                    <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-jotto-highlight/30 border-t-jotto-highlight" />
                                  ) : isError || isTooLarge ? (
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-red-400"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
                                  ) : (
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                                  )}
                                </button>
                                <div className="flex-1 min-w-0">
                                  <p className={`text-[11px] font-medium truncate ${isActive ? "text-jotto-highlight" : "text-slate-200"}`}>{item.title}</p>
                                  {statusText && <p className={`text-[9px] font-semibold uppercase tracking-wider mt-0.5 ${statusColor}`}>{statusText}</p>}
                                </div>
                                <button type="button" onClick={() => handleDeleteFromQueue(item.videoId)} className="shrink-0 rounded p-1 text-slate-600 transition hover:text-red-400 hover:bg-red-950/30">
                                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    {connectionMode === "remote" && (
                      <details className="group rounded-lg border border-jotto-tertiary bg-jotto-tertiary/20" open>
                        <summary className="cursor-pointer select-none px-3 py-2 text-[10px] font-medium uppercase tracking-wider text-slate-500 hover:text-slate-200 transition">Overlay Settings <span className="ml-1 text-slate-700 group-open:hidden">+</span><span className="ml-1 text-slate-700 hidden group-open:inline">−</span></summary>
                        <div className="space-y-3 px-3 pb-3">
                          <div>
                            <span className="text-[10px] text-slate-300 mb-1 block">Position (drag to move)</span>
                            <div
                              className="relative w-full rounded-lg border border-jotto-tertiary bg-jotto-tertiary/60"
                              style={{ aspectRatio: "16/9", touchAction: "none" }}
                              onPointerDown={(e) => {
                                const el = e.currentTarget;
                                el.setPointerCapture(e.pointerId);
                                const update = (ev: React.PointerEvent<HTMLDivElement> | PointerEvent) => {
                                  const rect = el.getBoundingClientRect();
                                  // Mirror X axis — matches extension popup (webcam is mirrored)
                                  const x = Math.max(0, Math.min(100, ((ev.clientX - rect.left) / rect.width) * 100));
                                  const y = Math.max(0, Math.min(100, ((ev.clientY - rect.top) / rect.height) * 100));
                                  const rx = Math.round(x * 10) / 10;
                                  const ry = Math.round(y * 10) / 10;
                                  setOverlayPosX(rx);
                                  setOverlayPosY(ry);
                                  sendOverlayConfig({ posX: rx, posY: ry });
                                };
                                update(e);
                                const onMove = (ev: PointerEvent) => update(ev);
                                const onUp = () => { el.removeEventListener("pointermove", onMove); el.removeEventListener("pointerup", onUp); };
                                el.addEventListener("pointermove", onMove);
                                el.addEventListener("pointerup", onUp);
                              }}
                            >
                              <div
                                className="absolute h-5 w-5 rounded border-2 border-white bg-jotto-highlight shadow-md shadow-[#00E5FF]/40"
                                style={{ left: `${overlayPosX}%`, top: `${overlayPosY}%`, transform: "translate(-50%, -50%)", pointerEvents: "none" }}
                              />
                            </div>
                          </div>
                          <div className="space-y-1"><div className="flex items-center justify-between"><span className="text-[10px] text-slate-300">Size</span></div><input type="range" min="10" max="60" value={overlaySize} onChange={(e) => { const v = Number(e.target.value); setOverlaySize(v); sendOverlayConfig({ size: v }); }} className="w-full accent-[#00E5FF]" /></div>
                        </div>
                      </details>
                    )}
                  </>
                )}

                {/* ── Remote: waiting for extension to join ── */}
                {connectionMode === "remote" && pairCode && !extensionConnected && (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-jotto-highlight/30 bg-jotto-highlight/10 p-4 text-center">
                      <p className="text-[10px] uppercase tracking-wider text-slate-500 mb-2">Pairing code</p>
                      <p className="text-2xl font-bold tracking-widest text-jotto-highlight font-mono">{pairCode}</p>
                      <p className="text-[10px] text-slate-500 mt-2">
                        Enter this code in the extension popup on your other device
                      </p>
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
                      <span className="text-[11px] text-amber-300">Waiting for extension to join...</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleDisconnect}
                      className="flex w-full items-center justify-center rounded-lg border border-jotto-tertiary py-2 text-[11px] text-slate-300 transition hover:bg-jotto-tertiary"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {/* ── Not connected: show both options ── */}
                {!connectionMode && (
                  <div className="space-y-3">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">Same device</p>
                    <button
                      type="button"
                      onClick={handleLocalConnect}
                      disabled={isConnecting}
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-jotto-highlight/30 bg-jotto-highlight/10 py-2.5 text-[12px] font-semibold text-jotto-highlight transition hover:bg-jotto-highlight/20 disabled:opacity-50"
                    >
                      {isConnecting ? "Searching..." : "Connect Extension"}
                    </button>
                    <p className="text-[10px] text-slate-500 text-center">
                      Extension is installed on this browser
                    </p>

                    <div className="relative my-2">
                      <div className="absolute inset-0 flex items-center">
                        <div className="w-full border-t border-jotto-tertiary" />
                      </div>
                      <div className="relative flex justify-center">
                        <span className="bg-jotto-tertiary px-2 text-[10px] text-slate-600">or</span>
                      </div>
                    </div>

                    <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">Different device</p>
                    <button
                      type="button"
                      onClick={handleRemoteConnect}
                      disabled={isConnecting}
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-jotto-highlight/30 bg-jotto-highlight/10 py-2.5 text-[12px] font-semibold text-jotto-highlight transition hover:bg-jotto-highlight/20 disabled:opacity-50"
                    >
                      {isConnecting ? "Creating room..." : "Get Pairing Code"}
                    </button>
                    <p className="text-[10px] text-slate-500 text-center">
                      Edit here, play on another device
                    </p>
                  </div>
                )}

                {/* Status messages */}
                {queueStatus && (
                  <p
                    className={`text-[11px] ${
                      queueStatus.startsWith("Failed") || queueStatus.includes("not found")
                        ? "text-rose-400"
                        : queueStatus === "Added to queue!"
                          ? "text-emerald-400"
                          : "text-slate-300"
                    }`}
                  >
                    {queueStatus}
                  </p>
                )}
              </div>
            )}
            {/* ── Responses tab ── */}
            {sidebarTab === "responses" && (
              <div className="space-y-3">
                {!webhookConfig.connected ? (
                  <>
                    <div className="space-y-2">
                      <label className="text-[10px] font-medium uppercase tracking-wider text-slate-500">Portal URL</label>
                      <input type="url" value={webhookConfig.url} onChange={(e) => setWebhookConfig((c) => ({ ...c, url: e.target.value }))} placeholder="https://jotto-integration-portal.onrender.com" className="w-full rounded-lg border border-jotto-tertiary bg-jotto-tertiary/60 px-3 py-2 text-[12px] text-slate-200 outline-none focus:border-jotto-highlight" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-medium uppercase tracking-wider text-slate-500">Webhook Token</label>
                      <input type="text" value={webhookConfig.token} onChange={(e) => setWebhookConfig((c) => ({ ...c, token: e.target.value }))} placeholder="your-webhook-token" className="w-full rounded-lg border border-jotto-tertiary bg-jotto-tertiary/60 px-3 py-2 text-[12px] text-slate-200 font-mono outline-none focus:border-jotto-highlight" />
                    </div>
                    <button type="button" onClick={async () => {
                      if (!webhookConfig.url || !webhookConfig.token) return;
                      try {
                        const base = webhookConfig.url.replace(/\/+$/, "");
                        const resp = await fetch(`${base}/api/responses/${webhookConfig.token}`, { headers: { "ngrok-skip-browser-warning": "true" } });
                        if (!resp.ok) throw new Error(resp.status === 404 ? "Token not found" : `Error ${resp.status}`);
                        const data = await resp.json();
                        setWebhookConfig((c) => ({ ...c, connected: true }));
                        if (data.responses?.length) setResponses(data.responses.slice(0, 50));
                      } catch (err) {
                        setQueueStatus(`Connection failed: ${err instanceof Error ? err.message : "Error"}`);
                        setTimeout(() => setQueueStatus(null), 4000);
                      }
                    }} className="flex w-full items-center justify-center rounded-lg bg-jotto-highlight py-2.5 text-[12px] font-semibold text-white transition hover:bg-jotto-highlight/80">Connect</button>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between rounded-lg border border-emerald-700/40 bg-emerald-950/20 px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                        <span className="text-[11px] font-medium text-emerald-300">Listening for responses</span>
                      </div>
                      <button type="button" onClick={() => { setWebhookConfig((c) => ({ ...c, connected: false })); if (responsePollRef.current) clearInterval(responsePollRef.current); }} className="text-[10px] text-slate-500 hover:text-slate-200 transition">Disconnect</button>
                    </div>
                    <div className="space-y-1.5 max-h-[400px] overflow-y-auto">
                      {responses.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-jotto-tertiary py-6 text-center">
                          <p className="text-[11px] text-slate-600">Waiting for responses...</p>
                        </div>
                      ) : responses.map((r) => {
                        const ct = r.content_type || "text";
                        const preview = (r.content || r.transcript || "").slice(0, 120);
                        return (
                          <div key={r.id} className="rounded-lg border border-jotto-tertiary bg-jotto-tertiary/20 p-2.5 space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-jotto-highlight">{r.survey_name || "Survey"}</span>
                              <span className="text-[9px] text-slate-600">{r.created_at ? new Date(r.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}</span>
                            </div>
                            <p className="text-[11px] text-slate-200">{r.respondent_name || "Anonymous"}</p>
                            {r.prompt_text && <p className="text-[10px] text-slate-500 italic truncate">&quot;{r.prompt_text}&quot;</p>}
                            <span className={`inline-block text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${ct === "video" ? "bg-purple-900/50 text-purple-300" : ct === "audio" ? "bg-emerald-900/50 text-emerald-300" : "bg-jotto-highlight/20 text-jotto-highlight"}`}>{ct}</span>
                            <p className="text-[11px] text-slate-300 line-clamp-3">{preview}{preview.length >= 120 ? "..." : ""}</p>
                            <button type="button" onClick={() => handleAddResponseToQueue(r)} disabled={remoteQueue.some((q) => q.videoId === `text-response-${r.id}`)} className="w-full rounded-md bg-jotto-tertiary py-1.5 text-[10px] font-semibold text-slate-200 transition hover:bg-jotto-highlight hover:text-white disabled:opacity-40 disabled:cursor-default disabled:hover:bg-jotto-tertiary disabled:hover:text-slate-200">
                              {remoteQueue.some((q) => q.videoId === `text-response-${r.id}`) ? "In Queue" : "Add to Queue"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
     </div>
    </main>
  );
}
