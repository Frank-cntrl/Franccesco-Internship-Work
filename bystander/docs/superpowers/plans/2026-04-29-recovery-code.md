# Recovery Code Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a 12-word BIP39 recovery code generated at first-launch onboarding, attached as an extra recipient on every uploaded video, so the user can decrypt their videos on a future device.

**Architecture:** Hybrid — JS owns BIP39 mnemonic generation/parsing (`@scure/bip39`) and P-256 keypair derivation from seed (`@noble/curves`). Native Swift gains one new function (`unwrapKeyWithRawPriv`) that mirrors the existing SE-based unwrap path but takes a raw 32-byte P-256 scalar instead of an SE-bound `SecKey`, and one helper (`saveMnemonicToKeychain`) for the optional iCloud Keychain save. Every upload reads the cached `recoveryPub` from AsyncStorage and adds it to the recipients list — no server-side changes required.

**Tech Stack:** React Native 0.75 (bare), TypeScript, Swift + CryptoKit, AsyncStorage, `@scure/bip39`, `@noble/curves`, Jest.

**Spec:** `docs/specs/2026-04-29-recovery-code-design.md`.

---

## File Map

**New files:**
- `apps/mobile/src/crypto/recovery.ts` — BIP39 generation, derivation, validation
- `apps/mobile/src/crypto/recovery.test.ts` — Jest unit tests for the above
- `apps/mobile/src/crypto/recoveryStore.ts` — AsyncStorage helpers for `recovery.pub` and `recovery.onboarded`
- `apps/mobile/src/crypto/recoveryStore.test.ts` — Jest unit tests
- `apps/mobile/src/crypto/recoveryUnwrap.ts` — TS wrapper around the new native unwrap function
- `apps/mobile/src/screens/recovery/RecoveryWelcomeScreen.tsx` — O1
- `apps/mobile/src/screens/recovery/ShowMnemonicScreen.tsx` — O2
- `apps/mobile/src/screens/recovery/ConfirmMnemonicScreen.tsx` — O3
- `apps/mobile/src/screens/recovery/RecoveryEnterScreen.tsx` — R1
- `apps/mobile/src/screens/recovery/RecoveryVideosScreen.tsx` — R2

**Modified files:**
- `apps/mobile/package.json` — add `@scure/bip39`, `@noble/curves`
- `apps/mobile/ios/mobile/CryptoCoreImpl.swift` — add `unwrapKeyWithRawPriv` and `saveMnemonicToKeychain`
- `apps/mobile/ios/mobile/CryptoCore.m` — bridge declarations for the two new methods
- `apps/mobile/src/crypto/uploadFlow.ts` — auto-append `recoveryPub` to recipients
- `apps/mobile/src/navigation/types.ts` — add new routes
- `apps/mobile/src/navigation/RootNavigator.tsx` — add `recovery.onboarded` gate at root level
- `apps/mobile/src/dev/ScreenPicker.tsx` — add "Recover videos" entry

---

## Task 1: Install JS crypto dependencies

**Files:**
- Modify: `apps/mobile/package.json`

- [ ] **Step 1: Add the two libraries**

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
pnpm add @scure/bip39@^1.4.0 @noble/curves@^1.6.0
```

Expected: both appear in `dependencies`. The lockfile updates.

- [ ] **Step 2: Verify Jest can import them**

Run a one-off:

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
node -e "console.log(require('@scure/bip39').generateMnemonic(require('@scure/bip39/wordlists/english').wordlist, 128))"
```

Expected: 12 space-separated words.

- [ ] **Step 3: Commit**

```bash
git add apps/mobile/package.json pnpm-lock.yaml
git commit -m "chore(mobile): add @scure/bip39 and @noble/curves for recovery code"
```

---

## Task 2: BIP39 mnemonic + P-256 derivation (TDD)

**Files:**
- Create: `apps/mobile/src/crypto/recovery.ts`
- Create: `apps/mobile/src/crypto/recovery.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `apps/mobile/src/crypto/recovery.test.ts`:

```ts
import {
  generateRecoveryMnemonic,
  deriveRecoveryKeypair,
  isValidMnemonic,
} from './recovery';

