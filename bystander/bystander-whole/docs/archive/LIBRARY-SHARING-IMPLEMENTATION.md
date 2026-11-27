# Library Sharing Implementation Plan

**Date:** 2026-02-05
**Spec:** `docs/specs/LIBRARY-SHARING-SPEC.md`
**Status:** Ready for implementation

---

## AMENDMENTS (2026-02-05) — READ FIRST

These override the original plan wherever they conflict. From 8-reviewer architecture review.

### AM1: `wrapped_video_key` column — add to schema + recording pipeline

The `videos` table needs a new column for the library-key-wrapped video key. Add to migration `013_library_sharing.sql`:

```sql
ALTER TABLE videos ADD COLUMN wrapped_library_key TEXT;
```

The recording pipeline must populate this. In `ChunkUploader.kt` or `UploadManager.kt`, after generating the video key, also wrap it with the library key:

```kotlin
val libraryKey = secureKeyStorage.getLibraryKey()
if (libraryKey != null) {
    val wrappedForLibrary = MasterKeyManager.wrapKeyWith(videoKey, libraryKey)
    // Include in completeVideo() API call
}
```

The backend `completeVideo()` endpoint must accept and store `wrapped_library_key`.

**Access endpoint query becomes:** `SELECT id, client_id, created_at, total_chunks, wrapped_library_key FROM videos WHERE ...`

### AM2: No `Buffer` in Cloudflare Workers

Workers run on V8 isolate. `Buffer`, `process`, `require`, `fs` do NOT exist. Use:
- `Uint8Array` instead of `Buffer`
- `btoa()/atob()` or a base64 helper for encoding
- `crypto.subtle` (Web Crypto API) for crypto
- `c.env.VARIABLE_NAME` instead of `process.env`
- `TextEncoder`/`TextDecoder` for string↔bytes

The existing backend code (`index.ts`) uses none of these Node.js APIs. Follow existing patterns.

**Base64 helper pattern (use this):**
```typescript
function toBase64(bytes: Uint8Array): string {
    return btoa(String.fromCharCode(...bytes));
}
function fromBase64(b64: string): Uint8Array {
    return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}
```

### AM3: Feature flag — use `c.env` and `BuildConfig`

**Backend:** Replace `process.env.LIBRARY_SHARING_ENABLED` with:
```typescript
const isEnabled = c.env.LIBRARY_SHARING_ENABLED === 'true';
```

**Android:** Replace `RemoteConfig.getBoolean(...)` with:
```kotlin
val LIBRARY_SHARING_ENABLED = BuildConfig.DEBUG // Always on in debug for prototype
```

### AM4: Route ordering — static before parametric

In `library-shares.ts`, define routes in this order:
1. `GET /access` (static)
2. `GET /mine` (static)
3. `GET /:token` (parametric — catches everything else)

If `/:token` is defined first, requests to `/access` and `/mine` will be caught by it.

### AM5: `CryptoUtils` — use existing `MasterKeyManager`

Do NOT create a new `CryptoUtils` class. The existing `MasterKeyManager` already has:
- `wrapKeyWith(plaintext: ByteArray, key: ByteArray): String` — returns Base64(nonce‖ciphertext‖tag)
- `unwrapKeyWith(wrapped: String, key: ByteArray): ByteArray?` — decrypts

All plan references to `CryptoUtils.aesGcmEncrypt/Decrypt` should use `MasterKeyManager.wrapKeyWith/unwrapKeyWith` instead.

**Wire format:** `nonce(12 bytes) || ciphertext || gcmTag(16 bytes)`, encoded as standard Base64 no-wrap.

**Android-B owns any extensions to `MasterKeyManager` if needed.**

### AM6: DiagnosticLogger — use existing API

The existing `DiagnosticLogger` has: `d(tag, message)`, `i(tag, message)`, `w(tag, message)`, `e(tag, message)`.

Use the existing API:
```kotlin
DiagnosticLogger.d(TAG, "SHARE_CREATE_START input=$input state=$state")
```

Do NOT create a new `log()` method with vararg pairs. 8 files already use the existing API.

### AM7: Deep link intent filter

Android-B must add to `AndroidManifest.xml`:
```xml
<intent-filter android:autoVerify="true">
    <action android:name="android.intent.action.VIEW" />
    <category android:name="android.intent.category.DEFAULT" />
    <category android:name="android.intent.category.BROWSABLE" />
    <data android:scheme="https" android:host="witness.video" android:pathPrefix="/share" />
</intent-filter>
```

### AM8: Phase ordering fix

Library key generation must happen BEFORE share creation. Order:
1. Phase 5 (ManifestManager) — includes `ensureLibraryKey()` method
2. Phase 8 (Registration) — calls `ensureLibraryKey()` at signup
3. Phase 6 (Share Creation) — can now call `getLibraryKey()` safely

Add `ensureLibraryKey()` to `SecureKeyStorage`:
```kotlin
fun ensureLibraryKey(): ByteArray {
    return getLibraryKey() ?: generateLibraryKey()
}
```

This handles both new users (generated at registration) and existing users (generated on first share attempt).

### AM9: Backend must output API types contract

Backend agent must create `src/types/library-shares-api.ts` with TypeScript interfaces for all request/response shapes. Android agents reference this for field names (snake_case in JSON, camelCase in Kotlin).

### AM10: E2E test helpers — implement, don't stub

`createTestAccount()` and `createTestVideo()` must have real implementations using the existing test infrastructure. Look at existing test helpers in `__tests__/` for patterns.

### AM11: Contact status sync (PENDING → ACTIVE)

**Problem:** When a recipient claims a share, the sharer's app still shows contact as "PENDING" forever. The backend tracks `claimed` status but never notifies the sharer.

**Solution:** Poll share status when user opens contacts list.

**Android-A owns this** (same agent handling share creation in AddContactActivity).

**Implementation:**

1. **TrustedContactsActivity.onResume()** — sync contact statuses:
```kotlin
private fun syncContactStatuses() {
    lifecycleScope.launch {
        try {
            val shares = librarySharesApiClient.getMyShares()
            val contacts = repository.getAllContacts()

            for (contact in contacts) {
                if (contact.status == ContactStatus.PENDING) {
                    // Find share for this contact's inbox
                    val share = shares.find { it.inboxId == contact.inboxId }
                    if (share?.claimed == true) {
                        repository.updateContactStatus(contact.id, ContactStatus.ACTIVE)
                        DiagnosticLogger.i(TAG, "CONTACT_STATUS_SYNC: ${contact.id} PENDING→ACTIVE")
                    }
                }
            }
        } catch (e: Exception) {
            DiagnosticLogger.w(TAG, "CONTACT_STATUS_SYNC_FAILED: ${e.message}")
            // Non-fatal — UI still works, just shows stale status
        }
    }
}
```

2. **LibrarySharesApiClient.getMyShares()** — already returns `claimed` field via `GET /api/library-shares/mine`

3. **Backend GET /api/library-shares/mine** — must include `inbox_id` in response so Android can match shares to contacts:
```typescript
// In library-shares.ts GET /mine response:
{
    token: share.token,
    claimed: share.claimed === 1,
    inbox_id: share.inbox_id,  // ADD THIS
    // ...
}
```

**Test:** Create contact → send invite → claim share → reopen contacts list → verify status = ACTIVE

### AM12: Abstract VideoKeyStorage interface — enable drop-in library sharing

**Problem:** `RecordingSession` directly calls `SecureKeyStorage` and `WrappedKeyStore` methods. When library sharing is ready, we'd need to modify recording code.

**Goal:** Abstract key storage so library sharing is a drop-in replacement with zero changes to recording behavior.

**Implementation (Android-B owns this, do BEFORE Phase 5):**

1. **Create interface** `VideoKeyStorage.kt`:
```kotlin
/**
 * Abstraction for video key storage and sharing.
 * Allows swapping between legacy (per-contact wrapping) and library sharing models.
 */
interface VideoKeyStorage {
    /**
     * Store video key for later retrieval.
     * - Legacy: Wraps with Keystore master key
     * - Library: Wraps with library_key
     */
    fun storeVideoKey(videoId: String, key: ByteArray): Boolean

    /**
     * Load video key for playback.
     */
    fun loadVideoKey(videoId: String): ByteArray?

    /**
     * Prepare key for sharing with contacts.
     * - Legacy: Wraps key for each contact, uploads to inboxes
     * - Library: No-op (contacts already have library_key)
     *
     * @return Number of contacts key was shared with (0 for library model)
     */
    suspend fun prepareForSharing(videoId: String, key: ByteArray): ShareResult

    /**
     * Check if video key exists.
     */
    fun hasVideoKey(videoId: String): Boolean

    data class ShareResult(
        val success: Boolean,
        val contactCount: Int,
        val sharedCount: Int,
        val error: String? = null
    )
}
```

2. **Create legacy implementation** `LegacyVideoKeyStorage.kt`:
```kotlin
/**
 * Legacy implementation using per-contact key wrapping.
 * Used when library sharing is disabled.
 */
class LegacyVideoKeyStorage(
    private val secureKeyStorage: SecureKeyStorage,
    private val wrappedKeyStore: WrappedKeyStore,
    private val wrappedKeyUploader: WrappedKeyUploader?
) : VideoKeyStorage {

    override fun storeVideoKey(videoId: String, key: ByteArray): Boolean {
        return secureKeyStorage.storeVideoKey(videoId, key)
    }

    override fun loadVideoKey(videoId: String): ByteArray? {
        return secureKeyStorage.loadVideoKey(videoId)
    }

    override suspend fun prepareForSharing(videoId: String, key: ByteArray): ShareResult {
        val wrapResult = wrappedKeyStore.prepareForRecording(videoId, key)

        // Upload wrapped keys if available
        if (wrapResult.wrappedCount > 0 && wrappedKeyUploader != null) {
            val wrappedKeys = wrappedKeyStore.getWrappedKeys()
            if (wrappedKeys.isNotEmpty()) {
                wrappedKeyUploader.uploadWrappedKeys(videoId, wrappedKeys)
            }
        }

        return ShareResult(
            success = wrapResult.success,
            contactCount = wrapResult.contactCount,
            sharedCount = wrapResult.wrappedCount
        )
    }

    override fun hasVideoKey(videoId: String): Boolean {
        return secureKeyStorage.hasVideoKey(videoId)
    }
}
```

3. **Create library implementation stub** `LibraryVideoKeyStorage.kt`:
```kotlin
/**
 * Library sharing implementation.
 * Video keys wrapped with library_key, contacts already have library_key.
 *
 * NOTE: Full implementation in Phase 5. This stub allows feature flag switching.
 */
class LibraryVideoKeyStorage(
    private val manifestManager: ManifestManager  // Added in Phase 5
) : VideoKeyStorage {

    override fun storeVideoKey(videoId: String, key: ByteArray): Boolean {
        // Wrap with library_key, store in manifest
        TODO("Implement in Phase 5")
    }

    override fun loadVideoKey(videoId: String): ByteArray? {
        // Load from manifest, unwrap with library_key
        TODO("Implement in Phase 5")
    }

    override suspend fun prepareForSharing(videoId: String, key: ByteArray): ShareResult {
        // No-op - contacts already have library_key
        return ShareResult(success = true, contactCount = 0, sharedCount = 0)
    }

    override fun hasVideoKey(videoId: String): Boolean {
        TODO("Implement in Phase 5")
    }
}
```

