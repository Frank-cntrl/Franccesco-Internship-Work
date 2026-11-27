# Stack Patterns: Cloudflare Workers

Patterns and conventions for Cloudflare Workers, D1, and R2 in Witness.

## Project Structure

```
backend/
├── src/
│   ├── index.ts              # Main entry, router
│   ├── routes/
│   │   ├── auth.ts           # /signup, /login, /logout
│   │   ├── videos.ts         # /videos, /videos/:id/chunks
│   │   ├── contacts.ts       # /contacts, /invites
│   │   └── shares.ts         # /shares, /shared
│   ├── middleware/
│   │   ├── auth.ts           # Session validation
│   │   └── cors.ts           # CORS headers
│   ├── services/
│   │   ├── auth.ts           # Password hashing, session management
│   │   ├── storage.ts        # R2 operations
│   │   └── database.ts       # D1 queries
│   └── types/
│       ├── env.ts            # Env bindings
│       └── models.ts         # Shared types
├── wrangler.toml
├── schema.sql
└── package.json
```

## Environment Bindings

```typescript
// types/env.ts
export interface Env {
    // D1 Database
    WITNESS_DB: D1Database;

    // R2 Bucket
    WITNESS_BUCKET: R2Bucket;

    // Secrets
    JWT_SECRET: string;
    ARGON2_SECRET: string;

    // Optional: KV for sessions (if not using D1)
    SESSION_KV?: KVNamespace;
}

// wrangler.toml
// [[d1_databases]]
// binding = "WITNESS_DB"
// database_name = "witness-db"
// database_id = "xxx"
//
// [[r2_buckets]]
// binding = "WITNESS_BUCKET"
// bucket_name = "witness-videos"
```

## Router Pattern

```typescript
// index.ts
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { authRoutes } from './routes/auth';
import { videoRoutes } from './routes/videos';
import type { Env } from './types/env';

const app = new Hono<{ Bindings: Env }>();

// Middleware
app.use('*', cors({
    origin: ['https://witness.app', 'http://localhost:3000'],
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowHeaders: ['Content-Type', 'Authorization'],
}));

// Routes
app.route('/auth', authRoutes);
app.route('/videos', videoRoutes);

// Health check
app.get('/health', (c) => c.json({ status: 'ok' }));

// 404 handler
app.notFound((c) => c.json({ error: 'Not found' }, 404));

// Error handler
app.onError((err, c) => {
    console.error(err);
    return c.json({ error: 'Internal server error' }, 500);
});

export default app;
```

## Authentication Middleware

```typescript
// middleware/auth.ts
import { Context, Next } from 'hono';
import { verify } from 'hono/jwt';
import type { Env } from '../types/env';

export interface AuthContext {
    userId: string;
}

export async function authMiddleware(c: Context<{ Bindings: Env }>, next: Next) {
    const authHeader = c.req.header('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
        return c.json({ error: 'Missing authorization' }, 401);
    }

    const token = authHeader.slice(7);
    try {
        const payload = await verify(token, c.env.JWT_SECRET);
        c.set('userId', payload.sub as string);
        await next();
    } catch {
        return c.json({ error: 'Invalid token' }, 401);
    }
}
```

## D1 Database Patterns

### Parameterized Queries (CRITICAL for SQL Injection Prevention)

```typescript
// ✅ GOOD: Parameterized
const user = await env.WITNESS_DB
    .prepare('SELECT * FROM users WHERE email = ?')
    .bind(email)
    .first();

// ❌ BAD: String interpolation (SQL injection!)
const user = await env.WITNESS_DB
    .prepare(`SELECT * FROM users WHERE email = '${email}'`)
    .first();
```

### Common Patterns

```typescript
// Insert and return ID
async function createVideo(env: Env, userId: string): Promise<string> {
    const id = crypto.randomUUID();
    const now = Date.now();

    await env.WITNESS_DB
        .prepare(`
            INSERT INTO videos (id, user_id, status, created_at)
            VALUES (?, ?, ?, ?)
        `)
        .bind(id, userId, 'recording', now)
        .run();

    return id;
}

// Select with join
async function getSharedVideos(env: Env, userId: string) {
    return env.WITNESS_DB
        .prepare(`
            SELECT v.id, v.total_chunks, v.created_at, s.wrapped_key
            FROM shares s
            JOIN videos v ON s.video_id = v.id
            WHERE s.contact_user_id = ?
            ORDER BY v.created_at DESC
        `)
        .bind(userId)
        .all();
}

// Transaction (batch)
async function acceptInvite(env: Env, inviteId: string, contactUserId: string) {
    const batch = [
        env.WITNESS_DB
            .prepare('UPDATE invites SET status = ?, accepted_by_user_id = ? WHERE id = ?')
            .bind('accepted', contactUserId, inviteId),
        env.WITNESS_DB
            .prepare(`
                INSERT INTO contacts (id, user_id, contact_user_id, invite_id, created_at)
                SELECT ?, user_id, ?, ?, ? FROM invites WHERE id = ?
            `)
            .bind(crypto.randomUUID(), contactUserId, inviteId, Date.now(), inviteId),
    ];

    await env.WITNESS_DB.batch(batch);
}
```

