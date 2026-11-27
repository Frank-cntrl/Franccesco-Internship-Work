# Task #9: Account Recovery Flow Audit

**Status**: INCOMPLETE - Recovery mechanisms NOT implemented
**Date**: 2026-02-02
**Audit Type**: System verification and gap analysis

---

## Executive Summary

The Witness app currently has **no account recovery mechanism** for users who forget their password or lose access to their encryption keys. This is a critical gap that could result in permanent data loss for users.

**Current State**:
- ✅ Password-derived master key system (Argon2id) is implemented
- ✅ X25519 key generation and wrapping is implemented
- ✅ Server stores encrypted private keys and master key salt
- ❌ **NO recovery key generation or backup mechanism**
- ❌ **NO password reset flow**
- ❌ **NO recovery key import/restore functionality**
- ❌ **NO backup mechanism (Google Drive, manual export, or otherwise)**

**Risk**: If a user forgets their password or reinstalls the app, they lose access to all encrypted video keys. Videos stored in the cloud become permanently unreadable.

---

## Requirement Verification

### 1. Recovery Key Generation Mechanism

**Status**: ❌ NOT IMPLEMENTED

**What we checked**:
- `KeyManager.kt` - generates video keys and signing keys, but no recovery key generation
- `MasterKeyManager.kt` - derives master key from password but provides no export capability
- `UserKeyManager.kt` - generates X25519 keypairs, no recovery mechanism
- `SecureKeyStorage.kt` - stores encrypted keys, but doesn't generate recovery artifacts

**Missing**:
- Recovery key derivation function (could use Argon2id like master key)
- Recovery key versioning and format
- Integration point for generating recovery artifacts after key generation

**Code Location**: Would need new class like `RecoveryManager.kt`

---

### 2. Recovery Key Backup Capability

**Status**: ❌ NOT IMPLEMENTED

**What we checked**:
- `LocalBackupManager.kt` - handles local chunk storage only, NOT recovery keys
- No Google Drive integration code
- No file export mechanisms
- No manual backup UI flows

**Existing Research**:
The codebase contains **excellent research** on recovery options in:
- `/docs/architecture/key-recovery-research.md` (comprehensive 576-line analysis)
- `/research/key-recovery-comparison.md` (detailed competitive analysis)

**Recommendations from Research**:
- **Primary (Android)**: Google Drive auto-backup with password-encrypted key bundle
- **Secondary**: Manual export via file sharing
- **Fallback**: Trusted contacts (future integration with existing trusted contacts system)

**Missing Implementation**:
- `recovery/DriveBackupProvider.kt` - Google Drive API integration
- `recovery/FileExportProvider.kt` - encrypted file export
- `recovery/KeyBundle.kt` - serialization format for backup
- UI flows in settings for backup configuration

---

### 3. Recovery Flow (Restore Access)

**Status**: ❌ NOT IMPLEMENTED

**What we checked**:
- `LoginActivity.kt` - only handles email/password login
- No "Forgot Password" link or recovery flow
- No recovery key import UI
- No password reset endpoint in backend auth

**Existing Architecture**:
- Auth system uses JWT with refresh tokens (described in `/docs/architecture/auth-system.md`)
- Master key salt is stored on server (`users.master_key_salt`)
- Encrypted private key is stored on server (`users.encrypted_private_key`)
- But there's NO way to recover if user forgets password

**Missing Backend Endpoints**:
- `POST /auth/password-reset/start` - initiate recovery flow
- `POST /auth/password-reset/verify` - verify recovery code
- `POST /auth/password-reset/complete` - set new password

**Missing Mobile Flows**:
- "Forgot password?" recovery flow
- Recovery key entry screen
- New password setup screen
- Key re-wrapping after password change

---

### 4. Recovery Key Protection

**Status**: ⚠️ PARTIALLY ADDRESSED (theory, not practice)

**What we checked**:
- `MasterKeyManager.kt` - uses AES-256-GCM for key wrapping ✅
- Key wrapping code is secure and properly implements NIST 800-38D ✅
- Recovery keys would be stored encrypted with Argon2id-derived key ✅

**Security Design** (from research docs):
- Recovery password separate from account password
- Argon2id with 19MB memory, 3 iterations (mobile-safe)
- AES-256-GCM for encryption (same as master key wrapping)
- No plaintext keys stored anywhere

**Gap**:
- Theory exists in research documents, but actual implementation is zero

---

## Current Key Architecture (What IS Implemented)

### Password → Master Key Derivation ✅

```
User Password
    ↓
[Argon2id: m=19456KB, t=3, p=1]
    ↓
Master Key (32 bytes, in-memory only)
    ↓
Wraps X25519 Private Key (AES-256-GCM)
    ↓
Stored on server as encrypted_private_key
```

