// ══════════════════════════════════════════════════════════
// Jotto Zoom Overlay — Sidebar UI + Zoom SDK Integration
// Ported from Chrome extension sidepanel.js with Zoom drawImage rendering
// ══════════════════════════════════════════════════════════

import zoomSdk from "@zoom/appssdk";
import QRCode from "qrcode";
import { storage } from "./storage-shim.js";
import { VideoQueue } from "./video-queue.js";
import { renderOverlay } from "./renderer.js";
import {
  PORTAL_URL, relayFetch, joinRoom, leaveRoom, createRoom,
  getRoomStatus, getRemoteQueue, getRemotePlayback, syncPlayback,
  deleteFromQueue, fetchResponses,
} from "./relay.js";

// ── Zoom SDK ──
const CAPABILITIES = [
  "runRenderingContext", "closeRenderingContext", "setVideoMirrorEffect",
  "postMessage", "onMessage", "drawImage", "clearImage",
];
const SDK_VERSION = "0.16.25";
let runningContext = null;
let cameraActive = false;

// ── Helpers ──
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function rafThrottle(fn) { let p = false; return (...a) => { if (p) return; p = true; requestAnimationFrame(() => { fn(...a); p = false; }); }; }
function escapeHtml(s) { const d = document.createElement("div"); d.textContent = s; return d.innerHTML; }

// ── Overlay Tab Elements ──
const urlInput = document.getElementById("qr-url");
const toggleBtn = document.getElementById("toggle-btn");
const layoutPreview = document.getElementById("layout-preview");
const layoutBanner = document.getElementById("layout-banner");
const layoutQr = document.getElementById("layout-qr");
const layoutText = document.getElementById("layout-text");
const layoutLogos = document.getElementById("layout-logos");
const statusEl = document.getElementById("status");
const statusText = document.getElementById("status-text");
const linkSuggestions = document.getElementById("link-suggestions");

const presetsList = document.getElementById("presets-list");
const savePresetBtn = document.getElementById("save-preset-btn");
const presetNameInput = document.getElementById("preset-name-input");
const confirmSavePresetBtn = document.getElementById("confirm-save-preset-btn");
const cancelSavePresetBtn = document.getElementById("cancel-save-preset-btn");

const bannerTextInput = document.getElementById("banner-text");
const bannerOpacityInput = document.getElementById("banner-opacity");
const bannerSizeInput = document.getElementById("banner-size");
const bannerColorInput = document.getElementById("banner-color");
const bannerColorLabel = document.getElementById("banner-color-label");
const qrPositionInput = document.getElementById("qr-position");
const qrSizeInput = document.getElementById("qr-size");
const textPositionInput = document.getElementById("text-position");
const textSizeInput = document.getElementById("text-size");
const logosList = document.getElementById("logos-list");
const addLogoBtn = document.getElementById("add-logo-btn");
const logoFileInput = document.getElementById("logo-file-input");

// ── Responses Elements ──
const webhookUrlInput = document.getElementById("webhook-url");
const webhookTokenInput = document.getElementById("webhook-token");
const connectWebhookBtn = document.getElementById("connect-webhook-btn");
const responsesList = document.getElementById("responses-list");
const responsesEmptyState = document.getElementById("responses-empty-state");
const responseBadge = document.getElementById("response-badge");
const responseOverlaySettings = document.getElementById("response-overlay-settings");
const responsePosArea = document.getElementById("response-position-area");
const responsePosHandle = document.getElementById("response-position-handle");
const responseSizeInput = document.getElementById("response-overlay-size");

// ── Queue Elements ──
const queueList = document.getElementById("queue-list");
const queueEmptyState = document.getElementById("queue-empty-state");
const videoBadge = document.getElementById("video-badge");
const mediaControls = document.getElementById("media-controls");
const playPauseBtn = document.getElementById("play-pause-btn");
const playIcon = document.getElementById("play-icon");
const pauseIcon = document.getElementById("pause-icon");
const skipBackBtn = document.getElementById("skip-back-btn");
const skipNextBtn = document.getElementById("skip-next-btn");
const stopBtn = document.getElementById("stop-btn");
const startQueueBtn = document.getElementById("start-queue-btn");

// ── Pairing Elements ──
const pairCodeInput = document.getElementById("pair-code-input");
const pairJoinBtn = document.getElementById("pair-join-btn");
const pairError = document.getElementById("pair-error");
const pairDisconnected = document.getElementById("pair-disconnected");
const pairConnected = document.getElementById("pair-connected");
const pairCodeDisplay = document.getElementById("pair-code-display");
const pairLeaveBtn = document.getElementById("pair-leave-btn");

// ── Video Overlay Config Elements ──
const videoPosArea = document.getElementById("video-position-area");
const videoPosHandle = document.getElementById("video-position-handle");
const videoSizeInput = document.getElementById("video-overlay-size");

// ── Connect Tab Elements ──
const connectGenerateBtn = document.getElementById("connect-generate-btn");
const connectQrCanvas = document.getElementById("connect-qr-canvas");
const connectQrWrap = document.getElementById("connect-qr-wrap");
const connectCodeDisplay = document.getElementById("connect-code-display");
const connectDisconnected = document.getElementById("connect-disconnected");
const connectConnected = document.getElementById("connect-connected");
const connectCodePaired = document.getElementById("connect-code-paired");
const connectDisconnectBtn = document.getElementById("connect-disconnect-btn");

