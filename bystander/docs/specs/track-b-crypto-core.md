# Track B — Mobile Crypto Core (Phase B1)

**Status:** draft, ready for human review
**Phase:** B1 only — on-device encrypt/decrypt round-trip, self-recipient only
**Owner:** mobile
**Depends on:** Track A (Secure Enclave key generation) — already shipped
**Blocks:** Track C (S3 upload), Track D (camera integration), Track E (multi-recipient)

---

## 1. Goals & Non-Goals

### 1.1 Goals (B1)

1. Generate a fresh random AES-256 key `K` for each video.
2. Encrypt a plaintext file already on disk with `K` using **chunked AES-GCM** and write the ciphertext to a separate file on disk.
3. Wrap `K` for the **self** recipient using ECDH with the device's existing Secure Enclave key, HKDF-SHA256, and AES-GCM.
4. Emit a `recipients.json`-shaped metadata object that conforms to `data-flow.html` §5.
5. Decrypt the ciphertext file back to plaintext on the same device, verifying byte-identity to the original.
6. Provide a `CryptoTest` dev screen wired into the existing dev picker that performs the full round-trip on a synthetic plaintext file.

### 1.2 Non-Goals (deferred to later tracks)

- No camera or video capture (Track D).
- No upload, no AWS, no S3 client, no pre-signed URL handling (Track C).
- No contacts, no multi-recipient flow, no key directory (Track E / Phase B2).
- No streaming encryption from a live capture pipeline — Phase B1 operates on a complete file already on disk.
- No biometric gating on `K` derivation (Phase A scope).
- No key rotation, no recovery, no escrow.
- No Android. iOS only.
- No TurboModules / new-architecture codegen — match the legacy bridge style of `SecureEnclave`.
- No production UI surface — `CryptoTest` is dev-harness only.
- No unit tests for native crypto code in B1 (manual round-trip verification on device is the gate). Automated tests come in a follow-up.

---

## 2. High-Level Architecture

```
+---------------------------------------------------------------+
|                          JS / TS                              |
|                                                               |
|   src/screens/dev/CryptoTestScreen.tsx                        |
|         │                                                     |
|         ▼                                                     |
|   src/crypto/cryptoCore.ts                                    |
|       encryptFile(plaintextPath, recipients)                  |
|       decryptFile(ciphertextPath, metadata)                   |
|         │                                                     |
|         ▼                                                     |
|   NativeModules.CryptoCore                                    |
+----------│----------------------------------------------------+
           │  (RN bridge — async promises, hex/base64 strings)
+----------▼----------------------------------------------------+
|                       Native iOS                              |
|                                                               |
|   ios/mobile/CryptoCore.{h,m}        (Obj-C bridge / exports) |
|         │                                                     |
|         ▼                                                     |
|   ios/mobile/CryptoCoreImpl.swift    (CryptoKit — opt. Swift) |
|       - random AES-256 key                                    |
|       - chunked AES-GCM file encrypt/decrypt                  |
|       - ECDH wrap of K (HKDF-SHA256 + AES-GCM)                |
|       - recipients.json builder/parser                        |
|         │                                                     |
|         ▼                                                     |
|   ios/mobile/SecureEnclave.{h,m}     (existing — read-only)   |
|       SecKey* APIs over the device's P-256 SE key             |
+---------------------------------------------------------------+
                                │
                                ▼
                        Apple frameworks
                Security.framework + CryptoKit
```

The crypto module is a sibling of `SecureEnclave`, not a subclass. The ECDH op against the SE private key uses `SecKeyCopyKeyExchangeResult` from `Security.framework`; AES-GCM and HKDF use **CryptoKit** in Swift.

---

## 3. Native Module API Surface

### 3.1 Module name

`CryptoCore`. Registered with `RCT_EXPORT_MODULE();` exactly the way `SecureEnclave` is, so it appears as `NativeModules.CryptoCore` on the JS side.

### 3.2 Bridge file conventions

Match `SecureEnclave` exactly:

- `ios/mobile/CryptoCore.h` — minimal header declaring an `NSObject <RCTBridgeModule>` subclass.
- `ios/mobile/CryptoCore.m` — Obj-C bridge that exports the four methods below. All heavy lifting is forwarded to Swift via a Swift bridging header (`mobile-Bridging-Header.h`) so CryptoKit can be used.
- `ios/mobile/CryptoCoreImpl.swift` — Swift class implementing the actual crypto. Annotated `@objc` and `@objcMembers` so the Obj-C side can call it.
- All four exported methods take `RCTPromiseResolveBlock resolve` / `RCTPromiseRejectBlock reject` and run off the main queue (`+ (BOOL)requiresMainQueueSetup { return NO; }`).

Error propagation is identical to `SecureEnclave`: `reject(@"<CODE>", @"<message>", error)` where `<CODE>` is one of the codes listed in §3.6.

### 3.3 Method 1 — `encryptFile`

**Obj-C signature:**

```objc
RCT_EXPORT_METHOD(encryptFile:(NSString *)plaintextPath
                  ciphertextPath:(NSString *)ciphertextPath
                  recipients:(NSArray<NSDictionary *> *)recipients
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject);
```

**Bridged JS shape:**

```ts
CryptoCore.encryptFile(
  plaintextPath: string,        // absolute file path on disk
  ciphertextPath: string,       // absolute path the caller wants ciphertext written to
  recipients: Array<{
    label: string;              // e.g. "self"
    recipientPublicKeyHex: string; // 130-char uncompressed P-256 (0x04 || X || Y)
  }>,
): Promise<{
  videoId: string;              // ULID-like opaque id, generated here for now
  metadataJson: string;         // serialized recipients.json (string, not object)
  bytesPlaintext: number;
  bytesCiphertext: number;
  chunkCount: number;
  chunkSize: number;            // matches metadata.aes_chunk_size
}>
```

**Behavior:**