describe('recovery', () => {
  test('generateRecoveryMnemonic returns 12 valid words', () => {
    const { mnemonic, pubHex } = generateRecoveryMnemonic();
    expect(mnemonic.split(' ')).toHaveLength(12);
    expect(isValidMnemonic(mnemonic)).toBe(true);
    expect(pubHex).toMatch(/^04[0-9a-f]{128}$/);
  });

  test('deriveRecoveryKeypair is deterministic', () => {
    const a = deriveRecoveryKeypair('legal winner thank year wave sausage worth useful legal winner thank yellow');
    const b = deriveRecoveryKeypair('legal winner thank year wave sausage worth useful legal winner thank yellow');
    expect(a.privHex).toEqual(b.privHex);
    expect(a.pubHex).toEqual(b.pubHex);
  });

  test('deriveRecoveryKeypair produces valid P-256 uncompressed pubkey', () => {
    const { mnemonic } = generateRecoveryMnemonic();
    const { privHex, pubHex } = deriveRecoveryKeypair(mnemonic);
    expect(privHex).toMatch(/^[0-9a-f]{64}$/);
    expect(pubHex).toMatch(/^04[0-9a-f]{128}$/);
  });

  test('different mnemonics produce different keys', () => {
    const a = deriveRecoveryKeypair('legal winner thank year wave sausage worth useful legal winner thank yellow');
    const b = deriveRecoveryKeypair('abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about');
    expect(a.privHex).not.toEqual(b.privHex);
  });

  test('isValidMnemonic accepts valid', () => {
    expect(isValidMnemonic('legal winner thank year wave sausage worth useful legal winner thank yellow')).toBe(true);
  });

  test('isValidMnemonic rejects bad checksum', () => {
    expect(isValidMnemonic('legal winner thank year wave sausage worth useful legal winner thank zoo')).toBe(false);
  });

  test('isValidMnemonic rejects unknown words', () => {
    expect(isValidMnemonic('xyzxyz winner thank year wave sausage worth useful legal winner thank yellow')).toBe(false);
  });

  test('isValidMnemonic rejects wrong length', () => {
    expect(isValidMnemonic('legal winner thank')).toBe(false);
  });

  test('deriveRecoveryKeypair throws on invalid mnemonic', () => {
    expect(() => deriveRecoveryKeypair('not a real mnemonic')).toThrow();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
npx jest src/crypto/recovery.test.ts
```

Expected: All tests fail with "Cannot find module './recovery'" or similar.

- [ ] **Step 3: Implement `recovery.ts`**

Create `apps/mobile/src/crypto/recovery.ts`:

```ts
import {
  generateMnemonic,
  mnemonicToSeedSync,
  validateMnemonic,
} from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english';
import { secp256r1 } from '@noble/curves/p256';
import { bytesToHex, hexToBytes } from '@noble/curves/abstract/utils';

/**
 * Generate a fresh 12-word BIP39 mnemonic and the P-256 public key derived
 * from it. The caller is responsible for showing `mnemonic` to the user once
 * and persisting only `pubHex` afterwards.
 */
export function generateRecoveryMnemonic(): { mnemonic: string; pubHex: string } {
  const mnemonic = generateMnemonic(wordlist, 128); // 128 bits = 12 words
  const { pubHex } = deriveRecoveryKeypair(mnemonic);
  return { mnemonic, pubHex };
}

/**
 * Deterministically derive the recovery P-256 keypair from a 12-word BIP39
 * mnemonic. Throws if the mnemonic is invalid (bad checksum, unknown words,
 * or wrong length).
 */
export function deriveRecoveryKeypair(mnemonic: string): {
  privHex: string;
  pubHex: string;
} {
  const trimmed = mnemonic.trim().replace(/\s+/g, ' ');
  if (!validateMnemonic(trimmed, wordlist)) {
    throw new Error('Invalid recovery mnemonic');
  }
  const seed = mnemonicToSeedSync(trimmed); // 64 bytes
  // Take first 32 bytes, reduce mod n to get a valid scalar in [1, n-1].
  const seedBigInt = bytesToBigInt(seed.slice(0, 32));
  const n = secp256r1.CURVE.n;
  let priv = seedBigInt % n;
  if (priv === 0n) priv = 1n;
  const privBytes = bigIntToBytes(priv, 32);
  const privHex = bytesToHex(privBytes);
  const pubBytes = secp256r1.getPublicKey(privBytes, false); // false = uncompressed
  const pubHex = bytesToHex(pubBytes);
  return { privHex, pubHex };
}

/**
 * True if the string is a syntactically and checksum-valid BIP39 12-word
 * mnemonic from the English wordlist. Whitespace-tolerant.
 */
export function isValidMnemonic(s: string): boolean {
  const trimmed = s.trim().replace(/\s+/g, ' ');
  if (trimmed.split(' ').length !== 12) return false;
  return validateMnemonic(trimmed, wordlist);
}

function bytesToBigInt(b: Uint8Array): bigint {
  let n = 0n;
  for (const v of b) n = (n << 8n) | BigInt(v);
  return n;
}

function bigIntToBytes(n: bigint, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let v = n;
  for (let i = length - 1; i >= 0; i--) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

export { hexToBytes };
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
npx jest src/crypto/recovery.test.ts
```

Expected: 9 tests pass.

- [ ] **Step 5: Run typecheck**

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
pnpm typecheck
```

Expected: clean.

- [ ] **Step 6: Commit**

```bash
git add apps/mobile/src/crypto/recovery.ts apps/mobile/src/crypto/recovery.test.ts
git commit -m "feat(mobile/crypto): BIP39 mnemonic + P-256 derivation for recovery"
```

---

## Task 3: AsyncStorage helpers for recovery state (TDD)

**Files:**
- Create: `apps/mobile/src/crypto/recoveryStore.ts`
- Create: `apps/mobile/src/crypto/recoveryStore.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `apps/mobile/src/crypto/recoveryStore.test.ts`:

```ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getRecoveryPub,
  setRecoveryPub,
  hasOnboardedRecovery,
  markRecoveryOnboarded,
  clearRecoveryState,
} from './recoveryStore';

beforeEach(async () => {
  await AsyncStorage.clear();
});

test('getRecoveryPub returns null when nothing is stored', async () => {
  expect(await getRecoveryPub()).toBeNull();
});

test('setRecoveryPub then getRecoveryPub round-trips', async () => {
  await setRecoveryPub('04ab12');
  expect(await getRecoveryPub()).toBe('04ab12');
});

test('hasOnboardedRecovery is false initially, true after marking', async () => {
  expect(await hasOnboardedRecovery()).toBe(false);
  await markRecoveryOnboarded();
  expect(await hasOnboardedRecovery()).toBe(true);
});

test('clearRecoveryState wipes both keys', async () => {
  await setRecoveryPub('04ab');
  await markRecoveryOnboarded();
  await clearRecoveryState();
  expect(await getRecoveryPub()).toBeNull();
  expect(await hasOnboardedRecovery()).toBe(false);
});
```

- [ ] **Step 2: Add a Jest mock for AsyncStorage if not already present**

Check `apps/mobile/jest.config.js`. If there is no `setupFiles` entry mocking AsyncStorage, add one:

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
cat jest.config.js
```

If `setupFiles` is missing, add a mock file:

```bash
mkdir -p apps/mobile/jest
```

Create `apps/mobile/jest/setup.ts`:

```ts
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
```

Edit `apps/mobile/jest.config.js` to include:

```js
setupFiles: ['<rootDir>/jest/setup.ts'],
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
npx jest src/crypto/recoveryStore.test.ts
```

Expected: FAIL with "Cannot find module './recoveryStore'".

- [ ] **Step 4: Implement `recoveryStore.ts`**

Create `apps/mobile/src/crypto/recoveryStore.ts`:

```ts
import AsyncStorage from '@react-native-async-storage/async-storage';

const PUB_KEY = 'recovery.pub';
const ONBOARDED_KEY = 'recovery.onboarded';

export async function getRecoveryPub(): Promise<string | null> {
  return AsyncStorage.getItem(PUB_KEY);
}

export async function setRecoveryPub(pubHex: string): Promise<void> {
  await AsyncStorage.setItem(PUB_KEY, pubHex);
}

export async function hasOnboardedRecovery(): Promise<boolean> {
  const v = await AsyncStorage.getItem(ONBOARDED_KEY);
  return v === '1';
}

export async function markRecoveryOnboarded(): Promise<void> {
  await AsyncStorage.setItem(ONBOARDED_KEY, '1');
}

export async function clearRecoveryState(): Promise<void> {
  await AsyncStorage.multiRemove([PUB_KEY, ONBOARDED_KEY]);
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
npx jest src/crypto/recoveryStore.test.ts
```

Expected: 4 tests pass.

- [ ] **Step 6: Commit**

```bash
git add apps/mobile/src/crypto/recoveryStore.ts apps/mobile/src/crypto/recoveryStore.test.ts apps/mobile/jest.config.js apps/mobile/jest/setup.ts
git commit -m "feat(mobile/crypto): AsyncStorage helpers for recovery state"
```

---

## Task 4: Add `unwrapKeyWithRawPriv` to native CryptoCore

**Files:**
- Modify: `apps/mobile/ios/mobile/CryptoCoreImpl.swift`
- Modify: `apps/mobile/ios/mobile/CryptoCore.m`
- Create: `apps/mobile/src/crypto/recoveryUnwrap.ts`

This task uses **manual smoke testing** rather than TDD because there's no native test rig wired into this project. The smoke test is a JS round-trip: derive a recovery key from a mnemonic, encrypt a video with the recovery pubkey as a recipient, then unwrap the content key with the raw recovery priv and verify the unwrapped K matches what was wrapped.

- [ ] **Step 1: Read the existing `decryptFile` flow to confirm the wrap layout**

```bash
grep -n "func decryptFileWith" /Users/franccescopetta/Desktop/bystander/apps/mobile/ios/mobile/CryptoCoreImpl.swift
grep -n "func ecdh" /Users/franccescopetta/Desktop/bystander/apps/mobile/ios/mobile/CryptoCoreImpl.swift
grep -n "private func hkdfKEK" /Users/franccescopetta/Desktop/bystander/apps/mobile/ios/mobile/CryptoCoreImpl.swift
```

Confirm: `ecdh(privKey: SecKey, peerPubKeyHex: String) -> Data`, then `hkdfKEK(sharedSecret: Data) -> SymmetricKey`, then `AES.GCM.open(SealedBox(nonce, ct, tag), using: kek)`. The KEK is the same on both sides only if HKDF inputs match byte-for-byte.

- [ ] **Step 2: Add the Swift implementation**

In `apps/mobile/ios/mobile/CryptoCoreImpl.swift`, add a new method on `CryptoCoreImpl` (place it next to the existing `decryptFile` implementation):

```swift
/// Unwrap a recipient's wrapped content key using a raw P-256 private key
/// (e.g. one derived from a BIP39 recovery mnemonic), without going through
/// the Secure Enclave.
///
/// - Parameters:
///   - privHex: 64-char lowercase hex of the raw 32-byte P-256 scalar.
///   - peerPubHex: 130-char "04..." uncompressed P-256 sender pubkey from
///     `metadata.sender_pubkey` (the same value used in the SE-based unwrap).
///   - wrapNonceB64: base64-encoded 12-byte AES-GCM nonce from the
///     recipient's `wrap_nonce` field.
///   - wrappedKeyB64: base64-encoded ciphertext+tag from the recipient's
///     `wrapped_key` field.
///   - resolve: returns `{ "keyB64": <base64 of the 32-byte content key K> }`.
@objc public func unwrapKeyWithRawPriv(
    privHex: String,
    peerPubHex: String,
    wrapNonceB64: String,
    wrappedKeyB64: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
) {
    do {
        guard let privBytes = Data(hexString: privHex), privBytes.count == 32 else {
            throw CCError.invalidInput("privHex must be 64 hex chars (32 bytes)")
        }
        let priv = try P256.KeyAgreement.PrivateKey(rawRepresentation: privBytes)

        guard let peerBytes = Data(hexString: peerPubHex), peerBytes.count == 65,
              peerBytes.first == 0x04 else {
            throw CCError.invalidInput("peerPubHex must be uncompressed P-256 (130 hex chars, leading 04)")
        }
        let peer = try P256.KeyAgreement.PublicKey(x963Representation: peerBytes)

        let shared = try priv.sharedSecretFromKeyAgreement(with: peer)
        // Convert SharedSecret to Data the same way the SE path does (it uses
        // the result of SecKeyCopyKeyExchangeResult which is the raw X
        // coordinate). CryptoKit's SharedSecret matches that under the hood;
        // calling withUnsafeBytes gives us the same 32 bytes.
        var sharedData = Data(count: 32)
        shared.withUnsafeBytes { src in
            sharedData.withUnsafeMutableBytes { dst in
                dst.copyMemory(from: UnsafeRawBufferPointer(start: src.baseAddress, count: 32))
            }
        }

        let kek = hkdfKEK(sharedSecret: sharedData)

        guard let nonceBytes = Data(base64Encoded: wrapNonceB64) else {
            throw CCError.invalidInput("wrapNonceB64 not base64")
        }
        guard let wrapped = Data(base64Encoded: wrappedKeyB64) else {
            throw CCError.invalidInput("wrappedKeyB64 not base64")
        }
        guard wrapped.count >= Self.TAG_LEN else {
            throw CCError.keyUnwrapFailed("wrapped key too short")
        }
        let ct = wrapped.prefix(wrapped.count - Self.TAG_LEN)
        let tag = wrapped.suffix(Self.TAG_LEN)
        let nonce = try AES.GCM.Nonce(data: nonceBytes)
        let box = try AES.GCM.SealedBox(nonce: nonce, ciphertext: ct, tag: tag)
        let key = try AES.GCM.open(box, using: kek)

        resolve(["keyB64": key.base64EncodedString()])
    } catch let e as CCError {
        reject(e.code, e.message, nil)
    } catch {
        reject("UNWRAP_FAILED", error.localizedDescription, error)
    }
}
```

If `Data(hexString:)` does not exist as an extension in this file, also add at the bottom (above the final `}` of the file or in a dedicated extension area — match the existing style):

```swift
private extension Data {
    init?(hexString: String) {
        let cleaned = hexString.lowercased()
        guard cleaned.count % 2 == 0 else { return nil }
        var data = Data(capacity: cleaned.count / 2)
        var i = cleaned.startIndex
        while i < cleaned.endIndex {
            let next = cleaned.index(i, offsetBy: 2)
            guard let byte = UInt8(cleaned[i..<next], radix: 16) else { return nil }
            data.append(byte)
            i = next
        }
        self = data
    }
}
```

(If a `Data(hexString:)` extension already exists somewhere in the codebase, reuse it and skip this addition.)

- [ ] **Step 3: Add the bridge declaration**

In `apps/mobile/ios/mobile/CryptoCore.m`, add to the `@implementation CryptoCore` block (after the existing `concatFiles` block, before `@end`):

```objc
RCT_EXPORT_METHOD(unwrapKeyWithRawPriv:(NSString *)privHex
                  peerPubHex:(NSString *)peerPubHex
                  wrapNonceB64:(NSString *)wrapNonceB64
                  wrappedKeyB64:(NSString *)wrappedKeyB64
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] unwrapKeyWithRawPrivWithPrivHex:privHex
                                                peerPubHex:peerPubHex
                                              wrapNonceB64:wrapNonceB64
                                             wrappedKeyB64:wrappedKeyB64
                                                  resolver:resolve
                                                  rejecter:reject];
}
```

- [ ] **Step 4: Build in Xcode**

Open `apps/mobile/ios/mobile.xcworkspace` in Xcode. Select the `mobile` scheme, the user's iPhone as the destination, and Build (Cmd+B). Fix any errors before proceeding.

Expected: build succeeds.

- [ ] **Step 5: Add the JS wrapper**

Create `apps/mobile/src/crypto/recoveryUnwrap.ts`:

```ts
import { NativeModules } from 'react-native';

const { CryptoCore } = NativeModules as {
  CryptoCore: {
    unwrapKeyWithRawPriv(
      privHex: string,
      peerPubHex: string,
      wrapNonceB64: string,
      wrappedKeyB64: string,
    ): Promise<{ keyB64: string }>;
  };
};

/**
 * Unwrap a recipient's wrapped content key using a raw P-256 private key
 * (typically derived from a BIP39 recovery mnemonic). Returns the unwrapped
 * 32-byte content key K as base64.
 */
export async function unwrapKeyWithRawPriv(args: {
  privHex: string;
  peerPubHex: string;
  wrapNonceB64: string;
  wrappedKeyB64: string;
}): Promise<{ keyB64: string }> {
  return CryptoCore.unwrapKeyWithRawPriv(
    args.privHex,
    args.peerPubHex,
    args.wrapNonceB64,
    args.wrappedKeyB64,
  );
}
```

- [ ] **Step 6: Smoke test from JS — write a temporary test screen path**

Add a temporary test inside the existing `CryptoTestScreen.tsx` (the "Crypto Core round-trip" entry in the dev picker). Add a button "Recovery wrap+unwrap" that does:

```ts
import { generateRecoveryMnemonic, deriveRecoveryKeypair } from '../../crypto/recovery';
import { encryptFile, tempPath, writeRandomFile, readTextFile, deleteFile } from '../../crypto/cryptoCore';
import { unwrapKeyWithRawPriv } from '../../crypto/recoveryUnwrap';
import { getKey } from '../../crypto/secureEnclave';

async function smokeTestRecoveryUnwrap(): Promise<string> {
  const seKey = await getKey();
  if (!seKey) throw new Error('No SE key — generate it first');
  const { mnemonic, pubHex: recoveryPub } = generateRecoveryMnemonic();
  const { privHex: recoveryPriv } = deriveRecoveryKeypair(mnemonic);
  const plain = await tempPath('.plain');
  const cipher = await tempPath('.enc');
  await writeRandomFile(plain, 1024);
  const enc = await encryptFile({
    plaintextPath: plain,
    ciphertextPath: cipher,
    recipients: [
      { label: 'self', recipientPublicKeyHex: seKey.publicKey },
      { label: 'recovery', recipientPublicKeyHex: recoveryPub },
    ],
  });
  const recoveryEntry = enc.metadata.recipients.find(r => r.label === 'recovery');
  if (!recoveryEntry) throw new Error('recovery recipient missing in metadata');
  const { keyB64 } = await unwrapKeyWithRawPriv({
    privHex: recoveryPriv,
    peerPubHex: enc.metadata.sender_pubkey,
    wrapNonceB64: recoveryEntry.wrap_nonce,
    wrappedKeyB64: recoveryEntry.wrapped_key,
  });
  await deleteFile(plain);
  await deleteFile(cipher);
  return `OK — unwrapped K (${keyB64.length} chars)`;
}
```

Wire a `<Pressable>` button onto the screen that runs this and shows the result. (Remove this button at the end of Task 4 — it's smoke-test scaffolding, not shipping code.)

- [ ] **Step 7: Run the smoke test on device**

Reload the app (Cmd+R in Metro). Open `Dev tools → Crypto Core round-trip`. Tap the new "Recovery wrap+unwrap" button. Expected: green "OK" with a key length of 44 chars (base64 of 32 bytes).

If it fails: most likely cause is shared-secret encoding mismatch. Compare `hkdfKEK` inputs by adding a log statement printing `sharedData.base64EncodedString()` in both `decryptFileWith…` and the new `unwrapKeyWithRawPriv` path with the same inputs. They must match byte-for-byte.

- [ ] **Step 8: Remove the smoke-test button from `CryptoTestScreen.tsx`**

Revert the changes to `CryptoTestScreen.tsx` — keep the `recoveryUnwrap.ts` and native changes.

```bash
cd /Users/franccescopetta/Desktop/bystander
git diff apps/mobile/src/screens/dev/CryptoTestScreen.tsx
git checkout -- apps/mobile/src/screens/dev/CryptoTestScreen.tsx
```

(If `CryptoTestScreen.tsx` was already untracked or had unrelated unstaged changes, manually edit it back instead of `git checkout`.)

- [ ] **Step 9: Run typecheck**

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
pnpm typecheck
```

Expected: clean.

- [ ] **Step 10: Commit**

```bash
git add apps/mobile/ios/mobile/CryptoCoreImpl.swift apps/mobile/ios/mobile/CryptoCore.m apps/mobile/src/crypto/recoveryUnwrap.ts
git commit -m "feat(mobile/crypto): unwrapKeyWithRawPriv for recovery key decrypt"
```

---

## Task 5: Add `saveMnemonicToKeychain` to native CryptoCore

**Files:**
- Modify: `apps/mobile/ios/mobile/CryptoCoreImpl.swift`
- Modify: `apps/mobile/ios/mobile/CryptoCore.m`
- Create: `apps/mobile/src/crypto/recoveryKeychain.ts`

- [ ] **Step 1: Add the Swift implementation**

In `CryptoCoreImpl.swift`, add:

```swift
/// Save the recovery mnemonic to iCloud Keychain as a synchronizable
/// generic password. The app does not read this back — it exists so the
/// user can find it via Settings or another device on the same iCloud
/// account.
@objc public func saveMnemonicToKeychain(
    mnemonic: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
) {
    guard let data = mnemonic.data(using: .utf8) else {
        reject("KEYCHAIN_BAD_INPUT", "mnemonic not utf8", nil)
        return
    }

    let service = "video.bystander.witness.recovery"
    let account = "recovery-code"

    // Delete any existing item under this account first, so save is idempotent.
    let deleteQuery: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: service,
        kSecAttrAccount as String: account,
        kSecAttrSynchronizable as String: kSecAttrSynchronizableAny,
    ]
    SecItemDelete(deleteQuery as CFDictionary)

    let addQuery: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: service,
        kSecAttrAccount as String: account,
        kSecAttrSynchronizable as String: kCFBooleanTrue!,
        kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock,
        kSecValueData as String: data,
    ]
    let status = SecItemAdd(addQuery as CFDictionary, nil)
    if status == errSecSuccess {
        resolve(["saved": true])
    } else {
        reject("KEYCHAIN_SAVE_FAILED", "OSStatus=\(status)", nil)
    }
}
```

- [ ] **Step 2: Add the bridge declaration**

In `CryptoCore.m`, add (before `@end`):

```objc
RCT_EXPORT_METHOD(saveMnemonicToKeychain:(NSString *)mnemonic
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] saveMnemonicToKeychainWithMnemonic:mnemonic
                                                     resolver:resolve
                                                     rejecter:reject];
}
```

- [ ] **Step 3: Add the JS wrapper**

Create `apps/mobile/src/crypto/recoveryKeychain.ts`:

```ts
import { NativeModules } from 'react-native';

const { CryptoCore } = NativeModules as {
  CryptoCore: {
    saveMnemonicToKeychain(mnemonic: string): Promise<{ saved: boolean }>;
  };
};

/**
 * Save the recovery mnemonic to iCloud Keychain. The app never reads this
 * back. Used during onboarding to give the user a one-tap "save it
 * somewhere" option.
 */
export async function saveMnemonicToKeychain(mnemonic: string): Promise<boolean> {
  try {
    const { saved } = await CryptoCore.saveMnemonicToKeychain(mnemonic);
    return saved;
  } catch {
    return false;
  }
}
```

- [ ] **Step 4: Build in Xcode**

Cmd+B. Fix any errors.

- [ ] **Step 5: Smoke test on device**

Add a temporary button on `CryptoTestScreen.tsx` that calls `saveMnemonicToKeychain('test recovery code one two three four five six seven eight nine ten eleven twelve')` and shows the result. Expected: returns `true` on first run. After the test, open Settings → Passwords on the iPhone and search for `bystander` — the entry should appear (it may take a few seconds to sync).

If `saved` is false, check Xcode logs for `KEYCHAIN_SAVE_FAILED OSStatus=...`. The most common failure is `-34018` (entitlement missing) — see Step 6.

- [ ] **Step 6: If iCloud Keychain entitlement is missing, add it**

Open the project in Xcode → `mobile` target → Signing & Capabilities → `+ Capability` → "Keychain Sharing". Add a single keychain group: `$(AppIdentifierPrefix)video.bystander.witness`. Save and re-run.

Note: depending on the Apple Developer account configuration, iCloud Keychain sync requires no extra entitlement beyond the keychain group — `kSecAttrSynchronizable` triggers it automatically. Only "Keychain Sharing" capability is needed if Xcode complains; otherwise this step is a no-op.

- [ ] **Step 7: Remove the smoke-test button from `CryptoTestScreen.tsx`**

```bash
cd /Users/franccescopetta/Desktop/bystander
git checkout -- apps/mobile/src/screens/dev/CryptoTestScreen.tsx
```

- [ ] **Step 8: Commit**

```bash
git add apps/mobile/ios/mobile/CryptoCoreImpl.swift apps/mobile/ios/mobile/CryptoCore.m apps/mobile/src/crypto/recoveryKeychain.ts
# include any pbxproj changes from adding the keychain capability:
git add apps/mobile/ios/mobile.xcodeproj/project.pbxproj || true
git commit -m "feat(mobile/crypto): saveMnemonicToKeychain helper for iCloud sync"
```

---

## Task 6: Wire `recoveryPub` into upload flow

**Files:**
- Modify: `apps/mobile/src/crypto/uploadFlow.ts`

- [ ] **Step 1: Read the recovery pub at the start of `runEncryptUploadVerify`**

Edit `apps/mobile/src/crypto/uploadFlow.ts` — add an import at the top:

```ts
import { getRecoveryPub } from './recoveryStore';
```

Inside `runEncryptUploadVerify`, immediately after the `check SE key` block (after `emit.update('ok', \`${seKey.publicKey.slice(0, 12)}…\`);`), add:

```ts
emit.push('check recovery key');
const recoveryPub = await getRecoveryPub();
if (!recoveryPub) {
  throw {
    code: 'RECOVERY_PUB_MISSING',
    message: 'Recovery onboarding has not been completed on this device.',
  };
}
emit.update('ok', `${recoveryPub.slice(0, 12)}…`);
```

Then in the same function, find the line:

```ts
const extraRecipients = (options.extraRecipients ?? []).filter(
  (c) => c.pubkeyHex.toLowerCase() !== seKey.publicKey.toLowerCase(),
);
```

Replace it with:

```ts
const extraRecipients = [
  ...(options.extraRecipients ?? []),
  { label: 'recovery', pubkeyHex: recoveryPub },
].filter(
  (c) =>
    c.pubkeyHex.toLowerCase() !== seKey.publicKey.toLowerCase(),
);
```

- [ ] **Step 2: Run typecheck**

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
pnpm typecheck
```

Expected: clean.

- [ ] **Step 3: Manual smoke test path A (with recovery pub set)**

In Metro, reload. Use the iOS dev tools entry "AWS round-trip" to upload. Before the test, manually set the recovery pub by running this in the Crypto Test screen or wherever convenient (you can also temporarily expose a "set recovery pub" button — easiest is to use the actual recovery onboarding flow built later, but for this step just run the snippet directly):

```ts
import { setRecoveryPub } from '../../crypto/recoveryStore';
import { generateRecoveryMnemonic } from '../../crypto/recovery';

await setRecoveryPub(generateRecoveryMnemonic().pubHex);
```

After running, retry "AWS round-trip". Expected: upload succeeds. The step "check recovery key" appears in the step list.

Confirm `recipients.json` contains a `"label": "recovery"` entry by checking the metadata in S3 (or by adding a `console.log(JSON.stringify(enc.metadata))` temporarily).

- [ ] **Step 4: Manual smoke test path B (without recovery pub)**

Clear AsyncStorage:

```ts
import { clearRecoveryState } from '../../crypto/recoveryStore';
await clearRecoveryState();
```

Retry "AWS round-trip". Expected: fails at the "check recovery key" step with `RECOVERY_PUB_MISSING`.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/src/crypto/uploadFlow.ts
git commit -m "feat(mobile): always wrap content key to recovery pubkey on upload"
```

---

## Task 7: Recovery welcome screen (O1)

**Files:**
- Create: `apps/mobile/src/screens/recovery/RecoveryWelcomeScreen.tsx`
- Modify: `apps/mobile/src/navigation/types.ts`

- [ ] **Step 1: Add the route to `RootStackParamList`**

In `apps/mobile/src/navigation/types.ts`, add inside `RootStackParamList`:

```ts
RecoveryWelcome: undefined;
RecoveryShow: { mnemonic: string };
RecoveryConfirm: { mnemonic: string; keychainSaved: boolean };
RecoveryEnter: undefined;
RecoveryVideos: { recoveryPub: string; recoveryPriv: string };
```

- [ ] **Step 2: Create the screen**

Create `apps/mobile/src/screens/recovery/RecoveryWelcomeScreen.tsx`:

```tsx
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { generateKey, getKey } from '../../crypto/secureEnclave';
import { generateRecoveryMnemonic } from '../../crypto/recovery';
import type { RootStackParamList } from '../../navigation/types';

export default function RecoveryWelcomeScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const onContinue = async () => {
    setBusy(true);
    setErr(null);
    try {
      // Generate SE key if missing — onboarding is the right moment.
      const existing = await getKey();
      if (!existing) await generateKey();
      const { mnemonic } = generateRecoveryMnemonic();
      nav.navigate('RecoveryShow', { mnemonic });
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <Text style={styles.title}>Set up your recovery code</Text>
        <Text style={styles.body1}>
          Witness encrypts every video to your device. If you lose this device, your only way back is a 12-word recovery code.
        </Text>
        <Text style={styles.body1}>
          We're going to generate it now. You'll see it once.
        </Text>
        {err ? <Text style={styles.err}>{err}</Text> : null}
      </View>
      <Pressable onPress={onContinue} disabled={busy} style={[styles.btn, busy && { opacity: 0.4 }]}>
        <Text style={styles.btnText}>{busy ? '…' : 'Continue'}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: spacing[4], justifyContent: 'space-between' },
  body: { gap: spacing[3] },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 28 },
  body1: { color: colors.text2, fontFamily: fonts.body, fontSize: 16, lineHeight: 22 },
  err: { color: '#FF3B30', fontFamily: fonts.mono, fontSize: 12 },
  btn: { backgroundColor: '#0A84FF', borderRadius: 12, padding: spacing[3], alignItems: 'center' },
  btnText: { color: '#fff', fontFamily: fonts.body, fontSize: 16 },
});
```

- [ ] **Step 3: Run typecheck**

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
pnpm typecheck
```

Expected: clean. (Routes referenced but not yet registered in `RootNavigator` — that's Task 10.)

- [ ] **Step 4: Commit**

```bash
git add apps/mobile/src/screens/recovery/RecoveryWelcomeScreen.tsx apps/mobile/src/navigation/types.ts
git commit -m "feat(mobile/recovery): O1 welcome screen"
```

---

## Task 8: Show mnemonic screen (O2)

**Files:**
- Create: `apps/mobile/src/screens/recovery/ShowMnemonicScreen.tsx`

- [ ] **Step 1: Create the screen**

Create `apps/mobile/src/screens/recovery/ShowMnemonicScreen.tsx`:

```tsx
import React, { useState } from 'react';
import { Clipboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type NavigationProp, type RouteProp } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { saveMnemonicToKeychain } from '../../crypto/recoveryKeychain';
import type { RootStackParamList } from '../../navigation/types';

export default function ShowMnemonicScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'RecoveryShow'>>();
  const mnemonic = route.params.mnemonic;
  const words = mnemonic.split(' ');

  const [keychainSaved, setKeychainSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const onSaveKeychain = async () => {
    setErr(null);
    const ok = await saveMnemonicToKeychain(mnemonic);
    if (ok) {
      setKeychainSaved(true);
    } else {
      setErr('Could not save to iCloud Keychain. You can still copy or write it down.');
    }
  };

  const onCopy = () => {
    Clipboard.setString(mnemonic);
    setCopied(true);
  };

  const onContinue = () => {
    if (keychainSaved) {
      // skip confirmation
      nav.navigate('RecoveryConfirm', { mnemonic, keychainSaved: true });
    } else {
      nav.navigate('RecoveryConfirm', { mnemonic, keychainSaved: false });
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <Text style={styles.title}>Your recovery code</Text>
        <Text style={styles.subtitle}>
          Write these down or save them. We can't show them again.
        </Text>

        <View style={styles.grid}>
          {words.map((w, i) => (
            <View key={i} style={styles.cell}>
              <Text style={styles.cellNum}>{i + 1}</Text>
              <Text style={styles.cellWord}>{w}</Text>
            </View>
          ))}
        </View>

        <View style={{ gap: spacing[2] }}>
          <Pressable
            onPress={onSaveKeychain}
            style={[styles.btn, styles.btnPrimary, keychainSaved && { opacity: 0.6 }]}
            disabled={keychainSaved}
          >
            <Text style={styles.btnPrimaryText}>
              {keychainSaved ? '✓ Saved to iCloud Keychain' : 'Save to iCloud Keychain'}
            </Text>
          </Pressable>
          <Pressable onPress={onCopy} style={[styles.btn, styles.btnSecondary]}>
            <Text style={styles.btnSecondaryText}>{copied ? '✓ Copied' : 'Copy'}</Text>
          </Pressable>
        </View>

        {err ? <Text style={styles.err}>{err}</Text> : null}
      </View>

      <Pressable onPress={onContinue} style={[styles.btn, styles.btnPrimary]}>
        <Text style={styles.btnPrimaryText}>
          {keychainSaved ? 'Continue' : "I've saved it — continue"}
        </Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: spacing[4], justifyContent: 'space-between' },
  body: { gap: spacing[4] },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 24 },
  subtitle: { color: colors.text2, fontFamily: fonts.body, fontSize: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  cell: {
    width: '31%',
    backgroundColor: colors.surface,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 8,
    padding: spacing[2],
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cellNum: { color: colors.text3, fontFamily: fonts.mono, fontSize: 11, width: 18 },
  cellWord: { color: colors.text1, fontFamily: fonts.mono, fontSize: 14, flex: 1 },
  btn: { borderRadius: 12, padding: spacing[3], alignItems: 'center' },
  btnPrimary: { backgroundColor: '#0A84FF' },
  btnPrimaryText: { color: '#fff', fontFamily: fonts.body, fontSize: 15 },
  btnSecondary: { backgroundColor: colors.elevated, borderColor: colors.border, borderWidth: 1 },
  btnSecondaryText: { color: colors.text1, fontFamily: fonts.body, fontSize: 15 },
  err: { color: '#FF3B30', fontFamily: fonts.mono, fontSize: 12 },
});
```

Note: `Clipboard` from `react-native` is deprecated but still works. If lint complains, swap for `@react-native-clipboard/clipboard` (already a transitive dep in many setups; check).

- [ ] **Step 2: Run typecheck**

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
pnpm typecheck
```

Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add apps/mobile/src/screens/recovery/ShowMnemonicScreen.tsx
git commit -m "feat(mobile/recovery): O2 show mnemonic screen"
```

---

## Task 9: Confirmation challenge screen (O3)

**Files:**
- Create: `apps/mobile/src/screens/recovery/ConfirmMnemonicScreen.tsx`

- [ ] **Step 1: Create the screen**

Create `apps/mobile/src/screens/recovery/ConfirmMnemonicScreen.tsx`:

```tsx
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type NavigationProp, type RouteProp } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { deriveRecoveryKeypair } from '../../crypto/recovery';
import { setRecoveryPub, markRecoveryOnboarded } from '../../crypto/recoveryStore';
import type { RootStackParamList } from '../../navigation/types';

function pickTwoDistinct(maxIdx: number): [number, number] {
  const a = Math.floor(Math.random() * maxIdx);
  let b = Math.floor(Math.random() * maxIdx);
  while (b === a) b = Math.floor(Math.random() * maxIdx);
  return [Math.min(a, b), Math.max(a, b)];
}

export default function ConfirmMnemonicScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'RecoveryConfirm'>>();
  const { mnemonic, keychainSaved } = route.params;
  const words = mnemonic.split(' ');

  const [askIdxA, askIdxB] = useMemo(() => pickTwoDistinct(words.length), [words.length]);
  const [pickedA, setPickedA] = useState<string | null>(null);
  const [pickedB, setPickedB] = useState<string | null>(null);
  const [wrongCount, setWrongCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Skip confirmation entirely if keychainSaved.
  useEffect(() => {
    if (keychainSaved) {
      void finalize();
    }
  }, [keychainSaved]);

  // Build a shuffled grid of all 12 words plus 0 decoys (the spec's "decoys"
  // would be added here; for v1 we just shuffle the 12 mnemonic words).
  const grid = useMemo(() => [...words].sort(() => Math.random() - 0.5), [words]);

  async function finalize() {
    setBusy(true);
    setErr(null);
    try {
      const { pubHex } = deriveRecoveryKeypair(mnemonic);
      await setRecoveryPub(pubHex);
      await markRecoveryOnboarded();
      nav.reset({ index: 0, routes: [{ name: 'Main', params: undefined } as any] });
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  const submit = async () => {
    if (!pickedA || !pickedB) return;
    if (pickedA === words[askIdxA] && pickedB === words[askIdxB]) {
      await finalize();
    } else {
      setWrongCount((c) => c + 1);
      setPickedA(null);
      setPickedB(null);
    }
  };

  if (keychainSaved) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.body}>
          <Text style={styles.title}>Saved.</Text>
          <Text style={styles.subtitle}>Your recovery code is in iCloud Keychain.</Text>
          {err ? <Text style={styles.err}>{err}</Text> : null}
        </View>
      </SafeAreaView>
    );
  }

  const slotA = pickedA ?? '___';
  const slotB = pickedB ?? '___';

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <Text style={styles.title}>Confirm</Text>
        <Text style={styles.subtitle}>
          Tap word #{askIdxA + 1} and word #{askIdxB + 1} from your code.
        </Text>

        <View style={styles.slots}>
          <Text style={styles.slot}>#{askIdxA + 1}: {slotA}</Text>
          <Text style={styles.slot}>#{askIdxB + 1}: {slotB}</Text>
        </View>

        <View style={styles.grid}>
          {grid.map((w, i) => {
            const used = pickedA === w || pickedB === w;
            return (
              <Pressable
                key={`${w}-${i}`}
                onPress={() => {
                  if (used) return;
                  if (!pickedA) setPickedA(w);
                  else if (!pickedB) setPickedB(w);
                }}
                style={[styles.wordBtn, used && { opacity: 0.3 }]}
              >
                <Text style={styles.wordText}>{w}</Text>
              </Pressable>
            );
          })}
        </View>

        {wrongCount > 0 ? (
          <Text style={styles.err}>That's not right. Try again. ({wrongCount} wrong)</Text>
        ) : null}
        {err ? <Text style={styles.err}>{err}</Text> : null}
      </View>

      <Pressable
        onPress={submit}
        disabled={!pickedA || !pickedB || busy}
        style={[styles.btn, (!pickedA || !pickedB || busy) && { opacity: 0.4 }]}
      >
        <Text style={styles.btnText}>{busy ? '…' : 'Confirm'}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: spacing[4], justifyContent: 'space-between' },
  body: { gap: spacing[3] },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 24 },
  subtitle: { color: colors.text2, fontFamily: fonts.body, fontSize: 15 },
  slots: { gap: 4 },
  slot: { color: colors.text1, fontFamily: fonts.mono, fontSize: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], marginTop: spacing[3] },
  wordBtn: {
    backgroundColor: colors.surface,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: spacing[2],
    paddingVertical: spacing[2],
  },
  wordText: { color: colors.text1, fontFamily: fonts.mono, fontSize: 14 },
  err: { color: '#FF3B30', fontFamily: fonts.mono, fontSize: 12 },
  btn: { backgroundColor: '#0A84FF', borderRadius: 12, padding: spacing[3], alignItems: 'center' },
  btnText: { color: '#fff', fontFamily: fonts.body, fontSize: 16 },
});
```

- [ ] **Step 2: Run typecheck**

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
pnpm typecheck
```

Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add apps/mobile/src/screens/recovery/ConfirmMnemonicScreen.tsx
git commit -m "feat(mobile/recovery): O3 confirmation challenge screen"
```

---

## Task 10: Wire recovery onboarding gate at root navigator

**Files:**
- Modify: `apps/mobile/src/navigation/RootNavigator.tsx`

- [ ] **Step 1: Read current RootNavigator structure**

```bash
cat /Users/franccescopetta/Desktop/bystander/apps/mobile/src/navigation/RootNavigator.tsx
```

Existing structure: gates Onboarding vs Main on `onboarding.completed`. We add a second, earlier gate on `recovery.onboarded`.

- [ ] **Step 2: Modify RootNavigator to gate on `recovery.onboarded`**

Edit `apps/mobile/src/navigation/RootNavigator.tsx` — replace the current implementation:

```tsx
import React, { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { RootStackParamList } from './types';
import { OnboardingStack } from './OnboardingStack';
import { MainTabs } from './MainTabs';
import SecureEnclaveTestScreen from '../screens/dev/SecureEnclaveTestScreen';
import CryptoTestScreen from '../screens/dev/CryptoTestScreen';
import UploadTestScreen from '../screens/dev/UploadTestScreen';
import CameraTestScreen from '../screens/dev/CameraTestScreen';
import StreamingTestScreen from '../screens/dev/StreamingTestScreen';
import ContactsScreen from '../screens/dev/ContactsScreen';
import SharedVideosScreen from '../screens/dev/SharedVideosScreen';
import RecoveryWelcomeScreen from '../screens/recovery/RecoveryWelcomeScreen';
import ShowMnemonicScreen from '../screens/recovery/ShowMnemonicScreen';
import ConfirmMnemonicScreen from '../screens/recovery/ConfirmMnemonicScreen';
import RecoveryEnterScreen from '../screens/recovery/RecoveryEnterScreen';
import RecoveryVideosScreen from '../screens/recovery/RecoveryVideosScreen';
import { hasOnboardedRecovery } from '../crypto/recoveryStore';

const ONBOARDING_KEY = 'onboarding.completed';
const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  const [ready, setReady] = useState(false);
  const [recoveryOnboarded, setRecoveryOnboarded] = useState(false);
  const [designOnboardingDone, setDesignOnboardingDone] = useState(false);

  useEffect(() => {
    Promise.all([
      hasOnboardedRecovery(),
      AsyncStorage.getItem(ONBOARDING_KEY),
    ]).then(([rec, onb]) => {
      setRecoveryOnboarded(rec);
      setDesignOnboardingDone(onb === '1');
      setReady(true);
    });
  }, []);

  if (!ready) return null;

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {!recoveryOnboarded ? (
        <>
          <Stack.Screen name="RecoveryWelcome" component={RecoveryWelcomeScreen} />
          <Stack.Screen name="RecoveryShow" component={ShowMnemonicScreen} />
          <Stack.Screen name="RecoveryConfirm" component={ConfirmMnemonicScreen} />
        </>
      ) : designOnboardingDone ? (
        <Stack.Screen name="Main" component={MainTabs} />
      ) : (
        <Stack.Screen name="Onboarding" component={OnboardingStack} />
      )}
      <Stack.Screen name="SecureEnclaveTest" component={SecureEnclaveTestScreen} />
      <Stack.Screen name="CryptoTest" component={CryptoTestScreen} />
      <Stack.Screen name="UploadTest" component={UploadTestScreen} />
      <Stack.Screen name="CameraTest" component={CameraTestScreen} />
      <Stack.Screen name="StreamingTest" component={StreamingTestScreen} />
      <Stack.Screen name="Contacts" component={ContactsScreen} />
      <Stack.Screen name="SharedVideos" component={SharedVideosScreen} />
      <Stack.Screen name="RecoveryEnter" component={RecoveryEnterScreen} />
      <Stack.Screen name="RecoveryVideos" component={RecoveryVideosScreen} />
    </Stack.Navigator>
  );
}

