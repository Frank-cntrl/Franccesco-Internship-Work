# Witness Security & Privacy Architecture

## Who We Are

Witness is built by U.S.-based engineers who spent over eight years building accountability technology for law enforcement—body cameras, evidence management systems, and chain-of-custody tools.

We've seen how these systems work from the inside. Body cameras are valuable when they're used correctly. But they can malfunction. They can be not turned on. Footage can be lost, delayed, or not shared. And not everyone wears them.

We built technology to hold power accountable. Now we're watching that same power grow less accountable—not more. Authoritarian tendencies are rising. The tools meant to protect people are controlled by institutions, not individuals.

Witness exists because we believe people need their own tools. Not tools controlled by police departments. Not tools controlled by Big Tech companies that scan your content and comply with government requests. Tools that are yours, that you control, that protect your evidence by design.

We're not anti-police. We're pro-accountability—for everyone. The same cryptographic principles that make Witness secure for activists make it secure for anyone who needs evidence that can't be disputed.

---

## Overview

This document explains precisely how Witness protects user data through end-to-end encryption, what data we can and cannot access, and what would happen in response to a legal request.

**Core principle:** Witness is designed so that we *cannot* access your video content—not "we choose not to," but "we architecturally cannot."

---

## Encryption Architecture

### Key Generation

When you set up Witness:

1. **Device Key Pair** — Generated inside your device's secure hardware (iOS Secure Enclave / Android StrongBox)
   - Private key: Never leaves the secure hardware, non-extractable
   - Public key: Registered with Witness servers, linked to your account

2. **Master Content Key** — A symmetric key (AES-256) used to encrypt your video content
   - Generated on your device
   - Encrypted with your device's public key
   - Stored encrypted on Witness servers (we cannot decrypt it)

3. **Trusted Contact Keys** — When you add trusted contacts:
   - They generate their own key pair on their device
   - Your Master Content Key is re-encrypted to their public key
   - They can decrypt your videos without ever having your private key

### Video Encryption Flow

```
Camera → Raw Frames → Encoder (H.264/HEVC)
                          ↓
                    Video Chunk
                          ↓
              Generate Per-Chunk Key (AES-256-GCM)
                          ↓
              Encrypt Chunk Content + Metadata
                          ↓
              Encrypt Chunk Key with Master Content Key
                          ↓
              Sign with Device Private Key
                          ↓
              Upload Encrypted Bundle to Witness
```

Each video chunk includes (all encrypted):
- Video content
- Audio content
- Recording timestamp
- GPS coordinates (if enabled)
- Device sensor data (gyroscope, accelerometer)

### What Gets Signed

Every chunk is cryptographically signed with:
- Content hash (SHA-256)
- Chunk sequence number
- Device attestation certificate

This signature is created in secure hardware and proves:
- The chunk came from your specific device
- It hasn't been altered since recording
- The device was genuine Apple/Google hardware at registration time

---

## Data We CAN See

### Per-Account (Plaintext)

