# Recovery Data Wiring — Technical Plan

**Date:** 2026-02-20
**Status:** Planning (v3 — all round-2 review findings addressed)
**PRD:** `docs/planning/ios-new-tasks.md` (iOS-P5, iOS-R1), `docs/planning/vault-key-persistence.md`
**Branch:** `phase3/ios-app`

## Overview

The vault persistence layer works locally — CacheBundle persists in Keychain across app restarts. But nothing reaches the server. If a user loses their device, their library key is unrecoverable.

This plan wires three things:
1. **Recovery API client methods** — iOS can talk to the backend recovery endpoints
2. **Blob upload during signup** — recovery data (library_key_blob + token hashes) included in the signup request, so the server has everything it needs for future recovery
3. **Recovery code entry UI** — returning user on a new device enters their recovery code, fetches their blob from the server, and restores their vault

PIN is deferred (architecture decision D20 — see `docs/specs/decisions-log.md`). Device key registration (task iOS-R2 in `docs/planning/ios-new-tasks.md`) is deferred to a follow-up plan.

### VaultState Enum

`VaultState` is an enum on `VaultManager` (`Witness/Services/VaultManager.swift`), mirrored to `AuthViewModel.vaultState` via a Combine subscription (`vaultManager.$state.assign(to: &$vaultState)` in AuthViewModel.init).

| State | Trigger | Meaning |
|---|---|---|
| `.uninitialized` | Default / after `clear()` | No vault key material loaded |
| `.ready` | After `initializeFromKeychain()` or `initializeFromRecovery()` succeeds | CryptoVault ready for encrypt/decrypt |
| `.needsRecoveryCode` | `initializeFromKeychain()` finds no CacheBundle in Keychain | User must enter recovery code to restore vault |
| `.error` | `initializeFromKeychain()` or `initializeFromRecovery()` throws | CacheBundle exists but is corrupted or incompatible |

ContentView routing (subtask 2.2) branches on `authViewModel.vaultState`, which auto-updates when `VaultManager.state` changes via Combine. This means when `RecoveryCodeEntryViewModel` calls `vaultManager.initializeFromRecovery()` and it succeeds, the state flows: `VaultManager.state → .ready` → Combine → `AuthViewModel.vaultState → .ready` → ContentView re-evaluates → routes to MainAppView.

### Known Limitation: Pre-Existing Users

Users who registered before this feature ships have accounts but no `library_key_blob`, `reset_token_hash`, or `blob_auth_token_hash` on the server. If they lose their device, the recovery flow will show "No recovery data found on server" with no path forward.

This is a known limitation. A migration path (e.g., "upload recovery data" flow for existing authenticated users with a local CacheBundle) is a separate task, not in scope for this plan. Since we just wiped the database (pre-prototype), there are currently zero affected users.

## Architecture

### Key Decision: Include Recovery Data in Signup

The backend `POST /auth/signup` already accepts `library_key_blob`, `reset_token_hash`, and `blob_auth_token_hash` as optional fields. Including them in the signup request is atomic (all-or-nothing) and requires no new backend endpoints.

**Alternative considered:** Upload after signup via blob_auth_token exchange → temp_token → PUT blob. Rejected because it creates a chicken-and-egg: the blob_auth_token exchange requires `blob_auth_token_hash` to already be stored on the server, which only happens during signup. A separate "recovery setup" endpoint would work but requires backend changes.

**New signup flow:**
```
User taps "Sign Up"
  → Generate recovery code (Rust FFI)
  → Generate 32-byte library key (SecRandomCopyBytes)
  → Wrap library key with recovery code → blob (Rust FFI)
  → Derive reset_token → base64url encode → SHA-256 hex
  → Derive blob_auth_token → base64url encode → SHA-256 hex
  → POST /auth/signup { email, password, library_key_blob, reset_token_hash, blob_auth_token_hash }
  → On success: init vault from blob + code → save CacheBundle to Keychain
  → Store recovery code for onboarding to display
  → Route to onboarding (show code → permissions → complete)
```

### Token Hash Encoding Rule

Both `reset_token` and `blob_auth_token` follow the same encoding pipeline:

```
Rust FFI (deriveResetToken / deriveBlobAuthToken)
  → raw bytes (Data)
  → base64url encode (no padding) → String
  → SHA-256 of that String → hex hash
```

**Why base64url-then-hash?** The backend stores `SHA-256(string)` hashes. During recovery, the client sends the base64url-encoded token as a string in the POST body. The backend computes `SHA-256(that_string)` and compares to the stored hash. So during signup, we must hash the same base64url string the client will later send.

