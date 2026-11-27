# Deprecated Social Graph Tables - Quick Reference

## Overview
This document provides quick lookup for deprecated table references in the codebase.

---

## Deprecated Tables

### 1. `invites` Table
- **Purpose:** Store pending contact invitations
- **Status:** ✓ NOT USED - Safe to drop
- **Code References:** None found
- **Migration:** 005_remove_deprecated_social_graph.sql

### 2. `contacts` Table
- **Purpose:** Store contact relationships
- **Status:** ⚠ IN USE - Cannot drop until code updated
- **Code References:** 1
  - File: `C:\Users\the team\ClaudeProjects\witness-project\witness-validation\backend\src\index.ts`
  - Lines: 410-414
  - Endpoint: `POST /videos/:videoId/share`
  - Query: `SELECT 1 FROM contacts WHERE user_id = ? AND contact_user_id = ?`
- **Migration:** 005_remove_deprecated_social_graph.sql

### 3. `shares` Table
- **Purpose:** Store wrapped encryption keys for video shares to contacts
- **Status:** ⚠ IN USE - Cannot drop until code updated
- **Code References:** 4

  **Reference 1:**
  - File: `C:\Users\the team\ClaudeProjects\witness-project\witness-validation\backend\src\index.ts`
  - Lines: 284
  - Endpoint: `GET /videos/:videoId`
  - Query: `SELECT 1 FROM shares s WHERE s.video_id = v.id AND s.contact_user_id = ?`
  - Purpose: Check if user has access to video via legacy share

  **Reference 2:**
  - File: `C:\Users\the team\ClaudeProjects\witness-project\witness-validation\backend\src\index.ts`
  - Lines: 344
  - Endpoint: `GET /videos/:videoId/chunks/:chunkIndex`
  - Query: `SELECT 1 FROM shares s WHERE s.video_id = v.id AND s.contact_user_id = ?`
  - Purpose: Check access for chunk download via legacy share

  **Reference 3:**
  - File: `C:\Users\the team\ClaudeProjects\witness-project\witness-validation\backend\src\index.ts`
  - Lines: 426-432
  - Endpoint: `POST /videos/:videoId/share` (DEPRECATED)
  - Operation: `INSERT INTO shares (id, video_id, contact_user_id, wrapped_key, created_at) VALUES (...)`
  - Purpose: Create legacy share entry

  **Reference 4:**
  - File: `C:\Users\the team\ClaudeProjects\witness-project\witness-validation\backend\src\index.ts`
  - Lines: 536-539
  - Endpoint: `GET /shared`
  - Query: `SELECT ... FROM shares s JOIN videos v ... WHERE s.contact_user_id = ?`
  - Purpose: List videos shared with current user via legacy shares

- **Migration:** 005_remove_deprecated_social_graph.sql

---

## Files to Update

### Primary Changes Needed
**File:** `C:\Users\the team\ClaudeProjects\witness-project\witness-validation\backend\src\index.ts`

**Changes:**
1. **Lines 379-435:** Remove or deprecate `POST /videos/:videoId/share` endpoint
2. **Line 284:** Remove `OR EXISTS (SELECT 1 FROM shares ...)` clause
3. **Line 344:** Remove `OR EXISTS (SELECT 1 FROM shares ...)` clause
4. **Lines 523-554:** Remove or refactor `GET /shared` endpoint

---

## Migration Files

### Created
**File:** `C:\Users\the team\ClaudeProjects\witness-project\witness-validation\backend\migrations\005_remove_deprecated_social_graph.sql`

**Contents:**
```sql
DROP TABLE IF EXISTS shares;
DROP TABLE IF EXISTS contacts;
DROP TABLE IF EXISTS invites;
```

### Updated
**File:** `C:\Users\the team\ClaudeProjects\witness-project\witness-validation\backend\schema.sql`

**Changes:**
- Version: 2.0.0 → 2.1.0
- Replaced deprecated tables section with reference to migration 005

---

## Documentation Files

**Analysis & Planning:**
- `C:\Users\the team\ClaudeProjects\witness-project\DEPRECATED_TABLES_CLEANUP_REPORT.md`
  - Comprehensive analysis
  - Privacy design rationale
  - 3-phase migration strategy

**Implementation Guide:**
- `C:\Users\the team\ClaudeProjects\witness-project\witness-validation\backend\DEPRECATED_TABLES_CLEANUP_CHECKLIST.md`
  - Code change checklist
  - Line-by-line before/after code
  - Testing procedures

**Summary:**
- `C:\Users\the team\ClaudeProjects\witness-project\TASK_63_COMPLETION_SUMMARY.txt`
  - Executive summary
  - Quick overview of all changes
  - Deployment roadmap

