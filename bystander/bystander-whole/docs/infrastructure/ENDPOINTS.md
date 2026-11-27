# Witness Infrastructure Endpoints

**Last updated:** 2026-02-04
**Status:** Production

---

## Production Endpoints

| Service | URL | Type | Cloudflare Project |
|---------|-----|------|-------------------|
| **Backend API** | `https://api.witness.video` | Workers | `witness-backend` |
| **Web Viewer** | `https://witness.video` | Pages | `witness` |

---

## Legacy Endpoints (Deprecated)

These auto-generated URLs still work but should not be used in new code:

| Service | Legacy URL | Status |
|---------|------------|--------|
| Backend API | `https://YOUR_WORKERS_DEV.workers.dev` | Deprecated - use api.witness.video |
| Web Viewer | `https://witness-8nz.pages.dev` | Deprecated - use witness.video |

---

## API Reference

### Health Check
```
GET https://api.witness.video/health

Response:
{
  "status": "healthy",
  "timestamp": 1770230654165,
  "service": "witness-backend",
  "checks": {
    "database": true,
    "storage": true,
    "auth": true
  }
}
```

### Auth Endpoints
- `POST /auth/signup` - Register new user
- `POST /auth/login` - Login
- `POST /auth/refresh` - Refresh token
- `POST /auth/logout` - Logout
- `POST /auth/change-password` - Change password
- `POST /auth/recover` - Verify recovery key
- `POST /auth/reset-password` - Reset password with token

### Video Endpoints (Authenticated)
- `GET /videos` - List user's videos
- `POST /videos/start` - Start new video upload
- `PUT /videos/:id/chunks/:index` - Upload chunk
- `POST /videos/:id/complete` - Mark upload complete
- `GET /videos/:id/chunks/:index` - Download chunk

### Inbox Endpoints (Trusted Contacts)
- `POST /inboxes` - Create inbox
- `GET /inboxes/:id/videos` - List inbox videos
- `GET /inboxes/:id/videos/:videoId/chunks` - Get video chunk list
- `GET /inboxes/:id/videos/:videoId/chunks/:index` - Download chunk

### Share Endpoints (Web Viewer)
- `GET /shares/:token/info` - Get share info (public)
- `POST /shares/:token/claim` - Claim share (authenticated)
- `GET /shares/mine` - List claimed shares (authenticated)

---

## CORS Configuration

Allowed origins:
- `https://witness.video`
- `https://www.witness.video`
- `https://witness-8nz.pages.dev` (transitional)
- `http://localhost:3000` (dev)
- `http://localhost:8787` (dev)
- `http://localhost:5500` (dev)

---

## DNS Configuration

Domain: `witness.video` (Cloudflare DNS)

| Record | Type | Target |
|--------|------|--------|
| `witness.video` | CNAME | Pages project |
| `api.witness.video` | Custom Domain | Workers project |

---

## Deployment

### Backend (Workers)
```bash
cd witness-validation/backend
wrangler deploy
```

### Web Viewer (Pages)
Push to `main` branch triggers automatic deployment, or manually in Cloudflare Dashboard.

---

## Environment Variables / Secrets

### Backend Workers Secrets
Set via `wrangler secret put <NAME>`:

| Secret | Purpose |
|--------|---------|
| `JWT_SECRET` | JWT signing (min 32 chars) |
| `SHARING_SECRET` | HMAC email verification (min 32 chars) |

### Backend Bindings
Configured in `wrangler.toml`:

| Binding | Type | Name |
|---------|------|------|
| `WITNESS_DB` | D1 | `witness-db` |
| `CHUNKS_BUCKET` | R2 | `witness-videos` |