## R2 Storage Patterns

### Upload Chunk

```typescript
// routes/videos.ts
app.post('/:videoId/chunks/:chunkIndex', authMiddleware, async (c) => {
    const { videoId, chunkIndex } = c.req.param();
    const userId = c.get('userId');

    // Verify video belongs to user
    const video = await c.env.WITNESS_DB
        .prepare('SELECT id FROM videos WHERE id = ? AND user_id = ?')
        .bind(videoId, userId)
        .first();

    if (!video) {
        return c.json({ error: 'Video not found' }, 404);
    }

    // Get raw body
    const body = await c.req.arrayBuffer();
    if (body.byteLength > 100 * 1024 * 1024) { // 100MB limit
        return c.json({ error: 'Chunk too large' }, 413);
    }

    // Upload to R2
    const key = `${videoId}/chunk_${chunkIndex.padStart(5, '0')}.enc`;
    await c.env.WITNESS_BUCKET.put(key, body, {
        customMetadata: {
            videoId,
            chunkIndex,
            uploadedAt: new Date().toISOString(),
        },
    });

    // Record in database
    await c.env.WITNESS_DB
        .prepare(`
            INSERT INTO chunks (id, video_id, chunk_index, blob_key, size_bytes, uploaded_at)
            VALUES (?, ?, ?, ?, ?, ?)
        `)
        .bind(crypto.randomUUID(), videoId, parseInt(chunkIndex), key, body.byteLength, Date.now())
        .run();

    return c.json({ chunk_index: parseInt(chunkIndex), size_bytes: body.byteLength }, 201);
});
```

### Download Chunk

```typescript
app.get('/:videoId/chunks/:chunkIndex', authMiddleware, async (c) => {
    const { videoId, chunkIndex } = c.req.param();
    const userId = c.get('userId');

    // Check access: owner or shared
    const hasAccess = await checkVideoAccess(c.env, videoId, userId);
    if (!hasAccess) {
        return c.json({ error: 'Access denied' }, 403);
    }

    // Get from R2
    const key = `${videoId}/chunk_${chunkIndex.padStart(5, '0')}.enc`;
    const object = await c.env.WITNESS_BUCKET.get(key);

    if (!object) {
        return c.json({ error: 'Chunk not found' }, 404);
    }

    return new Response(object.body, {
        headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Length': object.size.toString(),
        },
    });
});
```

### List Chunks

```typescript
async function listChunks(env: Env, videoId: string): Promise<R2Objects> {
    return env.WITNESS_BUCKET.list({
        prefix: `${videoId}/`,
        limit: 1000,
    });
}
```

## Error Handling

```typescript
// Consistent error responses
interface ErrorResponse {
    error: string;
    code?: string;
    details?: unknown;
}

function errorResponse(c: Context, status: number, error: string, code?: string): Response {
    const body: ErrorResponse = { error };
    if (code) body.code = code;
    return c.json(body, status);
}

// Usage
if (!email || !password) {
    return errorResponse(c, 400, 'Email and password required', 'MISSING_FIELDS');
}
```

## Password Hashing

```typescript
// Using argon2 (via a library like @noble/hashes or similar)
import { argon2id } from '@noble/hashes/argon2';

async function hashPassword(password: string, secret: string): Promise<string> {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = argon2id(password, salt, {
        t: 3,      // iterations
        m: 19456,  // memory in KB (19 MB)
        p: 1,      // parallelism
    });
    return `${Buffer.from(salt).toString('hex')}:${Buffer.from(hash).toString('hex')}`;
}

async function verifyPassword(password: string, stored: string, secret: string): Promise<boolean> {
    const [saltHex, hashHex] = stored.split(':');
    const salt = Buffer.from(saltHex, 'hex');
    const expectedHash = Buffer.from(hashHex, 'hex');

    const hash = argon2id(password, salt, { t: 3, m: 19456, p: 1 });
    return crypto.subtle.timingSafeEqual(hash, expectedHash);
}
```

## Workers Limitations

| Limit | Value | Workaround |
|-------|-------|------------|
| Request body | 100 MB | Chunk large uploads |
| CPU time | 30s (paid) / 10ms (free) | Offload to queues |
| Memory | 128 MB | Stream large files |
| Subrequests | 1000 per request | Batch operations |
| D1 row size | 1 MB | Store large data in R2 |
| D1 database size | 2 GB (free) | Monitor usage |

## Common Pitfalls

| Pitfall | Problem | Solution |
|---------|---------|----------|
| SQL injection | Security vulnerability | Always use parameterized queries |
| Not closing bodies | Memory leaks | Ensure Response bodies are read |
| Blocking operations | Timeouts | Use async/await properly |
| Large payloads | OOM or timeouts | Stream with TransformStream |
| Missing CORS | Browser blocks requests | Add CORS middleware |
| Hardcoded secrets | Security risk | Use wrangler secrets |
| No error handling | 500s with no info | Wrap in try/catch, log |