export async function markOnboardingComplete() {
  await AsyncStorage.setItem(ONBOARDING_KEY, '1');
}

export async function resetOnboarding() {
  await AsyncStorage.removeItem(ONBOARDING_KEY);
}

export async function resetRecoveryOnboarding() {
  const { clearRecoveryState } = await import('../crypto/recoveryStore');
  await clearRecoveryState();
}
```

Note: Tasks 11 and 12 create `RecoveryEnterScreen` and `RecoveryVideosScreen`. The TS imports above will fail to resolve until those files exist. Either complete this task with stub files (touch empty files exporting an empty component) or do Tasks 11–12 before completing Step 3 of Task 10.

To avoid the bind, create minimal stubs **now** so this task compiles, and the real implementations will replace them in Tasks 11–12:

```bash
mkdir -p apps/mobile/src/screens/recovery
```

If `RecoveryEnterScreen.tsx` does not yet exist, create with:

```tsx
import React from 'react';
import { Text, View } from 'react-native';
export default function RecoveryEnterScreen() {
  return <View><Text>RecoveryEnter (stub)</Text></View>;
}
```

Same for `RecoveryVideosScreen.tsx`. These get overwritten in Tasks 11–12.

- [ ] **Step 3: Run typecheck**

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
pnpm typecheck
```

