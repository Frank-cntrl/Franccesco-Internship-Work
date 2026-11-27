# Account Deletion: Standard Practices Research

## Executive Summary

This document analyzes how major companies handle account deletion, with particular focus on end-to-end encrypted services. The goal is to inform Witness's account deletion feature design.

**Key Finding:** Modern account deletion has converged on a standard pattern: verification, grace period, permanent deletion. For E2E encrypted services, the calculus is simpler than traditional services because encrypted content is cryptographically useless without keys.

---

## Company-by-Company Analysis

### 1. Google (Large, Non-E2E)

**Product:** Google Account (Gmail, Drive, Photos, etc.)

#### Deletion Process

| Aspect | Details |
|--------|---------|
| **Initiation** | Web only (myaccount.google.com) or app settings |
| **Verification** | Password required; 2FA challenge if enabled |
| **Grace period** | 20-30 days (varies by service) |
| **Cancellation** | Can recover during grace period by signing in |
| **Deletion scope** | Entire Google Account OR individual services |

#### Data Handling

| Data Type | What Happens |
|-----------|--------------|
| User content (emails, files, photos) | Marked for deletion immediately; purged after grace period |
| Account metadata | Retained for fraud prevention (limited period) |
| Backups | Purged from backup systems within 6 months |
| Shared content | Removed from owner's account; shared copies may persist with recipients |
| Public content (YouTube videos) | Permanently deleted |

#### Re-registration

- **Can re-register with same email?** Yes, after account fully deleted
- **Fresh account vs linked?** Fresh account; no connection to old data
- **Email address availability:** May be held for a period to prevent impersonation

#### Key Features

- Granular deletion (can delete individual services)
- "Download Your Data" (Takeout) available before deletion
- Inactive Account Manager for automatic deletion
- Legal holds can pause deletion (for business accounts)

