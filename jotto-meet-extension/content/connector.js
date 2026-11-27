// ══════════════════════════════════════════════════════════
// Connector — listens for postMessage handshake from the
// Jotto web app and responds with this extension's ID.
// Runs in ISOLATED world on any page that needs to connect.
// ══════════════════════════════════════════════════════════

window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  if (event.data?.type !== "jotto-connect-request") return;

  // Respond with our extension ID so the page can use externally_connectable
  window.postMessage(
    {
      type: "jotto-connect-response",
      extensionId: chrome.runtime.id,
      version: chrome.runtime.getManifest().version,
    },
    "*"
  );
});