Expected: clean.

- [ ] **Step 4: Manual smoke test — fresh install path**

1. In Metro/Xcode, build & run on the device.
2. From the dev picker (gear icon), there's no "reset recovery" entry yet. Force a reset by running this once via the Crypto Test screen or any dev screen:
   ```ts
   import { clearRecoveryState } from '../../crypto/recoveryStore';
   await clearRecoveryState();
   ```
3. Reload the app. Expected: the Recovery Welcome screen (O1) is the first thing shown, before any other UI.
4. Tap Continue → O2 displays 12 words.
5. Tap "Save to iCloud Keychain" → expect ✓ Saved.
6. Tap Continue → app proceeds (skips O3 because keychainSaved).
7. Reload the app. Expected: the recovery flow does NOT show again — `recovery.onboarded` is set.

Then test the no-keychain path:
1. `clearRecoveryState()` again, reload.
2. Tap Continue → O2.
3. Tap "Copy" → Continue.
4. O3 shows. Pick the right two words → ✓ → app proceeds.
5. Reload → no recovery flow.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/src/navigation/RootNavigator.tsx apps/mobile/src/screens/recovery/RecoveryEnterScreen.tsx apps/mobile/src/screens/recovery/RecoveryVideosScreen.tsx
git commit -m "feat(mobile): forced recovery onboarding gate at root navigator"
```

---

## Task 11: Recovery enter mnemonic screen (R1)

**Files:**
- Modify: `apps/mobile/src/screens/recovery/RecoveryEnterScreen.tsx`

This replaces the stub created in Task 10.

- [ ] **Step 1: Implement R1**

Overwrite `apps/mobile/src/screens/recovery/RecoveryEnterScreen.tsx`:

```tsx
import React, { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { isValidMnemonic, deriveRecoveryKeypair } from '../../crypto/recovery';
import type { RootStackParamList } from '../../navigation/types';

export default function RecoveryEnterScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const [words, setWords] = useState<string[]>(Array(12).fill(''));
  const [err, setErr] = useState<string | null>(null);
  const refs = useRef<Array<TextInput | null>>(Array(12).fill(null));

  const allFilled = useMemo(() => words.every((w) => w.trim().length > 0), [words]);

  const setWord = (i: number, raw: string) => {
    const v = raw.trim().toLowerCase();
    // Paste-from-Passwords support: if user pastes a multi-word string, fan it out.
    if (i === 0 && v.includes(' ')) {
      const parts = v.split(/\s+/).slice(0, 12);
      const next = Array(12).fill('');
      parts.forEach((p, idx) => (next[idx] = p));
      setWords(next);
      return;
    }
    setWords((prev) => prev.map((w, idx) => (idx === i ? v : w)));
  };

  const onRecover = () => {
    setErr(null);
    const mnemonic = words.map((w) => w.trim()).join(' ');
    if (!isValidMnemonic(mnemonic)) {
      setErr("That code isn't valid. Check spelling and order.");
      return;
    }
    const { privHex, pubHex } = deriveRecoveryKeypair(mnemonic);
    nav.navigate('RecoveryVideos', { recoveryPub: pubHex, recoveryPriv: privHex });
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => nav.goBack()} hitSlop={12}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>Recover videos</Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.subtitle}>Enter your 12-word recovery code.</Text>
        <View style={styles.grid}>
          {words.map((w, i) => (
            <View key={i} style={styles.cell}>
              <Text style={styles.cellNum}>{i + 1}</Text>
              <TextInput
                ref={(r) => { refs.current[i] = r; }}
                value={w}
                onChangeText={(s) => setWord(i, s)}
                autoCorrect={false}
                autoCapitalize="none"
                style={styles.cellInput}
                returnKeyType={i === 11 ? 'done' : 'next'}
                onSubmitEditing={() => {
                  if (i < 11) refs.current[i + 1]?.focus();
                }}
              />
            </View>
          ))}
        </View>
        {err ? <Text style={styles.err}>{err}</Text> : null}
      </ScrollView>
      <Pressable
        onPress={onRecover}
        disabled={!allFilled}
        style={[styles.btn, !allFilled && { opacity: 0.4 }]}
      >
        <Text style={styles.btnText}>Recover</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { padding: spacing[4], gap: spacing[2] },
  back: { color: colors.text2, fontFamily: fonts.body, fontSize: 14 },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 24 },
  body: { padding: spacing[4], gap: spacing[3] },
  subtitle: { color: colors.text2, fontFamily: fonts.body, fontSize: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  cell: {
    width: '31%',
    backgroundColor: colors.surface,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 8,
    padding: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cellNum: { color: colors.text3, fontFamily: fonts.mono, fontSize: 11, width: 18 },
  cellInput: {
    flex: 1,
    color: colors.text1,
    fontFamily: fonts.mono,
    fontSize: 14,
    paddingVertical: 4,
  },
  err: { color: '#FF3B30', fontFamily: fonts.mono, fontSize: 12 },
  btn: { backgroundColor: '#0A84FF', borderRadius: 12, padding: spacing[3], alignItems: 'center', margin: spacing[4] },
  btnText: { color: '#fff', fontFamily: fonts.body, fontSize: 16 },
});
```

- [ ] **Step 2: Run typecheck**

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
pnpm typecheck
```

Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add apps/mobile/src/screens/recovery/RecoveryEnterScreen.tsx
git commit -m "feat(mobile/recovery): R1 enter mnemonic screen"
```

---

## Task 12: Recovery found videos + decrypt (R2)

**Files:**
- Modify: `apps/mobile/src/screens/recovery/RecoveryVideosScreen.tsx`

This replaces the stub from Task 10.

- [ ] **Step 1: Read the existing SharedVideosScreen pattern for reference**

```bash
cat /Users/franccescopetta/Desktop/bystander/apps/mobile/src/screens/dev/SharedVideosScreen.tsx
```

(SharedVideosScreen does the same listVideosForPubkey → decrypt → play flow but with the SE key. R2 reuses much of the same pattern but with `unwrapKeyWithRawPriv` and a raw priv from the route params.)

- [ ] **Step 2: Implement R2**

Overwrite `apps/mobile/src/screens/recovery/RecoveryVideosScreen.tsx`:

```tsx
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Video from 'react-native-video';
import { useNavigation, useRoute, type NavigationProp, type RouteProp } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { listVideosForPubkey, getVideo } from '../../api/witnessApi';
import {
  downloadFile,
  readTextFile,
  tempPath,
  decryptFile,
  deleteFile,
  type RecipientsMetadataV1,
} from '../../crypto/cryptoCore';
import { unwrapKeyWithRawPriv } from '../../crypto/recoveryUnwrap';
import type { RootStackParamList } from '../../navigation/types';

