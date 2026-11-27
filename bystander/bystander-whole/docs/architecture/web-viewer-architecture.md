# Web Viewer Architecture

> **SUPERSEDED**: This document has been superseded by [048-web-viewer-auth-design.md](./048-web-viewer-auth-design.md) as of 2026-02-03.
>
> Key changes in the new design:
> - **Invitation-based model** replaces "first to claim" (security vulnerability)
> - **HMAC-SHA256 with server secret** for email hash (rainbow table resistant)
> - **Sharer name in video metadata blob** (not stored separately)
> - **Share tokens** replace direct inbox_id access
>
> This document is retained for historical reference only. Do not use for implementation.

**Status**: ~~Design proposal~~ **SUPERSEDED**
**Last updated**: 2026-02-02
**Author**: Architecture review
**Superseded by**: [048-web-viewer-auth-design.md](./048-web-viewer-auth-design.md)

---

## Executive Summary

The web viewer allows trusted contacts (family, lawyers) to view shared videos in a browser without installing an app. The contact receives a share link, opens it in their browser, and the video decrypts and plays locally. The decryption key never touches our server.

This document covers the architecture for enabling this flow while maintaining end-to-end encryption and protecting against common web security threats.

---

## Table of Contents

1. [Overview](#overview)
2. [Share Link Format](#share-link-format)
3. [Web Viewer Tech Stack](#web-viewer-tech-stack)
4. [Decryption Flow](#decryption-flow)
5. [Video Playback Approach](#video-playback-approach)
6. [API Additions](#api-additions)
7. [Security Measures](#security-measures)
8. [Threat Model](#threat-model)
9. [Build Estimate](#build-estimate)
10. [Open Questions](#open-questions)

---

## Overview

### Current State

The existing backend (`witness-validation/backend/src/index.ts`) provides:
- Chunk upload endpoint (`POST /upload`)
- Chunk download endpoint (`GET /chunk/{videoId}/{chunkIndex}`)
- List endpoints (`GET /list`, `GET /list/{videoId}`)
- Basic API key authentication (for uploads only)

The ship-readiness review (`SHIP-READINESS-REVIEW.md`) identifies the web viewer as a critical missing component for the contact access flow.

### What We're Building

A browser-based viewer where:
1. Contact receives a share link via text/email/Signal
2. Contact opens link in browser (no app install)
3. Contact authenticates (account login or PIN)
4. Video decrypts and plays in browser
5. Decryption key never leaves the client

### Design Principles

1. **Key never touches server** - The video key must be transmitted in the URL fragment or derived client-side
2. **Defense in depth** - Multiple layers: HTTPS, CSP, authentication, encryption
3. **Works everywhere** - Mobile Safari, Chrome, Firefox, Edge on desktop and mobile
4. **Fail closed** - If something goes wrong, deny access rather than leak data

---

## Share Link Format

### Option A: Authenticated Link (Recommended for MVP)

Contact must have a Witness account. The wrapped video key is stored server-side.

```
https://view.witness.app/v/{videoId}
```

**Flow:**
1. Contact clicks link
2. Browser loads web viewer
3. Contact logs in (if not already)
4. Client fetches wrapped video key from server
5. Client unwraps key using contact's private key
6. Video decrypts and plays

**Pros:**
- No key in URL (can't be leaked via referrer, screenshots, etc.)
- Revocable access (delete wrapped key from server)
- Works with existing contact/share model

**Cons:**
- Requires contact to have account
- Extra step for new contacts (must accept invite first)

### Option B: Key-in-Fragment Link (For Anonymous Sharing, Post-MVP)

For sharing with people who don't have accounts.

```
https://view.witness.app/v/{videoId}#{encodedKey}
```

The fragment (`#...`) is never sent to the server per HTTP spec. Browser extracts the key client-side.

**Example:**
```
https://view.witness.app/v/abc123#bWFzdGVyS2V5QmFzZTY0RW5jb2RlZA
```

**Security considerations for key-in-fragment:**
- Fragment appears in browser history
- May appear in screenshots
- Could be extracted by malicious browser extensions
- Cannot revoke access once link is shared
- Requires additional PIN protection to mitigate

**Recommendation:** Start with Option A (authenticated). Consider Option B post-MVP if anonymous sharing becomes a validated need.

### URL Encoding

For Option B, the key should be:
1. Base64url encoded (URL-safe variant, no padding)
2. Optionally wrapped with a PIN-derived key for second factor

```
Fragment format: {base64url_encoded_wrapped_key}
If PIN protected: {base64url_encoded_key}.{base64url_nonce}.pin
```

---

## Web Viewer Tech Stack

### Recommended: Vanilla JS + Web Components

**Rationale:**
- No framework bloat (smaller bundle = faster load = less attack surface)
- Web Crypto API provides all needed primitives natively
- libsodium.js only for X25519 key unwrapping (not natively supported)
- Easier to audit for security

### Stack Components

| Component | Technology | Rationale |
|-----------|------------|-----------|
| Hosting | Cloudflare Pages | Same account as Workers, free, global CDN |
| Framework | None (vanilla JS) | Security: minimal dependencies |
| Key unwrapping | libsodium.js | X25519/XChaCha20-Poly1305 not in WebCrypto |
| Chunk decryption | WebCrypto API | Native AES-256-GCM support |
| Video playback | MediaSource Extensions | Streaming playback of decrypted chunks |
| Fallback playback | Blob URL | For browsers without MSE |
| UI components | Custom elements | No external dependencies |

### File Structure

```
web-viewer/
├── index.html
├── styles.css
├── src/
│   ├── main.js          # Entry point, routing
│   ├── auth.js          # Login, session management
│   ├── crypto.js        # Decryption, key handling
│   ├── player.js        # Video playback
│   ├── api.js           # Backend communication
│   └── components/
│       ├── login-form.js
│       ├── video-list.js
│       └── video-player.js
├── lib/
│   └── sodium.min.js    # libsodium.js (vendored for SRI)
└── _headers             # Cloudflare Pages headers (CSP, etc.)
```

### Bundle Size Target

| Resource | Size | Notes |
|----------|------|-------|
| HTML/CSS/JS | < 50 KB | Minified, gzipped |
| libsodium.js | ~180 KB | Gzipped; lazy-load if possible |
| **Total** | < 250 KB | Fast load on mobile networks |

---

## Decryption Flow

### For Authenticated Contacts (Option A)

```
1. Contact opens https://view.witness.app/v/{videoId}
   │
2. Is contact logged in?
   │── No → Redirect to /login?next=/v/{videoId}
   │        └── After login, redirect back
   │
3. Fetch video metadata from backend
   │   GET /videos/{videoId}
   │   Response: { total_chunks, created_at, ... }
   │
4. Fetch wrapped video key
   │   GET /shares/{videoId}/key
   │   Response: { wrapped_key: "base64..." }
   │
5. Load contact's private key from session
   │   (Decrypted at login, held in memory or sessionStorage encrypted)
   │
6. Unwrap video key using libsodium
   │   videoKey = crypto_box_seal_open(wrappedKey, publicKey, privateKey)
   │
7. For each chunk (streaming or batch):
   │   a. Fetch encrypted chunk
   │      GET /videos/{videoId}/chunks/{i}
   │      Response: raw binary (nonce || ciphertext)
   │   │
   │   b. Derive chunk key
   │      chunkKey = HKDF(videoKey, "witness-chunk-{i}")
   │   │
   │   c. Parse nonce and ciphertext
   │      nonce = chunk[0:12]
   │      ciphertext = chunk[12:]
   │   │
   │   d. Decrypt using WebCrypto
   │      plaintext = AES-GCM-decrypt(chunkKey, nonce, ciphertext)
   │   │
   │   e. Feed to video player
   │
8. Video plays
```

### Key Handling in Browser

**CRITICAL: Keys must be handled carefully in the browser environment.**

| Key | Storage | Lifetime |
|-----|---------|----------|
| Contact's private key | Memory only (variable) | Until tab close |
| Video key | Memory only (variable) | Until tab close |
| Chunk keys | Derived on demand, discarded | Immediate |

**What we DON'T do:**
- Store unencrypted keys in localStorage (survives tab close)
- Store unencrypted keys in sessionStorage (accessible to XSS)
- Log keys to console (devtools exposure)
- Include keys in error reports

**Acceptable storage pattern:**
```javascript
// Encrypt private key with session-specific random key
const sessionKey = crypto.getRandomValues(new Uint8Array(32));
const encryptedPrivateKey = await encrypt(privateKey, sessionKey);
sessionStorage.setItem('epk', base64Encode(encryptedPrivateKey));
// sessionKey only exists in memory variable
// If XSS accesses sessionStorage, they get encrypted blob
// sessionKey is lost on page reload (acceptable tradeoff for security)
```

### HKDF Implementation

WebCrypto supports HKDF natively:

```javascript
async function deriveChunkKey(videoKey, chunkIndex) {
    const baseKey = await crypto.subtle.importKey(
        'raw',
        videoKey,
        'HKDF',
        false,
        ['deriveBits']
    );

    const info = new TextEncoder().encode(`witness-chunk-${chunkIndex}`);

    const derivedBits = await crypto.subtle.deriveBits(
        {
            name: 'HKDF',
            hash: 'SHA-256',
            salt: new Uint8Array(32), // Empty salt per spec
            info: info
        },
        baseKey,
        256 // 32 bytes
    );

    return new Uint8Array(derivedBits);
}
```

---

## Video Playback Approach

### Option 1: MediaSource Extensions (MSE) - Recommended

Stream decrypted chunks to video element as they're decrypted.

**Pros:**
- Progressive playback (video starts before all chunks downloaded)
- Memory efficient (don't need entire video in RAM)
- Seek support (with some complexity)

**Cons:**
- Complex implementation
- Browser support varies (Safari has quirks)
- fMP4 container required (current chunks may be raw)

```javascript
class DecryptingPlayer {
    constructor(videoElement, videoKey, chunkUrls) {
        this.video = videoElement;
        this.videoKey = videoKey;
        this.chunkUrls = chunkUrls;
        this.mediaSource = new MediaSource();
        this.video.src = URL.createObjectURL(this.mediaSource);
    }

    async play() {
        await new Promise(resolve => {
            this.mediaSource.addEventListener('sourceopen', resolve, { once: true });
        });

        const sourceBuffer = this.mediaSource.addSourceBuffer('video/mp4; codecs="avc1.640029,mp4a.40.2"');

        for (let i = 0; i < this.chunkUrls.length; i++) {
            const encrypted = await fetch(this.chunkUrls[i]).then(r => r.arrayBuffer());
            const decrypted = await this.decryptChunk(encrypted, i);

            await new Promise(resolve => {
                sourceBuffer.addEventListener('updateend', resolve, { once: true });
                sourceBuffer.appendBuffer(decrypted);
            });
        }

        this.mediaSource.endOfStream();
    }

    async decryptChunk(encrypted, index) {
        const chunkKey = await deriveChunkKey(this.videoKey, index);
        const nonce = new Uint8Array(encrypted, 0, 12);
        const ciphertext = new Uint8Array(encrypted, 12);

        const cryptoKey = await crypto.subtle.importKey(
            'raw', chunkKey, 'AES-GCM', false, ['decrypt']
        );

        return crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: nonce },
            cryptoKey,
            ciphertext
        );
    }
}
```

### Option 2: Blob URL (Simpler Fallback)

Download all chunks, decrypt, concatenate, create blob URL.

**Pros:**
- Simple implementation
- Works in all browsers
- Reliable seeking

**Cons:**
- Must download entire video before playback
- High memory usage (entire video in RAM)
- Poor UX for long videos

```javascript
async function playVideoSimple(videoElement, videoKey, chunkUrls) {
    const decryptedChunks = [];

    for (let i = 0; i < chunkUrls.length; i++) {
        const encrypted = await fetch(chunkUrls[i]).then(r => r.arrayBuffer());
        const decrypted = await decryptChunk(encrypted, videoKey, i);
        decryptedChunks.push(decrypted);
    }

    const blob = new Blob(decryptedChunks, { type: 'video/mp4' });
    videoElement.src = URL.createObjectURL(blob);
}
```

### Recommendation: Hybrid Approach

1. Try MSE first (for streaming experience)
2. Fall back to Blob URL if MSE fails
3. Show download progress during decryption

```javascript
async function playVideo(videoElement, videoKey, chunkUrls) {
    if ('MediaSource' in window && MediaSource.isTypeSupported('video/mp4; codecs="avc1.640029"')) {
        try {
            return await playWithMSE(videoElement, videoKey, chunkUrls);
        } catch (e) {
            console.warn('MSE playback failed, falling back', e);
        }
    }
    return await playWithBlob(videoElement, videoKey, chunkUrls);
}
```

### Video Container Format Consideration

**Current implementation** (from stack-video-encryption.md): Chunks contain H.264/AAC data with nonce prepended.

**For MSE playback**: Chunks need to be valid fMP4 (fragmented MP4) segments.

**Options:**
1. **Mobile app produces fMP4 chunks** - Best performance, requires app changes
2. **Server transmuxes on download** - Adds processing, breaks E2E purity
3. **Browser transmuxes** - Possible with mux.js, adds bundle size (~100KB)
4. **Use Blob URL only** - Simpler, works with raw H.264

**Recommendation:** For MVP, use Blob URL approach. Consider MSE with fMP4 chunks in v2 if video length/UX demands it.

---

## API Additions

### New Endpoints Required

#### GET /videos/{videoId} (Modify existing)

Return video metadata for authorized viewers.

**Authorization:** Bearer token (contact must be logged in)

**Access check:** Contact must have a share record for this video

**Response (200):**
```json
{
    "video_id": "uuid",
    "total_chunks": 15,
    "created_at": 1706640000,
    "duration_seconds": 127,
    "shared_by": "Mom" // Optional
}
```

**Errors:**
- 401: Not authenticated
- 403: Not authorized to view this video
- 404: Video not found

#### GET /videos/{videoId}/key

Get the wrapped video key for the current user.

**Authorization:** Bearer token

**Response (200):**
```json
{
    "wrapped_key": "base64-encoded-sealed-box"
}
```

**Errors:**
- 401: Not authenticated
- 403: No share exists for this user+video
- 404: Video not found

#### GET /videos/{videoId}/chunks/{index}

Download an encrypted chunk.

**Authorization:** Bearer token

**Access check:** Contact must have a share record

**Response (200):** Binary data (application/octet-stream)
- Content: `nonce (12 bytes) || ciphertext || tag (16 bytes)`
- Headers:
  - `Content-Length: {size}`
  - `Content-Type: application/octet-stream`
  - `X-Chunk-Index: {index}`

**Errors:**
- 401: Not authenticated
- 403: Not authorized
- 404: Chunk not found

### Authentication for Web Viewer

#### Option A: Session Tokens (Recommended)

Use existing JWT/session system from MVP-BUILD-SPEC.

```
POST /login → Returns session_token
All subsequent requests: Authorization: Bearer {session_token}
```

#### Option B: Additional PIN for Share Links (Post-MVP)

For key-in-fragment anonymous links, add PIN protection:

```
1. Sharer sets PIN when creating share
2. PIN is NOT stored server-side (we can't verify it)
3. Video key is wrapped with PIN-derived key before encoding in URL
4. Viewer enters PIN → derives same key → unwraps video key
```

**Key wrapping with PIN:**
```javascript
// When creating share link
const pinKey = await deriveKeyFromPin(pin, videoId); // Use videoId as salt
const wrappedForUrl = await encrypt(videoKey, pinKey);
const url = `https://view.witness.app/v/${videoId}#${base64url(wrappedForUrl)}`;

// When viewing
const pin = await promptForPin();
const pinKey = await deriveKeyFromPin(pin, videoId);
const videoKey = await decrypt(wrappedFromUrl, pinKey);
```

This provides a second factor that even intercepting the URL doesn't bypass.

---

## Security Measures

### Content Security Policy (CSP)

Strict CSP to prevent XSS and data exfiltration:

```
Content-Security-Policy:
    default-src 'none';
    script-src 'self';
    style-src 'self';
    img-src 'self' data:;
    media-src blob:;
    connect-src https://api.witness.app;
    frame-ancestors 'none';
    base-uri 'none';
    form-action 'self';
```

**Explanation:**
- `default-src 'none'` - Deny everything by default
- `script-src 'self'` - Only load scripts from our origin (no inline, no CDN)
- `connect-src` - Only allow API calls to our backend
- `media-src blob:` - Allow blob URLs for decrypted video
- `frame-ancestors 'none'` - Prevent framing (clickjacking)

**Note:** No `unsafe-inline` or `unsafe-eval`. All JS must be in files.

### Additional Headers

```
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
X-XSS-Protection: 0  # Deprecated; CSP is better
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), microphone=(), geolocation=()
Strict-Transport-Security: max-age=31536000; includeSubDomains; preload
```

### Subresource Integrity (SRI)

Pin hashes for libsodium.js:

```html
<script src="/lib/sodium.min.js"
        integrity="sha384-{computed-hash}"
        crossorigin="anonymous"></script>
```

### Input Validation

All server responses validated before use:

```javascript
function validateVideoMeta(data) {
    if (typeof data.video_id !== 'string' || !isUUID(data.video_id)) {
        throw new Error('Invalid video_id');
    }
    if (typeof data.total_chunks !== 'number' || data.total_chunks < 1) {
        throw new Error('Invalid total_chunks');
    }
    // etc.
}
```

### XSS Prevention

1. **No innerHTML** - Use textContent or DOM APIs
2. **No eval** - CSP blocks it anyway
3. **No document.write** - CSP blocks it
4. **Template sanitization** - If templating needed, use safe escaping

```javascript
// BAD
element.innerHTML = `<p>${userInput}</p>`;

// GOOD
const p = document.createElement('p');
p.textContent = userInput;
element.appendChild(p);
```

### Memory Handling

Clear sensitive data when done:

```javascript
function clearKey(key) {
    if (key instanceof Uint8Array) {
        crypto.getRandomValues(key); // Overwrite with random
    }
}

// Usage
try {
    const videoKey = unwrapKey(wrapped, privateKey);
    await playVideo(videoElement, videoKey, chunks);
} finally {
    clearKey(videoKey);
}
```

**Note:** JavaScript garbage collection means we can't guarantee memory is cleared. This is defense in depth, not a guarantee.

---

## Threat Model

### What We Protect Against

| Threat | Protection | Effectiveness |
|--------|------------|---------------|
| Server compromise | E2E encryption; server never has video key | Strong |
| Network interception (MITM) | HTTPS + HSTS + certificate pinning (future) | Strong |
| XSS injection | Strict CSP, no inline scripts, input validation | Strong |
| Clickjacking | X-Frame-Options, CSP frame-ancestors | Strong |
| URL leakage (key-in-fragment) | Fragment not sent to server; but visible in history | Partial |
| Malicious browser extension | N/A - extensions can read page memory | Cannot protect |
| Compromised device | N/A - device has access to decrypted video | Cannot protect |
| Screenshot/screen recording | N/A - user controls their device | Cannot protect |
| Share link forwarded to wrong person | PIN protection (Option B), authenticated links (Option A) | Partial |

### What We Cannot Protect Against

| Threat | Why | Mitigation |
|--------|-----|------------|
| Browser memory inspection | JS has no control over memory | Short key lifetime; clear when done |
| Browser extensions | Full page access by design | Warn users about extension risk |
| Compromised browser | Root access to rendering process | Out of scope; recommend known browsers |
| User screenshots video | Their screen, their choice | DRM not applicable; against mission |
| User downloads and re-shares | Once decrypted, it's theirs | Legal agreements; watermarking (future) |
| Law enforcement with court order | Access is granted via proper credentials | By design; we're evidence platform |

### Key Security Boundary

**The browser tab is the trust boundary.** Once video is decrypted:
- User can screenshot
- User can record screen
- User can download
- User can share

This is intentional. We're an evidence platform, not a DRM system. The goal is ensuring only authorized contacts CAN access, not preventing them from doing what they want with access they legitimately have.

### Attack Scenarios

#### Scenario 1: XSS on view.witness.app

**Attack:** Attacker finds XSS vulnerability, injects script to steal video key.

**Mitigations:**
1. Strict CSP prevents inline scripts
2. No `eval`, `innerHTML`, or `document.write`
3. All user input sanitized
4. Keys held in closure variables, not global scope
5. Regular security audits

**Residual risk:** Low, if CSP is properly configured.

#### Scenario 2: Phishing to steal login

**Attack:** Attacker creates fake view.witness.app to capture credentials.

**Mitigations:**
1. HSTS preload (browsers refuse HTTP)
2. Warn users to check URL
3. Future: WebAuthn/passkeys instead of passwords

**Residual risk:** Medium; depends on user vigilance.

#### Scenario 3: URL theft for key-in-fragment links

**Attack:** Attacker sees share link (shoulder surfing, screenshot, history).

**Mitigations:**
1. Use authenticated links (Option A) instead of key-in-fragment
2. If using Option B, require PIN as second factor
3. Links should be single-use or time-limited

**Residual risk:** Medium for Option B; Low for Option A.

#### Scenario 4: Malicious browser extension

**Attack:** Extension reads page memory, extracts video key.

**Mitigations:**
1. Cannot technically prevent
2. Warn users: "Disable extensions or use incognito for sensitive videos"
3. Future: Consider Electron app for sensitive use cases

**Residual risk:** High for users with untrusted extensions. Accept as out of scope.

---

## Build Estimate

### Components to Build

| Component | Complexity | Effort | Dependencies |
|-----------|------------|--------|--------------|
| Web viewer shell (HTML/CSS) | Low | 0.5 day | None |
| Login/auth flow | Medium | 1 day | Backend auth endpoints |
| Video list page | Low | 0.5 day | Backend list endpoints |
| Crypto module (key unwrap + decrypt) | High | 2 days | libsodium.js integration |
| Video player (Blob URL approach) | Medium | 1 day | Crypto module |
| Video player (MSE upgrade) | High | 2 days | Blob player working |
| Backend: share key endpoint | Low | 0.5 day | Existing auth |
| Backend: chunk download auth | Medium | 1 day | Share access checks |
| Security hardening (CSP, headers) | Medium | 0.5 day | Working viewer |
| Testing (browsers, devices) | Medium | 1 day | All components |

### Phase Breakdown

**Phase 1: Basic Viewer (4-5 days)**
- Login page
- Video list
- Blob URL playback (download all, then play)
- Basic CSP

**Phase 2: Streaming Playback (2-3 days)**
- MediaSource Extensions
- Progressive decryption
- Better UX for long videos

**Phase 3: Security Hardening (1-2 days)**
- Full CSP audit
- SRI for all scripts
- Penetration testing prep
- Documentation

### Total Estimate

| Phase | Effort |
|-------|--------|
| Phase 1 (MVP) | 4-5 days |
| Phase 2 (Enhanced) | 2-3 days |
| Phase 3 (Hardened) | 1-2 days |
| **Total** | **7-10 days** |

### Recommended MVP Scope

For initial launch, implement:
1. Authenticated viewer (Option A) only
2. Blob URL playback (simpler, more reliable)
3. Strict CSP from day 1
4. Mobile-first responsive design

Defer to post-MVP:
- Key-in-fragment anonymous links (Option B)
- MSE streaming playback
- PIN as second factor

---

## Open Questions

### Technical

1. **Chunk format**: Are current chunks valid fMP4 segments or raw H.264? If raw, MSE won't work without transmuxing.

2. **Codec detection**: How do we know the video codec for MediaSource initialization? Should be stored in video metadata.

3. **Session duration**: How long should web sessions last? 24 hours? Until tab close? Indefinite with refresh tokens?

4. **Offline support**: Should viewer work offline with cached encrypted chunks? (Service Worker + IndexedDB)

### Product

5. **Download option**: Should contacts be able to download the decrypted video? (Probably yes; they could screen record anyway.)

6. **Multi-video playback**: Play through all shared videos, or one at a time?

7. **Expiring shares**: Should share links expire? If so, how long?

### Security

8. **Rate limiting**: How do we prevent brute-forcing share PINs (if Option B)?

9. **Audit logging**: Do we log video access events? (Creates metadata, but useful for owner visibility.)

10. **Revoking access**: If contact is removed, do we regenerate all video keys? (Current design: revoked contacts keep access to already-shared videos.)

---

## Summary

The web viewer architecture:

1. **Prioritizes security** with strict CSP, E2E encryption, and key-in-client-only design
2. **Works without app install** using standard web technologies
3. **Supports mobile and desktop** with responsive design and broad browser compatibility
4. **Maintains E2E guarantees** - server never sees unencrypted video or video keys
5. **Builds on existing infrastructure** - Cloudflare Pages + Workers + R2

The recommended approach for MVP:
- Authenticated contacts only (no anonymous links)
- Blob URL playback (download all chunks, then play)
- Strict security from day 1

This can be built in approximately 5 days for basic functionality, with another 5 days for enhanced streaming and hardening.

---

## Appendix A: Browser Support Matrix

| Feature | Chrome 90+ | Firefox 90+ | Safari 15+ | Edge 90+ |
|---------|------------|-------------|------------|----------|
| WebCrypto AES-GCM | Yes | Yes | Yes | Yes |
| WebCrypto HKDF | Yes | Yes | Yes | Yes |
| MediaSource Extensions | Yes | Yes | Partial* | Yes |
| libsodium.js | Yes | Yes | Yes | Yes |
| Blob URLs for video | Yes | Yes | Yes | Yes |

*Safari MSE has codec restrictions; always test fMP4 playback.

## Appendix B: Sample CSP Header

```
Content-Security-Policy: default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; media-src blob:; connect-src https://api.witness.app; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'
```

Note: `wasm-unsafe-eval` required for libsodium.js WASM module.

## Appendix C: API Response Schemas

### GET /videos/{videoId}
```typescript
interface VideoMetadata {
    video_id: string;       // UUID
    total_chunks: number;   // >= 1
    created_at: number;     // Unix timestamp
    duration_seconds?: number;
    shared_by?: string;     // Display name if allowed
}
```

### GET /videos/{videoId}/key
```typescript
interface WrappedKeyResponse {
    wrapped_key: string;    // Base64-encoded sealed box
}
```

### GET /shared
```typescript
interface SharedVideosResponse {
    videos: Array<{
        video_id: string;
        wrapped_key: string;
        shared_at: number;
        total_chunks: number;
        shared_by_name?: string;
    }>;
}
```
