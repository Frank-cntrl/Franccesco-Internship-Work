# Test/Observability Audit: Recent Changes (Tasks #92-#98)

## Summary

| Metric | Value |
|--------|-------|
| **Files changed (code)** | 18 |
| **Files with tests** | 9 |
| **Files missing tests** | 9 |
| **Components with observability** | 3 |
| **Total gaps identified** | 12 |

## Tasks Covered

| Task | Description | Status |
|------|-------------|--------|
| #92 | Re-enable password requirements | Completed |
| #93 | Fix test compilation errors | Completed |
| #94 | Key recovery for password reset | Completed |
| #95 | Invite link client handler | Completed |
| #98 | Reorganize project folder structure | Completed (docs only) |

---

## By Component

### 1. Password Validation (#92, #93)

**Files:**
- `witness-validation/app/src/main/java/com/witness/validation/auth/PasswordValidator.kt`
- `witness-validation/backend/src/services/auth.ts` (validatePassword function)

**Tests:** GOOD
- Backend: Comprehensive tests in `backend/src/services/__tests__/auth.test.ts`
  - Tests for 15+ character passwords (line 381-386)
  - Tests for rejecting short passwords (line 388-394)
  - Tests for common/breached password rejection (line 402-415)
  - Tests for NIST 800-63B compliance (no complexity requirements, line 417-426)
- Android: No dedicated `PasswordValidatorTest.kt` file exists

**Observability:** PARTIAL
- Backend: Logs validation failures via `events.authLoginFailed(logger, reason)`
- Android: `Log.d/Log.w` statements present but no structured observability events

**Gaps:**
1. No dedicated unit tests for `PasswordValidator.kt` on Android
2. No metrics for password validation failures (e.g., `password.too_short`, `password.breached`)

---

### 2. Key Recovery for Password Reset (#94)

**Files:**
- `witness-validation/app/src/main/java/com/witness/validation/crypto/RecoveryKeyManager.kt` (wrapMasterKey, unwrapMasterKey)
- `witness-validation/app/src/main/java/com/witness/validation/auth/AuthService.kt` (resetPassword with recovery)
- `witness-validation/app/src/main/java/com/witness/validation/auth/AuthResponse.kt` (RecoveryResponse)
- `witness-validation/app/src/main/java/com/witness/validation/auth/SignupActivity.kt`
- `witness-validation/app/src/main/java/com/witness/validation/auth/ForgotPasswordActivity.kt`
- `witness-validation/app/src/main/java/com/witness/validation/auth/ResetPasswordActivity.kt`
- `witness-validation/backend/src/routes/auth.ts` (/recover, /reset-password endpoints)
- `witness-validation/backend/migrations/006_add_recovery_wrapped_master_key.sql`

**Tests:** PARTIAL
- `RecoveryKeyManagerTest.kt` exists with 30+ tests covering:
  - Recovery key generation and format (lines 36-108)
  - Hash determinism (lines 115-149)
  - Format validation (lines 157-219)
  - Base58 encoding/decoding (lines 237-275)
  - Display formatting and cleanup (lines 282-366)
  - Integration flow (lines 374-411)
- **MISSING:** No tests for `wrapMasterKey()` and `unwrapMasterKey()` functions
- Backend tests for recovery flow in `routes/__tests__/auth.test.ts`:
  - Recovery key hashing (lines 251-273)
  - Recovery key verification (lines 275-300)
  - Reset token generation (lines 303-339)
  - Reset token hashing (lines 322-338)

**Observability:** PARTIAL
- Backend: No specific events for recovery flow success/failure
- Android: `Log.i(TAG, "Wrapped master key with recovery key")` and similar - basic logging only

**Gaps:**
3. No unit tests for `wrapMasterKey()` and `unwrapMasterKey()` in RecoveryKeyManager
4. No integration tests for SignupActivity key material flow
5. No integration tests for ForgotPasswordActivity/ResetPasswordActivity flow
6. No observability events for recovery key operations (wrap/unwrap)
7. No backend tests for actual /recover and /reset-password endpoint integration

---

### 3. Invite Link Client Handler (#95)

**Files:**
- `witness-validation/app/src/main/java/com/witness/validation/contacts/InviteAcceptActivity.kt`
- `witness-validation/app/src/main/java/com/witness/validation/contacts/InboxKeyStorage.kt`
- `witness-validation/app/src/main/AndroidManifest.xml` (intent filter)
- `witness-validation/app/src/test/java/com/witness/validation/contacts/InviteLinkParserTest.kt`

**Tests:** PARTIAL
- `InviteLinkParserTest.kt` exists with good coverage for URL parsing:
  - Fragment parsing (lines 33-113)
  - Link format validation (lines 117-149)
  - X25519 key size constants (lines 154-167)
