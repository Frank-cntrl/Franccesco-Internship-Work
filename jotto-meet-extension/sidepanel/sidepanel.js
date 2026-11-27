// ══════════════════════════════════════════════════════════
// Side Panel UI — tabs, QR config, queue, and connect management
// Writes config to chrome.storage.local
// ══════════════════════════════════════════════════════════

// ── Throttle helpers — smooth slider updates ──
function debounce(fn, ms) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), ms);
  };
}
function rafThrottle(fn) {
  let pending = false;
  return function (...args) {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      fn.apply(this, args);
      pending = false;
    });
  };
}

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

// ── Preset Elements ──
const presetsList = document.getElementById("presets-list");
const savePresetBtn = document.getElementById("save-preset-btn");
const presetNameInput = document.getElementById("preset-name-input");
const confirmSavePresetBtn = document.getElementById("confirm-save-preset-btn");
const cancelSavePresetBtn = document.getElementById("cancel-save-preset-btn");

// ── Responses Elements ──
const webhookUrlInput = document.getElementById("webhook-url");
const webhookTokenInput = document.getElementById("webhook-token");
const connectWebhookBtn = document.getElementById("connect-webhook-btn");
const responsesList = document.getElementById("responses-list");
const responsesEmptyState = document.getElementById("responses-empty-state");
const responseBadge = document.getElementById("response-badge");

// ── Queue Elements ──
const queueList = document.getElementById("queue-list");
const queueEmptyState = document.getElementById("queue-empty-state");
const videoBadge = document.getElementById("video-badge");

// ── Media Control Elements ──
const mediaControls = document.getElementById("media-controls");
const playPauseBtn = document.getElementById("play-pause-btn");
const playIcon = document.getElementById("play-icon");
const pauseIcon = document.getElementById("pause-icon");
const skipBackBtn = document.getElementById("skip-back-btn");
const skipNextBtn = document.getElementById("skip-next-btn");
const stopBtn = document.getElementById("stop-btn");

// ── Pairing Elements ──
const pairCodeInput = document.getElementById("pair-code-input");
const pairJoinBtn = document.getElementById("pair-join-btn");
const pairError = document.getElementById("pair-error");
const pairDisconnected = document.getElementById("pair-disconnected");
const pairConnected = document.getElementById("pair-connected");
const pairCodeDisplay = document.getElementById("pair-code-display");
const pairLeaveBtn = document.getElementById("pair-leave-btn");

// ── Response Overlay Config Elements ──
const responseOverlaySettings = document.getElementById("response-overlay-settings");
const responsePosArea = document.getElementById("response-position-area");
const responsePosHandle = document.getElementById("response-position-handle");
const responseSizeInput = document.getElementById("response-overlay-size");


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

let videoPosX = 15;
let videoPosY = 80;

let responsePosX = 50;
let responsePosY = 50;

let qrVisible = false;

// ══════════════════════════════════════════════════════════
// Tab Switching
// ══════════════════════════════════════════════════════════

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach((c) => c.classList.remove("active"));
    tab.classList.add("active");
    document.getElementById(`tab-${tab.dataset.tab}`).classList.add("active");

    // Clear response badge when switching to Responses tab
    if (tab.dataset.tab === "responses") {
      responseCount = 0;
      responseBadge.style.display = "none";
    }

    // Auto-generate QR code when Connect tab is opened and no code exists yet
    if (tab.dataset.tab === "connect" && !pairCode && !mobileConnected) {
      generateConnectCode();
    }
  });
});

// ══════════════════════════════════════════════════════════
// QR Code Tab
// ══════════════════════════════════════════════════════════

// ── Banner State ──
let bannerLogos = []; // [{ dataUrl, position, size }, ...]
let savedPresets = []; // [{ name, config }, ...]

// ── Banner Elements ──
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
const startQueueBtn = document.getElementById("start-queue-btn");

let bannerPosition = "bottom"; // "bottom" | "top"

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
  chrome.storage.local.set({ qrConfig: config });
  saveLinkToHistory(config.url);
  checkNameOverlap();
  renderPreview();
}
const debouncedSaveConfig = rafThrottle(saveConfig);

function renderPreview() {
  if (!layoutPreview || !layoutBanner) return;

  const config = getConfig();
  const previewH = layoutPreview.offsetHeight;
  const previewW = layoutPreview.offsetWidth;
  if (!previewH || !previewW) return;

  // Banner bar
  const bannerSizePct = (config.bannerSize || 0.20) * 100;
  const bannerH = Math.round(previewH * (config.bannerSize || 0.20));
  const alpha = config.bannerOpacity ?? 0.85;
  const hex = config.bannerColor || "#1e3750";

  layoutBanner.style.height = bannerH + "px";
  layoutBanner.style.background = hex;
  layoutBanner.style.opacity = alpha;

  if (config.bannerPosition === "top") {
    layoutBanner.style.top = "0";
    layoutBanner.style.bottom = "";
  } else {
    layoutBanner.style.top = "";
    layoutBanner.style.bottom = "0";
  }

  // Fixed reference height for assets — don't scale with banner size
  // Use 20% of preview height as the baseline (default banner size)
  const refH = previewH * 0.20;
  const innerRef = refH * 0.84;

  // QR code square inside the banner
  const qrScale = (config.qrSize ?? 100) / 100;
  const qrSz = Math.max(4, Math.round(innerRef * qrScale));
  const qrPos = config.qrPosition ?? 0.05;
  const qrX = Math.round(qrPos * (previewW - qrSz));
  const qrY = Math.round((bannerH - qrSz) / 2);

  layoutQr.style.width = qrSz + "px";
  layoutQr.style.height = qrSz + "px";
  layoutQr.style.left = qrX + "px";
  layoutQr.style.top = qrY + "px";

  // Text inside the banner
  const textScale = (config.textSize ?? 100) / 100;
  const fontSize = Math.max(6, Math.round(innerRef * 0.4 * textScale));
  const textPos = config.textPosition ?? 0.50;
  const displayText = config.bannerText || "Banner Text";

  layoutText.textContent = displayText;
  layoutText.style.fontSize = fontSize + "px";
  layoutText.style.lineHeight = bannerH + "px";
  layoutText.style.top = "0";
  layoutText.style.height = bannerH + "px";

  // Center text at textPosition
  const textCenterX = Math.round(textPos * previewW);
  layoutText.style.left = textCenterX + "px";
  layoutText.style.transform = "translateX(-50%)";
  layoutText.style.maxWidth = (previewW * 0.6) + "px";

  // Logo dots
  layoutLogos.innerHTML = "";
  const logos = config.logos || [];
  logos.forEach((logo) => {
    const dot = document.createElement("div");
    dot.className = "layout-logo-dot";
    const logoSz = Math.max(4, Math.round(innerRef * (logo.size || 0.5)));
    const logoX = Math.round((logo.position || 0.5) * (previewW - logoSz));
    const logoY = Math.round((bannerH - logoSz) / 2);
    dot.style.width = logoSz + "px";
    dot.style.height = logoSz + "px";
    dot.style.left = logoX + "px";
    dot.style.top = logoY + "px";
    layoutLogos.appendChild(dot);
  });
}

function updateStatus() {
  if (qrVisible) {
    statusEl.className = "status active";
    statusText.textContent = "Overlay active";
  } else {
    statusEl.className = "status";
    statusText.textContent = "Ready";
  }
}

// ── Overlay Event Listeners ──

toggleBtn.addEventListener("click", () => {
  qrVisible = !qrVisible;
  toggleBtn.textContent = qrVisible ? "Hide Overlay" : "Show Overlay";
  toggleBtn.classList.toggle("active", qrVisible);
  updateStatus();
  saveConfig();
});

urlInput.addEventListener("input", () => {
  renderPreview();
  saveConfig();
});

// ── Banner Mode Event Listeners ──

bannerTextInput.addEventListener("input", () => {
  saveConfig();
});

