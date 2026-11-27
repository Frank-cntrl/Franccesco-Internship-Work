# Login Flow Validation Report

**Author:** Staff Engineer Review
**Date:** 2026-02-04
**Status:** Complete

---

## 1. Login Requirements (from Design Docs)

### 1.1 Credentials Validated

| Requirement | Source Document | Section |
|-------------|-----------------|---------|
| Email + password authentication | `docs/archive/auth-system.md` | POST /auth/login |
| Email normalized to lowercase | `docs/archive/auth-system.md` | Security Considerations |
| Password verified against stored hash (PBKDF2-SHA256 or Argon2id) | `docs/archive/auth-system.md` | Password Hashing |
| Constant-time password comparison to prevent timing attacks | `docs/archive/auth-system.md` | Security Considerations |
| Same error message for invalid email vs invalid password (prevent enumeration) | `docs/archive/auth-system.md` | Login Flow |

### 1.2 Keys Must Be Returned

| Key | Description | Source |
|-----|-------------|--------|
| `master_key_salt` | Salt for Argon2id master key derivation | `docs/archive/technical-spec.md` Section 4.1 |
| `encrypted_private_key` | X25519 private key wrapped with master key | `docs/archive/SECURITY.md` Key Storage |
| `encrypted_pin` | iOS only; encrypted PIN for verification | `docs/archive/auth-system.md` Database Schema |
| `public_key` | X25519 public key for encryption | `docs/archive/SECURITY.md` Key Generation |
| `encrypted_signing_private_key` | Ed25519 signing private key wrapped with master key | Implicit from signing requirement |
| `signing_public_key` | Ed25519 signing public key | `docs/archive/SECURITY.md` Algorithms |

### 1.3 Keys Must Be Loaded Into Memory (Android)

| Key | Purpose | Source |
|-----|---------|--------|
| Master Key | Derived from password, used to unwrap other keys | `docs/archive/technical-spec.md` Section 4.1 |
| X25519 Private Key | Unwrapped, held in memory for decryption | `docs/archive/SECURITY.md` Key Storage |
| X25519 Public Key | Derived from private key or returned from server | Cryptographic requirement |
| Ed25519 Signing Private Key | Unwrapped, held in memory for signing video chunks | `docs/archive/SECURITY.md` What Gets Signed |
| Ed25519 Signing Public Key | Derived from signing private key | Cryptographic requirement |

### 1.4 Tokens Issued

| Token | Purpose | Lifetime | Source |
|-------|---------|----------|--------|
| Access Token (JWT) | Stateless authentication for protected routes | 15 minutes | `docs/archive/auth-system.md` Session Strategy |
| Refresh Token | Obtain new access tokens | 7 days | `docs/archive/auth-system.md` Session Strategy |
| Token Family ID | Track tokens from same login session (breach detection) | N/A | `docs/archive/auth-system.md` Token Structure |

---

## 2. Implementation Traceability Matrix

### 2.1 Credential Validation

| Requirement | Design Doc | Backend Code | Android Code | Test Coverage |
|-------------|------------|--------------|--------------|---------------|
| Email + password required | auth-system.md:175-178 | `auth.ts:267-269` | `LoginActivity.kt:129-148` | `auth.test.ts:100-128` |
| Email normalized to lowercase | auth-system.md:279 | `auth.ts:272` | `LoginActivity.kt:124` | `auth.test.ts:532-553` |
| Password verified (PBKDF2) | auth-system.md:25-46 | `auth.ts:304` via `verifyPassword()` | N/A (server-side) | `auth.test.ts:100-114` |
| Constant-time comparison | auth-system.md:201 | `services/auth.ts` `verifyPassword()` | N/A | `auth.test.ts:103-113` |
| Enumeration prevention | auth-system.md:199-201 | `auth.ts:291-300` | `LoginActivity.kt:221-224` | `auth.test.ts:116-127` |

### 2.2 Keys Returned from Login

| Key | Design Doc | Backend Code | Android Code | Test Coverage |
|-----|------------|--------------|--------------|---------------|
| `master_key_salt` | technical-spec.md:155-166 | `auth.ts:277,350` | `LoginActivity.kt:164-172` | **MISSING** |
| `encrypted_private_key` | SECURITY.md:488-490 | `auth.ts:277,352` | `LoginActivity.kt:175-187` | **MISSING** |
| `public_key` | SECURITY.md:31-33 | `auth.ts:277,351` | `AuthResponse.kt:26` | **MISSING** |
| `encrypted_pin` | auth-system.md:98,193 | `auth.ts:277,353` | `AuthResponse.kt` (not present) | **MISSING** |
| `encrypted_signing_private_key` | SECURITY.md:481 | **NOT RETURNED** | `LoginActivity.kt:190-202` | **MISSING** |
| `signing_public_key` | SECURITY.md:481 | **NOT STORED/RETURNED** | `AuthResponse.kt:30` | **MISSING** |