**Backend verification:**
- `recovery.ts` blob auth exchange: `sha256Hex(body.blob_auth_token)` compared to stored `blob_auth_token_hash`
- `auth.ts` PIN reset: `SHA-256(body.reset_token)` via `TextEncoder.encode(reset_token)` + `crypto.subtle.digest` compared to stored `reset_token_hash`

Both follow the same pattern: hash the string-as-sent-by-client.

### Key Decision: Auth Before Onboarding

Current routing: onboarding → auth → main app. This breaks because onboarding tries to init the vault before the user has authenticated (no userId).

New routing order in ContentView:

| isAuthenticated | vaultState | shouldShowOnboarding | pendingRecoveryCode | Route |
|:-:|:-:|:-:|:-:|---|
| false | any | any | any | AuthRootView (login/signup) |
| true | .ready | true | non-nil | OnboardingView (recovery code + permissions) |
| true | .ready | true | nil | OnboardingView (permissions only — skip to `.permissions` step) |
| true | .ready | false | any | MainAppView |
| true | .needsRecoveryCode | any | any | RecoveryCodeEntryView |
| true | .error / .uninitialized | any | any | Error placeholder with logout |

Row 3 handles the **reinstall/re-login edge case**: UserDefaults is wiped (`shouldShowOnboarding=true`) but Keychain survives (vault `.ready`). No recovery code to display, but permissions may need re-requesting. Onboarding starts at `.permissions` step.

This means: auth always happens first. Onboarding becomes a post-signup step that displays the recovery code and requests permissions. Recovery code entry is a separate flow for returning users on new devices.

### Recovery Code Threading (Auth → Onboarding)

After signup, the recovery code must be displayed in onboarding. AuthViewModel generates it, OnboardingViewModel displays it. These two view models can't reference each other.

**Decision: `@Published var pendingRecoveryCode: String?` on AuthViewModel, bridged in ContentView.**

ContentView has both view models. When routing to OnboardingView, it reads `authViewModel.pendingRecoveryCode` and passes it to OnboardingViewModel:

```
ContentView body:
  if isAuthenticated && vaultState == .ready && shouldShowOnboarding {
      OnboardingView(viewModel: onboardingViewModel)
          .onAppear { onboardingViewModel.recoveryCode = authViewModel.pendingRecoveryCode ?? "" }
  }
```

After onboarding completes, clear `authViewModel.pendingRecoveryCode = nil`. Mechanism: ContentView adds `.onChange(of: onboardingViewModel.shouldShowOnboarding) { if !$0 { authViewModel.pendingRecoveryCode = nil } }`.

VaultManager and Combine alternatives rejected for simplicity and security (see v1 review, H1).

**Security note (H1, committed `eb132e1`):** `OnboardingViewModel.recoveryCode` is zeroed after vault init succeeds. The `.onAppear` bridge happens *before* vault init (which already happened during signup), so recoveryCode is only set briefly for display, then cleared when onboarding completes.

### Post-Signup Vault Init Failure Path

If signup API succeeds but vault init fails afterward:
- The server has the user's recovery data (blob + hashes) — this is fine
- The client has the recovery code in `pendingRecoveryCode`
- **Do NOT route to onboarding** (which would try to regenerate keys and overwrite the server data)
- Instead: show an error with retry button that calls `vaultManager.initializeFromRecovery()` again
- If retry also fails: the recovery code is still in memory — user can note it, and recover on next login via RecoveryCodeEntryView

This is handled in `AuthViewModel.signup()` — if vault init throws after successful signup, set `vaultState = .error` which routes to the error placeholder (with logout option). The recovery code on the server remains valid.

### Recovery Flow (Returning User, New Device)

```
Login succeeds → vaultState = .needsRecoveryCode
  → Show RecoveryCodeEntryView
  → User enters 53-char recovery code
  → Validate check character locally (Rust validateRecoveryCode)
  → Derive blob_auth_token from code (Rust deriveBlobAuthToken) → base64url encode
  → POST /recovery/blobs/auth { blob_auth_token: "<base64url>" } → get temp_token
  → GET /recovery/blobs (X-Temp-Token header) → get library_key_blob
  → initializeFromRecovery(blob, code, userId) → vault ready
  → Main app
```

### Data Flow Diagram