4. **Modify RecordingSession.kt** to use interface:
```kotlin
class RecordingSession(
    // ... existing params ...
    private val videoKeyStorage: VideoKeyStorage  // NEW - injected
) {
    // REMOVE direct references to:
    // - secureKeyStorage (for video keys)
    // - _wrappedKeyStore

    // In startRecording(), REPLACE:
    // val wrapResult = _wrappedKeyStore.prepareForRecording(...)
    // WITH:
    recordingScope.launch(Dispatchers.IO) {
        val shareResult = videoKeyStorage.prepareForSharing(videoId, keyManager.getVideoKey())
        _wrappedKeyCount.value = shareResult.sharedCount
    }

    // REPLACE saveVideoKey():
    private fun saveVideoKey() {
        videoKeyStorage.storeVideoKey(videoId, keyManager.getVideoKey())
    }
}
```

5. **Factory/DI in HomeActivity** (or wherever RecordingSession is created):
```kotlin
private fun createVideoKeyStorage(): VideoKeyStorage {
    return if (BuildConfig.LIBRARY_SHARING_ENABLED) {
        LibraryVideoKeyStorage(manifestManager)
    } else {
        LegacyVideoKeyStorage(
            SecureKeyStorage(this),
            WrappedKeyStore(this),
            wrappedKeyUploader
        )
    }
}

// Pass to RecordingSession
recordingSession = RecordingSession(
    // ... existing params ...
    videoKeyStorage = createVideoKeyStorage()
)
```

**Benefits:**
- Current workflow unchanged (LegacyVideoKeyStorage)
- Library sharing is drop-in (switch feature flag)
- Recording code never changes again
- Easy to test both implementations

**File ownership:** Android-B owns all new files. Coordinates with Android-A for RecordingSession changes.

**Verification:**
- [ ] Interface created with all methods
- [ ] LegacyVideoKeyStorage passes existing tests
- [ ] RecordingSession uses interface, not concrete classes
- [ ] Feature flag switches implementations
- [ ] Recording + playback works with legacy implementation

---

## Overview

This document maps exactly what code needs to change, what tests ensure no regressions, and what E2E tests verify the new system works.

**Goal:** You only step in for final acceptance testing.

---

## Execution Strategy

### Parallelization Plan

```
Time →

Agent 1 (Backend):   [Phase 1: Schema] → [Phase 2: API] → [Phase 3: Tests] → wait → [Phase 10: E2E]
                            │
                            ▼ (Gate: API deployed, crypto vectors ready)
Agent 2 (Android-A):       wait ──────► [Phase 4: API Client] → [Phase 6: Share Creation] ─┐
Agent 3 (Android-B):       wait ──────► [Phase 5: Manifest] → [Phase 7: Claim] → [Phase 8: Reg] ─┤
                                                                                               │
                                                                            [Phase 9: Tests] ◄─┘
                                                                                    │
                                                                            [Phase 10: E2E]
                                                                                    │
                                                                            [Phase 11: Cleanup]
```

### File Ownership (Prevents Merge Conflicts)

| Agent | Owns (can modify) | Requests (asks other agent) |
|-------|-------------------|----------------------------|
| **Backend** | All backend files | N/A |
| **Android-A** | `LibrarySharesApiClient.kt`, `AddContactActivity.kt`, share-related tests | Changes to `build.gradle`, `AndroidManifest.xml` |
| **Android-B** | `ManifestManager.kt`, `LibraryKeyStorage.kt` (new), `InviteAcceptActivity.kt`, `SignupActivity.kt`, manifest-related tests | Changes to `build.gradle`, `AndroidManifest.xml` |

**Shared file owner:** Android-B owns `build.gradle` and `AndroidManifest.xml`. Android-A requests additions.

### Verification Gates

Every phase must pass before proceeding:

```
┌─────────────┐    ┌──────────────┐    ┌─────────────┐
│  Implement  │───►│   Verify     │───►│  Gate Pass  │───► Next Phase
└─────────────┘    │  1. Build    │    │  All green  │
                   │  2. Lint     │    │  Evidence   │
                   │  3. Test     │    │  logged     │
                   │  4. Existing │    └─────────────┘
                   │     tests    │
                   └──────────────┘
```

### Agent Prompt Requirements

All agents MUST include in their prompts:

```
DEVELOPMENT APPROACH: TEST-DRIVEN DEVELOPMENT (TDD)

For each feature/function:
1. WRITE TEST FIRST - Define expected behavior
2. RUN TEST - Verify it fails (red)
3. WRITE CODE - Minimum to pass test
4. RUN TEST - Verify it passes (green)
5. REFACTOR - Clean up, run tests again
6. COMMIT - Only when green

AMBIGUITY PROTOCOL (CRITICAL):

If you encounter ANY of the following, STOP and ask for clarification:

1. SPEC AMBIGUITY - Spec doesn't clearly define behavior
   Example: "What should happen if user revokes while recipient is mid-download?"

2. JUDGMENT CALLS - Multiple valid approaches, no clear winner
   Example: "Should error message say 'Share expired' or 'Share not found' for security?"

3. MISSING REQUIREMENTS - Spec doesn't cover this case
   Example: "Spec doesn't mention retry logic for failed manifest sync"

4. ARCHITECTURAL DECISIONS - Impacts other components
   Example: "Should ManifestManager be singleton or instance per activity?"

5. SECURITY IMPLICATIONS - Could affect threat model
   Example: "Is it safe to log the share token prefix for debugging?"

DO NOT:
- Guess and implement
- Make assumptions about user intent
- Pick an approach without stating alternatives
- Proceed with "I'll assume X"

DO:
- State the ambiguity clearly
- List the options you see
- Ask which approach to take
- Wait for response before proceeding

Format:
```
CLARIFICATION NEEDED:

Issue: [What's unclear]
Options:
  A) [First approach] - [tradeoff]
  B) [Second approach] - [tradeoff]
Recommendation: [Your suggestion if you have one]

Waiting for guidance before proceeding.
```

Example workflow:
  // Step 1: Write test
  test('createShare returns token', async () => {
    const result = await createShare(encryptedBlob);
    expect(result.token).toHaveLength(64);
  });

  // Step 2: Run - FAILS (function doesn't exist)
  // Step 3: Write minimal implementation
  // Step 4: Run - PASSES
  // Step 5: Refactor if needed
  // Step 6: Commit

VERIFICATION REQUIREMENTS (NON-NEGOTIABLE):

After implementation:
1. BUILD: ./gradlew assembleDebug --no-daemon (or npm run build)
2. LINT: ./gradlew lint --no-daemon (or npm run lint && npm run typecheck)
3. TEST: ./gradlew testDebugUnitTest --no-daemon (or npm test)
4. SECURITY: semgrep scan --config auto [path]

If ANY step fails: Fix before committing. Do not proceed.

Evidence (include in final output):
{
  "phase": "N",
  "approach": "TDD",
  "tests_written_first": true,
  "build": "pass",
  "lint": "pass",
  "tests": "pass",
  "test_count": N,
  "existing_test_count": N,
  "regression": "none"
}
```

### TDD Workflow Per Phase

**Backend phases (1-3):**
```
1. Write test for endpoint (e.g., POST /api/library-shares)
2. Run: npm test -- --grep "create share" → FAIL
3. Implement endpoint
4. Run: npm test -- --grep "create share" → PASS
5. Add edge case tests, repeat
6. Commit when all tests pass
```

**Android phases (4-8):**
```
1. Write test for function (e.g., LibrarySharesApiClient.createShare)
2. Run: ./gradlew testDebugUnitTest --tests "*createShare*" → FAIL
3. Implement function
4. Run: ./gradlew testDebugUnitTest --tests "*createShare*" → PASS
5. Add edge case tests, repeat
6. Commit when all tests pass
```

### Logging Requirements (NON-NEGOTIABLE)

Every significant operation MUST have structured logging. Add during development, not after bugs.

**Pattern:**
```kotlin
DiagnosticLogger.log(TAG, "STEP_NAME", "input" to input, "state" to state)
// ... operation ...
DiagnosticLogger.log(TAG, "STEP_NAME", "result" to result, "success" to success)
```

**Required log points:**

| Flow | Log Steps |
|------|-----------|
| **Share Creation** | SHARE_CREATE_START, SHARE_LIBRARY_KEY, SHARE_SECRET_GEN, SHARE_ENCRYPT, SHARE_API_CALL, SHARE_API_RESPONSE, SHARE_MANIFEST_UPDATE, SHARE_LINK_BUILT |
| **Claim Flow** | CLAIM_LINK_PARSED, CLAIM_API_GET, CLAIM_API_RESPONSE, CLAIM_DECRYPT, CLAIM_DECRYPT_RESULT, CLAIM_CREDENTIAL_GEN, CLAIM_API_CLAIM, CLAIM_MANIFEST_UPDATE, CLAIM_PUSH_REGISTER |
| **Video Access** | ACCESS_CREDENTIAL, ACCESS_API_CALL, ACCESS_API_RESPONSE, ACCESS_KEY_UNWRAP, ACCESS_DECRYPT |

**NEVER log:** Full keys/secrets/credentials, full tokens (truncate to 8 chars), user PII.

**DiagnosticLogger utility (create in Phase 4):**
```kotlin
object DiagnosticLogger {
    var enabled = BuildConfig.DEBUG

    fun log(tag: String, step: String, vararg params: Pair<String, Any?>) {
        if (!enabled) return
        val paramStr = params.joinToString { "${it.first}=${it.second}" }
        Log.d(tag, "[$step] $paramStr")
    }
}
```

### E2E Test Timing

E2E tests run at checkpoints, not just at the end:

```
Phase 1-3: Backend
    ↓
[C2: Backend E2E] ← Run backend-only E2E (API via script)
    ↓
Phase 4-8: Android
    ↓
[C4: Full E2E] ← Run full E2E (Android → Backend)
    ↓
Phase 9: Tests
    ↓
[C5: Final E2E] ← Regression check
    ↓
Phase 11: Cleanup
    ↓
[Post-Cleanup E2E] ← Verify nothing broke
```

| Checkpoint | When | E2E Scope |
|------------|------|-----------|
| **C2** | After Phase 3 | Backend-only: Create, Claim, Access APIs via curl/script |
| **C4** | After Phase 8 | Full flow: Android creates share → claim → video access |
| **C5** | After Phase 9 | Full flow: Regression check after Android tests added |
| **Post-Cleanup** | After Phase 11 | Full flow: Verify old code removal didn't break anything |

### Checkpoints (Coordination Points)

