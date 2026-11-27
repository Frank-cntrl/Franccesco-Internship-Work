# Encryption Key Recovery: Comprehensive Comparison

## Executive Summary

This document analyzes how major encrypted applications handle key recovery, comparing mechanisms, tradeoffs, and failure rates. The goal is to inform Witness's recovery system design.

**Key Finding:** There is no perfect solution. Every approach involves tradeoffs between security, usability, and recoverability. The most successful systems offer multiple recovery paths while being honest about their limitations.

---

## App-by-App Analysis

### 1. Signal

**Product:** End-to-end encrypted messaging app

#### Recovery Mechanisms

| Mechanism | Description |
|-----------|-------------|
| **Secure Backups (2025)** | 64-character recovery key protects encrypted backup archive |
| **SVR3 (Secure Value Recovery 3)** | PIN-protected key recovery using distributed hardware enclaves |
| **Device-to-device transfer** | Encrypted history sync when linking new device to existing one |

#### Technical Architecture (SVR3)

Signal's SVR3 is arguably the most sophisticated deployed recovery system:

- **Multi-enclave design:** Distributes trust across Intel SGX (Azure), AMD SEV-SNP (Google Cloud), and AWS Nitro
- **Zero-knowledge property:** Signal servers never see the user's PIN or decryption keys
- **Rate limiting:** Hardware enclaves enforce attempt limits to prevent brute force
- **Cost:** $0.0025/user/year at 500M+ user scale
- **Latency:** 365ms for key recovery (rare operation)

#### What Happens If User Loses Everything

| Scenario | Outcome |
|----------|---------|
| Loses all devices, remembers PIN | Can recover via SVR3 |
| Loses all devices, has 64-char recovery key | Can restore from Secure Backup |
| Loses all devices, forgot PIN, lost recovery key | **Permanent loss** - Signal cannot help |

#### What Signal CAN vs CANNOT Do

| CAN | CANNOT |
|-----|--------|
| Rate-limit PIN attempts | Reset or recover lost keys |
| Provide infrastructure for recovery | Access user message content |
| Delete account data | Bypass the 64-character key requirement |

#### User Complaints & Known Issues

