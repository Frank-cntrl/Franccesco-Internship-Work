# Recovery Code — Design

**Date:** 2026-04-29
**Status:** Approved (pending implementation plan)

## Problem

Witness identity is the device's Secure Enclave (SE) public key. The SE private key is hardware-bound and cannot leave the device. If the user loses or wipes the device, every video they uploaded is permanently undecryptable, because the SE-key needed to unwrap the per-video content key is gone.

We need a way for the user to decrypt their own videos on a future device, without compromising the "private key never leaves the device" property of the SE key.

## Approach

Add a second, software-derived P-256 keypair — the **recovery keypair** — and attach its public key as an extra recipient on every uploaded video.

- The recovery keypair is generated once, at first-launch onboarding, from a **BIP39 12-word mnemonic** shown to the user a single time.
- The mnemonic is **never persisted by the app**. The app only caches the recovery public key (so future uploads can wrap to it without needing the mnemonic).
- The user holds the mnemonic in iCloud Keychain (via the OS), on paper, or in their head.
- To recover videos on a new device, the user enters the mnemonic; the app derives the recovery private key, fetches videos that list the recovery pubkey as a recipient, and unwraps each video's content key using ECDH against the embedded ephemeral pubkey.

Recovery restores **videos only** — not identity, not the contacts list. The user on a new device is a new SE identity; recovery is a one-shot decrypt tool, not a login.

## Identity & data model

Two keypairs per user, both P-256 uncompressed:

| Key | Private key location | Public key location | Purpose |
|---|---|---|---|
| **SE keypair** | iOS Secure Enclave (non-exportable, per-device) | AsyncStorage; shared with contacts via invite link | Device identity. What contacts know the user by. |
| **Recovery keypair** | Nowhere persistent on device — derived on demand from a BIP39 mnemonic the user holds | AsyncStorage (`recovery.pub`) | Long-lived recovery identity, attached as a recipient on every uploaded video. |

The recovery private key is held in JS memory only during onboarding (briefly, to derive the pubkey) and during recovery (briefly, to unwrap content keys). It is cleared as soon as the relevant flow completes.

## Onboarding flow (forced, one-time, first launch)

A modal that gates the rest of the app until completed. Tracked by AsyncStorage flag `recovery.onboarded`.

### Screen O1 — Welcome
- Title: "Set up your recovery code"
- Body: "Witness encrypts every video to your device. If you lose this device, your only way back is a 12-word recovery code. We're going to generate it now. You'll see it once."
- Button: `Continue`. No skip.
- On `Continue`: app generates SE keypair (if missing) and BIP39 mnemonic. Failures here surface before showing the user words they cannot use.

### Screen O2 — Show mnemonic
- 12 words in a numbered 3×4 grid, monospace, large.
- Actions:
  - `Save to iCloud Keychain` (primary) — native call adds a Keychain item with `kSecAttrSynchronizable = true`. On success: sets `keychainSaved = true`, advances directly to Done.
  - `Copy` — copies to clipboard. Does not skip confirmation.
  - `I've written it down` — does not skip confirmation.
- Bottom button: `I've saved it — continue` → advances to O3 (or to Done if `keychainSaved`).

### Screen O3 — Confirmation challenge (skipped iff `keychainSaved`)
- Prompt: "To make sure you saved it, tap word #N and word #M." Two random positions.
- User selects from a shuffled grid of the 12 mnemonic words plus a few decoys.
- Correct: → Done.
- Wrong: shake, allow retry. After 3 wrong attempts: re-show the words briefly with an explainer, then re-challenge.

### Done
- `recoveryPub` persisted to AsyncStorage as `recovery.pub`.
- `recovery.onboarded` set to `true`.
- Mnemonic cleared from JS memory.
- App proceeds to its normal home.

The mnemonic is **never displayed again** after this flow. There is no "view recovery code" entry in settings, because the data is not stored.

## Upload changes

Almost nothing.

