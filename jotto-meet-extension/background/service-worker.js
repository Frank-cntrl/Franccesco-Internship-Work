// ══════════════════════════════════════════════════════════
// Service Worker — badge updates + external message handling
// ══════════════════════════════════════════════════════════

// Open side panel when extension icon is clicked
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// ── Badge for QR overlay ──

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;

  if (changes.qrConfig) {
    const config = changes.qrConfig.newValue;
    if (config?.visible) {
      chrome.action.setBadgeText({ text: "ON" });
      chrome.action.setBadgeBackgroundColor({ color: "#7c6ff7" });
    } else {
      chrome.storage.local.get("videoPlayback", (result) => {
        if (result.videoPlayback?.active) {
          chrome.action.setBadgeText({ text: "VID" });
          chrome.action.setBadgeBackgroundColor({ color: "#c084fc" });
        } else {
          chrome.action.setBadgeText({ text: "" });
        }
      });
    }
  }

  if (changes.videoPlayback) {
    const playback = changes.videoPlayback.newValue;
    if (playback?.active) {
      chrome.action.setBadgeText({ text: "VID" });
      chrome.action.setBadgeBackgroundColor({ color: "#c084fc" });
    } else {
      chrome.storage.local.get("qrConfig", (result) => {
        if (result.qrConfig?.visible) {
          chrome.action.setBadgeText({ text: "ON" });
          chrome.action.setBadgeBackgroundColor({ color: "#7c6ff7" });
        } else {
          chrome.action.setBadgeText({ text: "" });
        }
      });
    }
  }
});

// ── Initial badge state ──

chrome.runtime.onInstalled.addListener(() => {
  chrome.action.setBadgeText({ text: "" });
});