1. Verify `plaintextPath` exists and is a regular file. Reject with `CC_INPUT_NOT_FOUND` if not.
2. Verify `ciphertextPath`'s parent directory exists and the path itself does **not** exist (or is empty). Reject with `CC_OUTPUT_EXISTS` otherwise.
3. Generate a fresh 32-byte random `K`.
4. Open both files, stream-encrypt plaintext to ciphertext using the on-disk format in §5. Each chunk gets its own AES-GCM nonce + tag. Total chunks = `ceil(plaintextLength / chunkSize)`. Empty plaintext is permitted and produces a header with zero chunks.
5. For each recipient: derive `KEK` per §7 (decision 2), wrap `K`, append a recipient entry to the in-memory metadata.
6. Serialize metadata per §6.
7. Resolve with the shape above.

The native module **does not** delete the plaintext file. Lifecycle is the caller's responsibility (see §7 decision 5).

### 3.4 Method 2 — `decryptFile`

**Obj-C signature:**

```objc
RCT_EXPORT_METHOD(decryptFile:(NSString *)ciphertextPath
                  plaintextPath:(NSString *)plaintextPath
                  metadataJson:(NSString *)metadataJson
                  recipientLabel:(NSString *)recipientLabel
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject);
```

**Bridged JS shape:**

```ts
CryptoCore.decryptFile(
  ciphertextPath: string,
  plaintextPath: string,
  metadataJson: string,         // raw recipients.json string
  recipientLabel: string,       // for B1, always "self"
): Promise<{
  bytesCiphertext: number;
  bytesPlaintext: number;
  chunkCount: number;
}>
```

**Behavior:**

1. Parse `metadataJson`. Reject `CC_METADATA_INVALID` if malformed or `version != 1`.
2. Find the recipient entry by `label`. Reject `CC_RECIPIENT_NOT_FOUND` if missing. (B1: always `"self"`.)
3. Derive `KEK` per §7 decision 2: `SS = ECDH(SE_priv, sender_pubkey_from_metadata)`, then `KEK = HKDF(SS, ...)`.
4. AES-GCM-decrypt the wrapped key to recover `K`. Reject `CC_KEY_UNWRAP_FAILED` on auth failure.
5. Stream-decrypt the ciphertext file per §5, validating each chunk's AES-GCM tag. Reject `CC_DECRYPT_AUTH_FAILED` on any chunk-tag failure (do not write a partial plaintext — see §5.3 on tear-down).
6. Resolve with the shape above.

### 3.5 Method 3 — `selfRoundTrip` (test convenience, dev-only)

A single call that does encrypt-then-decrypt-then-byte-compare on a generated plaintext, used by the dev screen so the JS layer doesn't have to coordinate three async calls + a hash check itself. Marked dev-only by name; production code should not call it. Could be omitted if the JS test screen is willing to chain `encryptFile` + `decryptFile` + a hash compare itself; recommended **kept** because hashing a multi-MB file in JS is slow.

```objc
RCT_EXPORT_METHOD(selfRoundTrip:(NSUInteger)plaintextSizeBytes
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject);
```

```ts
CryptoCore.selfRoundTrip(plaintextSizeBytes: number): Promise<{
  ok: boolean;
  bytes: number;
  chunkCount: number;
  encryptMs: number;
  decryptMs: number;
  sha256OriginalHex: string;
  sha256DecryptedHex: string;
  metadataJson: string;
}>
```

Generates `plaintextSizeBytes` of random data on disk, encrypts, decrypts, SHA-256s both, returns the comparison. Cleans up its temp files on both success and failure.

### 3.6 Error codes (rejection codes)

| Code | When |
|---|---|
| `CC_INPUT_NOT_FOUND` | `plaintextPath` / `ciphertextPath` does not exist or is unreadable |
| `CC_OUTPUT_EXISTS` | Output path already exists (refuse to clobber) |
| `CC_IO_ERROR` | Unexpected file I/O failure mid-stream |
| `CC_RAND_FAILED` | `SecRandomCopyBytes` returned non-zero |
| `CC_SE_KEY_MISSING` | No SE key found via the existing `kSecAttrApplicationTag` query |
| `CC_ECDH_FAILED` | `SecKeyCopyKeyExchangeResult` failed |
| `CC_KEY_WRAP_FAILED` | AES-GCM seal of `K` failed (should not happen in practice) |
| `CC_KEY_UNWRAP_FAILED` | AES-GCM open of wrapped key failed (auth tag mismatch) |
| `CC_ENCRYPT_FAILED` | A chunk-level AES-GCM seal returned an error |
| `CC_DECRYPT_AUTH_FAILED` | A chunk-level AES-GCM open failed authentication |
| `CC_METADATA_INVALID` | `recipients.json` JSON parse error or schema mismatch |
| `CC_RECIPIENT_NOT_FOUND` | No entry in metadata matched the requested label |
| `CC_VERSION_UNSUPPORTED` | Ciphertext file header or metadata `version` is not 1 |
| `CC_INTERNAL_ERROR` | Catch-all for unexpected exceptions |

All rejection messages embed the underlying `OSStatus` / `errno` / Swift error description when applicable, mirroring `SecureEnclave`'s style (`[NSString stringWithFormat:@"... (OSStatus=%d)", (int)status]`).

---

## 4. TypeScript Wrapper API

File: `apps/mobile/src/crypto/cryptoCore.ts`. Sibling of `secureEnclave.ts`. Same conventions: a typed `NativeModules` extraction at top of file, then thin async wrappers, then a couple of higher-level helpers that compose them.

