# Bystander — Threat Model & Privacy Specification

**Date:** 2026-03-24
**Status:** Draft
**Companion documents:**
- [PRD](../prd/bystander-prd.md) — vision, journeys, functional requirements (FR-*)
- [Technical Specification](technical-specification.md) — architecture, crypto, API, data model (TR-*)
- [Decisions Log](decisions-log.md) — D1-D28+ architecture decisions with rationale
- [Architecture Spec](architecture-overview.md) — detailed system architecture (canonical reference)

**Requirement ID convention:** `SR-{area}-{number}`. Each SR references the functional requirements (FR-*) it protects, the technical requirements (TR-*) that enforce it, and the decisions (D*) that govern it.

---

## 1. Threat Actors & Scenarios

### 1.1 Primary Threats

| Actor | Capability | Goal | Scenario |
|-------|-----------|------|----------|
| **Seizing officer** | Physical device access, possible passcode compulsion | Destroy or suppress evidence | Device seized during/after recording police encounter |
| **Abusive partner** | Prolonged physical device access, may know passcode | Identify contacts, delete evidence, surveil | DV survivor's phone accessed while asleep or coerced |
| **Government (subpoena)** | Court order to server operator | Identify users, access content, map social graph | Subpoena to Cloudflare / Bystander operator |
| **Government (device)** | Cellebrite/GrayKey extraction, device forensics | Extract keys, decrypt content, identify contacts | Device seized under warrant, forensic extraction |

### 1.2 Secondary Threats

| Actor | Capability | Goal | Scenario |
|-------|-----------|------|----------|
| **Rogue CDN** | TLS termination, traffic analysis | Read API payloads, correlate users | Cloudflare employee or compromised edge node |
| **Network attacker** | Rogue WiFi, IMSI catcher, corporate MDM | MITM, credential theft | Protest environment, immigration detention |
| **Compromised contact** | Has inbox access, may be coerced | Access all shared content, identify sharer | Contact device seized, contact cooperating with adversary |
| **Server operator (compelled)** | Full database + R2 access | Produce records under legal process | Subpoena, warrant, national security letter |

### 1.3 What We Defend Against

| Threat | Defense | Residual risk |
|--------|---------|--------------|
| Device seized mid-recording | Chunks upload as recorded. Everything uploaded is safe. | Un-uploaded chunks on device are lost. |
| Device seized after recording | Server has encrypted blobs. Device has encrypted vault. | Cellebrite extraction + passcode compulsion = vault access. PIN adds Fifth Amendment protection (beta). |
| Subpoena to server | Server holds only encrypted blobs + hashed tokens. Cannot decrypt. | Email addresses recoverable (field-encrypted with PII key). Upload timestamps reveal activity patterns. |
| Social graph mapping | Anonymous inbox system. No creator_id (target). Minimum 3 subpoenas for one edge. | Prototype has creator_id scaffolding (must remove before real users). Timing correlation possible from 72hr logs. |
| Abusive partner with device | PIN area-gate (beta). Library, contacts, sign-out, delete all gated. | PIN deferred for prototype. Prototype library is open. |
| Compromised contact | Per-contact X25519 isolation. One compromise ≠ total. Forward-only revocation. | Contact keeps already-downloaded content. Contact's past key wraps remain valid for those videos. |
| Network MITM | Certificate pinning (M2). Client-side field encryption (M2). | Prototype has no pinning or field encryption. M2 hard gate. |

### 1.4 What We Accept

| Risk                                                           | Why accepted                                                                                     | Mitigation timeline                         |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| Self-reported timestamps challengeable in court                | RFC 3161 adds cost/complexity. Three timestamps provide diagnostic value.                        | Future: RFC 3161 as additive layer          |
| Hardware attestation proves "genuine device" not "this person" | Identity verification requires PKI infrastructure. Content > identity for police accountability. | Accepted permanently for this use case      |
| Forward-only revocation (contact keeps downloaded content)     | True revocation requires DRM. Honest UX ("Stop sharing") > false promise of revocation.          | Accepted permanently                        |
| Single recovery path (lose code + device = permanent loss)     | Social recovery adds attack surface. Platform credential managers need attorney review.          | Beta: evaluate social recovery, platform PM |
| Cloudflare edge logs (~4hr access, ~1wk error)                 | Architecturally unmitigable. Better than assumed 7 days.                                         | Accepted                                    |

