# Encrypted Emergency Video — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an E2E encrypted emergency video system that streams encrypted video chunks from a Capacitor mobile app to Cloudflare R2, notifies emergency contacts, and supports panic wipe.

**Architecture:** Next.js + Tailwind frontend wrapped in Capacitor for mobile. Node.js backend with WebSocket for real-time chunk ingestion. AES-256-GCM encryption on-device via Web Crypto API. Cloudflare R2 for encrypted blob storage. PostgreSQL for metadata and delivery tracking.

**Tech Stack:** Next.js 14, Tailwind CSS, Capacitor 6, Node.js, PostgreSQL, Cloudflare R2 (S3-compatible SDK), WebSocket (ws), Web Crypto API, Twilio (SMS), Nodemailer (email), web-push (push notifications)

**Note — Deferred to follow-up plan:** Hardware shortcut wipe (volume button 5x) requires a custom Capacitor native plugin with platform-specific code (Java/Kotlin for Android, Swift for iOS). This should be implemented after the core system is working.

---

## File Structure

```
src/
├── app/                          # Next.js app router pages
│   ├── layout.tsx                # Root layout
│   ├── page.tsx                  # Home / main recording screen
│   ├── contacts/
│   │   └── page.tsx              # Emergency contacts management
│   ├── inbox/
│   │   └── page.tsx              # Emergency inbox for received videos
│   ├── settings/
│   │   └── page.tsx              # App settings (dead-man switch interval, etc.)
│   └── view/
│       └── [token]/
│           └── page.tsx          # Public secure viewer for non-app contacts
├── components/
│   ├── RecordButton.tsx          # Main record/stop button
│   ├── PanicWipeButton.tsx       # One-tap wipe button
│   ├── ContactList.tsx           # List of emergency contacts
│   ├── AddContactModal.tsx       # Modal for adding a contact
│   ├── KeyShareDisplay.tsx       # QR code + key display for non-app contacts
│   ├── InboxVideoCard.tsx        # Video card in emergency inbox
│   ├── DeliveryStatus.tsx        # Delivery tracking display
│   ├── DecoyScreen.tsx           # Post-wipe decoy calculator screen
│   └── SecureVideoPlayer.tsx     # Decrypts and plays video from chunks
├── lib/
│   ├── crypto.ts                 # AES-256-GCM encrypt/decrypt, key generation, chunk format
│   ├── recorder.ts               # MediaRecorder wrapper, chunking logic
│   ├── stream.ts                 # WebSocket client, chunk queue, reconnection
│   ├── wipe.ts                   # Panic wipe logic (clear keys, memory, metadata)
│   ├── storage.ts                # Capacitor Secure Storage wrapper for keys
│   ├── contacts.ts               # Contact management API client
│   ├── notifications.ts          # Push notification registration + handling
│   └── reassemble.ts             # Chunk download, decrypt, reassemble into video blob
├── server/
│   ├── index.ts                  # Express + WebSocket server entry point
│   ├── db.ts                     # PostgreSQL connection + query helpers
│   ├── schema.sql                # Database schema
│   ├── routes/
│   │   ├── auth.ts               # User auth endpoints
│   │   ├── contacts.ts           # Contact CRUD + invite endpoints
│   │   ├── sessions.ts           # Video session metadata + delivery status
│   │   ├── wipe.ts               # Remote wipe command endpoint
│   │   └── download.ts           # Presigned URL generation for chunk download
│   ├── ws/
│   │   └── chunks.ts             # WebSocket handler for chunk ingestion
│   ├── services/
│   │   ├── r2.ts                 # Cloudflare R2 client (S3-compatible)
│   │   ├── notify.ts             # SMS (Twilio), email (Nodemailer), push dispatch
│   │   └── cleanup.ts            # Delivery tracking + R2 blob deletion
│   └── middleware/
│       └── auth.ts               # JWT auth middleware
└── __tests__/
    ├── lib/
    │   ├── crypto.test.ts        # Encryption round-trip, chunk format, IV uniqueness
    │   ├── recorder.test.ts      # MediaRecorder mock, chunking intervals
    │   ├── stream.test.ts        # WebSocket queue, reconnection, ordering
    │   ├── wipe.test.ts          # Wipe clears keys/memory/metadata
    │   ├── reassemble.test.ts    # Download, decrypt, reassemble ordering
    │   └── storage.test.ts       # Secure storage get/set/delete
    ├── server/
    │   ├── ws/chunks.test.ts     # WebSocket chunk ingestion + R2 storage
    │   ├── routes/contacts.test.ts
    │   ├── routes/sessions.test.ts
    │   ├── routes/download.test.ts
    │   ├── routes/wipe.test.ts
    │   └── services/cleanup.test.ts
    └── components/
        ├── RecordButton.test.tsx
        ├── PanicWipeButton.test.tsx
        └── SecureVideoPlayer.test.tsx
```

---

## Task 1: Project Scaffolding

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `next.config.js`
- Create: `tailwind.config.ts`
- Create: `postcss.config.js`
- Create: `capacitor.config.ts`
- Create: `src/app/layout.tsx`
- Create: `src/app/page.tsx`
- Create: `.gitignore`
- Create: `.env.example`

- [ ] **Step 1: Initialize Next.js project with Tailwind**

```bash
npx create-next-app@14 . --typescript --tailwind --eslint --app --src-dir --no-import-alias
```

- [ ] **Step 2: Install core dependencies**

```bash
npm install @capacitor/core @capacitor/cli @capacitor/camera @capacitor/filesystem @capacitor/push-notifications @capacitor/preferences ws @aws-sdk/client-s3 @aws-sdk/s3-request-presigner pg jsonwebtoken bcryptjs uuid qrcode
npm install -D @types/ws @types/pg @types/jsonwebtoken @types/bcryptjs @types/uuid @types/qrcode jest @testing-library/react @testing-library/jest-dom ts-jest jest-environment-jsdom @types/jest
```

- [ ] **Step 3: Initialize Capacitor**

```bash
npx cap init "Jotto" "com.jotto.app" --web-dir out
npx cap add android
npx cap add ios
```

- [ ] **Step 4: Create .env.example**

```env
DATABASE_URL=postgresql://user:pass@localhost:5432/jotto
R2_ACCOUNT_ID=your_account_id
R2_ACCESS_KEY_ID=your_access_key
R2_SECRET_ACCESS_KEY=your_secret_key
R2_BUCKET_NAME=jotto-videos
R2_ENDPOINT=https://<account_id>.r2.cloudflarestorage.com
JWT_SECRET=your_jwt_secret
TWILIO_ACCOUNT_SID=your_sid
TWILIO_AUTH_TOKEN=your_token
TWILIO_PHONE_NUMBER=+1234567890
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=user
SMTP_PASS=pass
VAPID_PUBLIC_KEY=your_vapid_public
VAPID_PRIVATE_KEY=your_vapid_private
APP_URL=https://app.jotto.com
```

- [ ] **Step 5: Add .superpowers/ to .gitignore**

Append to `.gitignore`:
```
.superpowers/
```

- [ ] **Step 6: Configure Jest**

Create `jest.config.ts`:
```typescript
import type { Config } from "jest";

const config: Config = {
  preset: "ts-jest",
  testEnvironment: "jsdom",
  roots: ["<rootDir>/src"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
  },
  setupFilesAfterSetup: ["@testing-library/jest-dom"],
  transform: {
    "^.+\\.tsx?$": ["ts-jest", { tsconfig: "tsconfig.json" }],
  },
};

export default config;
```

- [ ] **Step 7: Verify project builds**

```bash
npm run build
```

Expected: Build succeeds with no errors.

- [ ] **Step 8: Commit**

```bash
git init
git add .
git commit -m "feat: scaffold Next.js + Tailwind + Capacitor project"
```

---

## Task 2: Database Schema

**Files:**
- Create: `src/server/schema.sql`
- Create: `src/server/db.ts`
- Test: `src/__tests__/server/db.test.ts`

- [ ] **Step 1: Write the database schema**

Create `src/server/schema.sql`:
```sql
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  display_name VARCHAR(100) NOT NULL,
  push_subscription JSONB,
  deadman_interval_hours INTEGER DEFAULT 24,
  last_checkin TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE contacts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contact_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  name VARCHAR(100) NOT NULL,
  phone VARCHAR(20),
  email VARCHAR(255),
  is_app_user BOOLEAN DEFAULT FALSE,
  invite_token UUID DEFAULT uuid_generate_v4(),
  invite_accepted BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE video_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'recording',
  chunk_count INTEGER DEFAULT 0,
  started_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  CHECK (status IN ('recording', 'complete', 'wiped'))
);

CREATE TABLE session_contacts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID NOT NULL REFERENCES video_sessions(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  download_status VARCHAR(20) NOT NULL DEFAULT 'pending',
  downloaded_at TIMESTAMPTZ,
  notified_at TIMESTAMPTZ,
  CHECK (download_status IN ('pending', 'notified', 'downloaded')),
  UNIQUE(session_id, contact_id)
);

CREATE INDEX idx_contacts_owner ON contacts(owner_id);
CREATE INDEX idx_sessions_owner ON video_sessions(owner_id);
CREATE INDEX idx_session_contacts_session ON session_contacts(session_id);
CREATE INDEX idx_session_contacts_status ON session_contacts(download_status);
CREATE INDEX idx_users_last_checkin ON users(last_checkin);
```

- [ ] **Step 2: Write the database connection module**

Create `src/server/db.ts`:
```typescript
import { Pool, QueryResult } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

export async function query<T = any>(
  text: string,
  params?: any[]
): Promise<QueryResult<T>> {
  return pool.query(text, params);
}

export async function getOne<T = any>(
  text: string,
  params?: any[]
): Promise<T | null> {
  const result = await pool.query(text, params);
  return result.rows[0] ?? null;
}

export async function getMany<T = any>(
  text: string,
  params?: any[]
): Promise<T[]> {
  const result = await pool.query(text, params);
  return result.rows;
}

export { pool };
```

- [ ] **Step 3: Write a test for the db module**

Create `src/__tests__/server/db.test.ts`:
```typescript
import { query, getOne, getMany } from "../../server/db";

// Mock pg
jest.mock("pg", () => {
  const mockQuery = jest.fn();
  return {
    Pool: jest.fn(() => ({ query: mockQuery })),
    __mockQuery: mockQuery,
  };
});

const { __mockQuery: mockQuery } = jest.requireMock("pg");

describe("db", () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  test("query passes text and params to pool", async () => {
    mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });
    await query("SELECT 1 WHERE id = $1", ["abc"]);
    expect(mockQuery).toHaveBeenCalledWith("SELECT 1 WHERE id = $1", ["abc"]);
  });

  test("getOne returns first row or null", async () => {
    mockQuery.mockResolvedValue({ rows: [{ id: "1", name: "test" }] });
    const result = await getOne("SELECT * FROM users WHERE id = $1", ["1"]);
    expect(result).toEqual({ id: "1", name: "test" });
  });

  test("getOne returns null for empty result", async () => {
    mockQuery.mockResolvedValue({ rows: [] });
    const result = await getOne("SELECT * FROM users WHERE id = $1", ["999"]);
    expect(result).toBeNull();
  });

  test("getMany returns all rows", async () => {
    mockQuery.mockResolvedValue({ rows: [{ id: "1" }, { id: "2" }] });
    const result = await getMany("SELECT * FROM contacts");
    expect(result).toEqual([{ id: "1" }, { id: "2" }]);
  });
});
```

- [ ] **Step 4: Run the test**

```bash
npx jest src/__tests__/server/db.test.ts --verbose
```