bannerOpacityInput.addEventListener("input", () => { debouncedSaveConfig(); });
bannerSizeInput.addEventListener("input", () => { debouncedSaveConfig(); });
qrPositionInput.addEventListener("input", () => { debouncedSaveConfig(); });
qrSizeInput.addEventListener("input", () => { debouncedSaveConfig(); });
textPositionInput.addEventListener("input", () => { debouncedSaveConfig(); });
textSizeInput.addEventListener("input", () => { debouncedSaveConfig(); });
bannerColorInput.addEventListener("input", () => {
  bannerColorLabel.textContent = bannerColorInput.value;
  debouncedSaveConfig();
});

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
    // Persist collapsed state
    const states = {};
    document.querySelectorAll(".collapsible-section").forEach((s) => {
      const key = s.querySelector(".collapsible-header").dataset.section;
      states[key] = s.classList.contains("collapsed");
    });
    chrome.storage.local.set({ collapsedSections: states });
  });
});

// Restore collapsed state on load
chrome.storage.local.get("collapsedSections", (result) => {
  const states = result.collapsedSections || {};
  Object.entries(states).forEach(([key, collapsed]) => {
    if (collapsed) {
      const header = document.querySelector(`.collapsible-header[data-section="${key}"]`);
      if (header) header.closest(".collapsible-section").classList.add("collapsed");
    }
  });
});

// ── Multi-Logo System ──

function renderLogoCards() {
  logosList.innerHTML = "";
  bannerLogos.forEach((logo, index) => {
    const card = document.createElement("div");
    card.className = "logo-card";
    card.innerHTML = `
      <div class="logo-card-header">
        <div class="logo-card-thumb-wrap"></div>
        <div class="logo-card-controls">
          <div class="logo-card-row">
            <label>Pos</label>
            <input type="range" min="0" max="100" value="${Math.round(logo.position * 100)}" data-index="${index}" data-field="position">
          </div>
          <div class="logo-card-row">
            <label>Size</label>
            <input type="range" min="10" max="100" value="${Math.round(logo.size * 100)}" data-index="${index}" data-field="size">
          </div>
        </div>
        <button class="logo-remove" data-index="${index}">&times;</button>
      </div>
    `;
    // Build img element safely to avoid XSS via dataUrl
    const img = document.createElement("img");
    img.className = "logo-card-thumb";
    img.alt = `Logo ${index + 1}`;
    img.src = logo.dataUrl;
    card.querySelector(".logo-card-thumb-wrap").appendChild(img);
    logosList.appendChild(card);
  });

  // Wire slider events
  logosList.querySelectorAll("input[type=range]").forEach((slider) => {
    slider.addEventListener("input", () => {
      const idx = parseInt(slider.dataset.index, 10);
      const field = slider.dataset.field;
      bannerLogos[idx][field] = parseInt(slider.value, 10) / 100;
      debouncedSaveConfig();
    });
  });

  // Wire remove buttons
  logosList.querySelectorAll(".logo-remove").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = parseInt(btn.dataset.index, 10);
      bannerLogos.splice(idx, 1);
      renderLogoCards();
      saveConfig();
    });
  });
}

addLogoBtn.addEventListener("click", () => {
  logoFileInput.click();
});

logoFileInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    // Spread new logos evenly
    const count = bannerLogos.length + 1;
    const defaultPos = count === 1 ? 0.5 : (bannerLogos.length / count);
    bannerLogos.push({ dataUrl: reader.result, position: defaultPos, size: 0.5 });
    renderLogoCards();
    saveConfig();
  };
  reader.readAsDataURL(file);
  logoFileInput.value = "";
});

// ══════════════════════════════════════════════════════════
// Presets System
// ══════════════════════════════════════════════════════════

// Jotto logo as inline SVG data URL (same as hook.js)
const JOTTO_LOGO_DATA_URL = `data:image/svg+xml,${encodeURIComponent('<svg width="174" height="50" viewBox="0 0 174 50" fill="none" xmlns="http://www.w3.org/2000/svg"><g clip-path="url(#clip0_1859_11020)"><path d="M61.1953 9.90083C71.4435 9.90101 81.9177 16.7817 81.918 29.8745C81.918 42.9675 71.3704 49.8489 61.1953 49.8491C51.0201 49.8491 40.3945 42.9677 40.3945 29.8745C40.3948 16.7816 50.947 9.90083 61.1953 9.90083ZM153.273 9.90083C163.522 9.90083 173.997 16.7816 173.997 29.8745C173.997 42.9677 163.449 49.8491 153.273 49.8491C143.098 49.8489 132.474 42.9675 132.474 29.8745C132.474 16.7817 143.025 9.90099 153.273 9.90083ZM171.428 44.7797C172.84 44.7799 174.001 45.9194 174.001 47.3139C174.001 48.7086 172.84 49.8489 171.428 49.8491C170.015 49.8491 168.861 48.7155 168.861 47.3139C168.861 45.9124 170.009 44.7797 171.428 44.7797ZM35.4189 0.334427C36.4686 -0.702051 38.2637 0.0314767 38.2637 1.49849V30.602C38.2634 44.8313 27.6458 49.8452 18.8027 49.8452C9.95968 49.8451 2.2921 46.3668 0.0673828 36.9448C-0.127808 36.1185 0.108849 35.2476 0.71875 34.645L6.98926 28.4389C7.96914 27.4715 9.639 28.0431 9.82031 29.3999C11.0059 38.2947 17.2823 37.52 18.1299 37.52C19.0261 37.52 25.0898 37.63 25.0898 28.7485V11.6538C25.0899 10.9444 25.3728 10.2659 25.8818 9.76314L35.4189 0.334427ZM171.428 45.062C170.165 45.062 169.14 46.0674 169.14 47.3139C169.14 48.5606 170.165 49.5727 171.428 49.5727C172.69 49.5726 173.715 48.5605 173.715 47.3139C173.715 46.0674 172.69 45.0621 171.428 45.062ZM95.7305 0.52681C96.7801 -0.513053 98.5762 0.220948 98.5762 1.68794V10.5346H110.92L121.016 0.55513C122.065 -0.481295 123.86 0.251505 123.86 1.71822V9.40181C123.86 10.0319 124.377 10.5414 125.015 10.5415H134.869C136.351 10.5415 137.094 12.3115 136.048 13.3481L131.479 19.9741C131.093 20.3562 130.566 20.5736 130.016 20.5737H124.955C124.352 20.5739 123.864 21.0554 123.864 21.6508V34.2143L123.851 34.2211C123.851 35.9981 124.896 38.2191 128.564 38.2192C129.311 38.2192 130.416 38.1157 131.821 37.7231C132.271 37.5991 132.721 37.9335 132.721 38.395V46.2426C132.721 46.8453 132.429 47.4247 131.916 47.7553C129.876 49.0708 126.856 49.4663 124.3 49.4663C116.517 49.4662 110.902 45.7678 110.902 36.146V21.8715C110.902 21.1587 110.317 20.5805 109.595 20.5805H99.8799C99.1582 20.5807 98.5723 21.1588 98.5723 21.8715V34.2211C98.5723 35.998 99.6222 38.219 103.29 38.2192C104.036 38.2192 105.143 38.1157 106.548 37.7231C106.998 37.5995 107.447 37.9337 107.447 38.395V46.2426C107.447 46.8453 107.154 47.4247 106.642 47.7553C104.602 49.0708 101.581 49.4663 99.0254 49.4663C91.2426 49.4661 85.6289 45.7676 85.6289 36.146V21.562C85.6289 21.0179 85.1818 20.5766 84.6309 20.5766H82.5703C82.0196 20.5765 81.5735 20.1361 81.5732 19.5922V11.5268C81.5732 10.9828 82.0194 10.5416 82.5703 10.5415H85.625V10.521L95.7305 0.52681ZM171.644 46.0024C172.1 46.0024 172.551 46.2499 172.551 46.7973C172.551 47.3035 172.167 47.5312 171.874 47.5864L172.372 48.4887C172.4 48.5369 172.379 48.5952 172.316 48.5952H172.152C172.118 48.5949 172.076 48.567 172.052 48.5258L171.574 47.6098H170.804V48.5122C170.804 48.5672 170.782 48.6059 170.72 48.6059H170.604C170.556 48.6059 170.518 48.5638 170.518 48.5122V46.0981L170.514 46.0952C170.514 46.0471 170.549 46.0027 170.601 46.0024H171.644ZM170.8 47.3481H171.641C171.961 47.3479 172.254 47.145 172.254 46.7973C172.254 46.3877 171.933 46.2573 171.557 46.2573H170.8V47.3481ZM67.4541 23.7075C64.3332 20.6253 59.1271 20.6454 55.4727 24.2543C51.8183 27.8633 51.745 32.9535 54.918 36.0874C58.0388 39.1695 63.1932 39.0977 66.8477 35.4887C70.502 31.8797 70.5749 26.7897 67.4541 23.7075ZM159.533 23.7075C156.412 20.6254 151.206 20.6455 147.552 24.2543C143.897 27.8634 143.824 32.9535 146.997 36.0874C150.118 39.1695 155.272 39.0978 158.927 35.4887C162.581 31.8798 162.654 26.7897 159.533 23.7075Z" fill="url(#paint0_linear_1859_11020)"/></g><defs><linearGradient id="paint0_linear_1859_11020" x1="62.335" y1="2.13061" x2="62.3355" y2="63.7321" gradientUnits="userSpaceOnUse"><stop offset="0.0987654" stop-color="#3A9CFF"/><stop offset="0.906445" stop-color="#00E6FF"/></linearGradient><clipPath id="clip0_1859_11020"><rect width="174" height="50" fill="white"/></clipPath></defs></svg>')}`;