**Quick Reference:**
- `C:\Users\the team\ClaudeProjects\witness-project\DEPRECATED_TABLES_REFERENCE.md` (this file)
  - Quick lookup of all references

---

## New System (Replacement)

### Replacement Endpoints
**File:** `C:\Users\the team\ClaudeProjects\witness-project\witness-validation\backend\src\routes\inbox.ts`

**Endpoints:**
- `POST /inboxes` - Create/register new inbox
- `GET /inboxes/:inbox_id/videos` - List videos for inbox
- `POST /videos/:videoId/share-inboxes` - Share video with anonymous inboxes
- `DELETE /inboxes/:inbox_id` - Revoke inbox

### New Tables
**File:** `C:\Users\the team\ClaudeProjects\witness-project\witness-validation\backend\schema.sql`

**Tables:**
- `inboxes` - Anonymous inbox storage
- `video_inbox` - Video-to-inbox mapping
- `inbox_downloads` - Download tracking

---

## Deployment Sequence

1. **Review:** Read `DEPRECATED_TABLES_CLEANUP_CHECKLIST.md`
2. **Code:** Update `backend/src/index.ts` per checklist
3. **Test:** Run test suite
4. **Review:** Code review & approval
5. **Stage:** Deploy code to staging
6. **Verify:** Test all endpoints in staging
7. **Migrate:** Run migration 005 in staging
8. **Production:** Deploy code to production
9. **Migrate:** Run migration 005 in production
10. **Monitor:** Watch logs for 24 hours

---

## Schema Dependency Graph

### Before Cleanup
```
invites
    ├── references: users.id (user_id)
    └── referenced by: contacts.invite_id

contacts
    ├── references: users.id (user_id, contact_user_id)
    ├── references: invites.id (invite_id)
    └── referenced by: shares via (contact_user_id)

shares
    ├── references: videos.id (video_id)
    ├── references: users.id (contact_user_id)
    └── no reverse references
```

### After Cleanup
```
inboxes
    ├── references: none
    └── referenced by: video_inbox, inbox_downloads

video_inbox
    ├── references: videos.id (video_id)
    ├── references: inboxes.id (inbox_id)
    └── no reverse references

inbox_downloads
    ├── references: inboxes.id (inbox_id)
    ├── references: videos.id (video_id)
    └── no reverse references
```

---

## Privacy Impact

### Problem with Deprecated Tables
- Server stores who shared with whom
- Contact names and relationships tracked
- Subpoena reveals complete social graph

### Solution with Anonymous Inbox System
- Inboxes created with random UUIDs
- No server knowledge of inbox ownership
- Server cannot reveal contact identities
- Social graph exists only on user device

### Compliance Benefits
- GDPR data minimization
- CCPA user privacy control
- Subpoena resistance
- Threat model improvement

---

## Rollback Plan

If issues occur after deployment:

1. **Before Migration 005 Runs:**
   - Revert code changes to index.ts
   - Keep using legacy endpoints

2. **After Migration 005 Runs (Cannot Rollback):**
   - Restore database from backup
   - Revert code changes
   - Re-apply schema migration

**Recommendation:** Take full database backup before applying migration 005.

---

## Verification Commands

```bash
# Check for remaining references to deprecated tables
grep -r "FROM invites\|FROM contacts\|FROM shares" \
    C:\Users\the team\ClaudeProjects\witness-project\witness-validation\backend\src\

# Check for INSERT/UPDATE/DELETE on deprecated tables
grep -r "INSERT INTO invites\|INSERT INTO contacts\|INSERT INTO shares" \
    C:\Users\the team\ClaudeProjects\witness-project\witness-validation\backend\src\

grep -r "UPDATE invites\|UPDATE contacts\|UPDATE shares" \
    C:\Users\the team\ClaudeProjects\witness-project\witness-validation\backend\src\

grep -r "DELETE FROM invites\|DELETE FROM contacts\|DELETE FROM shares" \
    C:\Users\the team\ClaudeProjects\witness-project\witness-validation\backend\src\

# Verify database structure after migration
sqlite3 witness.db ".tables"  # Should NOT show invites, contacts, shares
sqlite3 witness.db ".schema"  # Verify inboxes, video_inbox exist
```

---

## Contact & Questions

**Analysis By:** Claude Code Agent (Task #63)
**Date Completed:** 2026-02-02
**Status:** Ready for implementation
**Next Owner:** Developer assigned to code refactoring

For questions:
- Review `DEPRECATED_TABLES_CLEANUP_REPORT.md` for detailed analysis
- Review `DEPRECATED_TABLES_CLEANUP_CHECKLIST.md` for step-by-step code changes
- Check `TASK_63_COMPLETION_SUMMARY.txt` for quick overview