// ── State ──
let qrVisible = false;
let bannerLogos = [];
let savedPresets = [];
let bannerPosition = "bottom";
let videoPosX = 15, videoPosY = 80;
let responsePosX = 50, responsePosY = 50;
let webhookConfig = { url: "", token: "", connected: false };
let responsePollTimer = null;
let lastResponseId = null;
let activeResponseId = null;
let responseCount = 0;
let pairCode = null;
let pairPollTimer = null;
let connectSource = null;
let mobileConnected = false;

// ══════════════════════════════════════════════════════════
// Zoom SDK Initialization
// ══════════════════════════════════════════════════════════

async function initZoomSdk() {
  try {
    const result = await zoomSdk.config({ capabilities: CAPABILITIES, version: SDK_VERSION });
    runningContext = result.runningContext;
    console.log("[Jotto] Zoom SDK initialized, context:", runningContext);

    if (runningContext === "inCamera") {
      // Camera context — hide UI, handled by camera.js
      document.body.style.background = "transparent";
      document.getElementById("app").style.display = "none";
      return;
    }

    setStatus("active", "Connected to Zoom");
  } catch (e) {
    console.log("[Jotto] Not in Zoom client, running in browser preview mode");
    setStatus("", "Browser Preview");
  }
}

function setStatus(state, text) {
  if (statusEl) statusEl.className = `status ${state}`;
  if (statusText) statusText.textContent = text;
}

// ══════════════════════════════════════════════════════════
// Rendering — send overlay to camera context via postMessage
// ══════════════════════════════════════════════════════════

let renderTimer = null;

async function renderAndDraw() {
  const config = getConfig();
  const result = await renderOverlay(config);
  if (result && cameraActive) {
    try {
      await zoomSdk.postMessage({ type: "draw", imageData: result.imageData });
    } catch (e) {
      console.warn("[Jotto] postMessage to camera failed:", e);
    }
  } else if (!result && cameraActive) {
    try {
      await zoomSdk.postMessage({ type: "clear" });
    } catch {}
  }
}

function scheduleRender() {
  if (renderTimer) cancelAnimationFrame(renderTimer);
  renderTimer = requestAnimationFrame(() => { renderTimer = null; renderAndDraw(); });
}

// ══════════════════════════════════════════════════════════
// Tab Switching
// ══════════════════════════════════════════════════════════

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach((c) => c.classList.remove("active"));
    tab.classList.add("active");
    document.getElementById(`tab-${tab.dataset.tab}`).classList.add("active");
    if (tab.dataset.tab === "responses") { responseCount = 0; responseBadge.style.display = "none"; }
    if (tab.dataset.tab === "connect" && !pairCode && !mobileConnected) generateConnectCode();
  });
});

// ══════════════════════════════════════════════════════════
// Overlay Config
// ══════════════════════════════════════════════════════════

function getConfig() {
  return {
    url: urlInput.value || "https://jotto.me",
    visible: qrVisible,
    mode: "banner",
    bannerText: bannerTextInput.value || "",
    bannerOpacity: parseInt(bannerOpacityInput.value, 10) / 100,
    bannerPosition,
    bannerSize: parseInt(bannerSizeInput.value, 10) / 100,
    bannerColor: bannerColorInput.value || "#1e3750",
    qrPosition: parseInt(qrPositionInput.value, 10) / 100,
    qrSize: parseInt(qrSizeInput.value, 10),
    textPosition: parseInt(textPositionInput.value, 10) / 100,
    textSize: parseInt(textSizeInput.value, 10),
    logos: bannerLogos,
  };
}

function saveConfig() {
  const config = getConfig();
  storage.set({ qrConfig: config });
  checkNameOverlap();
  renderPreview();
  scheduleRender();
}
const debouncedSaveConfig = rafThrottle(saveConfig);

function updateStatus() {
  if (qrVisible) { setStatus("active", "Overlay active"); }
  else if (runningContext) { setStatus("active", "Connected to Zoom"); }
  else { setStatus("", "Ready"); }
}

// ── Overlay Toggle ──
toggleBtn.addEventListener("click", async () => {
  qrVisible = !qrVisible;
  toggleBtn.textContent = qrVisible ? "Hide Overlay" : "Show Overlay";
  toggleBtn.classList.toggle("active", qrVisible);
  updateStatus();

  if (qrVisible && !cameraActive && runningContext === "inMeeting") {
    try {
      await zoomSdk.runRenderingContext({ view: "camera" });
      cameraActive = true;
      console.log("[Jotto] Camera rendering context started");
    } catch (e) {
      console.warn("[Jotto] Failed to start camera context:", e);
    }
  }

  saveConfig();

  if (!qrVisible && cameraActive) {
    try {
      await zoomSdk.postMessage({ type: "clear" });
    } catch {}
  }
});

urlInput.addEventListener("input", () => { saveConfig(); });
bannerTextInput.addEventListener("input", () => { saveConfig(); });
bannerOpacityInput.addEventListener("input", () => { debouncedSaveConfig(); });
bannerSizeInput.addEventListener("input", () => { debouncedSaveConfig(); });
qrPositionInput.addEventListener("input", () => { debouncedSaveConfig(); });
qrSizeInput.addEventListener("input", () => { debouncedSaveConfig(); });
textPositionInput.addEventListener("input", () => { debouncedSaveConfig(); });
textSizeInput.addEventListener("input", () => { debouncedSaveConfig(); });
bannerColorInput.addEventListener("input", () => { bannerColorLabel.textContent = bannerColorInput.value; debouncedSaveConfig(); });