- Early PIN requirement was controversial (users didn't understand why messaging app needed PIN)
- 64-character recovery key is cumbersome to store safely
- No recovery if both PIN forgotten and key lost

**Sources:**
- [Signal Secure Backups](https://support.signal.org/hc/en-us/articles/9708267671322-Signal-Secure-Backups)
- [SVR3 Academic Paper - USENIX OSDI 2024](https://www.usenix.org/conference/osdi24/presentation/connell)
- [Signal Blog: Introducing Secure Backups](https://signal.org/blog/introducing-secure-backups/)

---

### 2. WhatsApp

**Product:** End-to-end encrypted messaging (Meta/Facebook)

#### Recovery Mechanisms

| Mechanism | Description |
|-----------|-------------|
| **Encrypted Backup (opt-in)** | E2E encrypted backup to Google Drive or iCloud |
| **Password protection** | User-chosen password protects backup |
| **64-digit encryption key** | Alternative to password for backup access |
| **HSM-based Key Vault** | Hardware security modules store keys if password option chosen |
| **Passkeys (2025)** | New option to use biometrics/device lock instead of password |

#### Technical Architecture

- Based on OPAQUE framework for password-based key exchange
- HSM enforces rate limiting on password attempts
- Key permanently inaccessible after limited failed attempts (brute-force protection)
- Academic security analysis available: [IACR ePrint 2023/843](https://eprint.iacr.org/2023/843.pdf)

#### What Happens If User Loses Everything

| Scenario | Outcome |
|----------|---------|
| New device, knows backup password | Full restore from Google Drive/iCloud |
| New device, has 64-digit key | Full restore |
| Forgot password AND lost key | **Permanent loss** |

#### What WhatsApp CAN vs CANNOT Do

| CAN | CANNOT |
|-----|--------|
| Store encrypted backup | Decrypt backup without user's key |
| Enforce rate limits on password attempts | Reset or recover forgotten passwords |
| Provide passkey option | Access message content |

#### User Complaints

- Many users don't enable encrypted backups (still using unencrypted by default)
- 64-digit key is impractical to memorize
- Confusion about what's protected vs what Meta can see

**Sources:**
- [WhatsApp E2EE Backup FAQ](https://faq.whatsapp.com/490592613091019)
- [WhatsApp Engineering Blog](https://engineering.fb.com/2021/09/10/security/whatsapp-e2ee-backups/)

---

### 3. ProtonMail

**Product:** End-to-end encrypted email

#### Recovery Mechanisms

| Mechanism | Description |
|-----------|-------------|
| **Recovery Phrase** | 12-word mnemonic (BIP39-style) |
| **Recovery File** | Downloadable encrypted file |
| **Device-based Recovery** | Encrypted keychain stored in browser |
| **Previous Password** | Can reactivate old keys if remembered |

#### Technical Architecture

- Zero-access encryption: Proton cannot decrypt user data
- Keys derived from password using Argon2
- Recovery phrase/file allows decrypting backup of encryption keys
- Device recovery stores keychain backup encrypted in browser storage

#### What Happens If User Loses Everything

| Scenario | Outcome |
|----------|---------|
| Forgot password, has recovery phrase | Full recovery |
| Forgot password, has recovery file | Full recovery |
| Has trusted device with device recovery enabled | Full recovery on that device |
| Lost password AND all recovery methods | **Permanent loss of existing emails** |

After password reset without recovery: Account access restored, but all previous emails remain encrypted and inaccessible forever.

#### What Proton CAN vs CANNOT Do

| CAN | CANNOT |
|-----|--------|
| Reset account password | Recover emails without recovery phrase/file |
| Provide new encryption keys | Access any user email content |
| Enable device-based recovery | Bypass the encryption architecture |

#### User Complaints

- Users expect traditional password reset and lose data
- Recovery phrase must be set up proactively
- Some recovery methods only work once (need to regenerate)

**Sources:**
- [Proton Recovery Methods](https://proton.me/support/set-account-recovery-methods)
- [Proton Data Recovery](https://proton.me/support/recover-encrypted-messages-files)

---

### 4. 1Password

**Product:** Password manager

#### Recovery Mechanisms

| Mechanism | Description |
|-----------|-------------|
| **Emergency Kit** | PDF containing Secret Key + space for master password |
| **Recovery Code** | One-time use code for account recovery |
| **Family Organizer / Team Admin** | Can recover member accounts |
| **Biometric unlock** | Touch ID/Face ID may allow temporary access |

#### Technical Architecture

- Two-factor key derivation: Master Password + Secret Key
- Secret Key is 128-bit random value generated at signup
- Neither component alone can decrypt vault
- Family/team recovery works via encrypted key escrow to organizers

#### What Happens If User Loses Everything

| Scenario | Outcome |
|----------|---------|
| Forgot password, has Emergency Kit | Can recover |
| Forgot password, has recovery code | Can reset password |
| Family/team member, admin available | Admin can initiate recovery |
| Lost password AND Secret Key AND no admin | **Permanent loss** |

#### What 1Password CAN vs CANNOT Do

| CAN | CANNOT |
|-----|--------|
| Facilitate admin-initiated recovery | Recover individual vaults directly |
| Store encrypted vault data | Decrypt without both key components |
| Provide account recovery flow | Bypass Secret Key requirement |

#### User Complaints

- Emergency Kit is paper-based; easy to lose or not create
- Secret Key adds security but also lockout risk
- Individual users (not in family/team) have fewer recovery options

**Sources:**
- [1Password Forgot Password](https://support.1password.com/forgot-account-password/)

---

### 5. Bitwarden

**Product:** Open-source password manager

#### Recovery Mechanisms

| Mechanism | Description |
|-----------|-------------|
| **Emergency Access** | Trusted contacts can request access after waiting period |
| **Login with Device** | Approve login from existing logged-in device |
| **Account Recovery (Enterprise)** | Admins can reset master passwords |

#### What Happens If User Loses Everything

| Scenario | Outcome |
|----------|---------|
| Forgot password, has emergency contact configured | Contact can gain access after waiting period |
| Forgot password, has another logged-in device | Can approve via that device |
| Lost password AND no recovery options | **Permanent loss** - Bitwarden cannot help |

#### What Bitwarden CAN vs CANNOT Do

| CAN | CANNOT |
|-----|--------|
| Facilitate emergency access | Recover master password |
| Provide enterprise admin recovery | Access individual vaults directly |
| Support "Login with Device" | Bypass encryption |

#### User Complaints

- Emergency Access requires proactive setup
- No recovery for users who didn't configure emergency contacts
- Free tier has limited recovery options

**Sources:**
- [Bitwarden Forgot Master Password](https://bitwarden.com/help/forgot-master-password/)

---

### 6. LastPass

**Product:** Password manager

#### Recovery Mechanisms

| Mechanism | Description |
|-----------|-------------|
| **Password Hint** | User-created hint sent to email |
| **Recovery One-Time Password** | Locally stored on previously used computers |
| **SMS Recovery** | Phone number verification (if configured) |
| **Account Recovery** | Master password reset with verified identity |

#### What Happens If User Loses Everything

| Scenario | Outcome |
|----------|---------|
| Forgot password, hint helps | Can recover |
| Has access to previously-used computer | Recovery OTP may work |
| Set up SMS recovery | May be able to reset |
| None of above | **Permanent loss** |

#### Known Issues

- 2022 breach exposed encrypted vaults; users with weak master passwords at risk
- Recovery mechanisms were more permissive but at security cost
- Company cannot decrypt vaults directly

**Sources:**
- [LastPass Recovery](https://support.lastpass.com/help/recover-your-lost-master-password-lp020010)

---

### 7. Argent Wallet (Crypto)

**Product:** Ethereum smart contract wallet with social recovery

#### Recovery Mechanisms

| Mechanism | Description |
|-----------|-------------|
| **Guardians** | Trusted people, devices, or hardware wallets |
| **Social Recovery** | Majority of guardians can recover wallet |
| **No seed phrase required** | Recovery via guardian consensus |

#### Technical Architecture (Vitalik Buterin's recommended approach)

- Wallet is a smart contract on Ethereum
- "Owner" key stored on phone; Guardians can replace owner
- Recovery requires 50%+ of guardians to approve
- 36-hour delay to add guardians (security)
- 48-hour recovery window (allows cancellation if fraudulent)

#### Guardian Best Practices (per Vitalik Buterin)

1. Guardians should not know each other
2. Guardians should be geographically distributed
3. Include mix of personal contacts and institutional guardians
4. Test guardians regularly (2x/year)
5. Guardians should ask security questions before approving

#### What Happens If User Loses Everything

| Scenario | Outcome |
|----------|---------|
| Lost phone, can contact majority of guardians | Full recovery (48hr process) |
| Can't reach enough guardians | **Permanent loss** |
| No guardians configured | **Permanent loss** |

#### Cost Considerations

- Recovery requires on-chain transaction (gas fees)
- During high congestion, fees exceeded $100+
- May be economically prohibitive for small balances

#### What Argent CAN vs CANNOT Do

| CAN | CANNOT |
|-----|--------|
| Facilitate guardian-based recovery | Recover without guardian approval |
| Provide smart contract infrastructure | Access user funds directly |
| Set security delays | Override the 48-hour window |

**Sources:**
- [Argent Guardian Recovery Guide](https://support.argent.xyz/hc/en-us/articles/360007338877-How-to-recover-my-wallet-with-guardians-onchain-complete-guide)
- [Vitalik's Social Recovery Post](https://vitalik.ca/general/2021/01/11/recovery.html)

---

### 8. MetaMask / Coinbase Wallet (Crypto)

**Product:** Standard crypto wallets (non-custodial)

#### Recovery Mechanisms

| Mechanism | Description |
|-----------|-------------|
| **Seed Phrase (SRP)** | 12 or 24 word mnemonic |
| **Private Key Export** | Can export individual account keys |
| **Vault Decryptor (MetaMask)** | Tool to recover from browser storage if password known |

#### What Happens If User Loses Everything

| Scenario | Outcome |
|----------|---------|
| Has seed phrase | Full recovery in any compatible wallet |
| Lost seed phrase but has private key | Can recover that specific account |
| Lost both | **Permanent loss** |

#### Scale of the Problem

- **$150-250 billion** in Bitcoin alone estimated permanently lost
- Up to 3.8 million BTC (19% of supply) may be gone forever
- Chainalysis estimates $140B in Bitcoin inaccessible due to lost keys
- In 2024, $9.3B lost to crypto fraud; many victims lose more trying "recovery services"

#### What These Wallets CAN vs CANNOT Do

| CAN | CANNOT |
|-----|--------|
| Generate and display seed phrase | Recover lost seed phrases |
| Allow import from seed | Access user funds |
| Provide vault recovery tools | Bypass seed phrase requirement |

**Sources:**
- [MetaMask Secret Recovery Phrase Guide](https://support.metamask.io/start/user-guide-secret-recovery-phrase-password-and-private-keys)
- [Coinbase Wallet Recovery](https://help.coinbase.com/en/wallet/managing-account/wallet-recovery-phrase)

---

### 9. Apple iMessage / iCloud Keychain

**Product:** Apple's messaging and password/key sync

#### Recovery Mechanisms

| Mechanism | Description |
|-----------|-------------|
| **iCloud Keychain Sync** | Keys sync across Apple devices |
| **iCloud Keychain Escrow** | Apple-held backup with strict conditions |
| **Account Recovery Contact** | Trusted person can help regain access |
| **Recovery Key** | 28-character key for account recovery |
| **Device Passcode** | Can recover with device passcode |

#### Technical Architecture

- Standard iCloud: Apple holds keys (can comply with subpoenas)
- **Advanced Data Protection (ADP):** E2E encryption; Apple cannot access
- Recovery contacts: Neither Apple nor contact alone has full key

#### Recovery Contact Mechanism

1. User adds up to 5 recovery contacts
2. A recovery key is split: part stored with Apple, part with contact
3. Neither party can recover alone
4. Contact provides 6-digit code during recovery
5. Apple's servers don't know who the contacts are (privacy)

#### What Happens If User Loses Everything

| Scenario | Outcome |
|----------|---------|
| Has another Apple device | Sync recovers keychain |
| Has recovery contact | Can recover with their help |
| Has recovery key | Can recover |
| Lost all devices + contact + key (ADP enabled) | **Permanent loss** |

#### What Apple CAN vs CANNOT Do

**Standard Protection:**
| CAN | CANNOT |
|-----|--------|
| Decrypt most iCloud data | N/A - they have keys |
| Comply with legal requests | Refuse valid legal process |

**Advanced Data Protection:**
| CAN | CANNOT |
|-----|--------|
| Store encrypted data | Decrypt user content |
| Facilitate recovery contact flow | Recover without user's keys/contacts |

**Sources:**
- [Apple iCloud Data Security](https://support.apple.com/en-us/102651)
- [Account Recovery Contact](https://support.apple.com/en-us/102641)

---

### 10. Telegram (Secret Chats)

**Product:** Messaging app with optional E2E encryption

#### Recovery Mechanisms

**For Secret Chats: None by design**

| Feature | Description |
|---------|-------------|
| **Device-specific** | Keys exist only on the two devices in the chat |
| **No cloud backup** | Secret chats never touch Telegram servers |
| **No transfer** | Cannot move to new device |
| **Perfect forward secrecy** | Keys rotate; old keys destroyed |

#### What Happens If User Loses Device

| Scenario | Outcome |
|----------|---------|
| Lost device | **Secret chat history permanently lost** |
| New device | Must start new secret chats |

#### What Telegram CAN vs CANNOT Do

| CAN | CANNOT |
|-----|--------|
| Sync regular (cloud) chats | Recover secret chat history |
| Provide new device linking | Transfer secret chat keys |
| N/A | Access secret chat content |

**Design Philosophy:** Telegram explicitly chose no recovery for secret chats as a security feature. The inability to recover is the point.

**Sources:**
- [Telegram E2E Encryption FAQ](https://core.telegram.org/api/end-to-end)

---

### 11. Keybase

**Product:** Encrypted messaging and file sharing (now owned by Zoom)

#### Recovery Mechanisms

| Mechanism | Description |
|-----------|-------------|
| **Device-based keys** | Each device gets unique key pair |
| **Paper keys** | Offline backup keys (first 2 words = label) |
| **Device provisioning** | Existing device can provision new ones |

#### Technical Architecture

- No single master key moved between devices
- New devices provisioned by existing devices
- Paper keys are full NaCl key pairs
- Encrypted data keyed to specific devices, not a master key

#### What Happens If User Loses Everything

| Scenario | Outcome |
|----------|---------|
| Has another logged-in device | Can provision new device |
| Has paper key | Can recover account |
| Lost all devices AND paper key | **Permanent loss** of encrypted data |

#### What Keybase CAN vs CANNOT Do

| CAN | CANNOT |
|-----|--------|
| Facilitate device provisioning | Recover without device or paper key |
| Store public identity proofs | Access encrypted content |
| Provide paper key generation | Bypass device-based architecture |

**Key Insight:** Keybase explicitly states that throwing away all devices means losing private data. This is by design.

**Sources:**
- [Keybase New Key Model](https://keybase.io/blog/keybase-new-key-model)

---

### 12. Standard Notes

**Product:** E2E encrypted notes

#### Recovery Mechanisms

| Mechanism | Description |
|-----------|-------------|
| **Account password** | Primary access method |
| **Encrypted backup export** | Download encrypted backup file |
| **Decrypted backup export** | Download plaintext (user's choice) |
| **Key recovery wizard** | Prompts for old passwords if key mismatch |
| **Email backups (paid)** | Daily encrypted backup via email |

#### Technical Architecture

- XChaCha20-Poly1305 encryption
- Keys derived from password via Argon2
- Client generates keys; server never sees them
- Offline decryption tool available

#### What Happens If User Loses Everything

| Scenario | Outcome |
|----------|---------|
| Forgot password, has encrypted backup + old password | Can decrypt with old password |
| Forgot password, no backup | **Must delete account, lose all data** |

#### What Standard Notes CAN vs CANNOT Do

| CAN | CANNOT |
|-----|--------|
| Provide key recovery wizard for old passwords | Reset password and keep data |
| Offer backup/export options | Access user notes |
| Store encrypted data | Decrypt without user's password |

**Sources:**
- [Standard Notes Encryption](https://standardnotes.com/help/security/encryption)
- [Standard Notes Forgot Password](https://standardnotes.com/help/6/i-ve-forgotten-my-password-what-should-i-do)

---

## Summary Comparison Table

| App | Recovery Options | Social Recovery | Lose All = Data Loss | Provider Can Help |
|-----|------------------|-----------------|----------------------|-------------------|
| **Signal** | PIN (SVR3), 64-char key, device transfer | No | Yes | No |
| **WhatsApp** | Password, 64-digit key, passkey | No | Yes | No |
| **ProtonMail** | 12-word phrase, recovery file, device | No | Yes | No |
| **1Password** | Emergency Kit, recovery code, admin | Yes (admin) | Yes (solo users) | Limited |
| **Bitwarden** | Emergency access, device approval | Yes | Yes | No |
| **LastPass** | Hint, OTP, SMS | No | Yes | No |
| **Argent** | Guardian consensus | **Yes (primary)** | If no guardians | No |
| **MetaMask** | Seed phrase only | No | Yes | No |
| **Apple (ADP)** | Recovery contact, recovery key | **Yes** | Yes | No |
| **Telegram** | None (secret chats) | No | Yes | No |
| **Keybase** | Paper key, device provisioning | No | Yes | No |
| **Standard Notes** | Old password, backup files | No | Yes | No |

---

## Academic Research & Best Practices

### Key Research Papers

#### 1. "Secret Key Recovery in a Global-Scale End-to-End Encryption System" (USENIX OSDI 2024)

Signal's SVR3 paper demonstrates:
- Multi-cloud, multi-enclave architecture is deployable at scale
- $0.0025/user/year is economically viable
- 365ms recovery latency is acceptable for rare operations
- Heterogeneous trust distribution prevents single-vendor compromise

#### 2. "A Mixed-Methods Study on User Experiences and Challenges of Recovery Codes" (USENIX Security 2024)

Survey of 281 E2E encrypted email users found:
- 49.5% would use recovery code for password loss
- 14.2% would use password manager
- 9.6% hoped support could help (incorrect assumption)
- 4.3% expected "forgot password" link to work (incorrect)

**Storage strategies identified:**
1. Password manager (most common)
2. Written on paper
3. Separate digital file
4. Screenshot (risky if synced to cloud being recovered)
5. Memory (rarely successful)
6. USB/external drive

**Key finding:** Users appreciated security of recovery codes but found usability lacking.

#### 3. "Risks of Key Recovery, Key Escrow, and Trusted Third-Party Encryption" (1997, still relevant)

Classic paper arguing:
- Key recovery adds significant complexity
- More complexity = more attack surface
- Third-party escrow creates attractive targets
- No system design has successfully balanced all tradeoffs

### Industry Best Practices (Distilled)

| Practice | Rationale |
|----------|-----------|
| **Offer multiple recovery paths** | Different users prefer different methods |
| **Make recovery setup mandatory** | Optional setup leads to lockouts |
| **Test recovery proactively** | Users don't know if it works until crisis |
| **Be honest about limitations** | Don't let users assume you can help |
| **Avoid single points of failure** | Seed phrase alone = SPOF |
| **Consider social recovery** | Trusted humans as backup (Vitalik's recommendation) |
| **Rate-limit recovery attempts** | Prevent brute force |
| **Use hardware security** | HSMs/enclaves for key protection |

---

## Failure Rates & User Complaints (Aggregated)

### Password Forgetfulness Statistics

- 76% of users have been locked out due to forgotten password
- 47% forget a password at least a few times per month
- 15% forget passwords at least once per week
- ~1/3 of IT help desk tickets are password-related

### Password Manager Lockout

- Only 15% of users use password managers
- 34% don't trust password managers with security
- If master password lost and no recovery: 100% data loss

### Crypto Losses Due to Lost Keys

- $150-250 billion in Bitcoin permanently lost
- 3.8 million BTC (19% of supply) possibly gone forever
- ~2.5% of lost coins may be recoverable (about $11B)

### Common User Misconceptions

1. "Support can help me recover" - Usually false for E2E services
2. "Forgot password link will work" - Often resets account, not recovers data
3. "It's backed up somewhere" - E2E backups still need keys
4. "I'll remember my password" - Statistically unlikely over time

---

## Shamir's Secret Sharing: Why It's Not a Silver Bullet

Shamir's Secret Sharing (SSS) is often proposed for key recovery but has significant problems:

### Technical Issues

| Problem | Description |
|---------|-------------|
| **Single point of failure at split/combine** | Secret must be assembled in one place |
| **No standardization** | Different implementations may be incompatible |
| **No share verification** | Can't verify share validity without reconstruction |
| **Dealer can cheat** | Could distribute invalid shares |
| **Asynchronous revelation attacks** | Last revealer has advantage |

### Practical Issues

| Problem | Description |
|---------|-------------|
| **Complexity** | Adds attack surface |
| **Human factors** | People lose shares, forget who has them |
| **Collusion risk** | Threshold of shareholders could conspire |
| **No accountability** | Hard to detect misbehavior |

### Better Alternative: Multisig

For most use cases, multisig is preferred over SSS because:
- No single point of reconstruction
- Geographically distributed signing
- Transparent accountability
- Better tooling support

---

## Recommendations for Witness

Based on this research, here are options to consider for Witness's recovery system:

### Option 1: Signal-Style (SVR3)

**Pros:**
- Proven at scale (500M+ users)
- User controls PIN
- Zero-knowledge from provider

**Cons:**
- Complex infrastructure
- Higher implementation cost
- Still fails if PIN forgotten AND no backup

### Option 2: Social Recovery (Argent-Style)

**Pros:**
- Aligns with Witness's trusted contacts model
- No single point of failure
- Humans as backup, not just bits

**Cons:**
- Requires contacts to be available during crisis
- May not have enough contacts when needed most
- Coordination overhead

### Option 3: Recovery Phrase + Device Recovery (Proton-Style)

**Pros:**
- Simpler implementation
- Multiple recovery paths
- Device recovery works automatically

**Cons:**
- 12-word phrases are annoying to store
- Device recovery fails if all devices lost

### Option 4: Hybrid (Recommended)

Combine approaches:
1. **Primary:** Device-to-device key sync (like Keybase)
2. **Secondary:** Trusted contact recovery (like Apple Recovery Contact)
3. **Tertiary:** 64-character recovery key (like Signal) or 12-word phrase
4. **Emergency:** Rate-limited PIN recovery via HSM (like SVR3)

**Key principles:**
- Make setup mandatory, not optional
- Test recovery annually
- Be explicit about what we cannot do
- Consider "dead man's switch" for trusted contact access

### What Witness Should NOT Do

1. **Don't offer false hope:** If user loses everything, be clear data is gone
2. **Don't centralize keys:** Never hold keys that could be subpoenaed
3. **Don't rely on single mechanism:** Multiple paths reduces total lockout
4. **Don't skip user education:** Users must understand the tradeoffs

---

## Open Questions for Witness Team

1. **What's our lockout tolerance?** Is 1% lockout rate acceptable? 0.1%?
2. **Trusted contacts required?** Should we mandate at least N contacts?
3. **Recovery testing?** Should app periodically verify recovery works?
4. **Degraded access?** Can contacts get metadata access even if content unrecoverable?
5. **Legal considerations:** What recovery mechanisms might create legal exposure?

---

## Sources

### Signal
- [Signal Secure Backups](https://support.signal.org/hc/en-us/articles/9708267671322-Signal-Secure-Backups)
- [SVR3 USENIX Paper](https://www.usenix.org/conference/osdi24/presentation/connell)
- [Signal Blog - Secure Backups](https://signal.org/blog/introducing-secure-backups/)

### WhatsApp
- [WhatsApp E2EE Backup FAQ](https://faq.whatsapp.com/490592613091019)
- [WhatsApp Engineering - E2EE Backups](https://engineering.fb.com/2021/09/10/security/whatsapp-e2ee-backups/)
- [Security Analysis Paper](https://eprint.iacr.org/2023/843.pdf)

### ProtonMail
- [Proton Recovery Methods](https://proton.me/support/set-account-recovery-methods)
- [Proton Data Recovery](https://proton.me/support/recover-encrypted-messages-files)

### Password Managers
- [1Password Forgot Password](https://support.1password.com/forgot-account-password/)
- [Bitwarden Forgot Master Password](https://bitwarden.com/help/forgot-master-password/)
- [LastPass Recovery](https://support.lastpass.com/help/recover-your-lost-master-password-lp020010)

### Crypto Wallets
- [Argent Guardian Recovery](https://support.argent.xyz/hc/en-us/articles/360007338877-How-to-recover-my-wallet-with-guardians-onchain-complete-guide)
- [MetaMask SRP Guide](https://support.metamask.io/start/user-guide-secret-recovery-phrase-password-and-private-keys)
- [Vitalik on Social Recovery](https://vitalik.ca/general/2021/01/11/recovery.html)

### Apple
- [iCloud Data Security](https://support.apple.com/en-us/102651)
- [Account Recovery Contact](https://support.apple.com/en-us/102641)
- [Advanced Data Protection](https://support.apple.com/guide/security/advanced-data-protection-for-icloud-sec973254c5f/web)

### Other Apps
- [Telegram E2E FAQ](https://core.telegram.org/api/end-to-end)
- [Keybase Key Model](https://keybase.io/blog/keybase-new-key-model)
- [Standard Notes Encryption](https://standardnotes.com/help/security/encryption)

### Academic Research
- [USENIX Security 2024 - Recovery Codes Study](https://www.usenix.org/conference/usenixsecurity24/presentation/h%C3%B6ltervennhoff)
- [SVR3 Paper - IACR ePrint](https://eprint.iacr.org/2024/887)
- [Shamir's Secret Sharing Shortcomings - Casa](https://blog.casa.io/shamirs-secret-sharing-security-shortcomings/)
- [Key Escrow Risks - Schneier](https://www.schneier.com/academic/archives/1997/04/the_risks_of_key_rec.html)

---

*Document compiled: February 2026*
*For internal Witness product planning*
