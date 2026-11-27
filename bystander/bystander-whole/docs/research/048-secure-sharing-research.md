# Research: Secure Sharing Architectures

**Completed:** 2026-02-03
**Purpose:** Inform Task #48 web viewer architecture design

---

## Summary

Research into how Signal, 1Password, Apple, Keybase, and others handle sharing while protecting privacy.

---

## Key Findings

### 1. Social Graph Avoidance

| System | Avoids Social Graph? | Method |
|--------|---------------------|--------|
| Signal | **Yes** | Sealed sender, anonymous credentials, private contact discovery |
| 1Password | Yes | Vault-based sharing, no directory |
| Apple | Partial | Explicit invite required |
| Keybase | Partial | Public key directory |
| WhatsApp | **No** | Contact list visible, social graph built |

**Conclusion:** Only Signal truly avoids social graph. Others accept it as operational tradeoff.

### 2. "First to Claim" is an Anti-Pattern

**No production E2E system uses "first to claim."** All use explicit invitation:

- Signal: Recipient predetermined by phone number
- 1Password: Recipient predetermined by email
- Keybase: Recipient predetermined by identity
- Apple: Recipient predetermined by Apple ID

**Why:** First-to-claim enables race conditions and link interception attacks.

### 3. Key Exchange Models

All systems use public key cryptography:
- Wrap key with recipient's public key
- Server never sees plaintext key
- Difference is in metadata: some reveal who has access, others hide it

### 4. Key Recovery

No system implements recovery without trust anchor:

| System | Recovery Model |
|--------|---------------|
| Signal | Accept data loss |
| 1Password | User-held backup codes |
| Apple | Trusted contact + device verification |
| Keybase | Device-to-device sync |

**Key escrow to central authority is universally rejected.**

### 5. Revocation

Revocation is always visible to recipient. Silent revocation is weak and creates attack surface.

---

## Patterns to Adopt

1. **Invitation-based claiming** - Sender specifies recipient upfront
2. **Public key encryption** - Wrap keys with recipient's key
3. **Accept implicit metadata** - Relationship may be visible, but data is protected
4. **Zero-knowledge recovery data** - Don't log what was recovered
5. **Explicit revocation** - Recipient knows when access is removed

---

## Anti-Patterns to Avoid

1. **Key escrow to central authority** - Single point of compromise
2. **First-to-claim access** - Race conditions, no sender intent
3. **Silent key rotation** - Enables impersonation
4. **Trusting unverified devices** - Attack surface

---

## Sources

- Signal Private Group System, Sealed Sender, Private Contact Discovery
- 1Password Security Design - Shared Vaults
- Apple Advanced Data Protection, Account Recovery Contacts
- Keybase Key Exchange, Teams Crypto
- MLS/TreeSync IETF Standards (RFC 9420, 9750)

---

## Application to Witness

**Adopted for Task #48:**
1. Invitation-based model (sender specifies recipient email)
2. HMAC hash for email (rainbow table resistant)
3. Sharer name in encrypted video metadata (not stored separately)
4. Accept data loss for Alpha (re-share if browser cleared)

**Deferred:**
- Sealed box key delivery (requires web user keypairs)
- Password-derived key recovery (based on user feedback)
