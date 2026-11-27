# Key Recovery MVP Specification

## Status: SUPERSEDED
## See: `docs/specs/KEY-RECOVERY-DECISIONS.md` for final decisions

**Date:** 2026-02-06
**Author:** the team + Claude (Architecture Discussion)
**Note:** This was an early draft. The architecture was simplified significantly. See KEY-RECOVERY-DECISIONS.md for the approved approach.

---

## Executive Summary

This document specifies the MVP key recovery mechanism for Witness. The design prioritizes:
1. **Strong encryption** (256-bit random keys, no password derivation)
2. **Evidence availability** (multiple recovery paths)
3. **Nation-state resistance** (nothing brute-forceable on server)

---

## Threat Model

### Primary Threat: Nation State
- Unlimited compute resources for brute forcing
- Legal authority to compel/subpoena
- Physical seizure of devices
- Detention/deportation of users

### Secondary Threat: Hackers
- Server breaches
- Not the primary focus, but considered

### Design Principle
> "Existence of evidence is more important than the wrong people getting access."

But: We will NOT weaken encryption to improve availability. Instead, we add redundancy.

---

## Requirements

### R1: Strong Encryption
- Master key MUST be 256-bit random (SecureRandom)
- Video keys MUST be 256-bit random
- No password-derived encryption keys for video content
- Server MUST NOT store anything brute-forceable

### R2: Multi-Device Sync
- Master key MUST sync across user's devices via platform mechanisms
- Android: Google Backup / Block Store
- iOS (future): iCloud Keychain
- User with multiple devices can recover automatically

### R3: Separation of Account Access and Key Recovery
- **Account access** (forgot password): We CAN help — email reset, standard flow
- **Key recovery** (lost master key): We CANNOT help — user's devices, Google Backup, or trusted contacts
- These are separate problems with separate solutions
- We are honest: "We can reset your password, but we cannot recover your encryption keys"

### R4: Social Recovery via Trusted Contacts (for Keys, not Account)
- Trusted contacts can help recover MASTER KEY (not just view shared videos)
- This is DIFFERENT from library sharing:
  - Library sharing = access to specific shared videos
  - Key recovery = trusted contact holds encrypted copy of user's master key
- At setup, user's master key is encrypted to trusted contact's public key
- Recovery: Contact decrypts and provides master key to user

### R5: No Weak Backup Layer
- Server MUST NOT store password-protected master key backup
- This would create a brute-forceable attack vector
- Availability is solved through redundancy (R2, R4), not weak encryption

### R6: User Education
- Users MUST be prompted to add trusted contacts
- Recommendation: contacts in different countries/jurisdictions
- Clear messaging:
  - "We can help you reset your password anytime"
  - "We can NEVER recover your encryption keys — only you control those"
  - "Add trusted contacts so they can help you recover your keys if you lose all devices"

---

## Decisions

### D1: Password Role (Limited)
Password/PIN is used ONLY for:
- Local app unlock (convenience)
- API authentication (proving identity to server)
- NOT for key derivation
- NOT for encryption

### D2: Library Sharing ≠ Key Recovery (Separate Mechanisms)
These are two different features:

**Library Sharing:**
- Gives contact access to specific shared videos
- Uses library key + share secret (256-bit each)
- Contact can VIEW videos you shared

**Key Recovery:**
- Gives contact ability to help you recover your MASTER KEY
- User's master key encrypted to contact's public key, stored on server
- Contact can RESTORE your full account access (all videos, new recordings)

They may share some infrastructure (public keys, contact relationships) but serve different purposes.

### D3: No Paper Recovery Key
Paper backup at home is a liability in the threat model (home search).
Paper with trusted contact = redundant with library sharing.
Skip for MVP.

### D4: Opt-in Weak Backup (Future, Not MVP)
A password-protected server backup MAY be added later as opt-in.
Must have scary warning: "Not recommended for high-risk users."
NOT in MVP scope.

### D5: Accepted Edge Case
If ALL of the following fail, evidence is lost:
- All user devices gone
- iCloud/Google account unrecoverable
- All trusted contacts unreachable

This is accepted. Mitigation is user education about redundancy.

---

## Architecture Overview

### Key Hierarchy

