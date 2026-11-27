// ══════════════════════════════════════════════════════════
// Relay — cross-device pairing via the integration portal.
// Editor creates a room, extension joins with the code.
// Videos are uploaded to the portal and queued via HTTP.
// ══════════════════════════════════════════════════════════

const PORTAL_URL = "https://jotto-integration-portal.onrender.com";

// Wraps fetch to bypass ngrok's browser interstitial page
function relayFetch(url: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set("ngrok-skip-browser-warning", "true");
  return fetch(url, { ...init, headers });
}

// ── Room lifecycle ──

export async function createRoom(): Promise<string> {
  const resp = await relayFetch(`${PORTAL_URL}/api/pair/create`, {
    method: "POST",
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error || "Failed to create room");
  return data.code;
}

export async function joinRoom(code: string): Promise<{ queue: Array<{ videoId: string; title: string; editConfig?: unknown }> }> {
  const resp = await relayFetch(`${PORTAL_URL}/api/pair/${code}/join`, {
    method: "POST",
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error || "Room not found");
  return data;
}

export async function getRoomStatus(
  code: string
): Promise<{ editor_active: boolean; extension_active: boolean }> {
  const resp = await relayFetch(`${PORTAL_URL}/api/pair/${code}/status`);
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error || "Room not found");
  return data;
}

export async function leaveRoom(code: string): Promise<void> {
  await relayFetch(`${PORTAL_URL}/api/pair/${code}/leave`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ who: "editor" }),
  });
}

// ── Video upload ──

export async function uploadVideo(
  code: string,
  file: File,
  videoId: string,
  title: string
): Promise<{ ok: boolean; videoId: string; size: number }> {
  const formData = new FormData();
  formData.append("video", file);
  formData.append("videoId", videoId);
  formData.append("title", title);

  const resp = await relayFetch(`${PORTAL_URL}/api/pair/${code}/upload`, {
    method: "POST",
    body: formData,
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error || "Upload failed");
  return data;
}

// ── Queue ──

export async function addToQueue(
  code: string,
  videoId: string,
  editConfig: {
    startTime: number;
    endTime: number;
    cutSegments: Array<{ start: number; end: number }>;
  },
  title: string
): Promise<void> {
  const resp = await relayFetch(`${PORTAL_URL}/api/pair/${code}/queue`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ videoId, editConfig, title }),
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error || "Failed to add to queue");
}

export async function getQueue(
  code: string
): Promise<Array<{ videoId: string; title: string; editConfig?: unknown }>> {
  const resp = await relayFetch(`${PORTAL_URL}/api/pair/${code}/queue`);
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error || "Failed to get queue");
  return data.queue;
}

export async function deleteFromQueue(
  code: string,
  videoId: string
): Promise<void> {
  const resp = await relayFetch(`${PORTAL_URL}/api/pair/${code}/queue`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ videoId }),
  });
  if (!resp.ok) {
    const data = await resp.json();
    throw new Error(data.error || "Failed to delete from queue");
  }
}

// ── Playback ──

export async function setPlayback(
  code: string,
  active: boolean,
  queueIndex = 0,
  playing = false,
  seekTo?: number
): Promise<void> {
  const body: Record<string, unknown> = { active, queueIndex, playing };
  if (seekTo !== undefined) body.seekTo = seekTo;
  const resp = await relayFetch(`${PORTAL_URL}/api/pair/${code}/playback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    const data = await resp.json();
    throw new Error(data.error || "Failed to set playback");
  }
}

export async function getPlayback(
  code: string
): Promise<{ active: boolean; queueIndex: number; playing: boolean }> {
  const resp = await relayFetch(`${PORTAL_URL}/api/pair/${code}/playback`);
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error || "Failed to get playback");
  return data.playback;
}

// ── Overlay config ──

export async function setOverlayConfig(
  code: string,
  config: { posX?: number; posY?: number; size?: number; opacity?: number }
): Promise<void> {
  const resp = await relayFetch(
    `${PORTAL_URL}/api/pair/${code}/overlay-config`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
    }
  );
  if (!resp.ok) {
    const data = await resp.json();
    throw new Error(data.error || "Failed to set overlay config");
  }
}

export async function getOverlayConfig(
  code: string
): Promise<{ posX: number; posY: number; size: number; opacity: number }> {
  const resp = await relayFetch(
    `${PORTAL_URL}/api/pair/${code}/overlay-config`
  );
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error || "Failed to get overlay config");
  return data.overlayConfig;
}

export function getPortalUrl(): string {
  return PORTAL_URL;
}