### 2.3 Key Loading After Login (Android)

| Key | Design Doc | Backend Code | Android Code | Test Coverage |
|-----|------------|--------------|--------------|---------------|
| Master Key derivation | technical-spec.md:155-166 | N/A (client-side) | `LoginActivity.kt:166-172` | **MISSING** |
| X25519 private key unwrap | SECURITY.md:488-490 | N/A (client-side) | `UserKeyManager.kt:135-175` | **MISSING** |
| X25519 public key derive | Cryptographic | N/A | `UserKeyManager.kt:156` | **MISSING** |
| Ed25519 signing key unwrap | SECURITY.md:481 | N/A (client-side) | `UserKeyManager.kt:186-226` | **MISSING** |
| Session key storage | SECURITY.md:488 | N/A | `SessionKeyHolder.setMasterKey()` | **MISSING** |

### 2.4 Token Issuance

| Token | Design Doc | Backend Code | Android Code | Test Coverage |
|-------|------------|--------------|--------------|---------------|
| Access Token (JWT) | auth-system.md:51-68 | `auth.ts:326` | `LoginActivity.kt:211-216` | `auth.test.ts:129-195` |
| Refresh Token | auth-system.md:69-76 | `auth.ts:327` | `LoginActivity.kt:211-216` | `auth.test.ts:149-175` |
| Token Family | auth-system.md:69-76 | `auth.ts:328` | N/A (server-side) | `auth.test.ts:177-194` |
| Refresh token stored in DB | auth-system.md:103-113 | `auth.ts:332-338` | N/A | `auth.test.ts:197-210` |

---

## 3. Findings

### 3.1 Critical Gaps (P0)

#### Finding #1: `encrypted_signing_private_key` NOT Returned by Backend

**Location:** `witness-validation/backend/src/routes/auth.ts:277,344-354`

**Issue:** The backend login endpoint queries for signing-related fields but **does not return** `encrypted_signing_private_key` in the response. The query only fetches:
```typescript
SELECT id, password_hash, email_verified, master_key_salt, public_key, encrypted_private_key, encrypted_pin
FROM users WHERE email = ?
```

Missing from SELECT: `signing_public_key`, `encrypted_signing_private_key`

**Impact:** Android client expects `encrypted_signing_private_key` in `AuthResponse.kt:28` but the backend never returns it. The Android `LoginActivity.kt:190-202` handles this gracefully (logs "No signing key in response") but signing functionality is broken for login users.

**Evidence:**
- Android `AuthResponse.kt:28` defines `encrypted_signing_private_key` field
- Android `LoginActivity.kt:190-202` attempts to load signing keys if present
- Backend `auth.ts:344-354` response does NOT include signing key fields
- Database schema `schema.sql:19-20` HAS the `signing_public_key` and implicitly expects wrapped signing key

#### Finding #2: `signing_public_key` NOT Stored or Returned

**Location:** `witness-validation/backend/src/routes/auth.ts` (missing), `schema.sql:19`

**Issue:** The database schema includes `signing_public_key TEXT` column, but:
1. Signup endpoint stores it (`auth.ts:103-105` includes `signing_public_key` in INSERT)
2. Login endpoint does NOT query it
3. Login endpoint does NOT return it

**Impact:** The signing public key is stored during signup but never returned on login. This prevents key recovery scenarios.

### 3.2 High Priority Gaps (P1)

#### Finding #3: Missing Test Coverage for Key Material Flow

**Location:** `witness-validation/backend/src/routes/__tests__/auth.test.ts`

**Issue:** Tests cover token generation, validation, and security features but there are **ZERO tests** for:
- `master_key_salt` returned correctly
- `encrypted_private_key` returned correctly
- Key material stored during signup
- Key material retrieved during login

**Impact:** No automated verification that the key exchange flow works correctly.

#### Finding #4: `encrypted_pin` Not in Android AuthResponse

**Location:** `witness-validation/app/src/main/java/com/witness/validation/auth/AuthResponse.kt`

**Issue:** Backend returns `encrypted_pin` (auth.ts:353) but Android `AuthResponse` does not define this field. Gson will silently ignore it.

**Impact:** iOS PIN functionality if ported to Android will not work without updating the response model.

### 3.3 Medium Priority Gaps (P2)

#### Finding #5: Missing Column in Login Query

**Location:** `witness-validation/backend/src/routes/auth.ts:275-289`

**Issue:** The signup endpoint stores `recovery_wrapped_master_key` (auth.ts:104-105,117) but login does not return it. This field is needed for key recovery scenarios where the user has the recovery key but not the password-derived master key.