// Default presets — optimized positioning for each platform's name badge location
const DEFAULT_PRESETS = [
  {
    name: "Google Meet",
    isDefault: true,
    config: {
      url: "https://jotto.me",
      visible: false,
      mode: "banner",
      bannerText: "",
      bannerOpacity: 0.85,
      bannerPosition: "bottom",
      bannerSize: 0.20,
      bannerColor: "#1e3750",
      // Name badge bottom-left — push QR + logo right
      qrPosition: 0.75,
      qrSize: 100,
      textPosition: 0.55,
      textSize: 100,
      logos: [{ dataUrl: JOTTO_LOGO_DATA_URL, position: 0.92, size: 0.45 }],
    },
  },
  {
    name: "Microsoft Teams",
    isDefault: true,
    config: {
      url: "https://jotto.me",
      visible: false,
      mode: "banner",
      bannerText: "",
      bannerOpacity: 0.85,
      bannerPosition: "bottom",
      bannerSize: 0.20,
      bannerColor: "#1e3750",
      // Name badge bottom-left — push QR + logo right
      qrPosition: 0.75,
      qrSize: 100,
      textPosition: 0.55,
      textSize: 100,
      logos: [{ dataUrl: JOTTO_LOGO_DATA_URL, position: 0.92, size: 0.45 }],
    },
  },
  {
    name: "Zoom",
    isDefault: true,
    config: {
      url: "https://jotto.me",
      visible: false,
      mode: "banner",
      bannerText: "",
      bannerOpacity: 0.85,
      bannerPosition: "bottom",
      bannerSize: 0.20,
      bannerColor: "#1e3750",
      // Zoom: name badge bottom-center-left — push QR far right
      qrPosition: 0.75,
      qrSize: 100,
      textPosition: 0.55,
      textSize: 100,
      logos: [{ dataUrl: JOTTO_LOGO_DATA_URL, position: 0.92, size: 0.45 }],
    },
  },
];

function loadPresets() {
  chrome.storage.local.get("presets", (result) => {
    savedPresets = result.presets || [];
    renderPresets();
  });
}

function renderPresets() {
  presetsList.innerHTML = "";

  const allPresets = [...DEFAULT_PRESETS, ...savedPresets];

  if (!allPresets.length) {
    presetsList.innerHTML = '<p class="hint" style="text-align:center;padding:8px">No saved presets</p>';
    return;
  }

  allPresets.forEach((preset, index) => {
    const isDefault = index < DEFAULT_PRESETS.length;
    const userIndex = index - DEFAULT_PRESETS.length;
    const card = document.createElement("div");
    card.className = "preset-card" + (isDefault ? " preset-default" : "");
    card.innerHTML = `
      <span class="preset-name">${escapeHtml(preset.name)}</span>
      <div class="preset-actions">
        <button class="btn primary preset-load-btn" data-index="${index}" style="padding:4px 10px;font-size:11px">Load</button>
        ${isDefault
          ? '<span class="preset-lock" title="Built-in preset">&#128274;</span>'
          : `<button class="logo-remove preset-delete-btn" data-index="${userIndex}">&times;</button>`
        }
      </div>
    `;
    presetsList.appendChild(card);
  });

  // Wire load buttons
  const allPresetsForLoad = [...DEFAULT_PRESETS, ...savedPresets];
  presetsList.querySelectorAll(".preset-load-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = parseInt(btn.dataset.index, 10);
      applyPreset(allPresetsForLoad[idx].config);
    });
  });

  // Wire delete buttons — click once to confirm, click again to delete
  presetsList.querySelectorAll(".preset-delete-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.confirm) {
        const idx = parseInt(btn.dataset.index, 10);
        savedPresets.splice(idx, 1);
        chrome.storage.local.set({ presets: savedPresets });
        renderPresets();
      } else {
        btn.dataset.confirm = "1";
        btn.textContent = "?";
        btn.style.color = "#e74c5e";
        setTimeout(() => {
          // Reset if not confirmed within 2s
          if (btn.dataset.confirm) {
            delete btn.dataset.confirm;
            btn.textContent = "\u00d7";
            btn.style.color = "";
          }
        }, 2000);
      }
    });
  });
}

function applyPreset(config) {
  // Restore all banner controls from saved config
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
  document.querySelectorAll(".pos-pill").forEach((p) => {
    p.classList.toggle("active", p.dataset.pos === bannerPosition);
  });
  bannerLogos = (config.logos || []).map((l) => ({ ...l }));
  renderLogoCards();
  renderPreview();
  saveConfig();
}

function showPresetSaveUI() {
  savePresetBtn.style.display = "none";
  presetNameInput.style.display = "";
  confirmSavePresetBtn.style.display = "";
  cancelSavePresetBtn.style.display = "";
  presetNameInput.value = "";
  presetNameInput.focus();
}

function hidePresetSaveUI() {
  savePresetBtn.style.display = "";
  presetNameInput.style.display = "none";
  confirmSavePresetBtn.style.display = "none";
  cancelSavePresetBtn.style.display = "none";
}

savePresetBtn.addEventListener("click", showPresetSaveUI);
cancelSavePresetBtn.addEventListener("click", hidePresetSaveUI);

confirmSavePresetBtn.addEventListener("click", () => {
  const name = presetNameInput.value.trim();
  if (!name) { presetNameInput.focus(); return; }
  savedPresets.push({ name, config: getConfig() });
  chrome.storage.local.set({ presets: savedPresets }, () => {
    if (chrome.runtime.lastError) {
      console.warn("[Jotto] Preset save failed:", chrome.runtime.lastError.message);
      savedPresets.pop(); // rollback
      alert("Could not save preset — storage may be full. Try removing logos or old presets.");
    }
  });
  hidePresetSaveUI();
  renderPresets();
});

presetNameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") confirmSavePresetBtn.click();
  if (e.key === "Escape") hidePresetSaveUI();
});

// ══════════════════════════════════════════════════════════
// Name Overlap Warning
// ══════════════════════════════════════════════════════════

