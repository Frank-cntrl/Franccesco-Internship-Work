// Converts any browser-playable video to WebM (VP8) using Canvas + MediaRecorder.
// This runs entirely client-side with no external dependencies.

export interface ConvertProgress {
  phase: "loading" | "probing" | "converting" | "done";
  percent: number;
}

// Check if the browser can actually play this file by trying to load it.
// This is more reliable than checking MIME types since .mov (H.264) plays
// fine in Chrome but has MIME type video/quicktime.
export async function needsConversion(file: File): Promise<boolean> {
  // MP4 and WebM are always fine
  const type = file.type.toLowerCase();
  if (type === "video/mp4" || type === "video/webm") return false;

  // For everything else (.mov, .avi, .mkv, etc.), probe if the browser can play it
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    const url = URL.createObjectURL(file);
    video.src = url;

    const cleanup = () => {
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
    };

    video.onloadedmetadata = () => {
      // Browser can decode this format — no conversion needed
      cleanup();
      resolve(false);
    };

    video.onerror = () => {
      // Browser can't decode — needs conversion
      cleanup();
      resolve(true);
    };

    // Timeout: if metadata doesn't load in 5s, assume it needs conversion
    setTimeout(() => {
      cleanup();
      resolve(true);
    }, 5000);
  });
}

export async function convertToWebM(
  file: File,
  onProgress?: (p: ConvertProgress) => void
): Promise<File> {
  onProgress?.({ phase: "loading", percent: 0 });

  // Create a video element to decode the source
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;

  const srcUrl = URL.createObjectURL(file);
  video.src = srcUrl;

  // Wait for metadata to load
  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error("Cannot read this video format. Try converting to MP4 first."));
    setTimeout(() => reject(new Error("Video load timed out")), 15000);
  });

  const duration = video.duration;
  if (!duration || !isFinite(duration)) {
    URL.revokeObjectURL(srcUrl);
    throw new Error("Cannot determine video duration");
  }

  const width = video.videoWidth;
  const height = video.videoHeight;

  // Set up canvas for frame capture
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  // Use MediaRecorder to encode to WebM (VP8 + Opus)
  const stream = canvas.captureStream(30);

  // Try to capture audio too
  try {
    const audioCtx = new AudioContext();
    const source = audioCtx.createMediaElementSource(video);
    const dest = audioCtx.createMediaStreamDestination();
    source.connect(dest);
    source.connect(audioCtx.destination);
    for (const track of dest.stream.getAudioTracks()) {
      stream.addTrack(track);
    }
  } catch {
    // No audio or audio capture not supported — continue without audio
  }

  // Pick best supported MIME type
  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
    ? "video/webm;codecs=vp8,opus"
    : "video/webm";

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 2_500_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  onProgress?.({ phase: "converting", percent: 0 });

  // Start recording
  recorder.start(100); // collect data every 100ms

  // Play the video and draw frames to canvas
  video.currentTime = 0;
  await video.play();

  await new Promise<void>((resolve) => {
    const drawFrame = () => {
      if (video.ended || video.paused) {
        recorder.stop();
        resolve();
        return;
      }
      ctx.drawImage(video, 0, 0, width, height);
      const percent = Math.min(99, Math.round((video.currentTime / duration) * 100));
      onProgress?.({ phase: "converting", percent });
      requestAnimationFrame(drawFrame);
    };
    video.onended = () => {
      ctx.drawImage(video, 0, 0, width, height);
      recorder.stop();
      resolve();
    };
    drawFrame();
  });

  // Wait for recorder to finish
  await new Promise<void>((resolve) => {
    if (recorder.state === "inactive") {
      resolve();
    } else {
      recorder.onstop = () => resolve();
    }
  });

  URL.revokeObjectURL(srcUrl);

  const blob = new Blob(chunks, { type: "video/webm" });
  const newName = file.name.replace(/\.[^.]+$/, ".webm");
  const converted = new File([blob], newName, { type: "video/webm" });

  onProgress?.({ phase: "done", percent: 100 });
  return converted;
}