| Checkpoint | After Phase | Verify Before Proceeding |
|------------|-------------|-------------------------|
| **C1** | 1 (Schema) | Tables exist, migrations clean |
| **C2** | 2 (API) | Endpoints work, crypto vectors pass |
| **C3** | 4+5 done | API Client + Manifest integrate |
| **C4** | 6+7+8 done | Full flow works (manual smoke test) |
| **C5** | 10 (E2E) | Evidence file all green |

### Branch Strategy

- All work on feature branch: `feature/library-sharing`
- Each phase = 1 commit with evidence in message
- Merge to main only after E2E passes (Phase 10)

---

## Phase 1: Database Schema

### 1.1 New Migration: `013_library_sharing.sql`

**Location:** `witness-validation/backend/migrations/`

```sql
-- New shares table (replaces share_tokens for library sharing)
CREATE TABLE shares (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    token TEXT UNIQUE NOT NULL,
    owner_id TEXT NOT NULL REFERENCES users(id),
    encrypted_blob BLOB NOT NULL,
    claimed INTEGER DEFAULT 0,
    revoked INTEGER DEFAULT 0,
    credential_hash BLOB,
    push_tokens TEXT DEFAULT '[]',
    created_at TEXT DEFAULT (datetime('now')),
    expires_at TEXT
);

CREATE INDEX idx_shares_token ON shares(token);
CREATE INDEX idx_shares_owner ON shares(owner_id);
CREATE INDEX idx_shares_credential ON shares(credential_hash);

-- Account manifests table
CREATE TABLE account_manifests (
    user_id TEXT PRIMARY KEY REFERENCES users(id),
    encrypted_manifest BLOB NOT NULL,
    updated_at TEXT DEFAULT (datetime('now'))
);

-- Add library_key generation flag to users
ALTER TABLE users ADD COLUMN has_library_key INTEGER DEFAULT 0;
```

**Integration Test:**
```typescript
// witness-validation/backend/src/__tests__/schema.test.ts
describe('shares table', () => {
  it('creates share with all fields', async () => {
    const result = await db.prepare(`
      INSERT INTO shares (token, owner_id, encrypted_blob)
      VALUES (?, ?, ?)
      RETURNING *
    `).bind('test-token', userId, new Uint8Array([1,2,3])).first();

    expect(result.claimed).toBe(0);
    expect(result.revoked).toBe(0);
  });

  it('enforces unique token', async () => {
    // Insert twice with same token - should fail
  });

  it('enforces owner_id foreign key', async () => {
    // Insert with invalid owner_id - should fail
  });
});
```

---

### 1.2 Tables to Deprecate (Phase 6)

| Table | File | Action |
|-------|------|--------|
| `inboxes` | `002_anonymous_inboxes.sql:11-16` | Mark deprecated, remove after migration |
| `inbox_push_tokens` | `002_anonymous_inboxes.sql:20-26` | Remove |
| `video_inbox_links` | `002_anonymous_inboxes.sql:30-39` | Remove |
| `share_tokens` | `008_share_tokens.sql:9-19` | Remove (replaced by `shares`) |

**Note:** Don't delete until Phase 6 - keep for backward compatibility during migration.

---

## Phase 2: Backend API

### 2.1 New File: `src/routes/library-shares.ts`

**Why new file:** Clean separation from legacy `shares.ts` and `inbox.ts`

```typescript
// witness-validation/backend/src/routes/library-shares.ts
import { Hono } from 'hono';
import { authMiddleware } from '../middleware/auth';

const libraryShares = new Hono();

// POST /api/library-shares - Create share
libraryShares.post('/', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const { encrypted_blob } = await c.req.json();

  // Generate 64-byte token
  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = Array.from(tokenBytes).map(b => b.toString(16).padStart(2, '0')).join('');

  // Calculate expiry (7 days)
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  await c.env.DB.prepare(`
    INSERT INTO shares (token, owner_id, encrypted_blob, expires_at)
    VALUES (?, ?, ?, ?)
  `).bind(token, userId, Buffer.from(encrypted_blob, 'base64'), expiresAt).run();

  return c.json({ token });
});

// GET /api/library-shares/:token - Get share for claiming
libraryShares.get('/:token', async (c) => {
  const { token } = c.req.param();

  const share = await c.env.DB.prepare(`
    SELECT encrypted_blob, claimed, expires_at FROM shares WHERE token = ?
  `).bind(token).first();

  if (!share) {
    return c.json({ error: 'Share not found' }, 404);
  }

  if (share.claimed) {
    return c.json({ error: 'Share already claimed' }, 410);
  }

  if (new Date(share.expires_at) < new Date()) {
    return c.json({ error: 'Share expired' }, 410);
  }

  return c.json({
    encrypted_blob: Buffer.from(share.encrypted_blob).toString('base64'),
    claimed: false
  });
});

// POST /api/library-shares/:token/claim - Claim share
libraryShares.post('/:token/claim', authMiddleware, async (c) => {
  const { token } = c.req.param();
  const { credential_hash } = await c.req.json();

  const share = await c.env.DB.prepare(`
    SELECT claimed FROM shares WHERE token = ?
  `).bind(token).first();

  if (!share) {
    return c.json({ error: 'Share not found' }, 404);
  }

  if (share.claimed) {
    return c.json({ error: 'Already claimed' }, 409);
  }

  await c.env.DB.prepare(`
    UPDATE shares SET claimed = 1, credential_hash = ? WHERE token = ?
  `).bind(Buffer.from(credential_hash, 'base64'), token).run();

  return c.json({ success: true });
});

// POST /api/library-shares/:token/push - Register push token
libraryShares.post('/:token/push', async (c) => {
  const { token } = c.req.param();
  const { push_token, credential } = await c.req.json();

  // Verify credential
  const credentialHash = await crypto.subtle.digest(
    'SHA-256',
    Buffer.from(credential, 'base64')
  );

  const share = await c.env.DB.prepare(`
    SELECT push_tokens FROM shares
    WHERE token = ? AND credential_hash = ?
  `).bind(token, Buffer.from(new Uint8Array(credentialHash))).first();

  if (!share) {
    return c.json({ error: 'Invalid credential' }, 401);
  }

  // Add push token to array
  const tokens = JSON.parse(share.push_tokens || '[]');
  if (!tokens.includes(push_token)) {
    tokens.push(push_token);
  }

  await c.env.DB.prepare(`
    UPDATE shares SET push_tokens = ? WHERE token = ?
  `).bind(JSON.stringify(tokens), token).run();

  return c.json({ success: true });
});

// GET /api/library-shares/access - Access shared videos
libraryShares.get('/access', async (c) => {
  // Parse ShareCredential header
  const authHeader = c.req.header('Authorization');
  if (!authHeader?.startsWith('ShareCredential ')) {
    return c.json({ error: 'Missing ShareCredential' }, 401);
  }

  const credential = authHeader.substring('ShareCredential '.length);
  const credentialHash = await crypto.subtle.digest(
    'SHA-256',
    Buffer.from(credential, 'base64')
  );

  const share = await c.env.DB.prepare(`
    SELECT s.owner_id, s.revoked, u.display_name as owner_name
    FROM shares s
    JOIN users u ON s.owner_id = u.id
    WHERE s.credential_hash = ? AND s.claimed = 1
  `).bind(Buffer.from(new Uint8Array(credentialHash))).first();

  if (!share) {
    return c.json({ error: 'Invalid credential' }, 401);
  }

  // Get owner's videos
  const videos = await c.env.DB.prepare(`
    SELECT id, client_id, created_at, total_chunks, wrapped_video_key
    FROM videos
    WHERE user_id = ? AND status = 'complete'
    ORDER BY created_at DESC
  `).bind(share.owner_id).all();

  return c.json({
    shares: [{
      owner_id: share.owner_id,
      owner_name: share.owner_name,
      revoked: share.revoked === 1,
      videos: videos.results
    }]
  });
});

// PUT /api/library-shares/:token/revoke - Revoke share
libraryShares.put('/:token/revoke', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const { token } = c.req.param();

  const result = await c.env.DB.prepare(`
    UPDATE shares SET revoked = 1 WHERE token = ? AND owner_id = ?
  `).bind(token, userId).run();

  if (result.meta.changes === 0) {
    return c.json({ error: 'Share not found or not owner' }, 404);
  }

  // TODO: Send push notification to all push_tokens

  return c.json({ success: true });
});

// DELETE /api/library-shares/:token - Delete share
libraryShares.delete('/:token', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const { token } = c.req.param();

  const result = await c.env.DB.prepare(`
    DELETE FROM shares WHERE token = ? AND owner_id = ?
  `).bind(token, userId).run();

  if (result.meta.changes === 0) {
    return c.json({ error: 'Share not found or not owner' }, 404);
  }

  return c.json({ success: true });
});

// GET /api/library-shares/mine - List my shares
libraryShares.get('/mine', authMiddleware, async (c) => {
  const userId = c.get('userId');

  const shares = await c.env.DB.prepare(`
    SELECT token, claimed, revoked,
           json_array_length(push_tokens) as push_token_count,
           created_at, expires_at
    FROM shares
    WHERE owner_id = ?
    ORDER BY created_at DESC
  `).bind(userId).all();

  return c.json({ shares: shares.results });
});

export default libraryShares;
```

**Register in `src/index.ts`:**
```typescript
import libraryShares from './routes/library-shares';

// Add after existing routes
app.route('/api/library-shares', libraryShares);
```

---

### 2.2 New File: `src/routes/manifest.ts`

