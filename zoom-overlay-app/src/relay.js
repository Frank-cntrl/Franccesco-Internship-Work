// relay.js
// Relay pairing, SSE events, and webhook polling
// Ported from Chrome extension sidepanel.js relay sections

const PORTAL_URL = "https://jotto-integration-portal.onrender.com";

function relayFetch(url, init) {
  const headers = new Headers(init?.headers);
  headers.set("ngrok-skip-browser-warning", "true");
  return fetch(url, { ...init, headers });
}

// ── Room Management ──

export async function joinRoom(code) {
  const resp = await relayFetch(`${PORTAL_URL}/api/pair/${code}/join`, { method: "POST" });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error || "Room not found");
  return data;
}

export async function leaveRoom(code) {
  await relayFetch(`${PORTAL_URL}/api/pair/${code}/leave`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ who: "extension" }),
  }).catch(() => {});
}

export async function createRoom() {
  const resp = await relayFetch(`${PORTAL_URL}/api/pair`, { method: "POST" });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error || "Failed to create room");
  return data;
}

export async function getRoomStatus(code) {
  const resp = await relayFetch(`${PORTAL_URL}/api/pair/${code}/status`);
  if (!resp.ok) throw new Error("Room not found");
  return resp.json();
}

// ── Queue Sync ──

export async function getRemoteQueue(code) {
  const resp = await relayFetch(`${PORTAL_URL}/api/pair/${code}/queue`);
  if (!resp.ok) return [];
  const data = await resp.json();
  return data.queue || [];
}

export async function getRemotePlayback(code) {
  const resp = await relayFetch(`${PORTAL_URL}/api/pair/${code}/playback`);
  if (!resp.ok) return { active: false, queueIndex: 0 };
  const data = await resp.json();
  return data.playback || { active: false, queueIndex: 0 };
}

export async function syncPlayback(code, playback) {
  await relayFetch(`${PORTAL_URL}/api/pair/${code}/playback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(playback),
  }).catch(() => {});
}

export async function deleteFromQueue(code, videoId) {
  await relayFetch(`${PORTAL_URL}/api/pair/${code}/queue`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ videoId }),
  }).catch(() => {});
}

// ── Webhook Responses ──

export async function fetchResponses(baseUrl, token, sinceId) {
  const url = sinceId
    ? `${baseUrl}/api/responses/${token}?since_id=${sinceId}`
    : `${baseUrl}/api/responses/${token}`;
  const resp = await relayFetch(url);
  if (!resp.ok) throw new Error(resp.status === 404 ? "Token not found" : `Error ${resp.status}`);
  const data = await resp.json();
  return data.responses || [];
}

export { PORTAL_URL, relayFetch };
