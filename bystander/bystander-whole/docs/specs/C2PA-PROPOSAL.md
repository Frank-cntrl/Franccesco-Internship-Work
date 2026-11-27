# C2PA Integration Proposal

**Status:** PROPOSAL — For review during architecture consolidation
**Date:** 2026-02-07
**Related:** Evidence Integrity bundle (#100, #104-106, #109, #110)

---

## Summary

Proposal to add C2PA (Coalition for Content Provenance and Authenticity) manifests to video content using self-signed certificates. This provides industry-standard provenance metadata that is cryptographically verifiable after decryption, without external dependencies or Trust List requirements.

**Recommendation:** Implement as part of Evidence Integrity bundle (P1, pre-MVP).

---

## What Is C2PA?

C2PA is an open standard (Adobe, Microsoft, Google, BBC) that embeds cryptographically signed provenance metadata into media files. It answers: "Who created this content, when, and has it been modified?"

### How It Works

```
Content → Generate manifest (assertions + hash) → Sign with X.509 cert → Embed in file
```

A C2PA manifest contains:
- **Assertions**: Claims about the content (device, timestamp, edits)
- **Hard binding**: SHA-256 hash linking manifest to content
- **Signature**: X.509 certificate proving who made the claims

### Industry Adoption

- Google Pixel 10 embeds C2PA natively (Sept 2025)
- Adobe Creative Cloud apps sign with C2PA
- News organizations exploring C2PA for verification
- Android SDK available: [c2pa-android](https://github.com/contentauth/c2pa-android)

---

## The Problem With Standard C2PA for Witness

C2PA assumes content is viewable. Our content is E2E encrypted.

| Standard C2PA | Witness |
|---------------|---------|
| Content visible | Content encrypted |
| Verifier hashes content | Verifier can't see content |
| Identity-linked certs | Anonymous device attestation |
| Trust List membership | No external dependencies |

**Core tension:** C2PA is designed for transparency. Witness is designed for privacy.

---

## Proposed Approach: C2PA Inside Encrypted Payload

### Design

Embed C2PA manifest inside the encrypted chunk, verifiable after decryption.

```
Recording Flow:
1. Capture video chunk (plaintext)
2. Generate C2PA manifest:
   - Assertions: device info, timestamp, GPS (encrypted anyway)
   - Hard binding: SHA-256(chunk)
   - Signature: Self-signed X.509 cert (key in StrongBox)
3. Bundle: [C2PA manifest || video chunk]
4. Encrypt bundle with AES-256-GCM (existing flow)
5. Sign encrypted blob with Ed25519 (existing flow)
6. Upload

Verification Flow (after decryption):
1. Decrypt bundle
2. Extract C2PA manifest + video chunk
3. Standard C2PA verification succeeds
```

### What We Sign With

**Self-signed X.509 certificate** with private key in StrongBox/Secure Enclave.

- Cryptographically valid signature
- Hardware-bound key (non-extractable)
- NOT on C2PA Trust List

### Why Self-Signed Is Sufficient

"Untrusted" in C2PA means the signer isn't on the Trust List. It does NOT mean:
- The signature is invalid
- The content might be fake
- The cryptography is broken

| Verification Aspect | Self-Signed | Trust List |
|---------------------|-------------|------------|
| Signature mathematically valid | ✓ | ✓ |
| Hash matches content | ✓ | ✓ |
| Content unmodified since signing | ✓ Provable | ✓ Provable |
| Signer on C2PA Trust List | ✗ | ✓ |

For forensic/legal use, cryptographic validity is what matters. An expert witness can verify the signature and explain the Trust List distinction.

### Combined With Existing Attestation

We have TWO independent attestation paths:

1. **C2PA manifest**: Proves content signed by hardware-bound key
2. **Android Key Attestation**: Proves key lives in genuine Google-certified hardware

This is stronger than Trust List membership alone.

---

## What This Enables

### Legal/Forensic Use

Forensic examiner can:
1. Decrypt content (with user's key or court order)
2. Verify C2PA manifest with standard tools
3. Confirm hardware attestation via Android certificate chain
4. Testify: "Cryptographically valid, signed by hardware-bound key, unmodified"

### Interoperability

After decryption, content is standard C2PA-compliant:
- Adobe verification tools work
- News organization verification pipelines work
- Any C2PA-compatible verifier works

### Future-Proofing

If C2PA becomes expected for evidence credibility:
- We already have it
- Upgrade path to Trust List membership exists if needed

---

## What This Does NOT Provide

1. **Pre-decryption verification**: Can't verify C2PA on encrypted blob (by design)
2. **Trust List "green checkmark"**: Self-signed = "untrusted signer" label
3. **Platform badges**: Platforms requiring Trust List won't show credentials

These are acceptable trade-offs given our privacy-first architecture.

---

## Implementation

### Dependencies

- [c2pa-android SDK](https://github.com/contentauth/c2pa-android) (AAR library)
- Uses c2pa-rs (Rust) under the hood

### Key Components

```kotlin
// Certificate generation (once per device)
val keyPair = generateKeyPairInStrongBox()
val cert = selfSignX509Certificate(keyPair)

// Per-chunk signing
val manifest = C2PA.createManifest(
    content = videoChunk,
    assertions = listOf(
        DeviceAssertion(model, manufacturer),
        TimestampAssertion(recordingTime),
        LocationAssertion(gps)  // Already encrypted
    ),
    signer = StrongBoxSigner(keyPair, cert)
)

// Bundle and encrypt
val bundle = manifest.bytes + videoChunk
val encrypted = encrypt(bundle, chunkKey)
```

### Overhead

- ~10-20 KB per chunk (manifest size)
- Signing latency: <50ms per chunk (StrongBox)
- SDK size: ~2-3 MB (native libraries)

### Integration Points

| Component | Change |
|-----------|--------|
| ChunkEncryptor | Bundle manifest before encryption |
| VideoExporter | Extract and include manifest in export |
| Verification tool (#110) | C2PA verification support |

---

## Alternatives Considered

### 1. Trust List Membership

**Approach:** Witness operates CA, issues certs, applies to Trust List.

**Rejected because:**
- Heavy infrastructure (CA operations)
- Dependency on C2PA governance
- Opaque acceptance criteria
- Ongoing conformance requirements

### 2. Third-Party Signing Service

**Approach:** Use external C2PA signing service.

**Rejected because:**
- External dependency
- Privacy concern (service sees request metadata)
- Per-signature cost
- Availability dependency

### 3. No C2PA

**Approach:** Rely solely on existing Ed25519 signing + attestation.

**Still viable, but:**
- Misses industry momentum
- May face "where's the C2PA?" questions as standard matures
- Low incremental cost to add

### 4. C2PA on Ciphertext

**Approach:** Sign the encrypted blob, not plaintext.

**Rejected because:**
- Non-standard (C2PA expects to hash visible content)
- Verifiers would fail (hash mismatch)
- Doesn't prove content authenticity, just blob authenticity

---

## Relationship to Existing Work

### Evidence Integrity Bundle (#100, #104-106, #109, #110)

C2PA complements planned work:

| Task | Relationship |
|------|--------------|
| #100 Dual signing | C2PA manifest is the "plaintext signature" layer |
| #104 Hardware-backed Ed25519 | Same StrongBox, different key for C2PA (X.509) |
| #105 Android Key Attestation | Attests both Ed25519 and X.509 keys |
| #109 Desktop export | Include C2PA manifest in export |
| #110 Verification tool | Add C2PA verification |

### Current Signing Architecture

```
Current:
  Chunk → Encrypt → Sign(ciphertext, Ed25519) → Upload

Proposed:
  Chunk → C2PA(chunk, X.509) → Bundle → Encrypt → Sign(ciphertext, Ed25519) → Upload
```

Two signature layers:
1. **Inner (C2PA)**: Proves plaintext authenticity
2. **Outer (Ed25519)**: Proves ciphertext integrity

---

## Decision Requested

**Approve adding C2PA to Evidence Integrity bundle scope?**

If approved:
1. Add to #100 (dual signing) scope
2. Implementation during pre-MVP Evidence Integrity work
3. Verification support in #110

---

## References

- [C2PA Specification](https://spec.c2pa.org/specifications/specifications/2.3/specs/C2PA_Specification.html)
- [c2pa-android SDK](https://github.com/contentauth/c2pa-android)
- [World Privacy Forum: Privacy Analysis](https://worldprivacyforum.org/posts/privacy-identity-and-trust-in-c2pa/)
- [Google Pixel C2PA Implementation](https://security.googleblog.com/2025/09/pixel-android-trusted-images-c2pa-content-credentials.html)
- [WITNESS.org C2PA Analysis](https://blog.witness.org/2021/12/witness-and-the-c2pa-harms-and-misuse-assessment-process/)
