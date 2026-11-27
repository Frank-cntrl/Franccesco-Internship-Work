# Jotto QR Overlay — Zoom App

A Zoom App that overlays a configurable QR code on your video feed using the Zoom Layers API + Camera Mode. Built for displaying Jotto survey QR codes during Zoom meetings.

## How It Works

- **Side panel** (runs in Zoom sidebar): Configure the QR code URL, label, position, size, and opacity
- **Camera overlay** (rendered on your video): Displays the QR code on top of your webcam feed — other participants see it

The two views communicate via the Zoom Apps SDK `postMessage` / `onMessage` API.

## Prerequisites

- [Node.js](https://nodejs.org/) (v18+)
- [ngrok](https://ngrok.com/)
- A Zoom account (Pro or higher recommended for better resolution)
- A **Zoom App** registered on the Zoom Marketplace (see setup below)

## Quick Start

```bash
cd zoom-overlay-app
npm install
npm run dev
```

In a separate terminal:
```bash
ngrok http 3000
```

Copy the ngrok HTTPS URL — you'll need it for the Zoom Marketplace app config.

## Zoom Marketplace App Setup

Zoom merged the "Zoom Apps" type into **General App** via their Unified Build Flow.
You create a General App and then enable in-meeting features.

### 1. Create the App

1. Go to [marketplace.zoom.us](https://marketplace.zoom.us/) and sign in with an **admin** Zoom account
2. Click the **Develop** dropdown (top-right) → **Build App**
3. Choose **General App** → click **Create**
4. Name it (e.g., "Jotto QR Overlay")

### 2. Enable In-Meeting (Zoom App SDK) Surface

This is the key step that turns a General App into a Zoom App with overlay capabilities:

1. Go to **Build your app** → **Features** → **Surface**
2. Under **"Select where to use your app"**, check the **Meetings** checkbox
3. This automatically adds the `zoomapp:inmeeting` scope to your Scopes tab

### 3. Configure the Zoom App SDK APIs

Once Meetings is enabled, a **Zoom App SDK** section appears under Features.
Click **+ Add APIs** and enable:

**APIs:**
- `runRenderingContext`
- `closeRenderingContext`
- `postMessage`
- `getRunningContext`
- `getMeetingContext`

**Events:**
- `onMessage`

### 4. Configure Credentials & URLs

Under **App Credentials**:

| Field | Value |
|-------|-------|
| Home URL | `https://YOUR-NGROK-URL.ngrok-free.app` |
| Redirect URL for OAuth | `https://YOUR-NGROK-URL.ngrok-free.app` |

Under **OAuth allow list**, add:
- `https://YOUR-NGROK-URL.ngrok-free.app`

Under **Domain allow list**, add:
- `ngrok-free.app`

### 5. Fill in Required Info

Under **Information**, fill in:
- App name, short description, long description
- Developer name and email

### 6. Install & Test

1. In the Marketplace, click **Add** on your app to install it to your account
2. Ignore any redirect error (we don't handle the OAuth callback — the app still installs)
3. Open the Zoom desktop client
4. Join or start a meeting
5. Go to **Apps** tab → find "Jotto QR Overlay"
6. The side panel loads → configure your QR code → click **Show QR Code**

## Project Structure

```
zoom-overlay-app/
├── index.html          ← Side panel (loads in Zoom sidebar)
├── camera.html         ← Camera overlay (renders on your video)
├── src/
│   ├── main.js         ← Side panel logic (SDK init, config, postMessage)
│   ├── camera.js       ← Camera view logic (receives config, renders QR)
│   └── styles.css      ← Side panel styles
├── vite.config.js      ← Multi-page Vite config
├── package.json
└── README.md
```

## Browser Testing

You can preview the UI outside of Zoom by running `npm run dev` and opening:
- `http://localhost:3000` — side panel UI (SDK won't connect, but QR preview works)
- `http://localhost:3000/camera.html` — camera view (falls back to demo QR code)

The Layers API / Camera Mode features only work inside the Zoom desktop client.

## Key Limitations

- **Desktop only** — Layers API is not fully supported on mobile
- **Resolution** — 720p on Pro accounts, up to 1024p on Business/Corporate
- **Camera view uses CEF** — no browser DevTools; debug via postMessage to sidebar
- **App review** — Zoom manually reviews Marketplace apps (up to 48 hours) before public listing

## Next Steps

- [ ] Connect to Jotto API to dynamically generate QR codes per survey
- [ ] Add QR code style options (colors, logo embed)
- [ ] Add animation support (fade in/out, slide)
- [ ] Handle Zoom App OAuth callback properly (for production)
- [ ] Token refresh for long meetings