**Files**:
- `/witness-validation/app/src/main/java/com/witness/validation/crypto/MasterKeyManager.kt` - derives master key
- `/witness-validation/app/src/main/java/com/witness/validation/auth/SignupActivity.kt` - integration in signup flow
- `/witness-validation/app/src/main/java/com/witness/validation/auth/LoginActivity.kt` - attempts to load master key

### What's Missing in This Flow

```
Master Key (derived fresh on login)
    ↓
[MISSING: Export encrypted backup]
    ↓
[MISSING: Store in Drive or export to file]
    ↓
[MISSING: Recovery on new device]
    ↓
[MISSING: Import recovery key]
    ↓
[MISSING: Restore video keys]
```

---

## Backend Status

### Database Schema (schema.sql)

Currently stores these recovery-related fields:

```sql
CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,           -- ✅ Stored
    master_key_salt TEXT,                  -- ✅ Stored (for key derivation)
    public_key TEXT,                       -- ✅ X25519 public key
    encrypted_private_key TEXT,            -- ✅ X25519 private key (wrapped)
    ...
);
```

**Assessment**: The backend has the pieces (salt, encrypted key) but no recovery mechanism uses them.

### Missing Backend Features

1. **Password reset flow**
   - No reset token generation
   - No token validation
   - No password update mechanism
   - No key re-wrapping with new password

2. **Recovery key storage**
   - No table for recovery key backups
   - No column to track backup status
   - No recovery code validation

3. **Recovery endpoints**
   - No `/auth/password-reset/initiate`
   - No `/auth/password-reset/verify`
   - No `/auth/password-reset/complete`

---

## Related Task Status

### Task #29: Recovery Key Backup
**Status**: BLOCKED by content filter (per task notes)
**Note**: This task was intended to implement backup key generation but was blocked

### Task #32: Password-Derived Master Key
**Status**: ✅ COMPLETED
**Evidence**:
- `MasterKeyManager.kt` fully implements Argon2id password derivation
- `SignupActivity` generates salt and derives master key
- `LoginActivity` can re-derive master key from password

**Gap**: Task #32 only covers key derivation, NOT recovery

---

## What Would Be Required (Minimal Implementation)

### Phase 1: Recovery Key Backup (Priority 1)

#### Mobile App
1. **RecoveryManager.kt** (new)
   - `generateRecoveryKey()` - create recovery password different from account password
   - `createKeyBundle()` - serialize all video keys + metadata
   - `encryptBundle()` - AES-256-GCM with Argon2id-derived key
   - `uploadToBackend()` - send encrypted bundle to server

2. **UI: Recovery Setup Screen** (new)
   - Show on first launch: "Protect your recordings"
   - Recovery password entry (separate from account password)
   - Confirmation + strength indicator
   - Google Sign-In button (for Drive backup)
   - Skip option with stark warning

3. **UI: Settings → Backup Status** (new)
   - Show backup status (protected / unprotected)
   - Last backup timestamp
   - Manual backup now button
   - Reconfigure backup button

#### Backend
1. **New table: `recovery_backups`**
   ```sql
   CREATE TABLE recovery_backups (
       id TEXT PRIMARY KEY,
       user_id TEXT NOT NULL,
       encrypted_bundle TEXT NOT NULL,
       salt TEXT NOT NULL,
       created_at INTEGER NOT NULL,
       updated_at INTEGER NOT NULL,
       backup_location TEXT,  -- 'server', 'google_drive', 'file'
       FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
   );
   ```

2. **Endpoints**:
   - `POST /recovery/backup` - upload encrypted key bundle
   - `GET /recovery/backup` - retrieve backup (requires password verification)
   - `POST /recovery/backup/delete` - delete backup

### Phase 2: Account Recovery (Priority 2)

#### Mobile App
1. **ForgotPasswordActivity** (new)
   - Email + recovery code entry
   - Verification via email link
   - New password setup
   - Re-wrapping of all stored keys with new master key

2. **UI Flow**:
   - LoginActivity → "Forgot password?" link
   - Email verification (6-digit code)
   - Recovery key entry (if using manual export)
   - New password setup
   - Keys automatically restored from backup
   - Auto-login after recovery

#### Backend
1. **New table: `password_reset_tokens`**
   ```sql
   CREATE TABLE password_reset_tokens (
       id TEXT PRIMARY KEY,
       user_id TEXT NOT NULL,
       token TEXT NOT NULL,
       expires_at INTEGER NOT NULL,
       used_at INTEGER,
       FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
   );
   ```

2. **Endpoints**:
   - `POST /auth/password-reset/start` - send verification email
   - `POST /auth/password-reset/verify` - validate token + recovery code
   - `POST /auth/password-reset/complete` - update password + re-wrap keys

3. **Email Service**:
   - Recovery email with 24-hour expiring link
   - Include 6-digit code for offline verification
   - Link back to recovery flow

### Phase 3: Google Drive Integration (Stretch Goal)

- Add Google Drive OAuth scope
- `DriveBackupProvider.kt` - automatic backup to Drive app folder
- Auto-refresh backup after each new recording
- Automatic restore on new device (if user signs in with same Google account)