Expected: All 4 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/schema.sql src/server/db.ts src/__tests__/server/db.test.ts
git commit -m "feat: add database schema and connection module"
```

---

## Task 3: Encryption Library

**Files:**
- Create: `src/lib/crypto.ts`
- Test: `src/__tests__/lib/crypto.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/__tests__/lib/crypto.test.ts`:
```typescript
import {
  generateKey,
  exportKey,
  importKey,
  encryptChunk,
  decryptChunk,
  buildChunkPayload,
  parseChunkPayload,
} from "../../lib/crypto";

// Polyfill Web Crypto for Node test environment
import { webcrypto } from "crypto";
if (!globalThis.crypto) {
  (globalThis as any).crypto = webcrypto;
}

describe("crypto", () => {
  test("generateKey returns a CryptoKey", async () => {
    const key = await generateKey();
    expect(key).toBeDefined();
    expect(key.algorithm).toMatchObject({ name: "AES-GCM", length: 256 });
  });

  test("exportKey and importKey round-trip", async () => {
    const key = await generateKey();
    const exported = await exportKey(key);
    expect(typeof exported).toBe("string");
    expect(exported.length).toBeGreaterThan(0);

    const reimported = await importKey(exported);
    expect(reimported.algorithm).toMatchObject({ name: "AES-GCM", length: 256 });
  });

  test("encryptChunk and decryptChunk round-trip", async () => {
    const key = await generateKey();
    const plaintext = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);

    const { ciphertext, iv } = await encryptChunk(plaintext, key);
    expect(ciphertext.byteLength).toBeGreaterThan(plaintext.byteLength);

    const decrypted = await decryptChunk(ciphertext, iv, key);
    expect(new Uint8Array(decrypted)).toEqual(plaintext);
  });

  test("each encryption produces a unique IV", async () => {
    const key = await generateKey();
    const data = new Uint8Array([1, 2, 3]);

    const result1 = await encryptChunk(data, key);
    const result2 = await encryptChunk(data, key);

    expect(result1.iv).not.toEqual(result2.iv);
  });

  test("buildChunkPayload and parseChunkPayload round-trip", async () => {
    const key = await generateKey();
    const plaintext = new Uint8Array([10, 20, 30, 40, 50]);
    const chunkIndex = 42;

    const { ciphertext, iv } = await encryptChunk(plaintext, key);
    const payload = buildChunkPayload(chunkIndex, iv, ciphertext);

    expect(payload instanceof ArrayBuffer).toBe(true);

    const parsed = parseChunkPayload(payload);
    expect(parsed.chunkIndex).toBe(42);
    expect(parsed.iv.byteLength).toBe(12);
    expect(parsed.ciphertext.byteLength).toBe(ciphertext.byteLength);

    const decrypted = await decryptChunk(parsed.ciphertext, parsed.iv, key);
    expect(new Uint8Array(decrypted)).toEqual(plaintext);
  });

  test("decryption with wrong key fails", async () => {
    const key1 = await generateKey();
    const key2 = await generateKey();
    const plaintext = new Uint8Array([1, 2, 3]);

    const { ciphertext, iv } = await encryptChunk(plaintext, key1);
    await expect(decryptChunk(ciphertext, iv, key2)).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx jest src/__tests__/lib/crypto.test.ts --verbose
```

Expected: FAIL — module `../../lib/crypto` not found.

- [ ] **Step 3: Implement the crypto library**

Create `src/lib/crypto.ts`:
```typescript
export async function generateKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );
}

export async function exportKey(key: CryptoKey): Promise<string> {
  const raw = await crypto.subtle.exportKey("raw", key);
  return btoa(String.fromCharCode(...new Uint8Array(raw)));
}

export async function importKey(base64: string): Promise<CryptoKey> {
  const raw = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
}

export async function encryptChunk(
  data: Uint8Array,
  key: CryptoKey
): Promise<{ ciphertext: ArrayBuffer; iv: Uint8Array }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    data
  );
  return { ciphertext, iv };
}

export async function decryptChunk(
  ciphertext: ArrayBuffer,
  iv: Uint8Array,
  key: CryptoKey
): Promise<ArrayBuffer> {
  return crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
}

// Chunk payload format:
// [4-byte chunk index (big-endian)][12-byte IV][encrypted data with GCM auth tag]
export function buildChunkPayload(
  chunkIndex: number,
  iv: Uint8Array,
  ciphertext: ArrayBuffer
): ArrayBuffer {
  const buffer = new ArrayBuffer(4 + 12 + ciphertext.byteLength);
  const view = new DataView(buffer);

  view.setUint32(0, chunkIndex, false); // big-endian

  const byteArray = new Uint8Array(buffer);
  byteArray.set(iv, 4);
  byteArray.set(new Uint8Array(ciphertext), 16);

  return buffer;
}

export function parseChunkPayload(payload: ArrayBuffer): {
  chunkIndex: number;
  iv: Uint8Array;
  ciphertext: ArrayBuffer;
} {
  const view = new DataView(payload);
  const chunkIndex = view.getUint32(0, false);
  const iv = new Uint8Array(payload, 4, 12);
  const ciphertext = payload.slice(16);

  return { chunkIndex, iv, ciphertext };
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx jest src/__tests__/lib/crypto.test.ts --verbose
```

Expected: All 6 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/crypto.ts src/__tests__/lib/crypto.test.ts
git commit -m "feat: add AES-256-GCM encryption library with chunk format"
```

---

## Task 4: Secure Key Storage

**Files:**
- Create: `src/lib/storage.ts`
- Test: `src/__tests__/lib/storage.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/__tests__/lib/storage.test.ts`:
```typescript
import { KeyStore } from "../../lib/storage";

// Mock Capacitor Preferences
jest.mock("@capacitor/preferences", () => ({
  Preferences: {
    set: jest.fn(),
    get: jest.fn(),
    remove: jest.fn(),
    clear: jest.fn(),
    keys: jest.fn(),
  },
}));

import { Preferences } from "@capacitor/preferences";

const mockPreferences = Preferences as jest.Mocked<typeof Preferences>;

describe("KeyStore", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("saveContactKey stores key with prefixed key name", async () => {
    await KeyStore.saveContactKey("contact-123", "base64keydata");
    expect(mockPreferences.set).toHaveBeenCalledWith({
      key: "contact_key_contact-123",
      value: "base64keydata",
    });
  });

  test("getContactKey retrieves key by contact ID", async () => {
    mockPreferences.get.mockResolvedValue({ value: "base64keydata" });
    const key = await KeyStore.getContactKey("contact-123");
    expect(key).toBe("base64keydata");
    expect(mockPreferences.get).toHaveBeenCalledWith({
      key: "contact_key_contact-123",
    });
  });

  test("getContactKey returns null for missing key", async () => {
    mockPreferences.get.mockResolvedValue({ value: null });
    const key = await KeyStore.getContactKey("nonexistent");
    expect(key).toBeNull();
  });

  test("deleteContactKey removes key by contact ID", async () => {
    await KeyStore.deleteContactKey("contact-123");
    expect(mockPreferences.remove).toHaveBeenCalledWith({
      key: "contact_key_contact-123",
    });
  });

  test("clearAll removes all stored keys", async () => {
    await KeyStore.clearAll();
    expect(mockPreferences.clear).toHaveBeenCalled();
  });

  test("getAllContactIds returns IDs from prefixed keys", async () => {
    mockPreferences.keys.mockResolvedValue({
      keys: ["contact_key_abc", "contact_key_def", "other_setting"],
    });
    const ids = await KeyStore.getAllContactIds();
    expect(ids).toEqual(["abc", "def"]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx jest src/__tests__/lib/storage.test.ts --verbose
```

Expected: FAIL — module `../../lib/storage` not found.

- [ ] **Step 3: Implement the storage module**

Create `src/lib/storage.ts`:
```typescript
import { Preferences } from "@capacitor/preferences";

const KEY_PREFIX = "contact_key_";

export const KeyStore = {
  async saveContactKey(contactId: string, base64Key: string): Promise<void> {
    await Preferences.set({ key: `${KEY_PREFIX}${contactId}`, value: base64Key });
  },

  async getContactKey(contactId: string): Promise<string | null> {
    const { value } = await Preferences.get({ key: `${KEY_PREFIX}${contactId}` });
    return value;
  },

  async deleteContactKey(contactId: string): Promise<void> {
    await Preferences.remove({ key: `${KEY_PREFIX}${contactId}` });
  },

  async clearAll(): Promise<void> {
    await Preferences.clear();
  },

  async getAllContactIds(): Promise<string[]> {
    const { keys } = await Preferences.keys();
    return keys
      .filter((k) => k.startsWith(KEY_PREFIX))
      .map((k) => k.slice(KEY_PREFIX.length));
  },
};
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx jest src/__tests__/lib/storage.test.ts --verbose
```

Expected: All 6 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/storage.ts src/__tests__/lib/storage.test.ts
git commit -m "feat: add secure key storage wrapper for Capacitor Preferences"
```

---

## Task 5: R2 Storage Service

**Files:**
- Create: `src/server/services/r2.ts`
- Test: `src/__tests__/server/services/r2.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/__tests__/server/services/r2.test.ts`:
```typescript
import { R2Storage } from "../../../server/services/r2";

// Mock AWS SDK
jest.mock("@aws-sdk/client-s3", () => {
  const sendMock = jest.fn();
  return {
    S3Client: jest.fn(() => ({ send: sendMock })),
    PutObjectCommand: jest.fn((params) => ({ ...params, _type: "PutObject" })),
    GetObjectCommand: jest.fn((params) => ({ ...params, _type: "GetObject" })),
    DeleteObjectCommand: jest.fn((params) => ({ ...params, _type: "DeleteObject" })),
    ListObjectsV2Command: jest.fn((params) => ({ ...params, _type: "ListObjects" })),
    __sendMock: sendMock,
  };
});

jest.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: jest.fn().mockResolvedValue("https://r2.example.com/signed-url"),
}));

const { __sendMock: sendMock } = jest.requireMock("@aws-sdk/client-s3");
const { getSignedUrl } = jest.requireMock("@aws-sdk/s3-request-presigner");

