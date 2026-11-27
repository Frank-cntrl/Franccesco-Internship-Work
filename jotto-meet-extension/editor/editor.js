// ══════════════════════════════════════════════════════════
// Jotto Video Editor — Chrome Extension Tab
// Loads video from IndexedDB, edits (trim/cut/watermark),
// saves edit metadata to chrome.storage.local + adds to queue
// ══════════════════════════════════════════════════════════

// ── Timeline utils (ported from timeline-utils.ts) ──

function buildKeepSegments(startTime, endTime, cutSegments, videoDuration) {
  if (videoDuration == null || videoDuration <= 0) return [];
  const baseStart = Math.max(0, Math.min(startTime, videoDuration));
  const baseEnd = Math.max(baseStart, Math.min(endTime, videoDuration));
  const sorted = [...cutSegments].sort((a, b) => a.start - b.start);
  const keep = [];
  let current = baseStart;
  for (const cut of sorted) {
    const cs = Math.max(cut.start, baseStart);
    const ce = Math.min(cut.end, baseEnd);
    if (ce <= cs) continue;
    if (cs > current) keep.push({ start: current, end: cs });
    current = Math.max(current, ce);
  }
  if (current < baseEnd) keep.push({ start: current, end: baseEnd });
  return keep;
}

function mapEditedToSourceTime(editedTime, keepSegments) {
  if (keepSegments.length === 0) return editedTime;
  let acc = 0;
  for (const seg of keepSegments) {
    const dur = seg.end - seg.start;
    if (editedTime <= acc + dur) return seg.start + Math.max(0, editedTime - acc);
    acc += dur;
  }
  return keepSegments[keepSegments.length - 1].end;
}

function mapSourceToEditedTime(sourceTime, keepSegments) {
  if (keepSegments.length === 0) return sourceTime;
  let acc = 0;
  for (const seg of keepSegments) {
    if (sourceTime < seg.start) return acc;
    if (sourceTime <= seg.end) return acc + (sourceTime - seg.start);
    acc += seg.end - seg.start;
  }
  return acc;
}

// ── State ──

let videoDuration = null;
let startTime = 0;
let endTime = 0;
let cutSegments = [];
let selectedCutId = null;
let timelineMode = "scrub"; // "scrub" | "cut"
let isPlaying = false;
let currentEditedTime = 0;
let watermarkEnabled = false;
let watermarkOpacity = 0.8;
let watermarkX = 85; // percentage
let watermarkY = 15;
let watermarkDataUrl = null;

// Undo/redo stacks
const undoStack = [];
const redoStack = [];
const MAX_HISTORY = 100;

// Drag state
let dragAction = null; // { type, id?, edge?, anchorTime? }
let wasPlayingBeforeDrag = false;
let rafId = null;
let wmDrag = null; // watermark drag

// ── DOM refs ──

const video = document.getElementById("video");
const videoContainer = document.getElementById("video-container");
const loadingState = document.getElementById("loading-state");
const playBtn = document.getElementById("play-btn");
const timelineBar = document.getElementById("timeline-bar");
const durationLabel = document.getElementById("duration-label");
const editedDurationLabel = document.getElementById("edited-duration-label");
const trimStartInput = document.getElementById("trim-start");
const trimEndInput = document.getElementById("trim-end");
const cutHint = document.getElementById("cut-hint");
const cutsList = document.getElementById("cuts-list");
const clearCutsBtn = document.getElementById("clear-cuts-btn");
const undoBtn = document.getElementById("undo-btn");
const redoBtn = document.getElementById("redo-btn");
const addQueueBtn = document.getElementById("add-queue-btn");
const wmFileInput = document.getElementById("watermark-file");
const wmEnabledCheckbox = document.getElementById("watermark-enabled");
const wmOpacityInput = document.getElementById("watermark-opacity");
const wmOpacityValue = document.getElementById("watermark-opacity-value");
const wmOverlay = document.getElementById("watermark-overlay");
const wmImg = document.getElementById("watermark-img");