```ts
import { NativeModules } from 'react-native';

const { CryptoCore } = NativeModules as {
  CryptoCore: {
    encryptFile(
      plaintextPath: string,
      ciphertextPath: string,
      recipients: NativeRecipientInput[],
    ): Promise<NativeEncryptResult>;
    decryptFile(
      ciphertextPath: string,
      plaintextPath: string,
      metadataJson: string,
      recipientLabel: string,
    ): Promise<NativeDecryptResult>;
    selfRoundTrip(plaintextSizeBytes: number): Promise<NativeRoundTripResult>;
  };
};

// ─── Types ────────────────────────────────────────────────────────────────

export type RecipientLabel = 'self' | string;

export type NativeRecipientInput = {
  label: RecipientLabel;
  recipientPublicKeyHex: string; // 130 chars, leading '04'
};

export type NativeEncryptResult = {
  videoId: string;
  metadataJson: string;
  bytesPlaintext: number;
  bytesCiphertext: number;
  chunkCount: number;
  chunkSize: number;
};

export type NativeDecryptResult = {
  bytesCiphertext: number;
  bytesPlaintext: number;
  chunkCount: number;
};

export type NativeRoundTripResult = {
  ok: boolean;
  bytes: number;
  chunkCount: number;
  encryptMs: number;
  decryptMs: number;
  sha256OriginalHex: string;
  sha256DecryptedHex: string;
  metadataJson: string;
};

// ─── Recipients metadata schema (B1) ──────────────────────────────────────

export type RecipientsMetadataV1 = {
  version: 1;
  video_id: string;
  sender_pubkey: string;     // 130 hex chars, uncompressed P-256
  aes_chunk_size: number;    // bytes; matches the on-disk chunk size
  recipients: RecipientEntryV1[];
};

export type RecipientEntryV1 = {
  label: RecipientLabel;
  recipient_pubkey: string;  // 130 hex chars
  wrap_nonce: string;        // base64 of 12-byte AES-GCM nonce
  wrapped_key: string;       // base64 of (ciphertext || tag) for K
};

// ─── Public API ───────────────────────────────────────────────────────────

export async function encryptFile(
  plaintextPath: string,
  ciphertextPath: string,
  recipients: NativeRecipientInput[],
): Promise<{ ciphertextPath: string; metadata: RecipientsMetadataV1 }> {
  const result = await CryptoCore.encryptFile(plaintextPath, ciphertextPath, recipients);
  const metadata = JSON.parse(result.metadataJson) as RecipientsMetadataV1;
  assertMetadataV1(metadata);
  return { ciphertextPath, metadata };
}

export async function decryptFile(
  ciphertextPath: string,
  plaintextPath: string,
  metadata: RecipientsMetadataV1,
  recipientLabel: RecipientLabel = 'self',
): Promise<{ plaintextPath: string; bytes: number }> {
  const json = JSON.stringify(metadata);
  const r = await CryptoCore.decryptFile(ciphertextPath, plaintextPath, json, recipientLabel);
  return { plaintextPath, bytes: r.bytesPlaintext };
}

export async function selfRoundTrip(
  plaintextSizeBytes: number,
): Promise<NativeRoundTripResult> {
  return CryptoCore.selfRoundTrip(plaintextSizeBytes);
}

function assertMetadataV1(m: RecipientsMetadataV1): void {
  if (m.version !== 1) throw new Error(`unsupported metadata version: ${m.version}`);
  if (!Array.isArray(m.recipients)) throw new Error('metadata.recipients missing');
}
```

Note the wrapper passes `metadataJson` as a string across the bridge in both directions — this avoids RN bridge silently coercing numeric base64 / hex content and keeps the canonical form deterministic. The wrapper does the JSON parse on the JS side.

---

## 5. On-Disk Ciphertext File Format

### 5.1 Goals

- Single self-contained file, streamable on both encrypt and decrypt without seeking back.
- Per-chunk AES-GCM authenticity — a tampered chunk fails at that chunk.
- Versioned, so future formats (e.g. concatenated nonces, alternative AEAD) can coexist.
- No need to rely on external metadata (`recipients.json`) for *parsing* the file — only for unwrapping `K`. Chunk size is in the header.

### 5.2 Layout (binary, big-endian)

```
+---------+-------------------------------+
| offset  | field                          |
+---------+-------------------------------+
| 0       | magic    = 0x57 0x54 0x4E 0x53 ("WTNS")  4 B
| 4       | version  = 0x01                          1 B
| 5       | reserved = 0x00 0x00 0x00                3 B  (alignment / future flags)
| 8       | chunk_size_bytes  (uint32)               4 B  (e.g. 1048576)
| 12      | total_plaintext_bytes (uint64)           8 B
| 20      | chunk_count (uint64)                     8 B
| 28      | (header end — total 28 B)
+---------+-------------------------------+
| 28      | chunk[0] = nonce(12) || ct(N) || tag(16)
|         | chunk[1] = nonce(12) || ct(N) || tag(16)
|         | ...
|         | chunk[chunk_count - 1] = nonce(12) || ct(N) || tag(16)
+---------+-------------------------------+
```

Where the last chunk's plaintext size may be smaller than `chunk_size_bytes` — recipients compute the last chunk's plaintext size as `total_plaintext_bytes - (chunk_count - 1) * chunk_size_bytes` and read `nonce(12) || ct(lastSize) || tag(16)`.

### 5.3 Tear-down rules

- On encrypt failure mid-stream: delete `ciphertextPath`. Never leave a partial ciphertext file behind (it would be confusable with a complete one).
- On decrypt auth failure: delete the partial `plaintextPath`. Resolve with the rejection so the caller cannot accidentally consume tampered partial data.
- On either failure: still close all file handles before propagating the error.

### 5.4 Why this shape (vs. alternatives)