// ── Banner Position Pills ──
document.querySelectorAll(".pos-pill").forEach((pill) => {
  pill.addEventListener("click", () => {
    document.querySelectorAll(".pos-pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    bannerPosition = pill.dataset.pos;
    saveConfig();
  });
});

// ── Collapsible Sections ──
document.querySelectorAll(".collapsible-header").forEach((header) => {
  header.addEventListener("click", () => {
    const section = header.closest(".collapsible-section");
    section.classList.toggle("collapsed");
    const states = {};
    document.querySelectorAll(".collapsible-section").forEach((s) => {
      const key = s.querySelector(".collapsible-header").dataset.section;
      states[key] = s.classList.contains("collapsed");
    });
    storage.set({ collapsedSections: states });
  });
});

storage.get("collapsedSections", (result) => {
  const states = result.collapsedSections || {};
  Object.entries(states).forEach(([key, collapsed]) => {
    if (collapsed) {
      const header = document.querySelector(`.collapsible-header[data-section="${key}"]`);
      if (header) header.closest(".collapsible-section").classList.add("collapsed");
    }
  });
});

// ══════════════════════════════════════════════════════════
// Multi-Logo System
// ══════════════════════════════════════════════════════════

function renderLogoCards() {
  logosList.innerHTML = "";
  bannerLogos.forEach((logo, index) => {
    const card = document.createElement("div");
    card.className = "logo-card";
    card.innerHTML = `
      <div class="logo-card-header">
        <div class="logo-card-thumb-wrap"></div>
        <div class="logo-card-controls">
          <div class="logo-card-row"><label>Pos</label><input type="range" min="0" max="100" value="${Math.round(logo.position * 100)}" data-index="${index}" data-field="position"></div>
          <div class="logo-card-row"><label>Size</label><input type="range" min="10" max="100" value="${Math.round(logo.size * 100)}" data-index="${index}" data-field="size"></div>
        </div>
        <button class="logo-remove" data-index="${index}">&times;</button>
      </div>
    `;
    const img = document.createElement("img");
    img.className = "logo-card-thumb";
    img.alt = `Logo ${index + 1}`;
    img.src = logo.dataUrl;
    card.querySelector(".logo-card-thumb-wrap").appendChild(img);
    logosList.appendChild(card);
  });

  logosList.querySelectorAll("input[type=range]").forEach((slider) => {
    slider.addEventListener("input", () => {
      const idx = parseInt(slider.dataset.index, 10);
      bannerLogos[idx][slider.dataset.field] = parseInt(slider.value, 10) / 100;
      debouncedSaveConfig();
    });
  });

  logosList.querySelectorAll(".logo-remove").forEach((btn) => {
    btn.addEventListener("click", () => {
      bannerLogos.splice(parseInt(btn.dataset.index, 10), 1);
      renderLogoCards();
      saveConfig();
    });
  });
}

addLogoBtn.addEventListener("click", () => { logoFileInput.click(); });
logoFileInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const count = bannerLogos.length + 1;
    bannerLogos.push({ dataUrl: reader.result, position: count === 1 ? 0.5 : bannerLogos.length / count, size: 0.5 });
    renderLogoCards();
    saveConfig();
  };
  reader.readAsDataURL(file);
  logoFileInput.value = "";
});

// ══════════════════════════════════════════════════════════
// Presets System
// ══════════════════════════════════════════════════════════

const JOTTO_LOGO_DATA_URL = `data:image/svg+xml,${encodeURIComponent('<svg width="174" height="50" viewBox="0 0 174 50" fill="none" xmlns="http://www.w3.org/2000/svg"><g clip-path="url(#clip0_1859_11020)"><path d="M61.1953 9.90083C71.4435 9.90101 81.9177 16.7817 81.918 29.8745C81.918 42.9675 71.3704 49.8489 61.1953 49.8491C51.0201 49.8491 40.3945 42.9677 40.3945 29.8745C40.3948 16.7816 50.947 9.90083 61.1953 9.90083Z" fill="url(#paint0_linear_1859_11020)"/></g><defs><linearGradient id="paint0_linear_1859_11020" x1="62.335" y1="2.13061" x2="62.3355" y2="63.7321" gradientUnits="userSpaceOnUse"><stop offset="0.0987654" stop-color="#3A9CFF"/><stop offset="0.906445" stop-color="#00E6FF"/></linearGradient><clipPath id="clip0_1859_11020"><rect width="174" height="50" fill="white"/></clipPath></defs></svg>')}`;

