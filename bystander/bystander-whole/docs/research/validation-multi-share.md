# Staff Engineer Validation: Multi-Share Management

**Validator:** Claude (Staff Engineer persona)
**Date:** 2026-02-04
**Scope:** User has 1+ claimed shares -> View inbox/list -> Navigate between shares -> View different sharers' content -> Manage share state

---

## Executive Summary

**Overall Status:** PARTIALLY IMPLEMENTED - Core navigation works, but sharer identity display relies on a feature that is NOT IMPLEMENTED (metadata_blob).

| Area | Status | Critical Issues |
|------|--------|-----------------|
| Shares List View | IMPLEMENTED | Sharer name lookup FAILS (metadata_blob missing) |
| Navigation | IMPLEMENTED | Working |
| Sharer Identity | NOT WORKING | metadata_blob not in DB schema |
| Multiple Videos per Share | IMPLEMENTED | Working |
| State Persistence | PARTIAL | Keys persist, auth does not |
| Empty States | IMPLEMENTED | Working |

---

## Design Documents Reviewed

### Target Design (050-web-viewer-ux-spec.md)

**Shares List (Screen 7):**
- URL: `view.witness.app/shares`
- Shows list of all claimed shares grouped by sharer
- Each card displays: Avatar with initials, sharer name, video count, relative time
- Empty state when 0 shares

**Sharer Detail (Screen 8):**
- URL: `view.witness.app/shares/{inbox_id}`
- Shows "Videos from {sharerName}" header
- Lists all videos with thumbnails, dates, durations

### Architecture (048-web-viewer-auth-design.md)

**Key Design Decisions:**
1. Sharer name stored in encrypted metadata blob (not separately)
2. metadata_blob encrypted with inbox_key, included with video
3. Web viewer decrypts metadata_blob to get sharer name

---

## Code Walkthrough

### 1. Shares List View

**Component:** `shares-list.js:12-93`

**How shares are fetched:**
```javascript
// shares-list.js:25
const shares = await getShares();
```

**API call:** `api.js:72-82`
```javascript
export async function getShares() {
    const response = await authFetch(`${API_BASE}/shares/mine`);
    const data = await response.json();
    return data.shares || [];
}
```

**Backend endpoint:** `shares.ts:331-363` - `GET /shares/mine`
- Returns: `{ shares: [{ share_token, inbox_id, claimed_at, video_count }] }`
- Joins with `video_inbox_links` to get video_count
- Groups by share, orders by claimed_at DESC

**What's displayed per share:** `shares-list.js:95-118`
- Avatar with initials derived from name
- Sharer name (from metadata or fallback to inbox ID prefix)
- Video count
- Relative time since claimed

**CRITICAL GAP: Sharer name retrieval attempts to decrypt metadata_blob (shares-list.js:33-57) but this field does NOT exist in the API response or database.**

### 2. Navigation

**Router:** `main.js:43-149`

Hash-based routing with these paths:
- `/shares` -> `renderSharesList()` (shares-list.js:12)
- `/shares/{inbox_id}` -> `renderSharerDetail(inboxId)` (sharer-detail.js:12)
- `/shares/{inbox_id}/video/{video_id}` -> `renderVideoPlayer(inboxId, videoId)` (video-player.js:12)

**Navigate function:** `main.js:66-68`
```javascript
export function navigate(path) {
    window.location.hash = path;
}
```

**Click handlers for share cards:** `shares-list.js:71-86`
- Click or Enter/Space on card -> `navigate(\`/shares/\${inboxId}\`)`
- Uses `data-inbox-id` attribute on cards

**Back navigation:** `sharer-detail.js:46-51`
- Back link: `<a href="#/shares" class="back-link">`
- Works correctly via hash change

### 3. Sharer Identity Display

**Designed behavior:** Sharer name comes from decrypted video metadata blob

**Attempted implementation:** `shares-list.js:33-57`, `sharer-detail.js:27-36`

```javascript
// shares-list.js:36-47
const inboxKey = getInboxKeyById(share.inbox_id);
if (inboxKey) {
    const videos = await getInboxVideos(share.inbox_id);
    if (videos.length > 0 && videos[0].metadata_blob) {
        const metadata = await decryptMetadata(videos[0].metadata_blob, inboxKey);
        return {
            ...share,
            sharerName: metadata.sharerDisplayName || 'Unknown'
        };
    }
}
```

