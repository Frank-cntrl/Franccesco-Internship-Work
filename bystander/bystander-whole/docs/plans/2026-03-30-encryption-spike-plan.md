# Encryption Feasibility Spikes — Technical Plan

**Date:** 2026-03-30
**Status:** Planning
**Requirements:** [[docs/specs/encryption-sharing-stories.md]]

## Overview

**Critical question:** Can we build a mechanism for encryption, sharing, & decryption that meets Civil Rights use-case requirements, is useful for Jotto, and fits within Jotto's bandwidth?

This is a spike plan — not a production implementation plan. Each spike is a throwaway proof-of-concept that validates one layer of the encryption architecture. Spikes are ordered as a critical path: each one builds on the previous, and a failure at any point identifies where the blocker is.

**Assumptions:**
- Nothing is built. Start from scratch.
- Team is interns validating feasibility.
- Focus is encryption mechanics, not app UI or backend infrastructure.
- Any language is fine for spikes (Python, TypeScript, Rust — whatever is fastest to prove the point).

## Architecture Under Test

```
Spike 1: Can I encrypt and decrypt content?
    ↓
Spike 2: Can I wrap a key with another key, and unwrap it?
    ↓
Spike 3: Can two parties who've never met create a shared secret (DH)?
    ↓
Spike 4: Can I combine 1+2+3 into an E2E sharing flow?
    ↓
Spike 5: Can I wrap a key with a human-readable code and recover it?
    ↓
Spike 6: Can I do all of this on a mobile device?
```

Each spike has a **Go/No-Go** outcome. If a spike fails, we know exactly which layer is the problem.

---

## Spike 1: Basic Encryption/Decryption

#### 1.1 Encrypt and decrypt a file with AES-256-GCM

**Depends on:** none
**Files:** `spikes/01-basic-encryption/encrypt_decrypt.py` (or .ts, .rs — whatever the intern is fastest in)

