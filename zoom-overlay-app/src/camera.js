// camera.js
// Camera context — receives rendered ImageData from sidebar and draws to video feed

import zoomSdk from "@zoom/appssdk";

const CAPABILITIES = [
  "drawImage", "clearImage", "onMessage", "postMessage",
  "setVideoMirrorEffect",
];

let isDrawing = false;

async function init() {
  try {
    const result = await zoomSdk.config({
      capabilities: CAPABILITIES,
      version: "0.16.25",
    });
    console.log("[CAM] SDK configured, context:", result.runningContext);

    if (result.runningContext !== "inCamera") {
      console.log("[CAM] Not in camera context, exiting");
      return;
    }

    document.body.style.background = "transparent";

    zoomSdk.onMessage((msg) => {
      let data = msg;
      if (typeof data === "string") { try { data = JSON.parse(data); } catch { return; } }
      if (data.payload) data = data.payload;
      if (data.message) data = data.message;

      if (data.type === "draw" && data.imageData) {
        drawToCamera(data.imageData);
      } else if (data.type === "clear") {
        clearCamera();
      }
    });

    console.log("[CAM] Ready, listening for render commands");
  } catch (e) {
    console.error("[CAM] Init failed:", e);
  }
}

async function drawToCamera(imageData) {
  if (isDrawing) return;
  isDrawing = true;
  try {
    await zoomSdk.drawImage({
      imageData,
      x: 0,
      y: 0,
      zIndex: 2,
    });
  } catch (e) {
    console.warn("[CAM] drawImage failed:", e);
  }
  isDrawing = false;
}

async function clearCamera() {
  try {
    await zoomSdk.clearImage();
  } catch (e) {
    console.warn("[CAM] clearImage failed:", e);
  }
}

init();