**Note:** This may be intentional - recovery flow uses `/auth/recover` endpoint instead.

#### Finding #6: No StrongBox Verification for Key Storage

**Location:** `witness-validation/app/src/main/java/com/witness/validation/crypto/UserKeyManager.kt`

**Issue:** `UserKeyManager` stores keys in memory and SharedPreferences but does not use Android KeyStore with StrongBox for the in-memory private keys. The design docs (`SECURITY.md:31,488`) state keys should be in "Secure Enclave / StrongBox".

**Note:** This is documented in `CURRENT-STATE.md:99` as finding #66 "StrongBox doc mismatch".

---

## 4. Recommendations

### 4.1 P0 - Critical

| Finding | What Needs to Change | Where | Priority |
|---------|---------------------|-------|----------|
| #1 Missing signing key return | Add `encrypted_signing_private_key` to login SELECT and response | `auth.ts:277` add to SELECT, `auth.ts:344-354` add to response | **P0** |
| #2 Missing signing_public_key return | Add `signing_public_key` to login SELECT and response | `auth.ts:277` add to SELECT, `auth.ts:344-354` add to response | **P0** |

**Specific Fix for auth.ts:277:**
```typescript
// BEFORE:
SELECT id, password_hash, email_verified, master_key_salt, public_key, encrypted_private_key, encrypted_pin

// AFTER:
SELECT id, password_hash, email_verified, master_key_salt, public_key, signing_public_key,
       encrypted_private_key, encrypted_signing_private_key, encrypted_pin
```

**Specific Fix for auth.ts:344-354:**
```typescript
// Add to response object:
signing_public_key: user.signing_public_key,
encrypted_signing_private_key: user.encrypted_signing_private_key,
```

### 4.2 P1 - High

| Finding | What Needs to Change | Where | Priority |
|---------|---------------------|-------|----------|
| #3 Missing key material tests | Add integration tests for key flow | `auth.test.ts` new describe block | **P1** |
| #4 Missing encrypted_pin in Android | Add `encrypted_pin` field to AuthResponse | `AuthResponse.kt:30` | **P1** |

### 4.3 P2 - Medium

| Finding | What Needs to Change | Where | Priority |
|---------|---------------------|-------|----------|
| #5 recovery_wrapped_master_key | Document this is intentionally not returned on login | `auth-system.md` clarification | **P2** |
| #6 StrongBox for runtime keys | Evaluate if in-memory keys should use KeyStore | `UserKeyManager.kt` | **P2** (tracked as #66) |

---

## 5. Summary

### What Works Correctly

1. **Basic authentication flow** - Email/password validation works correctly
2. **Token issuance** - Access and refresh tokens are generated and stored properly
3. **Security measures** - Enumeration prevention, rate limiting, timing attack protection
4. **X25519 encryption key flow** - Private key wrapped/unwrapped correctly (when present)
5. **Master key derivation** - Argon2id derivation works correctly on Android

### What Needs Fixing

1. **Ed25519 signing keys are not returned on login** - Backend stores them but doesn't return them
2. **No test coverage for key material** - Critical cryptographic flow is untested
3. **Android model missing `encrypted_pin`** - iOS compatibility gap

### Verification Status

| Component | Status |
|-----------|--------|
| Credential validation | **VERIFIED** |
| Token issuance | **VERIFIED** |
| X25519 key return | **VERIFIED** (partial - returns encrypted_private_key but not signing keys) |
| Ed25519 signing key return | **NOT IMPLEMENTED** |
| Key loading (Android) | **VERIFIED** (but fails silently for signing keys) |
| Test coverage | **INCOMPLETE** |

---

## Appendix A: File References

| File | Path | Purpose |
|------|------|---------|
| Backend auth routes | `witness-validation/backend/src/routes/auth.ts` | Login endpoint implementation |
| Database schema | `witness-validation/backend/schema.sql` | User table definition |
| Android LoginActivity | `witness-validation/app/src/main/java/com/witness/validation/auth/LoginActivity.kt` | Login UI and key loading |
| Android UserKeyManager | `witness-validation/app/src/main/java/com/witness/validation/crypto/UserKeyManager.kt` | Key unwrapping and storage |
| Android AuthResponse | `witness-validation/app/src/main/java/com/witness/validation/auth/AuthResponse.kt` | Response model |
| Android AuthService | `witness-validation/app/src/main/java/com/witness/validation/auth/AuthService.kt` | Network calls |
| Backend auth tests | `witness-validation/backend/src/routes/__tests__/auth.test.ts` | Unit tests |
| Auth system design | `docs/archive/auth-system.md` | Design specification |
| Security model | `docs/archive/SECURITY.md` | Encryption architecture |
| Technical spec | `docs/archive/technical-spec.md` | Key hierarchy |
