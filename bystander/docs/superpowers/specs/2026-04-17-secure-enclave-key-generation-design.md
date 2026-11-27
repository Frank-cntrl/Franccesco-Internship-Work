# Secure Enclave Key Generation — Design Spec

**Date:** 2026-04-17
**Status:** Approved for planning
**Phase:** Foundation only (phase A from the scoping discussion)

---

## Goal

Prove that the React Native app can generate, persist, retrieve, and delete a P-256 keypair inside the iPhone's Secure Enclave via a custom native module. No signing, no encryption, no ECDH. The deliverable is a working native bridge and a dev-only UI that lets us verify key lifecycle end-to-end on a physical device.

This is the first of several phases building toward real video encryption. Later phases will add signing, ECDH, envelope encryption, streaming encryption, recipient keys, and recovery — each as its own spec.

---

## Non-Goals

- Signing, signature verification, or attestation.
- Any form of encryption or decryption.
- ECDH key agreement or derived symmetric keys.
- Envelope encryption or recipient key wrapping.
- Recovery, key rotation, or key escrow.
- Android support.
- Biometric gating on key use (device-unlock only for this phase).
- Production UI for surfacing keys to end users — the key lives in the dev harness only.
- TurboModules / new-architecture RN codegen — legacy bridge API is fine for a three-method module.

---

## Architecture

**Approach:** plain Objective-C RN native module, no off-the-shelf libraries. Uses Apple's `Security.framework` directly (`SecKeyCreateRandomKey`, `SecItemAdd`, `SecItemCopyMatching`, `SecItemDelete`).

Three-method surface exposed to JS:

| Method | Returns | Notes |
|---|---|---|
| `generateKey()` | `{ backend, keyId, publicKey }` | Idempotent — returns existing key if one exists |
| `getKey()` | Same, or `null` | Reads current state |
| `deleteKey()` | `void` | Removes the Keychain item |

Simulator handling: **hard error** with code `SE_UNAVAILABLE`. No software fallback. Forces physical-device testing, which matches production behavior.

---

## File Structure

```
apps/mobile/
├── ios/mobile/
│   ├── SecureEnclave.h         # new — RCT_EXTERN_MODULE declarations
│   └── SecureEnclave.m         # new — implementation (~120 LOC)
├── src/
│   ├── crypto/
│   │   └── secureEnclave.ts    # new — TS wrapper over NativeModules.SecureEnclave
│   ├── screens/dev/
│   │   └── SecureEnclaveTestScreen.tsx  # new — dev-only UI
│   ├── dev/
│   │   └── ScreenPicker.tsx    # modified — add "Dev tools" group
│   └── navigation/
│       ├── RootNavigator.tsx   # modified — register SecureEnclaveTestScreen
│       └── types.ts            # modified — add route to RootStackParamList
```

No changes to `apps/dashboard` or `packages/tokens`.

---

## Native Module (iOS)

### Key attributes

The key is created with these Security-framework attributes:

```objc
SecAccessControlRef access = SecAccessControlCreateWithFlags(
    kCFAllocatorDefault,
    kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
    kSecAccessControlPrivateKeyUsage,
    &error);

NSDictionary *attrs = @{
    (id)kSecAttrKeyType:        (id)kSecAttrKeyTypeECSECPrimeRandom,
    (id)kSecAttrKeySizeInBits:  @256,
    (id)kSecAttrTokenID:        (id)kSecAttrTokenIDSecureEnclave,
    (id)kSecPrivateKeyAttrs: @{
        (id)kSecAttrIsPermanent:    @YES,
        (id)kSecAttrApplicationTag: [kApplicationTag dataUsingEncoding:NSUTF8StringEncoding],
        (id)kSecAttrAccessControl:  (__bridge id)access,
    },
};
```

`kApplicationTag` is the constant string `video.bystander.witness.deviceKey`.

Implications:
- The private key lives in the Secure Enclave. The app never sees its bytes, only a `SecKeyRef`.
- `WhenUnlockedThisDeviceOnly` means the key is unusable while the phone is locked, and is never synced to iCloud Keychain. New iPhone = new key.
- `PrivateKeyUsage` permits sign/ECDH operations (for later phases); private-key bytes cannot be exported.
- iOS wipes the Keychain item on app uninstall, so the key does not survive reinstall.

### Key lookup

```objc
NSDictionary *query = @{
    (id)kSecClass:              (id)kSecClassKey,
    (id)kSecAttrKeyType:        (id)kSecAttrKeyTypeECSECPrimeRandom,
    (id)kSecAttrApplicationTag: [kApplicationTag dataUsingEncoding:NSUTF8StringEncoding],
    (id)kSecReturnRef:          @YES,
};
SecKeyRef existingKey = NULL;
OSStatus status = SecItemCopyMatching((__bridge CFDictionaryRef)query, (CFTypeRef *)&existingKey);
```

`generateKey()` uses this query first; if a key exists it returns the existing public key instead of creating a new one.

### Public key extraction

```objc
SecKeyRef publicKey = SecKeyCopyPublicKey(privateKey);
CFDataRef data = SecKeyCopyExternalRepresentation(publicKey, &error);
// data is 65 bytes: 0x04 || X (32 bytes) || Y (32 bytes) — uncompressed P-256 point
// Return as hex string (130 chars)
```

### Error codes

Rejected Promise codes:

| Code | When |
|---|---|
| `SE_UNAVAILABLE` | `SecKeyCreateRandomKey` with `kSecAttrTokenIDSecureEnclave` failed (simulator, rare hardware) |
| `SE_GENERATION_FAILED` | Key generation failed for other reasons |
| `SE_KEYCHAIN_ERROR` | `SecItemAdd` / `SecItemCopyMatching` returned non-success OSStatus |
| `SE_DELETE_FAILED` | `SecItemDelete` returned non-success OSStatus on an existing key |

Messages include the underlying `OSStatus` code when applicable.

---

## JavaScript Interface

`apps/mobile/src/crypto/secureEnclave.ts`:

```ts
import { NativeModules } from 'react-native';

const { SecureEnclave } = NativeModules;

export type KeyBackend = 'secure-enclave';

export type DeviceKey = {
  backend: KeyBackend;
  keyId: string;       // always 'video.bystander.witness.deviceKey' for now
  publicKey: string;   // hex-encoded uncompressed P-256 point: 0x04 || X || Y → 130 hex chars
};

export async function generateKey(): Promise<DeviceKey> {
  return SecureEnclave.generateKey();
}

export async function getKey(): Promise<DeviceKey | null> {
  return SecureEnclave.getKey();
}

export async function deleteKey(): Promise<void> {
  return SecureEnclave.deleteKey();
}
```

Public key is hex, not base64 — cheaper to eyeball in the dev UI.

The `KeyBackend` type is a single-member union today (`'secure-enclave'`) rather than being removed, so a future phase that introduces a software backend can extend it without breaking consumers.

---

## Dev Harness UI

### Screen

`apps/mobile/src/screens/dev/SecureEnclaveTestScreen.tsx` — single-purpose screen with:

- **State display:** backend (green pill when `secure-enclave`, red when unavailable), keyId, publicKey (monospace hex, wraps).
- **Three buttons:** Generate key · Refresh · Delete key.
- **Error area:** displays the last rejection code (red) or clears on success.

On mount: calls `getKey()`. No auto-generate — user taps "Generate" explicitly.

Layout is a simple `SafeAreaView` with `ScrollView`, using tokens from `@bystander/tokens`. Consistent with the other dev-only screens — no navigation chrome beyond a "← back" affordance.

### Picker integration

`apps/mobile/src/dev/ScreenPicker.tsx` gets a new group:

```ts
{
  group: 'Dev tools',
  items: [
    {
      label: 'Secure Enclave test',
      action: (nav) => nav.dispatch(CommonActions.navigate('SecureEnclaveTest')),
    },
  ],
}
```

### Root navigator

`SecureEnclaveTestScreen` is registered as a root-level route (not inside tabs), so the dev picker can navigate to it from any app state. `RootStackParamList` gains `SecureEnclaveTest: undefined`.

---

## Build & Dependencies

- No new npm packages.
- No new pods.
- `Security.framework` is implicitly linked to all iOS targets, but we'll add it explicitly in Xcode to make the dependency visible.
- No changes to the Podfile.
- No changes to the char_traits shim from the TestFlight fix.

---

## Verification

Verification is manual, on a **physical iPhone via TestFlight or Xcode Run-on-device**. Simulator verification is ancillary.

### Required checks

1. **Fresh install — no key.** Install fresh, open dev picker → Dev tools → Secure Enclave. Shows "No key yet."
2. **Generate.** Tap "Generate key." Shows `backend: secure-enclave`, `keyId: video.bystander.witness.deviceKey`, `publicKey:` 130-hex-char value starting with `04`.
3. **Idempotent generation.** Tap "Generate key" again. Same public key displayed.
4. **Persistence.** Force-quit the app, relaunch, open the test screen. State auto-loads via `getKey()` on mount. Same public key as before.
5. **Delete.** Tap "Delete key." State clears to "No key yet."
6. **Regenerate after delete.** Tap "Generate key." Public key is different from step 2.
7. **Uninstall wipes the key.** Uninstall and reinstall. State shows "No key yet."
8. **Simulator shows error.** Open the same screen on iOS Simulator. Shows `SE_UNAVAILABLE` error; app does not crash.

### Build checks

- `pnpm --filter @bystander/mobile typecheck` passes.
- Debug and Release iOS builds succeed via `xcodebuild`.
- Archive + TestFlight upload succeeds.

### Out of scope

- Unit tests (no meaningful logic to unit-test beyond the native bridge, which is better covered by the manual verification above).
- Instrumented tests on Android (iOS-only phase).
- Performance measurement (a P-256 key generation on SE is ~50 ms; not worth measuring yet).
- Recovering from edge cases like "Keychain locked mid-generation" (rare; out of scope for a foundation test).

---

## Known Gaps Documented for Later Phases

- **App uninstall wipes the key.** Users lose access to previously encrypted footage after a reinstall. Future phase: add a recovery flow (key escrow with a user-chosen recovery code) before real videos are encrypted.
- **No key rotation.** The application tag is fixed. Future phase: support multiple keys with different tags, migrate old data.
- **No attestation / device identity.** The key can't yet prove "this device generated this." Future phase: add signing.
- **No biometric gating.** Someone with an unlocked phone can use the key. Future phase: introduce a separate "sensitive actions" key with `.biometryCurrentSet` policy.
- **Simulator has no path forward.** Devs can't test this feature on simulator. If that becomes painful, a later phase can add an opt-in software fallback behind a debug flag — but production must always refuse non-SE keys.

---

## Open Questions

None blocking. Minor items that may surface during implementation:

- Exact `Security.framework` linking path in Xcode may need adjustment depending on current build phase ordering. Implementation will handle inline.
- Whether the "Dev tools" group in the ScreenPicker should appear above or below the existing flow groups. Will default to below (adds least visual disruption to existing picker layout).
