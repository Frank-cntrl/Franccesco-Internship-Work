# U.S. Legal Constraints Audit — Witness Architecture

**Date:** 2026-02-07
**Scope:** U.S. federal and state laws constraining what an encrypted video evidence service MUST do, CAN be compelled to do, and CANNOT be forced to do
**Purpose:** Inform architectural decisions D5, D8, D12, D15, D18, and others
**Disclaimer:** This is research, not legal advice. An attorney must review before any architectural decisions are finalized.

---

## Steps Taken

1. Searched: Stored Communications Act (18 USC 2701-2712) — encrypted service provider obligations, subpoena vs. warrant vs. court order requirements
2. Searched: All Writs Act — Apple v. FBI San Bernardino, compelled backdoor creation precedent
3. Searched: Pen Register Act (18 USC 3121-3127) — compelled metadata logging obligations for encrypted services
4. Searched: CALEA — applicability to encrypted app service providers (not telecom carriers)
5. Searched: Signal grand jury subpoena responses — what data was produced, legal basis
6. Searched: Lavabit — compelled SSL key disclosure, shutdown, Fourth Circuit appeal
7. Searched: EARN IT Act — current status (2024-2025), implications for E2E encryption
8. Searched: CLOUD Act — cross-border data access for U.S. companies, encryption neutrality
9. Searched: UK Investigatory Powers Act — extraterritorial reach, Apple Technical Capability Notice
10. Searched: ProtonMail — IP logging court order, Swiss legal framework, implications for U.S.
11. Searched: CCPA/CPRA — deletion rights, data minimization requirements, technical obligations
12. Searched: 18 USC 2258A — CSAM mandatory reporting, "actual knowledge" standard, REPORT Act 2024
13. Searched: Carpenter v. United States — cell site location data, Fourth Amendment, warrant requirement
14. Searched: State privacy laws — Virginia CDPA, Colorado CPA, Connecticut CTDPA, number of states with laws (20 as of 2026)
15. Searched: FTC Section 5 enforcement — deceptive privacy promises, reasonable security, encrypted services
16. Searched: COPPA — updated 2025 rule, age verification, data retention for children
17. Searched: Data breach notification — federal and state timelines, encrypted data safe harbor exemptions
18. Searched: Riley v. California — phone search warrant requirement, digital privacy
19. Searched: Compelled decryption state laws — Fifth Amendment, foregone conclusion doctrine
20. Searched: "Can't produce what we don't have" defense — technical impossibility for encrypted services
21. Searched: REPORT Act 2024 — expanded CSAM reporting obligations, preservation requirements
22. Searched: Signal approach to CSAM — no scanning, E2E encryption precludes server-side detection
23. Searched: Apple abandoned CSAM scanning — NeuralHash, client-side scanning cancelled
24. Searched: Gag orders and National Security Letters — notification prohibition, service provider obligations
25. Searched: Warrant canary legality — uncertain legal status, EFF guidance
26. Searched: U.S. data retention requirements — no federal mandatory retention law
27. Searched: Apple legal process guidelines — what data is available encrypted vs. non-encrypted
28. Searched: 18 USC 2703(f) — preservation requests, 90-day retention obligation
29. Searched: Breach notification encryption safe harbor — "renders data unusable" exemptions
30. Searched: SCA ECS vs. RCS classification — implications for encrypted video storage app
31. Searched: Cloudflare Workers data residency — law enforcement requests, infrastructure provider obligations
32. Read: `docs/archive/SECURITY.md` — architecture claims about data access and legal responses (archived)
33. Read: `docs/process/CURRENT-STATE.md` — active decisions D1-D19 context

---

## Legal Constraints Summary Table