function checkNameOverlap() {
  const warning = document.getElementById("overlap-warning");
  if (!warning) return;

  const config = getConfig();
  if (!config.visible) {
    warning.style.display = "none";
    return;
  }

  // Only warn when individual assets (QR, text, logos) sit in the bottom-left
  // name region (~bottom 12%, left 40% of frame). The banner bar itself is fine.
  let overlaps = false;

  if (config.bannerPosition === "bottom") {
    // QR code position (0-1 along banner width) — warn if in left 40%
    const qrPosPct = (config.qrPosition || 0.05) * 100;
    if (qrPosPct < 40) overlaps = true;

    // Text position — warn if in left 40%
    const textPosPct = (config.textPosition ?? 0.50) * 100;
    if (config.bannerText && textPosPct < 40) overlaps = true;

    // Logo positions — warn if any in left 40%
    for (const logo of (config.logos || [])) {
      if ((logo.position || 0.5) * 100 < 40) {
        overlaps = true;
        break;
      }
    }
  }
  // Top banner never overlaps bottom name region

  warning.style.display = overlaps ? "flex" : "none";
}

// ══════════════════════════════════════════════════════════
// Full Video Status Listener
// ══════════════════════════════════════════════════════════

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.fullVideoStatus) {
    const status = changes.fullVideoStatus.newValue;
    const notice = document.getElementById("fullvideo-notice");
    if (status === "failed" && notice) {
      notice.style.display = "flex";
    } else if (notice) {
      notice.style.display = "none";
    }
  }
});

// ══════════════════════════════════════════════════════════
// Link History
// ══════════════════════════════════════════════════════════

function getLinkHistory() {
  return new Promise((resolve) => {
    chrome.storage.local.get("linkHistory", (result) => {
      resolve(result.linkHistory || []);
    });
  });
}

function saveLinkToHistory(url) {
  if (!url || url === "https://jotto.me") return;
  getLinkHistory().then((history) => {
    const existing = history.findIndex((h) => h.url === url);
    if (existing >= 0) {
      history[existing].lastUsed = Date.now();
    } else {
      history.push({ url, lastUsed: Date.now() });
    }
    // Sort by most recent, cap at 10
    history.sort((a, b) => b.lastUsed - a.lastUsed);
    history = history.slice(0, 10);
    chrome.storage.local.set({ linkHistory: history });
    renderLinkHistory(history);
  });
}

function renderLinkHistory(history) {
  if (!linkSuggestions) return;
  linkSuggestions.innerHTML = "";
  history.forEach((entry) => {
    const opt = document.createElement("option");
    opt.value = entry.url;
    opt.label = entry.label || entry.url;
    linkSuggestions.appendChild(opt);
  });
}

// When user picks from datalist
urlInput.addEventListener("change", () => {
  renderPreview();
  saveConfig();
});

// ══════════════════════════════════════════════════════════
// Responses Tab — webhook config + live response feed
// ══════════════════════════════════════════════════════════

let webhookConfig = { url: "", token: "", connected: false };
let responsePollTimer = null;
let lastResponseId = null;
let activeResponseId = null;
let responseCount = 0;

function saveWebhookConfig() {
  chrome.storage.local.set({ webhookConfig });
}

function startResponsePolling() {
  stopResponsePolling();
  fetchResponses();
  responsePollTimer = setInterval(fetchResponses, 3000);
}

function stopResponsePolling() {
  if (responsePollTimer) {
    clearInterval(responsePollTimer);
    responsePollTimer = null;
  }
}

async function fetchResponses() {
  if (!webhookConfig.url || !webhookConfig.token) return;
  try {
    const baseUrl = webhookConfig.url.replace(/\/+$/, "");
    const url = lastResponseId
      ? `${baseUrl}/api/responses/${webhookConfig.token}?since_id=${lastResponseId}`
      : `${baseUrl}/api/responses/${webhookConfig.token}`;
    const resp = await relayFetch(url);
    if (!resp.ok) {
      if (resp.status === 404) {
        console.warn("[Jotto Responses] Token not found (404)");
      }
      return;
    }
    const data = await resp.json();
    const responses = data.responses || [];

    // Store and render (even if empty on first connect — confirms connection works)
    chrome.storage.local.get("webhookResponses", (result) => {
      const existing = result.webhookResponses || [];
      const existingIds = new Set(existing.map((r) => r.id));
      const newResponses = responses.filter((r) => !existingIds.has(r.id));
      if (newResponses.length > 0) {
        const all = [...newResponses, ...existing].slice(0, 50);
        chrome.storage.local.set({ webhookResponses: all });
        // Update badge if not on responses tab
        const activeTab = document.querySelector(".tab.active")?.dataset.tab;
        if (activeTab !== "responses") {
          responseCount += newResponses.length;
          responseBadge.textContent = responseCount;
          responseBadge.style.display = "";
        }
      }
      const allResponses = newResponses.length > 0
        ? [...newResponses, ...existing].slice(0, 50)
        : existing;
      renderResponses(allResponses);
      if (allResponses.length > 0) {
        lastResponseId = Math.max(...allResponses.map((r) => r.id));
      }
    });
  } catch (err) {
    console.error("[Jotto Responses] Poll error:", err);
  }
}

function timeAgo(dateStr) {
  if (!dateStr) return "";
  const diff = Date.now() - new Date(dateStr).getTime();
  const secs = Math.floor(diff / 1000);
  if (secs < 60) return "just now";
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function renderResponses(responses) {
  responsesList.querySelectorAll(".response-card").forEach((el) => el.remove());

  if (!responses.length) {
    responsesEmptyState.style.display = "";
    return;
  }
  responsesEmptyState.style.display = "none";

  responses.forEach((r) => {
    const el = document.createElement("div");
    el.className = "response-card";
    if (r.id === activeResponseId) el.classList.add("on-screen");

    const contentType = r.content_type || "text";
    const contentPreview = (r.content || r.transcript || "").slice(0, 200);
    const promptTrunc = r.prompt_text
      ? (r.prompt_text.length > 60 ? r.prompt_text.slice(0, 60) + "..." : r.prompt_text)
      : "";

    el.innerHTML = `
      <div class="response-meta">
        <span class="response-survey">${escapeHtml(r.survey_name || "Survey")}</span>
        <span class="response-time">${timeAgo(r.created_at)}</span>
      </div>
      <div class="response-respondent">${escapeHtml(r.respondent_name || "Anonymous")}${r.respondent_email ? ` &middot; ${escapeHtml(r.respondent_email)}` : ""}</div>
      ${promptTrunc ? `<div class="response-prompt">"${escapeHtml(promptTrunc)}"</div>` : ""}
      <span class="response-type-badge ${contentType}">${contentType}</span>
      <div class="response-content">${escapeHtml(contentPreview)}${contentPreview.length >= 200 ? "..." : ""}</div>
      <div class="response-actions">
        <button class="btn show-btn ${r.id === activeResponseId ? "active" : ""}" data-id="${r.id}">
          ${r.id === activeResponseId ? "Hide from Screen" : "Show on Screen"}
        </button>
        <button class="btn hide-btn add-to-queue-btn" data-id="${r.id}">Add to Queue</button>
      </div>
    `;

    responsesList.insertBefore(el, responsesEmptyState);
  });

  // Wire "Show on Screen" buttons
  responsesList.querySelectorAll(".show-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = parseInt(btn.dataset.id, 10);
      if (activeResponseId === id) {
        // Hide
        activeResponseId = null;
        chrome.storage.local.set({
          responseOverlay: { visible: false },
        });
      } else {
        // Show this response on screen
        const resp = responses.find((r) => r.id === id);
        if (resp) {
          activeResponseId = id;
          chrome.storage.local.set({
            responseOverlay: {
              visible: true,
              respondent: resp.respondent_name || "Anonymous",
              survey: resp.survey_name || "Survey",
              prompt: resp.prompt_text || "",
              content: resp.content || resp.transcript || "",
              contentType: resp.content_type || "text",
            },
          });
        }
      }
      updateResponseOverlaySettingsVisibility();
      chrome.storage.local.get("webhookResponses", (result) => {
        renderResponses(result.webhookResponses || []);
      });
    });
  });

  // Wire "Add to Queue" buttons
  responsesList.querySelectorAll(".add-to-queue-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = parseInt(btn.dataset.id, 10);
      const resp = responses.find((r) => r.id === id);
      if (!resp) return;
      const ct = resp.content_type || "text";
      if (ct === "audio" && resp.media_url) {
        await VideoQueue.addAudio(`audio-response-${id}`, {
          title: resp.survey_name || "Audio Response",
          content: resp.content || resp.transcript || "",
          respondent: resp.respondent_name || "Anonymous",
          survey: resp.survey_name || "Survey",
          prompt: resp.prompt_text || "",
          mediaUrl: resp.media_url,
        });
      } else {
        await VideoQueue.addText(`text-response-${id}`, {
          title: resp.survey_name || "Response",
          content: resp.content || resp.transcript || "",
          respondent: resp.respondent_name || "Anonymous",
          survey: resp.survey_name || "Survey",
          prompt: resp.prompt_text || "",
          contentType: ct,
        });
      }
      btn.textContent = "Added!";
      btn.disabled = true;
      setTimeout(() => { btn.textContent = "Add to Queue"; btn.disabled = false; }, 1500);
      loadQueue();
    });
  });
}

