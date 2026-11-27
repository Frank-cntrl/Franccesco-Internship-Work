// ══════════════════════════════════════════════════════════
// Bridge script — runs in ISOLATED world
// Reads chrome.storage.local and dispatches CustomEvents
// to the MAIN world hook.js
// ══════════════════════════════════════════════════════════

// Push current QR config to MAIN world — broadcast to all frames
function pushConfig(config) {
  const msg = { type: "jotto-qr-config", config };

  // CustomEvent for same-origin MAIN world scripts in this frame
  window.dispatchEvent(
    new CustomEvent("jotto-qr-config", { detail: config })
  );

  // postMessage to this frame
  window.postMessage(msg, "*");

  // postMessage to parent (if we're in an iframe)
  try { if (window.parent && window.parent !== window) window.parent.postMessage(msg, "*"); } catch {}

  // postMessage to top frame
  try { if (window.top && window.top !== window) window.top.postMessage(msg, "*"); } catch {}

  // postMessage to all child frames (recursively)
  broadcastToFrames(window, msg);
}

// Push response overlay config to MAIN world
function pushResponseOverlay(overlay) {
  const msg = { type: "jotto-response-overlay", config: overlay };

  window.dispatchEvent(
    new CustomEvent("jotto-response-overlay", { detail: overlay })
  );

  window.postMessage(msg, "*");

  try { if (window.parent && window.parent !== window) window.parent.postMessage(msg, "*"); } catch {}
  try { if (window.top && window.top !== window) window.top.postMessage(msg, "*"); } catch {}

  broadcastToFrames(window, msg);
}

function broadcastToFrames(win, msg) {
  try {
    for (let i = 0; i < win.frames.length; i++) {
      try {
        win.frames[i].postMessage(msg, "*");
        broadcastToFrames(win.frames[i], msg);
      } catch {}
    }
  } catch {}
}

// Push video playback state + blob URL to MAIN world
function pushVideoPlayback(playback, queue) {
  const msg = { type: "jotto-video-playback", config: { playback, queue } };

  window.dispatchEvent(
    new CustomEvent("jotto-video-playback", { detail: { playback, queue } })
  );

  window.postMessage(msg, "*");

  try { if (window.parent && window.parent !== window) window.parent.postMessage(msg, "*"); } catch {}
  try { if (window.top && window.top !== window) window.top.postMessage(msg, "*"); } catch {}

  broadcastToFrames(window, msg);
}

// Track which video is currently loaded to avoid re-fetching blob on play/pause
let loadedVideoId = null;
let loadedDataUrl = null;

// When playback changes, either load a new video or just update play/pause state
let retryTimer = null;

async function loadAndPushVideoBlob(playback, queue) {
  // Clear any pending retry
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }

  if (!playback.active || !queue.length) {
    loadedVideoId = null;
    loadedDataUrl = null;
    pushVideoPlayback(playback, []);
    pushResponseOverlay({ visible: false });
    return;
  }

  const currentItem = queue[playback.queueIndex];
  if (!currentItem) {
    loadedVideoId = null;
    loadedDataUrl = null;
    pushVideoPlayback({ active: false, queueIndex: 0, playing: false }, []);
    pushResponseOverlay({ visible: false });
    return;
  }

  // Handle text/audio queue items — show as response overlay, not video
  if (currentItem.type === "text" || currentItem.type === "audio") {
    console.log("[Jotto Bridge]", currentItem.type, "queue item:", currentItem.videoId);
    // Stop any video overlay
    loadedVideoId = null;
    loadedDataUrl = null;
    pushVideoPlayback({ ...playback, active: true }, queue);
    // Show transcript/text as response overlay
    pushResponseOverlay({
      visible: true,
      respondent: currentItem.respondent || "Anonymous",
      survey: currentItem.survey || currentItem.title || "Survey",
      prompt: currentItem.prompt || "",
      content: currentItem.textContent || "",
      contentType: currentItem.contentType || currentItem.type || "text",
    });
    // For audio items, play the audio file
    if (currentItem.type === "audio" && currentItem.mediaUrl && playback.playing) {
      window.dispatchEvent(new CustomEvent("jotto-play-audio", { detail: { url: currentItem.mediaUrl } }));
      window.postMessage({ type: "jotto-play-audio", url: currentItem.mediaUrl }, "*");
    } else if (currentItem.type === "audio" && !playback.playing) {
      window.dispatchEvent(new CustomEvent("jotto-pause-audio"));
      window.postMessage({ type: "jotto-pause-audio" }, "*");
    }
    return;
  }

  // Hide response overlay when switching to a video item
  pushResponseOverlay({ visible: false });

  // If the same video is already loaded, just forward the play/pause state
  if (currentItem.videoId === loadedVideoId && loadedDataUrl) {
    console.log("[Jotto Bridge] Same video loaded, forwarding play/pause:", playback.playing);
    const enrichedQueue = queue.map((item, i) => ({
      ...item,
      blobUrl: i === playback.queueIndex ? loadedDataUrl : null,
    }));
    pushVideoPlayback(playback, enrichedQueue);
    return;
  }

  // Need to load a new video
  try {
    console.log("[Jotto Bridge] Requesting video blob for:", currentItem.videoId);
    const response = await new Promise((resolve) => {
      chrome.runtime.sendMessage(
        { type: "get-video-blob", videoId: currentItem.videoId },
        resolve
      );
    });

    console.log("[Jotto Bridge] Service worker response:", response ? (response.dataUrl ? "got dataUrl (" + response.dataUrl.length + " chars)" : "error: " + response.error) : "null/undefined");

    if (response && response.dataUrl) {
      loadedVideoId = currentItem.videoId;
      loadedDataUrl = response.dataUrl;
      const enrichedQueue = queue.map((item, i) => ({
        ...item,
        blobUrl: i === playback.queueIndex ? response.dataUrl : null,
      }));
      pushVideoPlayback(playback, enrichedQueue);
      console.log("[Jotto Bridge] Video data URL passed to MAIN world");
    } else {
      console.warn("[Jotto Bridge] Video blob not found, will retry in 2s:", response?.error);
      pushVideoPlayback(playback, queue);
      // Retry — the service worker may still be downloading from relay
      retryTimer = setTimeout(() => {
        chrome.storage.local.get(["videoPlayback", "videoQueue"], (result) => {
          const pb = result.videoPlayback || { active: false, queueIndex: 0 };
          const q = result.videoQueue || [];
          if (pb.active) loadAndPushVideoBlob(pb, q);
        });
      }, 2000);
    }
  } catch (err) {
    console.warn("[Jotto Bridge] Failed to load video blob:", err);
    pushVideoPlayback(playback, queue);
  }
}