---

## 2. Security Requirements

### 2.1 Content Privacy

| SR ID | Requirement | Enforced by | Protects | Governed by |
|-------|-------------|-------------|----------|-------------|
| SR-PRIV-1 | Server cannot decrypt video content. Library key never sent to server. | TR-CRYPTO-VAULT-1, TR-CRYPTO-REC-4 | FR-J1-2, FR-J6-1 | D5, D6 |
| SR-PRIV-2 | Server cannot see GPS coordinates, timestamps, or sensor data (encrypted in chunks) | TR-CRYPTO-CHUNK-3 | FR-J1-3 | D13 |
| SR-PRIV-3 | Crypto material in invite links (access_secret, pubkeys) never sent to server (URL fragment) | TR-CRYPTO-SHARE-2 | FR-J4-1 | D8 |
| SR-PRIV-4 | Contact names stored only on device, never sent to server | TR-API-REC-3 (encrypted blob) | FR-J4-2 | — |
| SR-PRIV-5 | Recovery code never sent to server. All derivations client-side. | TR-CRYPTO-REC-4 | FR-J6-1 | D6 |

### 2.2 Oracle Prevention

| SR ID | Requirement | Enforced by | Protects | Governed by |
|-------|-------------|-------------|----------|-------------|
| SR-PRIV-6 | All crypto failures map to single opaque CryptoError (no decryption oracle) | TR-CRYPTO-SIGN-3 (error.rs) | FR-J5-4, FR-J6-4, FR-J8-4 | D2 |
| SR-PRIV-7 | Inbox claim returns identical error for claimed/expired/nonexistent | TR-API-INBOX-5 | FR-J5-4 | — |
| SR-PRIV-8 | Video delete returns identical error for nonexistent/unauthorized/deleted | TR-API-VID-7 | FR-J8-4 | — |
| SR-PRIV-9 | Timing-safe comparison for all token/secret verification | TR-API-INBOX-2, TR-API-REC-2 | — | — |

### 2.3 Social Graph Protection

| SR ID | Requirement | Enforced by | Protects | Governed by |
|-------|-------------|-------------|----------|-------------|
| SR-GRAPH-1 | No creator_id in inbox table (target schema — prototype has scaffolding to remove) | TR-API-INBOX-1 | FR-J4-2 | D22 |
| SR-GRAPH-2 | Inbox reads use capability token, not user authentication | TR-API-INBOX-6 | FR-J5-5 | D25 |
| SR-GRAPH-3 | Push tokens stored in separate notification relay service, NOT in main backend DB | — (beta) | — | D23 |
| SR-GRAPH-4 | Per-inbox X25519 keypairs prevent cross-inbox correlation by server | TR-CRYPTO-SHARE-6 | FR-J5-3 | D22 |
| SR-GRAPH-5 | Sharing operations never correlate sender + recipient in logs | SR-LOG-2 | — | D15 |
| SR-GRAPH-6 | Minimum 3 subpoenas to identify one side of one sharing edge | SR-GRAPH-1 through SR-GRAPH-5 | — | — |

**Subpoena chain (target architecture):**
1. Subpoena to main backend → useless (no creator_id, no identity)
2. Subpoena to notification relay → push_token for inbox
3. Apple/Google subpoena → push_token → device → person
4. Sender remains unknown (no link from inbox to creator)

**Current state (prototype):** creator_id scaffolding exists. Must be removed before real users. Anonymous upload (3-5 days) required for beta.

### 2.4 Key Material Protection

