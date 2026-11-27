# Deprecated Social Graph Tables - Cleanup Report

**Date:** 2026-02-02
**Task:** Task #63 - Remove deprecated social graph tables from schema
**Status:** MIGRATION CREATED - CODE CHANGES REQUIRED BEFORE DEPLOYMENT

---

## Executive Summary

The database schema contained three deprecated tables from an earlier "social graph" design:
- **invites** - Pending contact invitations
- **contacts** - Contact relationships (user_id -> contact_user_id)
- **shares** - Video shares to contact user IDs

**Finding:** These tables are **STILL IN ACTIVE USE** in the backend code and cannot be safely dropped until the application code is refactored.

A migration file has been created to remove these tables when the code is ready, but deployment is blocked until application code is updated.

---

## Background: Privacy Design Evolution

### Old Design (Tables Being Removed)
```
User creates invite → Contact accepts → Creates contact relationship → Shares videos directly to contact user ID
Result: Server knows "Alice shared with Bob, Carol"
Risk: Under subpoena, full social graph is exposed
```

### New Design (Anonymous Inbox System)
```
User generates random inbox_id locally → Shares via inbox mechanism → Videos linked to anonymous inbox
Result: Server only knows "Videos shared to inbox X, Y, Z"
Risk Mitigation: Cannot reveal contact identities even under subpoena
```

**Design Decisions:** DECISION-LOG.md entries D12, D24-D28

---

## Tables Identified for Removal

### 1. `invites` Table
**Purpose:** Store pending contact invitations

**Schema:**
```sql
CREATE TABLE invites (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,              -- Creator of invite
    invite_code TEXT UNIQUE NOT NULL,   -- Short code for URL
    name TEXT NOT NULL,                 -- Contact display name
    status TEXT NOT NULL,               -- 'pending', 'accepted', 'expired', 'cancelled'
    expires_at INTEGER NOT NULL,
    accepted_by_user_id TEXT,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (accepted_by_user_id) REFERENCES users(id)
);
```

**Indices to Drop:**
- `idx_invites_invite_code`
- `idx_invites_user_id`

**Current Usage in Code:** ❌ NOT FOUND in backend code

---

### 2. `contacts` Table
**Purpose:** Store contact relationships created when invites are accepted

**Schema:**
```sql
CREATE TABLE contacts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,              -- Who added the contact
    contact_user_id TEXT NOT NULL,      -- The contact's user ID
    name TEXT NOT NULL,                 -- Display name
    invite_id TEXT,                     -- Which invite created this
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (contact_user_id) REFERENCES users(id),
    FOREIGN KEY (invite_id) REFERENCES invites(id),
    UNIQUE(user_id, contact_user_id)
);
```

**Indices to Drop:**
- `idx_contacts_user_id`
- `idx_contacts_contact_user_id`

**Current Usage in Code:** ⚠️ **STILL IN USE**
```
File: backend/src/index.ts
Lines: 410-414
SELECT 1 FROM contacts
WHERE user_id = ? AND contact_user_id = ?
```

**Purpose:** Validating that a contact relationship exists before allowing a share

---

### 3. `shares` Table
**Purpose:** Store wrapped encryption keys for contact-to-user shares

**Schema:**
```sql
CREATE TABLE shares (
    id TEXT PRIMARY KEY,
    video_id TEXT NOT NULL,
    contact_user_id TEXT NOT NULL,      -- Who can access
    wrapped_key TEXT NOT NULL,          -- Wrapped with contact's public key
    created_at INTEGER NOT NULL,
    FOREIGN KEY (video_id) REFERENCES videos(id),
    FOREIGN KEY (contact_user_id) REFERENCES users(id),
    UNIQUE(video_id, contact_user_id)
);
```

**Indices to Drop:**
- `idx_shares_contact_user_id`
- `idx_shares_video_id`

**Current Usage in Code:** ⚠️ **STILL IN USE**

**Locations:**
1. **Line 284** (GET /videos/:videoId)
   ```typescript
   OR EXISTS (SELECT 1 FROM shares s WHERE s.video_id = v.id AND s.contact_user_id = ?)
   ```
   Purpose: Check if user has access to video via legacy shares

2. **Line 344** (GET /videos/:videoId/chunks/:chunkIndex)
   ```typescript
   OR EXISTS (SELECT 1 FROM shares s WHERE s.video_id = v.id AND s.contact_user_id = ?)
   ```
   Purpose: Check access for legacy shares during chunk download

3. **Lines 426-432** (POST /videos/:videoId/share)
   ```typescript
   INSERT INTO shares (id, video_id, contact_user_id, wrapped_key, created_at)
   VALUES (?, ?, ?, ?, ?)
   ```
   Purpose: Create legacy share (deprecated endpoint)

4. **Lines 536-539** (GET /shared)
   ```typescript
   FROM shares s
   JOIN videos v ON s.video_id = v.id
   WHERE s.contact_user_id = ?
   ```
   Purpose: List videos shared with current user via legacy shares

---

## Code Changes Required

### Current Deprecated Endpoints/Logic

**1. POST /videos/:videoId/share** (Line 379-435)
- **Status:** Marked as DEPRECATED in code comment
- **Current Behavior:** Creates entries in `shares` table with wrapped key
- **Must Replace With:** New `/videos/:videoId/share-inboxes` endpoint (already implemented!)
- **Action Required:**
  - Remove entire endpoint OR
  - Convert to error response directing clients to use new endpoint

