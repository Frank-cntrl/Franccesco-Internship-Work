// ══════════════════════════════════════════════════════════
// SSE client for real-time relay updates
// Replaces HTTP polling with instant server-pushed events
// ══════════════════════════════════════════════════════════

import { getPortalUrl } from "./relay";

interface Playback {
  active: boolean;
  queueIndex: number;
  playing: boolean;
}

interface QueueItem {
  videoId: string;
  title: string;
  editConfig?: unknown;
  type?: string;
  [key: string]: unknown;
}

interface OverlayConfig {
  posX: number;
  posY: number;
  size: number;
  opacity: number;
}

interface Status {
  editor_active: boolean;
  extension_active: boolean;
}

interface SSEHandlers {
  onPlayback?: (p: Playback) => void;
  onQueue?: (q: QueueItem[]) => void;
  onOverlay?: (c: OverlayConfig) => void;
  onStatus?: (s: Status) => void;
  onError?: () => void;
}

export function subscribeToRoom(code: string, handlers: SSEHandlers): () => void {
  const url = `${getPortalUrl()}/api/pair/${code}/events`;
  const es = new EventSource(url);

  es.addEventListener("init", (e: MessageEvent) => {
    try {
      const data = JSON.parse(e.data);
      handlers.onPlayback?.(data.playback);
      handlers.onQueue?.(data.queue);
      handlers.onOverlay?.(data.overlayConfig);
      handlers.onStatus?.(data.status);
    } catch { /* ignore parse errors */ }
  });

  es.addEventListener("playback", (e: MessageEvent) => {
    try { handlers.onPlayback?.(JSON.parse(e.data)); } catch {}
  });

  es.addEventListener("queue", (e: MessageEvent) => {
    try { handlers.onQueue?.(JSON.parse(e.data)); } catch {}
  });

  es.addEventListener("overlay", (e: MessageEvent) => {
    try { handlers.onOverlay?.(JSON.parse(e.data)); } catch {}
  });

  es.addEventListener("status", (e: MessageEvent) => {
    try { handlers.onStatus?.(JSON.parse(e.data)); } catch {}
  });

  es.onerror = () => {
    // EventSource auto-reconnects on network errors
    handlers.onError?.();
  };

  return () => es.close();
}