// ── Get responseId from URL ──

const params = new URLSearchParams(window.location.search);
const responseId = params.get("responseId");

// ── History (undo/redo) ──

function captureMemento() {
  return {
    startTime, endTime,
    cutSegments: cutSegments.map(s => ({ ...s })),
    watermarkEnabled, watermarkOpacity, watermarkX, watermarkY,
  };
}

function applyMemento(m) {
  startTime = m.startTime;
  endTime = m.endTime;
  cutSegments = m.cutSegments.map(s => ({ ...s }));
  watermarkEnabled = m.watermarkEnabled;
  watermarkOpacity = m.watermarkOpacity;
  watermarkX = m.watermarkX;
  watermarkY = m.watermarkY;
  refreshAll();
}

function pushSnapshot() {
  const m = captureMemento();
  const top = undoStack[undoStack.length - 1];
  if (top && JSON.stringify(top) === JSON.stringify(m)) return;
  undoStack.push(m);
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  redoStack.length = 0;
  updateUndoRedoButtons();
}

function undo() {
  const prev = undoStack.pop();
  if (!prev) return;
  redoStack.push(captureMemento());
  applyMemento(prev);
}

function redo() {
  const next = redoStack.pop();
  if (!next) return;
  undoStack.push(captureMemento());
  applyMemento(next);
}

function updateUndoRedoButtons() {
  undoBtn.disabled = undoStack.length === 0;
  redoBtn.disabled = redoStack.length === 0;
}

// ── Computed values ──

function getKeepSegments() {
  return buildKeepSegments(startTime, endTime, cutSegments, videoDuration);
}

function getEditedDuration() {
  return getKeepSegments().reduce((t, s) => t + (s.end - s.start), 0);
}

// ── Timeline rendering ──

