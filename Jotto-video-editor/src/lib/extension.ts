// ══════════════════════════════════════════════════════════
// Chrome Extension Bridge — click-to-connect handshake
// via postMessage, then communicates over externally_connectable.
// Works on any domain where the extension's connector.js runs.
// ══════════════════════════════════════════════════════════

declare global {
  interface Chrome {
    runtime?: {
      sendMessage: (
        extensionId: string,
        message: Record<string, unknown>,
        callback: (response: Record<string, unknown>) => void
      ) => void;
    };
  }
  // eslint-disable-next-line no-var
  var chrome: Chrome | undefined;
}

type ExtensionResponse = Record<string, unknown>;

const STORAGE_KEY = "jotto_extension_id";

let extensionId: string | null = null;

// Restore from sessionStorage on load (persists across Next.js navigations)
if (typeof window !== "undefined") {
  extensionId = sessionStorage.getItem(STORAGE_KEY);
}

// ── Connection ──

/**
 * Initiate a click-to-connect handshake.
 * Sends a postMessage, waits for the extension's connector.js to reply
 * with its ID, then verifies with a ping.
 */
export function connectToExtension(timeoutMs = 3000): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve(false);
      return;
    }

    const timer = setTimeout(() => {
      window.removeEventListener("message", handler);
      resolve(false);
    }, timeoutMs);

    function handler(event: MessageEvent) {
      if (event.source !== window) return;
      if (event.data?.type !== "jotto-connect-response") return;
      if (!event.data.extensionId) return;

      window.removeEventListener("message", handler);
      clearTimeout(timer);

      extensionId = event.data.extensionId;
      sessionStorage.setItem(STORAGE_KEY, extensionId!);

      // Verify with a ping
      sendToExtension({ type: "ping" })
        .then((resp) => resolve(resp?.ok === true))
        .catch(() => {
          extensionId = null;
          sessionStorage.removeItem(STORAGE_KEY);
          resolve(false);
        });
    }

    window.addEventListener("message", handler);
    window.postMessage({ type: "jotto-connect-request" }, "*");
  });
}

export function disconnectExtension(): void {
  extensionId = null;
  if (typeof window !== "undefined") {
    sessionStorage.removeItem(STORAGE_KEY);
  }
}

export function isConnected(): boolean {
  return extensionId !== null;
}

/**
 * Try to reconnect using a previously stored extension ID.
 * Call this on page load to restore the session silently.
 */
export async function tryReconnect(): Promise<boolean> {
  if (!extensionId) return false;
  try {
    const resp = await sendToExtension({ type: "ping" });
    return resp?.ok === true;
  } catch {
    extensionId = null;
    sessionStorage.removeItem(STORAGE_KEY);
    return false;
  }
}

// ── Messaging ──

function sendToExtension(msg: Record<string, unknown>): Promise<ExtensionResponse> {
  return new Promise((resolve, reject) => {
    if (!extensionId) {
      reject(new Error("Extension not connected"));
      return;
    }
    if (typeof globalThis.chrome?.runtime?.sendMessage !== "function") {
      reject(new Error("Chrome extension API not available"));
      return;
    }
    globalThis.chrome.runtime.sendMessage(extensionId, msg, (response) => {
      if (!response) {
        reject(new Error("No response from extension"));
        return;
      }
      resolve(response);
    });
  });
}

// ── Public API ──

export async function storeVideoInExtension(
  file: File,
  videoId: string,
  title: string
): Promise<ExtensionResponse> {
  const dataUrl = await fileToDataUrl(file);
  return sendToExtension({
    type: "store-video",
    videoId,
    dataUrl,
    metadata: { title },
  });
}

export async function addToExtensionQueue(
  videoId: string,
  editConfig: {
    startTime: number;
    endTime: number;
    cutSegments: Array<{ start: number; end: number }>;
  },
  title: string
): Promise<ExtensionResponse> {
  return sendToExtension({
    type: "add-to-queue",
    videoId,
    editConfig,
    title,
  });
}

export async function getExtensionQueue(): Promise<ExtensionResponse> {
  return sendToExtension({ type: "get-queue" });
}

export async function startExtensionPlayback(): Promise<ExtensionResponse> {
  return sendToExtension({ type: "start-playback" });
}

export async function stopExtensionPlayback(): Promise<ExtensionResponse> {
  return sendToExtension({ type: "stop-playback" });
}

// ── Helpers ──

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