connectWebhookBtn.addEventListener("click", async () => {
  if (webhookConfig.connected) {
    // Disconnect
    webhookConfig.connected = false;
    stopResponsePolling();
    connectWebhookBtn.textContent = "Connect";
    connectWebhookBtn.classList.remove("active");
    webhookUrlInput.disabled = false;
    webhookTokenInput.disabled = false;
    saveWebhookConfig();
    responsesEmptyState.querySelector("p").textContent = "No responses yet.";
    return;
  }

  const url = webhookUrlInput.value.trim();
  const token = webhookTokenInput.value.trim();
  if (!url || !token) {
    responsesEmptyState.style.display = "";
    responsesEmptyState.querySelector("p").textContent = "Enter both Portal URL and Webhook Token.";
    return;
  }

  // Test connection first
  connectWebhookBtn.disabled = true;
  connectWebhookBtn.textContent = "Connecting...";

  try {
    const baseUrl = url.replace(/\/+$/, "");
    const testResp = await relayFetch(`${baseUrl}/api/responses/${token}`);
    if (!testResp.ok) {
      throw new Error(testResp.status === 404 ? "Token not found" : `Server error (${testResp.status})`);
    }
    const testData = await testResp.json();

    // Connection works
    webhookConfig = { url, token, connected: true };
    saveWebhookConfig();
    connectWebhookBtn.textContent = "Disconnect";
    connectWebhookBtn.classList.add("active");
    webhookUrlInput.disabled = true;
    webhookTokenInput.disabled = true;

    // Show any existing responses
    const responses = testData.responses || [];
    if (responses.length > 0) {
      chrome.storage.local.set({ webhookResponses: responses.slice(0, 50) });
      renderResponses(responses);
      lastResponseId = Math.max(...responses.map((r) => r.id));
    } else {
      responsesEmptyState.style.display = "";
      responsesEmptyState.querySelector("p").textContent = "Connected! Waiting for responses...";
    }

    startResponsePolling();
  } catch (err) {
    console.error("[Jotto Responses] Connection test failed:", err);
    responsesEmptyState.style.display = "";
    responsesEmptyState.querySelector("p").textContent = `Connection failed: ${err.message}`;
  } finally {
    connectWebhookBtn.disabled = false;
    if (!webhookConfig.connected) {
      connectWebhookBtn.textContent = "Connect";
    }
  }
});

// ══════════════════════════════════════════════════════════
// Video Overlay Config (position, size)
// ══════════════════════════════════════════════════════════

function getVideoOverlayConfig() {
  return {
    posX: videoPosX,
    posY: videoPosY,
    size: parseInt(videoSizeInput.value, 10),
    opacity: 1,
  };
}

function saveVideoOverlayConfig() {
  chrome.storage.local.set({ videoOverlayConfig: getVideoOverlayConfig() });
}
const debouncedSaveVideoOverlayConfig = rafThrottle(saveVideoOverlayConfig);

function updateVideoPosHandle() {
  videoPosHandle.style.left = `${videoPosX}%`;
  videoPosHandle.style.top = `${videoPosY}%`;
}

// Draggable position
function setVideoPosFromEvent(e) {
  const rect = videoPosArea.getBoundingClientRect();
  const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
  const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
  videoPosX = Math.round(x * 10) / 10;
  videoPosY = Math.round(y * 10) / 10;
  updateVideoPosHandle();
  saveVideoOverlayConfig();
}

let videoDragging = false;

videoPosArea.addEventListener("mousedown", (e) => {
  e.preventDefault();
  videoDragging = true;
  setVideoPosFromEvent(e);
});

document.addEventListener("mousemove", (e) => {
  if (!videoDragging) return;
  e.preventDefault();
  setVideoPosFromEvent(e);
});

document.addEventListener("mouseup", () => {
  videoDragging = false;
});

videoSizeInput.addEventListener("input", () => { debouncedSaveVideoOverlayConfig(); });

// ══════════════════════════════════════════════════════════
// Response Overlay Config (position, size)
// ══════════════════════════════════════════════════════════

function getResponseOverlayConfig() {
  return {
    posX: responsePosX,
    posY: responsePosY,
    size: parseInt(responseSizeInput.value, 10),
  };
}

function saveResponseOverlayConfig() {
  chrome.storage.local.set({ responseOverlayConfig: getResponseOverlayConfig() });
}
const debouncedSaveResponseOverlayConfig = rafThrottle(saveResponseOverlayConfig);

function updateResponsePosHandle() {
  responsePosHandle.style.left = `${responsePosX}%`;
  responsePosHandle.style.top = `${responsePosY}%`;
}

function setResponsePosFromEvent(e) {
  const rect = responsePosArea.getBoundingClientRect();
  const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
  const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
  responsePosX = Math.round(x * 10) / 10;
  responsePosY = Math.round(y * 10) / 10;
  updateResponsePosHandle();
  saveResponseOverlayConfig();
}

let responseDragging = false;

responsePosArea.addEventListener("mousedown", (e) => {
  e.preventDefault();
  responseDragging = true;
  setResponsePosFromEvent(e);
});

document.addEventListener("mousemove", (e) => {
  if (!responseDragging) return;
  e.preventDefault();
  setResponsePosFromEvent(e);
});

document.addEventListener("mouseup", () => {
  responseDragging = false;
});

responseSizeInput.addEventListener("input", () => { debouncedSaveResponseOverlayConfig(); });

// Load saved response overlay config
chrome.storage.local.get("responseOverlayConfig", (result) => {
  const cfg = result.responseOverlayConfig;
  if (cfg) {
    responsePosX = cfg.posX ?? 50;
    responsePosY = cfg.posY ?? 50;
    responseSizeInput.value = cfg.size ?? 50;
    // response size restored
  }
  updateResponsePosHandle();
});

// Show/hide response overlay settings when a response is active
function updateResponseOverlaySettingsVisibility() {
  responseOverlaySettings.style.display = activeResponseId ? "" : "none";
}

// ══════════════════════════════════════════════════════════
// Audio Volume Controls
// ══════════════════════════════════════════════════════════

const micVolumeInput = document.getElementById("mic-volume");
const overlayVolumeInput = document.getElementById("overlay-volume");

function saveAudioVolumeConfig() {
  chrome.storage.local.set({
    audioVolumeConfig: {
      micVolume: parseInt(micVolumeInput.value, 10) / 100,
      overlayVolume: parseInt(overlayVolumeInput.value, 10) / 100,
    },
  });
}
const debouncedSaveAudioVolumeConfig = rafThrottle(saveAudioVolumeConfig);

