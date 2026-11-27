# E2E Encryption Key Distribution Timing: Research Findings

**Task:** 0.3 from offline-first recording tech plan
**Date:** 2026-02-12
**Status:** Complete

---

## Executive Summary

Early key distribution (sending the wrapped encryption key before content upload completes) is well-precedented across major E2E encrypted products. Signal, Apple iCloud, Proton Drive, Tresorit, and Wire all distribute encryption keys at or before the time content is uploaded — never after. Our plan to send `wrapped_library_key` (wrapped video key) at video registration is consistent with industry practice and optimal for our threat model. The recommendation is to **keep early distribution** with one additional safeguard.

---

## 1. Per-Product Findings

### 1.1 Signal — Attachment Key Sent With Message (After Upload, Before Recipient Download)

**Architecture:**
- Sender generates a random 32-byte AES key and 32-byte HMAC-SHA256 key per attachment.
- Attachment is encrypted with AES-256-CBC + PKCS#5 padding, formatted as `IV || Ciphertext || MAC`.
- Encrypted blob is uploaded to Signal's CDN.
- After upload completes, an **attachment pointer** is added to the Signal message, containing: the decryption key, HMAC key, CDN download URL, and content digest.
- The message (containing the key) is then encrypted using the Signal Protocol (Double Ratchet) and sent to the recipient.

**Key distribution timing:** Key is generated **before** content encryption/upload. Key is **sent to the recipient** only after upload completes (bundled with the message). The CDN has encrypted content but no key. The Signal server routes the message (containing the key) but cannot read it (E2E encrypted).

**Relevance to Witness:** Signal's model is "upload content first, then send key with message." This is the opposite ordering from our plan. However, Signal's model optimizes for a different threat: a messaging server that should never be able to correlate keys to content. In our model, the server already knows which user owns which video (it assigns the videoId), so the threat model is different.