| SR ID | Requirement | Enforced by | Protects | Governed by |
|-------|-------------|-------------|----------|-------------|
| SR-KEY-1 | Library key never crosses FFI boundary | TR-CRYPTO-VAULT-1 | All video access | D5, D24 |
| SR-KEY-2 | X25519 private keys never cross FFI boundary | TR-CRYPTO-SHARE-3 | Contact isolation | D8, D24 |
| SR-KEY-3 | All key material wrapped in `Zeroizing<>`, zeroed on Drop | TR-CRYPTO-VAULT-5 | Memory forensics | D24 |
| SR-KEY-4 | Per-contact cryptographic isolation (one compromise ≠ total) | TR-CRYPTO-SHARE-3 | Contact safety | D8 |
| SR-KEY-5 | Per-inbox unlinkability (different pubkeys per inbox) | TR-CRYPTO-SHARE-6 | Social graph | D22 |
| SR-KEY-6 | Ephemeral X25519 keypair per wrap (no sender linkability) | TR-CRYPTO-SHARE-1 | Sender anonymity | D8 |
| SR-KEY-7 | `forbid(unsafe_code)` enforced in Rust crate | — | Memory safety | D24 |

### 2.5 Evidence Integrity

| SR ID | Requirement | Enforced by | Protects | Governed by |
|-------|-------------|-------------|----------|-------------|
| SR-INTEG-1 | Signature over plaintext content before encryption | TR-CRYPTO-SIGN-1 | Tamper detection | D2, D13 |
| SR-INTEG-2 | Chunk index + total count in signed provenance (prevents deletion/reordering) | TR-CRYPTO-PROV-2 | Completeness | D13 |
| SR-INTEG-3 | AES-256-GCM auth tag provides ciphertext integrity (transport) | TR-CRYPTO-CHUNK-3 | Transport integrity | — |
| SR-INTEG-4 | Device key signature on destructive operations (prevents stolen-token evidence destruction) | TR-API-VID-6 | Evidence preservation | D16 |

---

## 3. Data Location Matrix

### 3.1 Where Data Lives

| Data | User device | Server | Server can read? |
|------|-------------|--------|-----------------|
| Email | App memory | D1 (AES-256-GCM field-level encrypted) | Only with PII key |
| Email HMAC | No | D1 | Yes (non-reversible) |
| Password hash | No | D1 (Argon2id) | No (hash only) |
| X25519 pubkey | Rust vault | D1 | Yes (public by design) |
| X25519 privkey | Rust vault | Never | **NO** — never crosses FFI |
| Ed25519/P-256 pubkey | Keystore/Enclave | D1 | Yes (public, for verification) |
| Ed25519/P-256 privkey | Keystore/Enclave | Never | **NO** — hardware-bound |
| Library key | Rust vault (memory) | Recovery-code-wrapped blob | **NO** — 256-bit code required |
| Contact backup blob | Rust vault (memory) | Recovery-code-wrapped blob | **NO** — 256-bit code required |
| Video keys | Rust vault (memory, zeroed) | Wrapped by library_key + per-contact | **NO** — wrapped blobs only |
| Chunk keys | Memory only, zeroed after use | Never | **NO** — ephemeral |
| Recovery code | User's external storage | Never | **NO** — never sent to server |
| Encrypted video chunks | Local cache | R2 | **NO** — AES-256-GCM |
| Provenance (GPS, sensors, timestamps) | Inside encrypted chunks | Inside encrypted chunks | **NO** — inside E2E envelope |
| Server timestamp | No | D1 | Yes (server-generated) |
| Contact names | App local storage | Never | **NO** — device-only |
| Inbox IDs | App local + backup blob | D1 (inboxes table) | Yes (opaque UUIDs) |
| Wrapped video keys (per-contact) | No | D1 (video_inbox) | **NO** — X25519-wrapped |
| Push token | Device | Notification relay only (NOT main backend) | Yes (relay only) |
| Revoke token | Sharer's device + backup blob | Hash only in D1 | No (hash only) |
| Access secret | Contact's device | Hash only in D1 | No (hash only) |
| Video-user ownership | App local | D1 (videos.user_id) | Yes |
| Hardware attestation chain | In signed provenance | D1 | Yes (public, for verification) |
| PIN | User's memory | D1 (Argon2id hash) | No (hash only) |
| PIN session token | App memory | D1 (SHA-256 hash) | No (hash only) |