| Law/Regulation | What It Compels | What It Prohibits | Architectural Implication |
|---|---|---|---|
| **Stored Communications Act (18 USC 2701-2712)** | Produce stored communications and metadata in response to valid legal process (warrant for content, subpoena for subscriber info) | Voluntary disclosure of stored communications to non-governmental entities (with exceptions) | MUST have capability to respond to subpoenas for account metadata. MUST produce encrypted blobs if warranted. CANNOT produce what we don't have. |
| **SCA 2703(f) Preservation** | Preserve records for 90 days (renewable) upon law enforcement request | Nothing specific | MUST build preservation hold capability — ability to freeze deletion of specific accounts on request |
| **Pen Register Act (18 USC 3121-3127)** | Can be ordered to install prospective metadata logging (IP addresses, access times) for specific users | Using pen registers without court order | Architecture SHOULD minimize metadata stored by default. MUST be technically capable of enabling per-user prospective logging if ordered. |
| **CALEA** | Telecom carriers must build wiretap capability | Does NOT apply to information services / apps (as of 2026) | Currently does NOT apply to Witness. No obligation to build wiretap capability. |
| **All Writs Act** | Courts MAY try to compel technical assistance (unsettled law) | Nothing explicit — but Apple case showed limits | Design for "can't comply" rather than "won't comply." True E2E encryption is the defense. |
| **CLOUD Act** | U.S. legal process applies to data held by U.S. companies regardless of storage location | Does not create new decryption obligations | Cloudflare's global infrastructure does not shield data from U.S. legal process. |
| **CCPA/CPRA (California)** | Right to delete, right to access, right to know, data minimization | Collecting more data than reasonably necessary | MUST build account deletion capability. MUST respond to access requests within 45 days. MUST minimize data collection. |
| **State Privacy Laws (20 states)** | Right to delete, right to access, opt-out rights | Varies by state | MUST build deletion and access request handling. Rights are broadly consistent across states. |
| **COPPA** | Parental consent for children under 13, data minimization | Collecting children's data without verifiable parental consent | Either implement age gate or document that service is not directed at children under 13. |
| **18 USC 2258A + REPORT Act 2024** | Report CSAM to NCMEC upon "actual knowledge" (now "awareness of apparent violation"). Preserve related data for 1 year. | Nothing forces proactive scanning | Do NOT build client-side scanning. Report if actual knowledge obtained through other means. Build NCMEC reporting capability. |
| **FTC Act Section 5** | Privacy promises must be kept. "Reasonable security" measures required. | Deceptive practices, including claiming encryption and failing to deliver. Weakening encryption for foreign governments may violate Section 5. | SECURITY.md claims MUST match actual architecture. Don't promise more privacy than delivered. |
| **Breach Notification (all 50 states)** | Notify affected individuals within 30-60 days of breach discovery (varies). Notify state AG in some states. | Nothing specific | MUST build breach detection and notification capability. Encryption safe harbor: if breached data is encrypted, notification may not be required. |
| **NSL / Gag Orders** | May prohibit disclosure of legal process to users | Disclosing that an NSL was received | Consider warrant canary (legally uncertain). Cannot notify users of NSL/gag order requests. |

---

## 1. Subpoena and Court Order Compliance

### SCA Classification: ECS vs. RCS

Witness likely qualifies as BOTH:
- **Electronic Communication Service (ECS):** The sharing functionality (sending encrypted video to trusted contacts) is a communication service
- **Remote Computing Service (RCS):** The encrypted cloud storage of video is a storage/processing service

This dual classification matters because different legal standards apply:

| Legal Process | What It Gets | Standard Required |
|---|---|---|
| **Subpoena** (administrative or grand jury) | Basic subscriber info: name, email, address, payment info, account dates, IP address (if stored) | Relevance to investigation (lowest bar) |
| **2703(d) Court Order** | Non-content records: session times, durations, metadata, connection logs. Also content older than 180 days (with notice to subscriber). | "Specific and articulable facts" — higher than subpoena, lower than probable cause |
| **Search Warrant** | Everything, including content of communications stored 180 days or less | Probable cause (highest bar) |

### What "In the Provider's Possession" Means for E2E Encrypted Data

Under the SCA, providers must produce what is "in their possession, custody, or control." For E2E encrypted services:

- **Encrypted blobs ARE in our possession.** We must produce them if properly compelled.
- **Decryption keys are NOT in our possession.** We cannot be compelled to produce what we do not have.
- **Metadata IS in our possession.** Upload timestamps, blob sizes, account info, sharing records — all producible.

**Critical precedent: Signal's response.** When Signal received grand jury subpoenas requesting names, addresses, contacts, groups, calls, and correspondence, they could only produce:
1. Unix timestamp of account creation
2. Date of last connection

This was accepted because Signal genuinely did not have the requested data. The subpoena was satisfied with a certification that no additional responsive data existed.

### What Metadata Must Be Produced Even If Content Is Encrypted

Based on the SCA and case law, the following metadata is producible via subpoena (lowest bar):

| Currently Stored (per SECURITY.md) | Producible? | Legal Process Required |
|---|---|---|
| Email address | Yes | Subpoena |
| Account creation date | Yes | Subpoena |
| Subscription tier | Yes | Subpoena |
| Payment info (via Stripe) | Yes (or subpoena Stripe directly) | Subpoena |
| Total storage used | Yes | Subpoena |
| Device public keys | Yes | Subpoena |
| Device attestation certificates | Yes | Subpoena |
| Encrypted blob sizes | Yes | Subpoena |
| Upload timestamps | Yes | Subpoena |
| Chunk sequence numbers | Yes | Subpoena |
| Sharing relationships (library_id) | Yes, but opaque | Court order |
| API request timestamps (30 days) | Yes | Court order |
| Encrypted video blobs | Yes (but useless without keys) | Warrant |

### Can We Be Compelled to Produce Data We Don't Store?

**No.** This is the foundational defense. A provider cannot be compelled to create or reconstruct data it does not possess. The law requires production of existing records, not creation of new ones.

However, 2703(f) preservation requests can require us to FREEZE data we currently have before it would normally be deleted (e.g., logs within their retention window).

### 2703(f) Preservation Requests

**This is architecturally critical.** Upon receiving a valid preservation request:
- We MUST preserve all records for the identified account for 90 days
- This is renewable for an additional 90 days
- This includes data that would otherwise be deleted (e.g., 30-day logs)
- We MUST NOT delete the preserved data during this period