function renderTimeline() {
  if (videoDuration == null || videoDuration <= 0) return;

  // Clear existing dynamic elements
  timelineBar.querySelectorAll(".keep-seg, .cut-seg, .trim-handle, .trim-dim, .playhead").forEach(el => el.remove());

  const keepSegs = getKeepSegments();
  const edDur = getEditedDuration();

  // Keep segments (blue)
  for (const seg of keepSegs) {
    const el = document.createElement("div");
    el.className = "keep-seg";
    el.style.left = `${(seg.start / videoDuration) * 100}%`;
    el.style.width = `${((seg.end - seg.start) / videoDuration) * 100}%`;
    timelineBar.appendChild(el);
  }

  // Cut segments (red)
  for (const seg of cutSegments) {
    const left = (seg.start / videoDuration) * 100;
    const width = ((seg.end - seg.start) / videoDuration) * 100;
    if (width <= 0) continue;

    const el = document.createElement("div");
    el.className = `cut-seg${seg.id === selectedCutId ? " selected" : ""}`;
    el.style.left = `${left}%`;
    el.style.width = `${width}%`;
    el.dataset.cutId = seg.id;

    // Label
    const label = document.createElement("span");
    label.className = "cut-seg-label";
    label.textContent = `${(seg.end - seg.start).toFixed(1)}s`;
    el.appendChild(label);

    // Left edge
    const leftEdge = document.createElement("div");
    leftEdge.className = "cut-edge left";
    leftEdge.addEventListener("mousedown", (e) => {
      e.stopPropagation();
      e.preventDefault();
      selectedCutId = seg.id;
      pushSnapshot();
      startDrag(e.clientX, { type: "cut-resize", id: seg.id, edge: "start" });
    });
    el.appendChild(leftEdge);

    // Right edge
    const rightEdge = document.createElement("div");
    rightEdge.className = "cut-edge right";
    rightEdge.addEventListener("mousedown", (e) => {
      e.stopPropagation();
      e.preventDefault();
      selectedCutId = seg.id;
      pushSnapshot();
      startDrag(e.clientX, { type: "cut-resize", id: seg.id, edge: "end" });
    });
    el.appendChild(rightEdge);

    el.addEventListener("mousedown", (e) => {
      e.stopPropagation();
      selectedCutId = seg.id;
      renderTimeline();
      renderCutsList();
    });

    timelineBar.appendChild(el);
  }

  // Trim handles
  const trimStart = document.createElement("div");
  trimStart.className = "trim-handle";
  trimStart.style.left = `calc(${(startTime / videoDuration) * 100}% - 3px)`;
  trimStart.addEventListener("mousedown", (e) => {
    e.stopPropagation();
    e.preventDefault();
    pushSnapshot();
    startDrag(e.clientX, { type: "trim", edge: "start" });
  });
  timelineBar.appendChild(trimStart);

  const trimEnd = document.createElement("div");
  trimEnd.className = "trim-handle";
  trimEnd.style.left = `${(endTime / videoDuration) * 100}%`;
  trimEnd.addEventListener("mousedown", (e) => {
    e.stopPropagation();
    e.preventDefault();
    pushSnapshot();
    startDrag(e.clientX, { type: "trim", edge: "end" });
  });
  timelineBar.appendChild(trimEnd);

  // Dim outside trim
  if (startTime > 0) {
    const dim = document.createElement("div");
    dim.className = "trim-dim";
    dim.style.left = "0";
    dim.style.width = `${(startTime / videoDuration) * 100}%`;
    timelineBar.appendChild(dim);
  }
  if (endTime < videoDuration) {
    const dim = document.createElement("div");
    dim.className = "trim-dim";
    dim.style.left = `${(endTime / videoDuration) * 100}%`;
    dim.style.width = `${((videoDuration - endTime) / videoDuration) * 100}%`;
    timelineBar.appendChild(dim);
  }

  // Playhead
  const playhead = document.createElement("div");
  playhead.className = "playhead";
  const sourcePos = mapEditedToSourceTime(currentEditedTime, keepSegs);
  playhead.style.left = `${(sourcePos / videoDuration) * 100}%`;
  const diamond = document.createElement("div");
  diamond.className = "playhead-diamond";
  playhead.appendChild(diamond);
  timelineBar.appendChild(playhead);

  // Update time readout
  document.getElementById("time-start").textContent = `${startTime.toFixed(1)}s`;
  document.getElementById("time-current").textContent = `${currentEditedTime.toFixed(1)}s / ${edDur.toFixed(1)}s`;
  document.getElementById("time-end").textContent = `${endTime.toFixed(1)}s`;

  editedDurationLabel.textContent = `Edited: ${edDur.toFixed(1)}s (source: ${videoDuration.toFixed(1)}s)`;

  // Update mode button classes
  timelineBar.classList.toggle("cut-mode", timelineMode === "cut");
  cutHint.style.display = timelineMode === "cut" ? "" : "none";
}

// ── Cuts list ──

function renderCutsList() {
  cutsList.innerHTML = "";
  clearCutsBtn.style.display = cutSegments.length > 0 ? "" : "none";

  if (cutSegments.length === 0) {
    cutsList.innerHTML = '<p class="hint-text">No cuts yet. Switch to <strong>Cut</strong> mode on the timeline and drag to mark sections to remove.</p>';
    return;
  }

  cutSegments.forEach((seg, i) => {
    const el = document.createElement("div");
    el.className = `cut-item${seg.id === selectedCutId ? " selected" : ""}`;
    el.innerHTML = `
      <div class="cut-item-info">
        <span class="cut-item-index">#${i + 1}</span>
        <span class="cut-item-time">${seg.start.toFixed(1)}s — ${seg.end.toFixed(1)}s</span>
        <span class="cut-item-dur">(${(seg.end - seg.start).toFixed(1)}s)</span>
      </div>
      <button class="cut-item-del" data-id="${seg.id}">&times;</button>
    `;
    el.addEventListener("click", () => {
      selectedCutId = seg.id === selectedCutId ? null : seg.id;
      video.currentTime = seg.start;
      renderTimeline();
      renderCutsList();
    });
    el.querySelector(".cut-item-del").addEventListener("click", (e) => {
      e.stopPropagation();
      pushSnapshot();
      cutSegments = cutSegments.filter(s => s.id !== seg.id);
      if (selectedCutId === seg.id) selectedCutId = null;
      refreshAll();
    });
    cutsList.appendChild(el);
  });
}