- **MISSING:** No tests for `InviteAcceptActivity` (acceptInvite, derivePublicKey, registerInbox)
- **MISSING:** No tests for `InboxKeyStorage` (storeInboxKey, getInboxKey, clearAll)

**Observability:** PARTIAL
- Privacy-conscious logging: `Log.d(TAG, "Processing invite: scheme=${data.scheme}, host=${data.host}")`
- Error codes logged without PII: `Log.e(TAG, "Invite error displayed")`
- No structured observability events for invite acceptance metrics

**Gaps:**
8. No unit tests for `InboxKeyStorage` class
9. No integration tests for `InviteAcceptActivity` (requires mocked Android context)
10. No observability events for invite acceptance flow (invites accepted/failed)

---

### 4. Test Infrastructure Fixes (#93)

**Files:**
- `witness-validation/app/src/test/java/android/util/Base64.java` (mock)
- `witness-validation/app/src/test/java/android/util/Log.java` (mock)
- `witness-validation/app/src/test/java/com/witness/validation/contacts/TrustedContactsLogicTest.kt`
- `witness-validation/app/src/test/java/com/witness/validation/recording/RecordingSessionTest.kt`
- `witness-validation/app/src/test/java/com/witness/validation/upload/RetryPolicyTest.kt`

**Tests:** GOOD
- Android util mocks enable unit tests to run without Robolectric for simple cases
- TrustedContactsLogicTest: 23 test cases covering status, limits, data structures
- RecordingSessionTest: 15 test cases covering video ID generation, timezones, sync status
- RetryPolicyTest: Tests exist for retry/backoff logic

**Observability:** N/A (test infrastructure)

**Gaps:** None - this was test infrastructure improvement

---

### 5. Project Reorganization (#98)

**Files:** Documentation reorganization only (not code)
- Moved task reports to `docs/task-reports/`
- Moved legal docs to `docs/legal/`
- Moved architecture docs to `docs/architecture/`
- Moved Android docs to `witness-validation/docs/`

**Tests:** N/A (documentation only)
**Observability:** N/A

**Gaps:** None

---

## CI Integration Status

| Test Suite | CI Integration | Status |
|------------|----------------|--------|
| Android unit tests | `android-ci.yml` - `./gradlew test` | INTEGRATED |
| Backend unit tests | `backend-ci.yml` - `npm run test` | INTEGRATED |
| Android lint | `android-ci.yml` - `./gradlew lint` | INTEGRATED |
| Backend lint | `backend-ci.yml` - `npm run lint` | INTEGRATED |
| Code coverage | Both workflows upload coverage artifacts | INTEGRATED |
| Detekt (Kotlin) | `android-ci.yml` | INTEGRATED |
| ktlint | `android-ci.yml` | INTEGRATED |

---

## Gap List (Priority Order)

| Priority | Component | Gap | Recommendation |
|----------|-----------|-----|----------------|
| HIGH | RecoveryKeyManager | No tests for `wrapMasterKey()`/`unwrapMasterKey()` | Add unit tests - these are crypto-critical functions for key recovery |
| HIGH | Auth Activities | No tests for SignupActivity, ForgotPasswordActivity, ResetPasswordActivity | Add integration tests with Robolectric for key material flow |
| HIGH | InboxKeyStorage | No unit tests for secure storage class | Add tests for store/retrieve/clear operations |
| HIGH | Key Recovery | No backend integration tests for /recover and /reset-password | Add Hono integration tests with mock D1 |
| MEDIUM | PasswordValidator (Android) | No dedicated unit tests | Add `PasswordValidatorTest.kt` for length, HIBP check, validation flow |
| MEDIUM | InviteAcceptActivity | No integration tests | Add Robolectric tests for deep link handling |
| MEDIUM | Observability | No events for recovery/invite flows | Add structured events: `recovery.start`, `recovery.success`, `invite.accepted` |
| LOW | Metrics | No password validation failure metrics | Add counters: `password.validation.short`, `password.validation.breached` |
| LOW | CI | No explicit coverage thresholds | Configure JaCoCo threshold for Android, c8 threshold for backend |

---

## UAT Test Cases (Manual Testing)

### Password Validation Flow

| ID | Scenario | Steps | Expected Result |
|----|----------|-------|-----------------|
| UAT-1 | Short password rejection | 1. Open signup screen<br>2. Enter password <15 chars<br>3. Submit | Error: "Password must be at least 15 characters" |
| UAT-2 | Breached password rejection | 1. Open signup screen<br>2. Enter "password123456789" (common)<br>3. Submit | Error: "This password is too common" |
| UAT-3 | Valid passphrase | 1. Open signup screen<br>2. Enter 15+ character passphrase<br>3. Submit | Proceeds to signup |

### Key Recovery Flow