const DEFAULT_PRESETS = [
  { name: "Google Meet", isDefault: true, config: { url: "https://jotto.me", visible: false, mode: "banner", bannerText: "", bannerOpacity: 0.85, bannerPosition: "bottom", bannerSize: 0.20, bannerColor: "#1e3750", qrPosition: 0.75, qrSize: 100, textPosition: 0.55, textSize: 100, logos: [{ dataUrl: JOTTO_LOGO_DATA_URL, position: 0.92, size: 0.45 }] } },
  { name: "Microsoft Teams", isDefault: true, config: { url: "https://jotto.me", visible: false, mode: "banner", bannerText: "", bannerOpacity: 0.85, bannerPosition: "bottom", bannerSize: 0.20, bannerColor: "#1e3750", qrPosition: 0.75, qrSize: 100, textPosition: 0.55, textSize: 100, logos: [{ dataUrl: JOTTO_LOGO_DATA_URL, position: 0.92, size: 0.45 }] } },
  { name: "Zoom", isDefault: true, config: { url: "https://jotto.me", visible: false, mode: "banner", bannerText: "", bannerOpacity: 0.85, bannerPosition: "bottom", bannerSize: 0.20, bannerColor: "#1e3750", qrPosition: 0.75, qrSize: 100, textPosition: 0.55, textSize: 100, logos: [{ dataUrl: JOTTO_LOGO_DATA_URL, position: 0.92, size: 0.45 }] } },
];

function loadPresets() {
  storage.get("presets", (result) => { savedPresets = result.presets || []; renderPresets(); });
}

function renderPresets() {
  presetsList.innerHTML = "";
  const all = [...DEFAULT_PRESETS, ...savedPresets];
  if (!all.length) { presetsList.innerHTML = '<p class="hint" style="text-align:center;padding:8px">No saved presets</p>'; return; }

  all.forEach((preset, index) => {
    const isDefault = index < DEFAULT_PRESETS.length;
    const userIndex = index - DEFAULT_PRESETS.length;
    const card = document.createElement("div");
    card.className = "preset-card" + (isDefault ? " preset-default" : "");
    card.innerHTML = `
      <span class="preset-name">${escapeHtml(preset.name)}</span>
      <div class="preset-actions">
        <button class="btn primary preset-load-btn" data-index="${index}" style="padding:4px 10px;font-size:11px">Load</button>
        ${isDefault ? '<span class="preset-lock" title="Built-in preset">&#128274;</span>' : `<button class="logo-remove preset-delete-btn" data-index="${userIndex}">&times;</button>`}
      </div>
    `;
    presetsList.appendChild(card);
  });

  const allForLoad = [...DEFAULT_PRESETS, ...savedPresets];
  presetsList.querySelectorAll(".preset-load-btn").forEach((btn) => {
    btn.addEventListener("click", () => applyPreset(allForLoad[parseInt(btn.dataset.index, 10)].config));
  });

  presetsList.querySelectorAll(".preset-delete-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.confirm) {
        savedPresets.splice(parseInt(btn.dataset.index, 10), 1);
        storage.set({ presets: savedPresets });
        renderPresets();
      } else {
        btn.dataset.confirm = "1"; btn.textContent = "?"; btn.style.color = "#e74c5e";
        setTimeout(() => { if (btn.dataset.confirm) { delete btn.dataset.confirm; btn.textContent = "\u00d7"; btn.style.color = ""; } }, 2000);
      }
    });
  });
}

function applyPreset(config) {
  urlInput.value = config.url || "https://jotto.me";
  bannerTextInput.value = config.bannerText || "";
  bannerOpacityInput.value = Math.round((config.bannerOpacity ?? 0.85) * 100);
  bannerSizeInput.value = Math.round((config.bannerSize ?? 0.20) * 100);
  bannerColorInput.value = config.bannerColor || "#1e3750";
  bannerColorLabel.textContent = bannerColorInput.value;
  qrPositionInput.value = Math.round((config.qrPosition ?? 0.05) * 100);
  qrSizeInput.value = config.qrSize ?? 100;
  textPositionInput.value = Math.round((config.textPosition ?? 0.50) * 100);
  textSizeInput.value = config.textSize ?? 100;
  bannerPosition = config.bannerPosition || "bottom";
  document.querySelectorAll(".pos-pill").forEach((p) => p.classList.toggle("active", p.dataset.pos === bannerPosition));
  bannerLogos = (config.logos || []).map((l) => ({ ...l }));
  renderLogoCards();
  renderPreview();
  saveConfig();
}

function showPresetSaveUI() { savePresetBtn.style.display = "none"; presetNameInput.style.display = ""; confirmSavePresetBtn.style.display = ""; cancelSavePresetBtn.style.display = ""; presetNameInput.value = ""; presetNameInput.focus(); }
function hidePresetSaveUI() { savePresetBtn.style.display = ""; presetNameInput.style.display = "none"; confirmSavePresetBtn.style.display = "none"; cancelSavePresetBtn.style.display = "none"; }

savePresetBtn.addEventListener("click", showPresetSaveUI);
cancelSavePresetBtn.addEventListener("click", hidePresetSaveUI);
confirmSavePresetBtn.addEventListener("click", () => {
  const name = presetNameInput.value.trim();
  if (!name) { presetNameInput.focus(); return; }
  savedPresets.push({ name, config: getConfig() });
  storage.set({ presets: savedPresets });
  hidePresetSaveUI();
  renderPresets();
});
presetNameInput.addEventListener("keydown", (e) => { if (e.key === "Enter") confirmSavePresetBtn.click(); if (e.key === "Escape") hidePresetSaveUI(); });

// ══════════════════════════════════════════════════════════
// Name Overlap Warning
// ══════════════════════════════════════════════════════════