// ── Internal messages from popup / content scripts ──

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Content script requests a video blob (it can't access extension-origin IndexedDB)
  if (msg.type === "get-video-blob") {
    getVideoBlobAsDataUrl(msg.videoId).then(sendResponse);
    return true;
  }

  // Sync playback state to relay (from bridge.js or popup)
  if (msg.type === "sync-playback-to-relay") {
    relayFetch(`${RELAY_URL}/api/pair/${msg.pairCode}/playback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(msg.playback),
    }).catch(() => {});
    sendResponse({ ok: true });
    return;
  }

  // Popup stores a video downloaded from the relay server
  if (msg.type === "store-video-from-relay") {
    storeVideoFromDataUrl(msg.videoId, msg.dataUrl, msg.metadata || {})
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ error: err.message }));
    return true;
  }
});

// ── External messages from Next.js app (localhost:3000) ──

chrome.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
  if (msg.type === "ping") {
    sendResponse({ ok: true, version: chrome.runtime.getManifest().version });
    return;
  }

  if (msg.type === "store-video") {
    storeVideoFromDataUrl(msg.videoId, msg.dataUrl, msg.metadata || {})
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ error: err.message }));
    return true;
  }

  if (msg.type === "add-to-queue") {
    chrome.storage.local.get("videoQueue", (result) => {
      const queue = result.videoQueue || [];
      if (queue.some((item) => item.videoId === msg.videoId)) {
        sendResponse({ ok: true, queue });
        return;
      }
      queue.push({
        videoId: msg.videoId,
        editConfig: msg.editConfig || null,
        title: msg.title || msg.videoId,
        thumbnail: msg.thumbnail || null,
        addedAt: Date.now(),
      });
      chrome.storage.local.set({ videoQueue: queue }, () => {
        sendResponse({ ok: true, queue });
      });
    });
    return true;
  }

  if (msg.type === "remove-from-queue") {
    chrome.storage.local.get("videoQueue", (result) => {
      const queue = (result.videoQueue || []).filter((item) => item.videoId !== msg.videoId);
      chrome.storage.local.set({ videoQueue: queue }, () => {
        sendResponse({ ok: true, queue });
      });
    });
    return true;
  }

  if (msg.type === "get-queue") {
    chrome.storage.local.get(["videoQueue", "videoPlayback"], (result) => {
      sendResponse({
        queue: result.videoQueue || [],
        playback: result.videoPlayback || { active: false, queueIndex: 0 },
      });
    });
    return true;
  }

  if (msg.type === "start-playback") {
    const playback = { active: true, queueIndex: msg.queueIndex || 0, playing: false };
    chrome.storage.local.set({ videoPlayback: playback }, () => {
      sendResponse({ ok: true, playback });
    });
    return true;
  }

  if (msg.type === "stop-playback") {
    const playback = { active: false, queueIndex: 0, playing: false };
    chrome.storage.local.set({ videoPlayback: playback }, () => {
      sendResponse({ ok: true, playback });
    });
    return true;
  }

  if (msg.type === "set-playing") {
    chrome.storage.local.get("videoPlayback", (result) => {
      const playback = result.videoPlayback || { active: false, queueIndex: 0, playing: false };
      playback.playing = msg.playing;
      chrome.storage.local.set({ videoPlayback: playback }, () => {
        sendResponse({ ok: true, playback });
      });
    });
    return true;
  }
});

// ── Background relay polling (runs even when popup is closed) ──

const RELAY_URL = "https://jotto-integration-portal.onrender.com";

function relayFetch(url, init) {
  const headers = new Headers(init?.headers);
  headers.set("ngrok-skip-browser-warning", "true");
  return fetch(url, { ...init, headers });
}

let relayAbortController = null;

function startRelaySSE(code) {
  stopRelaySSE();
  relayAbortController = new AbortController();
  consumeSSE(code, relayAbortController.signal);
  // Also push local queue to relay once on connect
  pushLocalQueueToRelay(code);
}

function stopRelaySSE() {
  if (relayAbortController) {
    relayAbortController.abort();
    relayAbortController = null;
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.pairCode) {
    const code = changes.pairCode?.newValue;
    if (code) {
      startRelaySSE(code);
    } else {
      stopRelaySSE();
    }
  }
});

// Restore SSE on service worker startup
chrome.storage.local.get("pairCode", (result) => {
  if (result.pairCode) {
    startRelaySSE(result.pairCode);
  }
});

let lastRelayOverlay = null;

// ── SSE stream consumer (replaces polling) ──

async function consumeSSE(code, signal) {
  while (!signal.aborted) {
    try {
      const resp = await fetch(`${RELAY_URL}/api/pair/${code}/events`, {
        headers: { "ngrok-skip-browser-warning": "true" },
        signal,
      });
      if (!resp.ok || !resp.body) {
        throw new Error(`SSE connect failed: ${resp.status}`);
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split("\n\n");
        buffer = frames.pop(); // incomplete frame stays in buffer
        for (const frame of frames) {
          await handleSSEFrame(frame, code);
        }
      }
    } catch (err) {
      if (signal.aborted) return;
      console.warn("[Jotto SW] SSE connection lost, reconnecting in 2s...", err.message);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

async function handleSSEFrame(frame, code) {
  let eventType = "message";
  let data = "";
  for (const line of frame.split("\n")) {
    if (line.startsWith("event: ")) eventType = line.slice(7);
    else if (line.startsWith("data: ")) data = line.slice(6);
    else if (line.startsWith(":")) continue; // heartbeat
  }
  if (!data) return;

  try {
    const parsed = JSON.parse(data);
    if (eventType === "init") {
      await applyPlayback(parsed.playback);
      await applyOverlay(parsed.overlayConfig);
      await applyQueue(parsed.queue, code);
    } else if (eventType === "playback") {
      await applyPlayback(parsed);
    } else if (eventType === "overlay") {
      await applyOverlay(parsed);
    } else if (eventType === "queue") {
      await applyQueue(parsed, code);
    }
  } catch (err) {
    console.error("[Jotto SW] Failed to handle SSE frame:", err);
  }
}

async function applyPlayback(remotePlayback) {
  if (!remotePlayback) return;
  const localResult = await new Promise((resolve) => {
    chrome.storage.local.get("videoPlayback", resolve);
  });
  const localPlayback = localResult.videoPlayback || { active: false, queueIndex: 0, playing: false };
  const localKey = `${localPlayback.active}-${localPlayback.queueIndex}-${!!localPlayback.playing}`;
  const remoteKey = `${remotePlayback.active}-${remotePlayback.queueIndex}-${!!remotePlayback.playing}`;
  if (remoteKey !== localKey) {
    console.log("[Jotto SW] SSE playback update:", remotePlayback);
    await new Promise((resolve) => {
      chrome.storage.local.set({ videoPlayback: remotePlayback }, resolve);
    });
  }
}

async function applyOverlay(oc) {
  if (!oc) return;
  const ocKey = `${oc.posX}-${oc.posY}-${oc.size}-${oc.opacity}`;
  if (ocKey !== lastRelayOverlay) {
    lastRelayOverlay = ocKey;
    await new Promise((resolve) => {
      chrome.storage.local.set({ videoOverlayConfig: oc }, resolve);
    });
  }
}

async function applyQueue(remoteQueue, code) {
  if (!remoteQueue) return;
  const localQueueResult = await new Promise((resolve) => {
    chrome.storage.local.get("videoQueue", resolve);
  });
  const localQueue = localQueueResult.videoQueue || [];
  const localIds = new Set(localQueue.map((item) => item.videoId));

  for (const item of remoteQueue) {
    if (localIds.has(item.videoId)) continue;
    try {
      if (item.type === "text" || item.type === "audio") {
        const freshResult = await new Promise((resolve) => {
          chrome.storage.local.get("videoQueue", resolve);
        });
        const freshQueue = freshResult.videoQueue || [];
        if (!freshQueue.some((q) => q.videoId === item.videoId)) {
          freshQueue.push({
            videoId: item.videoId,
            type: item.type,
            title: item.title || (item.type === "audio" ? "Audio Response" : "Response"),
            textContent: item.textContent || "",
            respondent: item.respondent || "Anonymous",
            survey: item.survey || "",
            prompt: item.prompt || "",
            contentType: item.contentType || item.type,
            mediaUrl: item.mediaUrl || null,
            thumbnail: null,
            addedAt: Date.now(),
          });
          await new Promise((resolve) => {
            chrome.storage.local.set({ videoQueue: freshQueue }, resolve);
          });
          console.log("[Jotto SW] SSE: added", item.type, "queue item:", item.videoId);
        }
        continue;
      }

      // Video items — download blob from relay
      const videoResp = await relayFetch(`${RELAY_URL}/api/pair/${code}/video/${item.videoId}`);
      if (!videoResp.ok) continue;
      const blob = await videoResp.blob();
      const buffer = await blob.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const chunkSize = 32768;
      let binary = "";
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
      }
      const base64 = btoa(binary);
      const dataUrl = `data:${blob.type || "video/mp4"};base64,${base64}`;
      await storeVideoFromDataUrl(item.videoId, dataUrl, { title: item.title || item.videoId });

      const freshResult = await new Promise((resolve) => {
        chrome.storage.local.get("videoQueue", resolve);
      });
      const freshQueue = freshResult.videoQueue || [];
      if (!freshQueue.some((q) => q.videoId === item.videoId)) {
        freshQueue.push({
          videoId: item.videoId,
          editConfig: item.editConfig || null,
          title: item.title || item.videoId,
          thumbnail: null,
          addedAt: Date.now(),
        });
        await new Promise((resolve) => {
          chrome.storage.local.set({ videoQueue: freshQueue }, resolve);
        });
      }
    } catch (err) {
      console.error("[Jotto SW] Failed to sync queue item:", item.videoId, err);
    }
  }
}

// Push local queue items to relay on initial connect
async function pushLocalQueueToRelay(code) {
  try {
    const qResp = await relayFetch(`${RELAY_URL}/api/pair/${code}/queue`);
    if (!qResp.ok) return;
    const qData = await qResp.json();
    const remoteIds = new Set((qData.queue || []).map((item) => item.videoId));
    const localQueueResult = await new Promise((resolve) => {
      chrome.storage.local.get("videoQueue", resolve);
    });
    const localQueue = localQueueResult.videoQueue || [];
    for (const item of localQueue) {
      if (remoteIds.has(item.videoId)) continue;
      const pushData = (item.type === "text" || item.type === "audio")
        ? { videoId: item.videoId, type: item.type, title: item.title, textContent: item.textContent, respondent: item.respondent, survey: item.survey, prompt: item.prompt, contentType: item.contentType, mediaUrl: item.mediaUrl || null }
        : { videoId: item.videoId, editConfig: item.editConfig || null, title: item.title || item.videoId };
      await relayFetch(`${RELAY_URL}/api/pair/${code}/queue`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pushData),
      });
      console.log("[Jotto SW] Pushed local queue item to relay:", item.videoId);
    }
  } catch (err) {
    console.error("[Jotto SW] Failed to push local queue:", err);
  }
}

// ── Read video blob from extension-origin IndexedDB, return as data URL ──

async function getVideoBlobAsDataUrl(videoId) {
  console.log("[Jotto SW] getVideoBlobAsDataUrl called for:", videoId);
  try {
    const db = await openVideoDB();

    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction("videos", "readonly");
      const req = tx.objectStore("videos").get(videoId);
      req.onsuccess = () => resolve(req.result);
      req.onerror = (e) => reject(e.target.error);
    });

    if (!record || !record.blob) {
      console.warn("[Jotto SW] Video not found in IndexedDB:", videoId, "record:", !!record);
      return { error: "not-found" };
    }
    console.log("[Jotto SW] Found video blob:", record.blob.size, "bytes, type:", record.blob.type);

    // Convert blob to base64 data URL
    const buffer = await record.blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const chunkSize = 32768;
    let binary = "";
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    const base64 = btoa(binary);
    const mimeType = record.blob.type || "video/mp4";

    return { dataUrl: `data:${mimeType};base64,${base64}` };
  } catch (err) {
    console.error("[Jotto SW] getVideoBlobAsDataUrl error:", err);
    return { error: err.message };
  }
}

// ── Store a video from a data URL (received from Next.js) ──

async function storeVideoFromDataUrl(videoId, dataUrl, metadata) {
  try {
    const db = await openVideoDB();

    // Convert data URL to blob
    const resp = await fetch(dataUrl);
    const blob = await resp.blob();

    const record = {
      id: videoId,
      blob,
      title: metadata.title || videoId,
      duration: metadata.duration || 0,
      thumbnail: metadata.thumbnail || null,
      editConfig: metadata.editConfig || null,
      addedAt: Date.now(),
    };

    await new Promise((resolve, reject) => {
      const tx = db.transaction("videos", "readwrite");
      tx.objectStore("videos").put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = (e) => reject(e.target.error);
    });

    console.log("[Jotto SW] Stored video:", videoId, blob.size, "bytes");
    return { ok: true, videoId, size: blob.size };
  } catch (err) {
    console.error("[Jotto SW] storeVideoFromDataUrl error:", err);
    return { error: err.message };
  }
}

// ── Shared IndexedDB opener ──

function openVideoDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("jotto-videos", 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains("videos")) {
        db.createObjectStore("videos", { keyPath: "id" });
      }
    };
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror = (e) => reject(e.target.error);
  });
}