| Option | Pros | Cons |
|---|---|---|
| **Header w/ chunk count + fixed-size chunks (chosen)** | Streamable both ways. Total size + chunk count make integrity checks trivial. Fixed-size chunks remove a length prefix per chunk. | Requires up-front knowledge of plaintext size. (We have it: it's a file on disk.) |
| Length-prefix per chunk (`u32 ct_len || nonce || ct || tag`) | Variable-size chunks if needed. | Extra 4 B per chunk overhead. Header still needs version. We don't need variable chunk sizes. |
| Single-shot AES-GCM over the whole file | Simplest. | Requires whole plaintext in RAM (or split anyway). 64 GiB AES-GCM single-message limit is theoretical but messy. We want streaming. |
| Use the AWS-CRT envelope format | Standardized. | Extra dependency. We're not on AWS-CRT for this layer. |
| Use an AEAD streaming format like libsodium `secretstream` | Battle-tested chained-nonce design. | Brings in a third-party crypto dep on iOS we don't otherwise need. |

The chosen layout is the simplest thing that gives streaming + per-chunk auth + a forward-compatible version byte.

### 5.5 Constants

- `MAGIC = b"WTNS"` (4 bytes)
- `FORMAT_VERSION = 0x01`
- `NONCE_LEN = 12` (AES-GCM standard)
- `TAG_LEN = 16`
- `DEFAULT_CHUNK_SIZE = 1 << 20` (1 MiB) — see §7 decision 1
- `HEADER_LEN = 28`

### 5.6 Notes on the on-disk format vs. `aes_chunk_size` in `recipients.json`

The `aes_chunk_size` field in metadata is **redundant** with the header's `chunk_size_bytes` (intentionally, because `data-flow.html` §5 specifies it in metadata). On decrypt the implementation **must** assert they match; otherwise reject `CC_METADATA_INVALID`.

---

## 6. `recipients.json` Schema (Phase B1)

Conformant to `data-flow.html` §5 — no schema extensions. `wrap_nonce` and `wrapped_key` fields are base64 strings as in the data-flow doc.

Example for a `self`-only recording:

```json
{
  "version": 1,
  "video_id": "01J3F2W4ABCDEFGH",
  "sender_pubkey": "04ab12...c0",
  "aes_chunk_size": 1048576,
  "recipients": [
    {
      "label": "self",
      "recipient_pubkey": "04ab12...c0",
      "wrap_nonce": "PfFJ3...EkA==",
      "wrapped_key": "9b2x...ZQ=="
    }
  ]
}
```

Field rules:

| Field | Type | Phase B1 rules |
|---|---|---|
| `version` | int | Must be `1`. Rejecter on any other value. |
| `video_id` | string | ULID-ish (Crockford Base32, 26 chars). Generated in native code with `SecRandomCopyBytes` — implementation detail; not security-load-bearing. |
| `sender_pubkey` | string | 130 hex chars, lowercase, leading `04`. The device's own SE public key. Recipient uses this as the peer pubkey for its ECDH on decrypt. |
| `aes_chunk_size` | int | Equal to the on-disk header's `chunk_size_bytes`. |
| `recipients` | array | Length ≥ 1. In B1, length = 1 with `label = "self"`. |
| `recipients[i].label` | string | Free-form, but B1 only emits `"self"`. |
| `recipients[i].recipient_pubkey` | string | 130 hex chars. For `self`, equals `sender_pubkey`. |
| `recipients[i].wrap_nonce` | string | base64 of 12 bytes. |
| `recipients[i].wrapped_key` | string | base64 of `AES-GCM-Seal(KEK, nonce, K)` — i.e. 32-byte ciphertext concatenated with the 16-byte tag (48 B total → 64 chars base64). |

The native module must always emit canonical JSON: keys in the order shown above, no whitespace, lowercase hex. This is for byte-stable hashing in later phases (e.g. signing the metadata).

The shared secret (and therefore KEK) for `self` is **deterministic per device** — `ECDH(self_priv, self_pub)` always produces the same bytes for a given SE key. Per-video uniqueness comes from the fresh random `K` and the random `wrap_nonce`, not from KEK rotation. This is acceptable: each video is encrypted with a fresh `K`, and `wrapped_key` differs because `wrap_nonce` is random per video.

---

## 7. Crypto Decisions

### 7.1 AES-GCM chunking format on disk

**Recommendation:** 1 MiB fixed-size chunks (last chunk smaller), **random per-chunk 12-byte nonce**, AES-256-GCM, 16-byte tag, no AAD in B1.

#### Chunk size

| Option | Pros | Cons |
|---|---|---|
| 64 KiB | Small memory footprint per chunk. Fine-grained tampering localization. | More chunks = more nonce/tag overhead. More syscalls. |
| **1 MiB (chosen)** | Excellent ratio of overhead to payload (~28 B per 1 048 576 B ≈ 0.003%). Big enough for fast streaming reads. Small enough that even an old iPhone can hold one chunk + scratch in RAM trivially. | Larger blast radius if a chunk auth fails (you lose the whole 1 MiB chunk — but we abort the whole file on auth failure anyway). |
| 4 MiB | Fewer chunks → fewer nonce draws. | More RAM per chunk. |
| 16 MiB+ | Very low overhead. | Memory pressure in low-memory mode; not worth it. |

1 MiB is the sweet spot and matches the `aes_chunk_size: 1048576` value already used as the example in `data-flow.html` §5.

#### Per-chunk framing

Decided in §5.2: fixed-size chunks (with the last chunk smaller, computed from header's `total_plaintext_bytes`), header carries chunk count + chunk size + total plaintext bytes. **No** per-chunk length prefix. Chunk index is implicit in offset.

#### Nonce strategy

| Option | Pros | Cons |
|---|---|---|
| **Random per-chunk 12-byte nonce (chosen)** | NIST SP-800-38D §8.2.2 explicitly approves random nonces up to ~2^32 messages per key. We do at most 2^32 chunks per key in any plausible video. Collision probability at 2^32 messages with 96-bit nonces is ~2^-32 per key, and we use a fresh `K` per video, so cross-key collisions are irrelevant. | Each nonce is stored on disk (12 B per chunk) — accepted; that's already in §5.2. |
| Counter-based: nonce = `random96()` for chunk 0 then `nonce_0 ^ uint96(i)` | Smaller risk of accidental reuse if the RNG fails. | More fragile to implement correctly. The chunk-counter must never wrap. |
| Counter-based: `nonce = uint32(0) || uint64(chunk_index)` | Deterministic, no randomness needed. | Requires `K` to be fresh per file (we do that anyway) and forbids any other use of `K` with this nonce scheme. Still safe in our case. Saves 12 B per chunk only if we decide not to write the nonce on disk, which would make the format non-self-describing. |
| 96-bit IV split into a fixed prefix + 32-bit counter | Hybrid; common in TLS. | Marginally smaller risk than pure random. Adds complexity. |

**Why random over deterministic counter:** simpler audit story, matches CryptoKit's default `AES.GCM.Nonce()` ergonomics, and the bytes on disk are dwarfed by the ciphertext anyway. The NIST limit is comfortably out of reach.

[ASSUMPTION] We intentionally do *not* feed the chunk index as AAD. This is a defensible choice — the on-disk format already ties chunks to their position by file offset, and any reorder/truncate attack will fail the next chunk's tag because nonces don't match. If a future review wants belt-and-braces protection against chunk-reordering even within a single file's authenticity boundary, we can add `AAD = uint64(chunk_index)` in v2.

### 7.2 Self-recipient ECDH — long-term-key DH (chosen)

**Decision:** `ECDH(self_priv, self_pub)` for B1 self-recipient. Matches the brainstorm and the `data-flow.html` §3 wording exactly.

For each video, on encrypt:
1. Compute `SS = ECDH(self_se_priv, self_se_pub)` via `SecKeyCopyKeyExchangeResult`. Same bytes every video for the same device; that's fine (see below).
2. `KEK = HKDF-SHA256(SS, salt=<static>, info="bystander.v1.kek", 32)`.
3. Generate fresh random `K` (32 bytes) and fresh random `wrap_nonce` (12 bytes).
4. `wrapped_key = AES-GCM-Seal(KEK, wrap_nonce, K)`.
5. Encrypt the file with `K` (chunked AES-GCM per §5).

On decrypt:
1. `SS = ECDH(self_se_priv, sender_pubkey_from_metadata)` — for self-recipient this is the same as the encrypt-side ECDH.
2. `KEK = HKDF-SHA256(SS, salt=<static>, info="bystander.v1.kek", 32)`.
3. `K = AES-GCM-Open(KEK, wrap_nonce, wrapped_key)`. Auth failure → `CC_KEY_UNWRAP_FAILED`.
4. Decrypt the file with `K` per §5.

**Why "deterministic KEK per device" is acceptable:** the AES-GCM nonce reuse rule applies *per key*. Since `K` is fresh random per video, each video's *file* is encrypted under a unique key with no nonce-reuse risk. The `wrap_nonce` for the KEK→K wrap is also fresh random per video, so even though the KEK is constant, each `wrapped_key` blob is unique. This pattern is safe.

**For B2 (future, not in B1):** when a contact is the recipient, ECDH input changes from `(self_priv, self_pub)` to `(self_priv, contact_pub)` on the sender side, and `(my_priv, sender_pub)` on the recipient side. Same code path, just different peer pubkey — no schema changes needed beyond the existing `recipient_pubkey` field. The KEK varies per (sender, recipient) pair.

#### Why not ephemeral-static ECIES (deferred)

Considered and rejected for B1: ephemeral-static ECIES would have required adding an `ephemeral_pubkey` field per recipient and matched the standard ECIES pattern. Cleaner cryptographically but adds schema complexity and an extra ephemeral keypair per video. Deferred: if a future review wants the forward-secrecy benefits of ECIES, it can be introduced as a `version: 2` schema migration.

### 7.3 HKDF parameters

**Decision:**

- **Salt:** static, derived once at compile time as `SHA-256(b"bystander.v1.kek.salt")` (32 bytes). Hard-coded constant in `CryptoCoreImpl.swift`. Zero schema impact.
- **Info:** ASCII bytes of `"bystander.v1.kek"` for domain separation. (Bumps to `bystander.v2.kek` if we ever change derivation params.)
- **Output length:** 32 bytes (256 bits) → AES-256 KEK.
- **Hash:** SHA-256.

A static salt is acceptable here because the security of the wrap operation rests on (a) the SE-derived shared secret being unknown to attackers, and (b) `wrap_nonce` being fresh random per video. The salt's job in HKDF is to add domain separation, which a constant value provides.

If a future spec wants per-video salts (e.g. to add a defense-in-depth layer), it can introduce `kdf_salt` as a top-level field in a v2 metadata schema.

### 7.4 Apple framework choice — CryptoKit vs. CommonCrypto

**Recommendation: CryptoKit.** Add a Swift bridging header so the existing Obj-C `SecureEnclave` module style is preserved at the bridge boundary, but the heavy crypto logic is in Swift.

| Property | CryptoKit (Swift) | CommonCrypto (C/Obj-C) |
|---|---|---|
| AES-GCM | `AES.GCM.seal/open` — clean, takes a `SymmetricKey` | `CCCryptorCreateWithMode(kCCModeGCM, …)` — verbose; tag handling is footgun-prone (`CCCryptorGCMFinalize` semantics changed across iOS versions) |
| HKDF | `HKDF<SHA256>.deriveKey(inputKeyMaterial:, salt:, info:, outputByteCount:)` | Roll-your-own with `CCHmac` (~50 LOC, audited reference impl needed) |
| ECDH (non-SE) | `P256.KeyAgreement.PrivateKey().sharedSecretFromKeyAgreement(...)` | Available via `SecKey*` (same as SE path) but more boilerplate |
| ECDH on SE key | Not available — must use `SecKeyCopyKeyExchangeResult` (in `Security.framework`) regardless | Same `SecKeyCopyKeyExchangeResult` |
| Random bytes | `SymmetricKey(size: .bits256)` / `AES.GCM.Nonce()` | `SecRandomCopyBytes` |
| Available on iOS 13+ | Yes | Yes (CommonCrypto since forever) |
| Adds Swift to the project | **Yes** — needs `mobile-Bridging-Header.h`, Swift compile phase, and `SWIFT_OBJC_INTERFACE_HEADER_NAME` machinery | No |
| Audit story | Apple-blessed primitives, safer defaults | Easier to misuse |
| Build complexity vs. existing module | Slight: this is the project's first Swift file | None |

**Why CryptoKit even with the Swift-onboarding cost:** the safer-by-default API is worth one-time Swift wiring. The existing `SecureEnclave` module stays Obj-C and untouched; the new Swift code is reachable via a thin Obj-C façade in `CryptoCore.m` calling `[CryptoCoreImpl ...]` methods. This is a well-trodden RN pattern.

#### Swift/Obj-C interop sketch

`CryptoCore.m` (Obj-C) does the bridge registration and parameter validation, then forwards to a Swift class:

```objc
// CryptoCore.m — Obj-C
#import "CryptoCore.h"
#import "mobile-Swift.h"  // generated header for the Swift impl

@implementation CryptoCore

RCT_EXPORT_MODULE();
+ (BOOL)requiresMainQueueSetup { return NO; }

RCT_EXPORT_METHOD(encryptFile:(NSString *)plaintextPath
                  ciphertextPath:(NSString *)ciphertextPath
                  recipients:(NSArray<NSDictionary *> *)recipients
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[CryptoCoreImpl shared] encryptFile:plaintextPath
                        ciphertextPath:ciphertextPath
                            recipients:recipients
                              resolver:resolve
                              rejecter:reject];
}
// (similar for the other three methods)
@end
```

`CryptoCoreImpl.swift` is `@objcMembers public class CryptoCoreImpl: NSObject` with a singleton accessor `shared`. The class uses CryptoKit for everything except the ECDH against the SE key, which uses `SecKeyCopyKeyExchangeResult` (Security.framework, same as a future SE-decrypt path requires).

[ASSUMPTION] Adding Swift to this project requires a one-time Xcode project edit: create `mobile-Bridging-Header.h` (can be empty for now), set `SWIFT_OBJC_BRIDGING_HEADER`, set `SWIFT_VERSION = 5.0`, set `DEFINES_MODULE = YES` on the main target, and ensure `CLANG_ENABLE_MODULES = YES`. None of this should require new pods. If reviewer prefers to avoid Swift entirely in B1, we accept the CommonCrypto cost (estimated +200 LOC and a manual HKDF implementation with test vectors) — flagged in open questions.

### 7.5 Plaintext file lifecycle

**Recommendation:**

- **Location:** `NSTemporaryDirectory()` for the dev test screen's synthetic plaintext. (Real video plaintext lifecycle will be Track D's problem; B1 only needs a synthetic test file.)
- **Protection class:** `NSFileProtectionCompleteUntilFirstUserAuthentication` for any plaintext file we write during the test. Rationale: simplest class that works for files written before the user has unlocked-after-boot, but still encrypted at rest by iOS.
  - Stronger: `NSFileProtectionComplete` requires the device to be unlocked at every read/write — overkill for a dev-screen scratch file. **Real video temp files in Track D should use `NSFileProtectionComplete`.** Flag this in the spec for Track D, not implemented in B1.
- **Deletion timing:** the dev screen deletes both plaintext and ciphertext temp files before each new round-trip (idempotent cleanup) and again on screen unmount.
- **Naming:** `NSTemporaryDirectory()/cryptocore-test/<uuid>.plain` and `.../<uuid>.enc`. Subdir created lazily.
- **Ciphertext file location:** also `NSTemporaryDirectory()` for B1. Track C will move this to `NSCachesDirectory` (survives app restart, eligible for system-driven eviction during low-disk pressure). Flagged.

| Option | Pros | Cons |
|---|---|---|
| `NSTemporaryDirectory()` | Wiped by the system aggressively; no manual lifetime mgmt; matches "ephemeral test file" semantics | Can be deleted between app runs — fine for B1 |
| `NSCachesDirectory` | Survives reboots; survives app restarts; system may evict under disk pressure | We'd need to clean up explicitly; overkill for the round-trip test |
| App Documents | Survives backups (iCloud) | We don't want plaintext video to be backed up — bad fit |
| `tmpfs`-style (`NSURLIsExcludedFromBackupKey`) | Excluded from backups | Same as caches; not needed for B1 |

---

## 8. Test Plan — `CryptoTest` Dev Screen

### 8.1 Where it lives

- New file: `apps/mobile/src/screens/dev/CryptoTestScreen.tsx`. Layout mimics `SecureEnclaveTestScreen.tsx` (SafeAreaView + ScrollView + a State card + an Actions row + an Error box).
- Registered as a root-level route exactly like `SecureEnclaveTest`:
  - `RootStackParamList` gets `CryptoTest: undefined` (in `apps/mobile/src/navigation/types.ts`).
  - `RootNavigator.tsx` adds `<Stack.Screen name="CryptoTest" component={CryptoTestScreen} />`.
- Dev picker entry (in `apps/mobile/src/dev/ScreenPicker.tsx`): inside the existing "Dev tools" group, append:

  ```ts
  {
    label: 'Crypto Core round-trip',
    action: (nav) => nav.dispatch(CommonActions.navigate('CryptoTest')),
  }
  ```

### 8.2 Screen contents

**Pre-flight:** on mount, the screen calls `getKey()` from the existing `secureEnclave.ts`. If no SE key exists, it disables the round-trip button and shows "Generate the device key first via the Secure Enclave test screen."

**State card** (mirrors the SE screen layout):

- `SE backend` pill (`secure-enclave` green / `not present` red)
- `SE publicKey` (130-hex, monospace, wraps)
- `Last run` summary table:
  - bytes
  - chunk_count
  - encrypt_ms
  - decrypt_ms
  - sha256(original) (first 12 chars)
  - sha256(decrypted) (first 12 chars)
  - **Match** pill (green ✓ / red ✗)
- `Last metadata` — pretty-printed `recipients.json`, monospace, scrolls horizontally.

**Action buttons:**

- `Run round-trip — 1 KiB` (small file, single chunk)
- `Run round-trip — 1 MiB` (boundary case: exactly one full chunk, last-chunk-size = full)
- `Run round-trip — 1 MiB + 1 B` (boundary: two chunks, second is 1 B)
- `Run round-trip — 16 MiB` (multi-chunk realistic)
- `Run round-trip — 0 B` (empty file edge case)
- `Tamper a chunk — should fail` (runs encrypt, flips one byte at offset HEADER_LEN+12 (start of chunk 0 ciphertext), runs decrypt, asserts `CC_DECRYPT_AUTH_FAILED`. Surfaces a "tamper detected ✓" pill on the expected failure.)
- `Tamper the wrap_nonce — should fail` (same idea but mutates `wrap_nonce` in metadata before decrypt. Asserts `CC_KEY_UNWRAP_FAILED`.)
- `Clear` (deletes both temp files and resets state)

**Error box:** mirrors `SecureEnclaveTestScreen` — code (red) + message.

### 8.3 Assertions per round-trip

For each of the size variants:
1. `result.ok === true`
2. `result.sha256OriginalHex === result.sha256DecryptedHex`
3. `result.bytes === <size>`
4. Chunk count matches `ceil(<size> / 1048576)` for nonzero, else 0.
5. Parsed metadata: `version === 1`; `recipients.length === 1`; `recipients[0].label === 'self'`; `recipients[0].recipient_pubkey === result.metadata.sender_pubkey` (because self).

For tamper tests:
1. The promise rejects.
2. The rejection code matches the expected one.
3. The destination plaintext file does not exist (or is empty) after the failure.

### 8.4 Manual verification on device

1. Install on a physical iPhone via Xcode Run.
2. Open the dev picker → "Secure Enclave test" → ensure a key exists.
3. Open the dev picker → "Crypto Core round-trip".
4. Tap each `Run round-trip` button in turn. Each shows green Match within ~1 s for ≤ 16 MiB.
5. Tap each `Tamper` button. Each shows the expected red error code and "tamper detected ✓".
6. Force-quit, relaunch, re-run a 1 MiB round-trip. Still passes (ciphertext decrypt depends on SE key being unchanged across launches — confirms SE-key persistence is hooked through correctly).

### 8.5 Out of scope for B1 verification

- No XCTest unit tests in B1. Add in a follow-up B1.1 once the surface is stable.
- No fuzzing.
- No performance budgets (the round-trip times shown are informational only).

---

## 9. File-by-File Change List

| Path | Action | Rough LOC | Notes |
|---|---|---|---|
| `apps/mobile/ios/mobile/CryptoCore.h` | **new** | ~10 | Match `SecureEnclave.h` style — empty `RCTBridgeModule` interface declaration. |
| `apps/mobile/ios/mobile/CryptoCore.m` | **new** | ~150 | Obj-C bridge: `RCT_EXPORT_MODULE`, `RCT_EXPORT_METHOD` × 3, parameter unpacking, dispatching to `CryptoCoreImpl`. Mirrors `SecureEnclave.m`'s error-propagation idioms. |
| `apps/mobile/ios/mobile/CryptoCoreImpl.swift` | **new** | ~450 | The heart of the module. Sections: random, file I/O, AES-GCM stream, HKDF, ECIES wrap/unwrap, metadata builder/parser, error helpers, public `@objcMembers` API. |
| `apps/mobile/ios/mobile/mobile-Bridging-Header.h` | **new** | ~5 | Empty bridging header (`#import <React/RCTBridgeModule.h>` for completeness). Required for Swift to live in this target. |
| `apps/mobile/ios/mobile.xcodeproj/project.pbxproj` | **modified** | +30 lines | Add the three new sources to PBXBuildFile/PBXFileReference/Sources phase exactly the way `SecureEnclave.{h,m}` were added. Set `SWIFT_OBJC_BRIDGING_HEADER = mobile/mobile-Bridging-Header.h`, `SWIFT_VERSION = 5.0`, `CLANG_ENABLE_MODULES = YES`. **No new frameworks** — `Security.framework` already linked; `CryptoKit` is auto-linked when used from Swift. |
| `apps/mobile/src/crypto/cryptoCore.ts` | **new** | ~120 | TS wrapper per §4. |
| `apps/mobile/src/screens/dev/CryptoTestScreen.tsx` | **new** | ~280 | Dev test screen per §8. |
| `apps/mobile/src/navigation/types.ts` | **modified** | +1 | Add `CryptoTest: undefined` to `RootStackParamList`. |
| `apps/mobile/src/navigation/RootNavigator.tsx` | **modified** | +2 | Import + register `<Stack.Screen name="CryptoTest" />`. |
| `apps/mobile/src/dev/ScreenPicker.tsx` | **modified** | +4 | Append the "Crypto Core round-trip" entry to the existing "Dev tools" group. |

**Total new code:** ~1 020 LOC (mostly Swift). **Total modifications:** ~40 LOC across three TS files and the pbxproj. **No new npm packages, no new pods.**

---

## 10. Open Questions

### Resolved

- **ECIES schema extension** — deferred. B1 uses `ECDH(self_priv, self_pub)`. No `ephemeral_pubkey` field. (See §7.2.)
- **Per-video HKDF salt** — deferred. Static salt = `SHA-256("bystander.v1.kek.salt")`. (See §7.3.)
- **Swift + CryptoKit** — confirmed. (See §7.4.)

### Still open (low-stakes)

1. **Spec file location.** This document lives at `docs/specs/track-b-crypto-core.md`. Existing specs in this repo live under `docs/superpowers/specs/`. Stay here or move?

2. **`selfRoundTrip` test convenience method.** Worth keeping, or should the JS layer compose `encryptFile + decryptFile + sha256` on its own? (Recommendation: keep — multi-MB SHA-256 in JS is slow.)

3. **`video_id` generation in B1.** Track C will eventually have the AWS Lambda assign the id. For B1, the native module generates a ULID-shaped string. Confirm that's acceptable as a placeholder, or skip the `video_id` field entirely until Track C.

4. **Empty plaintext file (0 bytes).** Allowed? Spec says yes (`chunk_count = 0`, header still written). If the answer is "no, reject `CC_INPUT_EMPTY`", easy to enforce — flagging because it's a behavior choice.

5. **Tamper-test scope on the dev screen.** §8.2 includes two tamper buttons (chunk byte flip + wrap_nonce mutation). Useful or noisy? Easy to drop if you'd rather keep the screen lean.

6. **`NSFileProtection*` class for the test-screen plaintext.** §7.5 picks `CompleteUntilFirstUserAuthentication` for B1 dev plaintext and notes `Complete` for real video plaintext in Track D. Confirm this is a reasonable distinction.

7. **AAD on chunk seal.** §7.1 deliberately does *not* feed `chunk_index` as AAD. Defensible because reorder/truncate fails at the next chunk's tag. If you'd like belt-and-braces (`AAD = uint64(chunk_index)`), call it out for v1 instead of v2 of the format.

---

## 11. Acceptance Criteria — Track B (Phase B1)

The track is complete when **all** of the following pass on a physical iPhone (any model with Secure Enclave, iOS 16+):

### A. Build & lint

1. `pnpm --filter @bystander/mobile typecheck` passes.
2. `pnpm --filter @bystander/mobile lint` passes.
3. iOS Debug and Release builds via `xcodebuild` succeed without warnings about Swift/Obj-C bridging.
4. App runs on the iOS simulator without crashing on app launch (the `CryptoTest` screen is allowed to refuse to run, surfacing `SE_UNAVAILABLE`, on simulator).

### B. Native module surface

5. `NativeModules.CryptoCore` is non-`undefined` at runtime on iOS.
6. All four exported methods (`encryptFile`, `decryptFile`, `selfRoundTrip`, plus any helper) reject with the documented codes when given invalid inputs (missing file, malformed metadata, etc.).

### C. Round-trip correctness

7. Round-trip test passes for plaintext sizes: 0 B, 1 KiB, exactly 1 MiB, 1 MiB + 1 B, 16 MiB. SHA-256 of decrypted equals SHA-256 of original in every case.
8. The on-disk ciphertext file's first 4 bytes are `WTNS`. `version` byte is `0x01`. Header parses to (chunk_size_bytes, total_plaintext_bytes, chunk_count) consistent with the input.
9. The emitted `recipients.json`:
   - Validates against the schema in §6.
   - `version === 1`.
   - `aes_chunk_size === 1048576`.
   - `recipients.length === 1`, `recipients[0].label === 'self'`.
   - `recipients[0].recipient_pubkey === sender_pubkey`.
   - All hex fields are 130 chars and start with `04`.
   - All base64 fields decode without error.

### D. Tamper detection

10. Mutating a single byte in the on-disk ciphertext (anywhere in chunk-0 ct/tag) causes `decryptFile` to reject with `CC_DECRYPT_AUTH_FAILED` and produce no plaintext file.
11. Mutating any byte of `wrapped_key` or `wrap_nonce` in metadata causes `decryptFile` to reject with `CC_KEY_UNWRAP_FAILED`.
12. Mutating any single byte of the on-disk header (e.g. `chunk_size_bytes`) causes `decryptFile` to reject with `CC_VERSION_UNSUPPORTED` or `CC_DECRYPT_AUTH_FAILED` (depending on which byte).

### E. Persistence & lifecycle

13. After the dev test screen runs and unmounts, no `cryptocore-test/*` files remain in `NSTemporaryDirectory()`.
14. After force-quit and relaunch, a new round-trip still succeeds (i.e. nothing in the encrypt/decrypt path depends on volatile in-memory state beyond the SE key, which persists).

### F. SE integration

15. `CryptoCore` reuses the existing `kSecAttrApplicationTag = "video.bystander.witness.deviceKey"` and never creates or modifies an SE key. Deleting the SE key via the Secure Enclave test screen and then attempting a round-trip rejects with `CC_SE_KEY_MISSING`.

### G. Dev screen wiring

16. The dev picker's "Dev tools" group shows both "Secure Enclave test" and "Crypto Core round-trip" entries.
17. Navigating to `CryptoTest` from any state of the app (onboarding, main tabs, SE test screen) succeeds.
18. The screen renders the "no SE key" state correctly when the key has been deleted, and disables the run buttons.

### H. Documentation

19. This spec lands at the agreed path (see open question 1) and is referenced in any subsequent implementation PR.

---

## Appendix A — Pseudocode reference (illustrative, not a contract)

```
STATIC_SALT = SHA256(b"bystander.v1.kek.salt")     # 32 bytes, compile-time constant
INFO        = b"bystander.v1.kek"

encrypt_file(plaintextPath, ciphertextPath, recipients):
    K = random_bytes(32)

    open ct file at ciphertextPath
    ct.write(b"WTNS" || 0x01 || 0x00*3 ||
             u32_be(CHUNK_SIZE) ||
             u64_be(plaintext_total_size) ||
             u64_be(chunk_count))

    for chunk in stream_read(plaintextPath, CHUNK_SIZE):
        nonce = random_bytes(12)
        c, tag = AES_GCM_seal(key=K, nonce=nonce, plaintext=chunk, aad=None)
        ct.write(nonce || c || tag)

    md = {
      "version": 1,
      "video_id": new_ulid(),
      "sender_pubkey": hex(SE.public_key),
      "aes_chunk_size": CHUNK_SIZE,
      "recipients": []
    }
    for r in recipients:
        # B1 self: peer_pub == self_pub. B2 contact (future): peer_pub == contact_pub.
        peer_pub = hex_to_p256_pub(r.recipientPublicKeyHex)
        SS_i  = SecKeyCopyKeyExchangeResult(SE_priv, ECDHStandard, peer_pub)
        KEK_i = HKDF_SHA256(SS_i, salt=STATIC_SALT, info=INFO, length=32)
        wrap_nonce = random_bytes(12)
        wrapped, tag = AES_GCM_seal(key=KEK_i, nonce=wrap_nonce, plaintext=K, aad=None)
        md.recipients.append({
          "label": r.label,
          "recipient_pubkey": r.recipientPublicKeyHex,
          "wrap_nonce": b64(wrap_nonce),
          "wrapped_key": b64(wrapped || tag),
        })
    zero(K)
    return canonical_json(md), stats

decrypt_file(ciphertextPath, plaintextPath, metadata, label):
    entry    = metadata.recipients.find(label)
    # B1 self: peer_pub from sender_pubkey (== own pub). B2 contact: also sender_pubkey
    # (because that's the SE pubkey of whoever encrypted, regardless of who is decrypting).
    peer_pub = hex_to_p256_pub(metadata.sender_pubkey)
    SS  = SecKeyCopyKeyExchangeResult(SE_priv, ECDHStandard, peer_pub)
    KEK = HKDF_SHA256(SS, salt=STATIC_SALT, info=INFO, length=32)
    K   = AES_GCM_open(key=KEK, nonce=b64dec(entry.wrap_nonce), ct=b64dec(entry.wrapped_key))

    open ct file, read header, assert MAGIC, version=1, chunk_size_bytes==metadata.aes_chunk_size
    open pt file at plaintextPath
    for i in range(chunk_count):
        nonce = ct.read(12)
        size  = CHUNK_SIZE if i < chunk_count-1 else (total_plaintext_bytes - i*CHUNK_SIZE)
        c     = ct.read(size)
        tag   = ct.read(16)
        plain = AES_GCM_open(key=K, nonce=nonce, ct=c||tag, aad=None)
        pt.write(plain)
    zero(K)
```
