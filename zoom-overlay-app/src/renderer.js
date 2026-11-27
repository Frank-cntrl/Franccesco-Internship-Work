// renderer.js
// Banner rendering engine — ported from Chrome extension hook.js
// Renders banner overlay onto a canvas, returns ImageData for drawImage()

import QRCode from "qrcode";

export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;

const JOTTO_LOGO_SVG = `data:image/svg+xml,${encodeURIComponent('<svg width="174" height="50" viewBox="0 0 174 50" fill="none" xmlns="http://www.w3.org/2000/svg"><g clip-path="url(#clip0_1859_11020)"><path d="M61.1953 9.90083C71.4435 9.90101 81.9177 16.7817 81.918 29.8745C81.918 42.9675 71.3704 49.8489 61.1953 49.8491C51.0201 49.8491 40.3945 42.9677 40.3945 29.8745C40.3948 16.7816 50.947 9.90083 61.1953 9.90083ZM153.273 9.90083C163.522 9.90083 173.997 16.7816 173.997 29.8745C173.997 42.9677 163.449 49.8491 153.273 49.8491C143.098 49.8489 132.474 42.9675 132.474 29.8745C132.474 16.7817 143.025 9.90099 153.273 9.90083ZM171.428 44.7797C172.84 44.7799 174.001 45.9194 174.001 47.3139C174.001 48.7086 172.84 49.8489 171.428 49.8491C170.015 49.8491 168.861 48.7155 168.861 47.3139C168.861 45.9124 170.009 44.7797 171.428 44.7797ZM35.4189 0.334427C36.4686 -0.702051 38.2637 0.0314767 38.2637 1.49849V30.602C38.2634 44.8313 27.6458 49.8452 18.8027 49.8452C9.95968 49.8451 2.2921 46.3668 0.0673828 36.9448C-0.127808 36.1185 0.108849 35.2476 0.71875 34.645L6.98926 28.4389C7.96914 27.4715 9.639 28.0431 9.82031 29.3999C11.0059 38.2947 17.2823 37.52 18.1299 37.52C19.0261 37.52 25.0898 37.63 25.0898 28.7485V11.6538C25.0899 10.9444 25.3728 10.2659 25.8818 9.76314L35.4189 0.334427ZM171.428 45.062C170.165 45.062 169.14 46.0674 169.14 47.3139C169.14 48.5606 170.165 49.5727 171.428 49.5727C172.69 49.5726 173.715 48.5605 173.715 47.3139C173.715 46.0674 172.69 45.0621 171.428 45.062ZM95.7305 0.52681C96.7801 -0.513053 98.5762 0.220948 98.5762 1.68794V10.5346H110.92L121.016 0.55513C122.065 -0.481295 123.86 0.251505 123.86 1.71822V9.40181C123.86 10.0319 124.377 10.5414 125.015 10.5415H134.869C136.351 10.5415 137.094 12.3115 136.048 13.3481L131.479 19.9741C131.093 20.3562 130.566 20.5736 130.016 20.5737H124.955C124.352 20.5739 123.864 21.0554 123.864 21.6508V34.2143L123.851 34.2211C123.851 35.9981 124.896 38.2191 128.564 38.2192C129.311 38.2192 130.416 38.1157 131.821 37.7231C132.271 37.5991 132.721 37.9335 132.721 38.395V46.2426C132.721 46.8453 132.429 47.4247 131.916 47.7553C129.876 49.0708 126.856 49.4663 124.3 49.4663C116.517 49.4662 110.902 45.7678 110.902 36.146V21.8715C110.902 21.1587 110.317 20.5805 109.595 20.5805H99.8799C99.1582 20.5807 98.5723 21.1588 98.5723 21.8715V34.2211C98.5723 35.998 99.6222 38.219 103.29 38.2192C104.036 38.2192 105.143 38.1157 106.548 37.7231C106.998 37.5995 107.447 37.9337 107.447 38.395V46.2426C107.447 46.8453 107.154 47.4247 106.642 47.7553C104.602 49.0708 101.581 49.4663 99.0254 49.4663C91.2426 49.4661 85.6289 45.7676 85.6289 36.146V21.562C85.6289 21.0179 85.1818 20.5766 84.6309 20.5766H82.5703C82.0196 20.5765 81.5735 20.1361 81.5732 19.5922V11.5268C81.5732 10.9828 82.0194 10.5416 82.5703 10.5415H85.625V10.521L95.7305 0.52681ZM171.644 46.0024C172.1 46.0024 172.551 46.2499 172.551 46.7973C172.551 47.3035 172.167 47.5312 171.874 47.5864L172.372 48.4887C172.4 48.5369 172.379 48.5952 172.316 48.5952H172.152C172.118 48.5949 172.076 48.567 172.052 48.5258L171.574 47.6098H170.804V48.5122C170.804 48.5672 170.782 48.6059 170.72 48.6059H170.604C170.556 48.6059 170.518 48.5638 170.518 48.5122V46.0981L170.514 46.0952C170.514 46.0471 170.549 46.0027 170.601 46.0024H171.644ZM170.8 47.3481H171.641C171.961 47.3479 172.254 47.145 172.254 46.7973C172.254 46.3877 171.933 46.2573 171.557 46.2573H170.8V47.3481ZM67.4541 23.7075C64.3332 20.6253 59.1271 20.6454 55.4727 24.2543C51.8183 27.8633 51.745 32.9535 54.918 36.0874C58.0388 39.1695 63.1932 39.0977 66.8477 35.4887C70.502 31.8797 70.5749 26.7897 67.4541 23.7075ZM159.533 23.7075C156.412 20.6254 151.206 20.6455 147.552 24.2543C143.897 27.8634 143.824 32.9535 146.997 36.0874C150.118 39.1695 155.272 39.0978 158.927 35.4887C162.581 31.8798 162.654 26.7897 159.533 23.7075Z" fill="url(#paint0_linear_1859_11020)"/></g><defs><linearGradient id="paint0_linear_1859_11020" x1="62.335" y1="2.13061" x2="62.3355" y2="63.7321" gradientUnits="userSpaceOnUse"><stop offset="0.0987654" stop-color="#3A9CFF"/><stop offset="0.906445" stop-color="#00E6FF"/></linearGradient><clipPath id="clip0_1859_11020"><rect width="174" height="50" fill="white"/></clipPath></defs></svg>')}`;

