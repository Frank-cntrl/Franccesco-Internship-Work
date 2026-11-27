# Fix: X25519 Keypair Not Persisted Across App Restarts

## Context

Shared video playback fails with "Unable to play this video" on the recipient's device. Root cause: the X25519 root **secret** is generated randomly on first vault init and stored only in vault memory (the **pubkey** is stored in Keychain). On app restart, `generateAndStoreX25519Pubkey()` sees the pubkey in Keychain and skips `generateX25519Keypair()`, so the vault's `x25519_keypair` field stays `None`. Every `unwrapContactVideoKey()` call fails with `CryptoError`.

The fix follows the same wrap/unwrap pattern used by video keys (`generate_video_key` at vault.rs:287, `load_video_key` at vault.rs:303): wrap the X25519 secret with the library key before persisting, unwrap on reload. This keeps the X25519 private key from crossing FFI in the clear, consistent with D24.

## Section 1: Rust Core Changes

### 1.1 Modify `generate_x25519_keypair` return type + add `load_x25519_keypair`

**Files:** `rust/witness-core/src/vault.rs`, `rust/witness-core/src/lib.rs`

- Change `generate_x25519_keypair` to return `X25519KeypairResult { wrapped_secret, public_key }` instead of `Vec<u8>`
- Add `X25519KeypairResult` UniFFI record to vault.rs
- Add `load_x25519_keypair` method mirroring `load_video_key`
- Update FFI wrappers in lib.rs

### 1.2 Update all Rust callers (.public_key)

**Files:** `tests/sharing_tests.rs`, `tests/x25519_tests.rs`, `tests/golden_master_tests.rs`, `tests/uniffi_boundary_tests.rs`, `tests/invariants/sharing_invariants.rs`, `tests/invariants/x25519_invariants.rs`, `fuzz/fuzz_targets/*.rs`

All Rust callers: change `vault.generate_x25519_keypair()?` to `vault.generate_x25519_keypair()?.public_key`.

### 1.3 Add Rust tests for X25519 persistence round-trip

**Files:** `rust/witness-core/tests/sharing_tests.rs`

**Test scenarios:**
- Generate returns wrapped + pubkey: `result.wrapped_secret` non-empty, `result.public_key.len() == 32`
- Load valid wrapped secret: generate → extract wrapped_secret → load → succeeds
- Load corrupted blob: `load_x25519_keypair(vec![0u8; 10])` → CryptoError
- Round-trip after vault reinit: init vault RC1 → generate → save wrapped → clear → reinit RC1 → load → wrap+unwrap video key succeeds

## Section 2: Swift Bindings + iOS Changes

### 2.1 Regenerate Swift bindings

**Files:** `witness-validation/ios/Witness/Generated/witness_core.swift`

`cargo build --manifest-path rust/Cargo.toml` then copy regenerated witness_core.swift.

### 2.2 Update VaultManager.swift for X25519 persistence

**Files:** `witness-validation/ios/Witness/Services/VaultManager.swift`

New `generateAndStoreX25519Pubkey` logic:
1. Check for wrapped secret at Keychain key `witness_x25519_secret_{userId}`
2. If found: call `loadX25519Keypair(vault:wrappedSecret:)`. On success return. On failure log and fall through.
3. If not found (or fallthrough): call `generateX25519Keypair(vault:)`, store `.wrappedSecret` then `.publicKey` in Keychain.

### 2.3 Update all Swift test callers (.publicKey)

**Files:** `SharingFlowIntegrationTests.swift`, `WrappedKeyTests.swift`, `SharedVideosTests.swift`, `VideoPlaybackTests.swift`, `CryptoVaultIntegrationTests.swift`, `BuildIntegrationTests.swift`

All Swift test callers: change `try generateX25519Keypair(vault:)` to `try generateX25519Keypair(vault:).publicKey`.

### 2.4 Add iOS tests for X25519 persistence

**Files:** `witness-validation/ios/WitnessTests/` (new or existing test file)

**Test scenarios:**
- Keypair reloads on second init: generates on first init, loads (not regenerates) on second
- Corruption triggers regeneration: corrupt wrapped secret → load fails → regenerates
- End-to-end restart unwrap succeeds: generate + wrap video key → reinit vault → unwrap succeeds

## Verification

1. `cargo test --manifest-path rust/Cargo.toml` — all Rust tests pass
2. `xcodebuild test -scheme Witness` — all iOS tests pass
3. `scripts/verify.sh` — full verification passes