```
SIGNUP (new user):
  iOS ──POST /auth/signup──> Backend
        { email, password,
          library_key_blob,      ← base64(AES-256-GCM(library_key, recovery_code))
          reset_token_hash,      ← SHA-256(base64url(HKDF(recovery_code, "reset-token")))
          blob_auth_token_hash } ← SHA-256(base64url(HKDF(recovery_code, "blob-auth-token")))

RECOVERY (new device):
  iOS ──POST /recovery/blobs/auth──> Backend
        { blob_auth_token }          ← base64url(HKDF(recovery_code, "blob-auth-token"))
      <── { temp_token }

  iOS ──GET /recovery/blobs──> Backend
        X-Temp-Token: {temp_token}
      <── { library_key_blob }
```

### Pre-Task Verification (Completed)

- `deriveResetToken(code: String) throws -> Data` exists at `witness_core.swift:1271` ✓
- `deriveBlobAuthToken(code: String) throws -> Data` exists at `witness_core.swift:1250` ✓
- `validateRecoveryCode(code: String) throws -> Bool` exists in witness_core.swift ✓
- `wrapWithRecoveryCode(plaintext: Data, code: String) throws -> Data` exists ✓
- `initializeFromRecovery(blob:recoveryCode:userId:)` on VaultManager exists ✓

---

## Section 1: Recovery API Client Methods

### 1.1 Add recovery response models

**Depends on:** none
**Files:** `Witness/Services/APIClient.swift`, `WitnessTests/RecoveryAPITests.swift`

Add Codable response structs for recovery endpoints. Follow the existing pattern of `AuthResponse` and `TokenRefreshResponse` at the top of APIClient.swift.

Models to add:
- `TempTokenResponse` — for `POST /recovery/blobs/auth`: `temp_token: String`, `expires_in: Int`
- `RecoveryBlobsResponse` — for `GET /recovery/blobs`: `library_key_blob: String?`

Use `CodingKeys` with snake_case mapping (same pattern as `AuthResponse`).

**Note:** `RecoveryBlobsResponse` only includes `library_key_blob`. The backend also returns `contact_backup_blob` and `contact_backup_version`, but contact backup is not in scope for this plan. If needed later, add those fields — they're optional and backward-compatible.

**Test scenarios:** (`WitnessTests/RecoveryAPITests.swift`)
- Decode `TempTokenResponse` from valid JSON → both fields populated
- Decode `TempTokenResponse` with missing required field → throws DecodingError
- Decode `RecoveryBlobsResponse` from JSON with `library_key_blob` present → field populated
- Decode `RecoveryBlobsResponse` with null `library_key_blob` → nil optional

**Verify:** `xcodebuild test -scheme Witness` — new model tests pass

---

### 1.2 Add recovery API client methods

**Depends on:** 1.1
**Files:** `Witness/Services/APIClient.swift`, `Witness/Services/Protocols.swift`, `WitnessTests/RecoveryAPITests.swift`

Add two methods to `APIClient` for the recovery flow. Follow the existing `makeRequest` + `perform` pattern.

**First: extend `makeRequest` to support HTTP methods.** Current signature is `makeRequest(url: URL, body: [String: Any]) -> URLRequest` and hardcodes POST. Add optional `method` and make `body` optional:

```swift
func makeRequest(url: URL, body: [String: Any]? = nil, method: String = "POST") -> URLRequest
```

When `body` is nil (GET requests), skip `httpBody` serialization and skip setting `Content-Type` header. Set `httpMethod` from the `method` parameter.

Methods to add:
1. `exchangeBlobAuthToken(blobAuthToken: String, accessToken: String) async throws -> TempTokenResponse`
   - `POST /recovery/blobs/auth`
   - Body: `{ "blob_auth_token": "<base64url string>" }`
   - Header: `Authorization: Bearer <accessToken>`
   - Note: only needs Bearer auth — no device signature required

2. `getRecoveryBlobs(accessToken: String, tempToken: String) async throws -> RecoveryBlobsResponse`
   - `GET /recovery/blobs`
   - Header: `Authorization: Bearer <accessToken>`, `X-Temp-Token: <tempToken>`
   - No body (GET request — use `makeRequest(url:body:method:)` with `body: nil, method: "GET"`)

Add these methods to `APIClientProtocol` so mocks can be used in tests. Adding methods to the protocol will break existing mock conformances — update `TokenTestAPIClient` in `TokenProviderTests.swift` (add stub implementations that `fatalError("Not implemented")`, matching its existing pattern for unused methods).

**Removed from scope:** `putLibraryKeyBlob` and `putRecoveryHashes` — no callers in this plan. Library key blob and hashes are included in the signup request (subtask 1.3). PUT endpoints are for re-key scenarios not in scope.

