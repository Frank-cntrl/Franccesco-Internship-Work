**Conformance: Ephemeral Sender Keys -- Audit Fix**

**Invariants touched:** D5 (raw keys internal), D8 (X25519 sharing), D22 (before-the-fact sharing), D24 (per-contact wrapping)

**Verification layers:** Build (1), Lint (2), Unit (3), Invariant (4)

**Autonomy level:** REVIEW

**Claims:**

- `wrap_current_video_key` generates a fresh ephemeral X25519 keypair on every call via `X25519StaticSecret::random_from_rng(OsRng)`.
- The ephemeral private key is used for ECDH with the contact's public key and is discarded when the function returns (stack-allocated, not stored in vault).
- The ephemeral public key is embedded in the first 32 bytes of the wrapped blob, replacing the vault's static X25519 public key.
- The vault's static X25519 keypair is no longer required for wrapping. The function only requires an initialized vault with a loaded video key.
- Wire format is unchanged: `pubkey(32) || nonce(12) || ciphertext(32) || auth_tag(16)` = 92 bytes. Only the semantics of the pubkey field changed (ephemeral, not static).
- `unwrap_contact_video_key` requires zero changes -- it already reads the pubkey from the blob opaquely.
- `derive_inbox_x25519_keypair` is unchanged.
- This eliminates sender linkability: the server (or anyone with blob access) can no longer correlate wrapped blobs to the same sender by comparing the embedded public key.

**Test coverage:**

- `test_ephemeral_key_uniqueness_across_wraps` -- Two consecutive wraps embed different public keys (primary linkability detection)
- `test_embedded_pubkey_is_not_vault_static_key` -- Blob pubkey does NOT match vault's static X25519 pubkey
- `test_ephemeral_keys_unique_across_contacts` -- 5 wraps for different contacts produce 5 different embedded pubkeys
- `test_wrap_succeeds_without_vault_x25519_keypair` -- Wrapping succeeds without vault X25519 keypair (only needs video key)
- `test_ephemeral_cross_contact_isolation` -- Cross-contact ephemeral key uniqueness + ciphertext isolation
- `test_ephemeral_key_statistical_uniqueness` -- 100 wraps all produce unique embedded pubkeys, none match vault static key
- `test_ephemeral_wrap_roundtrip_recovers_video_key` -- Round-trip still works with ephemeral keys
- `test_ephemeral_wrap_roundtrip_with_inbox_keys` -- Round-trip works with per-inbox derived keys + ephemeral sender
- `test_ephemeral_blob_size_unchanged` -- Wire format remains exactly 92 bytes
- `test_wrap_without_x25519_keypair_errors` -- Updated: now asserts wrapping succeeds (was: asserted failure)
- `golden_sharing_blob_structure` -- Updated: ephemeral pubkeys differ across wraps (was: static pubkey identical across wraps)
- All 5 invariant tests in `sharing_invariants.rs` pass without modification (D8, D22, D24)
- All 37 sharing tests pass. All 17 golden master tests pass. Full workspace: 0 failures.

**Files changed:**

- `rust/witness-core/src/sharing.rs:71-127` -- `wrap_current_video_key`: replaced `vault.x25519_keypair_bytes()` with ephemeral `X25519StaticSecret::random_from_rng(OsRng)` + `X25519PublicKey::from(&ephemeral_secret)`. Ephemeral secret used for ECDH. Ephemeral public embedded in blob.
- `rust/witness-core/tests/sharing_tests.rs:837-874` -- `test_wrap_without_x25519_keypair_errors`: updated to assert success (was: assert error). Comment explains behavioral change per audit fix 2026-02-11.
- `rust/witness-core/tests/golden_master_tests.rs:650-714` -- `golden_sharing_blob_structure`: updated to expect ephemeral pubkeys (differ across wraps, not equal to vault static key). Comment explains behavioral change per audit fix 2026-02-11.
