# Task #80: Web Viewer Test Suite

**Type:** Infra
**Priority:** P0
**Phase:** 1W (Watcher Loop)

## Problem

The web viewer has **zero tests**. Auth, crypto, API calls, and decryption are completely untested.

**Found by:** Test coverage analysis (2026-02-04)

## Scope

Add test coverage for:
1. Authentication (login, register, token refresh, logout)
2. Share claiming flow
3. Crypto operations (AES-256-GCM decryption, key unwrapping)
4. API client functions
5. UI state management

## Success Criteria

- [ ] Test framework set up (Vitest or Jest)
- [ ] Auth module tests (≥10 tests)
- [ ] Crypto module tests (≥5 tests)
- [ ] API module tests (≥10 tests)
- [ ] Share claiming tests (≥5 tests)
- [ ] All tests pass in CI

## Implementation

### 1. Setup Test Framework

```bash
cd witness-validation/web-viewer
npm install -D vitest jsdom @testing-library/dom
```

Add to `package.json`:
```json
{
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest"
  }
}
```

### 2. Test Files to Create

```
witness-validation/web-viewer/src/
├── auth.test.js       # Token storage, refresh, login/register API
├── api.test.js        # API client, error handling
├── crypto.test.js     # Decryption, key unwrapping
└── router.test.js     # Hash routing, state preservation
```

### 3. Key Test Cases

**auth.test.js:**
- Token storage in sessionStorage
- Token expiry detection
- Token refresh before expiry
- Login API call format
- Register API call format
- Logout clears all state

**crypto.test.js:**
- AES-256-GCM decryption with known test vector
- Nonce extraction from ciphertext
- Base64URL decoding
- Error handling for invalid ciphertext

**api.test.js:**
- API_BASE selection by hostname
- Auth header injection
- Error response parsing
- Share claiming request format

## Test Vectors

Use test vectors from `docs/architecture/048-web-viewer-auth-design.md` for crypto tests.

## Dependencies

- Blocked by: none
- Blocks: #82 (E2E tests)