micVolumeInput.addEventListener("input", () => { debouncedSaveAudioVolumeConfig(); });
overlayVolumeInput.addEventListener("input", () => { debouncedSaveAudioVolumeConfig(); });

// Load saved volume config
chrome.storage.local.get("audioVolumeConfig", (result) => {
  const cfg = result.audioVolumeConfig;
  if (cfg) {
    micVolumeInput.value = Math.round((cfg.micVolume ?? 1) * 100);
    // mic volume restored
    overlayVolumeInput.value = Math.round((cfg.overlayVolume ?? 1) * 100);
    // overlay volume restored
  }
});

// ══════════════════════════════════════════════════════════
// Queue Management
// ══════════════════════════════════════════════════════════

function escapeHtml(str) {
  const d = document.createElement("div");
  d.textContent = str;
  return d.innerHTML;
}

async function loadQueue() {
  const queue = await VideoQueue.getQueue();
  const playback = await VideoQueue.getPlayback();
  renderQueue(queue, playback);
}

function updateMediaControls(playback) {
  if (!playback.active) {
    // Show play button in controls but keep controls visible if queue has items
    playIcon.style.display = "";
    pauseIcon.style.display = "none";
    return;
  }

  if (playback.playing) {
    playIcon.style.display = "none";
    pauseIcon.style.display = "";
  } else {
    playIcon.style.display = "";
    pauseIcon.style.display = "none";
  }
}

function renderQueue(queue, playback) {
  queueList.querySelectorAll(".queue-item").forEach((el) => el.remove());

  // Update Start/End Queue button
  if (playback.active) {
    startQueueBtn.textContent = "End Queue";
    startQueueBtn.style.background = "#e74c5e";
  } else {
    startQueueBtn.textContent = "Start Queue";
    startQueueBtn.style.background = "";
  }

  if (!queue.length) {
    queueEmptyState.style.display = "";
    mediaControls.style.display = "none";
    startQueueBtn.style.display = "none";
    return;
  }

  startQueueBtn.style.display = "";
  queueEmptyState.style.display = "none";
  mediaControls.style.display = "flex";
  updateMediaControls(playback);

  // Disable play/pause when queue not started
  playPauseBtn.disabled = !playback.active;

  queue.forEach((item, index) => {
    const el = document.createElement("div");
    el.className = "queue-item response-card";
    if (playback.active) el.classList.add("clickable");
    const isCurrent = playback.active && playback.queueIndex === index;
    if (isCurrent) el.classList.add("on-screen");
    el.dataset.queueIndex = index;

    const isText = item.type === "text";
    const isAudio = item.type === "audio";
    const isResponse = isText || isAudio;
    const thumbHtml = isAudio
      ? `<div class="video-thumb-placeholder" style="font-size:14px">&#9835;</div>`
      : isText
      ? `<div class="video-thumb-placeholder" style="font-size:16px">T</div>`
      : (item.thumbnail
        ? `<img src="${item.thumbnail}" class="video-thumb" alt="">`
        : `<div class="video-thumb-placeholder">V</div>`);

    const statusLabel = isCurrent
      ? (playback.playing ? ' <span class="now-playing">Playing</span>' : ' <span class="now-playing" style="background:#00E5FF;color:#112F4D">Active</span>')
      : "";

    const typeBadge = isResponse
      ? ` <span class="response-type-badge ${item.contentType || "text"}" style="vertical-align:middle;margin-left:4px">${item.contentType || "text"}</span>`
      : "";

    el.innerHTML = `
      <div style="display:flex;gap:10px;align-items:center">
        <span class="queue-number">${index + 1}</span>
        <div class="video-thumb-wrap">${thumbHtml}</div>
        <div style="flex:1;min-width:0">
          <div class="response-survey" style="margin-bottom:2px">${escapeHtml(item.title)}${typeBadge}${statusLabel}</div>
          ${isResponse ? `<div style="font-size:11px;color:#8BA4B8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml((item.textContent || "").slice(0, 60))}</div>` : ""}
        </div>
      </div>
      <div class="response-actions" style="margin-top:6px">
        ${index > 0 ? `<button class="btn hide-btn queue-up-btn" data-id="${item.videoId}" style="flex:0;padding:4px 8px;font-size:11px">Up</button>` : ""}
        ${index < queue.length - 1 ? `<button class="btn hide-btn queue-down-btn" data-id="${item.videoId}" style="flex:0;padding:4px 8px;font-size:11px">Down</button>` : ""}
        <button class="btn hide-btn queue-remove-btn" data-id="${item.videoId}" style="flex:1;padding:4px 8px;font-size:11px">Remove</button>
      </div>
    `;

    queueList.insertBefore(el, queueEmptyState);
  });

  // Wire queue item buttons
  queueList.querySelectorAll(".queue-up-btn").forEach((btn) => {
    btn.onclick = async () => {
      await VideoQueue.moveUp(btn.dataset.id);
      loadQueue();
    };
  });
  queueList.querySelectorAll(".queue-down-btn").forEach((btn) => {
    btn.onclick = async () => {
      await VideoQueue.moveDown(btn.dataset.id);
      loadQueue();
    };
  });
  queueList.querySelectorAll(".queue-remove-btn").forEach((btn) => {
    btn.onclick = async () => {
      const videoId = btn.dataset.id;
      await VideoQueue.remove(videoId);
      if (pairCode) {
        relayFetch(`${PORTAL_URL}/api/pair/${pairCode}/queue`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ videoId }),
        }).catch(() => {});
      }
      loadQueue();
    };
  });

  // Click-to-select: clicking a queue item loads it frozen (no auto-play)
  queueList.querySelectorAll(".queue-item.clickable").forEach((el) => {
    el.addEventListener("click", async (e) => {
      // Don't trigger if clicking a button inside the card
      if (e.target.closest("button")) return;
      const idx = parseInt(el.dataset.queueIndex, 10);
      const playback = await VideoQueue.getPlayback();
      if (!playback.active) return;
      await VideoQueue.setPlayback({ active: true, queueIndex: idx, playing: false });
      syncPlaybackToRelay();
      loadQueue();
    });
  });
}

// ── Media Control Handlers ──

// Sync local playback state to relay so service worker polling doesn't overwrite it
async function syncPlaybackToRelay() {
  if (!pairCode) return;
  const playback = await VideoQueue.getPlayback();
  relayFetch(`${PORTAL_URL}/api/pair/${pairCode}/playback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(playback),
  }).catch(() => {});
}

// ── Start/End Queue Button ──
startQueueBtn.addEventListener("click", async () => {
  const playback = await VideoQueue.getPlayback();
  if (playback.active) {
    // End queue
    await VideoQueue.stopPlayback();
  } else {
    // Start queue (frozen on first frame)
    await VideoQueue.startPlayback();
  }
  syncPlaybackToRelay();
  loadQueue();
  updateStatus();
});

playPauseBtn.addEventListener("click", async () => {
  const playback = await VideoQueue.getPlayback();
  if (!playback.active) return; // Queue not started — do nothing
  // Toggle play/pause of current video
  await VideoQueue.setPlayback({
    ...playback,
    playing: !playback.playing,
  });
  syncPlaybackToRelay();
  loadQueue();
  updateStatus();
});

skipNextBtn.addEventListener("click", async () => {
  const result = await VideoQueue.advancePlayback();
  // result is null if at end of queue — stay on last frame
  syncPlaybackToRelay();
  loadQueue();
});

skipBackBtn.addEventListener("click", async () => {
  await VideoQueue.skipBack();
  syncPlaybackToRelay();
  loadQueue();
});

stopBtn.addEventListener("click", async () => {
  await VideoQueue.stopPlayback();
  syncPlaybackToRelay();
  loadQueue();
  updateStatus();
});