let logoImage = null;
let cachedLogoImages = [];

function preloadLogo() {
  const img = new Image();
  img.onload = () => { logoImage = img; };
  img.src = JOTTO_LOGO_SVG;
}
preloadLogo();

function loadLogoImage(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

async function updateLogoCache(logos) {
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
}

/**
 * Render the full overlay (banner + QR + text + logos) onto a 1280x720 canvas.
 * Returns { canvas, imageData } or null if not visible.
 */
export async function renderOverlay(config) {
  if (!config || !config.visible || !config.url) return null;

  await updateLogoCache(config.logos || []);

  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Banner dimensions
  const pos = (config.bannerPosition === "top") ? "top" : "bottom";
  const sizePct = config.bannerSize || 0.20;
  const bannerH = Math.round(CANVAS_HEIGHT * sizePct);
  const bannerY = (pos === "top") ? 0 : CANVAS_HEIGHT - bannerH;
  const padding = Math.round(bannerH * 0.08);
  const innerH = bannerH - padding * 2;

  // Banner background — user-chosen color with gradient
  const alpha = config.bannerOpacity ?? 0.85;
  const hex = config.bannerColor || "#1e3750";
  const r = parseInt(hex.slice(1, 3), 16) || 20;
  const g = parseInt(hex.slice(3, 5), 16) || 35;
  const b = parseInt(hex.slice(5, 7), 16) || 55;
  const darken = (v) => Math.max(0, Math.round(v * 0.7));
  const lighten = (v) => Math.min(255, Math.round(v * 1.15));

  const grad = ctx.createLinearGradient(0, bannerY, CANVAS_WIDTH, bannerY);
  grad.addColorStop(0, `rgba(${darken(r)}, ${darken(g)}, ${darken(b)}, ${alpha})`);
  grad.addColorStop(0.5, `rgba(${lighten(r)}, ${lighten(g)}, ${lighten(b)}, ${alpha})`);
  grad.addColorStop(1, `rgba(${darken(r)}, ${darken(g)}, ${darken(b)}, ${alpha})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, bannerY, CANVAS_WIDTH, bannerH);

  // Accent border
  ctx.fillStyle = `rgba(0, 229, 255, ${alpha * 0.4})`;
  if (pos === "bottom") ctx.fillRect(0, bannerY, CANVAS_WIDTH, 1);
  else ctx.fillRect(0, bannerY + bannerH - 1, CANVAS_WIDTH, 1);

  // QR code
  const qrPos = config.qrPosition ?? 0.05;
  const qrScale = (config.qrSize ?? 100) / 100;
  const qrSize = Math.round(innerH * qrScale);
  const qrX = Math.round(qrPos * (CANVAS_WIDTH - qrSize));
  const qrY = bannerY + padding + Math.round((innerH - qrSize) / 2);

  try {
    const qrCanvas = document.createElement("canvas");
    await QRCode.toCanvas(qrCanvas, config.url, {
      width: qrSize, margin: 1,
      color: { dark: "#1a1a2e", light: "#ffffff" },
    });
    ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);
  } catch { /* invalid URL */ }

  // Logos
  const logos = config.logos || [];
  for (let i = 0; i < logos.length; i++) {
    const logoData = logos[i];
    const cached = cachedLogoImages[i];
    if (!cached || !cached.img) continue;

    const img = cached.img;
    const logoSz = logoData.size || 0.5;
    const lH = Math.round(innerH * logoSz);
    const lW = Math.round(img.width * (lH / img.height));
    const lX = Math.round(logoData.position * (CANVAS_WIDTH - lW));
    const lY = bannerY + padding + Math.round((innerH - lH) / 2);
    ctx.drawImage(img, lX, lY, lW, lH);
  }

  // Text
  if (config.bannerText) {
    const textPos = config.textPosition ?? 0.50;
    const textScl = (config.textSize ?? 100) / 100;
    let fontSize = Math.round(innerH * 0.45 * textScl);
    ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`;
    const maxTextW = CANVAS_WIDTH - padding * 2;
    while (ctx.measureText(config.bannerText).width > maxTextW && fontSize > 10) {
      fontSize--;
      ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`;
    }
    const textW = ctx.measureText(config.bannerText).width;
    const textCenterX = textPos * CANVAS_WIDTH;
    const textX = Math.max(padding, Math.min(CANVAS_WIDTH - textW - padding, textCenterX - textW / 2));
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(config.bannerText, textX, bannerY + bannerH / 2, maxTextW);
  }

  const imageData = ctx.getImageData(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  return { canvas, imageData };
}

/**
 * Render a response text card onto a canvas.
 * Returns { canvas, cardW, cardH } or null.
 */
export function renderResponseCard(response) {
  if (!response || !response.visible || !response.content) return null;

  const maxWidth = 380;
  const pad = 16;
  const lineHeight = 18;
  const headerHeight = 48;
  const bodyFont = "400 13px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

  const measure = document.createElement("canvas").getContext("2d");
  measure.font = bodyFont;

  const words = response.content.split(/\s+/);
  const lines = [];
  let currentLine = "";
  const textMaxWidth = maxWidth - pad * 2;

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

  const displayLines = lines.slice(0, 8);
  if (lines.length > 8) displayLines.push("...");

  const bodyHeight = displayLines.length * lineHeight + 8;
  const cardH = headerHeight + bodyHeight + pad * 2;
  const cardW = maxWidth;

  const card = document.createElement("canvas");
  card.width = cardW;
  card.height = cardH;
  const ctx = card.getContext("2d");

  // Background
  const cr = 12;
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
  ctx.beginPath();
  ctx.moveTo(cr, 0); ctx.lineTo(cardW - cr, 0);
  ctx.quadraticCurveTo(cardW, 0, cardW, cr);
  ctx.lineTo(cardW, cardH - cr);
  ctx.quadraticCurveTo(cardW, cardH, cardW - cr, cardH);
  ctx.lineTo(cr, cardH);
  ctx.quadraticCurveTo(0, cardH, 0, cardH - cr);
  ctx.lineTo(0, cr);
  ctx.quadraticCurveTo(0, 0, cr, 0);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  let y = pad;
  ctx.font = "700 11px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillStyle = "#7c6ff7";
  ctx.textBaseline = "top";
  ctx.fillText((response.survey || "Survey").toUpperCase(), pad, y, textMaxWidth);
  y += 16;

  ctx.font = "500 12px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillStyle = "#666";
  ctx.fillText(response.respondent || "Anonymous", pad, y, textMaxWidth);
  y += 20;

  const badge = response.contentType || "text";
  const badgeColors = { text: "#1e3a5f", video: "#3b1f4e", audio: "#1f3b2e" };
  const badgeTextColors = { text: "#60a5fa", video: "#c084fc", audio: "#4ade80" };
  ctx.font = "700 9px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  const badgeW = ctx.measureText(badge.toUpperCase()).width + 10;
  ctx.fillStyle = badgeColors[badge] || badgeColors.text;
  ctx.fillRect(pad, y, badgeW, 14);
  ctx.fillStyle = badgeTextColors[badge] || badgeTextColors.text;
  ctx.fillText(badge.toUpperCase(), pad + 5, y + 3);
  y += 22;

  ctx.font = bodyFont;
  ctx.fillStyle = "#1a1a2e";
  for (const line of displayLines) {
    ctx.fillText(line, pad, y, textMaxWidth);
    y += lineHeight;
  }

  if (logoImage) {
    y += 4;
    const logoScale = 0.4;
    const lW = Math.round(174 * logoScale);
    const lH = Math.round(50 * logoScale);
    const lX = (cardW - lW) / 2;
    ctx.globalAlpha = 0.85;
    ctx.drawImage(logoImage, lX, y, lW, lH);
  }

  return { canvas: card, cardW, cardH };
}