type VideoRow = { videoId: string; createdAt?: string };

export default function RecoveryVideosScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'RecoveryVideos'>>();
  const { recoveryPub, recoveryPriv } = route.params;

  const [videos, setVideos] = useState<VideoRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [playingPath, setPlayingPath] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const list = await listVideosForPubkey(recoveryPub);
        setVideos(list.map((v) => ({ videoId: v.video_id, createdAt: v.created_at })));
      } catch (e: any) {
        setErr(e?.message ?? String(e));
      } finally {
        setLoading(false);
      }
    })();
  }, [recoveryPub]);

  // Best-effort: drop priv reference when this screen unmounts.
  useEffect(() => {
    return () => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      let _wipe = recoveryPriv; _wipe = '';
    };
  }, [recoveryPriv]);

  const onPlay = async (videoId: string) => {
    setErr(null);
    let cipherPath = '';
    let metaPath = '';
    let plainPath = '';
    try {
      const got = await getVideo(videoId);
      cipherPath = await tempPath('.dl.enc');
      metaPath = await tempPath('.dl.metadata.json');
      plainPath = await tempPath('.dl.mov');
      const dl1 = await downloadFile(got.video_get_url, cipherPath);
      if (dl1.statusCode !== 200) throw new Error(`HTTP ${dl1.statusCode}`);
      const dl2 = await downloadFile(got.metadata_get_url, metaPath);
      if (dl2.statusCode !== 200) throw new Error(`HTTP ${dl2.statusCode}`);
      const metaText = await readTextFile(metaPath);
      const metadata = JSON.parse(metaText) as RecipientsMetadataV1;
      const target = recoveryPub.toLowerCase();
      const entry = metadata.recipients.find(
        (r) => (r.recipient_pubkey || '').toLowerCase() === target,
      );
      if (!entry) throw new Error('recovery key not in recipients');

      const { keyB64 } = await unwrapKeyWithRawPriv({
        privHex: recoveryPriv,
        peerPubHex: metadata.sender_pubkey,
        wrapNonceB64: entry.wrap_nonce,
        wrappedKeyB64: entry.wrapped_key,
      });

      // Reuse the existing native decryptFile path, but feed a synthetic
      // metadata where `self` carries the wrap we just unwrapped. Simpler:
      // build a one-recipient metadata with label 'self' wrapping K with
      // a known KEK derived from a temp keypair... no — just expose a
      // `decryptFileWithKey` native API.
      //
      // Workaround for v1: the existing `decryptFile` already supports
      // selecting a recipient by label. Pass `metadata` and
      // `recipientLabel: entry.label`. The native side will redo ECDH
      // with the SE priv and fail (we don't have the SE priv to that
      // sender). So we need a parallel "decrypt with raw K" path.
      //
      // Add a temporary local fallback: write K out, call AES.GCM.open
      // chunk-by-chunk in JS. Pure JS AES-GCM is slow but acceptable for
      // a recovery flow.
      throw new Error(
        'decryptFile cannot be called with a raw K yet — see Task 12 followup note.',
      );
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      for (const p of [cipherPath, metaPath]) {
        if (p) try { await deleteFile(p); } catch {}
      }
    }
  };

  if (playingPath) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <Pressable onPress={() => setPlayingPath(null)} hitSlop={12}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Video
          source={{ uri: 'file://' + playingPath }}
          style={{ flex: 1 }}
          controls
          resizeMode="contain"
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => nav.goBack()} hitSlop={12}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>Found {videos.length} video{videos.length === 1 ? '' : 's'}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        {loading ? <Text style={styles.dim}>Loading…</Text> : null}
        {err ? <Text style={styles.err}>{err}</Text> : null}
        {videos.length === 0 && !loading ? (
          <Text style={styles.dim}>
            No videos found for this recovery code. Make sure you typed it correctly.
          </Text>
        ) : null}
        {videos.map((v) => (
          <Pressable key={v.videoId} onPress={() => onPlay(v.videoId)} style={styles.row}>
            <Text style={styles.rowTitle}>{v.videoId.slice(0, 12)}…</Text>
            {v.createdAt ? <Text style={styles.rowMeta}>{v.createdAt}</Text> : null}
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { padding: spacing[4], gap: spacing[2] },
  back: { color: colors.text2, fontFamily: fonts.body, fontSize: 14 },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 22 },
  body: { padding: spacing[4], gap: spacing[2] },
  dim: { color: colors.text3, fontFamily: fonts.body, fontSize: 13 },
  err: { color: '#FF3B30', fontFamily: fonts.mono, fontSize: 12 },
  row: {
    backgroundColor: colors.surface,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing[3],
    gap: 4,
  },
  rowTitle: { color: colors.text1, fontFamily: fonts.body, fontSize: 14 },
  rowMeta: { color: colors.text3, fontFamily: fonts.mono, fontSize: 11 },
});
```

**Note: The above leaves a gap.** The existing `decryptFile` native API does ECDH internally — it needs the SE priv. To use the K we just unwrapped on the recovery side, we need a `decryptFileWithKey` native function that takes K directly and skips ECDH. Add this in Step 3.

- [ ] **Step 3: Add `decryptFileWithKey` native function**

In `apps/mobile/ios/mobile/CryptoCoreImpl.swift`, factor the existing `decryptFile` chunk loop into a private helper, then add a public method that takes K directly. Concrete code below.

**3a. Add the private helper** (place it next to `decryptFileWithCiphertextPath…` in `CryptoCoreImpl.swift`):

```swift
/// Decrypt a chunked AES-GCM ciphertext file using a known data key. Reads
/// the header, validates `chunkSize` matches `expectedChunkSize`, then
/// decrypts each chunk and writes plaintext to `plaintextPath`. Returns
/// `{ bytesCiphertext, bytesPlaintext, chunkCount }`.
private func decryptFileChunks(
    ciphertextPath: String,
    plaintextPath: String,
    dataKey: SymmetricKey,
    expectedChunkSize: Int
) throws -> [String: Any] {
    let inHandle: FileHandle
    do {
        inHandle = try FileHandle(forReadingFrom: URL(fileURLWithPath: ciphertextPath))
    } catch {
        throw CCError.ioError("open ciphertext: \(error.localizedDescription)")
    }

    let header = inHandle.readData(ofLength: Self.HEADER_LEN)
    if header.count != Self.HEADER_LEN {
        try? inHandle.close()
        throw CCError.ioError("header truncated")
    }
    guard Array(header.prefix(4)) == Self.MAGIC else {
        try? inHandle.close()
        throw CCError.versionUnsupported("bad magic")
    }
    guard header[4] == Self.FORMAT_VERSION else {
        try? inHandle.close()
        throw CCError.versionUnsupported("format version != 1")
    }
    let chunkSize = Int(readU32be(header, 8))
    let totalPlaintextSize = Int(readU64be(header, 12))
    let chunkCount = Int(readU64be(header, 20))
    if chunkSize != expectedChunkSize {
        try? inHandle.close()
        throw CCError.metadataInvalid("aes_chunk_size mismatch with header")
    }

    guard FileManager.default.createFile(atPath: plaintextPath, contents: nil, attributes: nil) else {
        try? inHandle.close()
        throw CCError.ioError("could not create plaintext file")
    }
    let outHandle: FileHandle
    do {
        outHandle = try FileHandle(forWritingTo: URL(fileURLWithPath: plaintextPath))
    } catch {
        try? inHandle.close()
        try? FileManager.default.removeItem(atPath: plaintextPath)
        throw CCError.ioError("open plaintext: \(error.localizedDescription)")
    }

    var ciphertextBytesRead = Self.HEADER_LEN
    var plaintextBytesWritten = 0

    do {
        for i in 0..<chunkCount {
            let nonceData = inHandle.readData(ofLength: Self.NONCE_LEN)
            let thisChunkPlainSize = (i < chunkCount - 1)
                ? chunkSize
                : (totalPlaintextSize - i * chunkSize)
            let ct = inHandle.readData(ofLength: thisChunkPlainSize)
            let tag = inHandle.readData(ofLength: Self.TAG_LEN)
            if nonceData.count != Self.NONCE_LEN || ct.count != thisChunkPlainSize || tag.count != Self.TAG_LEN {
                throw CCError.ioError("chunk \(i) truncated")
            }
            let nonceObj = try AES.GCM.Nonce(data: nonceData)
            let box = try AES.GCM.SealedBox(nonce: nonceObj, ciphertext: ct, tag: tag)
            let plain: Data
            do {
                plain = try AES.GCM.open(box, using: dataKey)
            } catch {
                throw CCError.decryptAuthFailed("chunk \(i): \(error.localizedDescription)")
            }
            try outHandle.write(contentsOf: plain)
            ciphertextBytesRead += Self.NONCE_LEN + ct.count + Self.TAG_LEN
            plaintextBytesWritten += plain.count
        }
    } catch {
        try? inHandle.close()
        try? outHandle.close()
        try? FileManager.default.removeItem(atPath: plaintextPath)
        if let cc = error as? CCError { throw cc }
        throw CCError.ioError(error.localizedDescription)
    }
    try? inHandle.close()
    try? outHandle.close()

    return [
        "bytesCiphertext": ciphertextBytesRead,
        "bytesPlaintext": plaintextBytesWritten,
        "chunkCount": chunkCount,
    ]
}
```

**3b. Refactor the existing `decryptFileWithCiphertextPath…` to call the helper.** Find the lines from `// Open ciphertext, parse header` (around line 588) to the closing `return [ "bytesCiphertext": ... ]` (around line 671) inside `decryptFileWithCiphertextPath…` and replace them with:

```swift
let result = try decryptFileChunks(
    ciphertextPath: ciphertextPath,
    plaintextPath: plaintextPath,
    dataKey: dataKey,
    expectedChunkSize: metaChunkSize
)
return result
```

(The `dataKey` variable already exists in scope from the existing ECDH+unwrap path. The `metaChunkSize` variable also already exists.)

**3c. Add the public `decryptFileWithKey` method.** Place it after the existing `decryptFileWithCiphertextPath…`:

```swift
@objc public func decryptFileWithKey(
    ciphertextPath: String,
    plaintextPath: String,
    keyB64: String,
    chunkSize: NSNumber,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
) {
    DispatchQueue.global(qos: .userInitiated).async {
        do {
            guard let keyBytes = Data(base64Encoded: keyB64), keyBytes.count == 32 else {
                throw CCError.invalidInput("keyB64 must be 32 bytes base64")
            }
            let dataKey = SymmetricKey(data: keyBytes)
            let result = try self.decryptFileChunks(
                ciphertextPath: ciphertextPath,
                plaintextPath: plaintextPath,
                dataKey: dataKey,
                expectedChunkSize: chunkSize.intValue
            )
            resolve(result)
        } catch let e as CCError {
            reject(e.code, e.message, nil)
        } catch {
            reject("DECRYPT_FAILED", error.localizedDescription, error)
        }
    }
}
```

