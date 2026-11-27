# Wrapped Key Column Consolidation — Technical Plan

**Date:** 2026-02-23
**Status:** Planning
**PRD:** None (bugfix + tech debt cleanup)

## Overview

The `videos` table has two columns storing the same cryptographic artifact — a per-video
AES key wrapped by the user's library key (D28):

| Column | Migration | Currently used by |
|--------|-----------|-------------------|
| `wrapped_video_key` | 016 (D28) | `POST /videos` INSERT |
| `wrapped_library_key` | 013 (AM1 library sharing) | `GET /videos` SELECT |

POST writes to column A. GET reads from column B. Every video's wrapped key is silently
lost, making all videos unplayable (NavigationLink requires non-nil `wrappedVideoKey`).

**Production state:** All 3 videos have data only in `wrapped_video_key`. The
`wrapped_library_key` column is null for every row. One video
(`72f907ee-b593-449c-9abe-46d159fcc46f`) has null in both — it was created before the
iOS fix that changed the JSON field name from `wrapped_library_key` to `wrapped_video_key`
in the POST body, so the server never received the key.

**Design authority:** D28 (decisions-log.md) specifies `videos.wrapped_video_key`. The
Rust API uses `generate_video_key()` / `load_video_key()`. The iOS client uses
`wrappedVideoKey` throughout. `wrapped_library_key` was an AM1 pre-D28 addition that
D28 superseded but never cleaned up.

**Goal:** Consolidate to `wrapped_video_key` only. Remove `wrapped_library_key` from
all read/write paths. Drop the column via migration.

## Architecture

```
Recording flow:
  RecordView → generateVideoKey(vault) → wrappedVideoKey (60 bytes)
    → UploadManager.startVideo(wrappedVideoKey)
      → VideoService.createVideo(wrappedVideoKey)
        → POST /videos { wrapped_video_key: base64 }
          → INSERT INTO videos(..., wrapped_video_key)  ← WRITE to column A ✓

Playback flow:
  GET /videos → SELECT v.wrapped_library_key              ← READ from column B ✗
    → response: { wrapped_video_key: v.wrapped_library_key }
      → VideoListView checks video.wrappedVideoKey != nil
        → NavigationLink → VideoPlayerView → loadVideoKey(vault, wrappedKey)

Fix: Change GET /videos to SELECT v.wrapped_video_key. Remove column B.
```

No sharing endpoint currently reads `wrapped_library_key` from the `videos` table.
The sharing path uses `video_inbox.contact_wrapped_key` (X25519-wrapped, different
artifact). Two dead types in `library-shares-api.ts` reference `wrapped_library_key`
(`CompleteVideoRequest` and `SharedVideoInfo`) — neither is imported by any handler.

## Section 1: Fix the read path and clean up dead references

#### 1.1 Fix GET /videos to read from `wrapped_video_key` column

**Depends on:** none
**Files:** `witness-validation/backend/src/index.ts`, `witness-validation/backend/src/routes/__tests__/video-upload.test.ts`

The `GET /videos` handler selects `v.wrapped_library_key` and then maps it to
`wrapped_video_key` in the response via a `mappedVideos` map. Three changes:

1. **SQL query:** Change `v.wrapped_library_key` to `v.wrapped_video_key` in the SELECT.
2. **TypeScript type:** Change the `.all<>()` type annotation from
   `wrapped_library_key: string | null` to `wrapped_video_key: string | null`.
3. **Remove mapping:** Delete the `mappedVideos` map (the one that spreads `...v`,
   sets `wrapped_video_key: v.wrapped_library_key`, and sets
   `wrapped_library_key: undefined`). Return the query results directly — the column
   name now matches the API field name.

The in-memory D1 mock in `video-upload.test.ts` already returns `wrapped_video_key`
correctly (line 153) and dispatches on `COALESCE` which is still present in the query
(for `total_chunks`). **No mock changes needed.**

