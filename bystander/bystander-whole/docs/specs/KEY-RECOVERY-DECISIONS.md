# Key Recovery: Decisions & Architecture

**Status:** APPROVED
**Date:** 2026-02-07
**Context:** Architecture discussion with the team

---

## Executive Summary

Key recovery uses a single **library key** (256-bit random) that is shared with trusted contacts. Recovery = contact returns the key. No password-derived encryption. No separate "user key" vs "library key."

---

## Core Decisions

### D1: One Key Model

There is ONE key: the **library key**.

| Property | Value |
|----------|-------|
| Entropy | 256 bits (SecureRandom) |
| Purpose | Wraps all video keys |
| User has it | Yes (Keystore + Block Store) |
| Contacts have it | Yes (via library sharing) |

No separate "master key" or "user key." The library key IS the master key.

---

### D2: What Differentiates User from Contact

| Capability | User | Contact |
|------------|------|---------|
| Decrypt videos | ✅ (library key) | ✅ (library key) |
| Delete videos | ✅ (API auth) | ❌ |
| Upload videos | ✅ (API auth) | ❌ |
| Modify account | ✅ (API auth) | ❌ |

**Differentiation is API auth, not crypto.** Same key, different permissions.

---

### D3: Forgot Password vs Lost Keys (Separate Problems)

| Problem | Who Helps | Mechanism |
|---------|-----------|-----------|
| Forgot password | **Us** | Email reset |
| Lost keys | **Not us** | Block Store, contacts |

We can reset passwords. We cannot recover encryption keys.

---

### D4: Library Sharing = Full Access (At Launch)

All contacts get the full library key. No scoped access.

| What Contact Gets | At Launch | Future |
|-------------------|-----------|--------|
| All videos | ✅ | Scoped subsets |
| Library key | ✅ Full | Per-share keys |

---

### D5: Recovery = Getting Key Back from Contact

No special recovery mechanism. Library sharing IS the recovery mechanism.

```
1. User loses device
2. User resets password (email) → API auth restored
3. User contacts someone they shared with
4. Contact sends library key (same mechanism as sharing)
5. User imports library key to new device
6. Full access restored
```

---

### D6: Block Store for Automatic Sync

| What We Store | Size | Entries |
|---------------|------|---------|
| Library key | 32 bytes | 1 |

- Syncs across user's devices via Google account
- Requires Google Play Services
- De-Googled users rely on contacts only

---

### D7: No Password-Derived Encryption on Server

| What Server Stores | Brute-Forceable? |
|--------------------|------------------|
| Encrypted video chunks | No (256-bit video key) |
| Wrapped video keys | No (256-bit library key) |
| Password-protected backup | **Does not exist** |

Nation-state resistant. Nothing to crack.

---

### D8: Web Viewer = Contacts Only

- Contacts access via share link (256-bit secret in URL fragment)
- User does NOT log into web viewer
- No changes needed — already secure

---

### D9: Revocation = Future Feature

At launch: No revocation. Contact keeps library key forever.

Future (requires):
- Key rotation mechanism
- Re-wrap all video keys with new library key
- Notify other contacts of new key
- Update recovery to work with rotated keys

**Documented as known limitation.**

---

### D10: Pre-Prototype, No Migration

No existing users. No migration path needed. Clean slate.

---

## Architecture Summary

```
Library Key (256-bit random)
    │
    ├── Stored: Device Keystore
    ├── Synced: Google Block Store
    ├── Shared: With contacts (library sharing)
    │
    └── Wraps: Video Keys (per recording)
                   │
                   └── Derives: Chunk Keys (HKDF)
```

---

## Recovery Paths

| Path | How It Works | Coverage |
|------|--------------|----------|
| Block Store | Auto-sync via Google account | Android + Google |
| Trusted contact | Contact sends library key | Everyone |

---

## What We're NOT Building

| Feature | Why Not |
|---------|---------|
| Password-derived server backup | Brute-forceable (nation-state threat) |
| Paper recovery codes | Liability if home searched |
| Scoped sharing | Complexity; full access for launch |
| Revocation | Requires key rotation; future feature |
| HSM rate limiting | Infrastructure complexity |
| User web login | Not needed; web is for contacts only |

---

## Beta Build Scope

| Component | Priority | Complexity |
|-----------|----------|------------|
| Forgot password (email reset) | Beta | Low |
| 256-bit library key generation | Beta | Low |
| Block Store integration | Beta | Medium |
| Library sharing (existing) | Done | — |
| Social recovery (= library sharing) | Beta | Low (reuses sharing) |

---

## Open Items for Future

1. **Revocation** — Key rotation when contact is removed
2. **Scoped sharing** — Different contacts get different video subsets
3. **iOS support** — iCloud Keychain instead of Block Store
4. **De-Googled optimization** — Currently contacts-only fallback

---

## Security Properties

| Property | Status |
|----------|--------|
| 256-bit keys everywhere | ✅ |
| No password-derived encryption | ✅ |
| Nothing brute-forceable on server | ✅ |
| Nation-state resistant | ✅ |
| E2E encryption maintained | ✅ |

---

## User Education Required

1. "We can reset your password, but we cannot recover your encryption keys"
2. "Share your library with at least one trusted contact for recovery"
3. "If you lose all devices and have no contacts, your videos are unrecoverable"

---

## References

- Architecture discussion: This document
- Previous research: `docs/architecture/key-recovery-research.md`
- Library sharing: `docs/archive/LIBRARY-SHARING-IMPLEMENTATION.md` (superseded)
- Security model: `docs/specs/architecture-overview.md` (canonical)

---

## Changelog

- 2026-02-07: Initial decisions documented from architecture discussion
