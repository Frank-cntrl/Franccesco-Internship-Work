# Offline-First Capture Patterns in Human Rights Documentation Apps

**Date:** 2026-02-12
**Purpose:** Research task 0.2 from the offline-first recording tech plan. Validate Witness design assumptions against field-proven apps built for hostile, low-connectivity environments.

---

## 1. Primary App Analysis

### 1.1 Tella (by Horizontal)

**Context:** Open-source mobile app for human rights defenders. Designed for areas with limited or no internet, under threat of device seizure. Available on Android (Kotlin) and iOS (SwiftUI). Source: [Tella-Android](https://github.com/Horizontal-org/Tella-Android), [Tella-iOS](https://github.com/Horizontal-org/Tella-iOS).

**Encryption architecture:**
- AES-256 main key generated at app initialization, stored via key derivation (not persisted raw)
- SQLCipher for encrypted database (migrated to SQLCipher 4.6.0 with PBKDF2-HMAC-SHA512, 256,000 iterations)
- IOCipher virtual encrypted filesystem on Android (SQLite-backed, transparent file API)
- iOS uses Secure Enclave for key storage
- Files encrypted in background immediately after capture — user can continue recording while encryption runs
- Per-file derived keys from the main AES key

**Offline recording:**
- **Fully offline-first.** Recording never requires network. Camera starts immediately.
- Files stored in encrypted vault (IOCipher on Android, SQLCipher-backed on iOS)
- Metadata (GPS, timestamp, device sensors) captured at point of recording and stored alongside media
- No server-assigned IDs required to begin recording

**ID generation:**
- Database uses autoincrement IDs for internal file tracking within the encrypted vault
- ID generation for Uwazi integration changed to match Uwazi's format (server-compatible but client-generated)
- Files identified by vault path + database ID — no collision risk since single-device scope

**Persistence:**
- **SQLCipher encrypted database** for metadata and file tracking
- **IOCipher virtual filesystem** (Android) for actual media blobs — each read/write is a self-contained SQLite transaction, so forced quit does not corrupt the filesystem
- **Crash resilience is transactional:** SQLite's ACID guarantees mean partial writes roll back cleanly
- 4GB file size limit in IOCipher (acceptable for field video)

**Upload strategy:**
- **Batch-after-capture**, not streaming. Media is captured, encrypted, and stored locally. Upload is a separate, user-initiated or auto-triggered step.
- Auto-upload (when enabled): files upload one-by-one in FIFO order (creation timestamp)
- Uses **tus protocol** for resumable uploads — server-side TUS endpoint
- If connectivity drops mid-upload, Tella waits and resumes on reconnect
- Background upload continues even if user leaves the app
- Auto-delete option: remove local copy after confirmed server receipt

**Queue management:**
- FIFO ordering (oldest first)
- Single-file sequential upload (not parallel)
- Persistent queue survives app kill — backed by SQLCipher database
- Connectivity-aware: pauses on disconnect, resumes on reconnect

**Key takeaway for Witness:** Tella validates the batch-after-capture approach for hostile environments. The encrypted vault (IOCipher/SQLCipher) provides crash-safe storage without JSON files. Upload is fully decoupled from recording. tus protocol handles resumability.

---

### 1.2 ProofMode (by Guardian Project / WITNESS)

**Context:** Open-source provenance tool that adds cryptographic proof to photos and videos at capture. Not a camera app itself — it monitors the system camera and attaches proof when media is created. Source: [proofmode-android](https://github.com/guardianproject/proofmode-android), [GitLab](https://gitlab.com/guardianproject/proofmode).

**Offline signing:**
- **Entirely offline.** Private/public OpenPGP keypair generated locally on first launch
- No server contact needed for signing
- Self-signed x509 certificates for C2PA (Content Credentials) — no centralized authority required
- C2PA implementation via [Simple C2PA](https://proofmode.org/blog/simple-c2pa) library built on C2PA Rust SDK with UniFFI bindings for Kotlin/Swift

**ID generation / fingerprinting:**
- Media identified by SHA-256 hash of file content
- PGP signature of the hash serves as the proof token
- No UUID or timestamp-based ID — the content hash IS the identifier
- For C2PA: manifest embedded directly in the media file (JPEG, MP4, HEIC, AAC, M4A)

**Metadata capture:**
- Sensor snapshot saved as **CSV file** (not JSON, not SQLite)
- CSV is also PGP-signed
- Captured data: GPS coordinates, altitude, compass bearing, light levels, nearby WiFi/Bluetooth/cell tower signatures
- Designed for maximum interoperability — CSV parseable by spreadsheets, mapping tools, etc.

**Persistence:**
- Proof files stored alongside media in standard filesystem
- No encrypted vault — ProofMode assumes the media itself is public/shareable
- CSV + PGP signature files are lightweight sidecar files

**Upload/sync:**
- No built-in upload — uses Android/iOS share sheet
- Optional Filecoin/IPFS notarization (hash published to decentralized ledger)
- Designed for manual sharing, not automated queue

**Key takeaway for Witness:** ProofMode validates that provenance signing must work fully offline with locally-generated keys. CSV as a metadata format is interesting for interoperability but not relevant to our chunk state tracking. The C2PA/UniFFI approach mirrors our Rust-via-UniFFI architecture.

---

### 1.3 eyeWitness to Atrocities

**Context:** Closed-source app for documenting international atrocity crimes, developed by the eyeWitness organisation (backed by LexisNexis Rule of Law Foundation). Used in conflict zones (Ukraine, Syria, etc.). 53,000+ items of evidence collected, some already used in court proceedings.

**Offline recording:**
- **Fully offline.** Can record in areas with low or no connectivity
- Media stored in password-protected encrypted area within the app (not in phone gallery)
- Quick-delete capability for user safety if device is about to be seized

**Evidence integrity:**
- Digital fingerprint (hash of pixel values) computed at moment of capture
- Metadata embedded: GPS, timestamp, device sensor data, nearby network signatures
- Chain of custody record created and maintained from capture through storage
- Hash makes any post-capture manipulation detectable

**Upload:**
- Encrypted transmission to secure eyeWitness servers
- Media stored in "virtual evidence locker" maintained by eyeWitness organisation
- Upload is separate from capture — works when connectivity is available
- Chain of custody preserved through entire transmission and storage process

**Key takeaway for Witness:** eyeWitness validates that evidence-grade apps treat recording and upload as completely separate concerns. The hash-at-capture approach is similar to our chunk hashing. Being closed-source limits deeper architectural analysis, but the evidence-locker model confirms batch-after-capture is the standard for this domain.

---

## 2. Secondary App Analysis

### 2.1 CameraV / InformaCam (Guardian Project — archived, predecessor to ProofMode)

**Source:** [CameraV GitHub](https://github.com/guardianproject/CameraV), [InformaCam Guide](http://guardianproject.github.io/informacam-guide/en/InformacamGuide.html)

**Metadata format:**
- **J3M (JSON Mobile Media Metadata)** — timestamped sensor events in plaintext JSON
- Categories: motion (accelerometer XYZ), position (GPS), environment (barometric pressure, light, temperature), network (WiFi BSSID/SSID, cell towers, Bluetooth), device orientation, EXIF

**ID generation:**
- Camera sensor fingerprint from 6 calibration photos (unique sensor noise pattern)
- MD5 hash of pixel values for media identification
- SHA-1 "public_hash" = OpenPGP fingerprint + media MD5 — serves as searchable public identifier
- Device identity = OpenPGP public key fingerprint

**Encrypted storage:**
- IOCipher virtual encrypted filesystem (same as Tella Android — they share heritage)
- Media encrypted only when using built-in camera (external camera app media stays unencrypted)

**Offline/sync:**
- SMS hash transmission when no data connection (send SHA-1 via SMS, full file later)
- Full upload when high-speed connection available
- Hash sent first preserves chain of custody even before media arrives

**Key takeaway:** J3M (JSON metadata) predates ProofMode's CSV approach. The SMS-hash-first pattern is clever for extremely low-connectivity environments. IOCipher's transactional crash safety is proven across multiple Guardian Project apps.

---

### 2.2 Cryptocam

**Source:** [Cryptocam](https://cryptocam.gitlab.io/), [GitLab](https://gitlab.com/cryptocam/cryptocam)

**Encryption approach:**
- Uses **age** encryption (X25519 + ChaCha20) by Filippo Valsorda
- Encrypts during recording — **never persists unencrypted data to device storage**
- Threat model: attacker with physical access to device after recording

**Key insight:** Cryptocam demonstrates that streaming encryption during recording (without temp files) is achievable on Android. This is the gold standard for our threat model but requires careful engineering to avoid data loss on crash.

---

### 2.3 SecureCamera (SnapSafe)

**Source:** [SecureCameraAndroid](https://github.com/SecureCamera/SecureCameraAndroid/blob/main/docs/Video%20Encryption.md)

**Encryption architecture (most technically detailed of all reviewed apps):**
- Records to temporary unencrypted .mp4 in app-private storage (protected by Android FBE)
- After recording stops, stream-encrypts in **1MB chunks**
- Each chunk: AES-256-GCM with unique 12-byte IV + 16-byte auth tag = 28 bytes overhead per chunk
- File format: 64-byte header ("SECV" magic, version, chunk size, total chunks, original size, final chunk size) + encrypted chunks
- ExoPlayer custom DataSource decrypts chunks on-the-fly for playback

**Crash recovery:**
- Status extension (`.secv.encrypting`) tracks encryption progress
- No formal crash recovery documented — encryption happens post-recording, so crash during encryption = loss of partially encrypted file but original temp file may survive

**Key takeaway:** 1MB chunk size for encryption is a different concern from fMP4 segment intervals. The post-recording encryption approach (record to temp, then encrypt) is simpler but leaves a window where unencrypted data exists on disk.

---

### 2.4 Apple Camera / Standard iOS Recording

- Records to local storage first, always
- iCloud sync is a separate background process triggered by WiFi + power
- AVAssetWriter handles the recording pipeline
- No network dependency for recording — standard iOS pattern

### 2.5 YouTube Studio (Resumable Upload Protocol)

**Source:** [YouTube Data API](https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol)

- Chunk size must be multiple of 256KB (minimum)
- Resume via empty PUT with `Content-Range: bytes */CONTENT_LENGTH` header
- Server responds with 308 + `Range` header showing uploaded bytes
- Exponential backoff for 5xx errors; 4xx = permanent failure; 404 = restart upload
- All chunks except last must be same size
- Recommended chunk size: implementation-dependent, samples range from 1MB to 20MB

---

## 3. Synthesized Findings by Question

### Q1: Client-Generated ID Format

| App | ID Format | Collision Strategy |
|-----|-----------|-------------------|
| Tella | Autoincrement in SQLCipher DB | Single-device scope, no collision risk |
| ProofMode | SHA-256 content hash | Content-addressable, zero collision by definition |
| CameraV | MD5 pixel hash + OpenPGP fingerprint | Content-addressable + device binding |
| eyeWitness | Pixel-hash fingerprint | Content-addressable |
| Witness Android | `YYYYMMDD-HHMMSS-XXXX-ZZZ` (timestamp + 4 random chars + timezone) | Timestamp + random + timezone |

**Analysis of our format (`YYYYMMDD-HHMMSS-XXXX-ZZZ`):**
- Second-precision timestamp + 4 random hex chars = ~65,536 possibilities per second per device
- Collision probability: effectively zero for single-device use (two recordings in the same second with same random value)
- Cross-device collision: possible but extremely unlikely (would require same second + same 4 random chars)
- Not a standard format (not UUID v4 or v7)

**Industry trend:** UUID v7 (RFC 9562) is emerging as the standard for client-generated, time-ordered, collision-resistant IDs. It provides:
- 48-bit millisecond timestamp + 74 bits of randomness
- ~50% collision probability after 137 billion operations
- Natural time ordering for database indexing
- Standard format recognized by all tooling

**Recommendation:** Our current format is adequate for single-user, single-device use. However, if we ever support multi-device accounts or shared evidence repositories, UUID v7 would be safer. The current format is fine for M1 — revisit for multi-device support.

---

### Q2: Per-Chunk vs Per-Recording Disk Persistence

| App | Strategy | Crash Resilience |
|-----|----------|------------------|
| Tella | Per-recording file in encrypted vault, SQLite transactions | Full — SQLite ACID guarantees |
| SecureCamera | Temp file during recording, encrypt post-stop | Partial — crash during recording = recoverable temp; crash during encrypt = possible loss |
| Cryptocam | Streaming encryption, never unencrypted on disk | Good for security, unknown for crash recovery |
| Witness Android | Per-chunk file (`pending/{videoId}/chunk_N.enc`) | Good — each chunk independently recoverable |
| Witness iOS (plan) | Per-chunk file + atomic JSON state | Good — matches Android approach |

**Analysis:**
- Per-chunk persistence (our approach) is the most crash-resilient strategy for segmented recording. Each chunk that reaches disk is independently recoverable.
- SQLite/SQLCipher transactional writes (Tella/IOCipher approach) provide ACID guarantees but require embedding media in a database, which has performance implications for large video files.
- The key advantage of fMP4 over regular MP4: if the app crashes, a regular MP4 loses the entire file (missing moov atom). fMP4 loses at most one segment (the one being written). This is a strong argument for our segment-based approach.

**Recommendation:** Per-chunk disk persistence is the right call. Our plan aligns with Android's proven approach and provides better crash resilience than whole-file recording.

---

### Q3: Upload-During-Recording vs Batch-After-Stop

| App | Strategy | Rationale |
|-----|----------|-----------|
| Tella | **Batch-after-capture** | Security: minimize network exposure during sensitive recording. User may need to delete before upload. |
| ProofMode | **Manual share** (no auto-upload) | User controls when/where proof is shared |
| eyeWitness | **Batch-after-capture** | Evidence integrity: complete chain of custody before transmission |
| Witness Android | **Upload-during-recording** (chunk 0 gets priority channel) | Latency: get evidence off-device ASAP in case of device seizure |
| Witness iOS (plan) | **Upload-during-recording** | Same rationale as Android |

**Analysis — the critical design tension:**

Human rights apps split into two camps:

1. **Batch-after-capture** (Tella, eyeWitness): Prioritizes user control and evidence completeness. The user decides when to upload. This protects against network surveillance during recording and gives the user a chance to review/delete before sending.

2. **Upload-during-recording** (Witness): Prioritizes getting evidence off-device immediately. If the device is seized or destroyed during recording, chunks already uploaded survive. This trades network stealth for evidence preservation.

Both are valid. The choice depends on threat model:
- If primary threat is **device seizure/destruction**: upload-during-recording (our approach) is correct
- If primary threat is **network surveillance/interception**: batch-after-capture is correct

**Recommendation:** Our upload-during-recording approach is correct for our stated threat model (recording police — device seizure is the primary risk). However, the recording pipeline MUST NOT depend on upload succeeding. Chunks must persist locally regardless of upload status. This is exactly what our offline-first plan prescribes.

---

### Q4: Segment Interval Choices

| Context | Interval | Rationale |
|---------|----------|-----------|
| Standard HLS live streaming | 6 seconds | Throughput, fewer requests |
| Low-latency HLS (LL-HLS) | 2 seconds | Reduced latency, but 3x more requests |
| CMAF chunked transfer | Sub-second to 2 seconds | Ultra-low latency |
| Apple recommendation (persistent connections) | 2-3 seconds | Good quality + optimal throughput |
| Apple recommendation (non-persistent connections) | 6 seconds | Best overall throughput |
| Encoding quality plateau | 2+ seconds | Keyframe intervals beyond 2s deliver equivalent perceived quality |
| Witness Android / iOS | 2 seconds | Balance of latency and crash resilience |

**Analysis:**
- For **local recording** (not live streaming), the primary concern is crash resilience, not network latency.
- 2-second segments mean maximum data loss on crash is ~2 seconds of video.
- 6-second segments would lose up to ~6 seconds but reduce disk I/O and chunk count by 3x.
- Encoding quality is equivalent above 2 seconds — no quality benefit to longer segments.
- For upload-during-recording, shorter segments mean faster off-device persistence.

**Recommendation:** 2-second segment interval is well-justified. It matches the encoding quality plateau, provides good crash resilience (max 2s loss), and enables timely upload of small chunks. No change needed.

---

### Q5: Local State Persistence — SQLite vs JSON vs Flat Files

| App | Persistence | Crash Safety |
|-----|-------------|--------------|
| Tella | SQLCipher (encrypted SQLite) | ACID transactions — crash-safe by design |
| CameraV | IOCipher (SQLite-backed virtual FS) | ACID transactions — crash-safe |
| ProofMode | Flat files (CSV + PGP signatures) | Filesystem-level — no transactional guarantee |
| SecureCamera | File extensions for status tracking | Weak — no atomic state transitions |
| Witness Android | SharedPreferences (NOT crash-safe — T12) | **Known bug** — partial writes possible |
| Witness iOS | Atomic JSON files (ChunkStateStore) | Atomic write — crash-safe for single-file state |

**Analysis:**
- The human rights app ecosystem overwhelmingly uses **SQLite/SQLCipher** for state persistence. It provides ACID guarantees, crash safety, and encrypted storage in a single package.
- Our atomic JSON approach (iOS ChunkStateStore) is crash-safe for the current scale (single JSON file per video). However, it does not scale well to hundreds of offline recordings — each requiring its own JSON file, with no query capability.
- SQLite is built into both iOS and Android — no additional dependency for unencrypted use. SQLCipher adds encryption but is an external dependency.
- General industry guidance: SQLite is ~15% faster than JSON file reads and designed for high-velocity, long-term local storage.

**Recommendation:** Atomic JSON is acceptable for M1 given our current scope (single active recording, small queue of pending uploads). If we later need to manage hundreds of offline recordings, query across them, or add encrypted local state, we should migrate to SQLite/SQLCipher. This is not urgent for M1.

---

### Q6: Upload Queue Management After Extended Offline Periods

| App | Strategy | Details |
|-----|----------|---------|
| Tella | FIFO, sequential, connectivity-aware | One file at a time, oldest first, pause/resume on connectivity change |
| YouTube | Resumable upload, exponential backoff | 256KB chunk minimum, server tracks position, 5xx = backoff, 4xx = fail, 404 = restart |
| tus protocol | Resumable, offset-based | HEAD request to check position, PATCH to resume, no fixed chunk size requirement |

**Analysis:**
- All reviewed apps use **FIFO (oldest first)** ordering, which makes sense for evidence: oldest evidence has been at risk longest.
- Sequential upload (one at a time) is preferred over parallel in hostile environments to minimize network footprint and battery drain.
- tus protocol (used by Tella) provides robust resumability — the server tracks upload offset, and the client can resume from any interruption point.
- For extended offline periods (days/weeks), the key challenge is storage management, not queue ordering. Users need visibility into how much local storage is consumed and ability to prioritize specific recordings.

**Recommendation:** FIFO ordering with sequential upload is correct. For extended offline scenarios, add: (1) storage usage indicator, (2) manual priority override (user can bump a recording to front of queue), (3) auto-pause when storage is critically low. These are post-M1 features.

---

### Q7: Priority Ordering When Multiple Recordings Are Queued

| Approach | Used By | Rationale |
|----------|---------|-----------|
| FIFO (oldest first) | Tella, most offline-first apps | Evidence preservation: oldest has been at risk longest |
| LIFO (newest first) | Some messaging apps | Latest content is most relevant |
| User-selected priority | Not observed in reviewed apps | Maximum user control |
| Hybrid: current recording chunks first, then FIFO for completed | Witness Android (chunk 0 priority channel) | Get active recording off-device ASAP, then drain backlog |

**Analysis:**
- Witness Android's hybrid approach (priority channel for active recording, FIFO for backlog) is the most sophisticated of any app reviewed.
- This makes sense for our threat model: the currently-recording video is the most time-sensitive (device could be seized NOW), while older recordings have already survived and can wait.

**Recommendation:** Keep the hybrid approach from Android. Active recording chunks get priority. Completed recordings drain in FIFO order. No change needed.

---

## 4. Validation of Current Plan Assumptions

### Assumption: Client videoId format `YYYYMMDD-HHMMSS-XXXX-ZZZ`
**Verdict: ACCEPTABLE for M1, consider UUID v7 for future.**
- Adequate collision resistance for single-device use
- Human-readable (useful for debugging)
- Not a standard format — UUID v7 would be more future-proof for multi-device scenarios
- No field app uses this exact format, but the timestamp + random approach is conceptually sound

### Assumption: 2-second segment interval
**Verdict: CONFIRMED.**
- Matches encoding quality plateau (no benefit above 2s)
- Good crash resilience (max 2s loss)
- Enables timely upload for upload-during-recording strategy
- Consistent with low-latency HLS recommendations for persistent connections
- Used by no other human rights app (they record whole files), but our segmented approach is more resilient

### Assumption: Per-chunk disk persistence during recording
**Verdict: CONFIRMED.**
- Better crash resilience than whole-file approaches (Tella, SecureCamera)
- Each chunk independently recoverable
- Enables upload-during-recording (which other apps don't do)
- fMP4 format means partial files are playable (no moov atom dependency)

### Assumption: Atomic JSON files for local state (not SQLite/CoreData)
**Verdict: ACCEPTABLE for M1, revisit for scale.**
- Crash-safe via atomic writes (our ChunkStateStore)
- Simpler than SQLite for current scope
- Does not scale to hundreds of offline recordings
- All field-tested human rights apps use SQLCipher for this purpose
- Migrate to SQLite if offline storage requirements grow significantly

### Assumption: Upload during recording (streaming, not batch)
**Verdict: CONFIRMED for our threat model.**
- Correct when primary threat is device seizure/destruction
- Human rights documentation apps split on this — Tella/eyeWitness use batch-after-capture
- The key requirement: recording MUST NOT depend on upload. Chunks persist locally regardless.
- Our offline-first plan correctly decouples recording from upload

---

## 5. Specific Recommendations for Implementation

### Values to keep as-is:
1. **2-second segment interval** — confirmed by encoding quality data and crash resilience analysis
2. **Per-chunk disk persistence** — most resilient approach, confirmed
3. **Upload-during-recording with priority channel** — correct for our threat model
4. **FIFO queue ordering for backlog** — industry standard
5. **Client-generated videoId** — confirmed, all field apps generate IDs locally

### Values to reconsider:
1. **videoId format**: Current `YYYYMMDD-HHMMSS-XXXX-ZZZ` is adequate but non-standard. Consider UUID v7 for cross-platform consistency and future multi-device support. Not blocking for M1.
2. **Atomic JSON vs SQLite**: JSON is fine for M1. If we add features like "manage 50 offline recordings" or "search recordings by date/location," migrate to SQLite. Tella's IOCipher proves SQLite-backed storage is crash-safe and battle-tested.
3. **tus protocol for upload**: Tella's use of tus for resumable uploads is worth evaluating. Our current chunked upload is similar in spirit but custom. tus would give us a standard protocol with proven client libraries. Post-M1 consideration.

### New patterns to adopt (from field apps):
1. **Quick-delete capability** (from Tella, eyeWitness): Ability to rapidly delete all local evidence if device is about to be seized. Our encrypted vault approach supports this, but we need a UI gesture. Post-M1.
2. **Connectivity-aware upload** (from Tella): Don't just retry on failure — actively monitor connectivity state and pause/resume the upload queue. Use NWPathMonitor on iOS.
3. **Storage usage indicator** (not seen in reviewed apps, but needed): When offline for days/weeks, users need to know how much storage recordings consume and whether they're running low.

---

## 6. Sources

### Primary Apps
- [Tella by Horizontal](https://tella-app.org/) | [Android Source](https://github.com/Horizontal-org/Tella-Android) | [iOS Source](https://github.com/Horizontal-org/Tella-iOS)
- [ProofMode by Guardian Project](https://guardianproject.info/apps/org.witness.proofmode/) | [Source (GitLab)](https://gitlab.com/guardianproject/proofmode) | [Simple C2PA](https://proofmode.org/blog/simple-c2pa)
- [eyeWitness to Atrocities](https://www.eyewitness.global/) | [LexisNexis Foundation](https://www.lexisnexisrolfoundation.org/projects/eyewitness.aspx?p=projects)

### Secondary Apps
- [CameraV / InformaCam](https://github.com/guardianproject/CameraV) | [InformaCam Guide](http://guardianproject.github.io/informacam-guide/en/InformacamGuide.html)
- [Cryptocam](https://cryptocam.gitlab.io/) | [GitLab Source](https://gitlab.com/cryptocam/cryptocam)
- [SecureCamera (SnapSafe)](https://github.com/SecureCamera/SecureCameraAndroid/blob/main/docs/Video%20Encryption.md)

### Protocols and Standards
- [tus resumable upload protocol](https://tus.io/protocols/resumable-upload)
- [YouTube Resumable Upload](https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol)
- [C2PA Content Credentials Specification](https://spec.c2pa.org/specifications/specifications/2.2/specs/C2PA_Specification.html)

### Technical References
- [IOCipher by Guardian Project](https://guardianproject.info/code/iocipher/)
- [Tella Security Audit (Open Tech Fund)](https://public.opentech.fund/documents/findings-tella-final_1.pdf)
- [Tella Security and Privacy](https://tella-app.org/security-and-privacy/)
- [AVAssetWriter fMP4 — WWDC20](https://developer.apple.com/videos/play/wwdc2020/10011/)
- [AVAssetWriter CMAF Crash Analysis](https://nonstrict.eu/blog/2023/avassetwriter-crash-when-using-CMAF/)
- [Segment Duration Optimization](https://streaminglearningcenter.com/learning/choosing-the-optimal-segment-duration.html)
- [Offline-First Android Architecture](https://www.droidcon.com/2025/12/16/the-complete-guide-to-offline-first-architecture-in-android/)