```typescript
// witness-validation/backend/src/routes/manifest.ts
import { Hono } from 'hono';
import { authMiddleware } from '../middleware/auth';

const manifest = new Hono();

// PUT /api/account/manifest - Upload manifest
manifest.put('/', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const { encrypted_manifest } = await c.req.json();

  await c.env.DB.prepare(`
    INSERT INTO account_manifests (user_id, encrypted_manifest, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET
      encrypted_manifest = excluded.encrypted_manifest,
      updated_at = datetime('now')
  `).bind(userId, Buffer.from(encrypted_manifest, 'base64')).run();

  return c.json({ success: true });
});

// GET /api/account/manifest - Download manifest
manifest.get('/', authMiddleware, async (c) => {
  const userId = c.get('userId');

  const result = await c.env.DB.prepare(`
    SELECT encrypted_manifest FROM account_manifests WHERE user_id = ?
  `).bind(userId).first();

  if (!result) {
    return c.json({ encrypted_manifest: null });
  }

  return c.json({
    encrypted_manifest: Buffer.from(result.encrypted_manifest).toString('base64')
  });
});

export default manifest;
```

---

### 2.3 Integration Tests: Backend API

**File:** `witness-validation/backend/src/__tests__/library-shares.test.ts`

```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import app from '../index';

describe('Library Shares API', () => {
  let ownerToken: string;
  let recipientToken: string;
  let shareToken: string;

  beforeEach(async () => {
    // Setup: Create owner and recipient accounts
    ownerToken = await createTestUser('owner@test.com');
    recipientToken = await createTestUser('recipient@test.com');
  });

  describe('POST /api/library-shares', () => {
    it('creates share with encrypted blob', async () => {
      const res = await app.request('/api/library-shares', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${ownerToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          encrypted_blob: Buffer.from('test-blob').toString('base64')
        })
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.token).toBeDefined();
      expect(data.token.length).toBe(64); // 32 bytes hex
      shareToken = data.token;
    });

    it('requires authentication', async () => {
      const res = await app.request('/api/library-shares', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ encrypted_blob: 'test' })
      });

      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/library-shares/:token', () => {
    it('returns encrypted blob for unclaimed share', async () => {
      // Create share first
      const createRes = await createShare(ownerToken);
      const { token } = await createRes.json();

      const res = await app.request(`/api/library-shares/${token}`);

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.encrypted_blob).toBeDefined();
      expect(data.claimed).toBe(false);
    });

    it('returns 410 for claimed share', async () => {
      const { token } = await createAndClaimShare(ownerToken, recipientToken);

      const res = await app.request(`/api/library-shares/${token}`);

      expect(res.status).toBe(410);
    });

    it('returns 404 for non-existent share', async () => {
      const res = await app.request('/api/library-shares/nonexistent');

      expect(res.status).toBe(404);
    });
  });

  describe('POST /api/library-shares/:token/claim', () => {
    it('claims share with credential hash', async () => {
      const { token } = await createShare(ownerToken);
      const credential = crypto.getRandomValues(new Uint8Array(32));
      const credentialHash = await crypto.subtle.digest('SHA-256', credential);

      const res = await app.request(`/api/library-shares/${token}/claim`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${recipientToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          credential_hash: Buffer.from(new Uint8Array(credentialHash)).toString('base64')
        })
      });

      expect(res.status).toBe(200);
    });

    it('prevents double claim', async () => {
      const { token } = await createAndClaimShare(ownerToken, recipientToken);

      const res = await app.request(`/api/library-shares/${token}/claim`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${recipientToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ credential_hash: 'test' })
      });

      expect(res.status).toBe(409);
    });
  });

  describe('GET /api/library-shares/access', () => {
    it('returns videos for valid credential', async () => {
      const { credential } = await createAndClaimShare(ownerToken, recipientToken);

      // Create a video for owner
      await createTestVideo(ownerToken);

      const res = await app.request('/api/library-shares/access', {
        headers: {
          'Authorization': `ShareCredential ${Buffer.from(credential).toString('base64')}`
        }
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.shares).toHaveLength(1);
      expect(data.shares[0].videos).toHaveLength(1);
    });

    it('returns 401 for invalid credential', async () => {
      const res = await app.request('/api/library-shares/access', {
        headers: {
          'Authorization': 'ShareCredential invalid'
        }
      });

      expect(res.status).toBe(401);
    });
  });

  describe('PUT /api/library-shares/:token/revoke', () => {
    it('revokes share as owner', async () => {
      const { token } = await createShare(ownerToken);

      const res = await app.request(`/api/library-shares/${token}/revoke`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${ownerToken}` }
      });

      expect(res.status).toBe(200);
    });

    it('prevents non-owner from revoking', async () => {
      const { token } = await createShare(ownerToken);

      const res = await app.request(`/api/library-shares/${token}/revoke`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${recipientToken}` }
      });

      expect(res.status).toBe(404);
    });
  });
});
```

---

## Phase 3: Android - Share Creation

### 3.1 Modify: `AddContactActivity.kt`

**Current file:** `witness-validation/app/src/main/java/com/witness/validation/contacts/AddContactActivity.kt`

**Current behavior (lines 52-93):** Uses contact picker, generates X25519 keypair, creates inbox

**New behavior:**

```kotlin
// witness-validation/app/src/main/java/com/witness/validation/contacts/AddContactActivity.kt

class AddContactActivity : AuthenticatedActivity() {

    private lateinit var sharesApiClient: LibrarySharesApiClient
    private lateinit var manifestManager: ManifestManager
    private lateinit var secureKeyStorage: SecureKeyStorage

    // Contact info from picker
    private var selectedName: String? = null
    private var selectedEmails: List<String> = emptyList()
    private var selectedPhones: List<String> = emptyList()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        sharesApiClient = LibrarySharesApiClient(this)
        manifestManager = ManifestManager(this)
        secureKeyStorage = SecureKeyStorage(this)

        // Check dedupe before showing contact picker
        contactPickerLauncher = registerForActivityResult(
            ActivityResultContracts.PickContact()
        ) { uri ->
            uri?.let { processSelectedContact(it) }
        }
    }

    private fun processSelectedContact(contactUri: Uri) {
        // Extract contact details
        val (name, emails, phones) = extractContactDetails(contactUri)

        // Dedupe check
        val manifest = manifestManager.getManifest()
        val existingShare = manifest.sharesCreated.find { share ->
            share.recipientContact.emails.any { it in emails } ||
            share.recipientContact.phones.any { it in phones }
        }

        if (existingShare != null) {
            showError("Already shared with ${existingShare.recipientName}")
            return
        }

        selectedName = name
        selectedEmails = emails
        selectedPhones = phones

        showConfirmationDialog()
    }

    private fun createShare() {
        lifecycleScope.launch {
            try {
                // 1. Get library key
                val libraryKey = secureKeyStorage.getLibraryKey()
                    ?: throw Exception("No library key found")

                // 2. Generate share secret (32 bytes)
                val shareSecret = ByteArray(32).also { SecureRandom().nextBytes(it) }

                // 3. Encrypt library key with share secret
                val encryptedBlob = CryptoUtils.aesGcmEncrypt(libraryKey, shareSecret)

                // 4. Create share on server
                val token = sharesApiClient.createShare(encryptedBlob)

                // 5. Build magic link
                val secretBase64 = Base64.encodeToString(shareSecret, Base64.URL_SAFE or Base64.NO_WRAP)
                val shareLink = "https://witness.video/share/$token#$secretBase64"

                // 6. Update manifest
                val shareRecord = ShareCreated(
                    token = token,
                    recipientName = selectedName ?: "Unknown",
                    recipientContact = ContactInfo(
                        emails = selectedEmails,
                        phones = selectedPhones
                    ),
                    createdAt = Instant.now().toString(),
                    revokedAt = null,
                    graceExpiresAt = null
                )
                manifestManager.addShareCreated(shareRecord)

                // 7. Open share sheet
                val shareIntent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_TEXT,
                        "I'm sharing my Witness video library with you: $shareLink")
                }
                startActivity(Intent.createChooser(shareIntent, "Share via"))

                finish()

            } catch (e: Exception) {
                Log.e(TAG, "Failed to create share", e)
                showError("Failed to create share: ${e.message}")
            }
        }
    }
}
```

---

### 3.2 New File: `LibrarySharesApiClient.kt`

**Location:** `witness-validation/app/src/main/java/com/witness/validation/contacts/`

```kotlin
// witness-validation/app/src/main/java/com/witness/validation/contacts/LibrarySharesApiClient.kt

class LibrarySharesApiClient(private val context: Context) {

    private val client = OkHttpClient.Builder()
        .addInterceptor(AuthInterceptor(context))
        .build()

    private val baseUrl = BuildConfig.API_BASE_URL

    suspend fun createShare(encryptedBlob: ByteArray): String = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("encrypted_blob", Base64.encodeToString(encryptedBlob, Base64.NO_WRAP))
        }

        val request = Request.Builder()
            .url("$baseUrl/api/library-shares")
            .post(body.toString().toRequestBody("application/json".toMediaType()))
            .build()

        val response = client.newCall(request).execute()
        if (!response.isSuccessful) {
            throw Exception("Failed to create share: ${response.code}")
        }

        val json = JSONObject(response.body!!.string())
        json.getString("token")
    }

    suspend fun getShare(token: String): ShareInfo = withContext(Dispatchers.IO) {
        val request = Request.Builder()
            .url("$baseUrl/api/library-shares/$token")
            .get()
            .build()

        val response = client.newCall(request).execute()
        when (response.code) {
            200 -> {
                val json = JSONObject(response.body!!.string())
                ShareInfo(
                    encryptedBlob = Base64.decode(json.getString("encrypted_blob"), Base64.NO_WRAP),
                    claimed = json.getBoolean("claimed")
                )
            }
            410 -> throw ShareAlreadyClaimedException()
            404 -> throw ShareNotFoundException()
            else -> throw Exception("Failed to get share: ${response.code}")
        }
    }

    suspend fun claimShare(token: String, credentialHash: ByteArray): Boolean = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("credential_hash", Base64.encodeToString(credentialHash, Base64.NO_WRAP))
        }

        val request = Request.Builder()
            .url("$baseUrl/api/library-shares/$token/claim")
            .post(body.toString().toRequestBody("application/json".toMediaType()))
            .build()

        val response = client.newCall(request).execute()
        response.isSuccessful
    }

    suspend fun registerPushToken(
        token: String,
        credential: ByteArray,
        pushToken: String
    ): Boolean = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("credential", Base64.encodeToString(credential, Base64.NO_WRAP))
            put("push_token", pushToken)
        }

        val request = Request.Builder()
            .url("$baseUrl/api/library-shares/$token/push")
            .post(body.toString().toRequestBody("application/json".toMediaType()))
            .build()

        val response = client.newCall(request).execute()
        response.isSuccessful
    }

    suspend fun getSharedVideos(credential: ByteArray): List<SharedLibrary> = withContext(Dispatchers.IO) {
        val request = Request.Builder()
            .url("$baseUrl/api/library-shares/access")
            .header("Authorization", "ShareCredential ${Base64.encodeToString(credential, Base64.NO_WRAP)}")
            .get()
            .build()

        val response = client.newCall(request).execute()
        if (!response.isSuccessful) {
            throw Exception("Failed to access shares: ${response.code}")
        }

        val json = JSONObject(response.body!!.string())
        val sharesArray = json.getJSONArray("shares")

        (0 until sharesArray.length()).map { i ->
            val shareJson = sharesArray.getJSONObject(i)
            SharedLibrary(
                ownerId = shareJson.getString("owner_id"),
                ownerName = shareJson.optString("owner_name", "Unknown"),
                revoked = shareJson.getBoolean("revoked"),
                videos = parseVideos(shareJson.getJSONArray("videos"))
            )
        }
    }

    suspend fun revokeShare(token: String): Boolean = withContext(Dispatchers.IO) {
        val request = Request.Builder()
            .url("$baseUrl/api/library-shares/$token/revoke")
            .put("".toRequestBody())
            .build()

        val response = client.newCall(request).execute()
        response.isSuccessful
    }

    suspend fun getMyShares(): List<ShareSummary> = withContext(Dispatchers.IO) {
        val request = Request.Builder()
            .url("$baseUrl/api/library-shares/mine")
            .get()
            .build()

        val response = client.newCall(request).execute()
        if (!response.isSuccessful) {
            throw Exception("Failed to get shares: ${response.code}")
        }

        val json = JSONObject(response.body!!.string())
        val sharesArray = json.getJSONArray("shares")

        (0 until sharesArray.length()).map { i ->
            val s = sharesArray.getJSONObject(i)
            ShareSummary(
                token = s.getString("token"),
                claimed = s.getInt("claimed") == 1,
                revoked = s.getInt("revoked") == 1,
                pushTokenCount = s.getInt("push_token_count")
            )
        }
    }
}

data class ShareInfo(val encryptedBlob: ByteArray, val claimed: Boolean)
data class SharedLibrary(val ownerId: String, val ownerName: String, val revoked: Boolean, val videos: List<VideoInfo>)
data class ShareSummary(val token: String, val claimed: Boolean, val revoked: Boolean, val pushTokenCount: Int)

class ShareAlreadyClaimedException : Exception("Share already claimed")
class ShareNotFoundException : Exception("Share not found")
```

---

### 3.3 New File: `ManifestManager.kt`

**Location:** `witness-validation/app/src/main/java/com/witness/validation/crypto/`

```kotlin
// witness-validation/app/src/main/java/com/witness/validation/crypto/ManifestManager.kt

class ManifestManager(private val context: Context) {

    private val secureKeyStorage = SecureKeyStorage(context)
    private val prefs = context.getSharedPreferences("manifest", Context.MODE_PRIVATE)
    private val apiClient = ManifestApiClient(context)

    private var cachedManifest: ClientManifest? = null

    fun getManifest(): ClientManifest {
        cachedManifest?.let { return it }

        val encrypted = prefs.getString(KEY_ENCRYPTED_MANIFEST, null)
        if (encrypted == null) {
            // Initialize empty manifest
            val empty = ClientManifest()
            saveManifest(empty)
            return empty
        }

        val masterKey = SessionKeyHolder.getMasterKey()
            ?: throw Exception("No master key available")

        val decrypted = CryptoUtils.aesGcmDecrypt(
            Base64.decode(encrypted, Base64.NO_WRAP),
            masterKey
        )

        cachedManifest = Gson().fromJson(String(decrypted), ClientManifest::class.java)
        return cachedManifest!!
    }

    fun saveManifest(manifest: ClientManifest) {
        val masterKey = SessionKeyHolder.getMasterKey()
            ?: throw Exception("No master key available")

        val json = Gson().toJson(manifest)
        val encrypted = CryptoUtils.aesGcmEncrypt(json.toByteArray(), masterKey)

        prefs.edit()
            .putString(KEY_ENCRYPTED_MANIFEST, Base64.encodeToString(encrypted, Base64.NO_WRAP))
            .apply()

        cachedManifest = manifest
    }

    suspend fun syncToServer() {
        val encrypted = prefs.getString(KEY_ENCRYPTED_MANIFEST, null) ?: return
        apiClient.uploadManifest(Base64.decode(encrypted, Base64.NO_WRAP))
    }

    suspend fun syncFromServer() {
        val encrypted = apiClient.downloadManifest() ?: return
        prefs.edit()
            .putString(KEY_ENCRYPTED_MANIFEST, Base64.encodeToString(encrypted, Base64.NO_WRAP))
            .apply()
        cachedManifest = null // Force reload
    }

    fun addShareCreated(share: ShareCreated) {
        val manifest = getManifest()
        val updated = manifest.copy(
            sharesCreated = manifest.sharesCreated + share
        )
        saveManifest(updated)

        // Sync in background
        CoroutineScope(Dispatchers.IO).launch {
            try { syncToServer() } catch (e: Exception) {
                Log.e(TAG, "Failed to sync manifest", e)
            }
        }
    }

    fun addShareClaimed(share: ShareClaimed) {
        val manifest = getManifest()
        val updated = manifest.copy(
            sharesClaimed = manifest.sharesClaimed + share
        )
        saveManifest(updated)

        CoroutineScope(Dispatchers.IO).launch {
            try { syncToServer() } catch (e: Exception) {
                Log.e(TAG, "Failed to sync manifest", e)
            }
        }
    }

    companion object {
        private const val TAG = "ManifestManager"
        private const val KEY_ENCRYPTED_MANIFEST = "encrypted_manifest"
    }
}

data class ClientManifest(
    val libraryKey: String? = null,
    val sharesCreated: List<ShareCreated> = emptyList(),
    val sharesClaimed: List<ShareClaimed> = emptyList(),
    val contacts: List<ContactRecord> = emptyList()
)

data class ShareCreated(
    val token: String,
    val recipientName: String,
    val recipientContact: ContactInfo,
    val createdAt: String,
    val revokedAt: String?,
    val graceExpiresAt: String?
)

data class ShareClaimed(
    val token: String,
    val sharerName: String,
    val accessCredential: String,
    val libraryKey: String,
    val claimedAt: String
)

data class ContactInfo(
    val emails: List<String>,
    val phones: List<String>
)

data class ContactRecord(
    val name: String,
    val emails: List<String>,
    val phones: List<String>,
    val shareToken: String?
)
```

---

### 3.4 Modify: `SecureKeyStorage.kt`

**Current file:** `witness-validation/app/src/main/java/com/witness/validation/crypto/SecureKeyStorage.kt`

**Add library_key methods:**

```kotlin
// Add to SecureKeyStorage.kt

companion object {
    // ... existing constants ...
    private const val LIBRARY_KEY_PREFIX = "library_key:"
}

/**
 * Generate library key at registration
 */
fun generateLibraryKey(): ByteArray {
    val libraryKey = ByteArray(32)
    SecureRandom().nextBytes(libraryKey)

    // Store wrapped with master key
    val masterKey = SessionKeyHolder.getMasterKey()
        ?: throw Exception("No master key for wrapping")

    val wrapped = CryptoUtils.aesGcmEncrypt(libraryKey, masterKey)
    prefs.edit()
        .putString(LIBRARY_KEY_PREFIX + "wrapped", Base64.encodeToString(wrapped, Base64.NO_WRAP))
        .apply()

    return libraryKey
}

/**
 * Get library key (unwrap from storage)
 */
fun getLibraryKey(): ByteArray? {
    val wrapped = prefs.getString(LIBRARY_KEY_PREFIX + "wrapped", null)
        ?: return null

    val masterKey = SessionKeyHolder.getMasterKey()
        ?: throw Exception("No master key for unwrapping")

    return CryptoUtils.aesGcmDecrypt(
        Base64.decode(wrapped, Base64.NO_WRAP),
        masterKey
    )
}

/**
 * Store library key received from share claim
 */
fun storeClaimedLibraryKey(shareToken: String, libraryKey: ByteArray) {
    val masterKey = SessionKeyHolder.getMasterKey()
        ?: throw Exception("No master key for wrapping")

    val wrapped = CryptoUtils.aesGcmEncrypt(libraryKey, masterKey)
    prefs.edit()
        .putString("claimed_library_key:$shareToken", Base64.encodeToString(wrapped, Base64.NO_WRAP))
        .apply()
}

/**
 * Get claimed library key for accessing shared videos
 */
fun getClaimedLibraryKey(shareToken: String): ByteArray? {
    val wrapped = prefs.getString("claimed_library_key:$shareToken", null)
        ?: return null

    val masterKey = SessionKeyHolder.getMasterKey()
        ?: throw Exception("No master key for unwrapping")

    return CryptoUtils.aesGcmDecrypt(
        Base64.decode(wrapped, Base64.NO_WRAP),
        masterKey
    )
}
```

---

### 3.5 Modify: Registration Flow

**File:** `witness-validation/app/src/main/java/com/witness/validation/auth/SignupActivity.kt`

**Add after successful registration:**

```kotlin
// In SignupActivity.kt, after account creation succeeds:

// Generate library key
val libraryKey = secureKeyStorage.generateLibraryKey()

// Create initial manifest with library key
val manifest = ClientManifest(
    libraryKey = Base64.encodeToString(libraryKey, Base64.NO_WRAP),
    sharesCreated = emptyList(),
    sharesClaimed = emptyList(),
    contacts = emptyList()
)
manifestManager.saveManifest(manifest)

// Sync to server
lifecycleScope.launch {
    manifestManager.syncToServer()
}
```

---

## Phase 4: Android - Share Claiming

### 4.1 Modify: `InviteAcceptActivity.kt`

**Current file:** `witness-validation/app/src/main/java/com/witness/validation/contacts/InviteAcceptActivity.kt`

**Replace with new claim flow:**

```kotlin
// witness-validation/app/src/main/java/com/witness/validation/contacts/InviteAcceptActivity.kt

class InviteAcceptActivity : AppCompatActivity() {

    private lateinit var sharesApiClient: LibrarySharesApiClient
    private lateinit var manifestManager: ManifestManager
    private lateinit var secureKeyStorage: SecureKeyStorage

    private var shareToken: String? = null
    private var shareSecret: ByteArray? = null
    private var encryptedBlob: ByteArray? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_invite_accept)

        // Parse link: witness.video/share/{token}#{secret}
        val uri = intent.data ?: run {
            showError("Invalid share link")
            return
        }

        shareToken = uri.pathSegments.lastOrNull()
        val fragment = uri.fragment

        if (shareToken == null || fragment == null) {
            showError("Invalid share link format")
            return
        }

        try {
            shareSecret = Base64.decode(fragment, Base64.URL_SAFE)
        } catch (e: Exception) {
            showError("Invalid share link")
            return
        }

        // Fetch share info
        lifecycleScope.launch {
            try {
                val shareInfo = sharesApiClient.getShare(shareToken!!)
                encryptedBlob = shareInfo.encryptedBlob

                // Check if user is logged in
                if (SessionKeyHolder.getMasterKey() != null) {
                    // Already logged in - claim directly
                    claimShare()
                } else {
                    // Show login/signup options
                    showAuthOptions()
                }

            } catch (e: ShareAlreadyClaimedException) {
                showError("This share link has already been used")
            } catch (e: ShareNotFoundException) {
                showError("Share link not found or expired")
            } catch (e: Exception) {
                showError("Failed to load share: ${e.message}")
            }
        }
    }

    private fun showAuthOptions() {
        // Show UI with "Create Account" and "Log In" buttons
        // After auth completes, call claimShare()
    }

    private suspend fun claimShare() {
        try {
            val token = shareToken ?: throw Exception("No token")
            val secret = shareSecret ?: throw Exception("No secret")
            val blob = encryptedBlob ?: throw Exception("No blob")

            // 1. Decrypt library key
            val libraryKey = CryptoUtils.aesGcmDecrypt(blob, secret)

            // 2. Generate access credential
            val accessCredential = ByteArray(32).also { SecureRandom().nextBytes(it) }
            val credentialHash = MessageDigest.getInstance("SHA-256").digest(accessCredential)

            // 3. Claim on server
            val success = sharesApiClient.claimShare(token, credentialHash)
            if (!success) {
                showError("Failed to claim share")
                return
            }

            // 4. Store library key
            secureKeyStorage.storeClaimedLibraryKey(token, libraryKey)

            // 5. Update manifest
            val shareClaimed = ShareClaimed(
                token = token,
                sharerName = "Unknown", // TODO: Get from server or UI
                accessCredential = Base64.encodeToString(accessCredential, Base64.NO_WRAP),
                libraryKey = Base64.encodeToString(libraryKey, Base64.NO_WRAP),
                claimedAt = Instant.now().toString()
            )
            manifestManager.addShareClaimed(shareClaimed)

            // 6. Register push token
            FirebaseMessaging.getInstance().token.addOnSuccessListener { pushToken ->
                lifecycleScope.launch {
                    sharesApiClient.registerPushToken(token, accessCredential, pushToken)
                }
            }

            // 7. Navigate to shared videos
            showSuccess("Share claimed successfully!")
            startActivity(Intent(this, SharedVideosActivity::class.java))
            finish()

        } catch (e: Exception) {
            Log.e(TAG, "Failed to claim share", e)
            showError("Failed to claim share: ${e.message}")
        }
    }
}
```

---

## Phase 5: Android Unit Tests

**File:** `witness-validation/app/src/test/java/com/witness/validation/LibrarySharesTest.kt`

```kotlin
class LibrarySharesTest {

    @Test
    fun `share creation encrypts library key correctly`() {
        val libraryKey = ByteArray(32) { it.toByte() }
        val shareSecret = ByteArray(32) { (it + 100).toByte() }

        val encrypted = CryptoUtils.aesGcmEncrypt(libraryKey, shareSecret)
        val decrypted = CryptoUtils.aesGcmDecrypt(encrypted, shareSecret)

        assertArrayEquals(libraryKey, decrypted)
    }

    @Test
    fun `share link format is correct`() {
        val token = "abc123"
        val secret = ByteArray(32) { it.toByte() }
        val secretBase64 = Base64.encodeToString(secret, Base64.URL_SAFE or Base64.NO_WRAP)

        val link = "https://witness.video/share/$token#$secretBase64"

        val uri = Uri.parse(link)
        assertEquals("witness.video", uri.host)
        assertEquals("/share/abc123", uri.path)
        assertEquals(secretBase64, uri.fragment)
    }

    @Test
    fun `credential hash is SHA-256`() {
        val credential = ByteArray(32) { it.toByte() }
        val hash = MessageDigest.getInstance("SHA-256").digest(credential)

        assertEquals(32, hash.size)
    }

    @Test
    fun `dedupe detects matching email`() {
        val existingShares = listOf(
            ShareCreated(
                token = "token1",
                recipientName = "Alice",
                recipientContact = ContactInfo(
                    emails = listOf("alice@example.com"),
                    phones = listOf("+15551234567")
                ),
                createdAt = "2026-01-01",
                revokedAt = null,
                graceExpiresAt = null
            )
        )

        val newEmails = listOf("alice@example.com", "alice.work@company.com")
        val newPhones = listOf("+15559999999")

        val isDuplicate = existingShares.any { share ->
            share.recipientContact.emails.any { it in newEmails } ||
            share.recipientContact.phones.any { it in newPhones }
        }

        assertTrue(isDuplicate)
    }

    @Test
    fun `dedupe detects matching phone`() {
        val existingShares = listOf(
            ShareCreated(
                token = "token1",
                recipientName = "Bob",
                recipientContact = ContactInfo(
                    emails = listOf("bob@example.com"),
                    phones = listOf("+15551234567")
                ),
                createdAt = "2026-01-01",
                revokedAt = null,
                graceExpiresAt = null
            )
        )

        val newEmails = listOf("different@example.com")
        val newPhones = listOf("+15551234567") // Same phone

        val isDuplicate = existingShares.any { share ->
            share.recipientContact.emails.any { it in newEmails } ||
            share.recipientContact.phones.any { it in newPhones }
        }

        assertTrue(isDuplicate)
    }
}
```

---

## Phase 6: E2E Tests

### 6.1 E2E Test Script

**File:** `witness-validation/backend/scripts/e2e-library-sharing.ts`

```typescript
/**
 * E2E Library Sharing Test
 *
 * Run: npx ts-node scripts/e2e-library-sharing.ts
 *
 * This script tests the complete share flow and outputs evidence.
 */

import crypto from 'crypto';

const API_BASE = process.env.API_BASE || 'https://api.witness.video';

interface TestResult {
  step: string;
  success: boolean;
  evidence: any;
  error?: string;
}

const results: TestResult[] = [];

async function log(step: string, success: boolean, evidence: any, error?: string) {
  results.push({ step, success, evidence, error });
  console.log(`${success ? '✓' : '✗'} ${step}`);
  if (evidence) console.log(`  Evidence: ${JSON.stringify(evidence).substring(0, 100)}...`);
  if (error) console.log(`  Error: ${error}`);
}

async function main() {
  console.log('\n=== E2E Library Sharing Test ===\n');

  // Setup: Create test accounts
  const ownerCreds = await createTestAccount('owner');
  const recipientCreds = await createTestAccount('recipient');

  // Test 1: Create share
  console.log('\n--- Test 1: Create Share ---');
  const libraryKey = crypto.randomBytes(32);
  const shareSecret = crypto.randomBytes(32);
  const encryptedBlob = aesGcmEncrypt(libraryKey, shareSecret);

  const createRes = await fetch(`${API_BASE}/api/library-shares`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${ownerCreds.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      encrypted_blob: encryptedBlob.toString('base64')
    })
  });

  const createData = await createRes.json();
  await log(
    'Create share',
    createRes.ok && createData.token,
    { status: createRes.status, token: createData.token?.substring(0, 10) + '...' }
  );

  const shareToken = createData.token;

  // Test 2: Get share (unclaimed)
  console.log('\n--- Test 2: Get Share (Unclaimed) ---');
  const getRes = await fetch(`${API_BASE}/api/library-shares/${shareToken}`);
  const getData = await getRes.json();

  await log(
    'Get unclaimed share',
    getRes.ok && getData.claimed === false,
    { status: getRes.status, claimed: getData.claimed, hasBlob: !!getData.encrypted_blob }
  );

  // Test 3: Claim share
  console.log('\n--- Test 3: Claim Share ---');
  const accessCredential = crypto.randomBytes(32);
  const credentialHash = crypto.createHash('sha256').update(accessCredential).digest();

  const claimRes = await fetch(`${API_BASE}/api/library-shares/${shareToken}/claim`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${recipientCreds.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      credential_hash: credentialHash.toString('base64')
    })
  });

  const claimData = await claimRes.json();
  await log(
    'Claim share',
    claimRes.ok && claimData.success,
    { status: claimRes.status, success: claimData.success }
  );

  // Test 4: Verify share is now claimed
  console.log('\n--- Test 4: Verify Share Claimed ---');
  const getClaimedRes = await fetch(`${API_BASE}/api/library-shares/${shareToken}`);

  await log(
    'Get claimed share returns 410',
    getClaimedRes.status === 410,
    { status: getClaimedRes.status }
  );

  // Test 5: Double claim fails
  console.log('\n--- Test 5: Double Claim Fails ---');
  const doubleClaimRes = await fetch(`${API_BASE}/api/library-shares/${shareToken}/claim`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${recipientCreds.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      credential_hash: crypto.randomBytes(32).toString('base64')
    })
  });

  await log(
    'Double claim returns 409',
    doubleClaimRes.status === 409,
    { status: doubleClaimRes.status }
  );

  // Test 6: Access shared videos
  console.log('\n--- Test 6: Access Shared Videos ---');

  // First create a video for owner
  await createTestVideo(ownerCreds.token);

  const accessRes = await fetch(`${API_BASE}/api/library-shares/access`, {
    headers: {
      'Authorization': `ShareCredential ${accessCredential.toString('base64')}`
    }
  });

  const accessData = await accessRes.json();
  await log(
    'Access shared videos',
    accessRes.ok && accessData.shares?.length > 0,
    {
      status: accessRes.status,
      shareCount: accessData.shares?.length,
      videoCount: accessData.shares?.[0]?.videos?.length
    }
  );

  // Test 7: Invalid credential fails
  console.log('\n--- Test 7: Invalid Credential Fails ---');
  const invalidAccessRes = await fetch(`${API_BASE}/api/library-shares/access`, {
    headers: {
      'Authorization': `ShareCredential ${crypto.randomBytes(32).toString('base64')}`
    }
  });

  await log(
    'Invalid credential returns 401',
    invalidAccessRes.status === 401,
    { status: invalidAccessRes.status }
  );

  // Test 8: Revoke share
  console.log('\n--- Test 8: Revoke Share ---');
  const revokeRes = await fetch(`${API_BASE}/api/library-shares/${shareToken}/revoke`, {
    method: 'PUT',
    headers: {
      'Authorization': `Bearer ${ownerCreds.token}`
    }
  });

  await log(
    'Revoke share',
    revokeRes.ok,
    { status: revokeRes.status }
  );

  // Test 9: Access after revoke (should still work during grace period)
  console.log('\n--- Test 9: Access During Grace Period ---');
  const graceAccessRes = await fetch(`${API_BASE}/api/library-shares/access`, {
    headers: {
      'Authorization': `ShareCredential ${accessCredential.toString('base64')}`
    }
  });

  const graceAccessData = await graceAccessRes.json();
  await log(
    'Access during grace period',
    graceAccessRes.ok && graceAccessData.shares?.[0]?.revoked === true,
    {
      status: graceAccessRes.status,
      revoked: graceAccessData.shares?.[0]?.revoked
    }
  );

  // Test 10: Delete share (after grace period simulation)
  console.log('\n--- Test 10: Delete Share ---');
  const deleteRes = await fetch(`${API_BASE}/api/library-shares/${shareToken}`, {
    method: 'DELETE',
    headers: {
      'Authorization': `Bearer ${ownerCreds.token}`
    }
  });

  await log(
    'Delete share',
    deleteRes.ok,
    { status: deleteRes.status }
  );

  // Test 11: Access after delete fails
  console.log('\n--- Test 11: Access After Delete Fails ---');
  const postDeleteAccessRes = await fetch(`${API_BASE}/api/library-shares/access`, {
    headers: {
      'Authorization': `ShareCredential ${accessCredential.toString('base64')}`
    }
  });

  await log(
    'Access after delete returns 401',
    postDeleteAccessRes.status === 401,
    { status: postDeleteAccessRes.status }
  );

  // Summary
  console.log('\n=== Test Summary ===\n');
  const passed = results.filter(r => r.success).length;
  const failed = results.filter(r => !r.success).length;

  console.log(`Passed: ${passed}/${results.length}`);
  console.log(`Failed: ${failed}/${results.length}`);

  if (failed > 0) {
    console.log('\nFailed tests:');
    results.filter(r => !r.success).forEach(r => {
      console.log(`  - ${r.step}: ${r.error || 'See evidence'}`);
    });
  }

  // Write evidence to file
  const evidenceFile = `e2e-evidence-${Date.now()}.json`;
  require('fs').writeFileSync(evidenceFile, JSON.stringify(results, null, 2));
  console.log(`\nEvidence written to: ${evidenceFile}`);

  process.exit(failed > 0 ? 1 : 0);
}

// Helper functions
function aesGcmEncrypt(data: Buffer, key: Buffer): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, encrypted, tag]);
}

async function createTestAccount(prefix: string) {
  // Implementation: create account and return { token, userId }
}

async function createTestVideo(token: string) {
  // Implementation: create a test video for the user
}

main().catch(console.error);
```

---

## Phase W: Web Viewer — Claim Flow + Video Access (Added 2026-02-05)

**Runs in parallel with Android phases (after C2 checkpoint).**

The web viewer already exists at `witness-validation/web-viewer/`. It has login/register, share claiming, video decryption, and playback. The changes adapt it from the old inbox-based model to the new library sharing model.

### W.1 Update Landing Page (`src/screens/landing.js`)

**Current:** Calls `POST /shares/{shareToken}/claim`, stores inbox_key from URL fragment.

**New:**
1. Parse URL: `witness.video/share/{token}#{secret}`
2. Call `GET /api/library-shares/{token}` — get encrypted_blob
3. If user not authenticated → show login/register (existing flow)
4. After auth: decrypt encrypted_blob with secret (AES-256-GCM via Web Crypto)
5. Generate access_credential (32 random bytes), hash with SHA-256
6. Call `POST /api/library-shares/{token}/claim` with credential_hash
7. Store in localStorage: `library_key` (decrypted) + `access_credential` + share metadata
8. Navigate to shares list

### W.2 Update API Client (`src/api.js`)

Add new functions:
```javascript
export async function getShareInfo(token) {
    // GET /api/library-shares/{token} — no auth required
}

export async function claimLibraryShare(token, credentialHash) {
    // POST /api/library-shares/{token}/claim — auth required
}

export async function getSharedLibraryVideos(accessCredential) {
    // GET /api/library-shares/access
    // Header: Authorization: ShareCredential {base64(credential)}
}
```

Keep old `claimShare()` for backward compat during transition.

### W.3 Update Crypto (`src/crypto.js`)

Add:
```javascript
export async function decryptShareBlob(encryptedBlob, shareSecret) {
    // AES-256-GCM decrypt: nonce(12) || ciphertext || tag(16)
    // Same format as unwrapVideoKey — reuse that logic
}

export function storeLibraryKey(shareToken, libraryKeyBase64, credentialBase64) {
    // localStorage['witness_library_{shareToken}'] = JSON.stringify({...})
}

export function getStoredCredential(shareToken) {
    // Retrieve from localStorage
}
```

The `unwrapVideoKey()` and `decryptChunk()` functions work unchanged — same wire format, just a different key source (library_key instead of inbox_key).

### W.4 Update Video Access Flow

**Current flow:** `GET /inboxes/{id}/videos` → per-inbox wrapped keys → unwrap with inbox_key

**New flow:** `GET /api/library-shares/access` (with ShareCredential header) → response includes videos with `wrapped_library_key` per video → unwrap with library_key

Update `shares-list.js` and `sharer-detail.js` to use the new API.
Update `video-player.js` to get the library_key from localStorage and unwrap video keys with it.

### W.5 Router Update (`src/main.js`)

Add/update route: `/share/{token}` → new landing handler (W.1)

### W.6 Verification

```bash
cd witness-validation/web-viewer
npm install && npm run build    # Build succeeds
npm test                        # Tests pass
```

Manual test:
1. Create share on Android → get link
2. Open link in browser
3. Login/register
4. Claim succeeds
5. Video list shows
6. Video plays

### File Ownership

| File | Change |
|------|--------|
| `web-viewer/src/screens/landing.js` | New claim flow |
| `web-viewer/src/api.js` | New library-shares API functions |
| `web-viewer/src/crypto.js` | Add decryptShareBlob, storeLibraryKey |
| `web-viewer/src/screens/shares-list.js` | Use new access endpoint |
| `web-viewer/src/screens/sharer-detail.js` | Use library_key for unwrapping |
| `web-viewer/src/screens/video-player.js` | Get key from localStorage library_key |
| `web-viewer/src/main.js` | Route update |

---

## Summary: Files to Create/Modify

### New Files

| File | Purpose |
|------|---------|
| `backend/migrations/013_library_sharing.sql` | New schema |
| `backend/src/routes/library-shares.ts` | Share API endpoints |
| `backend/src/routes/manifest.ts` | Manifest API endpoints |
| `backend/src/__tests__/library-shares.test.ts` | Backend integration tests |
| `backend/scripts/e2e-library-sharing.ts` | E2E test with evidence |
| `app/.../contacts/LibrarySharesApiClient.kt` | Android API client |
| `app/.../crypto/ManifestManager.kt` | Manifest encryption/sync |
| `app/src/test/.../LibrarySharesTest.kt` | Android unit tests |

### Modified Files

| File | Change |
|------|--------|
| `backend/src/index.ts` | Register new routes |
| `app/.../contacts/AddContactActivity.kt` | New share creation flow |
| `app/.../contacts/InviteAcceptActivity.kt` | New claim flow |
| `app/.../crypto/SecureKeyStorage.kt` | Add library_key methods |
| `app/.../auth/SignupActivity.kt` | Generate library_key at registration |

### Deprecated (Phase 6)

| File | Action |
|------|--------|
| `backend/src/routes/inbox.ts` | Remove after migration |
| `backend/src/routes/shares.ts` | Remove email HMAC logic |
| `app/.../upload/WrappedKeyUploader.kt` | Deprecate per-contact wrapping |

---

## Verification Checklist

Before final acceptance, these must pass:

- [ ] `npm test` - All backend tests pass (including new library-shares tests)
- [ ] `./gradlew testDebugUnitTest` - All Android unit tests pass
- [ ] `npm run e2e:library-sharing` - E2E test passes with evidence file
- [ ] Manual: Create share on Android, claim on web, verify video access
- [ ] Manual: Revoke share, verify grace period, verify access blocked after delete
- [ ] Evidence file shows all 11 E2E steps passing

---

## Implementation Order

1. **Backend schema** (migration file)
2. **Backend API** (library-shares.ts, manifest.ts)
3. **Backend tests** (integration tests)
4. **Android API client** (LibrarySharesApiClient.kt)
5. **Android manifest** (ManifestManager.kt)
6. **Android share creation** (AddContactActivity.kt)
7. **Android claim flow** (InviteAcceptActivity.kt)
8. **Android registration** (SignupActivity.kt - library_key generation)
9. **Android tests** (unit tests)
10. **E2E tests** (e2e-library-sharing.ts)
11. **Cleanup** (deprecate old code)

Each phase can be implemented and tested independently before moving to the next.

---

## Detailed Verification Gates Per Phase

### Phase 1: Backend Schema

**Pre-conditions:**
- [ ] Existing backend tests pass: `npm test`

**Verification:**
```bash
npm run migrate                    # Migration runs without error
npm test                           # ALL existing tests still pass
```

**Evidence:**
```json
{"phase": "1-schema", "migration": "success", "existing_tests": "pass", "test_count": 541}
```

**Rollback:** `DROP TABLE shares; DROP TABLE account_manifests;`

---

### Phase 2: Backend API

**Pre-conditions:**
- [ ] Phase 1 gate passed

**Verification:**
```bash
npm run build                      # Build succeeds
npm run lint && npm run typecheck  # Lint passes
npm test                           # ALL tests pass (existing + new)
# Smoke test:
curl -X POST $API/api/library-shares -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"encrypted_blob": "dGVzdA=="}'
# Should return {"token": "..."}
```

**Evidence:**
```json
{"phase": "2-api", "build": "pass", "lint": "pass", "tests": "pass", "test_count": 556, "smoke": {"create": 200, "get": 200}}
```

---

### Phase 3: Backend Tests

**Pre-conditions:**
- [ ] Phase 2 gate passed

**Verification:**
```bash
npm test                           # All pass
npm test && npm test               # No flaky tests (run twice)
```

**Evidence:**
```json
{"phase": "3-tests", "tests": "pass", "test_count": 571, "flaky_check": "pass"}
```

---

### Phase 4: Android API Client

**Pre-conditions:**
- [ ] Phase 2 gate passed (backend API exists)
- [ ] Crypto test vectors pass

**Verification:**
```bash
./gradlew assembleDebug --no-daemon           # Build succeeds
./gradlew lint --no-daemon                    # Lint passes
./gradlew testDebugUnitTest --no-daemon       # ALL tests pass
semgrep scan --config auto witness-validation/app/
```

**Evidence:**
```json
{"phase": "4-api-client", "build": "pass", "lint": "pass", "tests": "pass", "existing_tests": 45, "new_file": "LibrarySharesApiClient.kt"}
```

**Key:** New file only - cannot break existing functionality.

---

### Phase 5: Android Manifest Manager

**Pre-conditions:**
- [ ] Phase 2 gate passed
- [ ] Crypto test vectors pass

**Verification:**
```bash
./gradlew assembleDebug --no-daemon
./gradlew testDebugUnitTest --no-daemon
# Crypto round-trip test must pass
```

**Evidence:**
```json
{"phase": "5-manifest", "build": "pass", "tests": "pass", "crypto_roundtrip": "pass", "new_files": ["ManifestManager.kt", "LibraryKeyStorage.kt"]}
```

---

### Phase 6: Share Creation

**Pre-conditions:**
- [ ] Phase 4 gate passed
- [ ] Phase 5 gate passed

**Verification:**
```bash
./gradlew assembleDebug --no-daemon
./gradlew testDebugUnitTest --no-daemon

# Manual test (required):
# 1. Open app → Add Contact → Select contact
# 2. Share sheet opens with link: witness.video/share/{token}#{secret}
# 3. Check server: share record exists
```

**Evidence:**
```json
{"phase": "6-share-creation", "build": "pass", "tests": "pass", "manual": {"picker": "works", "share_sheet": "works", "server_record": "created"}}
```

---

### Phase 7: Claim Flow

**Pre-conditions:**
- [ ] Phase 6 gate passed (need share to claim)

**Verification:**
```bash
./gradlew assembleDebug --no-daemon
./gradlew testDebugUnitTest --no-daemon

# Manual test (required):
# 1. Create share (Phase 6)
# 2. Open link on different device/account
# 3. Claim succeeds, server shows claimed=true
# 4. Manifest has sharesClaimed entry
```

**Evidence:**
```json
{"phase": "7-claim", "build": "pass", "tests": "pass", "manual": {"claim": "success", "server_claimed": true, "manifest_updated": true}}
```

---

### Phase 8: Registration

**Pre-conditions:**
- [ ] Phase 5 gate passed

**Verification:**
```bash
./gradlew assembleDebug --no-daemon
./gradlew testDebugUnitTest --no-daemon

# Critical regression test:
# 1. Create NEW account → library_key generated
# 2. Existing user login → still works (graceful handling if no library_key)
```

**Evidence:**
```json
{"phase": "8-registration", "build": "pass", "tests": "pass", "new_account": "library_key_generated", "existing_login": "works"}
```

---

### Phase 9: Android Tests

**Pre-conditions:**
- [ ] Phases 4-8 passed

**Verification:**
```bash
./gradlew testDebugUnitTest --no-daemon       # All pass
./gradlew testDebugUnitTest --no-daemon       # Run twice, no flaky
```

**Evidence:**
```json
{"phase": "9-android-tests", "tests": "pass", "test_count": 65, "flaky_check": "pass"}
```

---

### Phase 10: E2E Tests

**Pre-conditions:**
- [ ] All previous phases passed
- [ ] Backend deployed
- [ ] Android APK installable

**Verification:**
```bash
npx ts-node scripts/e2e-library-sharing.ts

# Check evidence file:
cat e2e-evidence-*.json | jq '.[] | select(.success == false)'
# Should return empty (all passed)
```

**Evidence:** The generated `e2e-evidence-{timestamp}.json` file.

---

### Phase 11: Cleanup

**Pre-conditions:**
- [ ] E2E passed
- [ ] Your acceptance test passed
- [ ] Feature branch merged to main

**Verification:**
```bash
# After removing old code:
npm run build && npm test                    # Backend still works
./gradlew assembleDebug testDebugUnitTest    # Android still works
npx ts-node scripts/e2e-library-sharing.ts   # E2E still passes

# Old endpoints return 404:
curl $API/inboxes/test  # Should 404
```

**Evidence:**
```json
{"phase": "11-cleanup", "build": "pass", "tests": "pass", "e2e": "pass", "old_endpoints": "404"}
```

---

## Crypto Test Vectors (Required Before Android)

Create before Phases 4-5 start:

**File:** `witness-validation/backend/src/__tests__/crypto-vectors.json`

```json
{
  "aes_gcm_256": {
    "key": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "iv": "000102030405060708090a0b",
    "plaintext": "48656c6c6f20576f726c64",
    "ciphertext": "expected_ciphertext_hex",
    "tag": "expected_tag_hex"
  },
  "library_key_wrap": {
    "library_key": "...",
    "share_secret": "...",
    "encrypted_blob": "..."
  }
}
```

Both backend and Android must pass these vectors before integration.

---

## Manual Acceptance Test Script (For the team)

Run this after all phases complete and E2E passes.

### Setup
- [ ] Fresh install of app (or clear app data)
- [ ] Two test accounts ready: `owner@test.com`, `recipient@test.com`
- [ ] Backend deployed with new schema
- [ ] Run data cleanup script first (see below)

### Test 1: Share Creation
1. Login as `owner@test.com`
2. Tap "Share Library" (or Add Contact)
3. Select a contact from picker
4. Verify: Share sheet opens

**Expected:** Link format `witness.video/share/{64-char-token}#{base64-secret}`

**Evidence:** Screenshot of share sheet with link visible

### Test 2: Share Claim
1. Copy link from Test 1
2. Open in browser (or second device with recipient account)
3. Login as `recipient@test.com` (or create account)
4. Complete claim flow

**Expected:** "Share claimed successfully" message, redirects to shared videos

**Evidence:** Screenshot of success message

### Test 3: Video Access
1. As owner: Record a short video (5-10 seconds)
2. Wait for upload to complete
3. As recipient: Open app → Shared Videos
4. Verify: Video appears under "From owner@test.com"
5. Tap to play video

**Expected:** Video plays without errors, shows correct thumbnail

**Evidence:** Screenshot of shared video list + video playing

### Test 4: New Video Auto-Access
1. As owner: Record another video
2. As recipient: Pull to refresh shared videos

**Expected:** New video appears without any action from owner

**Evidence:** Screenshot showing both videos in recipient's shared list

### Test 5: Revocation
1. As owner: Go to Contacts/Shares list
2. Find recipient's share, tap Revoke
3. Confirm in dialog
4. As recipient: Open shared videos

**Expected:**
- Owner sees confirmation dialog explaining impact
- After confirm, share shows as revoked (or hidden)
- Recipient sees "Access ending in 7 days" banner

**Evidence:** Screenshots of revoke dialog, recipient's banner

### Test 6: Error - Already Claimed
1. Copy the same link from Test 1
2. Try to open in incognito/different browser
3. Try to claim again

**Expected:** Error message "This share link has already been used"

**Evidence:** Screenshot of error message

### Test 7: Error - Invalid Link
1. Modify the link slightly (change a character in token)
2. Try to open

**Expected:** Error message "This share link is invalid or has expired"

**Evidence:** Screenshot of error message

### Test 8: Multi-Device (if testable)
1. As recipient: Login on a second device
2. Check shared videos

**Expected:** Same shared videos accessible, no re-claim needed

**Evidence:** Screenshot from second device showing shared videos

### Acceptance Criteria
- [ ] All 8 tests pass
- [ ] No crashes or unhandled errors
- [ ] Error messages are clear and helpful
- [ ] Performance acceptable (no long loading times)
- [ ] Evidence screenshots collected

---

## Error Messages Definition

Agents must implement these exact error messages:

| Error Code | HTTP Status | User Message | When |
|------------|-------------|--------------|------|
| `SHARE_NOT_FOUND` | 404 | "This share link is invalid or has expired" | Token doesn't exist in DB |
| `SHARE_ALREADY_CLAIMED` | 410 | "This share link has already been used" | GET on claimed share |
| `SHARE_CLAIM_CONFLICT` | 409 | "This share has already been claimed" | POST claim on claimed share |
| `SHARE_EXPIRED` | 410 | "This share link has expired" | expires_at < now |
| `SHARE_REVOKED` | 403 | "Access to this library has been revoked" | Access after grace period |
| `INVALID_CREDENTIAL` | 401 | "Invalid access credential" | Bad credential hash |
| `CLAIM_FAILED` | 500 | "Failed to claim share. Please try again." | Server error during claim |
| `NETWORK_ERROR` | - | "Connection failed. Check your internet and try again." | Timeout/network failure |
| `DECRYPT_FAILED` | - | "Failed to decrypt share. The link may be corrupted." | AES-GCM auth tag mismatch |
| `MANIFEST_SYNC_FAILED` | - | "Failed to sync. Your data is safe locally and will sync later." | Manifest upload fails |
| `CONTACT_PERMISSION_DENIED` | - | "Contact permission required to share your library" | Permission not granted |
| `ALREADY_SHARED` | - | "You've already shared with [Name]" | Dedupe check fails |

### Error Display Guidelines
- Show user-friendly message, not technical details
- Log technical details with DiagnosticLogger for debugging
- Offer retry action where appropriate
- Never expose internal state or stack traces

---

## Feature Flag

Implement feature flag for safe rollout:

**Backend (`src/config.ts`):**
```typescript
export const FEATURE_FLAGS = {
  LIBRARY_SHARING_ENABLED: process.env.LIBRARY_SHARING_ENABLED === 'true' ||
                           process.env.NODE_ENV === 'development'
};
```

**Android (`FeatureFlags.kt`):**
```kotlin
object FeatureFlags {
    val LIBRARY_SHARING_ENABLED: Boolean
        get() = BuildConfig.DEBUG ||
                RemoteConfig.getBoolean("library_sharing_enabled", false)
}

// Usage in UI
if (!FeatureFlags.LIBRARY_SHARING_ENABLED) {
    showToast("Coming soon!")
    return
}
```

**Rollback procedure:**
1. Set `LIBRARY_SHARING_ENABLED=false` in environment
2. Redeploy backend (or update RemoteConfig for Android)
3. New shares blocked, existing shares still work (read-only)

---

## Data Cleanup Script

Run before testing to ensure clean state:

**File:** `witness-validation/backend/scripts/reset-sharing-test-data.sql`

```sql
-- WARNING: Only run on test/staging, never production!

-- Delete test shares
DELETE FROM shares
WHERE owner_id IN (
    SELECT id FROM users
    WHERE email LIKE '%@test.com' OR email LIKE '%+test%'
);

-- Delete test manifests
DELETE FROM account_manifests
WHERE user_id IN (
    SELECT id FROM users
    WHERE email LIKE '%@test.com' OR email LIKE '%+test%'
);

-- Reset library_key flag for test users (forces regeneration)
UPDATE users
SET has_library_key = 0
WHERE email LIKE '%@test.com' OR email LIKE '%+test%';

-- Verify cleanup
SELECT 'Remaining test shares:' as check, COUNT(*) as count
FROM shares
WHERE owner_id IN (SELECT id FROM users WHERE email LIKE '%@test.com');
```

**Run with:**
```bash
# Local
npm run db:query -- < scripts/reset-sharing-test-data.sql

# Or via wrangler for D1
wrangler d1 execute witness-db --file=scripts/reset-sharing-test-data.sql
```

---

## Recovery from Partial State

Define behavior when operations fail mid-flow:

| Failure Point | State After Failure | Recovery Behavior |
|---------------|---------------------|-------------------|
| **Share created, manifest sync fails** | Server has share, local manifest missing entry | On next app open: fetch `/api/library-shares/mine`, add missing entries to local manifest, retry sync |
| **Claim API succeeds, local save fails** | Server: claimed=true, credential_hash set. Local: no credential | Show error, prompt user to click link again. On re-click, detect "already claimed by you" via credential match, recover |
| **Manifest sync succeeds, push registration fails** | Share works, no push notifications | Silent retry on next app open. User can still access, just no notifications |
| **Revoke API succeeds, local update fails** | Server: revoked=true. Local: still shows active | On next fetch of `/api/library-shares/mine`, detect revoked, update local |
| **App crash during claim** | Unknown partial state | On re-click: if claimed, try to recover; if not claimed, complete claim |
| **Network timeout during share creation** | Unknown - may or may not have created | Show error with retry button. On retry, check if token exists first |

### Implementation Pattern

```kotlin
// Wrap critical operations with recovery
suspend fun claimShareWithRecovery(token: String, secret: ByteArray): Result<Unit> {
    return try {
        // Step 1: Claim on server
        val credential = generateCredential()
        val claimResult = api.claimShare(token, credential.hash())

        // Step 2: Save locally (may fail)
        try {
            manifestManager.addShareClaimed(...)
            secureKeyStorage.storeCredential(token, credential)
        } catch (e: Exception) {
            // Log for recovery
            DiagnosticLogger.log(TAG, "CLAIM_LOCAL_SAVE_FAILED",
                "token" to token.take(8),
                "error" to e.message
            )
            // Store in recovery queue
            recoveryQueue.add(PendingClaimRecovery(token, credential))
            throw e
        }

        Result.success(Unit)
    } catch (e: Exception) {
        Result.failure(e)
    }
}

// On app start
fun checkRecoveryQueue() {
    recoveryQueue.forEach { pending ->
        tryRecoverClaim(pending)
    }
}
```

---

## Environment Checklist

Agents must verify environment before starting:

**Backend:**
- [ ] Node.js version matches `.nvmrc` or `package.json` engines
- [ ] `npm install` completes without errors
- [ ] `npm test` passes before any changes
- [ ] D1 database accessible (`wrangler d1 list`)
- [ ] Environment variables set (API keys, etc.)

**Android:**
- [ ] JDK version correct (check `build.gradle`)
- [ ] Android SDK installed with required API levels
- [ ] `./gradlew assembleDebug` succeeds before any changes
- [ ] `./gradlew testDebugUnitTest` passes before any changes
- [ ] Emulator or device available for manual testing

**Pre-flight command:**
```bash
# Backend
cd witness-validation/backend && npm install && npm test

# Android
cd witness-validation/app && ./gradlew assembleDebug testDebugUnitTest --no-daemon
```

If pre-flight fails, fix environment before proceeding.