**Test scenarios:** (`WitnessTests/RecoveryAPITests.swift`)
- `exchangeBlobAuthToken` with mock returning valid JSON → returns TempTokenResponse
- `exchangeBlobAuthToken` with mock returning 401 → throws APIError.unauthorized
- `getRecoveryBlobs` with mock returning valid JSON → returns RecoveryBlobsResponse
- `getRecoveryBlobs` with mock returning 401 → throws APIError.unauthorized
- Verify Authorization header is set on both requests
- Verify X-Temp-Token header is set on getRecoveryBlobs
- Verify `makeRequest` with `method: "GET"` produces a GET request with no body

Use a mock `APIClientProtocol` implementation (same pattern as existing `TokenTestAPIClient` in `TokenProviderTests.swift`).

**Verify:** `xcodebuild test -scheme Witness` — all recovery API tests pass

---

### 1.3 Add enhanced signup with recovery fields

**Depends on:** 1.1
**Files:** `Witness/Services/APIClient.swift`, `Witness/Services/Protocols.swift`, `WitnessTests/RecoveryAPITests.swift`

Modify `APIClient.signup` to accept optional recovery fields. The backend already accepts them — iOS just doesn't send them yet.

New signature:
```
func signup(
    email: String,
    password: String,
    libraryKeyBlob: String? = nil,
    resetTokenHash: String? = nil,
    blobAuthTokenHash: String? = nil
) async throws -> AuthResponse
```

The body dictionary conditionally includes the non-nil fields:
- `library_key_blob` → base64-encoded encrypted library key
- `reset_token_hash` → hex-encoded SHA-256 hash of base64url-encoded reset token
- `blob_auth_token_hash` → hex-encoded SHA-256 hash of base64url-encoded blob auth token

Update `APIClientProtocol.signup` to match the new signature. Existing callers that don't pass recovery fields continue to work via defaults.

**Test scenarios:** (`WitnessTests/RecoveryAPITests.swift`)
- Signup with no recovery fields → body contains only email + password (backward compatible)
- Signup with all recovery fields → body contains all 5 fields
- Signup with recovery fields → mock returns 201 → AuthResponse decoded correctly
- Signup with recovery fields → mock returns 409 (email exists) → throws APIError.conflict

**Verify:** `xcodebuild test -scheme Witness` — existing auth tests still pass + new tests pass

---

## Section 2: Wire Recovery Data into Signup

### 2.1 Add recovery data generation to AuthViewModel.signup

**Depends on:** 1.3
**Files:** `Witness/Auth/AuthViewModel.swift`, `WitnessTests/AuthViewModelTests.swift`

When a user signs up, generate all recovery data BEFORE calling the signup API. This ensures the server has the recovery blob and token hashes from the start.

Steps inside `AuthViewModel.signup()`, after validation and before the API call:
1. Generate recovery code: `generateRecoveryCode()` (Rust FFI) → 53-char string
2. Generate 32-byte library key via `SecRandomCopyBytes` (same pattern as `OnboardingViewModel.advanceFromRecoveryCode()`):
```swift
var libraryKeyBytes = [UInt8](repeating: 0, count: 32)
var libraryKey = Data()
defer {
    libraryKeyBytes.withUnsafeMutableBufferPointer { ptr in
        if let base = ptr.baseAddress { memset_s(base, ptr.count, 0, ptr.count) }
    }
    libraryKey.withUnsafeMutableBytes { ptr in
        if let base = ptr.baseAddress { memset_s(base, ptr.count, 0, ptr.count) }
    }
}
guard SecRandomCopyBytes(kSecRandomDefault, 32, &libraryKeyBytes) == errSecSuccess else { ... }
libraryKey = Data(libraryKeyBytes)
```
3. Wrap library key: `wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)` → blob Data
4. Base64-encode blob → `libraryKeyBlobBase64` (standard base64, not base64url — backend stores as-is)
5. Derive reset token: `deriveResetToken(code: recoveryCode)` → Data (raw bytes)
6. Base64url encode reset token bytes → `resetTokenBase64url` (String)
7. SHA-256 hash of `resetTokenBase64url` string → hex string `resetTokenHash`
8. Derive blob auth token: `deriveBlobAuthToken(code: recoveryCode)` → Data (raw bytes)
9. Base64url encode blob auth token bytes → `blobAuthTokenBase64url` (String)
10. SHA-256 hash of `blobAuthTokenBase64url` string → hex string `blobAuthTokenHash`
11. Call `apiClient.signup(email:password:libraryKeyBlob:resetTokenHash:blobAuthTokenHash:)`
12. On success: store tokens (existing), then init vault from recovery blob + code
13. Store recovery code in `@Published var pendingRecoveryCode: String?` (cleared after onboarding reads it)
14. Zero library key bytes in defer block (same `memset_s` pattern as OnboardingViewModel)