// ── Watermark ──

function updateWatermarkOverlay() {
  if (watermarkEnabled && watermarkDataUrl) {
    wmOverlay.style.display = "";
    wmOverlay.style.left = `${watermarkX}%`;
    wmOverlay.style.top = `${watermarkY}%`;
    wmOverlay.style.transform = "translate(-50%, -50%)";
    wmImg.src = watermarkDataUrl;
    wmImg.style.opacity = watermarkOpacity;
  } else {
    wmOverlay.style.display = "none";
  }
  wmEnabledCheckbox.checked = watermarkEnabled;
  wmOpacityInput.value = Math.round(watermarkOpacity * 100);
  wmOpacityValue.textContent = `${Math.round(watermarkOpacity * 100)}%`;
}

// ── Refresh everything ──

function refreshAll() {
  renderTimeline();
  renderCutsList();
  updateWatermarkOverlay();
  updateUndoRedoButtons();
  trimStartInput.value = startTime.toFixed(1);
  trimEndInput.value = endTime.toFixed(1);
  addQueueBtn.disabled = videoDuration == null;
}

// ── Playback ──

let playbackRafId = null;

function skipCutGaps() {
  if (video.paused || video.ended) {
    playbackRafId = null;
    return;
  }
  const segs = getKeepSegments();
  const edDur = getEditedDuration();
  const current = video.currentTime;

  if (Number.isFinite(current) && segs.length > 0) {
    const first = segs[0];
    const last = segs[segs.length - 1];
    if (current < first.start) {
      video.currentTime = first.start;
    } else if (current >= last.end) {
      video.pause();
      isPlaying = false;
      currentEditedTime = edDur;
      updatePlayButton();
      renderTimeline();
      playbackRafId = null;
      return;
    } else {
      let inside = false;
      for (const seg of segs) {
        if (current >= seg.start && current < seg.end) { inside = true; break; }
      }
      if (!inside) {
        for (const seg of segs) {
          if (seg.start >= current) { video.currentTime = seg.start; break; }
        }
      }
    }
    currentEditedTime = edDur > 0 ? mapSourceToEditedTime(video.currentTime, segs) : 0;
    renderTimeline();
  }
  playbackRafId = requestAnimationFrame(skipCutGaps);
}

function updatePlayButton() {
  playBtn.innerHTML = isPlaying ? "&#9646;&#9646;" : "&#9654;";
}

function handlePlayPause() {
  if (video.paused || video.ended) {
    video.play().catch(() => {});
    isPlaying = true;
    if (playbackRafId != null) cancelAnimationFrame(playbackRafId);
    playbackRafId = requestAnimationFrame(skipCutGaps);
  } else {
    video.pause();
    isPlaying = false;
    if (playbackRafId != null) { cancelAnimationFrame(playbackRafId); playbackRafId = null; }
  }
  updatePlayButton();
}

// ── Drag system ──

function clientXToSourceTime(clientX) {
  if (!videoDuration || videoDuration <= 0) return 0;
  const rect = timelineBar.getBoundingClientRect();
  if (rect.width <= 0) return 0;
  return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * videoDuration;
}

function clamp(val) {
  if (videoDuration == null) return Math.max(0, val);
  return Math.min(Math.max(0, val), videoDuration);
}

