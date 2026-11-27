// ══════════════════════════════════════════════════════════
// Jotto QR Overlay — Google Meet getUserMedia Hook
// Runs in MAIN world at document_start
// ══════════════════════════════════════════════════════════

(function () {
  "use strict";

  // Jotto logo SVG inlined as data URL
  const JOTTO_LOGO_SVG = `data:image/svg+xml,${encodeURIComponent('<svg width="174" height="50" viewBox="0 0 174 50" fill="none" xmlns="http://www.w3.org/2000/svg"><g clip-path="url(#clip0_1859_11020)"><path d="M61.1953 9.90083C71.4435 9.90101 81.9177 16.7817 81.918 29.8745C81.918 42.9675 71.3704 49.8489 61.1953 49.8491C51.0201 49.8491 40.3945 42.9677 40.3945 29.8745C40.3948 16.7816 50.947 9.90083 61.1953 9.90083ZM153.273 9.90083C163.522 9.90083 173.997 16.7816 173.997 29.8745C173.997 42.9677 163.449 49.8491 153.273 49.8491C143.098 49.8489 132.474 42.9675 132.474 29.8745C132.474 16.7817 143.025 9.90099 153.273 9.90083ZM171.428 44.7797C172.84 44.7799 174.001 45.9194 174.001 47.3139C174.001 48.7086 172.84 49.8489 171.428 49.8491C170.015 49.8491 168.861 48.7155 168.861 47.3139C168.861 45.9124 170.009 44.7797 171.428 44.7797ZM35.4189 0.334427C36.4686 -0.702051 38.2637 0.0314767 38.2637 1.49849V30.602C38.2634 44.8313 27.6458 49.8452 18.8027 49.8452C9.95968 49.8451 2.2921 46.3668 0.0673828 36.9448C-0.127808 36.1185 0.108849 35.2476 0.71875 34.645L6.98926 28.4389C7.96914 27.4715 9.639 28.0431 9.82031 29.3999C11.0059 38.2947 17.2823 37.52 18.1299 37.52C19.0261 37.52 25.0898 37.63 25.0898 28.7485V11.6538C25.0899 10.9444 25.3728 10.2659 25.8818 9.76314L35.4189 0.334427ZM171.428 45.062C170.165 45.062 169.14 46.0674 169.14 47.3139C169.14 48.5606 170.165 49.5727 171.428 49.5727C172.69 49.5726 173.715 48.5605 173.715 47.3139C173.715 46.0674 172.69 45.0621 171.428 45.062ZM95.7305 0.52681C96.7801 -0.513053 98.5762 0.220948 98.5762 1.68794V10.5346H110.92L121.016 0.55513C122.065 -0.481295 123.86 0.251505 123.86 1.71822V9.40181C123.86 10.0319 124.377 10.5414 125.015 10.5415H134.869C136.351 10.5415 137.094 12.3115 136.048 13.3481L131.479 19.9741C131.093 20.3562 130.566 20.5736 130.016 20.5737H124.955C124.352 20.5739 123.864 21.0554 123.864 21.6508V34.2143L123.851 34.2211C123.851 35.9981 124.896 38.2191 128.564 38.2192C129.311 38.2192 130.416 38.1157 131.821 37.7231C132.271 37.5991 132.721 37.9335 132.721 38.395V46.2426C132.721 46.8453 132.429 47.4247 131.916 47.7553C129.876 49.0708 126.856 49.4663 124.3 49.4663C116.517 49.4662 110.902 45.7678 110.902 36.146V21.8715C110.902 21.1587 110.317 20.5805 109.595 20.5805H99.8799C99.1582 20.5807 98.5723 21.1588 98.5723 21.8715V34.2211C98.5723 35.998 99.6222 38.219 103.29 38.2192C104.036 38.2192 105.143 38.1157 106.548 37.7231C106.998 37.5995 107.447 37.9337 107.447 38.395V46.2426C107.447 46.8453 107.154 47.4247 106.642 47.7553C104.602 49.0708 101.581 49.4663 99.0254 49.4663C91.2426 49.4661 85.6289 45.7676 85.6289 36.146V21.562C85.6289 21.0179 85.1818 20.5766 84.6309 20.5766H82.5703C82.0196 20.5765 81.5735 20.1361 81.5732 19.5922V11.5268C81.5732 10.9828 82.0194 10.5416 82.5703 10.5415H85.625V10.521L95.7305 0.52681ZM171.644 46.0024C172.1 46.0024 172.551 46.2499 172.551 46.7973C172.551 47.3035 172.167 47.5312 171.874 47.5864L172.372 48.4887C172.4 48.5369 172.379 48.5952 172.316 48.5952H172.152C172.118 48.5949 172.076 48.567 172.052 48.5258L171.574 47.6098H170.804V48.5122C170.804 48.5672 170.782 48.6059 170.72 48.6059H170.604C170.556 48.6059 170.518 48.5638 170.518 48.5122V46.0981L170.514 46.0952C170.514 46.0471 170.549 46.0027 170.601 46.0024H171.644ZM170.8 47.3481H171.641C171.961 47.3479 172.254 47.145 172.254 46.7973C172.254 46.3877 171.933 46.2573 171.557 46.2573H170.8V47.3481ZM67.4541 23.7075C64.3332 20.6253 59.1271 20.6454 55.4727 24.2543C51.8183 27.8633 51.745 32.9535 54.918 36.0874C58.0388 39.1695 63.1932 39.0977 66.8477 35.4887C70.502 31.8797 70.5749 26.7897 67.4541 23.7075ZM159.533 23.7075C156.412 20.6254 151.206 20.6455 147.552 24.2543C143.897 27.8634 143.824 32.9535 146.997 36.0874C150.118 39.1695 155.272 39.0978 158.927 35.4887C162.581 31.8798 162.654 26.7897 159.533 23.7075Z" fill="url(#paint0_linear_1859_11020)"/></g><defs><linearGradient id="paint0_linear_1859_11020" x1="62.335" y1="2.13061" x2="62.3355" y2="63.7321" gradientUnits="userSpaceOnUse"><stop offset="0.0987654" stop-color="#3A9CFF"/><stop offset="0.906445" stop-color="#00E6FF"/></linearGradient><clipPath id="clip0_1859_11020"><rect width="174" height="50" fill="white"/></clipPath></defs></svg>')}`;

  // ── State ──
  // posX/posY are percentages (0–100) representing the card's center position
  let config = {
    url: "https://jotto.me",
    visible: false,
    mode: "banner",
    bannerText: "",
    bannerOpacity: 0.85,
    bannerPosition: "bottom",
    bannerSize: 0.20,
    bannerColor: "#1e3750",
    qrPosition: 0.05,
    qrSize: 100,
    textPosition: 0.50,
    textSize: 100,
    logos: [],
  };

  // Banner logo caches
  let cachedLogoImages = []; // [{ dataUrl, img }, ...]
  let lastFrameWidth = 0;
  let lastFrameHeight = 0;

  // Response overlay state
  let responseOverlay = {
    visible: false,
    respondent: "",
    survey: "",
    prompt: "",
    content: "",
    contentType: "text",
  };

  // Video overlay state
  let videoPlaybackState = { active: false, queueIndex: 0 };
  let videoQueue = [];
  let overlayVideo = null;
  let overlayVideoReady = false;
  let currentBlobUrl = null;
  let videoSkipRafId = null;
  let currentEditConfig = null;
  let currentKeepSegments = [];
  let pendingPlayOnLoad = false;

  // Audio overlay state
  let overlayAudio = null;

  // ── Audio mixer state (Web Audio API) ──
  let audioCtx = null;
  let micSourceNode = null;
  let micGainNode = null;
  let overlayGainNode = null;        // overlay → WebRTC
  let audioOverlayGainNode = null;   // audio overlay → WebRTC
  let localGainNode = null;          // overlay → local speakers
  let mixerDestination = null;
  let overlayVideoSourceNode = null;
  let overlayAudioSourceNode = null;
  let mixedAudioTrack = null;

  // Response overlay display config (position, size) — independent from video
  let responseOverlayConfig = {
    posX: 50,
    posY: 50,
    size: 50,
  };

  // Video overlay display config (position, size, opacity)
  let videoOverlayConfig = {
    posX: 15,
    posY: 80,
    size: 25,
    opacity: 1,
  };

  // Pre-sampled video frame as ImageBitmap — updated on main thread via rAF,
  // then blitted by the compositor. ImageBitmap is immutable and safe for OffscreenCanvas.
  let cachedVideoImageBitmap = null; // ImageBitmap or null
  let bitmapPending = false;
  let videoFrameRafId = null;
  let videoSampleCanvas = null; // reusable canvas for frame sampling

  let logoImage = null;
  let originalGetUserMedia = null;

  // Pre-rendered QR card canvas (regenerated on config change, blitted each frame)
  let cachedCard = null; // { canvas, cardW, cardH }
  let cachedResponseCard = null; // { canvas, cardW, cardH }
  let renderTimer = null;
  let responseRenderTimer = null;

  // ── Preload logo ──
  function preloadLogo() {
    const img = new Image();
    img.onload = () => {
      logoImage = img;
      scheduleCardRender();
    };
    img.onerror = () => { logoImage = null; };
    img.src = JOTTO_LOGO_SVG;
  }
  preloadLogo();

  // ── Pre-render the QR card onto a cached canvas ──
  // Called whenever config changes. The per-frame compositor just blits this.

  async function renderCard() {
    if (!config.visible || !config.url) {
      cachedCard = null;
      return;
    }

    // Cache logo images — reload only when data URLs change
    const logos = config.logos || [];
    const newCached = [];
    for (const logo of logos) {
      const existing = cachedLogoImages.find((c) => c.dataUrl === logo.dataUrl);
      if (existing) {
        newCached.push(existing);
      } else {
        const img = await loadLogoImage(logo.dataUrl);
        newCached.push({ dataUrl: logo.dataUrl, img });
      }
    }
    cachedLogoImages = newCached;
    return renderBanner();
  }

  // ── Pre-render the lower third banner onto cachedCard ──

  async function renderBanner() {
    if (!config.visible || !config.url) {
      cachedCard = null;
      return;
    }

    const frameW = lastFrameWidth || 640;
    const frameH = lastFrameHeight || 480;
    const pos = (config.bannerPosition === "top") ? "top" : "bottom";
    const sizePct = config.bannerSize || 0.20;

    const bannerH = Math.round(frameH * sizePct);
    const bannerW = frameW;

    const canvas = document.createElement("canvas");
    canvas.width = bannerW;
    canvas.height = bannerH;
    const ctx = canvas.getContext("2d");

    const cw = canvas.width;
    const ch = canvas.height;
    const padding = Math.round(ch * 0.08);
    const innerH = ch - padding * 2;

    // Semi-transparent background using user-chosen color
    const alpha = config.bannerOpacity ?? 0.85;
    const hex = config.bannerColor || "#1e3750";
    // Parse hex to RGB
    const r2 = parseInt(hex.slice(1, 3), 16) || 20;
    const g2 = parseInt(hex.slice(3, 5), 16) || 35;
    const b2 = parseInt(hex.slice(5, 7), 16) || 55;
    // Slight gradient variation for depth
    const darken = (v) => Math.max(0, Math.round(v * 0.7));
    const lighten = (v) => Math.min(255, Math.round(v * 1.15));
    const grad = ctx.createLinearGradient(0, 0, cw, 0);
    grad.addColorStop(0, `rgba(${darken(r2)}, ${darken(g2)}, ${darken(b2)}, ${alpha})`);
    grad.addColorStop(0.5, `rgba(${lighten(r2)}, ${lighten(g2)}, ${lighten(b2)}, ${alpha})`);
    grad.addColorStop(1, `rgba(${darken(r2)}, ${darken(g2)}, ${darken(b2)}, ${alpha})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cw, ch);

    // Accent border on the inner edge
    ctx.fillStyle = `rgba(0, 229, 255, ${alpha * 0.4})`;
    if (pos === "bottom") ctx.fillRect(0, 0, cw, 1);
    else ctx.fillRect(0, ch - 1, cw, 1);

    // QR code — positioned by qrPosition, scaled by qrSize
    const qrPos = config.qrPosition ?? 0.05;
    const qrScale = (config.qrSize ?? 100) / 100;
    const qrSize = Math.round(innerH * qrScale);
    const qrX = Math.round(qrPos * (cw - qrSize));
    const qrY = padding + Math.round((innerH - qrSize) / 2); // vertically centered
    const qrCanvas = document.createElement("canvas");
    try {
      await QRCode.toCanvas(qrCanvas, config.url, {
        width: qrSize, margin: 1,
        color: { dark: "#1a1a2e", light: "#ffffff" },
      });
      ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);
    } catch {}

    // Draw logos from the logos array
    const logos = config.logos || [];
    for (let i = 0; i < logos.length; i++) {
      const logoData = logos[i];
      const cached = cachedLogoImages[i];
      if (!cached || !cached.img) continue;

      const img = cached.img;
      // Size: fraction of inner height (capped at innerH)
      const logoSize = logoData.size || 0.5;
      const logoH = Math.round(innerH * logoSize);
      const logoW = Math.round(img.width * (logoH / img.height));

      // Position: fraction along banner width
      const logoX = Math.round(logoData.position * (cw - logoW));
      const logoY = padding + Math.round((innerH - logoH) / 2);
      ctx.drawImage(img, logoX, logoY, logoW, logoH);
    }

    // Banner text — positioned independently via textPosition, scaled by textSize
    if (config.bannerText) {
      const textPos = config.textPosition ?? 0.50;
      const textScale = (config.textSize ?? 100) / 100;
      // Base font size scaled by textSize slider
      let fontSize = Math.round(innerH * 0.45 * textScale);
      ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`;
      const maxTextW = cw - padding * 2;
      while (ctx.measureText(config.bannerText).width > maxTextW && fontSize > 10) {
        fontSize--;
        ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`;
      }
      const textW = ctx.measureText(config.bannerText).width;
      // Anchor text center at textPos fraction of banner width, clamped to stay in bounds
      const textCenterX = textPos * cw;
      const textX = Math.max(padding, Math.min(cw - textW - padding, textCenterX - textW / 2));
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(config.bannerText, textX, ch / 2, maxTextW);
    }

    cachedCard = { canvas, cardW: cw, cardH: ch };
  }

  // Load/cache a logo image from data URL
  function loadLogoImage(dataUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  function scheduleCardRender() {
    if (renderTimer) cancelAnimationFrame(renderTimer);
    renderTimer = requestAnimationFrame(() => {
      renderTimer = null;
      renderCard();
    });
  }

  // ── Pre-render response text card ──

  function renderResponseCard() {
    if (!responseOverlay.visible || !responseOverlay.content) {
      cachedResponseCard = null;
      return;
    }

    const maxWidth = 380;
    const padding = 16;
    const lineHeight = 18;
    const headerHeight = 48;
    const font = "600 13px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    const bodyFont = "400 13px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

    // Measure text by creating a temp canvas
    const measure = document.createElement("canvas").getContext("2d");
    measure.font = bodyFont;

    // Word-wrap the content
    const words = responseOverlay.content.split(/\s+/);
    const lines = [];
    let currentLine = "";
    const textMaxWidth = maxWidth - padding * 2;

    for (const word of words) {
      const test = currentLine ? currentLine + " " + word : word;
      if (measure.measureText(test).width > textMaxWidth && currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = test;
      }
    }
    if (currentLine) lines.push(currentLine);

    // Cap at 8 lines
    const displayLines = lines.slice(0, 8);
    const truncated = lines.length > 8;
    if (truncated) displayLines.push("...");

    const logoScale = 0.4;
    const logoW = Math.round(174 * logoScale);
    const logoH = Math.round(50 * logoScale);
    const logoSection = logoImage ? logoH + 8 : 0;

    const bodyHeight = displayLines.length * lineHeight + 8;
    const cardH = headerHeight + bodyHeight + logoSection + padding * 2;
    const cardW = maxWidth;

    const canvas = document.createElement("canvas");
    canvas.width = cardW;
    canvas.height = cardH;
    const ctx = canvas.getContext("2d");

    // Rounded rect background
    const r = 12;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(cardW - r, 0);
    ctx.quadraticCurveTo(cardW, 0, cardW, r);
    ctx.lineTo(cardW, cardH - r);
    ctx.quadraticCurveTo(cardW, cardH, cardW - r, cardH);
    ctx.lineTo(r, cardH);
    ctx.quadraticCurveTo(0, cardH, 0, cardH - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
    ctx.fill();

    ctx.globalAlpha = 1;

    // Header — survey name + respondent
    let y = padding;
    ctx.font = "700 11px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    ctx.fillStyle = "#7c6ff7";
    ctx.textBaseline = "top";
    ctx.fillText(responseOverlay.survey.toUpperCase(), padding, y, textMaxWidth);
    y += 16;

    ctx.font = "500 12px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    ctx.fillStyle = "#666";
    ctx.fillText(responseOverlay.respondent, padding, y, textMaxWidth);
    y += 20;

    // Prompt (if present)
    if (responseOverlay.prompt) {
      ctx.font = "italic 400 11px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
      ctx.fillStyle = "#999";
      const promptTrunc = responseOverlay.prompt.length > 60
        ? responseOverlay.prompt.slice(0, 60) + "..."
        : responseOverlay.prompt;
      ctx.fillText(`"${promptTrunc}"`, padding, y, textMaxWidth);
      y += 16;
    }

    // Content type badge
    const badge = responseOverlay.contentType || "text";
    const badgeColors = { text: "#1e3a5f", video: "#3b1f4e", audio: "#1f3b2e" };
    const badgeTextColors = { text: "#60a5fa", video: "#c084fc", audio: "#4ade80" };
    ctx.font = "700 9px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    const badgeWidth = ctx.measureText(badge.toUpperCase()).width + 10;
    ctx.fillStyle = badgeColors[badge] || badgeColors.text;
    const bx = padding, by = y, bw = badgeWidth, bh = 14, br = 3;
    ctx.beginPath();
    ctx.moveTo(bx + br, by);
    ctx.lineTo(bx + bw - br, by);
    ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + br);
    ctx.lineTo(bx + bw, by + bh - br);
    ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - br, by + bh);
    ctx.lineTo(bx + br, by + bh);
    ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - br);
    ctx.lineTo(bx, by + br);
    ctx.quadraticCurveTo(bx, by, bx + br, by);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = badgeTextColors[badge] || badgeTextColors.text;
    ctx.fillText(badge.toUpperCase(), padding + 5, y + 3);
    y += 22;

    // Body text
    ctx.font = bodyFont;
    ctx.fillStyle = "#1a1a2e";
    for (const line of displayLines) {
      ctx.fillText(line, padding, y, textMaxWidth);
      y += lineHeight;
    }

    // Jotto logo
    if (logoImage) {
      y += 4;
      const lx = (cardW - logoW) / 2;
      ctx.globalAlpha = 0.85;
      ctx.drawImage(logoImage, lx, y, logoW, logoH);
    }

    cachedResponseCard = { canvas, cardW, cardH };
  }

  function scheduleResponseCardRender() {
    if (responseRenderTimer) cancelAnimationFrame(responseRenderTimer);
    responseRenderTimer = requestAnimationFrame(() => {
      responseRenderTimer = null;
      renderResponseCard();
    });
  }

  // ── Per-frame compositor: blit cached card onto video frame ──

  function compositeOverlay(ctx, videoWidth, videoHeight) {
    // Track frame dimensions for banner rendering
    if (videoWidth !== lastFrameWidth || videoHeight !== lastFrameHeight) {
      lastFrameWidth = videoWidth;
      lastFrameHeight = videoHeight;
      if (config.mode === "banner" && config.visible) {
        scheduleCardRender();
      }
    }

    // Draw banner overlay if active
    if (cachedCard) {
      const pos = config.bannerPosition || "bottom";
      const by = (pos === "top") ? 0 : videoHeight - cachedCard.cardH;
      ctx.drawImage(cachedCard.canvas, 0, by);
    }

    // Draw response card if active (positioned via responseOverlayConfig)
    if (cachedResponseCard) {
      const { canvas: card, cardW, cardH } = cachedResponseCard;
      const scale = (responseOverlayConfig.size || 50) / 50; // 50% = 1x scale
      const drawW = Math.round(cardW * scale);
      const drawH = Math.round(cardH * scale);
      const rx = Math.max(0, Math.min(videoWidth - drawW,
        (responseOverlayConfig.posX / 100) * videoWidth - drawW / 2));
      const ry = Math.max(0, Math.min(videoHeight - drawH,
        (responseOverlayConfig.posY / 100) * videoHeight - drawH / 2));
      ctx.drawImage(card, Math.round(rx), Math.round(ry), drawW, drawH);
    }

    // Draw video overlay if active (uses pre-sampled ImageBitmap)
    if (cachedVideoImageBitmap) {
      try {
        // Bitmap is always correctly oriented (sampled via intermediate canvas that
        // respects rotation metadata). Use bitmap dimensions for aspect ratio.
        const vw = cachedVideoImageBitmap.width || 320;
        const vh = cachedVideoImageBitmap.height || 240;

        // Scale based on configurable size (percentage of camera width)
        const sizePct = (videoOverlayConfig.size || 25) / 100;
        const scale = (videoWidth * sizePct) / vw;
        const drawW = Math.round(vw * scale);
        const drawH = Math.round(vh * scale);
        // Position from config (posX/posY are 0-100%, center-point)
        const drawX = Math.max(0, Math.min(videoWidth - drawW,
          (videoOverlayConfig.posX / 100) * videoWidth - drawW / 2));
        const drawY = Math.max(0, Math.min(videoHeight - drawH,
          (videoOverlayConfig.posY / 100) * videoHeight - drawH / 2));

        ctx.save();
        ctx.globalAlpha = 1;

        // Rounded corners
        const r = 8;
        ctx.beginPath();
        ctx.moveTo(drawX + r, drawY);
        ctx.lineTo(drawX + drawW - r, drawY);
        ctx.quadraticCurveTo(drawX + drawW, drawY, drawX + drawW, drawY + r);
        ctx.lineTo(drawX + drawW, drawY + drawH - r);
        ctx.quadraticCurveTo(drawX + drawW, drawY + drawH, drawX + drawW - r, drawY + drawH);
        ctx.lineTo(drawX + r, drawY + drawH);
        ctx.quadraticCurveTo(drawX, drawY + drawH, drawX, drawY + drawH - r);
        ctx.lineTo(drawX, drawY + r);
        ctx.quadraticCurveTo(drawX, drawY, drawX + r, drawY);
        ctx.closePath();
        ctx.clip();

        ctx.drawImage(cachedVideoImageBitmap, drawX, drawY, drawW, drawH);
        ctx.restore();
      } catch (e) {
        console.warn("[Jotto] Video overlay draw error:", e);
      }
    }
  }

  // ── Video overlay playback with cut-gap skipping ──

  function videoKeepSegmentsBuild(editConfig, duration) {
    if (!editConfig || !duration) return [{ start: 0, end: duration || 0 }];
    const startTime = editConfig.startTime || 0;
    const endTime = editConfig.endTime || duration;
    const cuts = editConfig.cutSegments || [];

    const baseStart = Math.max(0, Math.min(startTime, duration));
    const baseEnd = Math.max(baseStart, Math.min(endTime, duration));
    const sortedCuts = [...cuts].sort((a, b) => a.start - b.start);

    const keep = [];
    let current = baseStart;

    for (const cut of sortedCuts) {
      const cutStart = Math.max(cut.start, baseStart);
      const cutEnd = Math.min(cut.end, baseEnd);
      if (cutEnd <= cutStart) continue;
      if (cutStart > current) {
        keep.push({ start: current, end: cutStart });
      }
      current = Math.max(current, cutEnd);
    }

    if (current < baseEnd) {
      keep.push({ start: current, end: baseEnd });
    }

    return keep.length > 0 ? keep : [{ start: 0, end: duration }];
  }

  function videoSkipCutGaps() {
    if (!overlayVideo || overlayVideo.paused || overlayVideo.ended) {
      videoSkipRafId = null;
      return;
    }

    const segs = currentKeepSegments;
    const current = overlayVideo.currentTime;

    if (Number.isFinite(current) && segs.length > 0) {
      const first = segs[0];
      const last = segs[segs.length - 1];

      if (current < first.start) {
        overlayVideo.currentTime = first.start;
      } else if (current >= last.end - 0.05) {
        // Video finished — pause but keep overlayVideoReady true so bitmap stays visible
        overlayVideo.pause();
        // Do NOT set overlayVideoReady = false — that destroys the cached bitmap
        videoSkipRafId = null;
        handleVideoEnded();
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
              overlayVideo.currentTime = seg.start;
              break;
            }
          }
        }
      }
    }

    videoSkipRafId = requestAnimationFrame(videoSkipCutGaps);
  }

  function handleVideoEnded() {
    console.log("[Jotto] Overlay video ended, freezing on last frame");
    // Don't auto-advance — keep last frame visible.
    // Tell bridge.js the video ended so it can set playing=false.
    window.postMessage({ type: "jotto-video-ended" }, "*");
  }

  // ── Sample overlay video frames onto a regular canvas at ~30fps ──
  // This runs on the main thread so drawImage(videoElement) works.
  // The compositor (which may run on OffscreenCanvas) blits this cached canvas.

  function startVideoFrameSampling() {
    if (videoFrameRafId) cancelAnimationFrame(videoFrameRafId);

    function sampleFrame() {
      if (!overlayVideo || !overlayVideoReady) {
        if (cachedVideoImageBitmap) {
          cachedVideoImageBitmap.close();
          cachedVideoImageBitmap = null;
        }
        videoFrameRafId = null;
        return;
      }

      // When paused or ended, keep the cached bitmap (freeze frame) but stop sampling new frames
      if (overlayVideo.paused || overlayVideo.ended) {
        // Keep the loop alive so we can resume, but don't capture new frames
        videoFrameRafId = requestAnimationFrame(sampleFrame);
        return;
      }

      if (!bitmapPending && overlayVideo.readyState >= 2 && overlayVideo.videoWidth > 0 && overlayVideo.videoHeight > 0) {
        bitmapPending = true;
        // Draw video to intermediate canvas first — ctx.drawImage(video) always
        // respects rotation metadata, producing correct orientation regardless of
        // what createImageBitmap does with raw pixel data.
        const vw = overlayVideo.videoWidth;
        const vh = overlayVideo.videoHeight;
        if (!videoSampleCanvas) {
          videoSampleCanvas = document.createElement("canvas");
        }
        if (videoSampleCanvas.width !== vw || videoSampleCanvas.height !== vh) {
          videoSampleCanvas.width = vw;
          videoSampleCanvas.height = vh;
        }
        const sctx = videoSampleCanvas.getContext("2d");
        sctx.drawImage(overlayVideo, 0, 0, vw, vh);
        createImageBitmap(videoSampleCanvas).then((bmp) => {
          const isFirst = !cachedVideoImageBitmap;
          if (cachedVideoImageBitmap) cachedVideoImageBitmap.close();
          cachedVideoImageBitmap = bmp;
          bitmapPending = false;
          if (isFirst) console.log("[Jotto] First video frame sampled: " + bmp.width + "x" + bmp.height);
        }).catch((err) => {
          bitmapPending = false;
          console.error("[Jotto] createImageBitmap failed during sampling:", err.name, err.message);
        });
      }

      videoFrameRafId = requestAnimationFrame(sampleFrame);
    }

    videoFrameRafId = requestAnimationFrame(sampleFrame);
  }

  function stopVideoFrameSampling() {
    if (videoFrameRafId) {
      cancelAnimationFrame(videoFrameRafId);
      videoFrameRafId = null;
    }
    if (cachedVideoImageBitmap) {
      cachedVideoImageBitmap.close();
      cachedVideoImageBitmap = null;
    }
    bitmapPending = false;
  }

  function loadOverlayVideo(blobUrl, editConfig) {
    // Clean up previous
    if (overlayVideo) {
      overlayVideo.pause();
      overlayVideo.onloadeddata = null;
      overlayVideo.oncanplay = null;
      overlayVideo.onseeked = null;
      overlayVideo.onended = null;
      overlayVideo.onerror = null;
      overlayVideo.src = "";
    }
    if (currentBlobUrl) {
      URL.revokeObjectURL(currentBlobUrl);
    }
    if (videoSkipRafId) {
      cancelAnimationFrame(videoSkipRafId);
      videoSkipRafId = null;
    }
    stopVideoFrameSampling();
    pendingPlayOnLoad = false;

    if (!blobUrl) {
      overlayVideoReady = false;
      currentBlobUrl = null;
      currentEditConfig = null;
      currentKeepSegments = [];
      return;
    }

    currentBlobUrl = blobUrl;
    currentEditConfig = editConfig;

    if (!overlayVideo) {
      overlayVideo = document.createElement("video");
      overlayVideo.playsInline = true;
      overlayVideo.preload = "auto";
      overlayVideo.volume = 0; // silent until MediaElementSource is connected
      // Do NOT set crossorigin="anonymous" — it taints blob: URLs,
      // causing createImageBitmap() to throw SecurityError.
      overlayVideo.style.cssText = "position:fixed;top:-9999px;left:-9999px;pointer-events:none;opacity:0;";
      document.body.appendChild(overlayVideo);
    }

    console.log("[Jotto] loadOverlayVideo called with blobUrl:", blobUrl ? blobUrl.slice(0, 60) + "..." : "null");
    overlayVideo.src = blobUrl;
    overlayVideoReady = false;

    // Grab a bitmap from the video element — retries once after a rAF if first attempt fails
    const grabBitmap = (retries) => {
      if (!overlayVideo || overlayVideo.readyState < 2 || overlayVideo.videoWidth === 0) {
        console.warn("[Jotto] grabBitmap: not ready, readyState:", overlayVideo?.readyState, "w:", overlayVideo?.videoWidth);
        if (retries > 0) {
          requestAnimationFrame(() => grabBitmap(retries - 1));
        } else if (pendingPlayOnLoad) {
          pendingPlayOnLoad = false;
          playOverlayVideo();
        }
        return;
      }
      const onBitmapSuccess = (bmp) => {
        if (cachedVideoImageBitmap) cachedVideoImageBitmap.close();
        cachedVideoImageBitmap = bmp;
        console.log("[Jotto] First frame captured (frozen): bmp=" + bmp.width + "x" + bmp.height + " video=" + overlayVideo.videoWidth + "x" + overlayVideo.videoHeight);
        if (pendingPlayOnLoad) {
          pendingPlayOnLoad = false;
          playOverlayVideo();
        }
      };
      const onBitmapFail = (e) => {
        console.error("[Jotto] First frame createImageBitmap failed:", e.name, e.message);
        if (retries > 0) {
          requestAnimationFrame(() => grabBitmap(retries - 1));
        } else if (pendingPlayOnLoad) {
          pendingPlayOnLoad = false;
          playOverlayVideo();
        }
      };
      // Draw to intermediate canvas to guarantee correct rotation
      const vw = overlayVideo.videoWidth;
      const vh = overlayVideo.videoHeight;
      if (!videoSampleCanvas) videoSampleCanvas = document.createElement("canvas");
      if (videoSampleCanvas.width !== vw || videoSampleCanvas.height !== vh) {
        videoSampleCanvas.width = vw;
        videoSampleCanvas.height = vh;
      }
      const sctx = videoSampleCanvas.getContext("2d");
      sctx.drawImage(overlayVideo, 0, 0, vw, vh);
      createImageBitmap(videoSampleCanvas).then(onBitmapSuccess).catch(onBitmapFail);
    };

    // Force the browser to decode the first frame by briefly playing then pausing
    const captureFirstFrame = () => {
      // Brief play→pause forces Chrome to actually decode the frame surface
      overlayVideo.play().then(() => {
        overlayVideo.pause();
        // Wait one rAF for the decoded frame to be available
        requestAnimationFrame(() => grabBitmap(3));
      }).catch(() => {
        // Autoplay blocked — try to grab from the paused state anyway
        requestAnimationFrame(() => grabBitmap(3));
      });
    };

    // Called when video has enough data to render — guards against duplicate fires
    const onVideoReady = () => {
      if (overlayVideoReady) return;
      const duration = overlayVideo.duration || 0;
      console.log("[Jotto] Video ready, duration:", duration, "w:", overlayVideo.videoWidth, "h:", overlayVideo.videoHeight, "readyState:", overlayVideo.readyState);
      currentKeepSegments = videoKeepSegmentsBuild(editConfig, duration);
      const startAt = currentKeepSegments.length > 0 ? currentKeepSegments[0].start : 0;
      overlayVideoReady = true;
      startVideoFrameSampling();

      if (startAt > 0) {
        overlayVideo.onseeked = () => {
          overlayVideo.onseeked = null;
          captureFirstFrame();
        };
        overlayVideo.currentTime = startAt;
      } else {
        captureFirstFrame();
      }
      console.log("[Jotto] Seeking to", startAt.toFixed(2), "duration:", duration.toFixed(2));
    };

    // Use both loadeddata and canplay as triggers (whichever fires first wins)
    overlayVideo.onloadeddata = onVideoReady;
    overlayVideo.oncanplay = onVideoReady;

    overlayVideo.onended = () => {
      console.log("[Jotto] Overlay video ended — freezing on last frame");
      handleVideoEnded();
    };

    overlayVideo.onerror = (e) => {
      console.error("[Jotto] Overlay video error:", overlayVideo.error?.message || e, "src:", overlayVideo.src?.slice(0, 60));
      pendingPlayOnLoad = false;
      stopVideoFrameSampling();
    };

    // Timeout fallback: if neither loadeddata nor canplay fire within 5s
    setTimeout(() => {
      if (!overlayVideoReady && overlayVideo && overlayVideo.src && overlayVideo.readyState >= 2) {
        console.warn("[Jotto] Timeout fallback — forcing video ready");
        onVideoReady();
      }
    }, 5000);
  }

  function playOverlayVideo() {
    if (!overlayVideo || !overlayVideoReady) return;
    console.log("[Jotto] Playing overlay video");
    // If video ended, seek back to start of keep segments before playing
    if (overlayVideo.ended || (currentKeepSegments.length > 0 && overlayVideo.currentTime >= currentKeepSegments[currentKeepSegments.length - 1].end - 0.1)) {
      const startAt = currentKeepSegments.length > 0 ? currentKeepSegments[0].start : 0;
      overlayVideo.currentTime = startAt;
    }
    // Reconnect audio for both WebRTC and local speakers
    if (audioCtx) {
      if (audioCtx.state === "suspended") audioCtx.resume();
      connectOverlayVideoAudio();
    }
    fadeGain(overlayGainNode, 1.0);
    overlayVideo.play().catch((e) => console.warn("[Jotto] Overlay play failed:", e));
    videoSkipRafId = requestAnimationFrame(videoSkipCutGaps);
  }

  function pauseOverlayVideo() {
    if (!overlayVideo) return;
    console.log("[Jotto] Pausing overlay video");
    fadeGain(overlayGainNode, 0.0);
    overlayVideo.pause();
    if (videoSkipRafId) {
      cancelAnimationFrame(videoSkipRafId);
      videoSkipRafId = null;
    }
  }

  function stopOverlayVideo() {
    pendingPlayOnLoad = false;
    fadeGain(overlayGainNode, 0.0);
    disconnectOverlayVideoAudio();
    if (overlayVideo) {
      overlayVideo.pause();
      overlayVideo.onloadeddata = null;
      overlayVideo.oncanplay = null;
      overlayVideo.onseeked = null;
      overlayVideo.onended = null;
      overlayVideo.onerror = null;
    }
    // Keep overlayVideoSourceNode — createMediaElementSource can only be called
    // once per element, so we reconnect the existing node on next play.
    overlayVideoReady = false;
    stopVideoFrameSampling();
    if (videoSkipRafId) {
      cancelAnimationFrame(videoSkipRafId);
      videoSkipRafId = null;
    }
    if (currentBlobUrl) {
      URL.revokeObjectURL(currentBlobUrl);
      currentBlobUrl = null;
    }
  }

  // ── Video playback config from bridge ──

  let currentLoadedVideoId = null;

  // Deduplicate rapid-fire dispatches (CustomEvent + postMessage + frame broadcasts)
  let pendingVideoPlaybackData = null;
  let videoPlaybackScheduled = false;

  function scheduleVideoPlayback(data) {
    pendingVideoPlaybackData = data;
    if (!videoPlaybackScheduled) {
      videoPlaybackScheduled = true;
      queueMicrotask(() => {
        videoPlaybackScheduled = false;
        const d = pendingVideoPlaybackData;
        pendingVideoPlaybackData = null;
        if (d) applyVideoPlayback(d);
      });
    }
  }

  function applyVideoPlayback(data) {
    const { playback, queue } = data;
    videoPlaybackState = playback || { active: false, queueIndex: 0 };
    videoQueue = queue || [];

    const hasBlobUrl = queue && queue[0] && queue[0].blobUrl ? queue[0].blobUrl.slice(0, 30) + "..." : "none";
    console.log("[Jotto] Video playback updated, active:", videoPlaybackState.active,
      "queueIndex:", videoPlaybackState.queueIndex, "playing:", videoPlaybackState.playing,
      "queueLen:", videoQueue.length, "blobUrl:", hasBlobUrl);

    updateMirrorState();

    if (!videoPlaybackState.active) {
      stopOverlayVideo();
      stopOverlayAudio();
      currentLoadedVideoId = null;
      return;
    }

    const currentItem = videoQueue[videoPlaybackState.queueIndex];
    if (!currentItem) {
      console.warn("[Jotto] No queue item at index:", videoPlaybackState.queueIndex);
      stopOverlayVideo();
      currentLoadedVideoId = null;
      return;
    }

    // Text/audio items are handled by the response overlay system, not video overlay
    if (currentItem.type === "text" || currentItem.type === "audio") {
      console.log("[Jotto]", currentItem.type, "queue item — video overlay stopped, response overlay handles display");
      stopOverlayVideo();
      currentLoadedVideoId = null;
      return;
    }

    // Check if we need to load a new video or just play/pause the current one
    const needsLoad = currentItem.blobUrl && currentItem.videoId !== currentLoadedVideoId;

    if (needsLoad) {
      currentLoadedVideoId = currentItem.videoId;
      // Load the video (will freeze on first frame)
      const url = currentItem.blobUrl;
      if (url.startsWith("data:")) {
        console.log("[Jotto] Converting data URL to blob URL in MAIN world (" + url.length + " chars)...");
        try {
          const match = url.match(/^data:([^;]+);base64,(.*)$/);
          if (!match) throw new Error("Invalid data URL format");
          const mimeType = match[1];
          const binary = atob(match[2]);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
          const blob = new Blob([bytes], { type: mimeType });
          const blobUrl = URL.createObjectURL(blob);
          console.log("[Jotto] Blob URL created in MAIN world:", blobUrl);
          loadOverlayVideo(blobUrl, currentItem.editConfig);
        } catch (err) {
          console.error("[Jotto] Failed to convert data URL to blob:", err);
        }
      } else {
        loadOverlayVideo(url, currentItem.editConfig);
      }
      // If playing is requested, defer until video is loaded (onloadeddata will trigger play)
      if (videoPlaybackState.playing) {
        pendingPlayOnLoad = true;
      }
    } else {
      // Video already loaded — just handle play/pause
      if (videoPlaybackState.playing) {
        playOverlayVideo();
      } else {
        pauseOverlayVideo();
      }
    }

    // Handle seek command (seekTo is a fraction 0-1 of edited duration)
    if (playback.seekTo !== undefined && overlayVideo && overlayVideo.duration) {
      const fraction = Number(playback.seekTo);
      if (Number.isFinite(fraction) && fraction >= 0 && fraction <= 1) {
        // Map fraction to source time using keep segments
        const segs = currentKeepSegments;
        const editedDur = segs.reduce((sum, s) => sum + (s.end - s.start), 0);
        const targetEdited = fraction * editedDur;
        let accumulated = 0;
        for (const seg of segs) {
          const segLen = seg.end - seg.start;
          if (accumulated + segLen >= targetEdited) {
            overlayVideo.currentTime = seg.start + (targetEdited - accumulated);
            break;
          }
          accumulated += segLen;
        }
        console.log("[Jotto] Seeked to fraction:", fraction, "→", overlayVideo.currentTime.toFixed(1) + "s");
      }
    }
  }

  window.addEventListener("jotto-video-playback", (e) => {
    if (e.detail) scheduleVideoPlayback(e.detail);
  });

  // ── Video overlay config (position, size, opacity) ──

  function applyVideoOverlayConfig(cfg) {
    if (!cfg) return;
    videoOverlayConfig.posX = cfg.posX ?? videoOverlayConfig.posX;
    videoOverlayConfig.posY = cfg.posY ?? videoOverlayConfig.posY;
    videoOverlayConfig.size = cfg.size ?? videoOverlayConfig.size;
    videoOverlayConfig.opacity = cfg.opacity ?? videoOverlayConfig.opacity;
    console.log("[Jotto] Video overlay config updated:", JSON.stringify(videoOverlayConfig));
  }

  window.addEventListener("jotto-video-overlay-config", (e) => {
    if (e.detail) applyVideoOverlayConfig(e.detail);
  });

  // ── Audio volume config ──
  function applyAudioVolumeConfig(cfg) {
    if (micGainNode && cfg.micVolume !== undefined) {
      fadeGain(micGainNode, cfg.micVolume);
    }
    if (cfg.overlayVolume !== undefined) {
      // WebRTC gain nodes
      if (overlayGainNode) fadeGain(overlayGainNode, cfg.overlayVolume);
      if (audioOverlayGainNode) fadeGain(audioOverlayGainNode, cfg.overlayVolume);
      // Local speaker gain
      if (localGainNode) fadeGain(localGainNode, cfg.overlayVolume);
    }
    console.log("[Jotto] Audio volume updated — mic:", cfg.micVolume, "overlay:", cfg.overlayVolume);
  }

  window.addEventListener("jotto-audio-volume-config", (e) => {
    if (e.detail) applyAudioVolumeConfig(e.detail);
  });

  // ── Self-view un-mirror ──
  // Google Meet/Teams applies CSS mirror (scaleX(-1) or rotateY(180deg)) to the
  // user's self-view video. Since our overlays are composited into the raw frames,
  // this makes text appear backwards to the user. We remove the mirror transform
  // when any overlay is active, and restore it when all overlays are off.

  let mirrorActive = false;

  function isAnyOverlayActive() {
    return config.visible || videoPlaybackState.active || responseOverlay.visible;
  }

  function unMirrorSelfView() {
    document.querySelectorAll("video").forEach((video) => {
      const computed = getComputedStyle(video);
      const tf = computed.transform || "";
      const inlineStyle = video.style.transform || "";
      const isMirrored =
        tf.includes("-1") ||
        inlineStyle.includes("scaleX(-1)") ||
        inlineStyle.includes("rotateY(180deg)");
      if (isMirrored) {
        video.style.setProperty("transform", "none", "important");
        video.dataset.jottoUnmirrored = "true";
      }
    });
  }

  function restoreMirror() {
    document.querySelectorAll('video[data-jotto-unmirrored="true"]').forEach((video) => {
      video.style.removeProperty("transform");
      delete video.dataset.jottoUnmirrored;
    });
  }

  function updateMirrorState() {
    const shouldUnmirror = isAnyOverlayActive();
    if (shouldUnmirror && !mirrorActive) {
      mirrorActive = true;
      unMirrorSelfView();
    } else if (!shouldUnmirror && mirrorActive) {
      mirrorActive = false;
      restoreMirror();
    } else if (shouldUnmirror) {
      unMirrorSelfView();
    }
  }

  // Watch for DOM changes — Meet dynamically rebuilds video elements
  const mirrorObserver = new MutationObserver(() => {
    if (mirrorActive) unMirrorSelfView();
  });
  mirrorObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["style"],
  });

  // ── Listen for config updates from popup via CustomEvent bridge ──
  function applyConfig(newConfig) {
    const wasVisible = config.visible;
    config = { ...config, ...newConfig };
    console.log("[Jotto] Config updated, visible:", config.visible);
    if (!config.visible) {
      cachedCard = null;
    } else {
      scheduleCardRender();
    }
    updateMirrorState();
  }

  window.addEventListener("jotto-qr-config", (e) => {
    if (e.detail) applyConfig(e.detail);
  });

  // ── Response overlay config ──
  function applyResponseOverlay(overlay) {
    responseOverlay = { ...responseOverlay, ...overlay };
    console.log("[Jotto] Response overlay updated, visible:", responseOverlay.visible);
    if (!responseOverlay.visible) {
      cachedResponseCard = null;
    } else {
      scheduleResponseCardRender();
    }
    updateMirrorState();
  }

  window.addEventListener("jotto-response-overlay", (e) => {
    if (e.detail) applyResponseOverlay(e.detail);
  });

  // ── Response overlay config (position, size) ──
  function applyResponseOverlayConfig(cfg) {
    responseOverlayConfig = { ...responseOverlayConfig, ...cfg };
    console.log("[Jotto] Response overlay config updated:", responseOverlayConfig);
  }

  window.addEventListener("jotto-response-overlay-config", (e) => {
    if (e.detail) applyResponseOverlayConfig(e.detail);
  });

  window.addEventListener("message", (e) => {
    if (e.data && e.data.type === "jotto-qr-config") {
      applyConfig(e.data.config);
    }
    if (e.data && e.data.type === "jotto-response-overlay") {
      applyResponseOverlay(e.data.config);
    }
    if (e.data && e.data.type === "jotto-response-overlay-config") {
      applyResponseOverlayConfig(e.data.config);
    }
    if (e.data && e.data.type === "jotto-video-playback") {
      scheduleVideoPlayback(e.data.config);
    }
    if (e.data && e.data.type === "jotto-video-overlay-config") {
      applyVideoOverlayConfig(e.data.config);
    }
    if (e.data && e.data.type === "jotto-audio-volume-config") {
      applyAudioVolumeConfig(e.data.config);
    }
  });

  // ── Audio mixer (Web Audio API) ──
  // Mixes mic + overlay video audio + overlay audio into a single track for WebRTC

  function fadeGain(gainNode, targetValue, durationMs = 50) {
    if (!audioCtx || !gainNode) return;
    const now = audioCtx.currentTime;
    gainNode.gain.setValueAtTime(gainNode.gain.value, now);
    gainNode.gain.linearRampToValueAtTime(targetValue, now + durationMs / 1000);
  }

  // Ensure AudioContext + gain nodes exist (called even without mic)
  function ensureAudioContext() {
    if (!audioCtx || audioCtx.state === "closed") {
      audioCtx = new AudioContext();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    if (!overlayGainNode) {
      overlayGainNode = audioCtx.createGain();
      overlayGainNode.gain.value = 1.0;
    }
    if (!audioOverlayGainNode) {
      audioOverlayGainNode = audioCtx.createGain();
      audioOverlayGainNode.gain.value = 1.0;
    }
    if (!localGainNode) {
      localGainNode = audioCtx.createGain();
      localGainNode.gain.value = 1.0;
      // Route local audio through a MediaStreamDestination + <audio> element
      // (more reliable than audioCtx.destination which Chrome can block)
      const localDest = audioCtx.createMediaStreamDestination();
      localGainNode.connect(localDest);
      const localAudioEl = document.createElement("audio");
      localAudioEl.srcObject = localDest.stream;
      localAudioEl.style.cssText = "position:fixed;top:-9999px;pointer-events:none;";
      document.body.appendChild(localAudioEl);
      localAudioEl.play().catch(() => {});
    }
    if (!mixerDestination) {
      mixerDestination = audioCtx.createMediaStreamDestination();
      overlayGainNode.connect(mixerDestination);
      audioOverlayGainNode.connect(mixerDestination);
    }
  }

  function initAudioMixer(micStream) {
    const micAudioTrack = micStream.getAudioTracks()[0];

    ensureAudioContext();

    if (!micAudioTrack) return null;

    // Clean up previous mic source if getUserMedia called again
    if (micSourceNode) {
      try { micSourceNode.disconnect(); } catch {}
      micSourceNode = null;
    }

    // Mic input
    micSourceNode = audioCtx.createMediaStreamSource(new MediaStream([micAudioTrack]));
    if (!micGainNode) {
      micGainNode = audioCtx.createGain();
      micGainNode.gain.value = 1.0;
      micGainNode.connect(mixerDestination);
    }
    micSourceNode.connect(micGainNode);

    mixedAudioTrack = mixerDestination.stream.getAudioTracks()[0];
    console.log("[Jotto] Audio mixer initialized — mic + overlay mixing enabled");
    return mixedAudioTrack;
  }

  function connectOverlayVideoAudio() {
    if (!audioCtx || !overlayVideo) return;
    if (audioCtx.state === "suspended") audioCtx.resume();
    // createMediaElementSource can only be called once per element
    if (!overlayVideoSourceNode) {
      try {
        overlayVideoSourceNode = audioCtx.createMediaElementSource(overlayVideo);
        overlayVideo.volume = 1;
      } catch (e) {
        console.warn("[Jotto] Failed to create MediaElementSource for video:", e);
        return;
      }
    }
    try { overlayVideoSourceNode.disconnect(); } catch {}
    // Route to WebRTC mixer AND local speakers
    overlayVideoSourceNode.connect(overlayGainNode);
    if (localGainNode) overlayVideoSourceNode.connect(localGainNode);
  }

  function disconnectOverlayVideoAudio() {
    if (overlayVideoSourceNode) {
      try { overlayVideoSourceNode.disconnect(); } catch {}
      // Keep the node — createMediaElementSource can only be called once
    }
  }

  // ── Audio overlay playback ──

  function playOverlayAudio(url) {
    stopOverlayAudio();
    overlayAudio = document.createElement("audio");
    overlayAudio.src = url;
    overlayAudio.style.cssText = "position:fixed;top:-9999px;pointer-events:none;";
    document.body.appendChild(overlayAudio);

    // Connect to audio mixer — routes to WebRTC + local speakers
    if (audioCtx) {
      if (audioCtx.state === "suspended") audioCtx.resume();
      try {
        overlayAudioSourceNode = audioCtx.createMediaElementSource(overlayAudio);
        overlayAudioSourceNode.connect(audioOverlayGainNode);
        if (localGainNode) overlayAudioSourceNode.connect(localGainNode);
        fadeGain(audioOverlayGainNode, 1.0);
      } catch (e) {
        console.warn("[Jotto] Failed to connect audio overlay to mixer:", e);
      }
    }

    overlayAudio.play().catch((e) => console.warn("[Jotto] Audio play failed:", e));
    overlayAudio.onended = () => {
      console.log("[Jotto] Audio ended");
      window.postMessage({ type: "jotto-video-ended" }, "*");
    };
    console.log("[Jotto] Playing audio overlay:", url.slice(0, 60));
  }

  function pauseOverlayAudio() {
    if (overlayAudio) overlayAudio.pause();
  }

  function stopOverlayAudio() {
    fadeGain(audioOverlayGainNode, 0.0);
    if (overlayAudioSourceNode) {
      try { overlayAudioSourceNode.disconnect(); } catch {}
      overlayAudioSourceNode = null;
    }
    if (overlayAudio) {
      overlayAudio.pause();
      overlayAudio.src = "";
      if (overlayAudio.parentNode) overlayAudio.parentNode.removeChild(overlayAudio);
      overlayAudio = null;
    }
  }

  window.addEventListener("jotto-play-audio", (e) => {
    if (e.detail && e.detail.url) playOverlayAudio(e.detail.url);
  });

  window.addEventListener("jotto-pause-audio", () => {
    pauseOverlayAudio();
  });

  window.addEventListener("message", (e) => {
    if (e.data && e.data.type === "jotto-play-audio" && e.data.url) {
      playOverlayAudio(e.data.url);
    }
    if (e.data && e.data.type === "jotto-pause-audio") {
      pauseOverlayAudio();
    }
  });

  // ── RTCPeerConnection Hook — ensure mixed audio reaches WebRTC ──

  const origAddTrack = RTCPeerConnection.prototype.addTrack;
  RTCPeerConnection.prototype.addTrack = function (track, ...streams) {
    if (track.kind === "audio" && mixedAudioTrack && track !== mixedAudioTrack) {
      return origAddTrack.call(this, mixedAudioTrack, ...streams);
    }
    return origAddTrack.call(this, track, ...streams);
  };

  // ── getUserMedia Hook ──

  originalGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);

  navigator.mediaDevices.getUserMedia = async function (constraints) {
    const stream = await originalGetUserMedia(constraints);

    // Hook audio-only streams (Meet requests audio separately)
    if (constraints && constraints.audio && !constraints.video) {
      const mixed = initAudioMixer(stream);
      if (mixed) {
        const origAudio = stream.getAudioTracks()[0];
        if (origAudio) stream.removeTrack(origAudio);
        stream.addTrack(mixed);
        if (overlayVideo && !overlayVideoSourceNode) {
          connectOverlayVideoAudio();
        }
      }
      return stream;
    }

    // Only hook video streams
    if (!constraints || !constraints.video) return stream;

    const videoTrack = stream.getVideoTracks()[0];
    if (!videoTrack) return stream;

    console.log("[Jotto] Hooking getUserMedia video stream");

    // ── Try Insertable Streams API first (preserves track identity) ──
    if (typeof MediaStreamTrackProcessor !== "undefined" && typeof MediaStreamTrackGenerator !== "undefined") {
      try {
        const processor = new MediaStreamTrackProcessor({ track: videoTrack });
        const generator = new MediaStreamTrackGenerator({ kind: "video" });

        const canvas = new OffscreenCanvas(1, 1);
        const ctx = canvas.getContext("2d");

        const transformer = new TransformStream({
          async transform(frame, controller) {
            const w = frame.displayWidth;
            const h = frame.displayHeight;

            if (canvas.width !== w || canvas.height !== h) {
              canvas.width = w;
              canvas.height = h;
              console.log(`[Jotto] Frame size: ${w}x${h}`);
            }

            // Draw original frame
            ctx.drawImage(frame, 0, 0, w, h);

            // Composite QR overlay
            compositeOverlay(ctx, w, h);

            // Create new frame from canvas
            const newFrame = new VideoFrame(canvas, {
              timestamp: frame.timestamp,
              alpha: "discard",
            });
            frame.close();
            controller.enqueue(newFrame);
          },
        });

        processor.readable.pipeThrough(transformer).pipeTo(generator.writable);

        // Replace the video track in the original stream
        stream.removeTrack(videoTrack);
        stream.addTrack(generator);

        // Mix overlay audio into mic stream
        const mixed = initAudioMixer(stream);
        if (mixed) {
          const origAudio = stream.getAudioTracks()[0];
          if (origAudio) stream.removeTrack(origAudio);
          stream.addTrack(mixed);
          // Connect any already-loaded overlay video audio to WebRTC mixer
          if (overlayVideo && !overlayVideoSourceNode) {
            connectOverlayVideoAudio();
          }
        }

        console.log("[Jotto] Using Insertable Streams (track identity preserved, audio mixer active)");
        return stream;
      } catch (e) {
        console.warn("[Jotto] Insertable Streams failed, falling back to canvas:", e);
      }
    }

    // ── Fallback: canvas captureStream approach ──
    console.log("[Jotto] Using canvas captureStream fallback");

    const video = document.createElement("video");
    video.srcObject = new MediaStream([videoTrack]);
    video.muted = true;
    video.playsInline = true;
    video.setAttribute("autoplay", "");

    await new Promise((resolve) => {
      video.onloadedmetadata = () => {
        video.play().then(resolve).catch(() => resolve());
      };
      setTimeout(resolve, 2000);
    });

    const width = video.videoWidth || videoTrack.getSettings().width || 640;
    const height = video.videoHeight || videoTrack.getSettings().height || 480;
    const frameRate = videoTrack.getSettings().frameRate || 30;

    console.log(`[Jotto] Video dimensions: ${width}x${height} @ ${frameRate}fps`);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");

    let running = true;

    function compositeFrame() {
      if (!running) return;
      if (video.readyState >= video.HAVE_CURRENT_DATA) {
        ctx.drawImage(video, 0, 0, width, height);
        compositeOverlay(ctx, width, height);
      }
      requestAnimationFrame(compositeFrame);
    }

    compositeFrame();

    const compositeStream = canvas.captureStream(frameRate);

    // Mix overlay audio into mic stream
    const mixed = initAudioMixer(stream);
    if (mixed) {
      compositeStream.addTrack(mixed);
      // Connect any already-loaded overlay video audio to WebRTC mixer
      if (overlayVideo && !overlayVideoSourceNode) {
        connectOverlayVideoAudio();
      }
    } else {
      // No mic audio — pass through original tracks
      for (const audioTrack of stream.getAudioTracks()) {
        compositeStream.addTrack(audioTrack);
      }
    }

    videoTrack.addEventListener("ended", () => {
      running = false;
      console.log("[Jotto] Video track ended, stopping compositor");
    });

    console.log("[Jotto] Compositor running, returning composite stream");
    return compositeStream;
  };

  const isTeams = location.hostname.includes("teams") || location.hostname.endsWith("cloud.microsoft");
  const platform = isTeams ? "Microsoft Teams" : "Google Meet";
  console.log(`[Jotto] QR overlay hook installed for ${platform}`);

  // ── Google Meet "Show full video to others" auto-click ──
  // Best-effort: attempts to find and click the self-view menu option.
  // Falls back gracefully if DOM structure has changed.

  function attemptShowFullVideo() {
    if (!location.hostname.includes("meet.google.com")) return;

    let succeeded = false;
    let attempt = 0;
    const maxAttempts = 8;
    const delays = [3000, 3000, 4000, 5000, 5000, 5000, 5000, 5000]; // ~35s total

    async function tryClick() {
      if (succeeded) return;
      attempt++;
      if (attempt > maxAttempts) {
        console.warn("[Jotto] Show full video: giving up after", maxAttempts, "attempts");
        window.postMessage({ type: "jotto-fullvideo-status", status: "failed" }, "*");
        return;
      }

      try {
        // Find the self-view tile — look for buttons with "more" in aria-label
        // within elements that contain "(You)" text or have self-view markers
        const allButtons = document.querySelectorAll('button[aria-label]');
        let targetBtn = null;

        for (const btn of allButtons) {
          const label = btn.getAttribute("aria-label").toLowerCase();
          if (!label.includes("more") && !label.includes("option")) continue;

          const container = btn.closest('[data-self-name], [data-participant-id]') ||
                           btn.closest('[class*="tile"]') ||
                           btn.parentElement?.parentElement?.parentElement;
          if (!container) continue;

          const text = container.textContent || "";
          if (text.includes("(You)") || text.includes("(you)") ||
              container.querySelector('[data-self-name]') ||
              container.hasAttribute('data-self-name')) {
            targetBtn = btn;
            break;
          }
        }

        if (!targetBtn) {
          // Self-view tile not found yet — schedule next retry
          setTimeout(tryClick, delays[attempt - 1] || 5000);
          return;
        }

        // Click the three-dot menu
        targetBtn.click();
        await new Promise((r) => setTimeout(r, 400));

        // Look for "Show my full video" or similar menu item
        const menuItems = document.querySelectorAll(
          '[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], li[role="none"] span'
        );

        for (const item of menuItems) {
          const text = (item.textContent || "").toLowerCase();
          if (text.includes("full video") || text.includes("full frame") ||
              (text.includes("show") && text.includes("video") && text.includes("other"))) {
            item.click();
            succeeded = true;
            console.log("[Jotto] Successfully clicked 'Show full video to others'");
            window.postMessage({ type: "jotto-fullvideo-status", status: "success" }, "*");
            return;
          }
        }

        // Close menu if option not found
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        document.body.click();
      } catch (e) {
        console.warn("[Jotto] Show full video attempt error:", e);
      }

      // Schedule next retry
      setTimeout(tryClick, delays[attempt - 1] || 5000);
    }

    // First attempt after 3s (Meet needs time to build UI)
    setTimeout(tryClick, 3000);
  }

  // Start the auto-click attempt once the page is interactive
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", attemptShowFullVideo);
  } else {
    setTimeout(attemptShowFullVideo, 1000);
  }

})();