// Push video overlay config (position, size, opacity)
function pushVideoOverlayConfig(config) {
  const msg = { type: "jotto-video-overlay-config", config };

  window.dispatchEvent(
    new CustomEvent("jotto-video-overlay-config", { detail: config })
  );

  window.postMessage(msg, "*");

  try { if (window.parent && window.parent !== window) window.parent.postMessage(msg, "*"); } catch {}
  try { if (window.top && window.top !== window) window.top.postMessage(msg, "*"); } catch {}

  broadcastToFrames(window, msg);
}

// Push response overlay config (position, size) to MAIN world
function pushResponseOverlayConfig(config) {
  const msg = { type: "jotto-response-overlay-config", config };

  window.dispatchEvent(
    new CustomEvent("jotto-response-overlay-config", { detail: config })
  );

  window.postMessage(msg, "*");

  try { if (window.parent && window.parent !== window) window.parent.postMessage(msg, "*"); } catch {}
  try { if (window.top && window.top !== window) window.top.postMessage(msg, "*"); } catch {}

  broadcastToFrames(window, msg);
}

// Push audio volume config to MAIN world
function pushAudioVolumeConfig(config) {
  const msg = { type: "jotto-audio-volume-config", config };

  window.dispatchEvent(
    new CustomEvent("jotto-audio-volume-config", { detail: config })
  );

  window.postMessage(msg, "*");

  try { if (window.parent && window.parent !== window) window.parent.postMessage(msg, "*"); } catch {}
  try { if (window.top && window.top !== window) window.top.postMessage(msg, "*"); } catch {}

  broadcastToFrames(window, msg);
}

// Load initial config
chrome.storage.local.get(["qrConfig", "responseOverlay", "videoPlayback", "videoQueue", "videoOverlayConfig", "audioVolumeConfig", "responseOverlayConfig"], (result) => {
  if (result.qrConfig) {
    pushConfig(result.qrConfig);
  }
  if (result.responseOverlay) {
    pushResponseOverlay(result.responseOverlay);
  }
  if (result.videoOverlayConfig) {
    pushVideoOverlayConfig(result.videoOverlayConfig);
  }
  if (result.audioVolumeConfig) {
    pushAudioVolumeConfig(result.audioVolumeConfig);
  }
  if (result.responseOverlayConfig) {
    pushResponseOverlayConfig(result.responseOverlayConfig);
  }
  if (result.videoPlayback && result.videoPlayback.active) {
    loadAndPushVideoBlob(result.videoPlayback, result.videoQueue || []);
  }
});

// Listen for messages from MAIN world (hook.js)
window.addEventListener("message", (e) => {
  // Forward "show full video" status to chrome.storage for sidepanel
  if (e.data && e.data.type === "jotto-fullvideo-status") {
    chrome.storage.local.set({ fullVideoStatus: e.data.status });
  }

  if (e.data && e.data.type === "jotto-video-ended") {
    chrome.storage.local.get(["videoPlayback", "pairCode"], (result) => {
      const playback = result.videoPlayback || { active: false, queueIndex: 0 };
      if (!playback.active) return;
      // Keep video loaded (active) but stop playing — frozen on last frame
      const updatedPlayback = { ...playback, playing: false };
      chrome.storage.local.set({ videoPlayback: updatedPlayback });

      // Sync to relay so service worker polling doesn't overwrite with stale state
      if (result.pairCode) {
        chrome.runtime.sendMessage({
          type: "sync-playback-to-relay",
          pairCode: result.pairCode,
          playback: updatedPlayback,
        });
      }
    });
  }
});

// Listen for storage changes and forward to MAIN world
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;

  if (changes.qrConfig) {
    pushConfig(changes.qrConfig.newValue);
  }
  if (changes.responseOverlay) {
    pushResponseOverlay(changes.responseOverlay.newValue || { visible: false });
  }
  if (changes.videoOverlayConfig) {
    pushVideoOverlayConfig(changes.videoOverlayConfig.newValue || {});
  }
  if (changes.audioVolumeConfig) {
    pushAudioVolumeConfig(changes.audioVolumeConfig.newValue || {});
  }
  if (changes.responseOverlayConfig) {
    pushResponseOverlayConfig(changes.responseOverlayConfig.newValue || {});
  }
  if (changes.videoPlayback || changes.videoQueue) {
    chrome.storage.local.get(["videoPlayback", "videoQueue"], (result) => {
      const playback = result.videoPlayback || { active: false, queueIndex: 0 };
      const queue = result.videoQueue || [];
      loadAndPushVideoBlob(playback, queue);
    });
  }
});