### 3.2 What Server CAN Produce Under Subpoena

| Data | Value to adversary |
|------|-------------------|
| Encrypted video blobs | Useless without keys |
| Email addresses | Recoverable (field-encrypted with PII key). Confirms known addresses via HMAC. |
| Account creation dates | When user registered |
| Video upload timestamps | When blobs arrived (not when recorded) |
| Video/chunk sizes | Low value |
| Password hash | Useless for content access (D5: password protects zero key material) |
| Number of sharing relationships | Count of opaque inbox tokens |
| Timing of sharing operations | 72hr operational logs only |
| Wrapped key blobs | Useless without device private keys |
| Recovery-code-wrapped blobs | Useless without 256-bit code |

### 3.3 What Server CANNOT Produce (Architecturally)

| Data | Why impossible |
|------|---------------|
| Video content | AES-256-GCM, server has no keys |
| Recording location | GPS encrypted inside chunks |
| Recording time | Timestamps encrypted inside chunks |
| Who created any inbox | No creator_id in target schema |
| Who reads any inbox | Unauthenticated reads via capability token |
| Library key | Recovery-code-wrapped, 256-bit entropy |
| Recovery code | Never sent to server |
| Contact names | Device-only storage |
| Social graph (who shares with whom) | Anonymous inboxes, no user↔inbox mapping |

---

## 4. Authentication Security

### 4.1 Multi-Layer Model

| Layer | What | Compellable? | Notes |
|-------|------|-------------|-------|
| 1. JWT | Password-derived session | Yes (SCA, password compellable) | API access only, no key material |
| 2. Refresh token | Rotating session | Yes (same as JWT) | Theft detection via rotation chain |
| 3. Device key signature | Hardware-bound Ed25519/P-256 | Requires physical device | Non-extractable on HW Keystore/Enclave |
| 4. PIN session | 4-6 digit numeric (beta) | **NO** (Fifth Amendment — testimonial) | Server-verified, Argon2id |

**Why no biometric (D20):** Biometrics are compellable under U.S. law (physical characteristic). PINs are not (testimonial — requires revealing contents of mind). For DV survivors and activists, the legal protection IS the knowledge factor.

### 4.2 PIN Lockout Schedule

| Attempts | Lockout |
|----------|---------|
| 1-5 | None |
| 6 | 1 minute |
| 7 | 5 minutes |
| 8 | 15 minutes |
| 9 | 30 minutes |
| 10 | Hard lock — only recovery code resets |

**Recovery from hard lock:** Client derives `reset_token = HKDF-SHA256(recovery_code, salt="witness-recovery-code-v1", info="reset-token")`. Server stores `SHA-256(reset_token)` in `users.reset_token_hash`. On hard lockout: client sends `{reset_token, new_pin}` → server verifies account IS hard-locked → updates pin_hash + resets counters. Recovery code never sent to server. Generic error on mismatch.

### 4.3 Device Key Signature Enforcement

| Operation | Auth required | Satisfies |
|-----------|--------------|-----------|
| Create video | JWT + device sig | SR-INTEG-4 |
| Delete video | JWT + device sig + PIN | SR-INTEG-4, FR-J8-1 |
| Revoke contact | JWT + device sig | SR-INTEG-4, FR-J7-4 |
| Complete upload | JWT + device sig | SR-INTEG-4 |
| Delete account | JWT + device sig | SR-INTEG-4 |

**Strict vs permissive:** `requireDeviceSignature` (strict) rejects temp_token — prevents recovery window from downgrading destructive operation gates. `requireDeviceSignatureOrTempToken` (permissive) accepts either — used only for recovery blob storage and device key registration.

---

## 5. Logging & Observability

### 5.1 Tiered Logging Policy