function handleDragMove(clientX) {
  if (!dragAction) return;
  const t = clientXToSourceTime(clientX);

  switch (dragAction.type) {
    case "scrub": {
      const segs = getKeepSegments();
      if (segs.length === 0) return;
      const editedT = mapSourceToEditedTime(t, segs);
      const sourceT = mapEditedToSourceTime(editedT, segs);
      video.currentTime = sourceT;
      currentEditedTime = editedT;
      renderTimeline();
      break;
    }
    case "cut-create": {
      const anchor = dragAction.anchorTime;
      const cs = Math.max(0, Math.min(anchor, t));
      const ce = Math.max(anchor, t);
      cutSegments = cutSegments.map(s => s.id === dragAction.id ? { ...s, start: cs, end: ce } : s);
      video.currentTime = t;
      renderTimeline();
      break;
    }
    case "cut-resize": {
      cutSegments = cutSegments.map(s => {
        if (s.id !== dragAction.id) return s;
        if (dragAction.edge === "start") return { ...s, start: Math.min(clamp(t), s.end) };
        return { ...s, end: Math.max(clamp(t), s.start) };
      });
      video.currentTime = t;
      renderTimeline();
      break;
    }
    case "trim": {
      const clamped = clamp(t);
      if (dragAction.edge === "start") {
        startTime = Math.min(clamped, endTime);
      } else {
        endTime = Math.max(clamped, startTime);
      }
      video.currentTime = clamped;
      trimStartInput.value = startTime.toFixed(1);
      trimEndInput.value = endTime.toFixed(1);
      renderTimeline();
      break;
    }
  }
}

function startDrag(clientX, action) {
  dragAction = action;
  wasPlayingBeforeDrag = isPlaying;
  if (!video.paused) {
    video.pause();
    isPlaying = false;
    if (playbackRafId != null) { cancelAnimationFrame(playbackRafId); playbackRafId = null; }
    updatePlayButton();
  }
  handleDragMove(clientX);
}

function stopDrag() {
  if (!dragAction) return;
  if (dragAction.type === "cut-create") {
    cutSegments = cutSegments.filter(s => s.id !== dragAction.id || s.end - s.start > 0.05);
  }
  dragAction = null;
  if (wasPlayingBeforeDrag) {
    video.play().catch(() => {});
    isPlaying = true;
    if (playbackRafId != null) cancelAnimationFrame(playbackRafId);
    playbackRafId = requestAnimationFrame(skipCutGaps);
    updatePlayButton();
  }
  refreshAll();
}

// ── Event listeners ──

// Timeline mouse
timelineBar.addEventListener("mousedown", (e) => {
  if (e.target.classList.contains("cut-edge")) return;
  if (e.target.closest(".cut-seg")) return;
  e.preventDefault();
  const t = clientXToSourceTime(e.clientX);
  if (timelineMode === "cut" && videoDuration > 0) {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    pushSnapshot();
    cutSegments.push({ id, start: t, end: t });
    selectedCutId = id;
    startDrag(e.clientX, { type: "cut-create", id, anchorTime: t });
  } else {
    startDrag(e.clientX, { type: "scrub" });
  }
});

// Document drag
document.addEventListener("mousemove", (e) => {
  if (wmDrag) {
    e.preventDefault();
    const rect = videoContainer.getBoundingClientRect();
    watermarkX = Math.max(0, Math.min(100, wmDrag.startWmX + ((e.clientX - wmDrag.startX) / rect.width) * 100));
    watermarkY = Math.max(0, Math.min(100, wmDrag.startWmY + ((e.clientY - wmDrag.startY) / rect.height) * 100));
    updateWatermarkOverlay();
    return;
  }
  if (!dragAction) return;
  e.preventDefault();
  if (rafId != null) return;
  rafId = requestAnimationFrame(() => {
    handleDragMove(e.clientX);
    rafId = null;
  });
});

document.addEventListener("mouseup", () => {
  if (wmDrag) { wmDrag = null; return; }
  stopDrag();
});