---

## Code Location Summary

### Existing (Working)
- `MasterKeyManager.kt` - password → master key derivation ✅
- `KeyManager.kt` - video key generation ✅
- `UserKeyManager.kt` - X25519 key generation ✅
- `LocalBackupManager.kt` - local chunk storage (NOT recovery keys)

### Missing (Must Build)
- `recovery/RecoveryManager.kt` - orchestrates backup/restore
- `recovery/KeyBundle.kt` - serialization format
- `recovery/DriveBackupProvider.kt` - Google Drive integration
- `recovery/FileExportProvider.kt` - manual export
- `auth/ForgotPasswordActivity.kt` - recovery flow UI
- Backend: recovery backup endpoints
- Backend: password reset endpoints

---

## Security Considerations

### What MUST be enforced:

1. **Recovery key ≠ account password**
   - Separate password derivation
   - Protect against phishing of one compromising both

2. **Rate limiting on recovery attempts**
   - Max 5 recovery attempts per email per day
   - Exponential backoff on failed attempts
   - Email notification of failed recovery attempts

3. **Email verification required**
   - Recovery link sent to registered email
   - 24-hour expiration on reset token
   - One-time use per token

4. **No plaintext keys in transit**
   - All keys encrypted before leaving device
   - HTTPS/TLS required
   - CSP headers to prevent injection

5. **Key re-wrapping on password change**
   - When new password set, all wrapped keys re-encrypted
   - Old keys destroyed
   - Atomic operation (all-or-nothing)

---

## Testing Requirements

### Unit Tests Needed
- Recovery key derivation (Argon2id)
- Key bundle encryption/decryption
- Password reset token generation/validation
- Key re-wrapping logic

### Integration Tests Needed
- Full signup → backup → recovery flow
- Password reset on new device
- Google Drive backup/restore
- Manual export/import
- Key integrity after recovery

### Security Tests Needed
- Brute force protection on recovery password
- Rate limiting enforcement
- Token expiration validation
- No key leakage in logs

---

## Risk Assessment

### Current Risk Level: 🔴 CRITICAL

**Why**:
- Users can lose access to ALL video keys permanently
- No recovery path if password forgotten
- App reinstall = master key regenerated = old keys inaccessible
- Violates Witness's core mission (preserve evidence)

### Failure Scenarios

| Scenario | Current Outcome | Required Outcome |
|----------|-----------------|------------------|
| User forgets password | ❌ Data lost forever | ✅ Can recover with recovery code |
| User reinstalls app | ❌ Old keys inaccessible | ✅ Keys restored from backup |
| User gets new phone | ❌ Data lost forever | ✅ Can import recovery key |
| User device seized | ⚠️ Recovery key only on phone | ✅ Recovery key in cloud backup |

---

## Recommendation

### Mark as "NEEDS IMPLEMENTATION"

Do NOT mark this task complete. Recovery is not implemented.

**Next Steps**:
1. Create new task: "Implement account recovery mechanism"
2. Break into phases:
   - Phase 1: Recovery key backup mechanism
   - Phase 2: Password reset flow
   - Phase 3: Google Drive integration
3. Prioritize: This is a release blocker for production
4. Estimated effort: 4-6 weeks (40-50 story points)

### Immediate Actions

Before launch, Witness MUST have:
- ✅ Recovery key generation and backup
- ✅ Password reset flow
- ✅ Recovery key import/restore
- ✅ Documented recovery process for users
- ✅ User education on storing recovery code

Without these, the app is not production-ready.

---

## References

### Internal Documents
- `/docs/architecture/key-recovery-research.md` - 576-line analysis of recovery approaches
- `/research/key-recovery-comparison.md` - competitive analysis (Signal, WhatsApp, ProtonMail, etc.)
- `/docs/architecture/auth-system.md` - current auth architecture
- `/witness-validation/backend/schema.sql` - database schema

### Source Files Reviewed
- `MasterKeyManager.kt` - password-to-key derivation
- `KeyManager.kt` - encryption key management
- `UserKeyManager.kt` - X25519 key generation
- `SignupActivity.kt` - signup flow
- `LoginActivity.kt` - login flow
- `LocalBackupManager.kt` - local backup (not recovery)
- Backend schema and auth documentation

### OWASP & Standards
- NIST SP 800-63B: Password guidance
- OWASP: Account Recovery Best Practices
- RFC 5869: HKDF (key derivation)
- FIPS 197: AES-256-GCM

---

## Audit Conclusion

**INCOMPLETE - Critical gaps detected**

The password-derived master key system is well-implemented, but there is NO recovery mechanism to handle password loss or key recovery scenarios. This is a release-blocking gap.

**Completion Status**: 0% of recovery requirements implemented

The app needs a complete account recovery system before production launch.

---

*Audit conducted: 2026-02-02*
*Reviewed by: Claude (via audit task)*