| SR ID | Tier | What | Retention | Governed by |
|-------|------|------|-----------|-------------|
| SR-LOG-1 | 1 (Always on) | Request method+path, response codes, error codes (not messages), state transitions with opaque IDs, performance metrics | 72 hours | D15 |
| SR-LOG-2 | 1 (Always on) | Sharing operations: `share_event=write, inbox_id=<uuid>` WITHOUT authenticated user identity | 72 hours | D15 |
| SR-LOG-3 | 1 (Never log) | IP addresses, email addresses, GPS, key material, contact identifiers, PIN values, auth tokens, user activity timelines | — | D15 |
| SR-LOG-4 | 2 (Court-order) | Per-user detailed logging (IP, access times, API calls). Normally disabled. Activated only via documented court order. | Per order | D15 |
| SR-LOG-5 | 3 (Impossible) | Content access, decryption, content-level metadata — E2E encryption makes architecturally impossible | — | D15, D5 |

### 5.2 What Must Never Appear in Logs

- IP addresses (app layer does not receive CF-Connecting-IP)
- Email addresses (not even on auth failure — DV safety)
- GPS coordinates (encrypted in chunks)
- Key material of any kind
- PIN values or hashes
- Auth tokens or signing keys
- User activity timelines (subpoena risk for DV survivors)
- Correlations between sender and recipient in sharing operations

### 5.3 Cloudflare Edge Logs (Unmitigable)

- Access logs: ~4 hours retention
- Error logs: ~1 week retention
- Compellable via subpoena but significantly shorter than previously assumed 7 days
- Application cannot prevent Cloudflare from generating these
- Mitigation: client-side field encryption (M2) ensures Cloudflare edge sees ciphertext for sensitive fields

### 5.4 Pre-Ship Log Cleanup Checklist

| Current state | Replace with |
|--------------|-------------|
| `DEBUG_KEY_FLOW=true` | `key_op=encrypt, chunk_id=<uuid>, duration_ms=N` |
| GPS to logcat (LEAK-1) | Remove entirely |
| `console.log` share tokens | `share_event=created, token_id=<uuid>` |
| DiagnosticLogger | Configure log levels properly |
| TrustedContactsRepository `Log.e()` | Opaque UUIDs only |

---

## 6. Transport Security

### 6.1 Requirements (M2 Hard Gate)

| SR ID | Requirement | Implementation | Satisfies |
|-------|-------------|---------------|-----------|
| SR-TRANS-1 | Certificate pinning to Cloudflare root CAs: ISRG Root X1, GTS Root R1, ISRG Root X2 | Pin in TLS config, 12-18 month expiry safety valve (auto-fallback to system trust store) | FR-SC-9 |
| SR-TRANS-2 | Client-side encryption of sensitive API fields (password, email, PII) to server pubkey | Encrypt before transmission, Cloudflare sees ciphertext only | FR-SC-9 |
| SR-TRANS-3 | Application layer does not receive/log real client IPs | Configure Cloudflare to not forward CF-Connecting-IP to Worker | SR-LOG-3 |
| SR-TRANS-4 | PIN session token transported inside encrypted request body (CDN-blind), not HTTP header | Custom transport, not X-Pin-Session-Token header in production | D26 |

### 6.2 Future Transport Upgrades

| Upgrade | Effort | Value | Timeline |
|---------|--------|-------|----------|
| OPAQUE password auth (RFC 9807) | Medium | Server never sees password even transiently. SRP superseded (PARASITE attack). | Beta |
| Anonymous upload (sealed sender lite) | 3-5 days | Upload without authenticating. Removes user→video link. | Beta (required before real users) |
| Full sealed sender | 15-25 days + 20-30 days/yr maintenance | Marginal gain over anonymous upload. Statistical disclosure attacks deanonymize in ~5 messages. | Post-MVP |
| Domain fronting | Research | Alternative access in censored environments | Future |

---

## 7. Storage & Retention Security

### 7.1 Retention Schedule

