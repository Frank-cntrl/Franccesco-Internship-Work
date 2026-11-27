# Timestamp Privacy Specification

**Status:** Draft
**Priority:** Post-MVP (can be implemented incrementally)
**Scope:** Cross-cutting, affects backend schema + all clients

---

## Goal

Minimize correlation attacks by reducing timestamp precision visible to the server while preserving user-facing functionality.

---

## Patterns

### Pattern A: Server Only (Bucketed Plaintext)

Server needs timestamp for enforcement, user doesn't need exact value from server.

| Field | Server Need | Storage |
|-------|-------------|---------|
| shares.expires_at | Enforce expiry | Bucketed (1st/15th of month) |
| invite_codes.expires_at | Enforce expiry | Bucketed |

**Bucketing algorithm:**
```typescript
function computeBucketedExpiry(actualCreated: Date, validityDays: number): Date {
  const day = actualCreated.getDate();
  const bucketed = day < 15
    ? new Date(actualCreated.getFullYear(), actualCreated.getMonth(), 1)
    : new Date(actualCreated.getFullYear(), actualCreated.getMonth(), 15);
  return addDays(bucketed, validityDays);
}
```

**Result:** 2-week uncertainty window for correlation attacks.

**Exceptions (keep exact):**
- refresh_tokens.expires_at - security-critical session management
- recovery_tokens.expires_at - 15-minute security window

---

### Pattern B: User Only (E2E Encrypted, No Plaintext)

User needs timestamp, server doesn't.

| Field | User Need | Storage Location |
|-------|-----------|------------------|
| videos.recorded_at | "When did I film this?" | Encrypted video metadata blob |
| contacts.added_at | "When did I add this contact?" | contact_backups.encrypted_blob |

**Implementation:** Client stores exact timestamp inside encrypted blob. Server has no visibility.

---

### Pattern C: Both Need (Dual Storage)

User needs exact timestamp, server needs generic/boolean.

| Field | User Need | Server Need | Storage |
|-------|-----------|-------------|---------|
| shares.created_at | "Shared Feb 5 at 2:34pm" | Compute expiry | Exact in share_records.encrypted_blob, bucketed expires_at in plaintext |
| shares.claimed_at | "Claimed Feb 7 at 10am" | Know if claimed | Exact in share_records.encrypted_blob, boolean `claimed` flag in plaintext |
| videos.created_at | "Uploaded Feb 5" | Ordering/cleanup | Exact in encrypted metadata, bucketed in plaintext (if needed) |

**Example - shares table:**

```sql
-- Plaintext (server sees):
CREATE TABLE shares (
    token TEXT PRIMARY KEY,
    library_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,      -- Bucketed: "2026-03-15"
    claimed INTEGER DEFAULT 0,      -- Boolean only
    revoked INTEGER DEFAULT 0       -- Boolean only
    -- NO created_at, NO claimed_at
);
```

```javascript
// Inside share_records.encrypted_blob (only user sees):
{
    shares: [{
        token: "abc123",
        created_at: "2026-02-05T14:34:22Z",   // Exact
        claimed_at: "2026-02-07T10:00:15Z",   // Exact
        recipient_email: "alice@example.com",
        revocation_key: "base64..."
    }]
}
```

---

### Pattern D: Neither Needs (Remove)

Administrative convenience only - remove entirely or convert to boolean.

| Field | Current Purpose | Action |
|-------|-----------------|--------|
| users.updated_at | Profile change time | Remove |
| videos.completed_at | Upload finish time | Remove |
| chunks.uploaded_at | Chunk timing | Remove |
| inboxes.last_checked_at | Polling activity | Remove |
| inboxes.revoked_at | When revoked | → `revoked INTEGER` (boolean) |
| share_tokens.revoked_at | When revoked | → `revoked INTEGER` (boolean) |
| refresh_tokens.revoked_at | When logged out | → `revoked INTEGER` (boolean) |
| recovery_tokens.used_at | When used | → `used INTEGER` (boolean) |
| contact_backups.updated_at | Sync timing | Remove |
| share_records.updated_at | Sync timing | Remove |
| account_manifests.updated_at | Sync timing | Remove |

---

## Migration Plan

### Phase 1: New Tables (Build Right)

New tables (shares, share_records) use correct patterns from start:
- No created_at in plaintext
- Only bucketed expires_at
- Boolean flags for state

### Phase 2: Existing Tables (Incremental)

Migrate existing tables incrementally:

**Priority 1 (High correlation risk):**
- videos.created_at → bucket or remove
- video_inbox.created_at → bucket or remove
- inbox_downloads.fetched_at → bucket or remove

**Priority 2 (Medium risk):**
- inboxes.created_at → bucket
- refresh_tokens.created_at → bucket
- Remove all `*_at` fields that should be booleans

**Priority 3 (Low risk):**
- users.created_at → bucket (low sensitivity)
- contact_backups timestamps → remove

---

## Client Changes

### Android

1. Store exact timestamps in encrypted blobs before upload
2. Use bucketed timestamps when calling server APIs
3. Display timestamps from local encrypted storage, not server response

### Web Viewer

1. Same pattern - exact timestamps in encrypted storage
2. For display, decrypt and show exact times
3. Server responses contain only bucketed/boolean values

---

## Verification

After implementation, audit all tables:

```sql
-- Should return no results (no exact timestamps in these tables)
SELECT * FROM shares WHERE created_at IS NOT NULL;
SELECT * FROM shares WHERE claimed_at IS NOT NULL;

-- Should return only bucketed values
SELECT DISTINCT expires_at FROM shares;
-- Expected: values like "2026-03-01", "2026-03-15", "2026-04-01"
```

---

## Privacy Improvement Summary

| Attack | Before | After |
|--------|--------|-------|
| Correlate share to user via timestamp | Exact match possible | 2-week uncertainty window |
| Determine user activity patterns | last_checked_at reveals polling | No activity timestamps stored |
| Correlate video upload to event | Exact created_at | Bucketed or encrypted only |

---

## References

- [Privacy-Preserving Sharing Review](./privacy-sharing-review.html) - parent design doc
- [Architecture Spec](./architecture-overview.md) - security architecture and legal request workflow

---

## Document History

- 2026-02-07: Initial draft from privacy review session