// Watermark drag
wmOverlay.addEventListener("mousedown", (e) => {
  e.preventDefault();
  e.stopPropagation();
  pushSnapshot();
  wmDrag = { startX: e.clientX, startY: e.clientY, startWmX: watermarkX, startWmY: watermarkY };
});

// Mode buttons
document.getElementById("mode-scrub").addEventListener("click", () => {
  timelineMode = "scrub";
  document.getElementById("mode-scrub").classList.add("active");
  document.getElementById("mode-cut").classList.remove("active");
  renderTimeline();
});

document.getElementById("mode-cut").addEventListener("click", () => {
  timelineMode = "cut";
  document.getElementById("mode-cut").classList.add("active");
  document.getElementById("mode-scrub").classList.remove("active");
  renderTimeline();
});

// Play button
playBtn.addEventListener("click", handlePlayPause);

// Trim inputs
trimStartInput.addEventListener("change", () => {
  pushSnapshot();
  const v = parseFloat(trimStartInput.value);
  if (isNaN(v)) return;
  startTime = Math.min(clamp(v), endTime);
  video.currentTime = startTime;
  refreshAll();
});

trimEndInput.addEventListener("change", () => {
  pushSnapshot();
  const v = parseFloat(trimEndInput.value);
  if (isNaN(v)) return;
  endTime = Math.max(clamp(v), startTime);
  video.currentTime = endTime;
  refreshAll();
});

// Clear cuts
clearCutsBtn.addEventListener("click", () => {
  pushSnapshot();
  cutSegments = [];
  selectedCutId = null;
  refreshAll();
});

// Undo/redo buttons
undoBtn.addEventListener("click", undo);
redoBtn.addEventListener("click", redo);

// Keyboard shortcuts
document.addEventListener("keydown", (e) => {
  if (document.activeElement?.tagName === "INPUT") return;
  if ((e.key === "Delete" || e.key === "Backspace") && selectedCutId) {
    e.preventDefault();
    pushSnapshot();
    cutSegments = cutSegments.filter(s => s.id !== selectedCutId);
    selectedCutId = null;
    refreshAll();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key === "z" && !e.shiftKey) {
    e.preventDefault();
    undo();
    return;
  }
  if (((e.ctrlKey || e.metaKey) && e.key === "z" && e.shiftKey) || ((e.ctrlKey || e.metaKey) && e.key === "y")) {
    e.preventDefault();
    redo();
  }
  if (e.key === " ") {
    e.preventDefault();
    handlePlayPause();
  }
});

// Watermark file
wmFileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    watermarkDataUrl = reader.result;
    watermarkEnabled = true;
    updateWatermarkOverlay();
  };
  reader.readAsDataURL(file);
});

wmEnabledCheckbox.addEventListener("change", () => {
  pushSnapshot();
  watermarkEnabled = wmEnabledCheckbox.checked;
  updateWatermarkOverlay();
});

wmOpacityInput.addEventListener("input", () => {
  watermarkOpacity = parseInt(wmOpacityInput.value, 10) / 100;
  wmOpacityValue.textContent = `${wmOpacityInput.value}%`;
  updateWatermarkOverlay();
});

// Sidebar tabs
document.querySelectorAll(".sidebar-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".sidebar-tab").forEach(t => t.classList.remove("active"));
    document.querySelectorAll(".sidebar-panel").forEach(p => p.classList.remove("active"));
    tab.classList.add("active");
    document.getElementById(`panel-${tab.dataset.tab}`).classList.add("active");
  });
});

// Video time update (non-playing)
video.addEventListener("timeupdate", () => {
  if (isPlaying) return;
  const segs = getKeepSegments();
  if (segs.length > 0) {
    currentEditedTime = mapSourceToEditedTime(video.currentTime, segs);
    renderTimeline();
  }
});

video.addEventListener("ended", () => {
  isPlaying = false;
  if (playbackRafId != null) { cancelAnimationFrame(playbackRafId); playbackRafId = null; }
  updatePlayButton();
});

// ── Add to Queue ──