**Test scenarios:** (`witness-validation/backend/src/routes/__tests__/video-upload.test.ts`)
- Create video with `wrapped_video_key` → GET /videos returns it in `wrapped_video_key` field (existing test, currently failing — should pass after fix)
- Create video, complete it, GET /videos → `wrapped_video_key` preserved (existing test, currently failing — should pass after fix)
- Create video without key → GET /videos returns `wrapped_video_key: null`
- `wrapped_library_key` field must not appear in API response (existing assertion)

**Verify:** `cd witness-validation/backend && npm test -- --reporter=verbose video-upload` — all 9 tests pass, including the 2 currently failing.

#### 1.2 Update complete endpoint comment and remove dead types

**Depends on:** none
**Files:** `witness-validation/backend/src/index.ts`, `witness-validation/backend/src/types/library-shares-api.ts`

In `index.ts`, update the comment on the complete endpoint's UPDATE query from
"wrapped_library_key is set at create time" to "wrapped_video_key is set at create
time" — use the canonical D28 name.

In `library-shares-api.ts`, both types that reference `wrapped_library_key` are dead
(confirmed: neither `CompleteVideoRequest` nor `SharedVideoInfo` is imported by any
handler in `src/routes/` or `src/index.ts`):

- `CompleteVideoRequest`: remove the `wrapped_library_key` field. The complete endpoint
  declares its own inline body type `{ total_chunks?: number }` and does not use this
  interface.
- `SharedVideoInfo`: add a TODO comment on the `wrapped_library_key` field noting the
  column was dropped in migration 017 and the field should be renamed to
  `wrapped_video_key` when Phase 4 wires this type up. This prevents a future handler
  from SELECT-ing a non-existent column.

**Test scenarios:** none (comment + dead type field removal only)

**Verify:** `cd witness-validation/backend && npm test` — full suite still passes (confirms no handler depends on the removed field).

## Section 2: Database migration and deploy

**Gate:** All Section 1 code changes (1.1 and 1.2) must be complete and all backend
tests must pass before beginning Section 2. Run
`cd witness-validation/backend && npm test -- --reporter=verbose` and confirm no new
failures relative to baseline. Known pre-existing failures (3 in
`e2e-library-sharing.test.ts`) are excluded from this gate.

#### 2.1 Add migration to drop `wrapped_library_key` column

**Depends on:** 1.1
**Files:** `witness-validation/backend/migrations/017_drop_wrapped_library_key.sql`, `witness-validation/backend/schema.sql`, `witness-validation/backend/src/routes/__tests__/migration.test.ts`

Create migration 017. Production audit confirmed `wrapped_library_key` is null for
every row, so no data copy is needed — just drop the column:

```sql
-- Migration 017: Drop wrapped_library_key column
-- This column (added in migration 013 for AM1 library sharing) stores the same
-- artifact as wrapped_video_key (added in migration 016 for D28). D28 is
-- authoritative. Production audit 2026-02-23 confirmed wrapped_library_key is
-- NULL for all rows — no data loss.
ALTER TABLE videos DROP COLUMN wrapped_library_key;
```

D1 supports `DROP COLUMN` (SQLite 3.35.0+, confirmed by migration 016 which drops
4 columns).

Update `schema.sql`: remove the `wrapped_library_key TEXT` line AND its associated
AM1 comment (`-- AM1: video key wrapped with library key for sharing`) from the
`videos` table definition. Both must be removed — the "schema does not contain
`wrapped_library_key`" test assertion will fail if the comment remains.

Add migration test in a new `describe('Migration 017', ...)` block in `migration.test.ts`,
following the same pattern as the existing Migration 016 block (read file with
`readFileSync`, assert on SQL contents):

**Test scenarios:** (`witness-validation/backend/src/routes/__tests__/migration.test.ts`)
- Migration file `017_drop_wrapped_library_key.sql` exists
- Migration contains `DROP COLUMN wrapped_library_key`
- `schema.sql` does NOT contain `wrapped_library_key`
- `schema.sql` contains `wrapped_video_key TEXT`