**Token hash encoding — concrete example:**
```swift
import CryptoKit

// Step 1: Get raw bytes from Rust FFI
let rawBytes: Data = try deriveBlobAuthToken(code: recoveryCode)

// Step 2: Base64url encode (this is what the client sends during recovery)
let base64urlString = rawBytes.base64urlEncodedString()  // no padding

// Step 3: Hash the string (this is what the backend stores)
let hashData = SHA256.hash(data: Data(base64urlString.utf8))
let hexHash = hashData.map { String(format: "%02x", $0) }.joined()
```

Need a `Data.base64urlEncodedString()` extension (base64 with `+` → `-`, `/` → `_`, strip `=` padding). ~5 lines. Place in `Witness/Extensions/Data+Base64URL.swift` (NEW). Add unit tests in `WitnessTests/Base64URLTests.swift` (NEW):
- `Data([0xfb, 0xff, 0xfe])` → `"u__-"` (not `"u//+"`) — verifies character substitution
- `Data([0x01])` → `"AQ"` (not `"AQ=="`) — verifies padding stripping

This extension is load-bearing for both signup and recovery — must be correct.

**Pre-API crypto failure:** If any FFI call throws before the signup API call (steps 1-10), log the error type via `os.log` (D15/D24: log internal details, show generic message), set `errorMessage = "Failed to generate security keys"`, and return early. No API call made, no vault state change. The `defer` block still zeros the library key bytes.

**Post-signup vault init failure:** If `vaultManager.initializeFromRecovery()` throws after a successful signup API call, set `vaultState = .error`. Do NOT clear `pendingRecoveryCode` — the user may need it. The server already has valid recovery data, so the user can recover via RecoveryCodeEntryView on next login.

**FFI error handling pattern** (applies to both subtask 2.1 and 3.1): Rust FFI functions throw `CryptoError` which is opaque by design (D15). Catch as `catch let error` and map:
- Log: `log.error("operation failed — \(type(of: error), privacy: .public)")`
- User message: generic string per context (not the raw error description)

**Test scenarios:** (`WitnessTests/AuthViewModelTests.swift`)
- Signup success → vault state is `.ready`
- Signup success → `pendingRecoveryCode` is non-nil and 53 characters
- Signup success → `pendingRecoveryCode` validates via `validateRecoveryCode()`
- Signup success → Keychain has CacheBundle for the userId
- Signup failure (409 conflict) → vault stays `.uninitialized`, `pendingRecoveryCode` is nil
- Hash encoding integration test: derive `blobAuthToken` from a fixed recovery code, base64url encode, SHA-256 hex hash → compare to known expected value (generate expected value from Rust test or manual computation)

Note: existing AuthViewModel tests use mock APIClient. The new tests should use the same mock pattern but verify the recovery fields are passed through.

**Verify:** `xcodebuild test -scheme Witness` — all auth tests pass

---

### 2.2 Restructure ContentView routing (auth first)

**Depends on:** 2.1
**Files:** `Witness/ContentView.swift`

Change the routing order so auth happens before onboarding.

Current order:
```swift
if onboardingViewModel.shouldShowOnboarding {
    OnboardingView(viewModel: onboardingViewModel)
} else if !authViewModel.isAuthenticated {
    AuthRootView(viewModel: authViewModel)
} else if authViewModel.vaultState == .ready {
    MainAppView(...)
} else if authViewModel.vaultState == .needsRecoveryCode {
    OnboardingView(viewModel: onboardingViewModel)
} else {
    // Error placeholder
}
```

New order:
```swift
if !authViewModel.isAuthenticated {
    AuthRootView(viewModel: authViewModel)
} else if authViewModel.vaultState == .ready && onboardingViewModel.shouldShowOnboarding {
    if authViewModel.pendingRecoveryCode != nil {
        // Fresh signup — show recovery code + permissions
        OnboardingView(viewModel: onboardingViewModel)
            .onAppear {
                onboardingViewModel.recoveryCode = authViewModel.pendingRecoveryCode ?? ""
            }
    } else {
        // Reinstall/re-login — vault works, but permissions may need re-requesting
        OnboardingView(viewModel: onboardingViewModel)
            .onAppear {
                onboardingViewModel.skipToPermissions()
            }
    }
} else if authViewModel.vaultState == .ready {
    MainAppView(...)
} else if authViewModel.vaultState == .needsRecoveryCode {
    RecoveryCodeEntryView(viewModel: recoveryCodeEntryViewModel)
} else {
    // Error placeholder with logout
}
```