**FAILURE POINT:** The condition `videos[0].metadata_blob` is ALWAYS false because:

1. **Database schema lacks metadata_blob column:**
   - `migrations/002_anonymous_inboxes.sql` defines `video_inbox_links` with columns: id, video_id, inbox_id, wrapped_key, created_at
   - NO metadata_blob column exists

2. **Backend GET /inboxes/:inbox_id/videos does NOT return metadata_blob:**
   - `inbox.ts:265-299` returns: `{ videos: [{ video_id, created_at, duration, wrapped_key }] }`
   - No metadata_blob field

3. **Android app has metadata_blob code but backend doesn't store it:**
   - `WrappedKeyUploader.kt:84-86` builds shareData with metadata_blob
   - But backend `index.ts:518-524` INSERT only includes: id, video_id, inbox_id, wrapped_key, created_at

**Current fallback:** `shares-list.js:96`
```javascript
const name = share.sharerName || `Share ${share.inbox_id.slice(0, 8)}`;
```
Result: Users see "Share abc12345" instead of actual sharer name.

### 4. Multiple Videos per Share

**Implementation:** `sharer-detail.js:24-77`

```javascript
const videos = await getInboxVideos(inboxId);
// ...
container.innerHTML = `
    <div class="card-list" id="videos-list">
        ${videos.map(video => renderVideoCard(inboxId, video)).join('')}
    </div>
`;
```

**API:** `api.js:87-103` calls `GET /inboxes/{inbox_id}/videos`

**Backend:** `inbox.ts:221-300` returns all videos linked to inbox, ordered by created_at DESC

**Video card click:** `sharer-detail.js:62-77` -> `navigate(\`/shares/\${inboxId}/video/\${videoId}\`)`

**STATUS:** WORKING - Multiple videos display and are navigable

### 5. State Management

**Inbox Key Storage:**
- `crypto.js:92-99` - `storeClaimedInboxKey(inboxId, keyBase64)` uses localStorage
- `crypto.js:104-114` - `getInboxKeyById(inboxId)` retrieves from localStorage
- Keys persist across page refreshes

**Auth Token Storage:**
- `auth.js:22-54` uses sessionStorage for access_token, refresh_token, user_id, email
- Auth does NOT persist across browser closes (by design - security)

**On page refresh:**
1. User remains logged in (sessionStorage survives refresh)
2. Inbox keys persist (localStorage)
3. Current route preserved (hash URL)

**On browser close/reopen:**
1. User must re-login (sessionStorage cleared)
2. Inbox keys still available (localStorage)
3. Can navigate directly to shares after login

---

## API Contract Verification

| Step | Client Code | Endpoint | Response Shape | Match? |
|------|-------------|----------|----------------|--------|
| List my shares | api.js:72-82 | GET /shares/mine | { shares: [{ share_token, inbox_id, claimed_at, video_count }] } | YES |
| Get inbox videos | api.js:87-103 | GET /inboxes/{id}/videos | { videos: [{ video_id, created_at, duration, wrapped_key }] } | YES (but missing metadata_blob) |
| Get video chunks | api.js:108-121 | GET /inboxes/{id}/videos/{vid}/chunks | { chunks: [...], wrapped_key } | YES |
| Download chunk | api.js:126-136 | GET /inboxes/{id}/videos/{vid}/chunks/{idx} | Binary | YES |

**Contract Mismatch Found:**
- Client expects `videos[].metadata_blob` (shares-list.js:40, sharer-detail.js:29)
- Backend does NOT return this field
- Database does NOT have this column

---

## Design -> Implementation -> Function Matrix

| Feature/Claim | Designed? | Implemented? | Functional? | Evidence |
|---------------|-----------|--------------|-------------|----------|
| User sees list of all their shares | YES | YES | YES | shares-list.js:59-68, shares.ts:331-363 |
| Sharer name displayed per share | YES | PARTIAL | NO | shares-list.js:40-47 attempts but metadata_blob missing |
| Video count displayed per share | YES | YES | YES | shares-list.js:98-99, shares.ts:344-345 |
| Can navigate between shares | YES | YES | YES | main.js:113-127, shares-list.js:71-86 |
| Can view multiple videos in a share | YES | YES | YES | sharer-detail.js:54-57 |
| State persists on refresh | YES | YES | YES | crypto.js localStorage, auth.js sessionStorage |
| Empty state handled (0 shares) | YES | YES | YES | shares-list.js:27-29, renders empty state |

