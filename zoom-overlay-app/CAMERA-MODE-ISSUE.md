# Zoom Camera Mode Rendering Engine — macOS Issue

## Goal

Build a Zoom App that overlays a QR code on the user's camera feed during meetings using the **Zoom Layers API Camera Mode**. Other participants should see the QR code on top of the user's video.

## Architecture

- **Sidebar panel**: Runs inside the Zoom meeting sidebar (Apps tab). User configures QR URL, label, position, size, opacity. Built with Vite + the `@zoom/appssdk` npm package.
- **Camera overlay**: A second WebView that Zoom spawns when `runRenderingContext({ view: "camera" })` is called. It loads the same Home URL as the sidebar. Anything rendered with a transparent background appears on top of the user's camera feed. Other participants see it.

The sidebar sends QR config to the camera view via `sdk.postMessage()` / `sdk.onMessage()`.

## What Works

1. **Sidebar** loads and functions correctly inside Zoom meetings
2. **`zoomSdk.config()`** succeeds in the sidebar (context: `inMeeting`, client: 6.7.6.75444)
3. **`runRenderingContext({ view: "camera" })`** returns `{"message":"Success"}`
4. **`sdk.postMessage()`** from sidebar succeeds (no errors after initial 500ms race)
5. **Immersive mode** (`runRenderingContext({ view: "immersive" })`) works fully:
   - The WebView loads `index.html`
   - JavaScript executes (both `<script type="module">` and regular `<script>` IIFE bundles)
   - `zoomSdk.config()` succeeds in the immersive context (reports `inImmersive`)
   - `onMessage` / `postMessage` communication works bidirectionally
   - QR code renders correctly
   - BUT: immersive mode creates a separate scene/tab ("My Jotto"), it does NOT overlay on the user's camera feed

## What Does NOT Work — Camera Mode

**Camera mode's WebView does not execute any content on macOS.** Specifically:

| What we tried | Result |
|---|---|
| `<script type="module">` (Vite ES module bundle) | No execution. Zero messages back from camera. |
| `<script src="...">` (esbuild IIFE bundle, no module syntax) | No execution. Zero messages back from camera. |
| `<script>` inline code (plain JS, no imports) | No execution. |
| Static HTML/CSS with no JavaScript at all (a `<div>` with `<img>` and `position:fixed`, visible by default) | **Not confirmed yet — currently testing.** |

The camera rendering context reports "Success" when started, but nothing ever renders on the video feed. No JavaScript executes. No messages are ever received from the camera view. The camera WebView appears to be completely non-functional.

## Environment

- **macOS**: Darwin 24.5.0 (Macintosh; Intel Mac OS X 10_15_7)
- **Zoom Client**: 6.7.6.75444 (desktop)
- **Zoom Account**: Paid (Pro)
- **Zoom App Type**: General App with Meetings surface enabled
- **SDK Version**: `@zoom/appssdk` 0.16.0
- **Browser engine in Zoom**: WebKit 605.1.15 (reported via User-Agent: `ZoomWebKit/605.1.15 ZoomApps/1.0`)
- **Both sidebar and immersive views report WebKit** — same UA string

## Zoom Marketplace App Configuration

- **App Type**: General App (Unified Build Flow)
- **Surface**: Meetings (checked) — adds `zoomapp:inmeeting` scope
- **Zoom App SDK APIs enabled**:
  - `runRenderingContext`, `closeRenderingContext`, `postMessage`, `getRunningContext`, `getMeetingContext`
  - Event: `onMessage`
- **Home URL**: ngrok HTTPS URL pointing to an Express server on port 3000
- **Domain allow list**: `ngrok-free.app`
- **OWASP security headers** set on all responses (Strict-Transport-Security, X-Content-Type-Options, Content-Security-Policy, Referrer-Policy)

## SDK API Results

| API | Sidebar | Camera | Immersive |
|---|---|---|---|
| `zoomSdk.config()` | ✅ Success | ❌ Never executes | ✅ Success (context: `inImmersive`) |
| `runRenderingContext({view:"camera"})` | ✅ Returns Success | N/A | N/A |
| `runRenderingContext({view:"immersive"})` | ✅ Returns Success | N/A | N/A |
| `postMessage` | ✅ Succeeds | ❌ Never executes | ✅ Succeeds |
| `onMessage` | ✅ Receives messages from immersive | ❌ Never executes | ✅ Receives messages from sidebar |
| `drawImage` | ❌ `No Permission for this API. [code:80004, reason:app_not_support]` | N/A | Not tested |
| `drawWebView` | ❌ `API hasn't passed marketplace verification. [code:40316]` | N/A | Not tested |