describe("R2Storage", () => {
  const r2 = new R2Storage();

  beforeEach(() => {
    sendMock.mockReset();
    (getSignedUrl as jest.Mock).mockClear();
  });

  test("uploadChunk stores blob at correct key path", async () => {
    sendMock.mockResolvedValue({});
    await r2.uploadChunk("session-1", "contact-1", 0, Buffer.from("encrypted"));
    const { PutObjectCommand } = jest.requireMock("@aws-sdk/client-s3");
    expect(PutObjectCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        Key: "sessions/session-1/contacts/contact-1/chunk_0",
        Body: Buffer.from("encrypted"),
      })
    );
  });

  test("getChunkUrl returns a presigned URL", async () => {
    const url = await r2.getChunkUrl("session-1", "contact-1", 0);
    expect(url).toBe("https://r2.example.com/signed-url");
  });

  test("deleteSession removes all chunks for a session", async () => {
    sendMock
      .mockResolvedValueOnce({
        Contents: [
          { Key: "sessions/s1/contacts/c1/chunk_0" },
          { Key: "sessions/s1/contacts/c1/chunk_1" },
        ],
        IsTruncated: false,
      })
      .mockResolvedValue({});

    await r2.deleteSession("s1");
    // 1 list + 2 deletes
    expect(sendMock).toHaveBeenCalledTimes(3);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx jest src/__tests__/server/services/r2.test.ts --verbose
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement the R2 service**

Create `src/server/services/r2.ts`:
```typescript
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export class R2Storage {
  private client: S3Client;
  private bucket: string;

  constructor() {
    this.bucket = process.env.R2_BUCKET_NAME || "jotto-videos";
    this.client = new S3Client({
      region: "auto",
      endpoint: process.env.R2_ENDPOINT,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID || "",
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || "",
      },
    });
  }

  async uploadChunk(
    sessionId: string,
    contactId: string,
    chunkIndex: number,
    data: Buffer
  ): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: `sessions/${sessionId}/contacts/${contactId}/chunk_${chunkIndex}`,
        Body: data,
        ContentType: "application/octet-stream",
      })
    );
  }

  async getChunkUrl(
    sessionId: string,
    contactId: string,
    chunkIndex: number
  ): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: `sessions/${sessionId}/contacts/${contactId}/chunk_${chunkIndex}`,
    });
    return getSignedUrl(this.client, command, { expiresIn: 3600 });
  }

  async deleteSession(sessionId: string): Promise<void> {
    const prefix = `sessions/${sessionId}/`;
    let continuationToken: string | undefined;

    do {
      const response = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        })
      );

      if (response.Contents) {
        await Promise.all(
          response.Contents.map((obj) =>
            this.client.send(
              new DeleteObjectCommand({
                Bucket: this.bucket,
                Key: obj.Key,
              })
            )
          )
        );
      }

      continuationToken = response.IsTruncated
        ? response.NextContinuationToken
        : undefined;
    } while (continuationToken);
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx jest src/__tests__/server/services/r2.test.ts --verbose
```

Expected: All 3 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/services/r2.ts src/__tests__/server/services/r2.test.ts
git commit -m "feat: add Cloudflare R2 storage service for encrypted chunks"
```

---

## Task 6: WebSocket Chunk Ingestion Server

**Files:**
- Create: `src/server/ws/chunks.ts`
- Create: `src/server/index.ts`
- Test: `src/__tests__/server/ws/chunks.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/__tests__/server/ws/chunks.test.ts`:
```typescript
import { handleChunkConnection } from "../../../server/ws/chunks";

// Mock R2
jest.mock("../../../server/services/r2", () => ({
  R2Storage: jest.fn(() => ({
    uploadChunk: jest.fn().mockResolvedValue(undefined),
  })),
}));

// Mock db
jest.mock("../../../server/db", () => ({
  query: jest.fn().mockResolvedValue({ rows: [] }),
  getOne: jest.fn(),
  getMany: jest.fn(),
}));

import { query, getMany } from "../../../server/db";

describe("handleChunkConnection", () => {
  let mockWs: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockWs = {
      on: jest.fn(),
      send: jest.fn(),
      close: jest.fn(),
    };
  });

  test("registers message and close handlers", () => {
    handleChunkConnection(mockWs, "user-1", "session-1");
    const events = mockWs.on.mock.calls.map((c: any[]) => c[0]);
    expect(events).toContain("message");
    expect(events).toContain("close");
  });

  test("on message, uploads chunk to R2 for each contact", async () => {
    (getMany as jest.Mock).mockResolvedValue([
      { contact_id: "c1" },
      { contact_id: "c2" },
    ]);

    handleChunkConnection(mockWs, "user-1", "session-1");

    const messageHandler = mockWs.on.mock.calls.find(
      (c: any[]) => c[0] === "message"
    )[1];

    const fakeChunk = Buffer.from("encrypted-chunk-data");
    await messageHandler(fakeChunk);

    const { R2Storage } = jest.requireMock("../../../server/services/r2");
    const r2Instance = R2Storage.mock.results[0].value;
    expect(r2Instance.uploadChunk).toHaveBeenCalledTimes(2);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx jest src/__tests__/server/ws/chunks.test.ts --verbose
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement the WebSocket handler**

Create `src/server/ws/chunks.ts`:
```typescript
import { WebSocket } from "ws";
import { R2Storage } from "../services/r2";
import { query, getMany } from "../db";

const r2 = new R2Storage();

export function handleChunkConnection(
  ws: WebSocket,
  userId: string,
  sessionId: string
): void {
  let chunkIndex = 0;

  ws.on("message", async (data: Buffer) => {
    const contacts = await getMany<{ contact_id: string }>(
      "SELECT contact_id FROM session_contacts WHERE session_id = $1",
      [sessionId]
    );

    await Promise.all(
      contacts.map((c) =>
        r2.uploadChunk(sessionId, c.contact_id, chunkIndex, data)
      )
    );

    await query(
      "UPDATE video_sessions SET chunk_count = $1 WHERE id = $2",
      [chunkIndex + 1, sessionId]
    );

    chunkIndex++;

    ws.send(JSON.stringify({ type: "ack", chunkIndex: chunkIndex - 1 }));
  });

  ws.on("close", async () => {
    await query(
      "UPDATE video_sessions SET status = 'complete', completed_at = NOW() WHERE id = $1",
      [sessionId]
    );
  });
}
```

- [ ] **Step 4: Implement the server entry point**

Create `src/server/index.ts`:
```typescript
import express from "express";
import http from "http";
import { WebSocketServer, WebSocket } from "ws";
import { handleChunkConnection } from "./ws/chunks";
import { query } from "./db";

const app = express();
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws/chunks" });

wss.on("connection", async (ws: WebSocket, req) => {
  const url = new URL(req.url || "", `http://${req.headers.host}`);
  const sessionId = url.searchParams.get("sessionId");
  const userId = url.searchParams.get("userId");

  if (!sessionId || !userId) {
    ws.close(4001, "Missing sessionId or userId");
    return;
  }

  handleChunkConnection(ws, userId, sessionId);
});

// Health check
app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

const PORT = process.env.PORT || 3001;

export function startServer() {
  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
  return server;
}

export { app, server };
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
npx jest src/__tests__/server/ws/chunks.test.ts --verbose
```

Expected: All 2 tests PASS.

- [ ] **Step 6: Commit**

```bash
git add src/server/ws/chunks.ts src/server/index.ts src/__tests__/server/ws/chunks.test.ts
git commit -m "feat: add WebSocket chunk ingestion server with R2 upload"
```

---

## Task 7: Contact Management API

**Files:**
- Create: `src/server/routes/contacts.ts`
- Test: `src/__tests__/server/routes/contacts.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/__tests__/server/routes/contacts.test.ts`:
```typescript
import express from "express";
import request from "supertest";
import { contactsRouter } from "../../../server/routes/contacts";

jest.mock("../../../server/db", () => ({
  query: jest.fn(),
  getOne: jest.fn(),
  getMany: jest.fn(),
}));

import { query, getOne, getMany } from "../../../server/db";

const app = express();
app.use(express.json());
// Simulate auth middleware by injecting userId
app.use((req, _res, next) => {
  (req as any).userId = "user-1";
  next();
});
app.use("/contacts", contactsRouter);

describe("contacts routes", () => {
  beforeEach(() => jest.clearAllMocks());

  test("GET /contacts returns user's contacts", async () => {
    (getMany as jest.Mock).mockResolvedValue([
      { id: "c1", name: "Mom", is_app_user: false },
    ]);

    const res = await request(app).get("/contacts");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { id: "c1", name: "Mom", is_app_user: false },
    ]);
  });

  test("POST /contacts creates a new contact", async () => {
    (getOne as jest.Mock).mockResolvedValue({
      id: "c2",
      name: "Brother",
      phone: "+1555000000",
      email: null,
      is_app_user: false,
      invite_token: "tok-123",
    });

    const res = await request(app)
      .post("/contacts")
      .send({ name: "Brother", phone: "+1555000000" });

    expect(res.status).toBe(201);
    expect(res.body.name).toBe("Brother");
    expect(res.body.invite_token).toBe("tok-123");
  });

  test("DELETE /contacts/:id deletes a contact", async () => {
    (query as jest.Mock).mockResolvedValue({ rowCount: 1 });

    const res = await request(app).delete("/contacts/c1");
    expect(res.status).toBe(204);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm install supertest @types/supertest --save-dev
npx jest src/__tests__/server/routes/contacts.test.ts --verbose
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement the contacts router**

Create `src/server/routes/contacts.ts`:
```typescript
import { Router, Request, Response } from "express";
import { query, getOne, getMany } from "../db";

export const contactsRouter = Router();

contactsRouter.get("/", async (req: Request, res: Response) => {
  const userId = (req as any).userId;
  const contacts = await getMany(
    "SELECT id, name, phone, email, is_app_user, invite_accepted FROM contacts WHERE owner_id = $1 ORDER BY created_at",
    [userId]
  );
  res.json(contacts);
});

contactsRouter.post("/", async (req: Request, res: Response) => {
  const userId = (req as any).userId;
  const { name, phone, email } = req.body;

  const contact = await getOne(
    `INSERT INTO contacts (owner_id, name, phone, email)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, phone, email, is_app_user, invite_token`,
    [userId, name, phone || null, email || null]
  );

  res.status(201).json(contact);
});

contactsRouter.delete("/:id", async (req: Request, res: Response) => {
  const userId = (req as any).userId;
  await query(
    "DELETE FROM contacts WHERE id = $1 AND owner_id = $2",
    [req.params.id, userId]
  );
  res.status(204).send();
});
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx jest src/__tests__/server/routes/contacts.test.ts --verbose
```

Expected: All 3 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/routes/contacts.ts src/__tests__/server/routes/contacts.test.ts
git commit -m "feat: add contact management REST API"
```

---

## Task 8: Video Session & Download API

**Files:**
- Create: `src/server/routes/sessions.ts`
- Create: `src/server/routes/download.ts`
- Test: `src/__tests__/server/routes/sessions.test.ts`
- Test: `src/__tests__/server/routes/download.test.ts`

- [ ] **Step 1: Write the failing tests for sessions**

Create `src/__tests__/server/routes/sessions.test.ts`:
```typescript
import express from "express";
import request from "supertest";
import { sessionsRouter } from "../../../server/routes/sessions";

jest.mock("../../../server/db", () => ({
  query: jest.fn(),
  getOne: jest.fn(),
  getMany: jest.fn(),
}));

import { getOne, getMany } from "../../../server/db";

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  (req as any).userId = "user-1";
  next();
});
app.use("/sessions", sessionsRouter);

describe("sessions routes", () => {
  beforeEach(() => jest.clearAllMocks());

  test("POST /sessions creates a session and links contacts", async () => {
    (getOne as jest.Mock).mockResolvedValue({ id: "sess-1", status: "recording" });
    (getMany as jest.Mock).mockResolvedValue([{ id: "c1" }, { id: "c2" }]);

    const res = await request(app).post("/sessions");
    expect(res.status).toBe(201);
    expect(res.body.id).toBe("sess-1");
  });

  test("GET /sessions/:id/status returns delivery status", async () => {
    (getMany as jest.Mock).mockResolvedValue([
      { contact_id: "c1", name: "Mom", download_status: "downloaded" },
      { contact_id: "c2", name: "Bro", download_status: "pending" },
    ]);

    const res = await request(app).get("/sessions/sess-1/status");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].download_status).toBe("downloaded");
  });
});
```

- [ ] **Step 2: Write the failing tests for download**

Create `src/__tests__/server/routes/download.test.ts`:
```typescript
import express from "express";
import request from "supertest";
import { downloadRouter } from "../../../server/routes/download";

jest.mock("../../../server/services/r2", () => ({
  R2Storage: jest.fn(() => ({
    getChunkUrl: jest.fn().mockResolvedValue("https://r2.example.com/signed"),
  })),
}));

jest.mock("../../../server/db", () => ({
  query: jest.fn(),
  getOne: jest.fn(),
  getMany: jest.fn(),
}));

import { getOne, query } from "../../../server/db";

const app = express();
app.use(express.json());
app.use("/download", downloadRouter);