**Architectural implication for D18 (Data Lifecycle):** The system MUST support per-account preservation holds that override normal retention/deletion policies.

---

## 2. Compelled Decryption / Technical Capability Notices

### All Writs Act — Apple v. FBI (San Bernardino, 2016)

**What happened:** FBI obtained a court order under the All Writs Act compelling Apple to create new software (a modified firmware) that would disable brute-force protections on an iPhone 5C used by a mass shooter. Apple argued: (1) the burden was unreasonable, (2) it would create a backdoor usable against all iPhones, (3) it violated the First and Fifth Amendments.

**Outcome:** Case was mooted when FBI found a third party to unlock the device. The core legal question — whether the All Writs Act can compel a technology company to build a backdoor — remains UNRESOLVED.

**Lesson for Witness:** The lack of resolution means this remains a live threat. However, Apple's strongest argument was that compliance would impose an "unreasonable burden" by creating a tool that compromises all users. Our defense is stronger: we literally cannot decrypt content because we never had the keys. Apple HAD the capability (they wrote the firmware); we do not and would have to fundamentally rebuild our architecture.

### Lavabit (2013)

**What happened:** FBI obtained orders compelling Lavabit to hand over its SSL private keys to enable surveillance of a target (later confirmed to be Edward Snowden). Ladar Levison offered to build custom logging for just the target. The court rejected this offer and demanded the SSL keys for all 400,000 users.

**Outcome:** Levison provided the keys in 4-point font on paper, was fined $5,000/day, then shut down the service entirely rather than comply. Fourth Circuit rejected Lavabit's appeal on procedural grounds (arguments waived below), so the substantive question was never decided.

**Lesson for Witness:** This is the nightmare scenario. Lavabit had a centralized SSL key that, if disclosed, compromised ALL users. Our architecture avoids this because:
1. There is no single key that decrypts all content
2. Per-user keys are generated in hardware Keystores and never leave the device
3. Even a compromised server cannot decrypt historical content

**BUT:** If we hold ANY server-side keys (e.g., the key that encrypts emails, session keys, etc.), those could be compelled. The Lavabit lesson is: minimize server-held secrets to the absolute minimum.

### CALEA — Does It Apply?

**No, as of 2026.** CALEA applies to:
- Telecommunications carriers (phone companies)
- Facilities-based broadband Internet access providers
- Interconnected VoIP providers

CALEA explicitly DOES NOT apply to "information services" — which includes apps, websites, and cloud services. The FBI has periodically pushed to expand CALEA to cover messaging apps, but these efforts have repeatedly failed.

**Critical CALEA provision:** "A telecommunications carrier shall not be responsible for decrypting, or ensuring the government's ability to decrypt, any communication encrypted by a subscriber or customer, unless the encryption was provided by the carrier and the carrier possesses the information necessary to decrypt the communication."

**Lesson for Witness:** Even if CALEA were expanded to cover us, the encryption exemption would likely protect us — our encryption is provided by the user's device, and we do not possess decryption keys.

### EARN IT Act

**Status (2026):** The EARN IT Act of 2023 (S.1207 / H.R.2732) was not enacted. It was not reintroduced in the 119th Congress (2025-2026). However, similar proposals recur regularly.

**What it would do if passed:** Remove Section 230 liability protection for providers that use E2E encryption, effectively treating the offering of encrypted services as evidence of complicity in child exploitation. This would force providers to either weaken encryption or accept unlimited civil liability.

**Lesson for Witness:** Not currently law, but represents ongoing legislative risk. Monitor reintroduction.

### State-Level Compelled Decryption

State and federal courts are deeply split on whether compelling an individual to provide a password or decrypt a device violates the Fifth Amendment privilege against self-incrimination. Key points:

- **11th Circuit (In re Grand Jury Subpoena Duces Tecum, 2012):** The act of decrypting data is testimonial and protected by the Fifth Amendment
- **Foregone conclusion doctrine:** Government can compel decryption IF it can prove it already knows the data exists — but courts disagree on the standard
- **Biometric locks:** Some courts find compelling fingerprint/face unlock is NOT testimonial (unlike passwords)

**Lesson for Witness:** These cases concern compelling the USER, not the service provider. They reinforce that the government's remedy for accessing encrypted data is to compel the USER or seize the DEVICE — not to compel the service provider to build a backdoor.

### UK Investigatory Powers Act (IPA)

**What happened (2025):** The UK Home Office issued a Technical Capability Notice (TCN) to Apple under IPA s.253, demanding Apple build a backdoor into iCloud Advanced Data Protection. The TCN purported to apply globally — not just to UK users.

**Apple's response:** Rather than build a backdoor, Apple withdrew Advanced Data Protection from the UK entirely.

**FTC response (2025):** FTC Chairman Ferguson warned technology companies that weakening encryption to comply with foreign government demands may violate Section 5 of the FTC Act as an unfair or deceptive practice.