Add the bridge method in `CryptoCore.m`:

```objc
RCT_EXPORT_METHOD(decryptFileWithKey:(NSString *)ciphertextPath
                  plaintextPath:(NSString *)plaintextPath
                  keyB64:(NSString *)keyB64
                  chunkSize:(nonnull NSNumber *)chunkSize
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] decryptFileWithKeyWithCiphertextPath:ciphertextPath
                                                  plaintextPath:plaintextPath
                                                         keyB64:keyB64
                                                      chunkSize:chunkSize
                                                       resolver:resolve
                                                       rejecter:reject];
}
```

Add a JS wrapper in `apps/mobile/src/crypto/cryptoCore.ts` (extend the existing native module type):

```ts
decryptFileWithKey(
  ciphertextPath: string,
  plaintextPath: string,
  keyB64: string,
  chunkSize: number,
): Promise<{ bytesCiphertext: number; bytesPlaintext: number; chunkCount: number }>;
```

…and a public function:

```ts
export async function decryptFileWithKey(args: {
  ciphertextPath: string;
  plaintextPath: string;
  keyB64: string;
  chunkSize: number;
}) {
  return CryptoCore.decryptFileWithKey(
    args.ciphertextPath,
    args.plaintextPath,
    args.keyB64,
    args.chunkSize,
  );
}
```