function checkNameOverlap() {
  const warning = document.getElementById("overlap-warning");
  if (!warning) return;
  const config = getConfig();
  if (!config.visible) { warning.style.display = "none"; return; }
  let overlaps = false;
  if (config.bannerPosition === "bottom") {
    if ((config.qrPosition || 0.05) * 100 < 40) overlaps = true;
    if (config.bannerText && (config.textPosition ?? 0.50) * 100 < 40) overlaps = true;
    for (const logo of (config.logos || [])) { if ((logo.position || 0.5) * 100 < 40) { overlaps = true; break; } }
  }
  warning.style.display = overlaps ? "flex" : "none";
}

// ══════════════════════════════════════════════════════════
// Layout Preview
// ══════════════════════════════════════════════════════════

function renderPreview() {
  if (!layoutPreview || !layoutBanner) return;
  const config = getConfig();
  const previewH = layoutPreview.offsetHeight;
  const previewW = layoutPreview.offsetWidth;
  if (!previewH || !previewW) return;

  const bannerH = Math.round(previewH * (config.bannerSize || 0.20));
  const alpha = config.bannerOpacity ?? 0.85;
  layoutBanner.style.height = bannerH + "px";
  layoutBanner.style.background = config.bannerColor || "#1e3750";
  layoutBanner.style.opacity = alpha;
  if (config.bannerPosition === "top") { layoutBanner.style.top = "0"; layoutBanner.style.bottom = ""; }
  else { layoutBanner.style.top = ""; layoutBanner.style.bottom = "0"; }

  const refH = previewH * 0.20;
  const innerRef = refH * 0.84;

  const qrScale = (config.qrSize ?? 100) / 100;
  const qrSz = Math.max(4, Math.round(innerRef * qrScale));
  const qrPos = config.qrPosition ?? 0.05;
  const qrX = Math.round(qrPos * (previewW - qrSz));
  const qrY = Math.round((bannerH - qrSz) / 2);
  layoutQr.style.width = qrSz + "px"; layoutQr.style.height = qrSz + "px"; layoutQr.style.left = qrX + "px"; layoutQr.style.top = qrY + "px";

  const textScale = (config.textSize ?? 100) / 100;
  const fontSize = Math.max(6, Math.round(innerRef * 0.4 * textScale));
  const textPos = config.textPosition ?? 0.50;
  layoutText.textContent = config.bannerText || "Banner Text";
  layoutText.style.fontSize = fontSize + "px"; layoutText.style.lineHeight = bannerH + "px"; layoutText.style.top = "0"; layoutText.style.height = bannerH + "px";
  layoutText.style.left = Math.round(textPos * previewW) + "px"; layoutText.style.transform = "translateX(-50%)"; layoutText.style.maxWidth = (previewW * 0.6) + "px";

  layoutLogos.innerHTML = "";
  (config.logos || []).forEach((logo) => {
    const dot = document.createElement("div");
    dot.className = "layout-logo-dot";
    const logoSz = Math.max(4, Math.round(innerRef * (logo.size || 0.5)));
    dot.style.width = logoSz + "px"; dot.style.height = logoSz + "px";
    dot.style.left = Math.round((logo.position || 0.5) * (previewW - logoSz)) + "px";
    dot.style.top = Math.round((bannerH - logoSz) / 2) + "px";
    layoutLogos.appendChild(dot);
  });
}

// ══════════════════════════════════════════════════════════
// Responses Tab
// ══════════════════════════════════════════════════════════

function startResponsePolling() { stopResponsePolling(); pollResponses(); responsePollTimer = setInterval(pollResponses, 3000); }
function stopResponsePolling() { if (responsePollTimer) { clearInterval(responsePollTimer); responsePollTimer = null; } }

async function pollResponses() {
  if (!webhookConfig.url || !webhookConfig.token) return;
  try {
    const responses = await fetchResponses(webhookConfig.url.replace(/\/+$/, ""), webhookConfig.token, lastResponseId);
    storage.get("webhookResponses", (result) => {
      const existing = result.webhookResponses || [];
      const existingIds = new Set(existing.map((r) => r.id));
      const newOnes = responses.filter((r) => !existingIds.has(r.id));
      if (newOnes.length > 0) {
        const all = [...newOnes, ...existing].slice(0, 50);
        storage.set({ webhookResponses: all });
        const activeTab = document.querySelector(".tab.active")?.dataset.tab;
        if (activeTab !== "responses") { responseCount += newOnes.length; responseBadge.textContent = responseCount; responseBadge.style.display = ""; }
      }
      const allResp = newOnes.length > 0 ? [...newOnes, ...existing].slice(0, 50) : existing;
      renderResponses(allResp);
      if (allResp.length > 0) lastResponseId = Math.max(...allResp.map((r) => r.id));
    });
  } catch (err) { console.error("[Jotto] Poll error:", err); }
}

function timeAgo(d) { if (!d) return ""; const s = Math.floor((Date.now() - new Date(d).getTime()) / 1000); if (s < 60) return "just now"; const m = Math.floor(s / 60); if (m < 60) return `${m}m ago`; const h = Math.floor(m / 60); if (h < 24) return `${h}h ago`; return `${Math.floor(h / 24)}d ago`; }