**Lesson for Witness:** As a small U.S. company, a UK IPA order is unlikely to target us. However, if it did:
1. The FTC's position suggests compliance with foreign backdoor demands may create U.S. legal liability
2. Apple's strategy (withdraw service from that jurisdiction) is a viable response
3. We should not operate infrastructure in jurisdictions that claim the power to compel backdoors

### CLOUD Act

The CLOUD Act (2018) clarifies that U.S. legal process applies to data held by U.S. companies regardless of where the data is physically stored. Key points:

- Cloudflare storing data in non-U.S. regions does NOT shield it from U.S. warrants
- The CLOUD Act is "encryption neutral" — it does not create new decryption obligations
- Foreign governments can request data through bilateral agreements, but ONLY for "serious crimes" and NOT targeting U.S. persons

**Lesson for Witness:** Using Cloudflare's global infrastructure provides no legal shield against U.S. process. But the CLOUD Act does not change our encryption defense — if we can't decrypt it, we still can't decrypt it regardless of where it's stored.

---

## 3. Compelled Logging / Pen Register / Trap and Trace

### Pen Register Act (18 USC 3121-3127)

A pen register order can compel PROSPECTIVE (future) collection of:
- IP addresses connecting to the service
- Access times and durations
- Routing and signaling information (but NOT content)

**Legal standard:** Extremely low. Law enforcement need only certify that the information is "relevant to an ongoing criminal investigation." No probable cause required. No warrant required.

**Seventh Circuit (2021):** IP address pen register orders are constitutional even after Carpenter v. United States.

**ProtonMail precedent (2021):** ProtonMail, which advertised "we don't log IP addresses," was compelled by Swiss authorities to begin logging IP addresses for a specific user (a climate activist). ProtonMail complied because it had the technical capability to do so.

**Critical question:** Can we be compelled to BUILD logging capability we don't currently have?

The answer is nuanced:
- **Pen register orders compel installation and use** of monitoring devices — this implicitly requires having or building the capability
- **However**, the burden must be reasonable, and orders are targeted at SPECIFIC users, not blanket surveillance
- **ProtonMail's lesson:** If you CAN log, you CAN be compelled to log. If you architect a system that genuinely cannot log certain data, you have a stronger defense.

### Architectural Implications for D15 (Logging Policy)

This creates a direct tension:

| Consideration | Log More | Log Less |
|---|---|---|
| Debugging/operations | Needed | Harder |
| Pen register compliance | Already available | Must build if ordered |
| Privacy promise to users | Weaker | Stronger |
| Subpoena exposure | More producible data | Less producible data |
| Abuse prevention | Easier | Harder |

**Recommendation:** Design a system with MINIMAL default logging, but with the TECHNICAL CAPABILITY to enable per-user prospective logging if compelled by court order. This means:

1. Do NOT log IP addresses by default (privacy by design)
2. Do NOT log detailed access patterns by default
3. DO have the technical capability to enable per-user logging via a code path that is normally disabled
4. DO log what is needed for abuse prevention and operations, with short retention (e.g., 72 hours)
5. DO document this architecture so that a pen register order can be technically complied with for a specific target without enabling blanket surveillance

### Signal's Approach vs. ProtonMail's Approach

| | Signal | ProtonMail |
|---|---|---|
| Default IP logging | No | No |
| CAN log IPs if ordered | Architecturally minimized | Yes (and was ordered to) |
| What they produce | Account creation timestamp, last connection date | IP addresses, device info, timestamps (when ordered) |
| Architecture defense | Truly minimal metadata | Had capability, was forced to use it |

Signal's architecture is stronger because it genuinely stores less. ProtonMail's experience shows that "we choose not to log" is weaker than "we architecturally cannot log."

---

## 4. Privacy Obligations

### CCPA/CPRA (California)

Applies to businesses that: (a) have annual gross revenue > $25M, OR (b) buy/sell/share personal information of 100,000+ consumers, OR (c) derive 50%+ of annual revenue from selling/sharing personal information.

Even if Witness is below these thresholds initially, this is the standard to design for.

**Specific obligations:**