- [ ] **Step 4: Wire R2 to use `decryptFileWithKey`**

Replace the `throw new Error('decryptFile cannot be called…')` in `RecoveryVideosScreen.tsx` with:

```ts
await decryptFileWithKey({
  ciphertextPath: cipherPath,
  plaintextPath: plainPath,
  keyB64,
  chunkSize: metadata.aes_chunk_size,
});
setPlayingPath(plainPath);
```

(Add the import: `import { decryptFileWithKey } from '../../crypto/cryptoCore';`.)

- [ ] **Step 5: Build in Xcode + typecheck**

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
pnpm typecheck
```

Then build in Xcode. Fix any errors. The most likely error is missing types around the chunk loop extraction — verify the helper compiles before exposing it.

- [ ] **Step 6: Manual end-to-end smoke test**

1. On Device A: complete recovery onboarding, write down the 12 words.
2. On Device A: upload a short test video via the AWS round-trip dev screen.
3. On Device A: confirm `recipients.json` for that video has a `recovery` entry (use the AWS console or add a temp log).
4. On Device A: trigger Device B's behavior by clearing AsyncStorage with `clearRecoveryState()` and `deleteKey()`. Reload.
5. Run through onboarding *again* to set up a **new** SE + recovery (this simulates being on a new device).
6. From the dev picker, tap "Recover videos". Enter the 12 words from step 1. Tap Recover.
7. R2 should show the test video uploaded in step 2. Tap it.
8. Expected: video plays.

If step 8 fails: log `keyB64` from the unwrap and inspect; the most likely failure is the chunk-loop extraction missing a step.

- [ ] **Step 7: Commit**

```bash
git add apps/mobile/src/screens/recovery/RecoveryVideosScreen.tsx \
        apps/mobile/ios/mobile/CryptoCoreImpl.swift \
        apps/mobile/ios/mobile/CryptoCore.m \
        apps/mobile/src/crypto/cryptoCore.ts
git commit -m "feat(mobile/recovery): R2 found videos + decryptFileWithKey native"
```

---

## Task 13: Add "Recover videos" entry to dev tools

**Files:**
- Modify: `apps/mobile/src/dev/ScreenPicker.tsx`

- [ ] **Step 1: Add the dev picker entry**

In `apps/mobile/src/dev/ScreenPicker.tsx`, find the `Dev tools` group's `items` array and add at the end:

```ts
{
  label: 'Recover videos',
  action: (nav) => nav.dispatch(CommonActions.navigate('RecoveryEnter')),
},
```

- [ ] **Step 2: Typecheck**

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
pnpm typecheck
```

Expected: clean.

- [ ] **Step 3: Manual smoke test**

Reload the app. Tap the gear FAB. Tap "Recover videos". Expected: R1 shows.

- [ ] **Step 4: Commit**

```bash
git add apps/mobile/src/dev/ScreenPicker.tsx
git commit -m "feat(mobile/dev): add Recover videos entry to dev picker"
```

---

## Task 14: End-to-end verification + spec sign-off

**Files:** none — this is a manual verification task.

- [ ] **Step 1: Acceptance test — fresh install path**

1. Delete the app from the device.
2. Reinstall from Xcode.
3. App launches → O1 (Welcome) is the first thing shown.
4. Tap Continue → O2 shows 12 unique English words.
5. Tap "Save to iCloud Keychain" → ✓ Saved.
6. Tap Continue → app proceeds to Main (or Onboarding if `onboarding.completed` was missing).
7. Reload — the recovery flow does not show again.

Pass criteria: each step matches expected behavior; no errors in Metro / Xcode console.

- [ ] **Step 2: Acceptance test — non-keychain path**

1. From a dev tool screen, run `clearRecoveryState()`.
2. Reload.
3. O1 → Continue → O2 → tap Copy → tap "I've saved it — continue" → O3.
4. Pick the right two words → ✓ → app proceeds.
5. Pick wrong words first to verify the retry UX shakes/clears.

- [ ] **Step 3: Acceptance test — recovery path**

1. After completing onboarding, upload a video via "AWS round-trip".
2. Capture the 12 words by repeating onboarding from a fresh install (delete app, reinstall, complete onboarding) — but write down the words *first* before tapping the keychain save.
3. Open `Dev tools → Recover videos`.
4. Type/paste the 12 words.
5. R2 lists the uploaded video.
6. Tap to decrypt and play.

- [ ] **Step 4: Acceptance test — upload fails without recovery pub**

1. Run `clearRecoveryState()` (without re-onboarding).
2. Try "AWS round-trip".
3. Expected: fails at "check recovery key" with `RECOVERY_PUB_MISSING`.

- [ ] **Step 5: Run full typecheck + tests**

```bash
cd /Users/franccescopetta/Desktop/bystander/apps/mobile
pnpm typecheck
npx jest src/crypto
```

Expected: typecheck clean, all Jest tests pass.

- [ ] **Step 6: Mark plan complete in conversation**

Report results to the user. If any acceptance test failed, iterate on the failing task before claiming done.

---

## Self-Review Notes

- **Spec coverage check:**
  - §Identity model → Tasks 2, 3, 6 (recovery keypair derivation, AsyncStorage, upload integration).
  - §Onboarding O1/O2/O3 → Tasks 7, 8, 9 + Task 10 (root gate).
  - §Upload changes → Task 6.
  - §Recovery flow R1/R2 → Tasks 11, 12.
  - §New native API surface → Tasks 4, 5, 12 (the third one, `decryptFileWithKey`, was implicit in the spec and explicitly added here).
  - §Storage table → Tasks 3, 5, 6.
  - §Out of scope items → not implemented (correct).

- **Implicit native function added:** `decryptFileWithKey` was not named in the spec but is required because the existing `decryptFile` does ECDH internally with the SE priv. The plan factors this into Task 12 with the rationale spelled out.

- **Task 4 step 8 and Task 5 step 7** both `git checkout` `CryptoTestScreen.tsx` to discard smoke-test scaffolding. If the file has unrelated unstaged changes, do a manual revert instead.

- **Task 10 stub-then-replace** for RecoveryEnter/Videos avoids a broken-build window between Tasks 10 and 11–12.

- **Risk surface — HKDF byte-for-byte match:** Task 4 explicitly calls out that the recovery unwrap must produce the same KEK as the SE-based unwrap given the same shared secret. If they diverge, recovery decrypt fails silently (wrong K → AES-GCM tag mismatch → `keyUnwrapFailed`). The smoke test in Task 4 step 7 catches this immediately.

---

## Execution Handoff

**Plan complete and saved to `docs/superpowers/plans/2026-04-29-recovery-code.md`. Two execution options:**

**1. Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review between tasks, fast iteration.

**2. Inline Execution** — Execute tasks in this session using executing-plans, batch execution with checkpoints.

**Which approach?**