Create `RecoveryCodeEntryViewModel` eagerly in `ContentView.init()` alongside the other view models. Share dependencies from the same instances created at the top of init:

```swift
// In ContentView.init(), after existing keychainManager/vaultManager/tokenManager:
let apiClient = APIClient()
let tokenProvider = DefaultTokenProvider(tokenManager: tokenManager, apiClient: apiClient)
_recoveryCodeEntryViewModel = StateObject(wrappedValue: RecoveryCodeEntryViewModel(
    apiClient: apiClient,
    tokenProvider: tokenProvider,
    tokenManager: tokenManager,  // for getUserId()
    vaultManager: vaultManager
))
```

Note: `APIClient()` is currently created internally by `AuthViewModel` (its init takes `apiClient: APIClientProtocol` — see `AuthViewModel.swift:35`). Change ContentView.init() to create `let apiClient = APIClient()` at the top level and pass it to both `AuthViewModel(apiClient: apiClient, tokenManager: tokenManager, vaultManager: vaultManager)` and `RecoveryCodeEntryViewModel(apiClient: apiClient, ...)`. No signature change to AuthViewModel needed — it already accepts `apiClient` as an injected dependency.

Also add the `.onChange` modifier for clearing `pendingRecoveryCode`:
```swift
.onChange(of: onboardingViewModel.shouldShowOnboarding) { newValue in
    if !newValue { authViewModel.pendingRecoveryCode = nil }
}
```

**Login flow verification:** The existing login path in `AuthViewModel.authenticate()` calls `vaultManager.initializeFromKeychain(userId:)` and sets `vaultState`. The Combine subscription (`vaultManager.$state.assign(to: &$vaultState)`) propagates `.needsRecoveryCode` to ContentView. No changes to the login path are needed — verify with a test.

**Test scenarios:** (manual verification — routing is declarative SwiftUI)
- New signup → onboarding shown (recovery code + permissions) → main app
- Login (vault ready, onboarding complete) → straight to main app
- Login (no CacheBundle in Keychain) → `.needsRecoveryCode` → recovery code entry screen shown
- Login (vault error) → error placeholder with logout shown
- Fresh device install + login (shouldShowOnboarding=true but vaultState=.needsRecoveryCode) → recovery code entry shown (NOT onboarding, because the `.ready && shouldShowOnboarding` branch requires `vaultState == .ready`, which excludes `.needsRecoveryCode`)
- Reinstall with Keychain intact (shouldShowOnboarding=true, vaultState=.ready, pendingRecoveryCode=nil) → onboarding skips to permissions step

**Verify:** Build and run on simulator. Verify each routing path.

---

### 2.3 Simplify onboarding for post-signup flow

**Depends on:** 2.1, 2.2
**Files:** `Witness/Onboarding/OnboardingViewModel.swift`, `Witness/Onboarding/OnboardingView.swift`, `WitnessTests/OnboardingViewModelTests.swift`

Onboarding no longer needs to generate recovery codes or initialize the vault — that's done during signup. Simplify `OnboardingViewModel`:

1. `recoveryCode` is set externally via the ContentView `.onAppear` bridge (from `authViewModel.pendingRecoveryCode`)
2. `advanceFromWelcome()` — no change (just advances step, recovery code already set)
3. `advanceFromRecoveryCode()` — **skip crypto if vault is already `.ready`**. The vault was initialized during signup. Just advance to permissions.
4. **Skip PIN steps entirely** (D20 deferred). Step sequence: `.welcome` → `.recoveryCode` → `.permissions` → `.complete`. After `advanceFromRecoveryCode()`, go directly to `.permissions`, skipping `.pinSetup` and `.pinConfirm`.
5. `requestPermissions()` — unchanged
6. After permissions complete: `markOnboardingComplete()` + clear `authViewModel.pendingRecoveryCode`
7. **Add `skipToPermissions()`** — for the reinstall/re-login case where vault is already ready but permissions may need re-requesting. Sets `currentStep = .permissions` directly, skipping welcome and recovery code screens.

The key change in `advanceFromRecoveryCode()`:
```swift
guard currentStep == .recoveryCode else { return }
// Vault was initialized during signup — no crypto needed here
recoveryCode = ""  // Zero for H1
currentStep = .permissions  // Skip PIN steps (D20 deferred)
```

The new `skipToPermissions()`:
```swift
func skipToPermissions() {
    currentStep = .permissions
}
```

