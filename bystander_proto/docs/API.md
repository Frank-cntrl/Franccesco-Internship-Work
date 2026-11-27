# Jotto API Documentation

Base URL: `https://bystander-o8pr.onrender.com`

## Authentication

Protected endpoints require a JWT token in the header:
```
Authorization: Bearer <token>
```
Tokens expire after 30 days. Get one from `/auth/register` or `/auth/login`.

---

## Auth Endpoints (Public)

### POST /auth/register

Create a new user account.

**Request:**
```json
{
  "email": "user@example.com",
  "password": "securepassword",
  "displayName": "John Doe"
}
```

**Response (201):**
```json
{
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "display_name": "John Doe"
  },
  "token": "eyJhbG..."
}
```

**Errors:** `409` — email already registered

---

### POST /auth/login

Log in and get a token.

**Request:**
```json
{
  "email": "user@example.com",
  "password": "securepassword"
}
```

**Response (200):**
```json
{
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "display_name": "John Doe"
  },
  "token": "eyJhbG..."
}
```

**Errors:** `401` — invalid credentials

---

### POST /auth/checkin

Update the dead-man's switch timer. Call this periodically to prevent auto-wipe.

**Auth:** Required

**Request:** empty body

**Response (200):**
```json
{
  "status": "checked in"
}
```

---

## Contacts Endpoints (Protected)

All require `Authorization: Bearer <token>` header.

### GET /contacts

Get all emergency contacts for the authenticated user.

**Response (200):**
```json
[
  {
    "id": "uuid",
    "name": "Mom",
    "phone": "+15550001234",
    "email": "mom@example.com",
    "is_app_user": false,
    "invite_accepted": false
  }
]
```

---

### POST /contacts

Add a new emergency contact.

**Request:**
```json
{
  "name": "Mom",
  "phone": "+15550001234",
  "email": "mom@example.com"
}
```
`phone` and `email` are optional (at least one recommended).

**Response (201):**
```json
{
  "id": "uuid",
  "name": "Mom",
  "phone": "+15550001234",
  "email": "mom@example.com",
  "is_app_user": false,
  "invite_token": "uuid"
}
```

The `invite_token` is used to generate the key-sharing link for this contact.

---

### DELETE /contacts/:id

Remove an emergency contact.

**Response:** `204` No Content

---

## Video Session Endpoints

### POST /sessions

**Auth:** Required

Start a new recording session. Automatically links all the user's contacts to this session.

**Request:** empty body

**Response (201):**
```json
{
  "id": "uuid",
  "status": "recording",
  "started_at": "2026-04-07T12:00:00Z"
}
```

---

### GET /sessions/:id/status

Get delivery status for a session. Shows which contacts have received the video.

**Response (200):**
```json
[
  {
    "contact_id": "uuid",
    "name": "Mom",
    "download_status": "downloaded",
    "downloaded_at": "2026-04-07T12:05:00Z",
    "notified_at": "2026-04-07T12:01:00Z"
  },
  {
    "contact_id": "uuid",
    "name": "Brother",
    "download_status": "pending",
    "downloaded_at": null,
    "notified_at": null
  }
]
```

`download_status` values: `pending`, `notified`, `downloaded`

---

## Download Endpoints (Public)

These are used by emergency contacts to retrieve encrypted video chunks.

### GET /download/:sessionId/:contactId

Get presigned R2 URLs for all encrypted chunks in a session.

**Response (200):**
```json
{
  "chunks": [
    { "index": 0, "url": "https://r2.example.com/signed-url-0" },
    { "index": 1, "url": "https://r2.example.com/signed-url-1" },
    { "index": 2, "url": "https://r2.example.com/signed-url-2" }
  ]
}
```

Each URL is a presigned R2 download link (expires in 1 hour). The downloaded data is an encrypted binary blob in this format:
```
[4-byte chunk index (big-endian)][12-byte IV][AES-256-GCM encrypted data + 16-byte auth tag]
```

**Errors:** `404` — session/contact not found

---

### POST /download/:sessionId/:contactId/confirm

Confirm that a contact has downloaded all chunks. Once all contacts confirm, the server deletes the R2 blobs.

**Request:** empty body

**Response (200):**
```json
{
  "status": "confirmed"
}
```

---

## Remote Wipe Endpoint (Public)

### POST /wipe/:userId

Send a remote wipe command to a user's device via push notification.

**Request:** empty body (optionally `{ "requestedBy": "contact-id" }`)

**Response (200):**
```json
{
  "status": "wipe command sent"
}
```

**Errors:** `404` — user has no push subscription registered

---

## WebSocket — Chunk Streaming

### WSS /ws/chunks

Real-time encrypted video chunk upload.

**Connection URL:**
```
wss://your-render-app.onrender.com/ws/chunks?sessionId=UUID&userId=UUID
```

**Query Parameters:**
| Param | Required | Description |
|-------|----------|-------------|
| `sessionId` | Yes | Video session ID from `POST /sessions` |
| `userId` | Yes | Authenticated user ID |

**Client sends:** Binary frames (encrypted chunk payloads)

**Server responds (per chunk):**
```json
{
  "type": "ack",
  "chunkIndex": 0
}
```

**On connection close:** Server marks session as `complete` and sets `completed_at`.

**Error:** Connection closed with code `4001` if `sessionId` or `userId` missing.

---

## Encrypted Chunk Format

Every chunk sent over WebSocket or downloaded from R2 follows this binary format:

```
Offset  Size     Field
0       4 bytes  Chunk index (uint32, big-endian)
4       12 bytes IV (initialization vector, unique per chunk)
16      N bytes  AES-256-GCM ciphertext + auth tag
```

- Encryption: AES-256-GCM
- Key: 256-bit, one per contact relationship
- IV: 12 bytes, randomly generated per chunk (never reused)
- Auth tag: 16 bytes, appended to ciphertext by Web Crypto API

---

## Health Check

### GET /health

**Response (200):**
```json
{
  "status": "ok"
}
```

---

## CORS

All endpoints accept requests from any origin:
- `Access-Control-Allow-Origin: *`
- `Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS`
- `Access-Control-Allow-Headers: Content-Type, Authorization`