| Requirement | What It Means | Architectural Implication |
|---|---|---|
| Right to delete | Consumers can request deletion of ALL personal information | MUST build complete account deletion (all data, all backups, all associated records) |
| Right to know | Consumers can request what data we have about them | MUST be able to produce a data inventory per account |
| Right to correct | Consumers can request correction of inaccurate data | MUST support email/profile updates |
| Data minimization | Collection must be "reasonably necessary and proportionate" | MUST NOT collect data beyond what's needed for the service |
| Purpose limitation | Data can only be used for disclosed purposes | Privacy policy MUST accurately describe all data uses |
| Opt-out of sale/sharing | Consumers can opt out | Unlikely to apply (we don't sell/share data) but must have mechanism |
| Deletion timeline | 45 days to complete deletion after request, with possible 45-day extension | Deletion pipeline MUST be built and tested |

**CPRA enforcement (2024):** The California Privacy Protection Agency issued its first enforcement advisory focused specifically on data minimization, calling it a "foundational principle."

### State Privacy Laws (20 States as of 2026)

As of January 2026, 20 states have comprehensive consumer privacy laws in effect. Core rights are broadly consistent:
- Right to access
- Right to delete
- Right to correct
- Right to data portability
- Right to opt out of targeted advertising/sale

**Key variation:** Some states (Colorado, Virginia) require Data Protection Impact Assessments for high-risk processing. Processing data of activists/DV survivors who document police encounters is arguably "high-risk."

**Architectural implication:** Build to the strictest standard (CPRA) and you'll be compliant with most state laws.

### COPPA

COPPA applies to services "directed to children under 13" OR with "actual knowledge" of collecting data from children under 13.

**2025 Update:** FTC published major COPPA rule update (effective June 2025, compliance deadline April 2026):
- Expanded definition of "personal information" to include persistent identifiers, biometric data, geolocation
- Stricter data retention and deletion requirements
- Separated consent for third-party disclosures from primary function consent

**Witness implications:**
- Witness is NOT directed at children (it's a police accountability tool)
- However, minors DO record police encounters and could use the app
- **Recommendation:** Include age verification at registration (13+ requirement). If a minor is identified, do not collect their data without parental consent. Document that the service is not directed at children.

### Breach Notification

All 50 states plus DC have breach notification laws. Key parameters:

| Parameter | Range Across States |
|---|---|
| Notification deadline | 30-60 days from discovery (trending shorter) |
| AG notification | Required in many states |
| Content of notice | Varies; most require description of breach, data affected, remediation steps |
| Encryption safe harbor | Most states exempt breaches of encrypted data where the key was not compromised |

**Encryption safe harbor is critical for Witness.** Most state breach notification laws define "breach" as unauthorized access to UNENCRYPTED personal information, or encrypted data where the encryption key was also accessed. Since:
- Video content is E2E encrypted (key never on our servers)
- If we encrypt email addresses at rest with a server-held key, a breach of the encrypted email + the key would trigger notification
- Account metadata (creation dates, storage amounts) is generally not "personal information" triggering notification

**Architectural implication:** Encrypt ALL personal information at rest. If the encryption key is also compromised, notification is required. If only encrypted blobs are breached with no key access, safe harbor likely applies.

### FTC Section 5

The FTC enforces against "unfair or deceptive acts or practices." For encrypted services:

1. **Deception:** If SECURITY.md or privacy policy claims data is encrypted/inaccessible, and it actually IS accessible, that is deceptive. Every privacy claim must be architecturally true.

2. **Unfairness:** Failing to implement "reasonable security" is unfair. For an encrypted service, reasonable security includes: strong encryption, access controls, minimal data collection, secure key management.

3. **Data retention:** The FTC has brought standalone Section 5 claims for "unreasonable data retention." Keeping data longer than necessary is now itself potentially unfair.

4. **Foreign government compliance:** FTC Chairman Ferguson (2025) warned that weakening encryption to comply with foreign government demands may violate Section 5. This means: if the UK IPA or similar foreign law demands we weaken encryption, complying may expose us to FTC enforcement.

**Architectural implications:**
- SECURITY.md claims MUST match actual architecture (current doc describes a system that doesn't exist per audit findings)
- Do not retain data longer than necessary
- Do not weaken encryption for any reason
- Document security practices and follow them

---

## 5. CSAM and Mandatory Reporting

### 18 USC 2258A + REPORT Act 2024

**Legal framework:**
- ECS and RCS providers MUST report to NCMEC when they become aware of apparent violations of federal child exploitation laws
- The REPORT Act (signed May 2024) expanded this from "actual knowledge" to "awareness of apparent violation"
- Preservation period increased from 90 days to 1 year for data related to a CSAM report
- Penalties: $600,000 per violation (for providers with <100M MAU)

**What "actual knowledge" / "awareness" means for E2E encrypted services:**
- The statute does NOT require proactive scanning
- If the service cannot see the content (E2E encryption), it cannot have "actual knowledge" of the content
- The obligation triggers only if the provider becomes aware through other means (e.g., user report, unencrypted metadata, third-party notification)

**What the statute does NOT require:**
- No obligation to build CSAM scanning capability
- No obligation to weaken encryption
- No obligation to implement client-side scanning
- No obligation to retain data beyond the reporting context

### How Other E2E Encrypted Services Handle This

| Service | Scanning | Reporting | Architecture |
|---|---|---|---|
| **Signal** | None | Reports if knowledge obtained through other means | Cannot see content; does not scan |
| **ProtonMail** | Automated abuse detection on metadata (not content) | Reports if knowledge obtained | Cannot decrypt email content |
| **Apple (current)** | Abandoned NeuralHash client-side scanning in 2022 | Reports when knowledge obtained through iCloud (non-ADP) | Does not scan E2E encrypted content |
| **Google** | Active server-side scanning (content not E2E encrypted) | Active reporting to NCMEC | Can see content |

**Apple's lesson:** Apple announced client-side CSAM scanning (NeuralHash) in 2021, faced massive backlash from privacy advocates and security researchers, discovered technical flaws (hash collisions), and permanently abandoned the project. Apple acknowledged it "couldn't implement the system without creating new threat vectors."

### Architectural Recommendations for CSAM

1. **Do NOT build client-side scanning.** There is no legal obligation to do so, and it would undermine the core privacy proposition.
2. **DO build a reporting mechanism** — if we become aware of CSAM through any means (user report, law enforcement notification, unencrypted metadata), we must report to NCMEC.
3. **DO build a content reporting/flagging system** for users to report abusive content.
4. **DO preserve data for 1 year** when a CSAM report is made to NCMEC (REPORT Act requirement).
5. **DO comply with NIST Cybersecurity Framework** for storing any preserved CSAM-related data (REPORT Act requirement).
6. **DO NOT volunteer that we scan or detect CSAM** — do not create an expectation we cannot fulfill.
7. **Privacy policy should state clearly:** "Because Witness uses end-to-end encryption, we cannot access the content of your videos. We do not scan content. If we become aware of child exploitation material through other means, we are legally required to report it."

---

## 6. Key Precedents Summary

### Lavabit (2013) — Compelled SSL Key Disclosure

| Aspect | Detail |
|---|---|
| What happened | FBI demanded Lavabit's SSL private key to surveil Edward Snowden |
| Legal basis | 18 USC 2703(d) court order, then search warrant |
| Outcome | Service shut down rather than comply; Fourth Circuit rejected appeal on procedural grounds |
| Lesson for us | A centralized key that protects all users is a catastrophic single point of failure. Our per-user keys in hardware Keystores avoid this vulnerability entirely. Minimize ALL server-held secrets. |

### Apple v. FBI San Bernardino (2016) — Compelled Backdoor

| Aspect | Detail |
|---|---|
| What happened | FBI sought court order under All Writs Act to compel Apple to create modified firmware |
| Legal basis | All Writs Act (28 USC 1651) |
| Outcome | Mooted when FBI found third-party unlock. Core question unresolved. |
| Lesson for us | The government CAN try to compel technical assistance. The best defense is architectural: "we cannot" beats "we will not." Design so compliance is technically impossible. |

### Signal Grand Jury Subpoenas (2016, 2021, ongoing)

| Aspect | Detail |
|---|---|
| What happened | Federal grand jury subpoenas demanded extensive user data |
| Legal basis | Grand jury subpoena power |
| Outcome | Signal produced only: account creation timestamp + last connection date. Accepted by court. |
| Lesson for us | The gold standard. If you don't have it, you can't produce it. Design data storage to minimize what exists. Signal's response is our template. |

### ProtonMail IP Logging (2021) — Compelled Prospective Logging

| Aspect | Detail |
|---|---|
| What happened | Swiss authorities ordered ProtonMail to begin logging IP addresses for a specific climate activist |
| Legal basis | Swiss criminal law (not U.S., but illustrative) |
| Outcome | ProtonMail complied because it had the technical capability. Activist was arrested. |
| Lesson for us | "We choose not to log" is weaker than "we cannot log." If we have the capability, we can be ordered to use it. However, we MUST maintain capability for pen register compliance. The tension is real. |

### Apple UK IPA Order (2025) — Extraterritorial Encryption Backdoor

| Aspect | Detail |
|---|---|
| What happened | UK Home Office issued Technical Capability Notice demanding backdoor to iCloud ADP |
| Legal basis | UK Investigatory Powers Act s.253 |
| Outcome | Apple withdrew ADP from UK rather than build backdoor. FTC warned compliance may violate U.S. law. |
| Lesson for us | Foreign governments can try to compel backdoors. The defense: withdraw from that jurisdiction. FTC position gives U.S. companies legal cover to refuse. |

### Carpenter v. United States (2018) — Digital Privacy Fourth Amendment

| Aspect | Detail |
|---|---|
| What happened | Government obtained 127 days of cell site location data without a warrant |
| Legal basis | Fourth Amendment, Stored Communications Act |
| Outcome | Supreme Court (5-4): Warrant required for 7+ days of historical cell site location information |
| Lesson for us | The third-party doctrine has limits for digital data. Location data is especially sensitive. Our E2E encryption of GPS data within video chunks is constitutionally sound — the government needs a warrant for this type of data, and we can't produce it even with a warrant. |

### Riley v. California (2014) — Phone Search Warrant Requirement

| Aspect | Detail |
|---|---|
| What happened | Police searched cell phone during arrest without warrant |
| Legal basis | Fourth Amendment |
| Outcome | Unanimous Supreme Court: warrant required to search cell phones |
| Lesson for us | Courts recognize phones contain "the privacies of life." Our users' recordings are protected by both encryption and constitutional warrant requirements. |

### In re Grand Jury Subpoena Duces Tecum (11th Cir. 2012) — Compelled Decryption

| Aspect | Detail |
|---|---|
| What happened | Government subpoenaed decrypted contents of encrypted hard drives |
| Legal basis | Grand jury subpoena, Fifth Amendment |
| Outcome | 11th Circuit: The ACT of decryption is testimonial and protected by the Fifth Amendment |
| Lesson for us | This protects USERS from being compelled to decrypt (in the 11th Circuit). It reinforces that the government's remedy is to compel the user, not the service provider. Our architecture correctly places decryption capability with the user. |

---

## 7. Architectural Implications

### What We MUST Store / Build

| Requirement | Legal Basis | Affected Decision |
|---|---|---|
| Account metadata producible via subpoena (email, creation date, subscription) | SCA 18 USC 2703 | General |
| Preservation hold capability (freeze deletion per account for 90 days) | SCA 18 USC 2703(f) | D18 |
| Account deletion capability (complete, within 45 days) | CCPA/CPRA, 20 state laws | D18 |
| NCMEC reporting capability | 18 USC 2258A, REPORT Act | New |
| CSAM-related data preservation (1 year when report filed) | REPORT Act 2024 | D18 |
| Per-user prospective logging capability (IP, access times) — normally disabled | Pen Register Act | D15 |
| Breach detection and notification pipeline | 50 state breach notification laws | New |
| Privacy policy matching actual architecture | FTC Section 5 | D19 |
| Data access request handling (respond within 45 days) | CCPA/CPRA | New |
| Age gate or "not directed at children" documentation | COPPA | New |

### What We MUST NOT Store / Do

| Prohibition | Legal Basis | Affected Decision |
|---|---|---|
| Do not collect more data than "reasonably necessary" | CCPA/CPRA data minimization | D15, D18 |
| Do not retain data longer than necessary | FTC Section 5 (unfair practices), CCPA/CPRA | D18 |
| Do not make privacy claims that don't match architecture | FTC Section 5 (deceptive practices) | D19 |
| Do not build CSAM scanning (no legal obligation, and it undermines encryption) | 18 USC 2258A (no scanning mandate) | General |
| Do not weaken encryption for foreign government demands | FTC Section 5 (2025 guidance) | General |
| Do not voluntarily disclose stored communications to non-government parties | SCA 18 USC 2702 | General |

### What We SHOULD Do for the "Can't Produce What We Don't Have" Defense

The strongest legal position is one where compliance with legal process is straightforward because the architecture limits what we possess. Following Signal's template:

1. **E2E encrypt everything possible.** Video content, GPS, timestamps within chunks, contact relationships, video titles. The more that is encrypted with keys we don't hold, the less we can produce.

2. **Minimize plaintext metadata.** Every piece of plaintext metadata is producible via subpoena. Ask for every field: "Do we NEED this in plaintext?"

3. **Short retention for operational logs.** 72 hours is defensible for debugging. 30 days creates a larger window of producible data. Shorter is legally better.

4. **Do not log IP addresses by default.** This is the single most surveillance-useful piece of metadata. Not logging it by default means we can't produce historical IPs.

5. **Separate systems for different data.** The current architecture (D1 database + R2 storage + Cloudflare edge logs as separate systems) creates friction for cross-referencing, which is a privacy benefit (documented in SECURITY.md).

6. **Document the architecture for courts.** A clear technical declaration explaining what we can and cannot access, signed by a technical officer, is the primary tool for responding to legal process.

### How Legal Constraints Interact with Open Decisions

**D5 (Password Role):** Legal constraints favor password for auth only (not key derivation). If password-derived keys exist on server, they could be compelled via warrant. Server-side brute-force of password-derived key material is a risk the government could exploit.

**D8 (Contact Sharing Model):** The current SECURITY.md description of sharing relationships (opaque library_id, no owner_id/recipient_id) is a strong legal position. Maintain this. Do NOT add owner/recipient fields to the sharing tables.

**D12 (Server Brute-Force Surface):** If any server-held data is encrypted with a password-derived key, law enforcement could compel production of the encrypted blob and brute-force the password offline. This is a strong argument for D5 = "auth only" and against password-based key wrapping on the server.

**D15 (Logging and Observability):** This is the most legally complex decision. The law creates competing obligations:
- Pen Register Act: Must be CAPABLE of per-user prospective logging
- CCPA/FTC: Must MINIMIZE data collection
- Signal precedent: Less data = less producible = better privacy
- Operational reality: Need SOME logging for abuse prevention and debugging

**Recommendation for D15:** Tiered logging architecture:
- **Tier 1 (always on):** Minimal operational logs, 72-hour retention, no IP addresses, aggregated metrics only
- **Tier 2 (per-user, court-order activated):** Detailed per-user logging including IP, access times, API calls. Normally completely disabled. Activated only via documented court order with legal review.
- **Tier 3 (never):** Content access, decryption, or content-level metadata. Architecturally impossible.

**D18 (Data Lifecycle and Retention):** Legal constraints require:
- Preservation hold capability (2703(f): 90 days, renewable)
- CSAM preservation (REPORT Act: 1 year)
- Deletion capability (CCPA: 45 days)
- No mandatory federal retention (but some state-specific rules for certain data types)
- Data minimization (don't keep what you don't need)

**Recommendation for D18:** Explicit retention schedule:
- Encrypted video blobs: Until user deletes or account deleted (user controls lifecycle)
- Account metadata: Until account deleted + 30 days (for any pending legal process)
- Operational logs: 72 hours (unless preservation hold)
- API request logs: 72 hours (unless preservation hold)
- NCMEC report data: 1 year from report (REPORT Act)
- Preservation holds: 90 days, renewable once (2703(f))

---

## Open Questions for Attorney Review

These questions CANNOT be definitively answered by research alone and require counsel:

### Threshold Questions

1. **SCA Classification:** Is Witness an ECS, RCS, or both? The sharing feature suggests ECS elements; the storage suggests RCS. This affects what legal process is needed to compel disclosure.

2. **CCPA Applicability:** At what user count or revenue level do we cross the CCPA threshold? Should we build to CCPA standards from day one regardless?

3. **COPPA Strategy:** Is an age gate (checkbox "I am 13 or older") sufficient, or do we need more robust age verification given our user base?

### Compelled Decryption

4. **All Writs Act risk:** Given the unresolved Apple v. FBI question, what is our legal strategy if we receive an All Writs Act order? Should we have pre-drafted motions to quash?

5. **Pen register capability:** Must we build per-user prospective logging capability proactively, or only when served with a pen register order? What is the timeline to comply once served?

6. **Server-held key compulsion:** If we hold a key that encrypts user emails (server-side), can a warrant compel production of that key (thus decrypting all emails)? Is this a Lavabit-like risk?

### CSAM Reporting

7. **"Awareness" trigger:** Under the REPORT Act's expanded "awareness of apparent violation" standard, what triggers our obligation? Does receiving an abuse report from a user constitute "awareness" even though we cannot verify it (content is encrypted)?

8. **Reporting infrastructure:** Do we need a NCMEC reporting pipeline built before launch, or is a documented manual process sufficient for beta?

### Privacy and Retention

9. **Preservation hold implementation:** Must the preservation hold system exist before launch, or can we implement manual holds (e.g., database flag) during beta?

10. **Breach notification plan:** Which states' laws apply (all states where users reside? Where we are incorporated? Where data is stored?), and do we need a pre-drafted breach notification template?

11. **Warrant canary:** Should we publish one? The legal status is uncertain — could removing it be considered a violation of a gag order? What is the EFF's current recommendation for small providers?

### International

12. **UK IPA:** Should we proactively block UK users to avoid potential IPA jurisdiction? Or is the FTC's 2025 guidance sufficient protection?

13. **CLOUD Act bilateral agreements:** Are there any current bilateral agreements that could result in foreign government requests being treated as domestic legal process?

### Structural

14. **Corporate structure:** Should the company holding encryption infrastructure be structured differently from the company handling user accounts, to limit the scope of any single legal process?

15. **Transparency report:** Should we publish a transparency report from day one? What format? What legal review is needed before each publication?

16. **Insurance:** Should we carry cyber liability insurance that covers the cost of responding to legal process? What about D&O insurance for compelled decryption scenarios?

---

## Summary of Critical Findings

### The Good News

1. **No federal mandatory data retention law** — we are not required to log or retain data beyond what we need operationally
2. **CALEA does not apply** to us — no obligation to build wiretap capability
3. **No CSAM scanning mandate** — "actual knowledge" standard means E2E encryption legitimately prevents knowledge
4. **Signal precedent is strong** — "we only have two timestamps" was accepted by courts
5. **Encryption safe harbor** for breach notification in most states
6. **FTC protects against foreign government backdoor demands** (2025 guidance)

### The Bad News / Risks

1. **Pen register orders can compel prospective logging** — we must have the technical capability
2. **2703(f) preservation requests can freeze deletion** — we need per-account holds
3. **All Writs Act compelled backdoor question is unresolved** — Apple case was mooted
4. **Lavabit precedent shows courts may demand server-held keys** — minimize server secrets
5. **REPORT Act expanded CSAM reporting + 1-year preservation** — new obligations since 2024
6. **20 state privacy laws with deletion rights** — must build account deletion
7. **SECURITY.md currently describes a system that doesn't match reality** — FTC deception risk

### The Bottom Line for Architecture

**Design principle: Make truthful compliance easy and harmful compliance impossible.**

- What we have, we produce honestly (metadata, encrypted blobs, account info)
- What we don't have, we certify we don't have (decryption keys, content, GPS)
- What we architecturally cannot do, we document clearly (decrypt content, identify sharing relationships)
- What we must build, we build (preservation holds, deletion, NCMEC reporting, prospective logging capability)
- What we must not do, we do not do (weaken encryption, scan content, overcollect data)

The architecture should be designed so that the response to any legal process is straightforward, honest, and limited — not because we're hiding anything, but because we architecturally cannot access what the legal process seeks. This is the strongest legal position and the best protection for users.