function renderResponses(responses) {
  responsesList.querySelectorAll(".response-card").forEach((el) => el.remove());
  if (!responses.length) { responsesEmptyState.style.display = ""; return; }
  responsesEmptyState.style.display = "none";
  responses.forEach((r) => {
    const el = document.createElement("div");
    el.className = "response-card";
    const ct = r.content_type || "text";
    const preview = (r.content || r.transcript || "").slice(0, 200);
    el.innerHTML = `
      <div class="response-meta"><span class="response-survey">${escapeHtml(r.survey_name || "Survey")}</span><span class="response-time">${timeAgo(r.created_at)}</span></div>
      <div class="response-respondent">${escapeHtml(r.respondent_name || "Anonymous")}</div>
      <span class="response-type-badge ${ct}">${ct}</span>
      <div class="response-content">${escapeHtml(preview)}</div>
      <div class="response-actions"><button class="btn hide-btn add-to-queue-btn" data-id="${r.id}">Add to Queue</button></div>
    `;
    responsesList.insertBefore(el, responsesEmptyState);
  });
  responsesList.querySelectorAll(".add-to-queue-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = parseInt(btn.dataset.id, 10);
      const resp = responses.find((r) => r.id === id);
      if (!resp) return;
      const ct = resp.content_type || "text";
      if (ct === "audio" && resp.media_url) { await VideoQueue.addAudio(`audio-${id}`, { title: resp.survey_name || "Audio", content: resp.content || resp.transcript || "", respondent: resp.respondent_name || "Anonymous", survey: resp.survey_name || "Survey", prompt: resp.prompt_text || "", mediaUrl: resp.media_url }); }
      else { await VideoQueue.addText(`text-${id}`, { title: resp.survey_name || "Response", content: resp.content || resp.transcript || "", respondent: resp.respondent_name || "Anonymous", survey: resp.survey_name || "Survey", prompt: resp.prompt_text || "", contentType: ct }); }
      btn.textContent = "Added!"; btn.disabled = true; setTimeout(() => { btn.textContent = "Add to Queue"; btn.disabled = false; }, 1500);
      loadQueue();
    });
  });
}

connectWebhookBtn.addEventListener("click", async () => {
  if (webhookConfig.connected) { webhookConfig.connected = false; stopResponsePolling(); connectWebhookBtn.textContent = "Connect"; webhookUrlInput.disabled = false; webhookTokenInput.disabled = false; storage.set({ webhookConfig }); return; }
  const url = webhookUrlInput.value.trim();
  const token = webhookTokenInput.value.trim();
  if (!url || !token) return;
  connectWebhookBtn.disabled = true; connectWebhookBtn.textContent = "Connecting...";
  try {
    const responses = await fetchResponses(url.replace(/\/+$/, ""), token);
    webhookConfig = { url, token, connected: true };
    storage.set({ webhookConfig });
    connectWebhookBtn.textContent = "Disconnect"; connectWebhookBtn.classList.add("active");
    webhookUrlInput.disabled = true; webhookTokenInput.disabled = true;
    if (responses.length > 0) { storage.set({ webhookResponses: responses.slice(0, 50) }); renderResponses(responses); lastResponseId = Math.max(...responses.map((r) => r.id)); }
    startResponsePolling();
  } catch (err) { responsesEmptyState.querySelector("p").textContent = `Connection failed: ${err.message}`; }
  finally { connectWebhookBtn.disabled = false; if (!webhookConfig.connected) connectWebhookBtn.textContent = "Connect"; }
});

// ══════════════════════════════════════════════════════════
// Queue Management
// ══════════════════════════════════════════════════════════

async function loadQueue() {
  const queue = await VideoQueue.getQueue();
  const playback = await VideoQueue.getPlayback();
  renderQueue(queue, playback);
}

function renderQueue(queue, playback) {
  queueList.querySelectorAll(".queue-item").forEach((el) => el.remove());
  if (playback.active) { startQueueBtn.textContent = "End Queue"; startQueueBtn.style.background = "#e74c5e"; }
  else { startQueueBtn.textContent = "Start Queue"; startQueueBtn.style.background = ""; }
  if (!queue.length) { queueEmptyState.style.display = ""; mediaControls.style.display = "none"; startQueueBtn.style.display = "none"; return; }
  startQueueBtn.style.display = ""; queueEmptyState.style.display = "none"; mediaControls.style.display = "flex";
  playPauseBtn.disabled = !playback.active;
  if (playback.playing) { playIcon.style.display = "none"; pauseIcon.style.display = ""; } else { playIcon.style.display = ""; pauseIcon.style.display = "none"; }

  queue.forEach((item, index) => {
    const el = document.createElement("div");
    el.className = "queue-item response-card";
    const isCurrent = playback.active && playback.queueIndex === index;
    if (isCurrent) el.classList.add("on-screen");
    const isText = item.type === "text"; const isAudio = item.type === "audio";
    const thumbHtml = isAudio ? '<div class="video-thumb-placeholder">&#9835;</div>' : isText ? '<div class="video-thumb-placeholder">T</div>' : '<div class="video-thumb-placeholder">V</div>';
    const status = isCurrent ? (playback.playing ? ' <span class="now-playing">Playing</span>' : ' <span class="now-playing" style="background:#00E5FF;color:#112F4D">Active</span>') : "";
    el.innerHTML = `
      <div style="display:flex;gap:10px;align-items:center">
        <span class="queue-number">${index + 1}</span>
        <div class="video-thumb-wrap">${thumbHtml}</div>
        <div style="flex:1;min-width:0"><div class="response-survey" style="margin-bottom:2px">${escapeHtml(item.title)}${status}</div></div>
      </div>
      <div class="response-actions" style="margin-top:6px">
        <button class="btn hide-btn queue-remove-btn" data-id="${item.videoId}" style="flex:1;padding:4px 8px;font-size:11px">Remove</button>
      </div>
    `;
    queueList.insertBefore(el, queueEmptyState);
  });

  queueList.querySelectorAll(".queue-remove-btn").forEach((btn) => {
    btn.onclick = async () => { await VideoQueue.remove(btn.dataset.id); if (pairCode) deleteFromQueue(pairCode, btn.dataset.id).catch(() => {}); loadQueue(); };
  });
}