In `apps/mobile/src/crypto/uploadFlow.ts`, `runEncryptUploadVerify`:
- At the top of the function, read `recoveryPub` from AsyncStorage.
- Append `{ label: "recovery", pubkeyHex: recoveryPub }` to the `extraRecipients` list passed to native.
- If `recoveryPub` is missing from AsyncStorage, abort the upload with error code `RECOVERY_PUB_MISSING` and force the user back through onboarding-style recovery setup. Uploads must never proceed without a recovery recipient.

The native wrap path already handles arbitrary external recipient pubkeys — that is how contacts work. No native changes for upload.

`recipients.json` schema is unchanged; the recovery entry sits alongside self and contacts:

```json
{
  "recipients": [
    { "label": "self",     "pubkey": "04ab...se",       "wrapped_K": "..." },
    { "label": "Sarah",    "pubkey": "04cd...sarah",    "wrapped_K": "..." },
    { "label": "recovery", "pubkey": "04ef...recovery", "wrapped_K": "..." }
  ]
}
```

Lambda and S3 require zero changes. The existing `_list_videos_for_pubkey` scans `recipients.json` and matches any pubkey in the recipients list, so `listVideosForPubkey(recoveryPub)` works during recovery without any backend update.

## Recovery flow

Entry point in v1: an entry in dev tools labelled `Recover videos`. Future polish: a "Restore from recovery code" button surfaced in onboarding for users who already have a code.

### Screen R1 — Enter mnemonic
- 12 input fields in a 3×4 grid. Each field autocompletes from the BIP39 English wordlist.
- Paste handling: if the user pastes a single 12-word space-separated string into the first field, fan it out across all 12.
- `Recover` button enabled once 12 valid words are present.

### On submit
1. JS validates the BIP39 checksum. If invalid, show "That code isn't valid." (We do not attempt to point at the offending word — it leaks structure for little user benefit.)
2. JS derives `recoveryPriv` and `recoveryPub` via `@scure/bip39` + `@noble/curves/p256`.
3. App calls `listVideosForPubkey(recoveryPub)` — same Lambda call that `SharedVideosScreen` already uses.

### Screen R2 — Found videos
- Header: "Found N videos."
- Each row: placeholder thumbnail, upload date, sender label ("you").
- Tap a row to decrypt and play that one video.
- If `N === 0`: "No videos found for this recovery code. Make sure you typed it correctly."

### Per-video decrypt
1. Download the encrypted file and `recipients.json` (existing native `downloadFile`).
2. Find the recipient entry where `pubkey === recoveryPub`.
3. Call new native API `unwrapKeyWithRawPriv(privHex, ephemeralPubHex, wrappedKey, nonce) → K`.
4. Call existing native `decryptFile` with `K` to produce a plaintext `.mp4`.
5. Play in-app via `react-native-video`.

### Memory hygiene
- `recoveryPriv` lives in JS only while the recovery screen is mounted. On unmount, references are dropped (best-effort — JS strings are immutable, so true zeroization is not possible without a native buffer).
- The mnemonic is held only long enough to derive the keypair; it is never written to disk.

### Recovery does not change identity
Running recovery does not rewrite the SE keypair, does not touch the contacts list, and does not "log the user in as" the previous identity. The user is whoever the SE keypair on the current device says they are. Recovery is purely a video-decrypt tool.

## New native API surface

One new function in `CryptoCoreImpl.swift`:

```swift
@objc func unwrapKeyWithRawPriv(
    _ privHex: String,           // 64 hex chars, raw P-256 scalar
    ephemeralPubHex: String,     // 130 hex chars, "04..." uncompressed
    wrappedKeyB64: String,       // base64 AES-GCM ciphertext + tag
    nonceB64: String,            // 12-byte nonce, base64
    resolve: RCTPromiseResolveBlock,
    reject: RCTPromiseRejectBlock
)
```

Internals (mirrors the existing SE-based unwrap path, but uses a CryptoKit-native priv key instead of an SE-bound `SecKey`):