// Listen for playback/queue changes (e.g. auto-advance from hook.js or external messages)
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.videoQueue || changes.videoPlayback)) {
    console.log("[Jotto] Storage changed:", Object.keys(changes).join(", "));
    loadQueue();
  }
});

// ══════════════════════════════════════════════════════════
// Remote Pairing
// ══════════════════════════════════════════════════════════

const PORTAL_URL = "https://jotto-integration-portal.onrender.com";
let pairCode = null;
let pairPollTimer = null;
let connectSource = null; // "queue" or "connect" — tracks which tab initiated pairing

// Wraps fetch to bypass ngrok's browser interstitial page
function relayFetch(url, init) {
  const headers = new Headers(init?.headers);
  headers.set("ngrok-skip-browser-warning", "true");
  return fetch(url, { ...init, headers });
}

function showPairError(msg) {
  pairError.textContent = msg;
  pairError.style.display = "";
  setTimeout(() => { pairError.style.display = "none"; }, 4000);
}

function setPairUI(connected) {
  pairDisconnected.style.display = connected ? "none" : "";
  pairConnected.style.display = connected ? "" : "none";
  if (connected) {
    pairCodeDisplay.textContent = pairCode;
  }

  // Also update Connect tab UI
  updateConnectUI(connected);

  // Disable manual pair input if connected via Connect tab
  if (connected && connectSource === "connect") {
    pairCodeInput.disabled = true;
    pairJoinBtn.disabled = true;
  } else {
    pairCodeInput.disabled = false;
    pairJoinBtn.disabled = false;
  }
}

async function joinPairRoom(code) {
  code = code.trim().toUpperCase();
  if (!code) { showPairError("Enter a pairing code"); return; }

  pairJoinBtn.disabled = true;
  pairJoinBtn.textContent = "Joining...";

  try {
    const resp = await relayFetch(`${PORTAL_URL}/api/pair/${code}/join`, { method: "POST" });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || "Room not found");

    pairCode = code;
    connectSource = "queue";
    chrome.storage.local.set({ pairCode: code, connectSource: "queue" });
    setPairUI(true);
    startPairPolling();

    if (data.queue && data.queue.length) {
      await syncRemoteQueue(data.queue);
    }
  } catch (err) {
    showPairError(err.message);
  } finally {
    pairJoinBtn.disabled = false;
    pairJoinBtn.textContent = "Join";
  }
}

async function leavePairRoom() {
  if (!pairCode) return;
  stopPairPolling();

  try {
    await relayFetch(`${PORTAL_URL}/api/pair/${pairCode}/leave`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ who: "extension" }),
    });
  } catch { /* ignore */ }

  pairCode = null;
  connectSource = null;
  chrome.storage.local.remove(["pairCode", "connectSource"]);
  setPairUI(false);
}

function startPairPolling() {
  stopPairPolling();
  pairPollTimer = setInterval(pollRemoteQueue, 2000);
}

function stopPairPolling() {
  if (pairPollTimer) {
    clearInterval(pairPollTimer);
    pairPollTimer = null;
  }
}

async function pollRemoteQueue() {
  if (!pairCode) return;
  console.log("[Jotto Sync] Polling remote queue...");
  const pollStart = Date.now();
  try {
    const resp = await relayFetch(`${PORTAL_URL}/api/pair/${pairCode}/queue`);
    if (!resp.ok) {
      if (resp.status === 404) {
        await leavePairRoom();
        showPairError("Pairing session expired");
      }
      return;
    }
    const data = await resp.json();
    console.log("[Jotto Sync] Remote queue:", data.queue?.length, "items");
    await syncRemoteQueue(data.queue || []);

    const pbResp = await relayFetch(`${PORTAL_URL}/api/pair/${pairCode}/playback`);
    if (pbResp.ok) {
      const pbData = await pbResp.json();
      console.log("[Jotto Sync] Remote playback:", pbData.playback);
      const remotePlayback = pbData.playback || { active: false, queueIndex: 0 };
      const localPlayback = await VideoQueue.getPlayback();
      if (remotePlayback.active !== localPlayback.active || remotePlayback.queueIndex !== localPlayback.queueIndex) {
        await VideoQueue.setPlayback(remotePlayback);
        loadQueue();
      }
    }
    console.log("[Jotto Sync] Poll cycle took", Date.now() - pollStart, "ms");
  } catch { /* network error, will retry */ }
}

async function syncRemoteQueue(remoteQueue) {
  const localQueue = await VideoQueue.getQueue();
  console.log("[Jotto Sync] Syncing, remote:", remoteQueue.length, "local:", localQueue.length);
  const localIds = new Set(localQueue.map((item) => item.videoId));
  const remoteIds = new Set(remoteQueue.map((item) => item.videoId));

  // Remove local items that no longer exist remotely
  for (const localItem of localQueue) {
    if (!remoteIds.has(localItem.videoId)) {
      console.log("[Jotto Sync] Removing deleted item:", localItem.videoId);
      await VideoQueue.remove(localItem.videoId);
    }
  }

  // Add remote items that don't exist locally
  for (const item of remoteQueue) {
    if (localIds.has(item.videoId)) continue;

    try {
      console.log("[Jotto Sync] Downloading new video:", item.videoId);
      const videoUrl = `${PORTAL_URL}/api/pair/${pairCode}/video/${item.videoId}`;
      const videoResp = await relayFetch(videoUrl);
      if (!videoResp.ok) continue;

      const blob = await videoResp.blob();
      const dataUrl = await blobToDataUrl(blob);
      await new Promise((resolve) => {
        chrome.runtime.sendMessage({
          type: "store-video-from-relay",
          videoId: item.videoId,
          dataUrl,
          metadata: { title: item.title || item.videoId },
        }, resolve);
      });

      await VideoQueue.add(
        item.videoId,
        item.editConfig || null,
        item.title || item.videoId,
        null
      );
      console.log("[Jotto Sync] Stored video:", item.videoId);
    } catch (err) {
      console.error("[Jotto Sync] Failed to sync video:", item.videoId, err);
    }
  }

  loadQueue();
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

pairJoinBtn.addEventListener("click", () => joinPairRoom(pairCodeInput.value));
pairCodeInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") joinPairRoom(pairCodeInput.value);
});
pairLeaveBtn.addEventListener("click", leavePairRoom);

// ══════════════════════════════════════════════════════════
// Connect Tab — QR Code for Auto-Pairing
// ══════════════════════════════════════════════════════════

const EDITOR_URL = "https://jotto-video-editor.vercel.app";

let mobileConnected = false;

function updateConnectUI(connected) {
  mobileConnected = connected;
  if (connected && connectSource === "connect") {
    connectDisconnected.style.display = "none";
    connectConnected.style.display = "";
    connectCodePaired.textContent = pairCode;
  } else {
    connectDisconnected.style.display = "";
    connectConnected.style.display = "none";
  }
}

let connectPollTimer = null;

