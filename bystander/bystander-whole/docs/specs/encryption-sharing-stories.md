# Bystander — Encryption, Sharing & Security Stories

## Table of Contents
- [[#Assumptions]]
- [[#Encryption]]
- [[#Sharing]]
- [[#Quick App Open]]
- [[#Recovery]]
- [[#Constraints]]
- [[#Accepted Limitations]]

---
## Content
Each section includes a table and reference.
#### Table
* **Outcome** - What is the goal, and why
* **How** - a proposal of how it might be achieved, it is not the only way, and it is not necessarily the best way.
#### Reference
* Example design / architecture from the team's prototype

---
## Assumptions:
* Sharing must be easy for sharer and recipient, so that people actually use it
* Certain adversaries **will** get access to video, so all encryption must have high entropy.

---

## Encryption

My recordings are encrypted before they leave my device (E1), so anything intercepted in transit or stored on the server is unreadable. Each recording is encrypted independently, so one breach doesn’t cascade (E2). The server operator can’t access my content even under compulsion (E3).

| #   | Outcome                                                                                             | How                                                                                                                                                                                                                                                       |
| --- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | Nobody who intercepts my content in transit or accesses it on the server can view it.               | Content encrypted on-device before any network transmission. No plaintext video or metadata ever leaves the device.                                                                                                                                       |
| E2  | One compromised recording does not expose my other recordings, so a single breach does not cascade. | Each recording gets its own random video key.                                                                                                                                                                                                             |
| E3  | The server operator cannot access my content, so a breach or subpoena yields nothing usable.        | Server only possess encrypted videos+meta-data. It does not store or process decipherable videos or meta-data.<br><br>The server neither possesses nor processes encryption or decryption material. (Possible exception for recovery workflow, see below) |

> [!NOTE] Reference: One way to solve this
>
> **Account creation:** At first setup, the app generates necessary content. The user password is not used for encryption.
> - **Library key** — random 32 bytes. The master key that wraps all video keys. 
> - **Sharing keypair** — for sharing. The public key is sent to the server (useless without the private key). The private key never leaves the device and is stored securely.
> - **Recovery code** — random 256 bits, displayed once as human-readable characters. Wraps the library key into an encrypted blob uploaded to the server.
>
> After setup, the user has one thing to protect (the recovery code) and the app handles everything else.
>
> **Encryption approach:** Two layers of keys. Each recording gets its own random key (so one breach doesn’t cascade). A single library key wraps all the recording keys (so the system has one thing to back up). The library key never leaves the device in a usable form.
> ```
> library key (one per account)
>   └── wraps ──▶ video key (one per recording, random)
> ```
> The server only ever holds encrypted blobs. It never sees the library key or video keys.
>
> **How the owner decrypts their own videos:**
> 1. Library key (in memory) unwraps the video key
> 2. Video key decrypts the video
>
> No key exchange needed — the owner’s path is direct because they hold the library key.

---

## Sharing

I send a share link easily (S1), my contact accepts it without understanding the system (S2), and from that point they automatically get access to my recordings (S3). Only they can see the content (S4). I can see who has access and what state they’re in (S5), and if I need to, I can cut someone off (S6). The link itself is single-use and expires, so a forwarded or stolen link is worthless (S7). A compromised contact doesn’t expose my other contacts (S8). And a stolen share link alone isn’t enough to decrypt anything (S9).

| **#** | Outcome                                                                                                                                                               | How                                                                                                                                                     |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1    | Sending a share link is easy for non-technical users, so sharing isn’t something I avoid.                                                                             | (not important at this point...)                                                                                                                        |
| S2    | Accepting a share link is fast and easy, so non-technical contacts can accept without help.                                                                           | (not important at this point...)                                                                                                                        |
| S3    | Contacts automatically receive access to shared video                                                                                                                 | Contacts can access & decrypt all videos created after a successful sharing event and before any revocation, without any additional user action.        |
| S4    | Only the people I shared with can see the video and their metadata.                                                                                                   | Permission to access/receive videos AND key material to decrypt it requires a successful share triggered by the content creator.                        |
| S5    | I know the status of my shares, so that the right users get access to my content.                                                                                     | See each contact’s status (Pending, Accepted, Timed Out, Revoked)                                                                                       |
| S6    | I can revoke sharing, so that the wrong people cannot access my content                                                                                               | Server no longer authorizes/provides share content and future videos are not decipherable with the revoked user’s encryption material.                  |
| S7    | Only the person I shared with can redeem the share link, so a forwarded or stolen link is useless.                                                                    | Rec: Use a combination of link life (72hours) and claiming so they are not usable once claimed. Accept verifying identity is unnecessary at this stage. |
| S8    | A compromised contact / contact device does not expose content shared with my other contacts, so one seized device does not compromise my whole network.              | Each share recipient has different key material                                                                                                         |
| S9    | An intercepted, stale or forwarded share link cannot be used to access videos or key material, so network surveillance or link theft does not compromise my evidence. | The share link does not, alone, contain content necessary to decrypt data.                                                                              |

> [!NOTE] Reference: One way to solve this
>
> **Problem:** Trusted contacts need to decrypt the owner’s videos, but the server that brokers access must never see or handle the key material. Each contact should be independently revocable, and compromising one contact shouldn’t expose others.
>
> **Solution:** For each contact, the recording’s video key is wrapped using Diffie-Hellman. The owner’s ephemeral key combined with the contact’s public key produces a shared secret only those two can compute.
>
> The wrapped key is an envelope, not an opaque blob:
> ```
> [ephemeral public key (plaintext)] [encrypted video key]
> ```
> The ephemeral public key is in plaintext at the front. The contact reads it, combines it with their own private key via Diffie-Hellman, and gets the same shared secret the owner computed. That shared secret decrypts the video key.
>
> ```
> video key
>   ├── wrapped by ──▶ library key (for the owner)
>   └── wrapped by ──▶ DH(ephemeral, contact_pubkey) (per contact, per video)
> ```
>
> - Each contact has independent key material. Compromising contact A doesn’t help unwrap contact B’s blobs.
>
> **When wrapping happens:** At recording time, the video key is wrapped for every active contact. This is what makes sharing work even if the owner’s device is seized mid-recording.
>
> **What’s in the share link:** An access secret (proves the right to claim the inbox) and the owner’s public key. The access secret is single-use — once claimed, the link is dead.
>
> **How the encrypted channel is established:**
> 1. Owner’s app creates an inbox on the server and generates a share link containing an access secret and owner’s public key
> 2. Contact’s app claims the inbox using the access secret. Share link is now consumed.
> 3. Contact’s app sends its own public key to the inbox, and the server forwards it to the owner’s app.
> 4. Both sides now have each other’s public keys — the Diffie-Hellman channel is ready
>
> **How video keys are wrapped for a contact (per recording):**
> 1. Owner’s app generates a fresh ephemeral keypair (used once, then discarded)
> 2. Diffie-Hellman: ephemeral private key × contact’s public key = shared secret
> 3. Shared secret derives a wrapping key
> 4. Wrapping key encrypts the video key
> 5. Output envelope: `[ephemeral pubkey (plaintext)] [encrypted video key]`
> 6. Envelope uploaded to server alongside the encrypted video
>
> **How a contact decrypts:**
> 1. Contact downloads the envelope and the encrypted video from the server
> 2. Reads the ephemeral public key from the front of the envelope
> 3. Diffie-Hellman: contact’s private key × ephemeral public key = same shared secret
> 4. Shared secret derives the same wrapping key → decrypts the video key
> 5. Video key decrypts the video
>
> **What revocation does and doesn’t do:**
> - Server access revoked immediately. Contact can no longer download videos or wrapped keys.
> - Future recordings not wrapped for that contact. Their key material can’t decrypt new videos.
> - **Already-downloaded content cannot be revoked.** Forward-only by design.

---

## Quick App Open

The app opens quickly without requiring my recovery code every time (QA1). The recovery code is for device loss, not daily use.

| #   | Outcome                 | How                                                                                                                                         |
| --- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| QA1 | The app opens quickly after setup | System recovers necessary key material from secure storage on app open/login. The app does not require recovery code unless the app and local storage was deleted. |

> [!NOTE] Reference: One way to solve this
>
> **Problem:** The library key lives in memory only and is zeroed when the app closes to prevent malware and other attackers from skimming the encryption keys. But we don’t want users to use the recovery code on every app start.
>
> **Solution:** The library key is stored in platform secure storage (Keychain/Keystore). On app launch, the app reads the library key from secure storage back in memory without the user doing anything.
>
> **Three states of the library key:**
> ```
> App running        →  library key in memory, usable
> App backgrounded   →  library key zeroed from memory, stored in platform secure storage
> Device data deleted →  library key gone entirely, recoverable only via recovery code
> ```
>
> This is a convenience layer, not a security layer. It’s exactly as strong as the platform secure storage. It exists so that the recovery code is for emergencies, not for every app launch.

---

## Recovery

When I set up the app, I receive a recovery code — the only way to restore my data (R1). If I lose my device, I enter that code on a new device and get everything back: recordings, contacts, and shares (R2). The server can’t help, observe, or interfere with this process (R3) — it hands over an encrypted blob and learns nothing about what happens next.

| #   | Outcome                                                                                                                                     | How                                                                                                                                                                                                                                                                    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | A recovery code  is the only way to restore my data, so there is no backdoor an adversary could use.                                        | 256-bit recovery code (Crockford Base32). Displayed once. Not stored.                                                                                                                                                                                                  |
| R2  | I can restore all my recordings, contacts, and shares on a new device with my recovery code after an app data wipe or getting a new device. | Server stores an encrypted recovery blob. Login (email + password) authorizes download of the blob. Recovery code decrypts the blob locally, giving access to any additional keys and data needed for recovery. Two steps: auth gets the blob, recovery code opens it. |
| R3  | The recovery process is invisible to the server, so it cannot be compelled to interfere with, monitor, or block recovery.                   | Recovery code never transmitted. All decryption happens on-device. Server provides encrypted blob and learns nothing about the outcome.                                                                                                                                |

> [!NOTE] Reference: One way to solve this
>
> This is one possible approach and is a compromise between usability and security. Video survival is more important than secrecy, so we accept some risk to ensure that outcome. That opinion may change pending user feedback.
>
> **Problem:** If the device is lost, stolen, or destroyed, the user needs to get their recordings back on a new device. But the server can’t hold the keys (that defeats encryption), and social recovery is complicated.
>
> **Solution:** The library key is wrapped by a 256-bit recovery code the user holds externally. An encrypted recovery blob is stored on the server. On recovery: login downloads the blob, recovery code decrypts it locally.
>
> **What’s in the recovery blob:**
> - **Library key** — unwraps all video keys, restoring access to all recordings
> - **Sharing private key** — restores the sharing keypair, so existing contacts can continue wrapping video keys for the recovered user (also creates risk of no-forward secrecy)
> - **Contact backup** — inbox IDs, contact public keys, contact metadata. Without this, the owner wouldn’t know who their contacts are after recovery.
>
> ```
> recovery code (256-bit, user holds externally, displayed once)
>   └── wraps ──▶ recovery blob (stored on server, server can’t decrypt)
>                   ├── library key ──▶ unwraps all video keys
>                   ├── sharing private key ──▶ restores sharing capability
>                   └── contact backup ──▶ restores contact relationships
> ```
>
> **The recovery flow:**
> 1. User gets new device, logs in with email + password
> 2. Server provides the encrypted recovery blob
> 3. User enters recovery code — app decrypts the blob locally
> 4. Library key restored — can now unwrap all video keys
> 5. Sharing keypair restored — existing contacts can still wrap for this user
> 6. Contact relationships restored — owner knows who their contacts are
>
> Because the sharing keypair is in the recovery blob, the owner recovers with the same public key their contacts already have. Sharing resumes without contacts needing to do anything.
>
> The recovery code is the only path. No backdoor, no server override. Lost code + lost device = permanent loss. This is by design.

---

## General Requirements

The system is hardened from common / easy attack vectors.

| #   | Constraint                                                                                                                               | How                                                                                                                                                                                             |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | A failed decryption attempt reveals nothing about why it failed, so an attacker cannot iteratively probe the system to narrow down keys. | All crypto failures produce a single opaque error type. Timing does not vary by failure mode.                                                                                                   |
| C2  | Key material stored in secure memory, so malware cannot easily monitor memory and extract keys                                           | Leverage best practices to protect key material in memory (platform keystore, locked/pinned memory, guard pages/canaries, etc)                                                                  |
| C3  | Key material does not survive in memory after it’s done being used, so a memory dump or crash log cannot leak keys.                      | Key material zeroed in memory when app isn’t logged in and in the foreground.                                                                                                                   |
| C4  | Malware or a partial device compromise cannot extract keys, so stalkerware or a memory dump does not expose my recordings.               | Keys are stored in platform secure storage (Keychain/Keystore) or otherwise encrypted on disk and app-sandboxed with their encryption key stored in platform secure storage (Keychain/Keystore) |

---

## Accepted Limitations

| #   | Limitation                                                                                                       | Why accepted                                                                                     |
| --- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| L1  | **No forward secrecy.** Library key is long-lived. Compromise exposes future recordings                          | Today, we can direct users to just make new accounts. Future, we can add on the feature.         |
| L2  | **Lost recovery code + lost device = permanent data loss.** No backdoor, no server override, no social recovery. | Any recovery backdoor is a backdoor for adversaries. Shared contacts will retain access to data. |
| L3  | Full forensic extraction (Cellebrite + passcode) defeats all on-device protection.                               | Unwinnable on-device. Real defense is evidence already reached contacts.                         |
| L4  | Server may determine sharing relationships explicitly, or infer via timing relationships                         | Social graph protection is second order problem and complex with large tradeoffs.                |
| L5  | The server can link a recording to the person who recorded it, or begin logging it.                              | Social graph protection is second order problem and complex with large tradeoffs.                |