```
Master Key (256-bit random, generated once per account)
    │
    ├── Stored in: Device Keystore (Android) / Secure Enclave (iOS)
    │
    ├── Synced via: Google Backup / iCloud Keychain
    │
    ├── Shared as: Library Key (with trusted contacts)
    │
    └── Wraps: Video Keys (one per recording)
              │
              └── Derives: Chunk Keys (HKDF per chunk)
```

### Recovery Paths

| Scenario | Recovery Mechanism |
|----------|-------------------|
| Phone lost, have tablet | Automatic sync via Google/iCloud |
| New phone, same Google/Apple account | Automatic sync |
| All devices seized | Trusted contact sends share link |
| Trusted contact helps remotely | Share link via any channel (SMS, call, email) |

### What Server Stores

| Data | Protection | Brute-forceable? |
|------|------------|------------------|
| Encrypted video chunks | Video key (256-bit) | No |
| Wrapped video keys | Master key (256-bit) | No |
| Library share blobs | Share secret (256-bit) | No |
| User account info | N/A (not encrypted) | N/A |

Server has NO password-derived encrypted data. Nothing to crack.

---

## Implementation Scope

### In Scope (MVP)
1. Master key sync via Google Backup (Android)
2. Library sharing framed as recovery mechanism
3. UI prompts to add trusted contacts
4. User education about recovery

### Out of Scope (MVP)
- iOS implementation (future)
- Password-protected server backup (future, opt-in)
- Paper recovery codes
- HSM rate limiting

---

## Security Properties

### What We Protect Against
- Server breach: Attacker gets encrypted blobs, nothing crackable
- Device seizure: Evidence already in cloud, key with trusted contacts
- Nation-state subpoena: We provide encrypted data, cannot decrypt

### What We Don't Protect Against
- All recovery paths simultaneously failing
- User with no trusted contacts and no other devices
- Compromise of trusted contact's device (they could access shared videos anyway)

---

## User Flows

### Setup Flow
1. User creates account
2. Master key generated (256-bit random)
3. Stored in Keystore + Google Backup
4. Prompt: "Add recovery contacts to protect your evidence"
5. For each recovery contact:
   - Contact's public key obtained (they must have Witness account)
   - User's master key encrypted to contact's public key
   - Encrypted blob stored on server

### Forgot Password Flow (We Can Help)
1. User clicks "Forgot password?"
2. Email reset link sent
3. User creates new password
4. User regains account access
5. IF device/Google Backup has master key → full access restored
6. IF NOT → "To access your encrypted videos, you need your recovery contacts"

### Key Recovery Flow (Lost Device, Google Backup Works)
1. User gets new device
2. Signs into Google account
3. Master key syncs automatically from Google Backup
4. User resets password if needed (email flow)
5. Full access restored

### Key Recovery Flow (All Devices Seized, Google Backup Fails)
1. User gets to any device (borrowed phone, internet cafe, etc.)
2. User resets password (email flow) → regains account access
3. User sees: "Your videos are encrypted. Contact a recovery contact to restore access."
4. User contacts recovery contact (phone call, any channel)
5. Contact opens Witness, goes to "Help [User] Recover"
6. Contact decrypts user's master key and transmits securely:
   - Option A: Generate one-time recovery link with encrypted key
   - Option B: Read out recovery code over phone (if short enough)
   - Option C: Send via secure channel (Signal, etc.)
7. User enters recovery key/link on new device
8. Master key restored to Keystore + Google Backup
9. Full access restored

---

## Open Questions for Architecture Review

1. Should master key literally BE the library key, or separate keys?
2. How does Google Backup / Block Store handle key sync technically?
3. What happens if user is signed out of Google on device?
4. How do we handle key rotation if a trusted contact is revoked?
5. Web viewer: how does it fit into this model?

---

## References

- Key recovery research: `docs/architecture/key-recovery-research.md`
- Library sharing spec: `docs/specs/LIBRARY-SHARING-SPEC.md`
- Security model: `docs/security/SECURITY.md`
- Current implementation: `witness-validation/app/src/main/java/com/witness/validation/crypto/`

---

## Changelog

- 2026-02-06: Initial draft from architecture discussion