| ID | Scenario | Steps | Expected Result |
|----|----------|-------|-----------------|
| UAT-4 | Recovery key shown at signup | 1. Complete signup<br>2. Observe recovery key display | 44-char base58 recovery key displayed, formatted with spaces |
| UAT-5 | Password reset with recovery key | 1. Go to forgot password<br>2. Enter email + recovery key<br>3. Set new password | Password changed, old videos still accessible |
| UAT-6 | Invalid recovery key | 1. Go to forgot password<br>2. Enter email + wrong recovery key | Error: "Invalid email or recovery key" |
| UAT-7 | Video access after reset | 1. Record video<br>2. Reset password via recovery<br>3. View old video | Video decrypts and plays correctly |

### Invite Link Flow

| ID | Scenario | Steps | Expected Result |
|----|----------|-------|-----------------|
| UAT-8 | witness:// deep link | 1. Click `witness://invite?inbox=...&k=...`<br>2. Observe invite screen | Shows inbox ID (truncated), Accept/Cancel buttons |
| UAT-9 | Accept invite | 1. Click invite link<br>2. Tap Accept<br>3. Observe result | Toast: "Invite accepted", navigates to app |
| UAT-10 | Invalid invite link | 1. Click malformed invite link | Error: "Invalid invite link" displayed |
| UAT-11 | Invite while logged out | 1. Log out<br>2. Click invite link<br>3. Accept invite | Redirects to login with from_invite=true |

---

## Recommendations Summary

### Immediate (Before Beta)
1. Add unit tests for `wrapMasterKey()`/`unwrapMasterKey()` - crypto-critical
2. Add `InboxKeyStorageTest.kt` - security-critical storage
3. Add backend integration tests for recovery endpoints

### Short-term (Beta Phase)
4. Add Robolectric tests for Activity classes handling key material
5. Add structured observability events for recovery and invite flows
6. Configure coverage thresholds in CI

### Long-term (Post-Beta)
7. Add mutation testing to validate test quality
8. Add performance tests for crypto operations
9. Add chaos testing for network failure scenarios in key recovery

---

## Appendix: Test File Inventory

### Android Tests (`witness-validation/app/src/test/`)

| File | Coverage Area | Line Count |
|------|---------------|------------|
| `crypto/RecoveryKeyManagerTest.kt` | Recovery key generation, hashing, base58 | 413 |
| `crypto/KeyManagerTest.kt` | Key management | - |
| `crypto/ChunkEncryptorTest.kt` | Chunk encryption | - |
| `crypto/MasterKeyManagerTest.kt` | Master key derivation | - |
| `crypto/X25519KeyManagerTest.kt` | X25519 key operations | - |
| `contacts/InviteLinkParserTest.kt` | URL parsing for invites | 169 |
| `contacts/TrustedContactsLogicTest.kt` | Contact status, limits | 377 |
| `recording/RecordingSessionTest.kt` | Video ID generation, sync status | 303 |
| `upload/RetryPolicyTest.kt` | Retry/backoff logic | - |
| `upload/PersistentUploadManagerTest.kt` | Upload queue persistence | - |
| `upload/ChunkUploaderTest.kt` | Chunk upload logic | - |
| `upload/NetworkSpeedTrackerTest.kt` | Network speed tracking | - |
| `auth/TokenManagerTest.kt` | Token storage | - |
| `auth/TokenRefreshManagerTest.kt` | Token refresh logic | - |
| `ui/HomeActivityLogicTest.kt` | Home screen logic | - |
| `media/FragmentedMp4WriterTest.kt` | fMP4 writing | - |
| `backup/LocalBackupManagerTest.kt` | Local backup | - |
| `camera/VideoEncoderTest.kt` | Video encoding | - |

### Backend Tests (`witness-validation/backend/src/`)

| File | Coverage Area |
|------|---------------|
| `services/__tests__/auth.test.ts` | Password hashing, JWT, validation |
| `services/__tests__/signature.test.ts` | Chunk signature verification |
| `services/__tests__/observability.test.ts` | Logging, metrics |
| `routes/__tests__/auth.test.ts` | Auth route validation |
| `routes/__tests__/auth-account-deletion.test.ts` | Account deletion |
| `routes/__tests__/auth-refresh.test.ts` | Token refresh |
| `routes/__tests__/inbox.test.ts` | Inbox endpoints |
| `routes/__tests__/contacts.test.ts` | Contacts endpoints |
| `routes/__tests__/emergency.test.ts` | Emergency alert |
| `middleware/__tests__/auth.test.ts` | Auth middleware |
| `middleware/__tests__/rateLimit.test.ts` | Rate limiting |
| `middleware/__tests__/securityHeaders.test.ts` | Security headers |

---

*Generated: 2026-02-03*
*Audited commits: 1648b22, 2ecb63a, 9c902e1, f0cebee*