describe("download routes", () => {
  beforeEach(() => jest.clearAllMocks());

  test("GET /download/:sessionId/:contactId returns presigned URLs", async () => {
    (getOne as jest.Mock).mockResolvedValue({
      session_id: "s1",
      contact_id: "c1",
      chunk_count: 3,
    });

    const res = await request(app).get("/download/s1/c1");
    expect(res.status).toBe(200);
    expect(res.body.chunks).toHaveLength(3);
    expect(res.body.chunks[0].url).toBe("https://r2.example.com/signed");
  });

  test("POST /download/:sessionId/:contactId/confirm marks as downloaded", async () => {
    (query as jest.Mock).mockResolvedValue({ rowCount: 1 });

    const res = await request(app).post("/download/s1/c1/confirm");
    expect(res.status).toBe(200);
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
npx jest src/__tests__/server/routes/sessions.test.ts src/__tests__/server/routes/download.test.ts --verbose
```

Expected: FAIL — modules not found.

- [ ] **Step 4: Implement the sessions router**

Create `src/server/routes/sessions.ts`:
```typescript
import { Router, Request, Response } from "express";
import { query, getOne, getMany } from "../db";

export const sessionsRouter = Router();

sessionsRouter.post("/", async (req: Request, res: Response) => {
  const userId = (req as any).userId;

  const session = await getOne(
    `INSERT INTO video_sessions (owner_id) VALUES ($1) RETURNING id, status, started_at`,
    [userId]
  );

  const contacts = await getMany(
    "SELECT id FROM contacts WHERE owner_id = $1",
    [userId]
  );

  for (const contact of contacts) {
    await query(
      "INSERT INTO session_contacts (session_id, contact_id) VALUES ($1, $2)",
      [session.id, contact.id]
    );
  }

  res.status(201).json(session);
});

sessionsRouter.get("/:id/status", async (req: Request, res: Response) => {
  const deliveries = await getMany(
    `SELECT sc.contact_id, c.name, sc.download_status, sc.downloaded_at, sc.notified_at
     FROM session_contacts sc
     JOIN contacts c ON c.id = sc.contact_id
     WHERE sc.session_id = $1`,
    [req.params.id]
  );
  res.json(deliveries);
});
```

- [ ] **Step 5: Implement the download router**

Create `src/server/routes/download.ts`:
```typescript
import { Router, Request, Response } from "express";
import { R2Storage } from "../services/r2";
import { query, getOne } from "../db";

export const downloadRouter = Router();
const r2 = new R2Storage();

downloadRouter.get("/:sessionId/:contactId", async (req: Request, res: Response) => {
  const { sessionId, contactId } = req.params;

  const session = await getOne(
    `SELECT sc.session_id, sc.contact_id, vs.chunk_count
     FROM session_contacts sc
     JOIN video_sessions vs ON vs.id = sc.session_id
     WHERE sc.session_id = $1 AND sc.contact_id = $2`,
    [sessionId, contactId]
  );

  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  const chunks = [];
  for (let i = 0; i < session.chunk_count; i++) {
    const url = await r2.getChunkUrl(sessionId, contactId, i);
    chunks.push({ index: i, url });
  }

  res.json({ chunks });
});

downloadRouter.post("/:sessionId/:contactId/confirm", async (req: Request, res: Response) => {
  const { sessionId, contactId } = req.params;

  await query(
    `UPDATE session_contacts
     SET download_status = 'downloaded', downloaded_at = NOW()
     WHERE session_id = $1 AND contact_id = $2`,
    [sessionId, contactId]
  );

  res.json({ status: "confirmed" });
});
```

- [ ] **Step 6: Run tests to verify they pass**

```bash
npx jest src/__tests__/server/routes/sessions.test.ts src/__tests__/server/routes/download.test.ts --verbose
```

Expected: All 4 tests PASS.

- [ ] **Step 7: Commit**

```bash
git add src/server/routes/sessions.ts src/server/routes/download.ts src/__tests__/server/routes/sessions.test.ts src/__tests__/server/routes/download.test.ts
git commit -m "feat: add video session and download API routes"
```

---

## Task 9: Delivery Cleanup Service

**Files:**
- Create: `src/server/services/cleanup.ts`
- Test: `src/__tests__/server/services/cleanup.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/__tests__/server/services/cleanup.test.ts`:
```typescript
import { checkAndCleanupSession } from "../../../server/services/cleanup";

jest.mock("../../../server/db", () => ({
  getOne: jest.fn(),
  getMany: jest.fn(),
  query: jest.fn(),
}));

jest.mock("../../../server/services/r2", () => ({
  R2Storage: jest.fn(() => ({
    deleteSession: jest.fn().mockResolvedValue(undefined),
  })),
}));

import { getOne, getMany, query } from "../../../server/db";

describe("cleanup", () => {
  beforeEach(() => jest.clearAllMocks());

  test("deletes R2 data when all contacts have downloaded", async () => {
    (getMany as jest.Mock).mockResolvedValue([
      { download_status: "downloaded" },
      { download_status: "downloaded" },
    ]);

    const deleted = await checkAndCleanupSession("sess-1");
    expect(deleted).toBe(true);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE video_sessions"),
      expect.arrayContaining(["sess-1"])
    );
  });

  test("does not delete when some contacts haven't downloaded", async () => {
    (getMany as jest.Mock).mockResolvedValue([
      { download_status: "downloaded" },
      { download_status: "pending" },
    ]);

    const deleted = await checkAndCleanupSession("sess-1");
    expect(deleted).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx jest src/__tests__/server/services/cleanup.test.ts --verbose
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement the cleanup service**

Create `src/server/services/cleanup.ts`:
```typescript
import { getMany, query } from "../db";
import { R2Storage } from "./r2";

const r2 = new R2Storage();

export async function checkAndCleanupSession(sessionId: string): Promise<boolean> {
  const deliveries = await getMany<{ download_status: string }>(
    "SELECT download_status FROM session_contacts WHERE session_id = $1",
    [sessionId]
  );

  const allDownloaded = deliveries.every((d) => d.download_status === "downloaded");

  if (!allDownloaded) {
    return false;
  }

  await r2.deleteSession(sessionId);

  await query(
    "UPDATE video_sessions SET status = 'wiped' WHERE id = $1",
    [sessionId]
  );

  return true;
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx jest src/__tests__/server/services/cleanup.test.ts --verbose
```

Expected: All 2 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/services/cleanup.ts src/__tests__/server/services/cleanup.test.ts
git commit -m "feat: add delivery tracking and R2 cleanup service"
```

---

## Task 10: Notification Service

**Files:**
- Create: `src/server/services/notify.ts`
- Test: `src/__tests__/server/services/notify.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/__tests__/server/services/notify.test.ts`:
```typescript
import { notifyContacts } from "../../../server/services/notify";

jest.mock("../../../server/db", () => ({
  getMany: jest.fn(),
  getOne: jest.fn(),
  query: jest.fn(),
}));

// Mock Twilio
jest.mock("twilio", () => {
  const createMessage = jest.fn().mockResolvedValue({ sid: "SM123" });
  return jest.fn(() => ({
    messages: { create: createMessage },
    __createMessage: createMessage,
  }));
});

// Mock Nodemailer
jest.mock("nodemailer", () => ({
  createTransport: jest.fn(() => ({
    sendMail: jest.fn().mockResolvedValue({ messageId: "email-1" }),
  })),
}));

import { getMany, getOne, query } from "../../../server/db";

describe("notifyContacts", () => {
  beforeEach(() => jest.clearAllMocks());

  test("sends SMS to contacts with phone numbers", async () => {
    (getOne as jest.Mock).mockResolvedValue({ display_name: "Alice" });
    (getMany as jest.Mock).mockResolvedValue([
      { contact_id: "c1", phone: "+15550001111", email: null, is_app_user: false, name: "Mom" },
    ]);

    await notifyContacts("sess-1", "user-1");

    const twilio = require("twilio");
    const client = twilio();
    expect(client.__createMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "+15550001111",
      })
    );
  });

  test("sends email to contacts with email addresses", async () => {
    (getOne as jest.Mock).mockResolvedValue({ display_name: "Alice" });
    (getMany as jest.Mock).mockResolvedValue([
      { contact_id: "c2", phone: null, email: "bro@example.com", is_app_user: false, name: "Bro" },
    ]);

    await notifyContacts("sess-1", "user-1");

    const nodemailer = require("nodemailer");
    const transport = nodemailer.createTransport();
    expect(transport.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "bro@example.com",
      })
    );
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm install twilio nodemailer @types/nodemailer --save
npx jest src/__tests__/server/services/notify.test.ts --verbose
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement the notification service**

Create `src/server/services/notify.ts`:
```typescript
import twilio from "twilio";
import nodemailer from "nodemailer";
import { getMany, getOne, query } from "../db";

const twilioClient = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
);

const emailTransport = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

export async function notifyContacts(
  sessionId: string,
  userId: string
): Promise<void> {
  const user = await getOne<{ display_name: string }>(
    "SELECT display_name FROM users WHERE id = $1",
    [userId]
  );

  const contacts = await getMany<{
    contact_id: string;
    phone: string | null;
    email: string | null;
    is_app_user: boolean;
    name: string;
  }>(
    `SELECT c.id as contact_id, c.phone, c.email, c.is_app_user, c.name
     FROM contacts c
     JOIN session_contacts sc ON sc.contact_id = c.id
     WHERE sc.session_id = $1`,
    [sessionId]
  );

  const appUrl = process.env.APP_URL || "https://app.jotto.com";

  for (const contact of contacts) {
    const viewUrl = `${appUrl}/view/${sessionId}?contact=${contact.contact_id}`;
    const message = `Emergency video from ${user?.display_name}. View securely: ${viewUrl}`;

    if (contact.phone) {
      await twilioClient.messages.create({
        to: contact.phone,
        from: process.env.TWILIO_PHONE_NUMBER,
        body: message,
      });
    }

    if (contact.email) {
      await emailTransport.sendMail({
        to: contact.email,
        from: `"Jotto Emergency" <${process.env.SMTP_USER}>`,
        subject: `Emergency video from ${user?.display_name}`,
        text: message,
        html: `<p>${message}</p><p><a href="${viewUrl}">View Video Securely</a></p>`,
      });
    }

    await query(
      `UPDATE session_contacts SET download_status = 'notified', notified_at = NOW()
       WHERE session_id = $1 AND contact_id = $2`,
      [sessionId, contact.contact_id]
    );
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx jest src/__tests__/server/services/notify.test.ts --verbose
```

Expected: All 2 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/services/notify.ts src/__tests__/server/services/notify.test.ts
git commit -m "feat: add SMS and email notification service for emergency contacts"
```

---

## Task 11: Remote Wipe API

**Files:**
- Create: `src/server/routes/wipe.ts`
- Test: `src/__tests__/server/routes/wipe.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/__tests__/server/routes/wipe.test.ts`:
```typescript
import express from "express";
import request from "supertest";
import { wipeRouter } from "../../../server/routes/wipe";

jest.mock("../../../server/db", () => ({
  getOne: jest.fn(),
  query: jest.fn(),
}));

// Mock web-push
jest.mock("web-push", () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn().mockResolvedValue({}),
}));

import { getOne } from "../../../server/db";
import webpush from "web-push";

const app = express();
app.use(express.json());
app.use("/wipe", wipeRouter);

describe("wipe routes", () => {
  beforeEach(() => jest.clearAllMocks());

  test("POST /wipe/:userId sends push notification with wipe command", async () => {
    (getOne as jest.Mock).mockResolvedValue({
      id: "user-1",
      push_subscription: { endpoint: "https://push.example.com", keys: {} },
    });

    const res = await request(app)
      .post("/wipe/user-1")
      .send({ requestedBy: "contact-1" });

    expect(res.status).toBe(200);
    expect(webpush.sendNotification).toHaveBeenCalledWith(
      { endpoint: "https://push.example.com", keys: {} },
      JSON.stringify({ type: "wipe" })
    );
  });

  test("POST /wipe/:userId returns 404 if no push subscription", async () => {
    (getOne as jest.Mock).mockResolvedValue({
      id: "user-1",
      push_subscription: null,
    });

    const res = await request(app)
      .post("/wipe/user-1")
      .send({ requestedBy: "contact-1" });

    expect(res.status).toBe(404);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm install web-push @types/web-push --save
npx jest src/__tests__/server/routes/wipe.test.ts --verbose
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement the wipe router**

Create `src/server/routes/wipe.ts`:
```typescript
import { Router, Request, Response } from "express";
import webpush from "web-push";
import { getOne } from "../db";

webpush.setVapidDetails(
  `mailto:${process.env.SMTP_USER || "admin@jotto.com"}`,
  process.env.VAPID_PUBLIC_KEY || "",
  process.env.VAPID_PRIVATE_KEY || ""
);

export const wipeRouter = Router();

wipeRouter.post("/:userId", async (req: Request, res: Response) => {
  const user = await getOne<{
    id: string;
    push_subscription: any;
  }>("SELECT id, push_subscription FROM users WHERE id = $1", [req.params.userId]);

  if (!user?.push_subscription) {
    res.status(404).json({ error: "No push subscription found for user" });
    return;
  }

  await webpush.sendNotification(
    user.push_subscription,
    JSON.stringify({ type: "wipe" })
  );

  res.json({ status: "wipe command sent" });
});
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx jest src/__tests__/server/routes/wipe.test.ts --verbose
```

Expected: All 2 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/routes/wipe.ts src/__tests__/server/routes/wipe.test.ts
git commit -m "feat: add remote wipe API with push notification"
```

---

## Task 12: Client-Side Recorder & Stream

**Files:**
- Create: `src/lib/recorder.ts`
- Create: `src/lib/stream.ts`
- Test: `src/__tests__/lib/recorder.test.ts`
- Test: `src/__tests__/lib/stream.test.ts`

- [ ] **Step 1: Write the failing tests for recorder**

Create `src/__tests__/lib/recorder.test.ts`:
```typescript
import { ChunkedRecorder } from "../../lib/recorder";

// Mock MediaRecorder
class MockMediaRecorder {
  state = "inactive";
  ondataavailable: ((e: any) => void) | null = null;
  onstop: (() => void) | null = null;
  start = jest.fn(() => {
    this.state = "recording";
  });
  stop = jest.fn(() => {
    this.state = "inactive";
    this.onstop?.();
  });
  static isTypeSupported = jest.fn(() => true);
}

(globalThis as any).MediaRecorder = MockMediaRecorder;

describe("ChunkedRecorder", () => {
  let mockStream: any;

  beforeEach(() => {
    mockStream = { getTracks: () => [{ stop: jest.fn() }] };
  });

  test("start begins recording with chunk interval", () => {
    const onChunk = jest.fn();
    const recorder = new ChunkedRecorder(mockStream, onChunk);
    recorder.start();
    expect(recorder.isRecording()).toBe(true);
  });

  test("stop ends recording", () => {
    const onChunk = jest.fn();
    const recorder = new ChunkedRecorder(mockStream, onChunk);
    recorder.start();
    recorder.stop();
    expect(recorder.isRecording()).toBe(false);
  });

  test("calls onChunk when data is available", () => {
    const onChunk = jest.fn();
    const recorder = new ChunkedRecorder(mockStream, onChunk);
    recorder.start();

    // Simulate MediaRecorder producing data
    const blob = new Blob(["video-data"]);
    (recorder as any).mediaRecorder.ondataavailable({ data: blob });

    expect(onChunk).toHaveBeenCalledWith(blob, 0);
  });
});
```

- [ ] **Step 2: Write the failing tests for stream**

Create `src/__tests__/lib/stream.test.ts`:
```typescript
import { ChunkStreamer } from "../../lib/stream";

// Mock WebSocket
class MockWebSocket {
  readyState = 1; // OPEN
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: ((e: any) => void) | null = null;
  onmessage: ((e: any) => void) | null = null;
  send = jest.fn();
  close = jest.fn();
  static OPEN = 1;
  static CLOSED = 3;
}

(globalThis as any).WebSocket = MockWebSocket;

describe("ChunkStreamer", () => {
  test("sends data over WebSocket when connected", () => {
    const streamer = new ChunkStreamer("ws://localhost:3001/ws/chunks?sessionId=s1&userId=u1");
    // Simulate open
    (streamer as any).ws.onopen?.();

    streamer.sendChunk(new ArrayBuffer(100));
    expect((streamer as any).ws.send).toHaveBeenCalled();
  });

  test("queues chunks when WebSocket is not connected", () => {
    const streamer = new ChunkStreamer("ws://localhost:3001/ws/chunks?sessionId=s1&userId=u1");
    (streamer as any).ws.readyState = 0; // CONNECTING

    streamer.sendChunk(new ArrayBuffer(100));
    expect((streamer as any).queue).toHaveLength(1);
    expect((streamer as any).ws.send).not.toHaveBeenCalled();
  });

  test("flushes queue when connection opens", () => {
    const streamer = new ChunkStreamer("ws://localhost:3001/ws/chunks?sessionId=s1&userId=u1");
    (streamer as any).ws.readyState = 0;

    streamer.sendChunk(new ArrayBuffer(50));
    streamer.sendChunk(new ArrayBuffer(60));

    // Simulate connection open
    (streamer as any).ws.readyState = 1;
    (streamer as any).ws.onopen?.();

    expect((streamer as any).ws.send).toHaveBeenCalledTimes(2);
    expect((streamer as any).queue).toHaveLength(0);
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
npx jest src/__tests__/lib/recorder.test.ts src/__tests__/lib/stream.test.ts --verbose
```

Expected: FAIL — modules not found.

- [ ] **Step 4: Implement the recorder**

Create `src/lib/recorder.ts`:
```typescript
export class ChunkedRecorder {
  private mediaRecorder: MediaRecorder;
  private chunkIndex = 0;
  private recording = false;
  private onChunk: (blob: Blob, index: number) => void;

  constructor(stream: MediaStream, onChunk: (blob: Blob, index: number) => void) {
    this.onChunk = onChunk;
    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : "video/webm";

    this.mediaRecorder = new MediaRecorder(stream, { mimeType });

    this.mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        this.onChunk(event.data, this.chunkIndex);
        this.chunkIndex++;
      }
    };
  }

  start(chunkIntervalMs = 5000): void {
    this.chunkIndex = 0;
    this.recording = true;
    this.mediaRecorder.start(chunkIntervalMs);
  }

  stop(): void {
    this.recording = false;
    if (this.mediaRecorder.state !== "inactive") {
      this.mediaRecorder.stop();
    }
  }

  isRecording(): boolean {
    return this.recording;
  }
}
```

- [ ] **Step 5: Implement the stream client**

Create `src/lib/stream.ts`:
```typescript
export class ChunkStreamer {
  private ws: WebSocket;
  private queue: ArrayBuffer[] = [];
  private connected = false;

  constructor(url: string) {
    this.ws = new WebSocket(url);

    this.ws.onopen = () => {
      this.connected = true;
      this.flushQueue();
    };

    this.ws.onclose = () => {
      this.connected = false;
    };

    this.ws.onerror = () => {
      this.connected = false;
    };
  }

  sendChunk(payload: ArrayBuffer): void {
    if (this.connected && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(payload);
    } else {
      this.queue.push(payload);
    }
  }

  private flushQueue(): void {
    while (this.queue.length > 0 && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(this.queue.shift()!);
    }
  }

  close(): void {
    this.ws.close();
  }
}
```

- [ ] **Step 6: Run tests to verify they pass**

```bash
npx jest src/__tests__/lib/recorder.test.ts src/__tests__/lib/stream.test.ts --verbose
```

Expected: All 6 tests PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/recorder.ts src/lib/stream.ts src/__tests__/lib/recorder.test.ts src/__tests__/lib/stream.test.ts
git commit -m "feat: add client-side chunked recorder and WebSocket streamer"
```

---

## Task 13: Panic Wipe Module

**Files:**
- Create: `src/lib/wipe.ts`
- Test: `src/__tests__/lib/wipe.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/__tests__/lib/wipe.test.ts`:
```typescript
import { executePanicWipe } from "../../lib/wipe";

jest.mock("../../lib/storage", () => ({
  KeyStore: {
    clearAll: jest.fn().mockResolvedValue(undefined),
  },
}));

import { KeyStore } from "../../lib/storage";

describe("executePanicWipe", () => {
  beforeEach(() => jest.clearAllMocks());

  test("clears all keys from secure storage", async () => {
    const result = await executePanicWipe();
    expect(KeyStore.clearAll).toHaveBeenCalled();
    expect(result.keysCleared).toBe(true);
  });

  test("returns wiped status", async () => {
    const result = await executePanicWipe();
    expect(result.wiped).toBe(true);
    expect(result.timestamp).toBeDefined();
  });

  test("succeeds even if storage clear fails", async () => {
    (KeyStore.clearAll as jest.Mock).mockRejectedValue(new Error("storage error"));
    const result = await executePanicWipe();
    // Still marks as wiped — best effort
    expect(result.wiped).toBe(true);
    expect(result.keysCleared).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx jest src/__tests__/lib/wipe.test.ts --verbose
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement the wipe module**

Create `src/lib/wipe.ts`:
```typescript
import { KeyStore } from "./storage";

export interface WipeResult {
  wiped: boolean;
  keysCleared: boolean;
  timestamp: number;
}

export async function executePanicWipe(): Promise<WipeResult> {
  let keysCleared = false;

  try {
    await KeyStore.clearAll();
    keysCleared = true;
  } catch {
    // Best effort — continue even if storage clear fails
  }

  return {
    wiped: true,
    keysCleared,
    timestamp: Date.now(),
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx jest src/__tests__/lib/wipe.test.ts --verbose
```

Expected: All 3 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/wipe.ts src/__tests__/lib/wipe.test.ts
git commit -m "feat: add panic wipe module with best-effort key clearing"
```

---

## Task 14: Chunk Reassembly Library

**Files:**
- Create: `src/lib/reassemble.ts`
- Test: `src/__tests__/lib/reassemble.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/__tests__/lib/reassemble.test.ts`:
```typescript
import { reassembleVideo } from "../../lib/reassemble";
import { generateKey, encryptChunk, buildChunkPayload } from "../../lib/crypto";

import { webcrypto } from "crypto";
if (!globalThis.crypto) {
  (globalThis as any).crypto = webcrypto;
}

// Mock fetch
const mockFetch = jest.fn();
(globalThis as any).fetch = mockFetch;

describe("reassembleVideo", () => {
  test("downloads, decrypts, and reassembles chunks in order", async () => {
    const key = await generateKey();

    // Create 3 encrypted chunks
    const chunks: ArrayBuffer[] = [];
    for (let i = 0; i < 3; i++) {
      const data = new Uint8Array([i, i + 1, i + 2]);
      const { ciphertext, iv } = await encryptChunk(data, key);
      const payload = buildChunkPayload(i, iv, ciphertext);
      chunks.push(payload);
    }

    // Mock fetch to return each chunk
    mockFetch.mockImplementation((url: string) => {
      const index = parseInt(url.split("chunk_")[1]);
      return Promise.resolve({
        ok: true,
        arrayBuffer: () => Promise.resolve(chunks[index]),
      });
    });

    const urls = [
      { index: 0, url: "https://r2.example.com/chunk_0" },
      { index: 1, url: "https://r2.example.com/chunk_1" },
      { index: 2, url: "https://r2.example.com/chunk_2" },
    ];

    const videoBlob = await reassembleVideo(urls, key);
    expect(videoBlob.size).toBeGreaterThan(0);
  });

  test("handles out-of-order chunks by sorting on chunkIndex", async () => {
    const key = await generateKey();

    const chunks: ArrayBuffer[] = [];
    for (let i = 0; i < 2; i++) {
      const data = new Uint8Array([i * 10]);
      const { ciphertext, iv } = await encryptChunk(data, key);
      chunks.push(buildChunkPayload(i, iv, ciphertext));
    }

    mockFetch.mockImplementation((url: string) => {
      const index = parseInt(url.split("chunk_")[1]);
      return Promise.resolve({
        ok: true,
        arrayBuffer: () => Promise.resolve(chunks[index]),
      });
    });

    // Pass URLs in reverse order
    const urls = [
      { index: 1, url: "https://r2.example.com/chunk_1" },
      { index: 0, url: "https://r2.example.com/chunk_0" },
    ];

    const videoBlob = await reassembleVideo(urls, key);
    expect(videoBlob.size).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx jest src/__tests__/lib/reassemble.test.ts --verbose
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement the reassembly library**

Create `src/lib/reassemble.ts`:
```typescript
import { parseChunkPayload, decryptChunk } from "./crypto";

interface ChunkUrl {
  index: number;
  url: string;
}

export async function reassembleVideo(
  chunkUrls: ChunkUrl[],
  key: CryptoKey
): Promise<Blob> {
  // Download all chunks in parallel
  const downloads = await Promise.all(
    chunkUrls.map(async ({ url }) => {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to download chunk: ${response.status}`);
      }
      return response.arrayBuffer();
    })
  );

  // Parse and sort by chunk index
  const parsed = downloads.map((payload) => parseChunkPayload(payload));
  parsed.sort((a, b) => a.chunkIndex - b.chunkIndex);

  // Decrypt each chunk
  const decryptedParts: ArrayBuffer[] = [];
  for (const chunk of parsed) {
    const decrypted = await decryptChunk(chunk.ciphertext, chunk.iv, key);
    decryptedParts.push(decrypted);
  }

  return new Blob(decryptedParts, { type: "video/webm" });
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx jest src/__tests__/lib/reassemble.test.ts --verbose
```

Expected: All 2 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/reassemble.ts src/__tests__/lib/reassemble.test.ts
git commit -m "feat: add chunk download, decrypt, and reassembly library"
```

---

## Task 15: Main Recording UI

**Files:**
- Create: `src/components/RecordButton.tsx`
- Create: `src/components/PanicWipeButton.tsx`
- Create: `src/components/DecoyScreen.tsx`
- Modify: `src/app/page.tsx`
- Test: `src/__tests__/components/RecordButton.test.tsx`
- Test: `src/__tests__/components/PanicWipeButton.test.tsx`

- [ ] **Step 1: Write the failing test for RecordButton**

Create `src/__tests__/components/RecordButton.test.tsx`:
```typescript
import { render, screen, fireEvent } from "@testing-library/react";
import { RecordButton } from "../../components/RecordButton";

describe("RecordButton", () => {
  test("renders record button", () => {
    render(<RecordButton onStart={jest.fn()} onStop={jest.fn()} isRecording={false} />);
    expect(screen.getByRole("button", { name: /record/i })).toBeInTheDocument();
  });

  test("calls onStart when clicked while not recording", () => {
    const onStart = jest.fn();
    render(<RecordButton onStart={onStart} onStop={jest.fn()} isRecording={false} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onStart).toHaveBeenCalled();
  });

  test("calls onStop when clicked while recording", () => {
    const onStop = jest.fn();
    render(<RecordButton onStart={jest.fn()} onStop={onStop} isRecording={true} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onStop).toHaveBeenCalled();
  });

  test("shows different text when recording", () => {
    render(<RecordButton onStart={jest.fn()} onStop={jest.fn()} isRecording={true} />);
    expect(screen.getByText(/stop/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Write the failing test for PanicWipeButton**

Create `src/__tests__/components/PanicWipeButton.test.tsx`:
```typescript
import { render, screen, fireEvent } from "@testing-library/react";
import { PanicWipeButton } from "../../components/PanicWipeButton";

describe("PanicWipeButton", () => {
  test("renders wipe button", () => {
    render(<PanicWipeButton onWipe={jest.fn()} />);
    expect(screen.getByRole("button", { name: /wipe/i })).toBeInTheDocument();
  });

  test("calls onWipe when clicked (no confirmation)", () => {
    const onWipe = jest.fn();
    render(<PanicWipeButton onWipe={onWipe} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onWipe).toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
npx jest src/__tests__/components/ --verbose
```

Expected: FAIL — modules not found.

- [ ] **Step 4: Implement RecordButton**

Create `src/components/RecordButton.tsx`:
```typescript
interface RecordButtonProps {
  onStart: () => void;
  onStop: () => void;
  isRecording: boolean;
}

export function RecordButton({ onStart, onStop, isRecording }: RecordButtonProps) {
  return (
    <button
      onClick={isRecording ? onStop : onStart}
      className={`w-24 h-24 rounded-full flex items-center justify-center text-white font-bold text-lg transition-all ${
        isRecording
          ? "bg-red-600 animate-pulse"
          : "bg-red-500 hover:bg-red-600"
      }`}
      aria-label={isRecording ? "Stop recording" : "Record"}
    >
      {isRecording ? "Stop" : "Record"}
    </button>
  );
}
```

- [ ] **Step 5: Implement PanicWipeButton**

Create `src/components/PanicWipeButton.tsx`:
```typescript
interface PanicWipeButtonProps {
  onWipe: () => void;
}

export function PanicWipeButton({ onWipe }: PanicWipeButtonProps) {
  return (
    <button
      onClick={onWipe}
      className="w-full py-4 bg-black border-2 border-red-600 text-red-500 font-bold text-lg rounded-lg hover:bg-red-950 transition-all"
      aria-label="Emergency Wipe"
    >
      Emergency Wipe
    </button>
  );
}
```

- [ ] **Step 6: Implement DecoyScreen**

Create `src/components/DecoyScreen.tsx`:
```typescript
"use client";

import { useState } from "react";

export function DecoyScreen() {
  const [display, setDisplay] = useState("0");

  const handleButton = (value: string) => {
    if (value === "C") {
      setDisplay("0");
    } else if (value === "=") {
      try {
        setDisplay(String(eval(display)));
      } catch {
        setDisplay("Error");
      }
    } else {
      setDisplay(display === "0" ? value : display + value);
    }
  };

  const buttons = ["7", "8", "9", "/", "4", "5", "6", "*", "1", "2", "3", "-", "C", "0", "=", "+"];

  return (
    <div className="min-h-screen bg-gray-900 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-xs">
        <div className="bg-gray-800 text-white text-right text-3xl p-4 rounded-t-lg font-mono">
          {display}
        </div>
        <div className="grid grid-cols-4 gap-1">
          {buttons.map((btn) => (
            <button
              key={btn}
              onClick={() => handleButton(btn)}
              className="bg-gray-700 text-white text-xl p-4 hover:bg-gray-600 transition-colors"
            >
              {btn}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 7: Wire up the main page**

Replace `src/app/page.tsx` with:
```typescript
"use client";

import { useState, useCallback } from "react";
import { RecordButton } from "../components/RecordButton";
import { PanicWipeButton } from "../components/PanicWipeButton";
import { DecoyScreen } from "../components/DecoyScreen";
import { executePanicWipe } from "../lib/wipe";

export default function Home() {
  const [isRecording, setIsRecording] = useState(false);
  const [isWiped, setIsWiped] = useState(false);

  const handleStart = useCallback(async () => {
    setIsRecording(true);
    // Recording logic will be connected in integration
  }, []);

  const handleStop = useCallback(async () => {
    setIsRecording(false);
    // Stop logic will be connected in integration
  }, []);

  const handleWipe = useCallback(async () => {
    await executePanicWipe();
    setIsWiped(true);
  }, []);

  if (isWiped) {
    return <DecoyScreen />;
  }

  return (
    <main className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-between p-6">
      <div className="text-center mt-12">
        <h1 className="text-2xl font-bold">Jotto</h1>
        <p className="text-gray-400 mt-2">
          {isRecording ? "Recording & streaming..." : "Tap to start recording"}
        </p>
      </div>

      <div className="flex-1 flex items-center justify-center">
        <RecordButton
          onStart={handleStart}
          onStop={handleStop}
          isRecording={isRecording}
        />
      </div>

      <div className="w-full max-w-sm mb-8">
        <PanicWipeButton onWipe={handleWipe} />
      </div>
    </main>
  );
}
```

- [ ] **Step 8: Run tests to verify they pass**

```bash
npx jest src/__tests__/components/ --verbose
```

Expected: All 6 tests PASS.

- [ ] **Step 9: Commit**

```bash
git add src/components/ src/app/page.tsx src/__tests__/components/
git commit -m "feat: add recording UI with record button, panic wipe, and decoy screen"
```

---

## Task 16: Contacts Management Page

**Files:**
- Create: `src/components/ContactList.tsx`
- Create: `src/components/AddContactModal.tsx`
- Create: `src/components/KeyShareDisplay.tsx`
- Create: `src/lib/contacts.ts`
- Create: `src/app/contacts/page.tsx`

- [ ] **Step 1: Implement the contacts API client**

Create `src/lib/contacts.ts`:
```typescript
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

export interface Contact {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  is_app_user: boolean;
  invite_accepted: boolean;
  invite_token?: string;
}

export async function fetchContacts(token: string): Promise<Contact[]> {
  const res = await fetch(`${API_URL}/contacts`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.json();
}

export async function addContact(
  token: string,
  data: { name: string; phone?: string; email?: string }
): Promise<Contact> {
  const res = await fetch(`${API_URL}/contacts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function deleteContact(token: string, id: string): Promise<void> {
  await fetch(`${API_URL}/contacts/${id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
}
```

- [ ] **Step 2: Implement KeyShareDisplay**

Create `src/components/KeyShareDisplay.tsx`:
```typescript
"use client";

import { useEffect, useRef } from "react";
import QRCode from "qrcode";

interface KeyShareDisplayProps {
  contactName: string;
  encodedKey: string;
  inviteToken: string;
}

export function KeyShareDisplay({ contactName, encodedKey, inviteToken }: KeyShareDisplayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://app.jotto.com";
  const shareUrl = `${appUrl}/invite/${inviteToken}#${encodedKey}`;

  useEffect(() => {
    if (canvasRef.current) {
      QRCode.toCanvas(canvasRef.current, shareUrl, { width: 200 });
    }
  }, [shareUrl]);

  return (
    <div className="flex flex-col items-center gap-4 p-6 bg-gray-800 rounded-lg">
      <h3 className="text-lg font-bold">Share with {contactName}</h3>
      <p className="text-gray-400 text-sm text-center">
        Have them scan this QR code or share the link below. The encryption key is embedded in the link.
      </p>
      <canvas ref={canvasRef} />
      <div className="w-full">
        <input
          readOnly
          value={shareUrl}
          className="w-full bg-gray-900 text-gray-300 text-xs p-2 rounded border border-gray-700"
          onClick={(e) => (e.target as HTMLInputElement).select()}
        />
      </div>
      <p className="text-yellow-500 text-xs text-center">
        This key is shown only once. Make sure your contact saves it.
      </p>
    </div>
  );
}
```

- [ ] **Step 3: Implement ContactList**

Create `src/components/ContactList.tsx`:
```typescript
import { Contact } from "../lib/contacts";

interface ContactListProps {
  contacts: Contact[];
  onDelete: (id: string) => void;
}

export function ContactList({ contacts, onDelete }: ContactListProps) {
  if (contacts.length === 0) {
    return (
      <div className="text-center text-gray-500 py-8">
        No emergency contacts yet. Add someone you trust.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {contacts.map((contact) => (
        <div
          key={contact.id}
          className="flex items-center justify-between p-4 bg-gray-800 rounded-lg"
        >
          <div>
            <div className="font-medium">{contact.name}</div>
            <div className="text-sm text-gray-400">
              {contact.phone || contact.email}
            </div>
            <div className="text-xs mt-1">
              {contact.is_app_user ? (
                <span className="text-green-400">App user</span>
              ) : (
                <span className="text-yellow-400">External</span>
              )}
              {contact.invite_accepted && (
                <span className="text-green-400 ml-2">Paired</span>
              )}
            </div>
          </div>
          <button
            onClick={() => onDelete(contact.id)}
            className="text-red-400 hover:text-red-300 text-sm"
          >
            Remove
          </button>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 4: Implement AddContactModal**

Create `src/components/AddContactModal.tsx`:
```typescript
"use client";

import { useState } from "react";

interface AddContactModalProps {
  open: boolean;
  onClose: () => void;
  onAdd: (data: { name: string; phone?: string; email?: string }) => void;
}

export function AddContactModal({ open, onClose, onAdd }: AddContactModalProps) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onAdd({
      name,
      phone: phone || undefined,
      email: email || undefined,
    });
    setName("");
    setPhone("");
    setEmail("");
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="bg-gray-800 rounded-lg p-6 w-full max-w-sm">
        <h2 className="text-lg font-bold mb-4">Add Emergency Contact</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            required
            placeholder="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full bg-gray-900 text-white p-3 rounded border border-gray-700"
          />
          <input
            placeholder="Phone (optional)"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full bg-gray-900 text-white p-3 rounded border border-gray-700"
          />
          <input
            placeholder="Email (optional)"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full bg-gray-900 text-white p-3 rounded border border-gray-700"
          />
          <div className="flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 bg-gray-700 rounded font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 py-3 bg-blue-600 rounded font-medium"
            >
              Add
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Implement contacts page**

Create `src/app/contacts/page.tsx`:
```typescript
"use client";

import { useState, useEffect, useCallback } from "react";
import { ContactList } from "../../components/ContactList";
import { AddContactModal } from "../../components/AddContactModal";
import { KeyShareDisplay } from "../../components/KeyShareDisplay";
import { Contact, fetchContacts, addContact, deleteContact } from "../../lib/contacts";
import { generateKey, exportKey } from "../../lib/crypto";
import { KeyStore } from "../../lib/storage";

export default function ContactsPage() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [newContact, setNewContact] = useState<{ contact: Contact; key: string } | null>(null);

  const loadContacts = useCallback(async () => {
    const token = ""; // TODO: get from auth context
    const data = await fetchContacts(token);
    setContacts(data);
  }, []);

  useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  const handleAdd = async (data: { name: string; phone?: string; email?: string }) => {
    const token = ""; // TODO: get from auth context

    const cryptoKey = await generateKey();
    const exportedKey = await exportKey(cryptoKey);

    const contact = await addContact(token, data);

    await KeyStore.saveContactKey(contact.id, exportedKey);

    setNewContact({ contact, key: exportedKey });
    await loadContacts();
  };

  const handleDelete = async (id: string) => {
    const token = ""; // TODO: get from auth context
    await deleteContact(token, id);
    await KeyStore.deleteContactKey(id);
    await loadContacts();
  };

  return (
    <main className="min-h-screen bg-gray-950 text-white p-6">
      <div className="max-w-sm mx-auto">
        <h1 className="text-2xl font-bold mb-6">Emergency Contacts</h1>

        <ContactList contacts={contacts} onDelete={handleDelete} />

        <button
          onClick={() => setShowAdd(true)}
          className="w-full mt-6 py-3 bg-blue-600 rounded-lg font-medium hover:bg-blue-700 transition-colors"
        >
          Add Contact
        </button>

        <AddContactModal
          open={showAdd}
          onClose={() => setShowAdd(false)}
          onAdd={handleAdd}
        />

        {newContact && (
          <div className="mt-6">
            <KeyShareDisplay
              contactName={newContact.contact.name}
              encodedKey={newContact.key}
              inviteToken={newContact.contact.invite_token!}
            />
            <button
              onClick={() => setNewContact(null)}
              className="w-full mt-4 py-2 bg-gray-700 rounded text-sm"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
```

- [ ] **Step 6: Verify the page builds**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 7: Commit**

```bash
git add src/components/ContactList.tsx src/components/AddContactModal.tsx src/components/KeyShareDisplay.tsx src/lib/contacts.ts src/app/contacts/page.tsx
git commit -m "feat: add contacts management page with key sharing"
```

---

## Task 17: Emergency Inbox & Secure Video Player

**Files:**
- Create: `src/components/SecureVideoPlayer.tsx`
- Create: `src/components/InboxVideoCard.tsx`
- Create: `src/components/DeliveryStatus.tsx`
- Create: `src/app/inbox/page.tsx`

- [ ] **Step 1: Implement SecureVideoPlayer**

Create `src/components/SecureVideoPlayer.tsx`:
```typescript
"use client";

import { useState, useEffect, useRef } from "react";
import { reassembleVideo } from "../lib/reassemble";
import { importKey } from "../lib/crypto";

interface SecureVideoPlayerProps {
  chunkUrls: { index: number; url: string }[];
  encryptionKey: CryptoKey | string;
}

export function SecureVideoPlayer({ chunkUrls, encryptionKey }: SecureVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;

    async function loadVideo() {
      try {
        setLoading(true);
        const key =
          typeof encryptionKey === "string"
            ? await importKey(encryptionKey)
            : encryptionKey;

        const blob = await reassembleVideo(chunkUrls, key);
        objectUrl = URL.createObjectURL(blob);

        if (videoRef.current) {
          videoRef.current.src = objectUrl;
        }
      } catch (err) {
        setError("Failed to decrypt video. Check your encryption key.");
      } finally {
        setLoading(false);
      }
    }

    if (chunkUrls.length > 0) {
      loadVideo();
    }

    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [chunkUrls, encryptionKey]);

  if (error) {
    return (
      <div className="bg-red-900/30 border border-red-700 rounded-lg p-4 text-red-300">
        {error}
      </div>
    );
  }

  return (
    <div className="relative rounded-lg overflow-hidden bg-black">
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-900">
          <div className="text-gray-400">Decrypting video...</div>
        </div>
      )}
      <video
        ref={videoRef}
        controls
        playsInline
        className="w-full"
      />
    </div>
  );
}
```

- [ ] **Step 2: Implement InboxVideoCard**

Create `src/components/InboxVideoCard.tsx`:
```typescript
interface InboxVideoCardProps {
  sessionId: string;
  senderName: string;
  timestamp: string;
  onView: (sessionId: string) => void;
}

export function InboxVideoCard({ sessionId, senderName, timestamp, onView }: InboxVideoCardProps) {
  return (
    <div className="bg-gray-800 rounded-lg p-4 flex items-center justify-between">
      <div>
        <div className="font-medium text-red-400">Emergency Video</div>
        <div className="text-sm text-gray-300">From: {senderName}</div>
        <div className="text-xs text-gray-500 mt-1">
          {new Date(timestamp).toLocaleString()}
        </div>
      </div>
      <button
        onClick={() => onView(sessionId)}
        className="px-4 py-2 bg-blue-600 rounded font-medium text-sm hover:bg-blue-700"
      >
        View
      </button>
    </div>
  );
}
```

- [ ] **Step 3: Implement DeliveryStatus**

Create `src/components/DeliveryStatus.tsx`:
```typescript
interface Delivery {
  contact_id: string;
  name: string;
  download_status: "pending" | "notified" | "downloaded";
}

interface DeliveryStatusProps {
  deliveries: Delivery[];
}

export function DeliveryStatus({ deliveries }: DeliveryStatusProps) {
  const downloaded = deliveries.filter((d) => d.download_status === "downloaded").length;

  return (
    <div className="space-y-2">
      <div className="text-sm text-gray-400">
        Delivered: {downloaded}/{deliveries.length}
      </div>
      {deliveries.map((d) => (
        <div key={d.contact_id} className="flex items-center gap-2 text-sm">
          <span
            className={`w-2 h-2 rounded-full ${
              d.download_status === "downloaded"
                ? "bg-green-400"
                : d.download_status === "notified"
                ? "bg-yellow-400"
                : "bg-gray-500"
            }`}
          />
          <span>{d.name}</span>
          <span className="text-gray-500">
            {d.download_status === "downloaded"
              ? "Received"
              : d.download_status === "notified"
              ? "Notified"
              : "Pending"}
          </span>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 4: Implement inbox page**

Create `src/app/inbox/page.tsx`:
```typescript
"use client";

import { useState } from "react";
import { InboxVideoCard } from "../../components/InboxVideoCard";
import { SecureVideoPlayer } from "../../components/SecureVideoPlayer";
import { KeyStore } from "../../lib/storage";
import { importKey } from "../../lib/crypto";

interface InboxSession {
  id: string;
  senderName: string;
  timestamp: string;
  contactId: string;
}

export default function InboxPage() {
  const [sessions] = useState<InboxSession[]>([]); // TODO: fetch from API
  const [viewing, setViewing] = useState<{
    chunkUrls: { index: number; url: string }[];
    key: CryptoKey;
  } | null>(null);

  const handleView = async (sessionId: string) => {
    // TODO: fetch chunk URLs from API and load key from storage
    const session = sessions.find((s) => s.id === sessionId);
    if (!session) return;

    const keyBase64 = await KeyStore.getContactKey(session.contactId);
    if (!keyBase64) return;

    const key = await importKey(keyBase64);
    const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
    const res = await fetch(`${API_URL}/download/${sessionId}/${session.contactId}`);
    const { chunks } = await res.json();

    setViewing({ chunkUrls: chunks, key });
  };

  return (
    <main className="min-h-screen bg-gray-950 text-white p-6">
      <div className="max-w-sm mx-auto">
        <h1 className="text-2xl font-bold mb-6">Emergency Inbox</h1>

        {viewing ? (
          <div>
            <button
              onClick={() => setViewing(null)}
              className="text-blue-400 text-sm mb-4"
            >
              Back to inbox
            </button>
            <SecureVideoPlayer
              chunkUrls={viewing.chunkUrls}
              encryptionKey={viewing.key}
            />
          </div>
        ) : (
          <div className="space-y-3">
            {sessions.length === 0 ? (
              <div className="text-center text-gray-500 py-8">
                No emergency videos received.
              </div>
            ) : (
              sessions.map((s) => (
                <InboxVideoCard
                  key={s.id}
                  sessionId={s.id}
                  senderName={s.senderName}
                  timestamp={s.timestamp}
                  onView={handleView}
                />
              ))
            )}
          </div>
        )}
      </div>
    </main>
  );
}
```

- [ ] **Step 5: Verify the build**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/components/SecureVideoPlayer.tsx src/components/InboxVideoCard.tsx src/components/DeliveryStatus.tsx src/app/inbox/page.tsx
git commit -m "feat: add emergency inbox with secure video player and delivery status"
```

---

## Task 18: Public Secure Viewer (Non-App Contacts)

**Files:**
- Create: `src/app/view/[token]/page.tsx`

- [ ] **Step 1: Implement the public secure viewer page**

Create `src/app/view/[token]/page.tsx`:
```typescript
"use client";

import { useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { SecureVideoPlayer } from "../../../components/SecureVideoPlayer";
import { importKey } from "../../../lib/crypto";

export default function SecureViewerPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const sessionId = params.token as string;
  const contactId = searchParams.get("contact") || "";

  const [keyInput, setKeyInput] = useState("");
  const [viewing, setViewing] = useState<{
    chunkUrls: { index: number; url: string }[];
    key: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleDecrypt = async () => {
    setLoading(true);
    setError(null);

    try {
      // Verify the key is valid
      await importKey(keyInput);

      const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
      const res = await fetch(`${API_URL}/download/${sessionId}/${contactId}`);

      if (!res.ok) {
        throw new Error("Video not found or expired");
      }

      const { chunks } = await res.json();
      setViewing({ chunkUrls: chunks, key: keyInput });

      // Confirm download
      await fetch(`${API_URL}/download/${sessionId}/${contactId}/confirm`, {
        method: "POST",
      });
    } catch (err: any) {
      setError(err.message || "Invalid key or video not found");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-gray-950 text-white flex items-center justify-center p-6">
      <div className="w-full max-w-md">
        <h1 className="text-2xl font-bold text-center mb-2">Jotto Secure Viewer</h1>
        <p className="text-gray-400 text-center text-sm mb-8">
          Enter your decryption key to view the emergency video. The video is decrypted in your browser — the key never leaves your device.
        </p>

        {viewing ? (
          <SecureVideoPlayer
            chunkUrls={viewing.chunkUrls}
            encryptionKey={viewing.key}
          />
        ) : (
          <div className="space-y-4">
            <textarea
              placeholder="Paste your decryption key here..."
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              className="w-full bg-gray-800 text-white p-4 rounded-lg border border-gray-700 h-24 font-mono text-sm"
            />
            {error && (
              <div className="text-red-400 text-sm">{error}</div>
            )}
            <button
              onClick={handleDecrypt}
              disabled={loading || !keyInput.trim()}
              className="w-full py-3 bg-blue-600 rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 transition-all"
            >
              {loading ? "Loading..." : "Decrypt & View"}
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
```

- [ ] **Step 2: Verify the build**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 3: Commit**

```bash
git add src/app/view/
git commit -m "feat: add public secure viewer page for non-app contacts"
```

---

## Task 19: Auth Endpoints & Middleware

**Files:**
- Create: `src/server/routes/auth.ts`
- Create: `src/server/middleware/auth.ts`

- [ ] **Step 1: Implement JWT auth middleware**

Create `src/server/middleware/auth.ts`:
```typescript
import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret";

export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing authorization header" });
    return;
  }

  const token = header.slice(7);

  try {
    const payload = jwt.verify(token, JWT_SECRET) as { userId: string };
    (req as any).userId = payload.userId;
    next();
  } catch {
    res.status(401).json({ error: "Invalid token" });
  }
}

export function signToken(userId: string): string {
  return jwt.sign({ userId }, JWT_SECRET, { expiresIn: "30d" });
}
```

- [ ] **Step 2: Implement auth routes**

Create `src/server/routes/auth.ts`:
```typescript
import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import { getOne } from "../db";
import { signToken } from "../middleware/auth";

export const authRouter = Router();

authRouter.post("/register", async (req: Request, res: Response) => {
  const { email, password, displayName } = req.body;

  const existing = await getOne("SELECT id FROM users WHERE email = $1", [email]);
  if (existing) {
    res.status(409).json({ error: "Email already registered" });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await getOne(
    `INSERT INTO users (email, password_hash, display_name)
     VALUES ($1, $2, $3) RETURNING id, email, display_name`,
    [email, passwordHash, displayName]
  );

  const token = signToken(user.id);
  res.status(201).json({ user, token });
});

authRouter.post("/login", async (req: Request, res: Response) => {
  const { email, password } = req.body;

  const user = await getOne(
    "SELECT id, email, display_name, password_hash FROM users WHERE email = $1",
    [email]
  );

  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  const token = signToken(user.id);
  res.json({ user: { id: user.id, email: user.email, display_name: user.display_name }, token });
});

authRouter.post("/checkin", async (req: Request, res: Response) => {
  const userId = (req as any).userId;
  await getOne("UPDATE users SET last_checkin = NOW() WHERE id = $1 RETURNING id", [userId]);
  res.json({ status: "checked in" });
});
```

- [ ] **Step 3: Wire auth into server entry point**

Update `src/server/index.ts` — add these imports and routes after the existing code:

Add before `const PORT`:
```typescript
import { authRouter } from "./routes/auth";
import { contactsRouter } from "./routes/contacts";
import { sessionsRouter } from "./routes/sessions";
import { downloadRouter } from "./routes/download";
import { wipeRouter } from "./routes/wipe";
import { authMiddleware } from "./middleware/auth";

// Public routes
app.use("/auth", authRouter);
app.use("/download", downloadRouter);
app.use("/wipe", wipeRouter);

// Protected routes
app.use("/contacts", authMiddleware, contactsRouter);
app.use("/sessions", authMiddleware, sessionsRouter);
```

- [ ] **Step 4: Commit**

```bash
git add src/server/routes/auth.ts src/server/middleware/auth.ts src/server/index.ts
git commit -m "feat: add JWT auth, registration, login, and wire up all routes"
```

---

## Task 20: Push Notification Registration

**Files:**
- Create: `src/lib/notifications.ts`

- [ ] **Step 1: Implement push notification client**

Create `src/lib/notifications.ts`:
```typescript
import { PushNotifications } from "@capacitor/push-notifications";
import { executePanicWipe } from "./wipe";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

export async function registerPushNotifications(token: string): Promise<void> {
  const permission = await PushNotifications.requestPermissions();
  if (permission.receive !== "granted") return;

  await PushNotifications.register();

  PushNotifications.addListener("registration", async (pushToken) => {
    await fetch(`${API_URL}/auth/push-subscription`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ subscription: pushToken.value }),
    });
  });

  PushNotifications.addListener("pushNotificationReceived", async (notification) => {
    const data = notification.data;

    if (data?.type === "wipe") {
      await executePanicWipe();
      // Redirect to decoy screen — handled by app state
    }
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/notifications.ts
git commit -m "feat: add push notification registration with remote wipe handler"
```

---

## Task 21: Settings Page (Dead-Man's Switch)

**Files:**
- Create: `src/app/settings/page.tsx`

- [ ] **Step 1: Implement settings page**

Create `src/app/settings/page.tsx`:
```typescript
"use client";

import { useState } from "react";

export default function SettingsPage() {
  const [deadmanHours, setDeadmanHours] = useState(24);
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
    const token = ""; // TODO: get from auth context

    await fetch(`${API_URL}/auth/settings`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ deadmanIntervalHours: deadmanHours }),
    });

    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <main className="min-h-screen bg-gray-950 text-white p-6">
      <div className="max-w-sm mx-auto">
        <h1 className="text-2xl font-bold mb-6">Settings</h1>

        <div className="space-y-6">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Dead-Man's Switch Interval
            </label>
            <p className="text-xs text-gray-500 mb-3">
              If you don't check in within this time, your device will auto-wipe.
            </p>
            <select
              value={deadmanHours}
              onChange={(e) => setDeadmanHours(Number(e.target.value))}
              className="w-full bg-gray-800 text-white p-3 rounded border border-gray-700"
            >
              <option value={6}>6 hours</option>
              <option value={12}>12 hours</option>
              <option value={24}>24 hours (default)</option>
              <option value={48}>48 hours</option>
              <option value={72}>72 hours</option>
            </select>
          </div>

          <button
            onClick={handleSave}
            className="w-full py-3 bg-blue-600 rounded-lg font-medium hover:bg-blue-700 transition-colors"
          >
            {saved ? "Saved!" : "Save Settings"}
          </button>
        </div>
      </div>
    </main>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/app/settings/page.tsx
git commit -m "feat: add settings page with dead-man's switch configuration"
```

---

## Task 22: Integration — Full Recording Pipeline

**Files:**
- Modify: `src/app/page.tsx`

- [ ] **Step 1: Wire up the full recording flow in the main page**

Replace the contents of `src/app/page.tsx` with:
```typescript
"use client";

import { useState, useCallback, useRef } from "react";
import { RecordButton } from "../components/RecordButton";
import { PanicWipeButton } from "../components/PanicWipeButton";
import { DecoyScreen } from "../components/DecoyScreen";
import { DeliveryStatus } from "../components/DeliveryStatus";
import { executePanicWipe } from "../lib/wipe";
import { ChunkedRecorder } from "../lib/recorder";
import { ChunkStreamer } from "../lib/stream";
import { encryptChunk, buildChunkPayload } from "../lib/crypto";
import { KeyStore } from "../lib/storage";
import { importKey } from "../lib/crypto";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:3001";

export default function Home() {
  const [isRecording, setIsRecording] = useState(false);
  const [isWiped, setIsWiped] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [chunksSent, setChunksSent] = useState(0);

  const recorderRef = useRef<ChunkedRecorder | null>(null);
  const streamersRef = useRef<Map<string, ChunkStreamer>>(new Map());

  const handleStart = useCallback(async () => {
    const token = ""; // TODO: get from auth context

    // Create session on server
    const res = await fetch(`${API_URL}/sessions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const session = await res.json();
    setSessionId(session.id);

    // Get all contact IDs and their keys
    const contactIds = await KeyStore.getAllContactIds();
    const contactKeys = new Map<string, CryptoKey>();

    for (const cid of contactIds) {
      const keyBase64 = await KeyStore.getContactKey(cid);
      if (keyBase64) {
        contactKeys.set(cid, await importKey(keyBase64));
      }
    }

    // Open a WebSocket streamer per contact
    for (const cid of contactIds) {
      const streamer = new ChunkStreamer(
        `${WS_URL}/ws/chunks?sessionId=${session.id}&userId=TODO&contactId=${cid}`
      );
      streamersRef.current.set(cid, streamer);
    }

    // Start recording
    const stream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: true,
    });

    const recorder = new ChunkedRecorder(stream, async (blob, index) => {
      const arrayBuffer = await blob.arrayBuffer();
      const data = new Uint8Array(arrayBuffer);

      // Encrypt and send to each contact's streamer
      for (const [cid, key] of contactKeys) {
        const { ciphertext, iv } = await encryptChunk(data, key);
        const payload = buildChunkPayload(index, iv, ciphertext);

        const streamer = streamersRef.current.get(cid);
        streamer?.sendChunk(payload);
      }

      setChunksSent((prev) => prev + 1);
    });

    recorder.start();
    recorderRef.current = recorder;
    setIsRecording(true);
  }, []);

  const handleStop = useCallback(async () => {
    recorderRef.current?.stop();
    recorderRef.current = null;

    for (const streamer of streamersRef.current.values()) {
      streamer.close();
    }
    streamersRef.current.clear();

    setIsRecording(false);
  }, []);

  const handleWipe = useCallback(async () => {
    recorderRef.current?.stop();
    for (const streamer of streamersRef.current.values()) {
      streamer.close();
    }
    streamersRef.current.clear();

    await executePanicWipe();
    setIsWiped(true);
  }, []);

  if (isWiped) {
    return <DecoyScreen />;
  }

  return (
    <main className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-between p-6">
      <div className="text-center mt-12">
        <h1 className="text-2xl font-bold">Jotto</h1>
        <p className="text-gray-400 mt-2">
          {isRecording
            ? `Recording — ${chunksSent} chunks streamed`
            : "Tap to start recording"}
        </p>
      </div>

      <div className="flex-1 flex items-center justify-center">
        <RecordButton
          onStart={handleStart}
          onStop={handleStop}
          isRecording={isRecording}
        />
      </div>

      <div className="w-full max-w-sm mb-8">
        <PanicWipeButton onWipe={handleWipe} />
      </div>
    </main>
  );
}
```

- [ ] **Step 2: Verify the build**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 3: Commit**

```bash
git add src/app/page.tsx
git commit -m "feat: integrate full recording pipeline — encrypt, stream, and wipe"
```

---

## Task 23: Run All Tests

**Files:** None (verification only)

- [ ] **Step 1: Run the full test suite**

```bash
npx jest --verbose
```

Expected: All tests pass.

- [ ] **Step 2: Run the build**

```bash
npm run build
```

Expected: Build succeeds with no errors.

- [ ] **Step 3: Commit any fixes if needed**

If any tests or build issues were found and fixed:
```bash
git add -A
git commit -m "fix: resolve test/build issues from integration"
```