addQueueBtn.addEventListener("click", () => {
  if (!responseId || videoDuration == null) return;

  // Save edit metadata
  const edits = {
    startTime,
    endTime,
    cutSegments: cutSegments.map(({ id, start, end }) => ({ id, start, end })),
    watermarkEnabled,
    watermarkOpacity,
    watermarkX,
    watermarkY,
    watermarkDataUrl: watermarkEnabled ? watermarkDataUrl : null,
  };

  chrome.storage.local.get(["videoEdits", "videoQueue", "videoResponses"], (result) => {
    // Save edits
    const allEdits = result.videoEdits || {};
    allEdits[responseId] = edits;

    // Find response info for queue entry
    const videos = result.videoResponses || [];
    const resp = videos.find(v => String(v.id) === responseId);

    // Add to queue
    const queue = result.videoQueue || [];
    // Remove existing entry for same response
    const filtered = queue.filter(q => String(q.responseId) !== responseId);
    filtered.push({
      id: Date.now(),
      responseId: parseInt(responseId, 10),
      respondentName: resp?.respondent_name || "Video",
      surveyName: resp?.survey_name || "Survey",
      mediaUrl: resp?.media_url || null,
      addedAt: new Date().toISOString(),
    });

    chrome.storage.local.set({ videoEdits: allEdits, videoQueue: filtered }, () => {
      addQueueBtn.textContent = "Added!";
      addQueueBtn.style.background = "#4ade80";
      addQueueBtn.style.color = "#0a0a14";
      setTimeout(() => {
        addQueueBtn.textContent = "Add to Queue";
        addQueueBtn.style.background = "";
        addQueueBtn.style.color = "";
      }, 2000);
    });
  });
});

// ── Load video from IndexedDB ──

async function init() {
  if (!responseId) {
    loadingState.innerHTML = "<p>No video specified. Open a video from the extension popup.</p>";
    return;
  }

  try {
    // Try to get from IndexedDB first
    let blob = await JottoVideoStore.getVideoBlob(responseId);

    if (!blob) {
      // Fetch from portal
      loadingState.querySelector("p").textContent = "Fetching video from server...";
      const result = await chrome.storage.local.get("videoResponses");
      const videos = result.videoResponses || [];
      const resp = videos.find(v => String(v.id) === responseId);
      if (!resp?.media_url) {
        loadingState.innerHTML = "<p>Video not found. Go back to the extension and try again.</p>";
        return;
      }
      blob = await JottoVideoStore.fetchAndStoreVideo(responseId, resp.media_url);
    }

    const url = URL.createObjectURL(blob);
    video.src = url;
    video.style.display = "";
    loadingState.style.display = "none";
    playBtn.style.display = "";

    video.addEventListener("loadedmetadata", () => {
      videoDuration = video.duration || 0;
      startTime = 0;
      endTime = videoDuration;
      durationLabel.textContent = `${videoDuration.toFixed(1)}s`;
      trimStartInput.value = "0";
      trimStartInput.max = videoDuration;
      trimEndInput.value = videoDuration.toFixed(1);
      trimEndInput.max = videoDuration;

      // Load existing edits if any
      chrome.storage.local.get("videoEdits", (result) => {
        const edits = (result.videoEdits || {})[responseId];
        if (edits) {
          startTime = edits.startTime ?? 0;
          endTime = edits.endTime ?? videoDuration;
          cutSegments = edits.cutSegments || [];
          watermarkEnabled = edits.watermarkEnabled ?? false;
          watermarkOpacity = edits.watermarkOpacity ?? 0.8;
          watermarkX = edits.watermarkX ?? 85;
          watermarkY = edits.watermarkY ?? 15;
          watermarkDataUrl = edits.watermarkDataUrl || null;
        }
        refreshAll();
      });
    });
  } catch (err) {
    console.error("[Jotto Editor] Failed to load video:", err);
    loadingState.innerHTML = `<p>Failed to load video: ${err.message}</p>`;
  }
}

init();