Prove: I can take a file (simulate a video chunk), encrypt it with a random 256-bit key, and decrypt it back to the original bytes. AES-256-GCM is the target algorithm because it provides both confidentiality and integrity (the auth tag proves the ciphertext wasn't tampered with).

**What to build:**
- Generate a random 32-byte key
- Generate a random 12-byte nonce
- Encrypt a file → output: nonce + ciphertext + auth tag
- Decrypt it back → compare to original

**Test scenarios:**
- Encrypt a 1KB file → decrypt → bytes match original
- Encrypt a 10MB file (simulating a video chunk) → decrypt → bytes match
- Tamper with one byte of ciphertext → decryption fails (auth tag rejects)
- Use wrong key → decryption fails
- Use wrong nonce → decryption fails

**Go/No-Go:** Can encrypt and decrypt arbitrary content. Tampering is detectable.

**Verify:** Run the script. Original file and decrypted file are byte-identical. Tampered/wrong-key cases fail cleanly.

---

## Spike 2: Key Wrapping

#### 2.1 Wrap a video key with a library key

**Depends on:** 1.1
**Files:** `spikes/02-key-wrapping/wrap_unwrap.py`

Prove: I can encrypt one key with another key (this is "wrapping"). The video key encrypts the content. The library key wraps the video key. If you have the library key, you can unwrap any video key. If you don't, you can't.

**What to build:**
- Generate a "library key" (random 32 bytes)
- Generate a "video key" (random 32 bytes)
- Wrap: encrypt the video key using the library key (AES-256-GCM) → wrapped blob
- Unwrap: decrypt the wrapped blob using the library key → get video key back
- Use the unwrapped video key to decrypt content from Spike 1

**Test scenarios:**
- Wrap video key → unwrap with correct library key → keys match
- Wrap video key → unwrap with wrong library key → fails
- Wrap 3 different video keys with same library key → each unwraps correctly (proves one library key handles many videos)
- Wrap video key → unwrap → use to decrypt content from Spike 1 → content matches (proves the full chain works)

**Go/No-Go:** Two-layer key model works. One library key can manage many video keys.

**Verify:** End-to-end: generate library key → generate video key → encrypt content → wrap video key → ... later ... → unwrap video key → decrypt content → matches original.

---

## Spike 3: Diffie-Hellman Key Exchange

#### 3.1 Two parties compute a shared secret without prior communication

**Depends on:** none (can run in parallel with 1.1 and 2.1)
**Files:** `spikes/03-diffie-hellman/key_exchange.py`

Prove: Two parties (Alice and Bob) each generate a keypair. Without exchanging private keys, they can both compute the same shared secret. This shared secret can be used as an encryption key.

**What to build:**
- Alice generates an X25519 keypair (private + public)
- Bob generates an X25519 keypair (private + public)
- They exchange public keys (simulate: just pass the bytes)
- Alice computes: shared_secret = DH(alice_private, bob_public)
- Bob computes: shared_secret = DH(bob_private, alice_public)
- Both shared secrets are identical

**Test scenarios:**
- Alice and Bob compute shared secrets → they match
- Alice and Charlie compute shared secrets → different from Alice-Bob (proves per-pair uniqueness)
- Use the shared secret as an AES key to encrypt/decrypt a message → works both directions
- Given only Alice's public key and Bob's public key (no private keys) → cannot derive the shared secret

**Go/No-Go:** Two parties can establish a shared secret from public keys alone. This is the foundation of the sharing model.

**Verify:** Print both shared secrets, confirm they match. Encrypt a message with one, decrypt with the other.

---

## Spike 4: End-to-End Sharing Flow

#### 4.1 Owner encrypts content, wraps key for contact, contact decrypts

**Depends on:** 1.1, 2.1, 3.1
**Files:** `spikes/04-e2e-sharing/sharing_flow.py`

Prove: The full sharing chain works. Owner encrypts a video with a video key, wraps the video key for a contact using DH, and the contact can unwrap the video key and decrypt the video. The "server" (a directory on disk) never sees any keys.

**What to build:**
- **Owner side:**
  1. Generate library key
  2. Generate video key, wrap with library key
  3. Encrypt content with video key
  4. Generate ephemeral X25519 keypair
  5. DH: ephemeral_private × contact_public = shared secret
  6. Derive wrapping key from shared secret (use HKDF or just hash it for the spike)
  7. Encrypt video key with wrapping key → envelope = [ephemeral_pubkey + encrypted_video_key]
  8. Write encrypted content + envelope to a "server" directory

- **Contact side:**
  1. Read envelope from "server" directory
  2. Extract ephemeral pubkey from front of envelope
  3. DH: contact_private × ephemeral_pubkey = same shared secret
  4. Derive same wrapping key → decrypt video key
  5. Use video key to decrypt content
  6. Compare to original

- **Server** (directory on disk):
  - Holds: encrypted content, envelope
  - Does NOT hold: library key, video key, private keys, shared secrets

**Test scenarios:**
- Full flow → contact decrypts → content matches original
- Server (directory) contains only encrypted bytes — no plaintext anywhere on "server"
- Wrong contact (different keypair) → cannot unwrap → cannot decrypt
- Two contacts with different keypairs → each gets their own envelope → each can decrypt independently
- Revoked contact: delete their envelope from the "server" → they can't get the video key (simulates server access revocation)

**Go/No-Go:** The core sharing model works end-to-end. A third party with access to the "server" directory cannot decrypt anything.

**Verify:** Owner encrypts, contact decrypts, content matches. Inspect the "server" directory — nothing readable.

---

## Spike 5: Recovery Code

#### 5.1 Wrap library key with a human-readable recovery code, recover on "new device"

**Depends on:** 2.1
**Files:** `spikes/05-recovery/recovery_flow.py`

Prove: The library key can be wrapped with a human-readable code, stored on a "server," and recovered later using only the code. The server cannot read the wrapped blob.

**What to build:**
- **Setup (simulates account creation):**
  1. Generate library key
  2. Generate recovery code (random 32 bytes → encode as readable string, e.g., hex or base32)
  3. Wrap library key with recovery code (AES-256-GCM, using recovery code bytes as the key)
  4. Upload wrapped blob to "server" (write to a file)
  5. "Forget" the library key and recovery code from memory (delete the variables)

- **Recovery (simulates new device):**
  1. User provides recovery code (input)
  2. Download wrapped blob from "server" (read the file)
  3. Unwrap library key using recovery code
  4. Use recovered library key to unwrap a video key from Spike 2
  5. Use video key to decrypt content from Spike 1

**Test scenarios:**
- Full flow → recovered library key matches original → can decrypt content
- Wrong recovery code → unwrap fails
- Tamper with the blob on "server" → unwrap fails (integrity check)
- Recovery code displayed as readable string → user could reasonably write it down

**Go/No-Go:** Recovery model works. A human-readable code can protect and restore the library key.

**Verify:** "Destroy" the original library key, recover it with only the code, decrypt content successfully.

---

## Spike 6: Mobile Feasibility

#### 6.1 Run the encryption/decryption on a mobile device

**Depends on:** 4.1, 5.1
**Files:** `spikes/06-mobile/` (iOS Swift playground or Android Kotlin script)

Prove: The crypto operations work on mobile with acceptable performance. Platform secure storage (Keychain/Keystore) can hold the library key.

**What to build:**
- Port the core operations from Spike 4 to mobile (or use a crypto library available on the platform):
  - AES-256-GCM encrypt/decrypt
  - X25519 DH key exchange
  - Key wrapping
- Store library key in Keychain (iOS) or Keystore (Android)
- Read it back on "app launch"
- Time the operations:
  - How long to encrypt a 2-second video chunk (~500KB)?
  - How long to do DH + wrap for 1 contact? For 5 contacts?
  - How long to read library key from secure storage?

**Test scenarios:**
- Encrypt 500KB chunk → < 50ms? (needs to be real-time)
- DH + wrap for 5 contacts → < 100ms? (happens at recording start)
- Read from Keychain/Keystore → < 10ms? (happens on every app launch)
- Store library key → background app → reopen → read it back → matches

**Go/No-Go:** Crypto is fast enough for real-time video recording on mobile. Platform secure storage works for key persistence.

**Verify:** Measure and report timings. Confirm Keychain/Keystore round-trip works.

---

## Critical Path

```
Spike 1 (encrypt/decrypt)  ─┐
                             ├──▶ Spike 4 (E2E sharing) ──▶ Spike 6 (mobile)
Spike 3 (DH key exchange)  ─┘           │
                                         │
Spike 2 (key wrapping) ────────▶ Spike 5 (recovery) ──────▶ Spike 6 (mobile)
```

**Parallelism:** Spikes 1, 2, and 3 can run simultaneously (3 interns, 3 spikes). Spike 4 needs all three. Spike 5 needs Spike 2. Spike 6 needs 4 and 5.

**Estimated time:** With interns unfamiliar with crypto:
- Spikes 1-3: 1-2 days each (learning curve on crypto libraries)
- Spike 4: 2-3 days (combining the pieces)
- Spike 5: 1 day (straightforward once Spike 2 works)
- Spike 6: 2-3 days (platform-specific crypto libraries, Keychain/Keystore APIs)

**Total: ~2 weeks with 2-3 interns working in parallel.**

## Risks and Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| Interns unfamiliar with crypto libraries | Slow start on Spikes 1-3 | Provide specific library recommendations per language (Python: `cryptography`, JS: `libsodium-wrappers`, Rust: `aes-gcm` + `x25519-dalek`) |
| X25519 not available on chosen platform | Blocks Spike 3 | X25519 is widely available. Fallback: use ECDH with P-256 (available everywhere including iOS Secure Enclave) |
| Mobile crypto performance too slow | Blocks Spike 6 | Unlikely — AES-256-GCM and X25519 are hardware-accelerated on modern phones. If slow, check for software fallback and enable hardware acceleration flags |
| Key storage API differences between iOS and Android | Complicates Spike 6 | Spike 6 can target one platform first. Both Keychain and Keystore support symmetric key storage. |
| Interns build production code instead of throwaway spikes | Scope creep | Each spike is one script file. No app architecture, no UI, no server. If it's more than one file, it's too complex. |

## Go/No-Go Decision Framework

After all spikes complete:

| Result | Decision |
|--------|----------|
| All 6 spikes pass | **Go.** The architecture is feasible. Proceed to implementation planning. |
| Spikes 1-5 pass, Spike 6 has performance issues | **Conditional Go.** Architecture works, need to optimize for mobile. Investigate hardware-accelerated crypto libraries. |
| Spike 4 fails (E2E sharing doesn't work) | **Redesign sharing.** The DH model has a problem. Investigate alternatives before proceeding. |
| Spike 3 fails (DH not feasible) | **Major redesign.** Need a different key exchange mechanism. Consider server-mediated key exchange (weaker security model). |
| Spikes 1-2 fail (basic encryption doesn't work) | **Not feasible.** Fundamental crypto operations don't work on target platform. (Extremely unlikely — would indicate a tooling problem, not an architecture problem.) |