**Verify:** `cd witness-validation/backend && npx wrangler d1 migrations apply witness-db --local` succeeds. Then `npm test` — full suite passes.

#### 2.2 Deploy and apply migration to production

**Depends on:** 2.1, 1.1, 1.2
**Files:** none (operational step)

Deploy order matters: the code must stop reading `wrapped_library_key` before the
column is dropped.

Steps:
1. `cd witness-validation/backend && npx wrangler deploy`
2. `npx wrangler d1 execute witness-db --remote --command "SELECT COUNT(*) as count FROM videos WHERE wrapped_video_key IS NOT NULL"` — expected: 2 (the two videos with keys). Record the count.
3. `cd witness-validation/backend && npx wrangler d1 migrations apply witness-db --remote`
4. Verify column is gone: `npx wrangler d1 execute witness-db --remote --command "PRAGMA table_info(videos)"` — confirm `wrapped_library_key` is absent.
5. Verify data intact: re-run the count query from step 2 — must match.
6. Delete the orphaned video and its associated D1 records. The key is unrecoverable —
   leaving it creates a broken entry in the video list. Order: child tables first,
   then parent (same order as the `DELETE /videos/:videoId` handler):
   ```
   npx wrangler d1 execute witness-db --remote --command "DELETE FROM video_inbox WHERE video_id = '72f907ee-b593-449c-9abe-46d159fcc46f'"
   npx wrangler d1 execute witness-db --remote --command "DELETE FROM inbox_downloads WHERE video_id = '72f907ee-b593-449c-9abe-46d159fcc46f'"
   npx wrangler d1 execute witness-db --remote --command "DELETE FROM chunks WHERE video_id = '72f907ee-b593-449c-9abe-46d159fcc46f'"
   npx wrangler d1 execute witness-db --remote --command "DELETE FROM videos WHERE id = '72f907ee-b593-449c-9abe-46d159fcc46f'"
   ```
   Any orphaned R2 blobs are harmless (encrypted, no key material) per CTO review F6.

**Test scenarios:** none (manual operational step)

**Verify:** `npx wrangler d1 execute witness-db --remote --command "SELECT id, wrapped_video_key IS NOT NULL as has_key FROM videos"` — all remaining videos have keys.

## Testing Strategy

- **Unit tests:** In-memory D1 mock tests in `video-upload.test.ts` cover the
  full create→complete→list lifecycle including `wrapped_video_key` persistence.
  The 2 currently-failing tests become the primary verification for 1.1.
- **Integration tests:** `inbox-data.test.ts` has Miniflare-backed tests that
  verify `wrapped_video_key` round-trips through real D1. These already pass.
- **Migration tests:** `migration.test.ts` structural checks verify schema shape.
  New block for migration 017 follows the existing 016 pattern.
- **Test gate:** All backend tests must be green before applying migration 017.
- **Manual verification:** Record a video on device → verify it appears in list
  with play button → tap to play → video decrypts and plays.

## Risks and Mitigations

| Risk | Mitigation |
|------|------------|
| Migration drops column that had data | Production audit (2026-02-23) confirmed `wrapped_library_key` is null for all 3 rows. Pre-migration count check in deploy steps verifies `wrapped_video_key` data exists before and after. |
| D1 `DROP COLUMN` fails | D1 uses SQLite 3.35.0+ (proven by migration 016). Fallback: leave column, just stop reading it. |
| Deploy order wrong (migration before code) | Plan specifies: deploy code first, then migrate. Code change is backward-compatible — reading `wrapped_video_key` works whether or not `wrapped_library_key` column exists. |
| `CompleteVideoRequest` field removal breaks a consumer | Confirmed dead: grep shows it's only defined in `library-shares-api.ts`, never imported by any handler. Full test suite is the safety net. |

## Open Questions

None — all decisions resolved. Production data audited, D28 is authoritative, no
sharing endpoint uses `wrapped_library_key`, dead types confirmed dead.