The old crypto logic (generate library key, wrap, init vault) is removed from this method. After this plan, signup always initializes the vault before onboarding is reached. If `vaultState != .ready` when onboarding is shown, that's a bug — the routing table in subtask 2.2 ensures onboarding is only reached when `vaultState == .ready`.

Clearing `pendingRecoveryCode` on AuthViewModel: ContentView adds `.onChange(of: onboardingViewModel.shouldShowOnboarding) { if !$0 { authViewModel.pendingRecoveryCode = nil } }` (subtask 2.2).

**Test scenarios:** (`WitnessTests/OnboardingViewModelTests.swift`)
- Onboarding with pre-set recovery code → `advanceFromRecoveryCode()` advances to `.permissions`, no crypto calls
- Step sequence: `.welcome` → `.recoveryCode` → `.permissions` → `.complete` (PIN steps skipped)
- After `advanceFromRecoveryCode()` → `recoveryCode` is empty (zeroed for H1)
- After `requestPermissions()` + complete → `onboardingComplete` flag is set
- `skipToPermissions()` → `currentStep` is `.permissions` immediately (no welcome/recovery screens)
- `skipToPermissions()` + `requestPermissions()` + complete → `onboardingComplete` flag is set

**Verify:** `xcodebuild test -scheme Witness` — onboarding tests pass

---

## Section 3: Recovery Code Entry UI (iOS-R1)

### 3.1 Add RecoveryCodeEntryViewModel

**Depends on:** 1.2
**Files:** `Witness/Recovery/RecoveryCodeEntryViewModel.swift` (NEW), `WitnessTests/RecoveryCodeEntryTests.swift` (NEW)

View model for the recovery code entry flow. Manages:
- Text input (raw 53-char string, accept paste)
- Local check-character validation before network call
- Blob fetch + vault restore sequence

States: `.idle`, `.loading`, `.error(String)`

No `.success` state needed — when vault init succeeds, `vaultManager.state` transitions to `.ready`, which triggers ContentView re-routing to MainAppView automatically (see VaultState Enum section).

Properties:
- `@Published var codeInput: String` — raw input from user
- `@Published var state: RecoveryEntryState`

Dependencies (injected):
- `apiClient: APIClientProtocol`
- `tokenProvider: TokenProviderProtocol` (for access tokens — uses existing pattern)
- `tokenManager: TokenManager` (for `getUserId()` — returns userId stored in Keychain during login)
- `vaultManager: VaultManager`

Method: `submitCode()` async
1. Set state = `.loading`
2. Strip whitespace/dashes from input → raw code (should be 53 chars)
3. Validate via `validateRecoveryCode(code:)` (Rust FFI) → if false, set state = `.error("Invalid code format")`
4. Get access token via `tokenProvider.getFreshToken()`
5. Derive blob_auth_token: `deriveBlobAuthToken(code: rawCode)` → base64url encode via `Data.base64urlEncodedString()`
6. Exchange: `apiClient.exchangeBlobAuthToken(blobAuthToken:accessToken:)` → `TempTokenResponse`
7. Fetch blob: `apiClient.getRecoveryBlobs(accessToken:tempToken:)` → `RecoveryBlobsResponse`
8. Check `library_key_blob` is non-nil (if nil → `.error("No recovery data found on server")`)
9. Base64-decode the blob (standard base64 — backend stores blobs in standard base64)
10. Get userId via `tokenManager.getUserId()` (returns the userId stored in Keychain during login/signup)
11. Init vault: `vaultManager.initializeFromRecovery(blob:recoveryCode:userId:)` → `.ready`
12. Zero sensitive state: `codeInput = ""` (clear recovery code from published property — H1 consistency)
13. Set state = `.idle` (ContentView auto-routes on vault state change — see VaultState Enum section)

**Zeroing note:** The `blob_auth_token` base64url string (step 5) is passed as a Swift String to the API client — it cannot be reliably zeroed (String is a value type, copied into URLRequest). This is acceptable because the token is sent over the network anyway (TLS protects in transit) and has a 5-minute TTL on the server. The recovery code in `codeInput` IS zeroed (step 12) because it is the long-lived root secret.

Error handling: each step can fail. On failure, set state = `.error(message)` with a user-friendly message per D15/D24 (log error type via `os.log`, show generic message). User can retry (tap submit again — resets to `.loading`).

**Test scenarios:** (`WitnessTests/RecoveryCodeEntryTests.swift`)
- Valid code + mock API success → vault is `.ready`
- Invalid check character → error "Invalid code format", no API calls made
- Code too short (< 53 chars) → error before API call
- Blob auth exchange returns 401 → error "Invalid recovery code"
- Server has no blob (library_key_blob is null) → error "No recovery data found"
- Wrong recovery code (vault init throws) → error "Could not decrypt — check your code"
- Paste with spaces/dashes → stripped before validation, accepted