| SR ID | Data | Retention | Legal basis |
|-------|------|-----------|-------------|
| SR-RET-1 | Encrypted video blobs | Until user deletes or account deleted | User controls |
| SR-RET-2 | Account metadata | Until account deleted + 30-day grace | Deletion grace |
| SR-RET-3 | Operational logs (Tier 1) | 72 hours, unless preservation hold | Minimal retention |
| SR-RET-4 | Preservation holds | 90 days, renewable once | SCA 2703(f) |
| SR-RET-5 | NCMEE report data | 1 year from report | REPORT Act 2024 |
| SR-RET-6 | Abandoned uploads | 30 days then cleanup | Data minimization |
| SR-RET-7 | Stale tokens/inboxes | 30 days inactive then cleanup | Data minimization |

### 7.2 Account Lifecycle

| SR ID | Requirement |
|-------|-------------|
| SR-RET-8 | Account deletion: deactivate immediately → 30-day grace (user can cancel) → cascade delete all data |
| SR-RET-9 | If preservation hold active: deletion queued until hold expires |
| SR-RET-10 | Idle threshold: 2 years. Contact access resets clock (detained user's lawyer keeps account alive). |
| SR-RET-11 | R2 blob deletion is best-effort. Orphaned encrypted blobs are harmless (no keys to decrypt). |

### 7.3 NCMEE Reporting

- Manual documented process if CSAM awareness obtained
- Preserve related data for 1 year per REPORT Act 2024
- No automated scanning (no legal obligation, undermines E2E encryption)

---

## 8. Legal Considerations

### 8.1 Design Principles

- **"Can't produce what we don't have"** (Signal model)
- Recovery code never sent to server → cannot decrypt under any order
- Social graph protection → minimum 3 subpoenas for one side of one edge
- PIN is testimonial (Fifth Amendment) → not compellable
- Biometric deliberately excluded → not compellable

### 8.2 Open Attorney Questions

12 questions requiring external legal input. Prototype-relevant items bolded:

| Q# | Question | Default assumption | Impact if wrong |
|----|----------|-------------------|----------------|
| Q1 | Platform credential manager data accessible under warrant? | Assume yes — don't store recovery code there | Recovery UX limitation |
| **Q2** | **Migration obligations for old key-wrapped data?** | **No migration path** | **If court requires preservation: adds scope to J0/J6** |
| **Q3** | **COPPA age gate: checkbox "13+" sufficient?** | **Yes** | **Minimal effort if attorney advises more** |
| Q4 | Must per-user logging capability exist before pen register order? | Not pre-built | Compliance timeline if wrong |
| **Q5** | **Post-deletion 30-day buffer correct?** | **Yes** | **Config change only** |
| Q6 | Preservation + deletion conflict: what to communicate, especially under gag? | Best effort | UX complexity |
| Q7 | Preservation hold: manual DB flag sufficient for beta? | Yes | Build formal system if not |
| Q8 | NCMEE: manual process sufficient? | Yes | Build automated system if not |
| Q9 | Revocation + preservation: preserve wrapped keys on revoke if hold active? | Yes | Implementation complexity |
| Q10 | Warrant canary: should we publish? | Legally uncertain | Risk assessment |
| **Q11** | **Can court compel auth on capability endpoints?** | **Unlikely (San Bernardino precedent)** | **If yes: sharing architecture needs redesign** |
| Q12 | Warrant canary as compelled-logging defense? | Uncertain | Risk assessment |

### 8.3 PII Inventory

**We collect:**

| Data | Purpose | Encrypted? |
|------|---------|-----------|
| Email address | Account ID, password reset | Yes (AES-256-GCM field-level) |
| Email HMAC | Abuse prevention (ban list) | N/A (non-reversible) |
| Password hash | Authentication (API only) | N/A (Argon2id) |
| Account creation date | Management, compliance | No (low sensitivity) |
| Storage used (bytes) | Quota enforcement | No (low sensitivity) |
| Public keys (X25519, Ed25519/P-256) | Key exchange, verification | No (public by design) |
| Video upload timestamps | Retention policy | No |
| Video/chunk sizes | Storage calculation | No (low sensitivity) |
| GPS coordinates | Provenance | Yes (inside encrypted chunks — server cannot access) |
| Hardware attestation chain | Verification | Yes (inside encrypted metadata) |
| Recovery-code-wrapped blobs | Library key + contact backup | Yes (256-bit code, server cannot decrypt) |

**We do NOT collect:**

| Data | Why not |
|------|---------|
| IP addresses | Not logged at app layer. Cloudflare retains ~4hr. |
| Device identifiers | Not needed |
| Phone numbers | Email sufficient |
| Real names | Email sufficient |
| Payment card numbers | Stripe handles (store Stripe customer ID only) |
| Contact names | Device-only storage |
| Inbox creator identity | Not stored in target schema |
| User-to-inbox mapping | Client manages via encrypted contact backup blob |

---

## 9. Revocation & Forward Security

### 9.1 Contact Revocation Model (D11)

**Mechanism:** Stop wrapping new video keys for revoked contact. Delete their existing wrapped keys from server. Soft-delete inbox (set revoked_at).

**What revocation achieves:**
- No new recordings shared with revoked contact
- Server-side wrapped keys deleted (contact can't fetch keys they haven't already downloaded)

**What revocation does NOT achieve:**
- Already-downloaded keys remain accessible to contact
- Web viewer caches may persist keys (known gap — needs fix pre-release)
- Contact's local decrypted videos remain theirs

**UX requirement:** "Stop sharing" not "Revoke" — honestly communicates the forward-only limitation. Confirmation dialog states: "They keep anything already downloaded."

### 9.2 Key Compromise Scenarios

| Scenario | Impact | Recovery |
|----------|--------|----------|
| Single contact compromised | Only that contact's shared videos exposed | Revoke contact. Other contacts unaffected (per-contact isolation). |
| Device seized with passcode | Vault decryptable (library key accessible) | All videos for that user compromised. Contacts unaffected. PIN (beta) adds Fifth Amendment protection. |
| Recovery code leaked | Library key blob decryptable | All videos compromised. Generate new recovery code + re-wrap library key. |
| Server database leaked | Encrypted blobs + hashed tokens only | No content exposure. Password hashes require Argon2id cracking for API access only (no key material). |
| Cloudflare edge compromised | Plaintext API traffic visible | Client-side field encryption (M2) limits exposure to ciphertext for sensitive fields. Certificate pinning (M2) mitigates. |

---

## 10. Verification & Provenance Trust

### 10.1 What Can Be Verified

| Claim | How verified | Trust level |
|-------|-------------|-------------|
| Content not tampered | Ed25519/P-256 signature over plaintext, AES-GCM auth tag | Cryptographic |
| Chunk ordering | Signed chunk_index + total count | Cryptographic |
| Device genuineness | Hardware attestation chain (Android Key Attestation / iOS App Attest) | Hardware trust root |
| Recording time | Three timestamps (GPS, OS, server) — disagreements are diagnostic | Probabilistic |
| Recording location | GPS coordinates in signed provenance | Self-reported (GPS spoofable but detectable via satellite timestamp) |
| Recorder identity | Hardware attestation proves "genuine device" — NOT "this person" | Device-level only |

### 10.2 Verification Audiences

| Audience | Method | Available |
|----------|--------|-----------|
| User (self) | App confirms chunks are signed and encrypted | M1 |
| Trusted contact | App verifies signatures on playback | M1 |
| Journalist / Lawyer | Open-source CLI tool: verify signatures, chunk sequencing, attestation chain, provenance | Post-MVP |

### 10.3 Timestamp Limitations

Self-reported timestamps are challengeable in court. Server timestamp proves upload time, not recording time. GPS timestamp is satellite-derived (hardest to forge) but requires GPS hardware and clear sky.

**Diagnostic patterns:**
- OS wrong + GPS correct → user manually set device clock
- GPS wrong + OS correct → GPS spoofing (requires sophisticated equipment)
- All three wrong → highly unusual, strong red flag

**Future upgrade:** RFC 3161 timestamp authority provides cryptographic proof of time. Additive — can layer later without changing recording pipeline.