async function generateConnectCode() {
  // Disconnect existing pairing first
  if (pairCode) {
    await leavePairRoom();
  }

  connectGenerateBtn.disabled = true;
  connectGenerateBtn.textContent = "Generating...";
  connectCodeDisplay.style.display = "";
  connectCodeDisplay.textContent = "Connecting to server...";

  try {
    const resp = await relayFetch(`${PORTAL_URL}/api/pair/create`, { method: "POST" });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || "Failed to create room");

    const code = data.code;
    let mobileUrl = `${EDITOR_URL}?code=${code}`;
    // Include webhook config so mobile auto-connects to response feed
    if (webhookConfig.connected && webhookConfig.url && webhookConfig.token) {
      mobileUrl += `&wh_url=${encodeURIComponent(webhookConfig.url)}&wh_token=${encodeURIComponent(webhookConfig.token)}`;
    }

    // Render QR code
    QRCode.toCanvas(connectQrCanvas, mobileUrl, {
      width: 200,
      margin: 2,
      color: { dark: "#1a1a2e", light: "#ffffff" },
    });
    connectQrWrap.style.display = "flex";
    connectCodeDisplay.style.display = "";
    connectCodeDisplay.textContent = code;

    // Set as active pair code (but don't show "connected" yet — wait for mobile)
    pairCode = code;
    connectSource = "connect";
    chrome.storage.local.set({ pairCode: code, connectSource: "connect" });
    startPairPolling();

    // Poll for mobile device to connect
    startConnectPolling(code);
  } catch (err) {
    console.error("[Jotto Connect]", err);
    connectCodeDisplay.style.display = "";
    connectCodeDisplay.textContent = "Failed to connect to relay server";
    connectCodeDisplay.style.color = "#e74c5e";
    setTimeout(() => { connectCodeDisplay.style.color = ""; connectCodeDisplay.style.display = "none"; }, 4000);
  } finally {
    connectGenerateBtn.disabled = false;
    connectGenerateBtn.textContent = "Generate Code";
  }
}

connectGenerateBtn.addEventListener("click", generateConnectCode);

function startConnectPolling(code) {
  stopConnectPolling();
  connectPollTimer = setInterval(async () => {
    try {
      const resp = await relayFetch(`${PORTAL_URL}/api/pair/${code}/status`);
      if (!resp.ok) {
        stopConnectPolling();
        return;
      }
      const data = await resp.json();
      // When mobile scans QR and joins, extension_active becomes true
      if (data.extension_active) {
        stopConnectPolling();
        updateConnectUI(true);
      }
    } catch { /* retry */ }
  }, 2000);
}

function stopConnectPolling() {
  if (connectPollTimer) {
    clearInterval(connectPollTimer);
    connectPollTimer = null;
  }
}

connectDisconnectBtn.addEventListener("click", async () => {
  stopConnectPolling();
  await leavePairRoom();
});

// ══════════════════════════════════════════════════════════
// Load saved config on popup open
// ══════════════════════════════════════════════════════════

chrome.storage.local.get(["qrConfig", "videoOverlayConfig", "pairCode", "connectSource", "linkHistory", "webhookConfig", "webhookResponses", "responseOverlay"], (result) => {
  // QR / overlay config
  if (result.qrConfig) {
    const c = result.qrConfig;
    urlInput.value = c.url || "https://jotto.me";
    qrVisible = c.visible || false;

    toggleBtn.textContent = qrVisible ? "Hide Overlay" : "Show Overlay";
    toggleBtn.classList.toggle("active", qrVisible);

    // Restore banner controls
    if (c.bannerText) bannerTextInput.value = c.bannerText;
    if (c.bannerOpacity !== undefined) {
      bannerOpacityInput.value = Math.round(c.bannerOpacity * 100);
    }
    if (c.bannerPosition && (c.bannerPosition === "top" || c.bannerPosition === "bottom")) {
      bannerPosition = c.bannerPosition;
      document.querySelectorAll(".pos-pill").forEach((p) => {
        p.classList.toggle("active", p.dataset.pos === bannerPosition);
      });
    }
    if (c.bannerSize !== undefined) {
      bannerSizeInput.value = Math.round(c.bannerSize * 100);
    }
    if (c.bannerColor) {
      bannerColorInput.value = c.bannerColor;
      bannerColorLabel.textContent = c.bannerColor;
    }
    if (c.textPosition !== undefined) {
      textPositionInput.value = Math.round(c.textPosition * 100);
    }
    if (c.qrSize !== undefined) {
      qrSizeInput.value = c.qrSize;
    }
    if (c.textSize !== undefined) {
      textSizeInput.value = c.textSize;
    }

    // Migration: old leftLogo/rightLogo/logoPosition → logos array + qrPosition
    let needsMigration = false;
    if (c.logos && Array.isArray(c.logos)) {
      bannerLogos = c.logos;
    } else {
      bannerLogos = [];
      if (c.leftLogo) {
        bannerLogos.push({ dataUrl: c.leftLogo, position: 0.1, size: 0.5 });
        needsMigration = true;
      }
      if (c.rightLogo) {
        bannerLogos.push({ dataUrl: c.rightLogo, position: 0.9, size: 0.5 });
        needsMigration = true;
      }
    }
    renderLogoCards();

    if (c.qrPosition !== undefined) {
      qrPositionInput.value = Math.round(c.qrPosition * 100);
    } else if (c.logoPosition !== undefined) {
      qrPositionInput.value = Math.round(c.logoPosition * 100);
      needsMigration = true;
    }

    // Force-migrate old bannerPosition left/right → bottom
    if (c.bannerPosition === "left" || c.bannerPosition === "right") {
      bannerPosition = "bottom";
      document.querySelectorAll(".pos-pill").forEach((p) => {
        p.classList.toggle("active", p.dataset.pos === "bottom");
      });
      needsMigration = true;
    }

    // Migrate old simple mode → banner
    if (c.mode === "simple") {
      needsMigration = true;
    }

    if (needsMigration) {
      setTimeout(() => saveConfig(), 100);
    }

    checkNameOverlap();
  }

  // Video overlay config
  if (result.videoOverlayConfig) {
    const vc = result.videoOverlayConfig;
    videoPosX = vc.posX ?? 15;
    videoPosY = vc.posY ?? 80;
    videoSizeInput.value = vc.size || 25;
  }

  // Link history
  if (result.linkHistory) {
    renderLinkHistory(result.linkHistory);
  }

  updateVideoPosHandle();
  renderPreview();
  updateStatus();
  loadPresets();

  // Restore pairing state
  if (result.pairCode) {
    pairCode = result.pairCode;
    connectSource = result.connectSource || "queue";

    if (connectSource === "queue") {
      setPairUI(true);
    }
    startPairPolling();

    // Verify room and check if mobile has joined
    relayFetch(`${PORTAL_URL}/api/pair/${pairCode}/status`)
      .then((r) => r.ok ? r.json() : Promise.reject())
      .then((data) => {
        if (connectSource === "connect") {
          if (data.extension_active) {
            // Mobile already connected
            updateConnectUI(true);
            setPairUI(true);
          } else {
            // Re-show QR code and keep polling
            const mobileUrl = `${EDITOR_URL}?code=${pairCode}`;
            QRCode.toCanvas(connectQrCanvas, mobileUrl, {
              width: 200, margin: 2,
              color: { dark: "#1a1a2e", light: "#ffffff" },
            });
            connectQrWrap.style.display = "flex";
            connectCodeDisplay.style.display = "";
            connectCodeDisplay.textContent = pairCode;
            startConnectPolling(pairCode);
          }
        }
      })
      .catch(() => { leavePairRoom(); });
  }

  // Restore webhook config
  if (result.webhookConfig) {
    webhookConfig = result.webhookConfig;
    webhookUrlInput.value = webhookConfig.url || "";
    webhookTokenInput.value = webhookConfig.token || "";
    if (webhookConfig.connected) {
      connectWebhookBtn.textContent = "Disconnect";
      connectWebhookBtn.classList.add("active");
      webhookUrlInput.disabled = true;
      webhookTokenInput.disabled = true;
      startResponsePolling();
    }
  }
  if (result.webhookResponses && result.webhookResponses.length) {
    renderResponses(result.webhookResponses);
    lastResponseId = Math.max(...result.webhookResponses.map((r) => r.id));
  }

  // Restore active response overlay visibility
  if (result.responseOverlay && result.responseOverlay.visible) {
    // Find matching response by content to restore activeResponseId
    const responses = result.webhookResponses || [];
    const match = responses.find((r) =>
      (r.respondent_name || "Anonymous") === result.responseOverlay.respondent &&
      (r.content || r.transcript || "") === result.responseOverlay.content
    );
    if (match) activeResponseId = match.id;
  }
  updateResponseOverlaySettingsVisibility();

  // Load queue
  loadQueue();
});