async function syncPlaybackToRelay() { if (!pairCode) return; const pb = await VideoQueue.getPlayback(); syncPlayback(pairCode, pb).catch(() => {}); }

startQueueBtn.addEventListener("click", async () => { const pb = await VideoQueue.getPlayback(); if (pb.active) await VideoQueue.stopPlayback(); else await VideoQueue.startPlayback(); syncPlaybackToRelay(); loadQueue(); });
playPauseBtn.addEventListener("click", async () => { const pb = await VideoQueue.getPlayback(); if (!pb.active) return; await VideoQueue.setPlayback({ ...pb, playing: !pb.playing }); syncPlaybackToRelay(); loadQueue(); });
skipNextBtn.addEventListener("click", async () => { await VideoQueue.advancePlayback(); syncPlaybackToRelay(); loadQueue(); });
skipBackBtn.addEventListener("click", async () => { await VideoQueue.skipBack(); syncPlaybackToRelay(); loadQueue(); });
stopBtn.addEventListener("click", async () => { await VideoQueue.stopPlayback(); syncPlaybackToRelay(); loadQueue(); });

storage.onChanged.addListener((changes) => { if (changes.videoQueue || changes.videoPlayback) loadQueue(); });

// ══════════════════════════════════════════════════════════
// Video Overlay Config (position, size)
// ══════════════════════════════════════════════════════════

function updateVideoPosHandle() { videoPosHandle.style.left = `${videoPosX}%`; videoPosHandle.style.top = `${videoPosY}%`; }

let videoDragging = false;
videoPosArea.addEventListener("mousedown", (e) => { e.preventDefault(); videoDragging = true; setVideoPosFromEvent(e); });
document.addEventListener("mousemove", (e) => { if (!videoDragging) return; e.preventDefault(); setVideoPosFromEvent(e); });
document.addEventListener("mouseup", () => { videoDragging = false; });

function setVideoPosFromEvent(e) {
  const rect = videoPosArea.getBoundingClientRect();
  videoPosX = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)) * 10) / 10;
  videoPosY = Math.round(Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)) * 10) / 10;
  updateVideoPosHandle();
  storage.set({ videoOverlayConfig: { posX: videoPosX, posY: videoPosY, size: parseInt(videoSizeInput.value, 10), opacity: 1 } });
}
videoSizeInput.addEventListener("input", () => { storage.set({ videoOverlayConfig: { posX: videoPosX, posY: videoPosY, size: parseInt(videoSizeInput.value, 10), opacity: 1 } }); });

// ══════════════════════════════════════════════════════════
// Remote Pairing
// ══════════════════════════════════════════════════════════

function showPairError(msg) { pairError.textContent = msg; pairError.style.display = ""; setTimeout(() => { pairError.style.display = "none"; }, 4000); }
function setPairUI(connected) {
  pairDisconnected.style.display = connected ? "none" : "";
  pairConnected.style.display = connected ? "" : "none";
  if (connected) pairCodeDisplay.textContent = pairCode;
}

pairJoinBtn.addEventListener("click", async () => {
  const code = pairCodeInput.value.trim().toUpperCase();
  if (!code) { showPairError("Enter a pairing code"); return; }
  pairJoinBtn.disabled = true; pairJoinBtn.textContent = "Joining...";
  try {
    const data = await joinRoom(code);
    pairCode = code; connectSource = "queue";
    storage.set({ pairCode: code, connectSource: "queue" });
    setPairUI(true);
    startPairPolling();
    if (data.queue && data.queue.length) await syncRemoteQueue(data.queue);
  } catch (err) { showPairError(err.message); }
  finally { pairJoinBtn.disabled = false; pairJoinBtn.textContent = "Join"; }
});

pairLeaveBtn.addEventListener("click", async () => {
  if (!pairCode) return;
  stopPairPolling();
  await leaveRoom(pairCode);
  pairCode = null; connectSource = null;
  storage.remove(["pairCode", "connectSource"]);
  setPairUI(false);
});

function startPairPolling() { stopPairPolling(); pairPollTimer = setInterval(pollRemoteQueue, 2000); }
function stopPairPolling() { if (pairPollTimer) { clearInterval(pairPollTimer); pairPollTimer = null; } }

async function pollRemoteQueue() {
  if (!pairCode) return;
  try {
    const remoteQueue = await getRemoteQueue(pairCode);
    await syncRemoteQueue(remoteQueue);
    const remotePb = await getRemotePlayback(pairCode);
    const localPb = await VideoQueue.getPlayback();
    if (remotePb.active !== localPb.active || remotePb.queueIndex !== localPb.queueIndex) { await VideoQueue.setPlayback(remotePb); loadQueue(); }
  } catch {}
}