**Source:** [Google Account Help - Delete your Google Account](https://support.google.com/accounts/answer/32046)

---

### 2. Apple (Large, Partial E2E with ADP)

**Product:** Apple ID

#### Deletion Process

| Aspect | Details |
|--------|---------|
| **Initiation** | Web (privacy.apple.com) or Apple Support |
| **Verification** | Sign-in + 2FA; may require trusted device |
| **Grace period** | 7 days |
| **Cancellation** | Can cancel during grace period |
| **Deletion scope** | Entire Apple ID; cannot delete individual services |

#### Data Handling

| Data Type | What Happens |
|-----------|--------------|
| iCloud data (photos, documents) | Permanently deleted |
| Purchase history | Retained for financial records (required by law) |
| App Store purchases | Lost; cannot re-download purchased apps |
| Subscriptions | Auto-canceled; no refunds |
| Apple Pay | All cards removed |
| iMessage/FaceTime | Deregistered |

#### Re-registration

- **Can re-register with same email?** Yes, but not immediately
- **Fresh account vs linked?** Fresh account
- **Waiting period:** Email address may be locked for extended period

#### Key Features

- Shorter grace period than competitors (7 days vs 30)
- No partial deletion option
- Must cancel subscriptions separately before deletion
- Can request data download before deletion

**Source:** [Apple Support - Delete your Apple ID](https://support.apple.com/en-us/HT208504)

---

### 3. Meta/Facebook (Large, Partial E2E)

**Product:** Facebook, Instagram, Messenger, WhatsApp

#### Deletion Process

| Aspect | Details |
|--------|---------|
| **Initiation** | App or web settings |
| **Verification** | Password required |
| **Grace period** | 30 days (deactivation before deletion) |
| **Cancellation** | Can log in during grace period to cancel |
| **Deletion scope** | Per-platform (FB, IG separate from WhatsApp) |

#### Data Handling

| Data Type | What Happens |
|-----------|--------------|
| Posts, photos, comments | Permanently deleted after grace period |
| Messages | Your copy deleted; recipients keep their copies |
| Messenger E2E chats | Your keys deleted; cannot decrypt |
| Group content | Your contributions removed if you're the only admin |
| Shared albums | Your photos removed from shared albums |

#### Re-registration

- **Can re-register with same email?** Yes, after deletion completes
- **Fresh account vs linked?** Fresh account
- **Phone number:** Can reuse

#### Key Features

- Separate "deactivation" (temporary) vs "deletion" (permanent)
- Download Your Information tool
- 90 days to purge from all systems after deletion starts
- Some data retained for legal/safety reasons

**Source:** [Facebook Help - How do I permanently delete my account?](https://www.facebook.com/help/224562897555674)

---

### 4. Signal (Small/Privacy, Full E2E)

**Product:** End-to-end encrypted messaging

#### Deletion Process

| Aspect | Details |
|--------|---------|
| **Initiation** | App only (Settings > Account > Delete Account) |
| **Verification** | Phone number verification (SMS code) |
| **Grace period** | None; immediate |
| **Cancellation** | Not possible; deletion is instant |
| **Deletion scope** | Entire account |

#### Data Handling

| Data Type | What Happens |
|-----------|--------------|
| Messages on your device | Deleted with app |
| Messages on servers | Already deleted (Signal doesn't store messages) |
| Encryption keys | Destroyed; cannot recover |
| Phone number registration | Cleared |
| Profile info | Deleted from servers |
| SVR3 backup keys | Deleted from secure enclaves |

#### Re-registration

- **Can re-register with same phone number?** Yes, immediately
- **Fresh account vs linked?** Fresh account; no data carries over
- **Recipients see:** Your messages remain in their chats; your profile shows as deleted

#### Key Features

- No grace period by design (privacy-first)
- Cannot delete remotely (must have device access)
- Group admins remain; may need manual removal from groups
- Minimal data to delete (Signal stores almost nothing)

**Critical Insight:** Signal's minimal data architecture means deletion is simple. They never had your data to begin with.

**Source:** [Signal Support - Delete your Signal account](https://support.signal.org/hc/en-us/articles/360007061192)

---

### 5. ProtonMail (Small/Privacy, Full E2E)

**Product:** End-to-end encrypted email, calendar, drive

#### Deletion Process

| Aspect | Details |
|--------|---------|
| **Initiation** | Web (account.proton.me) |
| **Verification** | Password + 2FA (if enabled) |
| **Grace period** | None for free accounts; negotiable for paid |
| **Cancellation** | Not possible after confirmation |
| **Deletion scope** | Entire Proton account |

#### Data Handling

| Data Type | What Happens |
|-----------|--------------|
| Encrypted emails | Permanently deleted (we can't read them anyway) |
| Encryption keys | Destroyed |
| Contacts | Deleted |
| Calendar | Deleted |
| Proton Drive files | Deleted |
| Email address | Released (may be reclaimed by new user) |
| Payment info | Retained for legal compliance (7 years) |

#### Re-registration

- **Can re-register with same email?** Username may be unavailable for 6 months
- **Fresh account vs linked?** Fresh account
- **Custom domain:** Can reuse if you own it

#### Key Features

- Warning that deletion is irreversible
- Encourages data export before deletion
- Must cancel subscriptions first
- Some metadata retained for abuse prevention

**Critical Insight:** Proton emphasizes that they *cannot* recover your data even if you change your mind. The encryption architecture makes recovery impossible.

**Source:** [Proton Support - Delete your account](https://proton.me/support/delete-account)

---

### 6. Bitwarden (Small/Privacy, E2E)

**Product:** End-to-end encrypted password manager

#### Deletion Process

| Aspect | Details |
|--------|---------|
| **Initiation** | Web vault or app |
| **Verification** | Master password required |
| **Grace period** | None; immediate |
| **Cancellation** | Not possible |
| **Deletion scope** | Entire account |

#### Data Handling

| Data Type | What Happens |
|-----------|--------------|
| Vault data | Permanently deleted |
| Encryption keys | Destroyed |
| Emergency access | Revoked |
| Organization memberships | Removed (org data not deleted) |
| Premium subscription | Canceled; no refund |

#### Re-registration

- **Can re-register with same email?** Yes, immediately
- **Fresh account vs linked?** Fresh account

**Source:** [Bitwarden Help - Delete your Account](https://bitwarden.com/help/delete-your-account/)

---

### 7. Telegram (Hybrid E2E)

**Product:** Messaging app (cloud chats + optional E2E secret chats)

#### Deletion Process

| Aspect | Details |
|--------|---------|
| **Initiation** | Web (my.telegram.org) or app |
| **Verification** | Phone code + password (if set) |
| **Grace period** | Optional self-destruct timer (1-12 months inactivity) |
| **Cancellation** | Yes, during any waiting period |
| **Deletion scope** | Entire account |

#### Data Handling

| Data Type | What Happens |
|-----------|--------------|
| Cloud chats | Permanently deleted from servers |
| Secret chats | Only on your device anyway; device deletion removes |
| Media files | Deleted from Telegram servers |
| Groups you own | Orphaned or deleted depending on settings |
| Phone number | Released immediately |

#### Re-registration

- **Can re-register with same phone?** Yes, immediately
- **Fresh account vs linked?** Fresh account
- **Username:** May be reserved briefly

#### Key Features

- Auto-delete feature for inactive accounts (configurable)
- No IP address retention policy (privacy-focused)
- GDPR compliance: 12 months for EU users

**Source:** [Telegram FAQ - Delete Account](https://telegram.org/faq#q-how-do-i-delete-my-account)

---

## Summary Comparison Table

| Company | Initiation | Verification | Grace Period | Re-registration | E2E Content |
|---------|------------|--------------|--------------|-----------------|-------------|
| **Google** | Web/App | Password + 2FA | 20-30 days | Yes, fresh | N/A |
| **Apple** | Web | Password + 2FA | 7 days | Yes, delayed | ADP: keys destroyed |
| **Meta** | Web/App | Password | 30 days | Yes, fresh | Messenger E2E: keys destroyed |
| **Signal** | App only | Phone code | None | Yes, immediate | Keys destroyed; nothing to delete |
| **ProtonMail** | Web | Password + 2FA | None | Yes, delayed | Keys destroyed; content unrecoverable |
| **Bitwarden** | Web/App | Master password | None | Yes, immediate | Keys destroyed |
| **Telegram** | Web/App | Phone + password | Self-destruct option | Yes, immediate | Secret chats: device-only |

---

## Common Patterns & Best Practices

### Pattern 1: Grace Period for Recovery

**Who uses it:** Google, Apple, Meta (all large companies)

**Why:** Users delete accounts in anger, by accident, or during account compromise. Grace period allows recovery.

**Best practice:**
- 7-30 days is standard
- User can cancel by simply logging in
- Clear communication about timeline
- Account inaccessible during grace period (no new logins)

### Pattern 2: Immediate Deletion for Privacy Services

**Who uses it:** Signal, Bitwarden, ProtonMail (for free accounts)

**Why:** Privacy-focused users often *want* immediate deletion. Grace periods mean data persists longer.

**Trade-off:** No recovery possible if user changes mind or was hacked.

### Pattern 3: Verification Requirements

**Universal:** All services require strong verification before deletion.

| Level | Method | Who Uses |
|-------|--------|----------|
| Basic | Password only | Rare |
| Standard | Password + 2FA | Most services |
| Strong | Password + 2FA + waiting period | Google, Apple, Meta |
| Phone-based | SMS code | Signal, Telegram |

### Pattern 4: Data Portability Before Deletion

**Who offers it:** Google (Takeout), Apple, Meta, Proton

**Best practice:**
- Offer data export before deletion
- Make export easy and comprehensive
- For E2E services: export encrypted OR provide decryption during export

### Pattern 5: Subscription Handling

**Universal:** Subscriptions must be addressed during deletion.

| Approach | Who Uses |
|----------|----------|
| Auto-cancel on deletion | Most services |
| Require manual cancellation first | Apple |
| Warning about subscription loss | All |
| Refunds | Generally none |

### Pattern 6: Retained Data for Legal/Fraud Prevention

**Universal:** All services retain some data even after deletion.

| Typically Retained | Typically Deleted |
|-------------------|-------------------|
| Payment/billing records | User content |
| Fraud signals | Encryption keys |
| Legal hold data | Profile information |
| Abuse reports | Device registrations |

---

## Legal & Compliance Requirements

### GDPR (EU) - "Right to Erasure"

**Article 17 Requirements:**

| Requirement | Details |
|-------------|---------|
| Respond within 1 month | Can extend to 3 months for complex requests |
| Delete all personal data | Unless legal basis for retention exists |
| Notify third parties | If data was shared, inform them of deletion |
| Exceptions allowed | Legal obligations, public interest, legal claims |

**What GDPR allows retention for:**
- Legal compliance (tax records, financial regulations)
- Legal claims defense
- Public health/public interest
- Archiving for research/statistics (with safeguards)

**E2E encryption note:** GDPR doesn't require deleting encrypted data you cannot decrypt. However, best practice is to delete the ciphertext anyway.

### CCPA (California)

**Requirements:**

| Requirement | Details |
|-------------|---------|
| Honor deletion requests | Within 45 days (extendable to 90) |
| Verify identity | Reasonable verification required |
| Notify service providers | They must delete too |
| Exceptions | Legal obligations, security, contracts |

**Key difference from GDPR:** CCPA applies to businesses meeting revenue/data thresholds; GDPR applies to all controllers processing EU data.

### Required Documentation

| Document | Purpose |
|----------|---------|
| Privacy policy disclosure | Users must know deletion is available |
| Deletion procedures | Internal documentation of deletion process |
| Retention schedules | What's kept, for how long, why |
| Audit trails | Prove deletion occurred |
| Third-party notices | Record of notifying partners |

### Compliance Timeline

| Regulation | Timeline |
|------------|----------|
| GDPR | 1 month (extendable to 3) |
| CCPA | 45 days (extendable to 90) |
| App Store (Apple requirement) | Must offer in-app or web deletion |
| Play Store (Google requirement) | Must offer deletion method |

---

## E2E Encrypted Content: Special Considerations

### The Fundamental Difference

For services like Witness with true E2E encryption, deletion has a unique property:

**Encrypted content without keys is mathematically useless.**

This changes the risk calculus significantly:

| Traditional Service | E2E Service |
|---------------------|-------------|
| Deleted data can be recovered (backups, forensics) | Keys deleted = content permanently unrecoverable |
| Data breach exposes plaintext content | Data breach exposes ciphertext (useless) |
| Provider can be compelled to provide data | Provider cannot comply even if compelled |
| Deletion must purge from all systems | Key deletion sufficient for cryptographic assurance |

### Signal's Approach

Signal has almost nothing to delete:
- Messages: Not stored on servers
- Keys: On user devices and in secure enclaves (SVR3)
- Profile: Minimal metadata

**Deletion = deregister phone number + destroy SVR3 keys + delete local data**

The simplicity comes from never storing user content server-side.

### ProtonMail's Approach

Proton stores encrypted content but cannot decrypt:
- Emails: Stored encrypted
- Keys: Derived from user password
- Deletion: Remove encrypted blobs + destroy key derivation info

**Key insight:** Proton explicitly states they cannot help recover deleted accounts. This is a feature, not a bug.

### What This Means for Witness

Witness stores:
- Encrypted video blobs (useless without Master Content Key)
- Account metadata (email, subscription, public keys)
- Upload timestamps

**If user deletes account:**
1. Delete Master Content Key (encrypted backup on our servers)
2. Delete device public keys (can't verify signatures anymore)
3. Delete encrypted video blobs (optional - they're useless anyway)
4. Delete account metadata

**Critical question:** Should we delete the encrypted blobs immediately, or just the keys?

| Delete Keys Only | Delete Keys + Blobs |
|------------------|---------------------|
| Faster | Slower (storage operations) |
| Content cryptographically inaccessible | Content physically gone |
| Ciphertext exists but is useless | No trace remains |
| May feel incomplete to users | Cleaner for compliance |
| Cheaper (no storage cleanup) | More expensive |

**Recommendation:** Delete both keys AND blobs. Users expect complete deletion, and GDPR requires deleting personal data (encrypted or not).

---

## Recommendation for Witness

### Proposed Deletion Flow

```
User initiates deletion (app or web)
         ↓
    Verification:
    - Current session (already authenticated)
    - PIN confirmation (proves device access)
    - Optional: email confirmation link
         ↓
    Grace period: 7 days
    - Account marked for deletion
    - Cannot log in during grace period
    - Trusted contacts NOT notified (privacy)
    - Can cancel via email link
         ↓
    After grace period:
    1. Revoke all trusted contact access (delete their key wraps)
    2. Delete Master Content Key backup
    3. Delete all device registrations
    4. Delete all encrypted video blobs
    5. Delete account metadata (email, subscription)
    6. Retain: billing records (legal requirement), abuse signals
         ↓
    Post-deletion:
    - Email address available for re-registration (fresh account)
    - No link to previous data
    - Phone number (if used) released
```

### Rationale for Each Decision

| Decision | Rationale |
|----------|-----------|
| **7-day grace period** | Balances recovery needs with privacy preferences; matches Apple |
| **PIN verification** | Proves device access; prevents remote deletion by attacker with email |
| **Don't notify trusted contacts** | Privacy; deletion is user's private decision |
| **Delete blobs (not just keys)** | GDPR compliance; user expectation; clean audit |
| **Allow immediate re-registration** | No reason to block; data is fully gone |
| **Retain billing records** | Legal requirement; 7 years for tax purposes |

### What Witness Should Communicate

**Before deletion:**
> "Deleting your account will permanently destroy all your encrypted videos. This cannot be undone. Your trusted contacts will lose access immediately."

**During grace period:**
> "Your account is scheduled for deletion on [date]. To cancel, click this link within 7 days."

**After deletion:**
> "Your account and all associated data have been permanently deleted."

### Special Considerations for Witness

#### 1. Trusted Contact Notification (Don't Do It)

**Why not notify:**
- Deletion might be safety-related (escaping abuser)
- User may not want contacts to know they used Witness
- Privacy is paramount

**Alternative:** Trusted contacts simply see "Account no longer exists" if they try to access.

#### 2. Legal Hold Considerations

**Future feature:** For users with pending legal matters, offer "litigation hold" that prevents accidental deletion. Not MVP.

#### 3. Partial Deletion

**Should we offer deleting individual videos?**

Yes, but separate from account deletion:
- Video deletion: immediate, no grace period
- Account deletion: 7-day grace period, everything goes

#### 4. Death/Incapacity

**Open question:** What happens if user dies?

Options:
- Trusted contacts inherit access (current design supports this)
- Auto-delete after long inactivity (Telegram style)
- Digital legacy contact (like Apple)

Recommend: Document as future feature; not blocking for MVP deletion.

### Implementation Checklist

- [ ] Add "Delete Account" option in app settings
- [ ] Add "Delete Account" option on web (for compliance)
- [ ] Implement PIN verification for deletion
- [ ] Implement 7-day grace period with cancel link
- [ ] Build deletion pipeline:
  - [ ] Revoke trusted contact access
  - [ ] Delete Master Content Key backup
  - [ ] Delete device registrations
  - [ ] Queue encrypted blobs for deletion
  - [ ] Delete account metadata
  - [ ] Retain billing records with flag
- [ ] Send confirmation emails (initiation, cancellation, completion)
- [ ] Update privacy policy with deletion procedures
- [ ] Document retention schedule for compliance

---

## Open Questions for Product Decision

1. **Grace period length:** 7 days proposed. Is this too short? Too long?

2. **Verification level:** PIN sufficient, or require email confirmation too?

3. **Blob deletion timing:** Delete immediately, or batch overnight for efficiency?

4. **Re-registration cooldown:** Allow immediate re-registration, or hold email for 30 days?

5. **Trusted contact handling:** Silent removal, or show "account deleted" message?

6. **Data export:** Offer video export before deletion? (Complex due to encryption)

---

## Sources

### Company Documentation
- [Google Account Deletion](https://support.google.com/accounts/answer/32046)
- [Apple ID Deletion](https://support.apple.com/en-us/HT208504)
- [Facebook Account Deletion](https://www.facebook.com/help/224562897555674)
- [Signal Account Deletion](https://support.signal.org/hc/en-us/articles/360007061192)
- [ProtonMail Account Deletion](https://proton.me/support/delete-account)
- [Bitwarden Account Deletion](https://bitwarden.com/help/delete-your-account/)
- [Telegram Account Deletion](https://telegram.org/faq#q-how-do-i-delete-my-account)

### Legal/Compliance
- [GDPR Article 17 - Right to Erasure](https://gdpr-info.eu/art-17-gdpr/)
- [CCPA Consumer Rights](https://oag.ca.gov/privacy/ccpa)
- [Apple App Store Guidelines - Account Deletion](https://developer.apple.com/app-store/review/guidelines/#5.1.1)
- [Google Play Policy - Account Deletion](https://support.google.com/googleplay/android-developer/answer/13327111)

### Industry Analysis
- [IAPP - GDPR Data Deletion Requirements](https://iapp.org/)
- [Electronic Frontier Foundation - Account Deletion Best Practices](https://www.eff.org/)

---

*Document compiled: February 2026*
*For internal Witness product planning*
*Related: docs/research/key-recovery-comparison.md*