**Verify:** `xcodebuild test -scheme Witness` — recovery entry tests pass

---

### 3.2 Add RecoveryCodeEntryView

**Depends on:** 3.1
**Files:** `Witness/Recovery/RecoveryCodeEntryView.swift` (NEW)

SwiftUI view for recovery code entry. Simple, focused UI:

Layout:
- Title: "Enter your recovery code"
- Subtitle: "This is the code you saved when you set up this account"
- Large monospace `TextField` for code input
- Submit button (disabled when input is empty or state is `.loading`)
- Error message text (red, below input) when state is `.error`
- `ProgressView` during `.loading`

Standard code-entry TextField configuration (no autocorrect, monospace font). Accept paste of full 53-char code.

On submit, call `viewModel.submitCode()`.

On success, the parent ContentView automatically routes to MainAppView because vaultState transitions to `.ready` (no explicit navigation needed).

**Test scenarios:** (visual/manual — SwiftUI views tested via routing)
- Code paste → displays formatted with spaces
- Tap submit with valid code → loading indicator → success → navigates to main app
- Tap submit with invalid code → error message shown
- Retry after error → clears error, retries

**Verify:** Build and run on simulator. Manual test of paste + submit.

---

### 3.3 Wire RecoveryCodeEntryView into ContentView routing

**Depends on:** 2.2, 3.2
**Files:** `Witness/ContentView.swift`

Add the RecoveryCodeEntryView to the ContentView routing. This is largely done in subtask 2.2 (the routing restructure). This subtask wires the actual view.

The `RecoveryCodeEntryViewModel` was created in ContentView.init() (subtask 2.2). Wire it into the `.needsRecoveryCode` routing branch.

When recovery succeeds, VaultManager.state transitions to `.ready`, which (via the Combine subscription in AuthViewModel) updates `vaultState`, which triggers ContentView to re-evaluate and route to MainAppView.

**Test scenarios:** (manual)
- Login on simulator with no CacheBundle → recovery code entry screen appears
- Enter correct code → vault restores → main app shown
- Enter wrong code → error shown, can retry

**Verify:** Full round-trip on simulator: signup on device A (get code) → clear Keychain → login → enter code → main app

---

## Testing Strategy

- **Unit tests**: Response model decoding, API client methods (mock APIClientProtocol), AuthViewModel signup with recovery fields, RecoveryCodeEntryViewModel state transitions, onboarding step sequence
- **Integration test**: Recovery code → deriveBlobAuthToken → base64url encode → SHA-256 hex hash, using a fixed recovery code as input. Verify the hex hash matches an expected value computed independently (e.g., from Rust tests or manual computation). This catches encoding mismatches between iOS and backend.
- **Manual verification**:
  1. Fresh signup → onboarding shows recovery code → record video → restart → video plays
  2. Clear Keychain → login → recovery code entry → enter code → vault restores → video plays
  3. Wrong code → error message → correct code → success

## Risks and Mitigations

| Risk | Mitigation |
|------|------------|
| SHA-256 hash mismatch between iOS and backend (encoding difference) | Integration test with fixed test vector: derive token, base64url encode, hash, compare to expected |
| Base64 vs base64url encoding confusion | Explicit `Data.base64urlEncodedString()` extension. Used in both signup (hash computation) and recovery (token exchange). Single source of truth. |
| Routing change breaks existing users | Existing users have `shouldShowOnboarding=false` and CacheBundle in Keychain — they route straight to MainAppView per the routing table |
| Recovery code not visible long enough for user to save | Onboarding recovery code screen blocks until user explicitly acknowledges — existing UX pattern preserved |
| Post-signup vault init failure | Server has valid recovery data. User can recover via RecoveryCodeEntryView on next login. Don't overwrite server data by re-generating. |
| Backend not deployed with recovery endpoints | Deploy backend before testing recovery flow. Local vault persistence works regardless. |

## Deployment Dependency

Before acceptance testing the recovery flow, deploy the backend:
```bash
cd witness-validation/backend
npx wrangler d1 migrations apply witness-db --remote  # Apply migration 016
npx wrangler deploy                                    # Deploy Workers
```

Verify: `curl -s -o /dev/null -w "%{http_code}" https://api.witness.video/recovery/blobs/auth -X POST -H "Content-Type: application/json" -d '{}' -H "Authorization: Bearer fake"` → should return 400 (not 404).