1. Construct a `P256.KeyAgreement.PrivateKey` from the raw 32-byte scalar.
2. Construct a `P256.KeyAgreement.PublicKey` from the uncompressed ephemeral pubkey bytes.
3. `sharedSecret = priv.sharedSecretFromKeyAgreement(with: ephemeralPub)`.
4. `kek = HKDF<SHA256>(inputKeyMaterial: sharedSecret, salt: STATIC_SALT, info: HKDF_INFO, outputByteCount: 32)`. Salt and info are byte-for-byte identical to the existing SE path — wraps produced by any code path must be unwrappable by any other.
5. `K = AES.GCM.open(SealedBox(nonce, ciphertext, tag), using: kek)`.
6. Return `K` as base64.

That is the entire native change. File decrypt, S3 download, and AES-GCM streaming reuse existing native APIs.

### New JS module

`apps/mobile/src/crypto/recovery.ts`:

```ts
export function generateRecoveryMnemonic(): { mnemonic: string; pubHex: string };
export function deriveRecoveryKeypair(mnemonic: string): { privHex: string; pubHex: string };
export function isValidMnemonic(s: string): boolean;
```

Built on `@scure/bip39` (English wordlist) and `@noble/curves/p256`. Seed → P-256 scalar derivation: take the 64-byte BIP39 seed, reduce mod n. Same mnemonic → same keypair, deterministically.

### New Keychain helper (native)

A small Swift function exposed via the React Native bridge to write the mnemonic to iCloud Keychain on user request:

```swift
@objc func saveMnemonicToKeychain(
    _ mnemonic: String,
    resolve: RCTPromiseResolveBlock,
    reject: RCTPromiseRejectBlock
)
```

Uses `SecItemAdd` with `kSecClassGenericPassword`, `kSecAttrService = "video.bystander.witness.recovery"`, `kSecAttrAccount = "recovery-code"`, `kSecAttrSynchronizable = true`, and `kSecValueData = mnemonic.data(using: .utf8)`. Returns success/failure to JS so the onboarding flow can decide whether to skip the confirmation challenge.

The app does not read this item back. It exists purely so the user can find and copy it later via iOS Settings or another device on the same iCloud account.

## Storage / persistence summary

| What | Where | Lifetime |
|---|---|---|
| SE keypair | iOS Secure Enclave | Until app uninstall or `deleteKey()` |
| `recovery.pub` | AsyncStorage | Until app uninstall or explicit clear |
| `recovery.onboarded` flag | AsyncStorage | Until app uninstall |
| Mnemonic (during onboarding) | JS memory only | Cleared on completion of O2/O3 |
| Mnemonic (during recovery) | JS memory only | Cleared on unmount of recovery screen |
| Mnemonic (long-term) | User's hands — paper, memory, or iCloud Keychain (OS-managed) | User's responsibility |

Two new AsyncStorage keys. One optional Keychain item (OS-managed). Zero new server-side state.

## Out of scope (v1)

- **Recovery code rotation / regeneration.** Permanent for now. Loss of mnemonic means loss of recoverability for all videos uploaded under that pubkey.
- **Backfill for existing TestFlight installs.** Forced onboarding only fires when `recovery.onboarded` is missing. The two existing TestFlight testers will need to reinstall to be onboarded; this is a known and accepted caveat.
- **Contacts list sync.** Recovery restores videos, not the social graph. Existing contacts must re-invite the user on the new device.
- **Android.**
- **Re-display of the mnemonic from inside the app.** By design impossible; the app does not retain it.

## Open questions (none blocking)

- BIP39 mnemonic word entry on iOS keyboards is awkward without an explicit wordlist suggestion bar. Whether to ship a custom wordlist suggestion strip in v1 or rely on the OS autocorrect / paste-the-whole-string flow is a UX call to make during implementation.
- Whether to surface "I have a recovery code already, restore now" during the welcome screen O1 or only after onboarding completes. Punted; the dev-tools entry covers it for v1.
