# Account Deletion Endpoint

**Endpoint:** `DELETE /auth/account`
**Status:** ✅ Implemented
**GDPR Compliance:** Article 17 - Right to Erasure
**CCPA Compliance:** Section 1798.105 - Consumer Right to Deletion

## Overview

The account deletion endpoint allows users to permanently delete their account and all associated data from the Witness platform. This is a critical requirement for GDPR and CCPA compliance.

## Security Requirements

1. **Authentication Required**: User must have a valid access token
2. **Password Confirmation Required**: User must provide their current password to confirm deletion
3. **Irreversible**: Once executed, the deletion cannot be undone

## Request Format

```http
DELETE /auth/account
Authorization: Bearer <access_token>
Content-Type: application/json

{
  "password": "user_password_here"
}
```

## Response Format

### Success (200 OK)

```json
{
  "success": true,
  "message": "Account and all associated data have been permanently deleted"
}
```

### Error Responses

#### Missing Password (400 Bad Request)

```json
{
  "error": "Password confirmation is required"
}
```

#### Invalid Password (401 Unauthorized)

```json
{
  "error": "Incorrect password"
}
```

#### Missing/Invalid Token (401 Unauthorized)

```json
{
  "error": "Unauthorized"
}
```

#### User Not Found (404 Not Found)

```json
{
  "error": "User not found"
}
```

## Data Deletion Scope

When an account is deleted, the following data is permanently removed:

### Database Tables (D1)

All data is deleted through a combination of explicit deletion and foreign key cascades:

1. **users** - User account record (explicit deletion)
   - Email address
   - Password hash
   - Encryption keys
   - Recovery key hash
   - All metadata

2. **videos** - All video metadata (CASCADE from users)
   - Video IDs
   - Recording metadata
   - Status information
   - Timestamps

3. **chunks** - All chunk metadata (CASCADE from videos)
   - Chunk indices
   - Blob keys
   - Size information
   - Upload timestamps

4. **refresh_tokens** - All session tokens (CASCADE from users)
   - Active sessions
   - Revoked tokens
   - Token families

5. **recovery_tokens** - All password reset tokens (CASCADE from users)
   - Active reset tokens
   - Used reset tokens

6. **contact_backups** - Encrypted contact list (CASCADE from users)
   - Encrypted contact data
   - Backup metadata

7. **video_inbox** - All video sharing records (CASCADE from videos)
   - Shares to inboxes
   - Wrapped encryption keys

8. **inbox_downloads** - Download tracking (CASCADE from videos)
   - Download timestamps
   - Access records

### Object Storage (R2)

All video chunks are explicitly deleted from the R2 bucket:

- **Encrypted video chunks**: All `.enc` files for all user videos
- Deletion happens in parallel for performance
- Format: `{videoId}/chunk_{index}.enc`

## Implementation Details

### Deletion Flow

```
1. Authenticate user (authMiddleware)
2. Verify password
3. Query all user videos
4. For each video:
   a. Query all chunks
   b. Delete chunks from R2 (parallel)
5. Delete user record from database
6. CASCADE deletes handle all related tables
7. Return success confirmation
```

### SQL Foreign Key Cascades

The schema is designed with cascading foreign keys to ensure data integrity:

```sql
-- Users table has cascading relationships
CREATE TABLE videos (
  ...
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE chunks (
  ...
  FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
);

CREATE TABLE refresh_tokens (
  ...
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE recovery_tokens (
  ...
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE contact_backups (
  ...
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE video_inbox (
  ...
  FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
);
```

### R2 Deletion Strategy

R2 blobs must be deleted explicitly (no automatic cascade):

```typescript
// Get all videos for user
const videos = await db.query('SELECT id FROM videos WHERE user_id = ?', [userId]);

// For each video, delete all chunks from R2
for (const video of videos) {
  const chunks = await db.query('SELECT blob_key FROM chunks WHERE video_id = ?', [video.id]);

  // Delete in parallel for performance
  await Promise.all(
    chunks.map(chunk => r2Bucket.delete(chunk.blob_key))
  );
}
```

## GDPR Compliance

### Article 17 - Right to Erasure

This endpoint satisfies GDPR Article 17 requirements:

✅ **User can request deletion**: Via authenticated API endpoint
✅ **Verification of identity**: Password confirmation required
✅ **Complete data erasure**: All personal data deleted
✅ **Confirmation provided**: Success message returned
✅ **No undue delay**: Deletion is immediate and permanent

### Data Deleted

All personal data categories are deleted:

- Identity data (email, user ID)
- Authentication data (password hash, tokens)
- Content data (videos, chunks)
- Technical data (encryption keys, metadata)
- Usage data (download records, session history)

## CCPA Compliance

### Section 1798.105 - Right to Deletion

This endpoint satisfies CCPA deletion requirements:

✅ **Consumer can request deletion**: Via authenticated API
✅ **Verification of consumer**: Password confirmation
✅ **Deletion of personal information**: All PI categories deleted
✅ **Confirmation**: Success response provided

### Personal Information Deleted

- Identifiers (email, user ID)
- Commercial information (usage records)
- Internet activity (session tokens, access logs)
- Any other personal information

## Testing

### Unit Tests

Located in: `src/routes/__tests__/auth-account-deletion.test.ts`

Test coverage includes:
- Password verification requirements
- Authentication requirements
- Successful deletion flow
- Cascade deletion behavior
- R2 blob cleanup
- Error cases (missing password, wrong password, missing auth)
- GDPR/CCPA compliance validation

### Manual Testing Checklist

- [ ] Delete account with correct password succeeds
- [ ] Delete account with wrong password fails (401)
- [ ] Delete account without password fails (400)
- [ ] Delete account without auth token fails (401)
- [ ] All videos are deleted from database
- [ ] All chunks are deleted from R2
- [ ] All sessions are invalidated
- [ ] User cannot log in after deletion
- [ ] Deleted user ID cannot be reused (or can be - verify expected behavior)

## Error Handling

### R2 Deletion Failures

If R2 deletion fails for some chunks, the user record is still deleted. This is intentional:

- User has requested deletion and verified with password
- Database records are authoritative
- R2 chunks without database records are orphaned and can be cleaned up separately
- Refusing deletion due to R2 errors would prevent GDPR compliance

### Concurrent Deletion

If the same user tries to delete their account twice simultaneously:

- First request will succeed
- Second request will fail with 404 (user not found)
- This is safe and expected behavior

## Performance Considerations

### Parallel R2 Deletion

Chunks are deleted in parallel using `Promise.all()` for performance:

```typescript
await Promise.all(
  chunks.map(chunk => r2Bucket.delete(chunk.blob_key))
);
```

For a user with:
- 10 videos
- 100 chunks per video
- Total: 1000 chunks

Sequential deletion would take: ~1000 × 50ms = 50 seconds
Parallel deletion takes: ~1 batch × 50ms = <1 second

### Database Cascades

Foreign key cascades are handled efficiently by SQLite/D1:

- Single `DELETE FROM users` statement
- Database engine handles cascades
- Transactional - either all delete or none
- No N+1 query issues

## Future Enhancements

### Potential Improvements

1. **Soft Delete with Grace Period**
   - Add `deleted_at` timestamp to users table
   - Allow 30-day grace period before permanent deletion
   - Requires periodic cleanup job

2. **Email Confirmation**
   - Send confirmation email before deletion
   - Require email link click + password
   - Additional security layer

3. **Export Before Delete**
   - Offer data export before deletion
   - GDPR Article 20 - Right to Data Portability
   - Download all videos and metadata

4. **Audit Logging**
   - Log deletion requests for compliance
   - Store: timestamp, IP address, user ID (hashed)
   - Retention: 90 days for legal compliance

5. **Batch Deletion Optimization**
   - For users with thousands of videos
   - Implement background job for R2 cleanup
   - Immediate database deletion, async R2 cleanup

## References

- **GDPR Article 17**: Right to Erasure ("Right to be Forgotten")
- **CCPA Section 1798.105**: Consumer's Right to Deletion
- **Schema**: `backend/schema.sql`
- **Implementation**: `backend/src/routes/auth.ts`
- **Tests**: `backend/src/routes/__tests__/auth-account-deletion.test.ts`
