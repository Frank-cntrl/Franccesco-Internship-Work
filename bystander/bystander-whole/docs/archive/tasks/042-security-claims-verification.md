# Task #42: Verify Security Claims in SECURITY-MODEL.md

**Type:** Research / Verification
**Priority:** P1
**Phase:** Foundational
**Status:** Pending

---

## Description

The SECURITY-MODEL.md document makes claims about cryptographic implementation that are based on code reading, not verified behavior. Claims labeled "KNOW" should be verified facts, not assumptions.

This task systematically verifies each security-critical claim and documents the evidence.

---

## Why This Matters

- Security claims must be verifiable, not assumed
- "We use Argon2id" means nothing if we haven't confirmed it
- False confidence in security is worse than acknowledged uncertainty
- Legal/PR risk if claims don't match reality

---

## Claims to Verify

### Authentication & Key Derivation

| # | Claim | How to Verify | Verified? |
|---|-------|---------------|-----------|
| 1 | Password → Argon2id → Master Key (32 bytes) | Unit test with known input/output, check algorithm |  |
| 2 | Argon2id params: m=64MB, t=3, p=1 | Inspect MasterKeyManager.kt constants |  |
| 3 | Master key salt stored on server | Check D1 schema + actual DB record after signup |  |
| 4 | Master key NEVER stored (re-derived each login) | Audit all storage: SharedPrefs, Keystore, server |  |
| 5 | X25519 keypair generated at signup | Check DB for public key, verify 32-byte X25519 format |  |
| 6 | X25519 private key wrapped with master key | Decrypt with known master key, verify unwrap works |  |
| 7 | Ed25519 signing keypair generated | Check DB for public key, verify Ed25519 format |  |
| 8 | Recovery key: 256-bit, base58 encoded | Check generation code, verify output format |  |
| 9 | Recovery key displayed ONCE only | UI test: verify not retrievable after initial display |  |
| 10 | Server stores SHA-256(recovery_key), not key | Check DB schema + compare hash vs actual key |  |
| 11 | JWT access token: 15 min expiry | Decode actual token, check exp claim |  |
| 12 | JWT refresh token: 7 days expiry | Decode actual token, check exp claim |  |

### Encryption

| # | Claim | How to Verify | Verified? |
|---|-------|---------------|-----------|
| 13 | Video key: AES-256 (32 bytes random) | Check KeyManager.kt generation |  |
| 14 | Chunk key derived via HKDF-SHA256 | Unit test with known video key + index |  |
| 15 | HKDF info string: "witness-chunk-{index}" | Inspect KeyManager.kt |  |
| 16 | Encryption: AES-256-GCM | Check ChunkEncryptor.kt algorithm selection |  |
| 17 | Nonce: 12 bytes random per chunk | Check ChunkEncryptor.kt nonce generation |  |
| 18 | Auth tag: 16 bytes | Check GCM output format |  |
| 19 | Provenance embedded in chunk plaintext | Decrypt test chunk, verify provenance present |  |
| 20 | Chunk format: [nonce][ciphertext][tag] | Decrypt test chunk, verify byte layout |  |

### Sharing & Inboxes

| # | Claim | How to Verify | Verified? |
|---|-------|---------------|-----------|
| 21 | X25519 key wrapping for video keys | Unit test: wrap + unwrap roundtrip |  |
| 22 | Server stores inbox_id + wrapped_key only | Check video_inbox table schema |  |
| 23 | Server does NOT store contact names | Audit D1 schema, grep for contact storage |  |
| 24 | Contact names stored ONLY on device | Check TrustedContactsRepository storage |  |

### Recovery

| # | Claim | How to Verify | Verified? |
|---|-------|---------------|-----------|
| 25 | Recovery key unwraps master key | Unit test with known recovery key |  |
| 26 | Password reset re-wraps all video keys | Test password reset, verify old videos accessible |  |
| 27 | Lost recovery key + password = permanent loss | Attempt recovery without either, confirm failure |  |

### Server-Side

| # | Claim | How to Verify | Verified? |
|---|-------|---------------|-----------|
| 28 | IP addresses not logged | Audit CF Worker code, check CF dashboard settings |  |
| 29 | Relay metadata not logged | Audit inbox routes, verify no sender/recipient logging |  |
| 30 | Ed25519 signature verified before storage | Test upload with bad signature, verify rejection |  |

---

## Verification Process

For each claim:
1. **Inspect code** - Find the implementation
2. **Write/run test** - If no test exists, create one
3. **Document evidence** - Screenshot, test output, or code reference
4. **Update status** - Mark verified with date and evidence location

---

## Success Criteria

- [ ] All 30 claims verified or marked as unverified with explanation
- [ ] Evidence documented for each verified claim
- [ ] SECURITY-MODEL.md updated: BUILT → KNOW for verified claims
- [ ] Any false claims corrected
- [ ] Unverified claims remain BUILT with note on how to verify

---

## Definition of Done

Verification report complete. SECURITY-MODEL.md updated to reflect actual verified state. the team reviews and approves.

---

## Dependencies

- **Blocked by:** None
- **Blocks:** Accurate security documentation, external security review

---

## Notes

This is tedious but essential. We cannot claim security properties we haven't verified.