async function syncRemoteQueue(remoteQueue) {
  const localQueue = await VideoQueue.getQueue();
  const localIds = new Set(localQueue.map((i) => i.videoId));
  const remoteIds = new Set(remoteQueue.map((i) => i.videoId));
  for (const item of localQueue) { if (!remoteIds.has(item.videoId)) await VideoQueue.remove(item.videoId); }
  for (const item of remoteQueue) {
    if (localIds.has(item.videoId)) continue;
    if (item.type === "text" || item.type === "audio") {
      if (item.type === "audio") await VideoQueue.addAudio(item.videoId, { title: item.title, content: item.textContent || "", respondent: item.respondent || "", survey: item.survey || "", prompt: item.prompt || "", mediaUrl: item.mediaUrl || "" });
      else await VideoQueue.addText(item.videoId, { title: item.title, content: item.textContent || "", respondent: item.respondent || "", survey: item.survey || "", prompt: item.prompt || "", contentType: item.contentType || "text" });
    } else {
      await VideoQueue.add(item.videoId, item.editConfig, item.title, item.thumbnail);
    }
  }
  loadQueue();
}

// ══════════════════════════════════════════════════════════
// Connect Tab (Mobile Remote)
// ══════════════════════════════════════════════════════════

async function generateConnectCode() {
  try {
    const data = await createRoom();
    pairCode = data.code; connectSource = "connect";
    storage.set({ pairCode: data.code, connectSource: "connect" });
    connectQrWrap.style.display = "";
    connectCodeDisplay.style.display = "";
    connectCodeDisplay.textContent = data.code;
    QRCode.toCanvas(connectQrCanvas, `https://jotto.me/remote?code=${data.code}`, { width: 180, margin: 1, color: { dark: "#1a1a2e", light: "#ffffff" } });
    startPairPolling();
  } catch (err) { console.error("[Jotto] Failed to generate code:", err); }
}

function updateConnectUI(connected) {
  connectDisconnected.style.display = connected ? "none" : "";
  connectConnected.style.display = connected ? "" : "none";
  if (connected) connectCodePaired.textContent = pairCode;
}

connectGenerateBtn.addEventListener("click", generateConnectCode);
connectDisconnectBtn.addEventListener("click", async () => {
  if (pairCode) { stopPairPolling(); await leaveRoom(pairCode); }
  pairCode = null; connectSource = null; mobileConnected = false;
  storage.remove(["pairCode", "connectSource"]);
  updateConnectUI(false);
  setPairUI(false);
});

// ══════════════════════════════════════════════════════════
// Init — restore saved state
// ══════════════════════════════════════════════════════════

storage.get(["qrConfig", "videoOverlayConfig", "pairCode", "connectSource", "webhookConfig", "webhookResponses"], (result) => {
  if (result.qrConfig) {
    const c = result.qrConfig;
    urlInput.value = c.url || "https://jotto.me";
    qrVisible = c.visible || false;
    toggleBtn.textContent = qrVisible ? "Hide Overlay" : "Show Overlay";
    toggleBtn.classList.toggle("active", qrVisible);
    if (c.bannerText) bannerTextInput.value = c.bannerText;
    if (c.bannerOpacity !== undefined) bannerOpacityInput.value = Math.round(c.bannerOpacity * 100);
    if (c.bannerPosition === "top" || c.bannerPosition === "bottom") {
      bannerPosition = c.bannerPosition;
      document.querySelectorAll(".pos-pill").forEach((p) => p.classList.toggle("active", p.dataset.pos === bannerPosition));
    }
    if (c.bannerSize !== undefined) bannerSizeInput.value = Math.round(c.bannerSize * 100);
    if (c.bannerColor) { bannerColorInput.value = c.bannerColor; bannerColorLabel.textContent = c.bannerColor; }
    if (c.textPosition !== undefined) textPositionInput.value = Math.round(c.textPosition * 100);
    if (c.qrSize !== undefined) qrSizeInput.value = c.qrSize;
    if (c.textSize !== undefined) textSizeInput.value = c.textSize;
    if (c.logos && Array.isArray(c.logos)) bannerLogos = c.logos;
    renderLogoCards();
    if (c.qrPosition !== undefined) qrPositionInput.value = Math.round(c.qrPosition * 100);
    checkNameOverlap();
  }
  if (result.videoOverlayConfig) {
    videoPosX = result.videoOverlayConfig.posX ?? 15;
    videoPosY = result.videoOverlayConfig.posY ?? 80;
    videoSizeInput.value = result.videoOverlayConfig.size || 25;
  }
  updateVideoPosHandle();
  renderPreview();
  updateStatus();
  loadPresets();

  if (result.pairCode) {
    pairCode = result.pairCode; connectSource = result.connectSource || "queue";
    if (connectSource === "queue") setPairUI(true);
    startPairPolling();
  }
  if (result.webhookConfig && result.webhookConfig.connected) {
    webhookConfig = result.webhookConfig;
    webhookUrlInput.value = webhookConfig.url;
    webhookTokenInput.value = webhookConfig.token;
    webhookUrlInput.disabled = true; webhookTokenInput.disabled = true;
    connectWebhookBtn.textContent = "Disconnect"; connectWebhookBtn.classList.add("active");
    startResponsePolling();
  }
  if (result.webhookResponses) renderResponses(result.webhookResponses);
  loadQueue();
});

// Start Zoom SDK init
initZoomSdk();