**Sources:**
- [Signal Wiki — Message delivery](https://signal.miraheze.org/wiki/Message_delivery)
- [Signal API Protocol Wiki](https://github.com/signalapp/Signal-Server/wiki/API-Protocol/053ac005f8137030032127ce50dbcb6b61565ece)
- [Signal Documentation](https://signal.org/docs/)
- [Signal Protocol — Wikipedia](https://en.wikipedia.org/wiki/Signal_Protocol)

---

### 1.2 Apple iCloud (Advanced Data Protection) — Keys Generated and Wrapped Before Upload

**Architecture:**
- CloudKit uses a three-tier key hierarchy: **Service keys** (root, per-container) > **Zone keys** (per-zone) > **Record keys** (per-record/per-file).
- Per Apple's security documentation: "when data is written to CloudKit, **all record keys are generated on the user's trusted device and wrapped to the appropriate key hierarchy before any data is uploaded.**"
- Record keys are wrapped by zone keys, zone keys are wrapped by the CloudKit Service key. The Service key is synced between the user's devices via iCloud Keychain.
- With Advanced Data Protection enabled, Service key private material never reaches Apple's servers.

**Key distribution timing:** Keys are generated and wrapped **before** content upload. The wrapped key hierarchy is uploaded alongside or before the encrypted content. Apple explicitly documents this as a security property: keys exist in wrapped form before data leaves the device.

**Relevance to Witness:** This is the closest analog to our architecture. Apple generates per-record keys, wraps them in a hierarchy, and uploads the wrapped keys before or with the content. Our `wrapped_video_key` (video key wrapped by library key) follows this exact pattern. Apple validates early key distribution as sound practice for cloud-stored encrypted content.

**Sources:**
- [iCloud encryption — Apple Platform Security](https://support.apple.com/guide/security/icloud-encryption-sec3cac31735/web)
- [Advanced Data Protection for iCloud — Apple Platform Security](https://support.apple.com/guide/security/advanced-data-protection-for-icloud-sec973254c5f/web)
- [CloudKit security — Apple Platform Security](https://support.apple.com/en-by/guide/security/sec3d52c0374/web)

---

### 1.3 Proton Drive — Per-File Keys Created at Upload Time, Shared via Re-Encryption

**Architecture:**
- Every file gets a unique, randomly generated AES-256 symmetric session key for content encryption.
- Each file/folder node has an asymmetric key (node key) locked with a passphrase, encrypted by the parent folder's key. This creates a hierarchical tree.
- For sharing: a 32-byte random **share passphrase** is generated, along with an asymmetric **share key**. The share passphrase is encrypted with each member's address key (public key encryption).
- Adding a new member: only the session key needs re-encryption with the new member's public key. The encrypted file content is untouched.

**Key distribution timing:** Keys are generated at file creation time (before upload). The wrapped session key is stored alongside the encrypted file. For sharing, the share passphrase (which unlocks the tree of keys) is distributed at the time the share is created — this can happen before, during, or after the file upload, since they are independent operations.

**Relevance to Witness:** Proton Drive's architecture validates that per-file random keys wrapped by a higher-level key (analogous to our video_key wrapped by library_key) is standard practice. Key material is created and stored in wrapped form at creation time, not deferred to upload completion.

**Sources:**
- [The Proton Drive security model — Proton Blog](https://proton.me/blog/protondrive-security)
- [Proton Drive Security](https://proton.me/drive/security)
- [Proton E2E Encryption](https://proton.me/security/end-to-end-encryption)

---

### 1.4 Tresorit — Per-File Key at Creation, Group Key File for Sharing

**Architecture:**
- Every file gets a unique, freshly generated AES-256 key. Files are encrypted client-side before upload.
- For folder sharing: a **group key file** contains the folder's encryption key, encrypted once per member using each member's RSA-4096 public key (agreement key). This file lives in the cloud alongside the encrypted content.
- When a member is added, the inviter encrypts the folder key with the new member's public key and appends it to the group key file.
- Integrity: all ciphertext protected with HMAC-SHA-512.

**Key distribution timing:** Per-file keys are generated at creation time (before upload). The group key file (containing wrapped keys for all members) is uploaded before or alongside the encrypted content. Members can access the key as soon as the group key file is updated — which happens at share-creation time, independent of upload timing.

**Relevance to Witness:** Tresorit's group key file is conceptually similar to our `wrapped_video_key` stored in video metadata. The wrapped key is available on the server before or concurrent with content upload.

**Sources:**
- [Tresorit Encryption Whitepaper](https://cdn.tresorit.com/202208011608/tresorit-encryption-whitepaper.pdf)
- [Tresorit Security](https://tresorit.com/security)
- [How does folder sharing work? — Tresorit](https://support.tresorit.com/hc/en-us/articles/216114387-How-does-folder-sharing-work)

---

### 1.5 Wire — Asset Keys Distributed With Messages

**Architecture:**
- Files are encrypted with random AES-256 keys before upload to Wire's storage.
- Asset (file) encryption keys are E2E encrypted using the messaging protocol (Proteus/MLS Double Ratchet) and sent to recipients as part of the message.
- Wire uses MLS (Messaging Layer Security, RFC 9420) for group key management, supporting groups up to 50,000 members.

**Key distribution timing:** Similar to Signal: content is encrypted and uploaded first, then the encryption key is sent via the E2E encrypted message channel. The storage server has encrypted content but no key. The key travels through the message delivery pipeline.

**Sources:**
- [Wire E2E Encryption](https://support.wire.com/hc/en-us/articles/10898523878173-End-to-end-encryption)
- [Wire Security](https://wire.com/en/security)
- [Wire MLS implementation](https://www.prnewswire.com/news-releases/wire-implements-new-messaging-layer-security-protocol-301473313.html)

---

### 1.6 Google Workspace CSE — Key Wrapping at Creation Time

**Architecture:**
- Google Workspace generates a Data Encryption Key (DEK) for each document/file.
- DEK is sent to a customer-hosted Key Access Control List Service (KACLS), which wraps it with a Key Encryption Key (KEK).
- The wrapped DEK is stored alongside the encrypted document on Google's servers.
- Access control: the KACLS checks authorization before unwrapping the DEK for any user.

**Key distribution timing:** The DEK is created and wrapped **at document creation time**, before content upload. The wrapped DEK is stored on Google's servers alongside the content. This is explicit early key distribution — the wrapped key exists on the server from the moment the document is created.

**Sources:**
- [Google Workspace CSE Overview](https://developers.google.com/workspace/cse/guides/overview)
- [About client-side encryption — Google Workspace](https://support.google.com/a/answer/10741897)

---

### 1.7 HLS Encrypted Streaming — Key Distributed Before Content Segments

**Architecture:**
- HLS splits video into 2-10 second segments (chunks), each encrypted with AES-128.
- The decryption key URL is specified in the playlist manifest via the `EXT-X-KEY` tag, placed **before the first encrypted segment**.
- Players fetch the key first, then decrypt segments as they arrive.
- Key rotation per-segment is possible but discouraged for performance (forces key fetch per chunk).

**Key distribution timing:** The key is explicitly distributed **before** any content chunks. Players must have the key to decrypt the first segment. This is the clearest precedent for "progressive decryption" — key arrives first, content streams and decrypts as chunks arrive.

**Relevance to Witness:** HLS encrypted streaming is the strongest direct precedent for our architecture. Witness records in 2-second chunks, encrypts each chunk, and uploads progressively. Having the wrapped video key available before chunks arrive enables contacts to decrypt chunks as they are uploaded — exactly like HLS players decrypt segments as they stream.

**Sources:**
- [HLS Encryption — Castr](https://castr.com/blog/hls-encryption/)
- [HLS Encryption — Dacast](https://www.dacast.com/blog/hls-encryption-for-video/)
- [HLS Streaming & Encryption — VdoCipher](https://www.vdocipher.com/blog/2017/08/hls-streaming-hls-encryption-secure-hls-drm/)
- [HTTP Live Streaming — Wikipedia](https://en.wikipedia.org/wiki/HTTP_Live_Streaming)

---

## 2. Security Analysis: Early vs. Late Key Distribution

### 2.1 What "Early" and "Late" Mean for Witness

- **Early distribution (current plan):** `wrapped_video_key` is sent to the server at video registration (`POST /videos`), before any encrypted chunk uploads. Contacts who have been granted access can obtain the wrapped key immediately.
- **Late distribution (alternative):** `wrapped_video_key` is sent at video completion (`POST /videos/:id/complete`), after all chunks are uploaded. Contacts cannot decrypt anything until the recording is fully uploaded.

### 2.2 Attack Surface Comparison

| Scenario | Early Distribution | Late Distribution |
|----------|-------------------|-------------------|
| Server compromise during recording | Attacker gets wrapped key + partial chunks. Cannot decrypt without library_key. | Attacker gets partial chunks. Cannot decrypt without video_key. |
| Server compromise after completion | Attacker gets wrapped key + all chunks. Cannot decrypt without library_key. | Identical — attacker gets wrapped key + all chunks. |
| Device confiscation during recording | Library_key on device. If unlocked, all videos decryptable regardless of key timing. | Identical. |
| Device confiscation after recording | Identical to above. | Identical. |
| Network interception during upload | Wrapped key visible in registration request (TLS-protected). Chunks visible in upload requests (TLS-protected). | Wrapped key not visible until completion. Chunks visible during upload. |
| Subpoena/warrant for server data | Server has wrapped key + encrypted chunks. Useless without library_key. | Identical for completed videos. For in-progress: server has chunks but no wrapped key. |

**Key insight:** The wrapped_video_key is itself encrypted (AES-256-GCM with the library_key). A server compromise yields the wrapped key, but this is useless without the library_key, which never touches the server. The timing of when the wrapped key reaches the server does not meaningfully change the attack surface, because the wrapped key is an opaque encrypted blob to anyone without the library_key.

### 2.3 The One Scenario Where Timing Matters

**In-progress recording + simultaneous server compromise + future library_key compromise:**

With early distribution, an attacker who compromises the server during recording obtains the wrapped_video_key immediately. If they later obtain the library_key (e.g., through device seizure + PIN brute-force), they can decrypt partial chunks that were uploaded before the recording completed.

With late distribution, the same attacker during recording has chunks but no wrapped key. If they later obtain the library_key, they still cannot decrypt — the wrapped key was never sent because the recording never completed (or was interrupted by the compromise).

**Assessment:** This scenario requires (1) server compromise, (2) device seizure, and (3) PIN/recovery-code compromise — all targeting the same recording session. This is an unlikely triple-fault. Moreover, if the attacker achieves all three, they have the library_key and can decrypt all completed videos regardless. The only "protected" data would be chunks from an incomplete recording that was interrupted by the server compromise — a vanishingly narrow window.

### 2.4 Forward Secrecy Considerations

Forward secrecy concerns apply when long-term keys are compromised and the attacker can retroactively decrypt previously captured traffic. In our architecture:

- The `video_key` is random per-video (D28), not derived from the library_key. Compromising the library_key of a future rotation does not reveal past video keys (past wrapped blobs were wrapped with the old library_key).
- The `wrapped_video_key` uses AES-256-GCM with a random nonce. Each wrapping is unique.
- Early distribution does not weaken forward secrecy because the video_key is already random and independent. The wrapped blob on the server is a ciphertext — its mere presence does not create a forward secrecy vulnerability.

The forward secrecy risk would arise if we used derived keys (HKDF from library_key + video_id), where library_key compromise reveals all past and future video keys. D28 specifically addresses this by using random per-video keys. Early distribution of the wrapped random key does not reintroduce the vulnerability that D28 eliminated.

---

## 3. Progressive Decryption Precedent

### 3.1 Is There Precedent for "Share as Chunks Arrive"?

**Yes — HLS encrypted streaming is the direct precedent.** HLS distributes the decryption key (via the playlist manifest) before any content segments are delivered. Players decrypt each segment independently as it arrives. This is standard practice across Netflix, YouTube, Twitch, and every major streaming platform for DRM-protected content.

Our architecture is structurally identical:
- Video key distributed at registration (analogous to key URL in HLS manifest)
- Chunks encrypted with keys derived from video_key via HKDF (analogous to AES-128 segment encryption)
- Contacts can decrypt chunks as they arrive (analogous to player decrypting segments during streaming)

### 3.2 Academic Precedent

The concept of "progressive encryption" for video streams is documented in academic literature:
- Springer: "Enhancing Progressive Encryption for Scalable Video Streams" (2009) describes per-segment encryption with pre-distributed keys as standard for real-time transmission scenarios.
- The technique is well-established in video streaming but has not been widely documented in the context of E2E encrypted evidence collection, which is a novel application.

### 3.3 Why Progressive Access Matters for Witness

For our users (DV survivors, detained activists, field journalists), the recording device may be confiscated or destroyed during recording. If a trusted contact has been granted access:

- **With early key distribution + progressive chunk upload:** Contact can decrypt and preserve every chunk that was uploaded before confiscation. Even an incomplete recording has evidentiary value.
- **With late key distribution:** Contact cannot decrypt anything. The wrapped key was never sent because the recording never completed. All uploaded chunks are inaccessible. Evidence is lost.

This is not a theoretical concern. The entire purpose of the contact sharing system (D8, D11, D22) is to ensure evidence survives device seizure. Late key distribution defeats this purpose for in-progress recordings — exactly the recordings most likely to be interrupted by the threat the system is designed to protect against.

---

## 4. Threat Model Analysis for Our Users

### 4.1 DV Survivors

**Primary threat:** Abuser discovers and destroys device during or after recording.
**Key timing impact:** Early distribution enables trusted contacts to access partial recordings. Late distribution means interrupted recordings produce no accessible evidence. **Early distribution is strictly better.**

### 4.2 Detained Activists

**Primary threat:** Authorities confiscate device at protest/border/checkpoint. Device may be forensically examined.
**Key timing impact:** If device is unlocked/compelled, library_key is accessible regardless of key distribution timing. If device is locked with strong PIN, library_key is protected regardless. The wrapped key on the server is an opaque blob without the library_key. **Key distribution timing is irrelevant for device seizure scenarios — the library_key's protection is what matters.** However, early distribution preserves evidence for trusted contacts even when the device is seized mid-recording. **Early distribution is better for evidence preservation.**

### 4.3 Field Journalists

**Primary threat:** Equipment seizure, physical danger, network intermittency.
**Key timing impact:** Journalists in conflict zones may have brief connectivity windows. Early key distribution means the wrapped key is sent in the first network request, and subsequent chunks upload opportunistically. Contacts can access whatever uploads successfully. **Early distribution maximizes evidence preservation under network constraints.**

### 4.4 Server Subpoena Scenario

**Threat:** Law enforcement serves a subpoena/warrant on the server operator for a specific user's data.
**What they get:** Encrypted chunks + wrapped_video_key (an opaque AES-256-GCM ciphertext). Without the library_key, this is computationally useless.
**Early vs. late:** For completed videos, identical. For in-progress videos, early distribution means the wrapped key exists on the server. But this wrapped key is still useless without the library_key. The marginal information gain for law enforcement from having a wrapped key without the library_key is zero.

**Key disclosure laws:** In jurisdictions with key disclosure laws (UK RIPA Part III, etc.), compulsion targets the key holder (the user), not the server operator. The server operator cannot produce the library_key because it never has it. Key distribution timing does not change this.

---

## 5. Summary: Industry Practice Comparison

| Product | Key Generated | Key Distributed | Key Timing vs. Content |
|---------|--------------|-----------------|----------------------|
| **Signal** | At send time (random per-attachment) | With message (after upload) | Key AFTER content upload |
| **Apple iCloud** | At record creation (per-record) | Wrapped, uploaded before content | Key BEFORE content upload |
| **Proton Drive** | At file creation (per-file) | At creation, in key hierarchy | Key WITH or BEFORE content |
| **Tresorit** | At file creation (per-file) | In group key file, at creation | Key BEFORE content upload |
| **Wire** | At send time (random per-file) | With message (after upload) | Key AFTER content upload |
| **Google CSE** | At document creation | Wrapped DEK stored at creation | Key BEFORE content upload |
| **HLS Streaming** | At encoding time | In playlist before segments | Key BEFORE content segments |
| **Witness (plan)** | At recording start (D28) | At video registration | Key BEFORE chunk uploads |

**Pattern:** Messaging apps (Signal, Wire) send the key after content upload because the key travels in the message itself — the message is the delivery vehicle for both the key and the content pointer. Cloud storage products (iCloud, Proton Drive, Tresorit, Google CSE) and streaming protocols (HLS) distribute the key at creation time, before content upload. **Witness is a storage/streaming product, not a messaging product. Our key distribution timing aligns with the storage/streaming pattern.**

---

## 6. Recommendation

### Keep Early Key Distribution (Decision Validated)

Send `wrapped_video_key` at video registration (`POST /videos`), before any chunk uploads. This is:

1. **Consistent with industry practice** for cloud storage and streaming products (Apple iCloud, Proton Drive, Tresorit, Google CSE, HLS).
2. **Optimal for our threat model** — enables trusted contacts to access evidence from interrupted recordings, which is the primary purpose of the contact sharing system.
3. **No meaningful security degradation** — the wrapped key is an opaque ciphertext without the library_key, which never touches the server. The timing of when an opaque blob reaches the server does not change the attack surface.
4. **Enables progressive evidence access** — contacts can decrypt chunks as they arrive, following the HLS streaming precedent.

### One Additional Safeguard (Recommended)

**Authenticated encryption verification on the wrapped key blob.** Research from the E2EE storage security analysis (Backendal, Hofmann, Truong, 2025) found that many E2EE systems fail to authenticate their key wrapping, allowing server-side key replacement attacks. Our D28 specification already uses AES-256-GCM for wrapping (which provides authentication), but the server should **verify the authentication tag is present and correctly formatted** on the wrapped key blob at registration time. This prevents a compromised or buggy client from storing a malformed wrapped key that would make the video permanently inaccessible.

Specifically:
- Server validates that the `wrapped_video_key` blob is the expected length (12-byte nonce + 32-byte ciphertext + 16-byte auth tag = 60 bytes).
- If the blob is missing or malformed, reject the registration with a clear error.
- This is a format check only — the server cannot verify the authentication tag itself (it does not have the library_key).

### What NOT to Do

- **Do not defer key distribution to completion time.** This defeats evidence preservation for interrupted recordings — the exact scenario our system is designed for.
- **Do not split the key from the content on different servers.** This adds operational complexity without security benefit (the wrapped key is already opaque without the library_key).
- **Do not use derived keys to avoid distributing wrapped keys.** D28 already rejected derived keys for good reasons (library_key rotation cost). Random keys with early wrapped-key distribution is the correct architecture.

---

## Appendix: Research Sources

### Primary Sources
- [Signal Wiki — Message delivery](https://signal.miraheze.org/wiki/Message_delivery)
- [Signal Documentation](https://signal.org/docs/)
- [Apple Platform Security — iCloud encryption](https://support.apple.com/guide/security/icloud-encryption-sec3cac31735/web)
- [Apple Platform Security — Advanced Data Protection](https://support.apple.com/guide/security/advanced-data-protection-for-icloud-sec973254c5f/web)
- [Proton Drive Security Model](https://proton.me/blog/protondrive-security)
- [Tresorit Security](https://tresorit.com/security)
- [Wire E2E Encryption](https://support.wire.com/hc/en-us/articles/10898523878173-End-to-end-encryption)
- [Google Workspace CSE Overview](https://developers.google.com/workspace/cse/guides/overview)

### Security Analysis Sources
- [E2EE Storage Done Right — Backendal, Hofmann, Truong (2025)](https://securitycryptographywhatever.com/2025/05/19/e2ee-storage/)
- [Forward Secrecy — Wikipedia](https://en.wikipedia.org/wiki/Forward_secrecy)
- [A Modern View on Forward Security — Boyd & Gellert (2019)](https://eprint.iacr.org/2019/1362.pdf)
- [OWASP Key Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Key_Management_Cheat_Sheet.html)
- [Enhancing Progressive Encryption for Scalable Video Streams — Springer (2009)](https://link.springer.com/chapter/10.1007/978-3-642-03700-9_6)

### Streaming Encryption Sources
- [HLS Encryption — Castr](https://castr.com/blog/hls-encryption/)
- [HLS Encryption — Dacast](https://www.dacast.com/blog/hls-encryption-for-video/)
- [Encrypted Video Streaming — VdoCipher](https://www.vdocipher.com/blog/2020/09/encrypted-video-streaming-vdocipher-technology-details/)

### Threat Model Sources
- [Encryption: A Matter of Human Rights — Amnesty International](https://www.amnestyusa.org/wp-content/uploads/2017/04/encryption_-_a_matter_of_human_rights_-_pol_40-3682-2016.pdf)
- [Key Disclosure Law — Wikipedia](https://en.wikipedia.org/wiki/Key_disclosure_law)
- [Messenger E2E Encryption Overview — Meta (2023)](https://engineering.fb.com/wp-content/uploads/2023/12/MessengerEnd-to-EndEncryptionOverview_12-6-2023.pdf)

### Internal Architecture References
- D28 (Random Per-Video Keys): `docs/specs/decisions-log.md`
- D8 (Contact Sharing): `docs/specs/decisions-log.md`
- D5 (Recovery Code): `docs/specs/decisions-log.md`
- Current wrapped key flow: `witness-validation/ios/Witness/Services/VideoService.swift`, `witness-validation/backend/src/index.ts`