**2. GET /videos/:videoId** (Lines 277-325)
- **Current Logic:** Checks both owner AND `shares` table
- **Must Update:** Remove `shares` table check, keep only owner check
- **Note:** Anonymous inbox shares are handled separately via `video_inbox` table

**3. GET /videos/:videoId/chunks/:chunkIndex** (Lines 328-376)
- **Current Logic:** Checks owner AND `shares` table for access
- **Must Update:** Remove `shares` table check
- **Impact:** Legacy share recipients will lose access until they migrate to inbox system

**4. GET /shared** (Lines 523-554)
- **Current Purpose:** List videos shared with user via legacy `shares` table
- **Must Refactor:** Query `video_inbox` table instead
- **Query Should Be:**
  ```sql
  SELECT v.id, v.status, v.total_chunks, v.created_at, v.completed_at
  FROM videos v
  JOIN video_inbox vi ON v.id = vi.video_id
  WHERE vi.inbox_id IN (
    SELECT inbox_id FROM inbox_push_tokens WHERE push_token = ?
    -- Or get inbox_ids from app context
  )
  ORDER BY vi.created_at DESC
  ```

---

## Migration Strategy

### Phase 1: Code Migration (Before running migration 005)
1. **Update GET /videos/:videoId** - Remove shares table check
2. **Update GET /videos/:videoId/chunks/:chunkIndex** - Remove shares table check
3. **Refactor GET /shared** - Query video_inbox instead of shares
4. **Deprecate POST /videos/:videoId/share** - Add warning header or return 410 Gone
5. **Remove contacts validation** from POST /videos/:videoId/share endpoint

### Phase 2: Data Migration (If needed)
- Check if any legacy `shares` data exists in production
- If found, migrate to anonymous inbox system OR archive to backup table
- Document any users still relying on legacy shares

### Phase 3: Schema Cleanup (Safe after Phase 1 & 2)
- Run migration 005_remove_deprecated_social_graph.sql
- Verify application works without deprecated tables
- Update schema documentation

---

## Files Modified

### Created
- ✅ `migrations/005_remove_deprecated_social_graph.sql` - DROP statements for deprecated tables

### Updated
- ✅ `schema.sql` - Version bumped to 2.1.0, deprecated section updated with reference to migration

### NOT Yet Updated (Blocking Deployment)
- ⚠️ `src/index.ts` - Still uses `shares` and `contacts` tables

---

## Verification Steps

### Current Status Check
```bash
# Check for references to deprecated tables in code
grep -r "FROM invites\|FROM contacts\|FROM shares" backend/src/
grep -r "INSERT INTO invites\|INSERT INTO contacts\|INSERT INTO shares" backend/src/

# Expected: Only references to `shares` table found (4 locations in index.ts)
# Expected: NO references to `invites` or `contacts` in code
```

### Pre-Migration Checklist
- [ ] All references to `contacts` table removed from code
- [ ] All references to `invites` table removed from code
- [ ] All references to `shares` table refactored to use `video_inbox`
- [ ] POST /videos/:videoId/share endpoint removed or deprecated
- [ ] GET /shared endpoint refactored to use video_inbox
- [ ] All tests updated to use new anonymous inbox mechanism
- [ ] Data backup taken (if production)
- [ ] Code review complete

### Post-Migration Verification
- [ ] Run migration 005 successfully
- [ ] Verify no table references in application
- [ ] Test all video sharing features with new inbox system
- [ ] Check database integrity (foreign keys, cascades)

---

## Privacy Impact

**Before:** Social graph exposed to subpoena
- "Alice shared with Bob, Carol, Dave"
- Contact names stored on server
- Contact relationships centralized

**After:** Social graph protected by privacy design
- Cannot identify contact recipients (anonymous inbox IDs)
- No contact names on server
- Relationships exist only on user's device

**Compliance:** Supports privacy requirements for:
- GDPR (data minimization)
- CCPA (user control over data)
- Subpoena resistance (cannot reveal social graph)

---

## Testing Recommendations

1. **Integration Tests**
   - Test new inbox-based sharing with actual video uploads
   - Verify legacy share endpoints return 410 or proper deprecation notice
   - Test inbox revocation (soft delete) works correctly

2. **Migration Tests**
   - Run migration 005 on test database
   - Verify tables are dropped
   - Verify foreign key constraints updated (video_inbox, inbox_downloads)
   - Check no orphaned records

3. **Backwards Compatibility**
   - Document migration timeline for clients using legacy endpoints
   - Provide grace period with deprecation warnings
   - Provide clear migration path to new inbox system

---

## References

- **Schema:** `backend/schema.sql`
- **Migration:** `backend/migrations/005_remove_deprecated_social_graph.sql`
- **Code:** `backend/src/index.ts` (lines 284, 344, 379-435, 523-554)
- **New Design:** `backend/src/routes/inbox.ts` (anonymous inbox system)
- **Architecture Spec:** `tribune-technical-spec.md`
- **Decision Log:** `DECISION-LOG.md` entries D12, D24-D28

---

## Conclusion

The deprecated social graph tables have been identified and a migration has been prepared. However, **the application code still actively uses these tables**, particularly:
- The `shares` table for legacy video sharing
- The `contacts` table for validating contact relationships

**Deployment of migration 005 must be preceded by:**
1. Refactoring backend code to use anonymous inbox system exclusively
2. Deprecating/removing legacy share endpoints
3. Data migration/backup if production data exists

**Timeline Recommendation:**
- Week 1: Refactor backend code (Phase 1)
- Week 2: Test thoroughly with new system
- Week 3: Data migration in staging (Phase 2)
- Week 4: Deploy to production with migration 005 (Phase 3)