## Zoom SDK Message Format Discovery

Messages between sidebar and rendering contexts are triple-nested on macOS:

```json
{
  "payload": "{\n\t\"message\" : \"{\\\"type\\\":\\\"camera_ready\\\"}\"\n}",
  "timestamp": 1772550964
}
```

To extract the actual data:
1. Parse `msg.payload` (string → object with `.message`)
2. Parse the inner `.message` (string → actual data object)

This differs from the documented format where `msg.message` directly contains the string. Our code handles both formats.

## Key Observations

1. **`runRenderingContext({ view: "camera" })` returns "Success"** — Zoom acknowledges the request but the camera WebView never loads/renders.

2. **Immersive mode proves the code works** — The exact same `index.html`, JS bundles, and SDK logic execute correctly in immersive mode. The issue is specific to camera mode's rendering engine.

3. **Camera mode on macOS uses WebKit** — The sidebar and immersive views both use `ZoomWebKit/605.1.15`. Camera mode presumably uses the same engine but it never produces any output.

4. **The Zoom client may need a "rendering engine" download** — Earlier testing on a free-tier account showed a "Download failed" error for the camera mode rendering engine. The paid account doesn't show this error, but the behavior is identical — camera mode doesn't render.

5. **On other platforms (Windows/Linux), camera mode uses Chromium CEF** — The WebKit-based renderer on macOS may be the root cause.

## Questions for Research

1. **Is camera mode rendering known to be broken on macOS with Zoom client 6.7.x?** Are there known issues or workarounds?

2. **Does camera mode require a specific Zoom client version on macOS?** Is there a minimum version where the camera rendering engine works?

3. **Is there a way to trigger the camera rendering engine download/install?** Clearing `~/Library/Application Support/zoom.us/data/ZoomRendererPlugin*` and restarting didn't help.

4. **Does camera mode work on macOS with Apple Silicon vs Intel?** Our test machine reports `Intel Mac OS X 10_15_7`.

5. **Are there additional Zoom App SDK scopes or marketplace settings required specifically for camera mode?** The immersive mode works without any additional config.

6. **Is there a difference between `runRenderingContext` returning "Success" vs the rendering engine actually loading?** How can we detect that the WebView failed to load?

7. **Can `drawImage` or `drawWebView` be enabled for camera mode without full marketplace verification?** These APIs would let the sidebar push content directly to the camera overlay, bypassing the broken WebView.

8. **Are there any Zoom developer forum posts or GitHub issues about camera mode not working on macOS?**

9. **Does Zoom's official camera mode sample app work on macOS?** The repo `github.com/zoom/zoomapps-cameramode-vuejs` is Zoom's own camera mode demo. If it also fails on macOS, this is a platform-level bug. If it works, something about our app config differs.

10. **How do apps like Popl handle QR overlays on Zoom?** Popl uses virtual backgrounds (static images with QR baked in), not the Layers API. Is there ANY shipping app that uses camera mode on macOS successfully?

## File Structure

```
zoom-overlay-app/
├── index.html              ← Home URL page (loaded by sidebar, camera, and immersive)
├── src/
│   ├── main.js             ← Sidebar logic (ES module, bundled by Vite)
│   ├── camera-standalone.js ← Camera logic (bundled as IIFE by esbuild)
│   ├── camera.js           ← Legacy camera logic (not used)
│   └── styles.css          ← Sidebar styles
├── server.js               ← Express server with OWASP headers
├── vite.config.js          ← Vite config
├── package.json            ← Build: vite + esbuild
└── dist/                   ← Built output served by server.js
    ├── index.html           ← Has: static QR fallback (HTML/CSS only),
    │                          IIFE camera bundle (<script>),
    │                          inline detection script,
    │                          and Vite module bundle (<script type="module">)
    └── assets/
        ├── camera-standalone.js  ← IIFE bundle (70kb, includes Zoom SDK)
        ├── main-*.js             ← ES module bundle (105kb)
        └── main-*.css            ← Sidebar styles
```