---

## Edge Cases

| Case | Handled? | Evidence |
|------|----------|----------|
| User has 0 shares - appropriate empty state shown | YES | shares-list.js:120-132 |
| User has exactly 1 share - list still renders correctly | YES | Same code path as multiple shares |
| User has 10+ shares - pagination or scrolling works | PARTIAL | No pagination, relies on browser scroll |
| Share with 0 videos - handled gracefully | YES | sharer-detail.js:38-42 shows empty state |
| Sharer name is missing/empty - fallback text shown | YES | shares-list.js:96 falls back to inbox ID prefix |
| Deep link to specific share - routes correctly | YES | main.js:121-123 handles /shares/{inbox_id} |
| Share was revoked after claiming - error shown | YES | sharer-detail.js:79-88 handles REVOKED error |

---

## UX Verification

| UX Requirement | Met? | Evidence |
|----------------|------|----------|
| Loading states shown while fetching | YES | shares-list.js:16-21, sharer-detail.js:16-21 |
| Error states handled gracefully | YES | shares-list.js:134-149, sharer-detail.js:143-210 |
| Navigation is intuitive | YES | Clear back links, card click navigates |
| Current location is clear | PARTIAL | No breadcrumbs, but title and back link provide context |
| Mobile responsive design | YES | styles.css:891-924 has responsive breakpoints |

---

## Critical Findings

### CRITICAL: Sharer Name Display Does Not Work

**Impact:** Users see "Share abc12345" instead of the actual person's name who shared with them.

**Root Cause:**
1. metadata_blob column missing from database schema (migrations/002_anonymous_inboxes.sql)
2. Backend does not accept or store metadata_blob in POST /videos/:id/share-inboxes
3. Backend does not return metadata_blob in GET /inboxes/:id/videos

**Files Affected:**
- Database: `migrations/002_anonymous_inboxes.sql` - missing column
- Backend: `index.ts:518-524` - INSERT doesn't include metadata_blob
- Backend: `inbox.ts:265-299` - SELECT doesn't include metadata_blob
- Web: `shares-list.js:40-47` - expects metadata_blob but never gets it
- Web: `sharer-detail.js:29-36` - expects metadata_blob but never gets it

**Design Reference:** `048-web-viewer-auth-design.md:53-75` specifies:
> Include encrypted sharer name in the video metadata blob that's already encrypted. Server never sees it, even encrypted.

**Fix Required:**
1. Add migration to add metadata_blob column to video_inbox_links
2. Update backend to accept and store metadata_blob
3. Update backend to return metadata_blob in video queries

### MODERATE: Auth Tokens in sessionStorage

**Current:** sessionStorage clears on browser close, requiring re-login.

**Design Intent:** `050-web-viewer-ux-spec.md:562` specifies 15-min idle timeout, implying sessions should persist longer.

**Impact:** User must re-login every browser session, which may be unexpected for "occasional users" (per 048-web-viewer-auth-design.md:70-76).

**Recommendation:** Consider localStorage with explicit expiry, or keep current design with clear user messaging.

### MINOR: No Pagination for Large Share Lists

**Current:** All shares loaded and displayed at once.

**Impact:** If user has many shares (10+), no pagination exists.

**Risk Level:** Low for alpha (unlikely to have many shares per user initially).

---

## Summary

The multi-share management feature is **structurally complete** but has a **critical functionality gap**: sharer names do not display because the metadata_blob field is missing from the entire backend stack. Users will see generic identifiers instead of recognizing who shared videos with them.

**What Works:**
- Share list displays with video counts
- Navigation between shares and videos
- Video playback after selecting
- Empty states and error handling
- Key persistence across page refreshes

**What Does Not Work:**
- Sharer name display (shows fallback instead)

**Recommended Priority:** Fix metadata_blob storage and retrieval before user testing, as sharer identity is crucial for the UX of understanding "who shared this with me."