| Data | Why We Need It |
|------|----------------|
| Email address | Account identification, communication |
| Account creation date | Account management |
| Subscription tier | Billing, feature access |
| Payment info (via Stripe) | Billing (we don't store card numbers) |
| Total storage used | Enforce storage limits |
| Device public keys | Enable encryption, verify signatures |
| Device attestation certificates | Verify device authenticity |

### Per-Video (Plaintext Metadata)

| Data | Why We Need It |
|------|----------------|
| Encrypted blob size | Storage calculation |
| Upload timestamp | Retention policy (free tier), chain of custody |
| Chunk sequence numbers | Reassemble video correctly |
| Signature (not content) | Verify integrity |

### Server Logs (Temporary)

| Data | Retention | Why |
|------|-----------|-----|
| IP address at upload | Not logged | Privacy by design |
| API request timestamps | 30 days | Abuse prevention, debugging |
| Error logs | 30 days | Debugging |

---

## Data We CANNOT See

| Data | Why We Can't Access It |
|------|------------------------|
| Video content | Encrypted with keys we don't have |
| Audio content | Encrypted with keys we don't have |
| Recording timestamp | Encrypted inside chunk |
| GPS / location | Encrypted inside chunk |
| Video filename/title | Encrypted with Master Content Key |
| Trusted contact relationships | Encrypted; we see key blobs but not who they're for |
| Sensor data (gyro, accel) | Encrypted inside chunk |

We store encrypted blobs. Without your device's private key (which never leaves the secure hardware), these blobs are meaningless data.

---

## Trusted Contacts: How Key Sharing Works

When you designate a trusted contact:

1. They install Witness and generate their own key pair (in their secure enclave)
2. Their public key is shared with your device
3. Your device encrypts your Master Content Key to their public key
4. This encrypted key blob is stored on Witness servers
5. When they need access, they decrypt the key blob with their private key

**What this means:**
- We never see the Master Content Key in plaintext
- We cannot grant access to anyone—only your device can
- You can revoke access by removing their key blob (they lose ability to decrypt new content)

---

## Response to Legal Requests

### What We Would Provide (Subpoena/Court Order)

| Data | Notes |
|------|-------|
| Email address | Account identifier |
| Account creation date | |
| Subscription history | |
| Total storage used | |
| Upload timestamps | When blobs were received |
| Encrypted blob sizes | |
| Device public keys | Useless without private key |
| Encrypted blobs | **Useless without user's keys** |

### What We CANNOT Provide

| Data | Why |
|------|-----|
| Video content | We don't have decryption keys |
| Decryption keys | We never had them; they exist only on user devices |
| GPS/location of recordings | Encrypted inside blobs |
| Who trusted contacts are | Encrypted; we only see key blobs |
| Content of any video | Architecturally impossible |

### Legal Reality

If served with a court order demanding video content:

1. We would provide encrypted blobs
2. We would certify that we cannot decrypt them
3. The government would need to obtain the device or compel the user directly
4. We cannot comply with "decrypt this" orders because we cannot decrypt

### Share Relationships: Legal Request Workflow & Friction

Witness is designed so that we cannot answer "who did User X share with?" from our database. Here's why, and what a legal process would require:

**What our database contains:**
- Share records with `library_id` (an opaque hash, not linkable to users)
- Encrypted blobs (we cannot read contents)
- Credential hashes (for authentication, not identity)
- **No `owner_id` or `recipient_id` columns**

**Direct database subpoena to Witness:**
```
Request: "Provide all shares created by user@example.com"
Response: "Our shares table does not contain user identity information.
           We cannot identify which shares belong to any specific user."
```

**Why correlation is architecturally difficult:**

1. **Separate infrastructure:** Our application database (Cloudflare D1) and request logs (Cloudflare edge) are separate systems operated by different entities.

2. **Log retention limits:** Cloudflare edge logs are retained for 72 hours (standard) to 7 days (Enterprise). Historical correlation becomes impossible after this window.

3. **Multiple legal processes required:**
   - Subpoena to Witness → receives database (no user-share links)
   - Separate subpoena to Cloudflare → receives request logs (if within retention window)
   - Manual correlation of JWT tokens, timestamps, and API paths across datasets

4. **Technical expertise required:** Correlating requires:
   - Understanding our API structure
   - Parsing JWT tokens from request headers
   - Matching share creation timestamps to claim timestamps
   - Joining datasets that weren't designed to be joined

**Workflow for a sophisticated adversary:**

| Step | Action | Friction |
|------|--------|----------|
| 1 | Subpoena Witness for database | We provide encrypted blobs, no user-share links |
| 2 | Realize database doesn't have links | Must understand our architecture |
| 3 | Subpoena Cloudflare for logs | Separate legal process, different entity |
| 4 | Hope logs haven't expired | 72-hour to 7-day window |
| 5 | Parse JWTs from request headers | Requires technical analysis |
| 6 | Correlate share tokens across create/claim | Manual data joining |
| 7 | Reconstruct relationships | Hours to days of work |

**What this means practically:**

- **Routine legal requests:** Cannot be fulfilled — we don't have the data
- **Targeted investigation with resources:** Possible if within log retention window and willing to subpoena multiple entities
- **Historical requests (>7 days):** Impossible — logs no longer exist

**Future enhancement (post-MVP):** Ephemeral tokens for share creation will close the remaining log correlation gap entirely.

---

## Comparison: Witness vs. Google Photos vs. iCloud

### Google Photos

| Aspect | Google Photos |
|--------|---------------|
| Can Google see your videos? | **Yes** — Content is not E2E encrypted |
| Does Google scan content? | **Yes** — For CSAM, faces, objects, locations |
| Subpoena response | Full video content, metadata, location history, face data |
| Government access | Full access to everything with valid legal process |

### Apple iCloud Photos

| Aspect | iCloud Photos |
|--------|---------------|
| Can Apple see your videos? | **Yes** — Standard iCloud is not E2E encrypted |
| Advanced Data Protection | Opt-in E2E encryption (limited availability) |
| Default state | Apple holds encryption keys |
| Subpoena response (default) | Full video content and metadata |
| Subpoena response (ADP enabled) | Encrypted data only (similar to Witness) |

### Witness

| Aspect | Witness |
|--------|---------|
| Can Witness see your videos? | **No** — E2E encrypted by default, always |
| Do we scan content? | **No** — We cannot access content to scan |
| Subpoena response | Encrypted blobs, upload timestamps, account info |
| Government access | Encrypted data only; content is inaccessible |

### Summary Table

| Capability | Google Photos | iCloud (default) | iCloud (ADP) | Witness |
|------------|---------------|------------------|--------------|---------|
| Provider can view content | Yes | Yes | No | No |
| Provider scans content | Yes | Yes | No | No |
| E2E encrypted by default | No | No | No | **Yes** |
| Subpoena yields content | Yes | Yes | No | No |
| User controls keys | No | No | Yes | **Yes** |

---

## Proving Authenticity: How It Works

### The Chain of Evidence

Witness creates a cryptographic chain of custody for every video:

```
Device Secure Enclave (private key)
         ↓
    Signs each chunk with:
    - Content hash
    - Sequence number
    - Device attestation certificate
         ↓
    Upload to Witness servers
         ↓
    Server timestamps receipt (our record)
         ↓
    External timestamp anchor (RFC 3161 TSA or blockchain)
         ↓
    Stored encrypted blob + signature + timestamps
```

### What Can Be Proven

| Claim | How It's Proven | Strength |
|-------|-----------------|----------|
| Video was recorded by device X | Signature chains to hardware attestation certificate from Apple/Google | Strong |
| Video hasn't been altered | Cryptographic hash in signature would break if content changed | Strong |
| Video was uploaded at time T | Server timestamp + external TSA/blockchain anchor | Strong |
| Device was genuine hardware | Attestation certificate chains to Apple/Google root | Strong |
| Device was registered before incident | Registration timestamp in our records + optional blockchain anchor | Strong |

### Where the Risks Are

| Risk | Description | Mitigation |
|------|-------------|------------|
| **Screen recording attack** | Someone plays a deepfake/fake video on another screen, records it with a legitimate device. Valid signature, fake content. | Forensic analysis: sensor noise patterns, lighting physics, environmental consistency. Not cryptographically provable. |
| **Staged events** | Real recording of a staged/acted scene. | Not a technical problem—video evidence has never proven intent. |
| **Device seized post-recording** | Adversary could record new content with same signing key. | Timestamps show when content was signed. Gap between last known activity and new signatures is suspicious. |
| **Device clock manipulation** | Attacker changes device clock before recording fake content. | External timestamps (server + TSA) can't be faked. Only device-embedded timestamp is affected. |
| **Compromised device** | Rooted/jailbroken device might have compromised secure enclave. | Attestation APIs detect most tampering. Nation-state attacks are possible but rare. |

### Honest Limitations

We can prove:
- This video was recorded by this specific device
- It was uploaded at this specific time
- It hasn't been modified since signing

We cannot prove:
- What was in front of the camera was real (vs. a screen showing fake content)
- Events weren't staged
- The person recording had good intent

---

## Forensic Investigation Guide

### For Lawyers and Investigators

This section explains how to collect and analyze evidence to establish authenticity in legal proceedings.

### Collecting Evidence from Witness

**What you can request (with valid legal process):**

| Data | What It Proves |
|------|----------------|
| Upload timestamps | When each chunk was received by our servers |
| Device attestation certificate | Device was genuine Apple/Google hardware at registration |
| Registration timestamp | Device/account existed before the incident |
| Signature for each chunk | Cryptographic proof of integrity |
| External timestamp certificates | Independent proof of upload time (RFC 3161 or blockchain) |
| Encrypted blobs | The actual video (requires user's device to decrypt) |

**How to use this data:**

1. **Establish timeline** — Upload timestamps create an immutable record of when footage arrived
2. **Verify signatures** — Cryptographer can verify signature chain back to device attestation
3. **Check for gaps** — Missing sequence numbers or timestamp gaps may indicate tampering
4. **Confirm device authenticity** — Attestation certificate validates genuine hardware

### Collecting Evidence from the Device (if available)

If you have access to the user's device:

| Data | Location | What It Proves |
|------|----------|----------------|
| Private signing key | Secure Enclave (non-extractable) | Can demonstrate device can produce signatures matching the video |
| Master Content Key | Secure Enclave | Enables decryption of video content |
| Local video cache | App storage | May contain unuploaded chunks |
| App logs | App storage | Recording start/stop times, upload attempts |
| Device attestation | Secure Enclave | Proves key generation happened on this hardware |

**Important:** The private key cannot be extracted from the secure enclave. The device must be used to sign a challenge or decrypt content—the key itself cannot be copied.

### Collecting Corroborating Evidence from Third Parties

To strengthen authenticity claims, investigators can request:

| Source | Data Available | What It Proves |
|--------|----------------|----------------|
| **Cellular carrier** | Cell tower connections, timestamps, approximate location | Device was in claimed location at claimed time |
| **ISP** | Connection logs, data transfer timestamps | Upload activity corroborates Witness timestamps |
| **Apple/Google** | Device registration, iCloud/Google account activity | Device existed, was active during claimed period |
| **Witness servers** | TLS connection logs (limited retention) | Corroborates upload times |
| **External TSA** | Timestamp certificates | Independent proof of when signature existed |
| **Blockchain** | Transaction containing content hash | Immutable public proof of timestamp |

### Cross-Referencing for Authenticity

A thorough investigation might cross-reference:

```
Witness upload timestamp
        ↓
    matches
        ↓
Cellular carrier: device connected to tower near claimed location
        ↓
    matches
        ↓
ISP: data transfer to Witness servers at same time
        ↓
    matches
        ↓
External TSA: signature existed at claimed time
        ↓
    matches
        ↓
Device sensor data (if decrypted): accelerometer/gyro consistent with movement
        ↓
    conclusion
        ↓
Strong evidence video was recorded at claimed time/place by claimed device
```

### Detecting Fabrication

Red flags that may indicate fabricated evidence:

| Red Flag | What It Suggests |
|----------|------------------|
| Timestamp gaps between chunks | Possible editing or delayed upload |
| Upload timestamp much later than claimed recording time | Device was offline; clock may have been manipulated |
| Attestation certificate issued after incident date | Device was set up after the fact |
| Signature verification fails | Content was modified after signing |
| Sensor data inconsistent with video motion | Possible screen recording attack |
| No corroborating carrier/ISP data | Device may not have been where claimed |
| Camera sensor noise doesn't match device | Video may be from different camera (requires forensic analysis) |

### Forensic Analysis for Screen Recording Attacks

If authenticity is challenged, forensic experts can analyze:

| Analysis | What to Look For |
|----------|------------------|
| **Sensor noise pattern** | Each camera has unique noise signature; compare to known samples from device |
| **Moiré patterns** | Screen recordings often show interference patterns from pixel grids |
| **Lighting analysis** | Reflections, light sources should be physically consistent |
| **Motion analysis** | Gyroscope/accelerometer data should match visual camera movement |
| **Audio analysis** | Room acoustics, background noise should be consistent with location |
| **Compression artifacts** | Double-compression (record screen showing compressed video) leaves traces |
| **Frame rate analysis** | Screen refresh rate may create subtle timing anomalies |

These analyses are forensic (require expert examination) rather than cryptographic (automatically verifiable).

### Expert Witness Considerations

When presenting Witness evidence in court:

1. **Cryptographic expert** can verify:
   - Signature chain validity
   - Attestation certificate authenticity
   - Timestamp integrity

2. **Forensic video expert** can analyze:
   - Sensor patterns
   - Compression artifacts
   - Environmental consistency

3. **Digital forensics expert** can:
   - Extract and verify device data
   - Cross-reference with carrier/ISP records
   - Establish chain of custody

### Sample Evidence Authentication Workflow

```
1. Obtain encrypted video from Witness (with legal process)
2. Obtain decryption from user's device (with consent or warrant)
3. Verify signature chain:
   a. Check chunk signatures against device public key
   b. Verify device key chains to attestation certificate
   c. Verify attestation certificate chains to Apple/Google root
4. Verify timestamps:
   a. Compare upload timestamps from Witness
   b. Obtain external TSA certificates
   c. Cross-reference with carrier/ISP records
5. If challenged, conduct forensic analysis:
   a. Sensor noise comparison
   b. Motion/sensor data correlation
   c. Environmental consistency
6. Document chain of custody throughout
```

---

## Threat Model

### What Witness Protects Against

| Threat | Protection |
|--------|------------|
| Witness employees accessing content | Cannot — we don't have keys |
| Witness compelled by government | We provide encrypted blobs only |
| Witness servers breached | Attackers get encrypted blobs only |
| Device seized after upload | Content already safe in encrypted cloud storage |
| Phone destroyed mid-recording | Uploaded chunks are already safe |

### What Witness Does NOT Protect Against

| Threat | Limitation |
|--------|------------|
| Device seized with screen unlocked | Attacker may access Witness app directly |
| User coerced to unlock device | Technical measures can't prevent coercion |
| Sophisticated device exploits | State-level attackers may compromise secure enclave (rare) |
| Screen recording attack | Someone could record fake content playing on another screen |
| Staged events | Video proves recording, not that events weren't staged |

---

## Verification & Transparency

### Open Questions for Future Implementation

1. **Client-side code audit** — Should we open-source the encryption layer for independent audit?
2. **Reproducible builds** — Can users verify the app they download matches the source code?
3. **Transparency reports** — Publish statistics on legal requests received and how we responded?
4. **Warrant canary** — Signal if we've received secret legal orders?

---

## Technical Specifications

### Algorithms

| Purpose | Algorithm |
|---------|-----------|
| Content encryption | AES-256-GCM |
| Key derivation | Argon2id |
| Key exchange | X25519 |
| Signatures | Ed25519 (device signing) |
| Hashing | SHA-256 |
| Attestation | Platform-native (iOS DeviceCheck, Android Key Attestation) |

### Key Storage

| Key | Storage Location |
|-----|------------------|
| Device private key | Secure Enclave / StrongBox (non-extractable) |
| Master Content Key | Encrypted on device + encrypted backup on Witness servers |
| Per-chunk keys | Derived from Master Content Key |
| Trusted contact keys | Their own secure enclave; we store encrypted blobs |

---

## Questions?

For security researchers: security@witness.app (future)
For general inquiries: hello@witness.app (future)

---

*Last updated: January 2026*
*Version: 0.1 (Pre-launch draft)*
