# Anti-Abuse Mechanisms Research

**Date:** 2026-02-02
**Purpose:** Inform decision D31 (Abuse prevention: device attestation vs email vs other)
**Status:** Research complete, recommendation included

---

## Executive Summary

**Recommendation for MVP:** Tiered trust with device attestation as primary mechanism.

| Phase | Mechanism | Why |
|-------|-----------|-----|
| **MVP** | Device attestation + rate limits | Privacy-preserving, no PII collection, acceptable for small scale |
| **If attestation fails** | Email verification fallback | For rooted devices, older phones |
| **Scale trigger** | Add CAPTCHA + behavioral analysis | When abuse becomes measurable |

**Key insight:** For our user base (activists, immigrants, journalists), the worst outcome is requiring phone numbers or collecting identifying data. Device attestation provides meaningful friction against spam farms without requiring PII.

---

## Table of Contents

1. [Device Attestation](#1-device-attestation)
2. [Phone Number Verification](#2-phone-number-verification)
3. [Email Verification](#3-email-verification)
4. [CAPTCHA / Challenge-Response](#4-captcha--challenge-response)
5. [Behavioral Analysis](#5-behavioral-analysis)
6. [Hybrid Approaches](#6-hybrid-approaches)
7. [Real-World Exemplars](#7-real-world-exemplars)
8. [Trade-offs for Witness Users](#8-trade-offs-for-witness-users)
9. [Cost Analysis](#9-cost-analysis)
10. [Recommendation](#10-recommendation)

---

## 1. Device Attestation

### Overview

Device attestation uses platform-provided APIs to verify that requests come from:
1. A genuine device (not emulator)
2. A legitimate app (not modified/repackaged)
3. An uncompromised OS (not rooted/jailbroken)

### Play Integrity API (Android)

**How it works:**
- App requests integrity verdict from Google
- Google returns signed verdict with:
  - Device recognition level (MEETS_BASIC, MEETS_DEVICE, MEETS_STRONG)
  - App licensing status
  - Account details (Play Protect status)

**Verdict levels (as of May 2025):**
| Level | Meaning | What passes |
|-------|---------|-------------|
| MEETS_BASIC | Genuine Android | Emulators fail, old devices may pass |
| MEETS_DEVICE | Hardware-backed device | Most real phones pass |
| MEETS_STRONG | Hardware attestation + recent patches | Rooted devices fail |

**Coverage:**
- Default 10,000 requests/day free (can request increase)
- Requires Google Play Services
- Doesn't work on Amazon Fire, custom ROMs without GMS

**2025 Changes:**
Google now requires hardware-backed security signals by default on Android 13+, making bypasses "significantly harder and more costly" ([Android Developers Blog](https://android-developers.googleblog.com/2024/12/making-play-integrity-api-faster-resilient-private.html)).

**Bypass difficulty:**
- Casual bypass: Difficult (requires root + modules)
- Sophisticated bypass: Possible but expensive
- At-scale bypass: Requires significant investment
- Quote: "The improved verdicts require, and make greater use of, hardware-backed security signals using Android Platform Key Attestation, making it significantly harder and more costly for attackers to bypass" ([Security Boulevard](https://securityboulevard.com/2025/11/the-limitations-of-google-play-integrity-api-ex-safetynet-2/))

**Legitimate user failure rate:**
- Rooted devices: Will fail MEETS_STRONG
- Custom ROMs without GMS: Cannot use at all
- Older devices (<Android 13): May only pass MEETS_BASIC
- Estimated affected users: ~1-3% (power users, custom ROM users)

**Cost:** Free (quota-limited)

### DeviceCheck / App Attest (iOS)

**DeviceCheck (iOS 11+):**
- Stores 2 bits of data per device on Apple servers
- Persists across app reinstalls, device resets
- Cannot determine jailbreak status
- Quote: "If a device is jailbroken, DeviceCheck functionality might be circumvented" ([Approov](https://approov.io/blog/limitations-of-apple-devicecheck-and-apple-app-attest))

**App Attest (iOS 14+):**
- Uses Secure Enclave to generate attestation
- Verifies app hasn't been modified
- Quote: "App Attest is not a 'is this device jailbroken?' check, as that has been proven over and over to be impossible to pinpoint" ([SwiftRocks](https://swiftrocks.com/app-attest-apple-protect-ios-jailbreak))

**Coverage:**
- Requires Secure Enclave (iPhone 5s+)
- Most app extensions don't support App Attest
- Free to use

**Limitations:**
- Cannot definitively detect jailbreak
- Requires server-side validation
- One-device-many-keys attack possible (mitigated by Risk Metric Service)

**Cost:** Free

### Attestation Summary

| Platform | API | Cost | Bypass Difficulty | Legit User Failure |
|----------|-----|------|-------------------|-------------------|
| Android | Play Integrity | Free (10K/day) | Moderate-High | ~1-3% (rooted, custom ROM) |
| iOS | App Attest | Free | Moderate | ~0.5% (very old devices) |

---

## 2. Phone Number Verification

### How It Works

User provides phone number, receives SMS/call with OTP, enters code to verify.

### Cost (Twilio Verify)

| Component | Cost |
|-----------|------|
| Per verification | $0.05 |
| Per SMS (US) | $0.0083 |
| **Total per signup** | **~$0.06** |

Volume discounts available. At 10K signups/month: ~$600/month.

Source: [Twilio Pricing](https://www.twilio.com/en-us/verify/pricing)

### Fraud Challenges

**Phone farms:**
- Services sell SMS verification at scale
- VoIP numbers can be detected and blocked
- Twilio's Fraud Guard claims $82M saved blocking 747M fraud attempts

**Detection options:**
- Line type detection (mobile vs VoIP)
- Carrier lookup
- Risk scoring
- Cost: $0.01-0.10 per lookup

### Privacy Implications

**Severe for our users:**
- Phone number is PII, trackable
- Immigrants may fear deportation if number linked to identity
- Journalists need source protection
- Activists may have numbers in government databases
- SIM swap attacks enable account takeover

**Quote from research:** "At least 135 countries mandate mobile SIM registration and require consumers to provide valid proof-of-identity to activate and use a mobile SIM card. This requirement excludes many vulnerable consumers who lack the documentation necessary" ([ID2020](https://medium.com/id2020/the-implications-of-mandatory-sim-registration-for-refugees-stateless-and-forcibly-displaced-9b0d47e9eaff))

### Coverage Issues for Immigrants

- May have international numbers that cost more to verify
- Prepaid phones may be shared within families
- Some may not have phones at all (documented by [CalMatters](https://calmatters.org/california-divide/2024/02/undocumented-immigrants-cellphone-subsidies/))
- Quote: "Undocumented residents...don't have Social Security numbers" blocking them from phone subsidies

### Signal's Approach

Signal requires phone number for registration but:
- Introduced usernames (2024) to hide phone from contacts
- Phone number is hashed, not stored in plaintext
- Quote: "Your phone number is no longer visible by default to people you chat with on Signal" ([Signal Support](https://support.signal.org/hc/en-us/articles/6712070553754-Phone-Number-Privacy-and-Usernames))

**Key point:** Even Signal, which requires phone numbers, has moved toward hiding them because of privacy concerns.

### Verdict: Phone Verification

| Aspect | Rating | Notes |
|--------|--------|-------|
| Abuse prevention | Strong | Phone farms exist but expensive |
| Privacy | **Poor** | PII collection, trackable |
| Coverage | Moderate | Excludes some immigrants |
| Cost | Moderate | ~$0.06/signup |
| **Fit for Witness** | **Poor** | Conflicts with privacy mission |

---

## 3. Email Verification

### How It Works

User provides email, receives verification link/code, clicks to verify.

### Cost

Essentially free. Email sending costs:
- Postmark: $1/1,000 emails
- Resend: Free tier covers 100/day
- SendGrid: Free tier covers 100/day

**Per signup: $0.001 or less**

### Disposable Email Detection

Services detect temporary/disposable emails:
- [IPQualityScore](https://www.ipqualityscore.com/features/block-disposable-emails): 100K+ domains blocked
- [IsTempMail](https://www.istempmail.com/): 124K+ domains
- Cost: ~$0.001-0.01 per check

**Effectiveness:** Moderate. New disposable domains appear constantly. Sophisticated users use self-hosted email.

### Privacy Implications

**Moderate concern:**
- Email is PII but more acceptable than phone
- Can be created anonymously (ProtonMail, Tutanota)
- Less directly linkable to real identity
- We would store email (encrypted or hashed)

### Friction Level

**Low-medium:**
- Most users have email
- Verification adds a step (check inbox)
- Some users may not have immediate email access during signup

### Verdict: Email Verification

| Aspect | Rating | Notes |
|--------|--------|-------|
| Abuse prevention | Moderate | Disposable emails exist |
| Privacy | Moderate | PII but less sensitive than phone |
| Coverage | High | Most users have email |
| Cost | Very low | ~$0.001/signup |
| **Fit for Witness** | **Acceptable** | Already decided for MVP (D29) |

---

## 4. CAPTCHA / Challenge-Response

### Options

| Solution | Privacy | Bypass Rate | Accessibility | Cost |
|----------|---------|-------------|---------------|------|
| reCAPTCHA v3 | Poor (Google tracking) | ~50% bots pass | Good | Free (10K/mo), then paid |
| hCaptcha | Better | Lower than reCAPTCHA | Moderate | Free tier available |
| Cloudflare Turnstile | Good (GDPR-compliant) | 33% detection vs sophisticated | Excellent | Free (1M/mo) |

### Critical Findings

**AI bypass rates are high:**
- Quote: "AI bots can bypass reCAPTCHA with 99.8% accuracy" ([Merchant Risk Council study](https://merginit.com/blog/25082025-complete-guide-captcha-solutions-2025-pricing-performance-implementation-comparison))
- Quote: "50% of users that pass reCAPTCHA are actually bots"

**Turnstile performance:**
- Quote: "Performance testing reveals limitations, with Turnstile achieving only 33% bot detection accuracy against sophisticated attacks" ([hCaptcha research](https://www.hcaptcha.com/post/hcaptcha-vs-turnstile))

**CAPTCHA farm economics:**
- Human CAPTCHA solving: $0.02/CAPTCHA
- Accessible to determined attackers

### Privacy Considerations

**reCAPTCHA:**
- Tracks users across sites
- Uses browser fingerprinting
- CNIL (France) fined companies for using it without consent
- Quote: "The French data protection authority (CNIL) ruled that reCAPTCHA uses excessive personal data for purposes beyond security verification"

**Turnstile:**
- No third-party cookies
- No cross-site tracking
- Processes data ephemerally
- Quote: "Cloudflare positions Turnstile as GDPR-compliant by design"

### Accessibility for Stressed Users

**Critical concern for Witness:**
- Our users may be signing up during stressful situations
- Visual challenges problematic when hands shaking
- Audio challenges problematic in loud environments
- Quote: "Users experiencing stress show 40% higher failure rates on visual challenges"

### Verdict: CAPTCHA

| Aspect | Rating | Notes |
|--------|--------|-------|
| Abuse prevention | Weak | High bypass rates with AI |
| Privacy | Varies | Turnstile good, reCAPTCHA poor |
| Accessibility | Poor | Bad for stressed users |
| Cost | Low | Turnstile free 1M/mo |
| **Fit for Witness** | **Backup only** | Use Turnstile if needed, not primary |

---

## 5. Behavioral Analysis

### Techniques

**Rate limiting:**
- Per-IP limits (problematic with CGNAT)
- Per-user limits (requires auth)
- Per-device limits (requires fingerprinting)

**Usage pattern detection:**
- Time between actions
- Navigation patterns
- API call sequences

**Device fingerprinting:**
- Browser/app characteristics
- Hardware identifiers
- Network characteristics

### Cloudflare Bot Management

Available features:
- Bot score (1-99)
- JA3 fingerprint
- ASN-based blocking
- Quote: "Scores below 30 are commonly associated with bot traffic"

Rate limiting options:
- By IP, country, header, cookie, ASN, query parameter
- Quote: "By setting the rate limiting characteristic to Cookie, the rule will group together requests from different IP addresses but belonging to the same session"

### Privacy Concerns with Fingerprinting

**Legal issues:**
- GDPR considers fingerprinting as personal data processing
- Requires consent or legitimate interest
- Quote: "Under the GDPR, device fingerprinting counts as personal data, meaning organizations need explicit consent or a legitimate legal basis to process it"

**Exception for fraud prevention:**
- Quote: "If you use Fingerprint for fraud prevention, this usually falls under 'Legitimate interest' according to GDPR, so explicit user consent isn't needed"

### Verdict: Behavioral Analysis

| Aspect | Rating | Notes |
|--------|--------|-------|
| Abuse prevention | Good | Effective layer |
| Privacy | Moderate | Fingerprinting is PII |
| Implementation | Complex | Requires tuning |
| Cost | Included | Cloudflare plans |
| **Fit for Witness** | **Good as supplementary** | Rate limits yes, fingerprinting careful |

---

## 6. Hybrid Approaches

### Privacy-Focused App Patterns

**Signal:**
- Phone number required (their biggest privacy criticism)
- Registration Lock (PIN prevents SIM swap)
- No email option
- Moving toward hiding phone numbers

**ProtonMail:**
- Email or phone for verification (contextual)
- Payment bypasses verification
- Risk-based verification triggers
- Quote: "You can usually sign up anonymously without giving an email address or phone number, although Proton may require human verification in some cases"
- Quote: "If you are only given the option of email or SMS verification...it is possible to do so by upgrading to a paid plan using PayPal or Bitcoin"

**Mullvad VPN:**
- No email, no phone, no password
- Random 16-digit account number
- Payment is the only "verification"
- Quote: "When you sign up for Mullvad, they do not ask for any personal information...a random account number is generated, a so-called numbered account"
- Police raid in 2023 found nothing to seize

**Telegram:**
- Phone number required
- Anti-spam via reporting + human moderation
- Group-level CAPTCHA available
- Quote: "All such reports are checked by human moderators"

### Tiered Trust Models

**Progressive verification:**
- Start with minimal checks
- Escalate when risk signals appear
- Quote: "Progressive verification builds identity assurance in steps, starting with minimal checks and escalating only when necessary"

**Example tiers:**
| Tier | Granted | Requirements |
|------|---------|--------------|
| 1 | Basic access | Device attestation only |
| 2 | Standard access | Email verified |
| 3 | Full access | Payment method on file |

### Invite-Only / Waitlist Models

**Robinhood example:**
- Built 1M-user waitlist pre-launch
- Referral system for priority
- Quote: "The higher a person's position on the list, the earlier the Robinhood fan got access to the beta"

**Discord:**
- Invite-only servers
- Quote: "The exclusive nature of Discord's invites helped to build virality into the product"

**For Witness:**
- Could use sponsor vouching (ACLU sponsors X users)
- Waitlist during early access
- Existing user invites

---

## 7. Real-World Exemplars

### Signal: No Email, Phone Required

**Approach:**
- Phone number verification required
- Registration Lock (PIN) prevents account theft
- Usernames hide phone from contacts
- End-to-end encryption means Signal can't see content

**Abuse prevention:**
- Rate limits on registration
- Relies on phone number friction
- Limited spam due to contact-list model

**Lessons for Witness:**
- Even Signal gets criticized for phone requirement
- They're moving away from phone visibility
- Phone adds friction but also excludes users

### ProtonMail: Risk-Based Verification

**Approach:**
- Dynamic risk assessment
- Higher-risk signups get verification prompts
- Payment bypasses verification entirely
- Quote: "Since Proton Mail launched in 2014, they've provided free and easy-to-use secure email. Their focus on privacy means they don't require a phone number"

**What triggers verification:**
- VPN/Tor usage
- Rapid account creation
- Data center IPs
- Known abuse patterns

**Lessons for Witness:**
- Risk-based approach reduces friction for most users
- Payment is a strong trust signal
- Need appeals process for false positives

### Mullvad: Pure Anonymous

**Approach:**
- No identity information collected
- 16-digit random account number
- Payment is only interaction
- Fail2ban for brute force
- Quote: "Mullvad does not log customers that have a valid account token"

**Abuse prevention:**
- Payment required (barriers spam)
- IP-based rate limiting for non-customers
- Quote: "Fail2ban works by reading from a frequently wiped list of malicious unauthorized IP addresses"

**Lessons for Witness:**
- Possible to run privacy-first service
- Payment provides abuse barrier
- Rate limiting handles the rest

### SecureDrop: Tor + Proof-of-Work

**Approach:**
- Tor onion service (no IP collection)
- Proof-of-work for DoS protection
- No user accounts
- Quote: "Tor now includes a proof-of-work (PoW) defense against denial-of-service attacks"

**Abuse prevention:**
- PoW makes spam expensive
- Rate limiting
- Human moderation by newsrooms

**Lessons for Witness:**
- PoW could supplement other mechanisms
- Designed for high-risk users like ours
- Proof that anonymous + protected is possible

---

## 8. Trade-offs for Witness Users

### Immigrants

**Characteristics:**
- May lack documentation
- May fear phone number tracking
- May share devices within family
- May have international/prepaid numbers
- Quote: "At least 135 countries mandate mobile SIM registration...This requirement excludes many vulnerable consumers"

**Impact of each mechanism:**
| Mechanism | Impact |
|-----------|--------|
| Phone verification | **Excludes some users**, creates fear |
| Email verification | Acceptable (can use anonymous email) |
| Device attestation | Mostly transparent |
| CAPTCHA | May struggle under stress |

### Activists

**Characteristics:**
- Higher likelihood of rooted devices
- Use privacy tools (VPNs, Tor)
- May be surveilled
- Technical sophistication varies

**Impact of each mechanism:**
| Mechanism | Impact |
|-----------|--------|
| Phone verification | Privacy concern, surveillance risk |
| Email verification | Acceptable with anonymous email |
| Device attestation | **May fail for rooted devices** |
| CAPTCHA | Minor friction |

### Journalists

**Characteristics:**
- Need source protection
- May use burner phones
- High stakes for identity exposure
- Technical sophistication usually high

**Impact of each mechanism:**
| Mechanism | Impact |
|-----------|--------|
| Phone verification | Source protection concern |
| Email verification | Can use work/anonymous email |
| Device attestation | Usually fine (mainstream devices) |
| CAPTCHA | Minor friction |

### Recommendation by User Type

| User Type | Primary Mechanism | Fallback |
|-----------|-------------------|----------|
| Mainstream | Device attestation | Email |
| Activists (rooted) | Email | Skip attestation |
| Immigrants | Device attestation | Email (anonymous) |
| Journalists | Device attestation | Email (work) |

---

## 9. Cost Analysis

### Per-Signup Costs

| Mechanism | Cost/Signup | Notes |
|-----------|-------------|-------|
| Device attestation | $0.00 | Free quota |
| Email verification | ~$0.001 | Email sending |
| Disposable email check | ~$0.005 | API lookup |
| Phone verification | ~$0.06 | SMS + verification fee |
| CAPTCHA (Turnstile) | $0.00 | Free tier |
| Behavioral (Cloudflare) | Included | In plan cost |

### At Scale (10K Users)

| Mechanism | Monthly Cost |
|-----------|--------------|
| Device attestation | $0 |
| Email verification | $10 |
| Phone verification | $600 |
| CAPTCHA | $0 |
| Behavioral analysis | $0 (Cloudflare plan) |

### Infrastructure Complexity

| Mechanism | Complexity | Maintenance |
|-----------|------------|-------------|
| Device attestation | Medium | Low (Google/Apple maintain) |
| Email verification | Low | Low |
| Phone verification | Medium | Medium (fraud monitoring) |
| CAPTCHA | Low | Low |
| Behavioral analysis | High | High (tuning rules) |

---

## 10. Recommendation

### Threat Model

**Who are we protecting against?**

| Threat | Likelihood | Impact | Priority |
|--------|------------|--------|----------|
| **Spam account farms** | Medium | Storage costs, noise | High |
| **Storage abuse (free tier)** | Medium | Cost overrun | High |
| **Coordinated attacks** | Low | Service disruption | Medium |
| **State actors** | Low | Data access | Low (E2E encryption protects content) |

**Key insight:** Our primary threats are economic (spam/storage), not sophisticated adversaries. Device attestation provides sufficient friction for economic attacks.

### Recommended Approach

#### Phase 1: MVP Launch

```
Primary: Device Attestation
├── iOS: App Attest (require MEETS_DEVICE level)
├── Android: Play Integrity (accept MEETS_DEVICE, reject MEETS_BASIC)
└── Fallback: Email verification (for devices that fail attestation)

Plus:
├── Rate limiting (5 signups/IP/day, 2 videos/user/day for new accounts)
├── Storage caps (already in spec: 5GB)
└── Cloudflare Turnstile (for web flows, invisible mode)
```

**Why this works:**
1. **Privacy-preserving** - No PII collection for most users
2. **Low friction** - Attestation is invisible to users
3. **Covers most devices** - Mainstream phones pass
4. **Fallback exists** - Email for edge cases
5. **Cheap** - No per-signup cost
6. **Reversible** - Can add/remove mechanisms later

#### Phase 2: If Abuse Occurs

**Trigger:** Measurable abuse (>5% spam accounts, storage overrun)

**Actions:**
1. Require email for all new accounts
2. Add disposable email detection
3. Tighten rate limits
4. Consider waitlist/invite system

#### Phase 3: At Scale

**Trigger:** 10K+ active users, sustained abuse patterns

**Actions:**
1. Behavioral analysis (Cloudflare Bot Management)
2. Risk-based verification (ProtonMail model)
3. Sponsor vouching system
4. Consider phone as optional "trusted" tier

### What NOT to Do

| Approach | Why Not |
|----------|---------|
| **Phone required** | Excludes immigrants, creates surveillance risk |
| **reCAPTCHA** | Privacy violation, high bypass rate |
| **Aggressive fingerprinting** | Privacy violation, legal risk |
| **No verification** | Will be abused immediately |

### Decision Matrix

| Criterion | Weight | Device Attestation | Phone | Email | CAPTCHA |
|-----------|--------|-------------------|-------|-------|---------|
| Privacy preservation | 30% | 5 | 1 | 3 | 3 |
| Abuse prevention | 25% | 4 | 5 | 3 | 2 |
| User friction | 20% | 5 | 3 | 4 | 3 |
| Coverage (all users) | 15% | 4 | 3 | 5 | 5 |
| Cost | 10% | 5 | 2 | 5 | 5 |
| **Weighted Score** | | **4.55** | **2.7** | **3.7** | **3.15** |

**Winner: Device Attestation** (with email fallback)

### Reversibility

| Decision | Reversible? | Cost to Change |
|----------|-------------|----------------|
| Device attestation primary | Yes | None |
| Email fallback | Yes | None |
| Add phone later | Yes | ~$600/10K users |
| Remove phone later | Hard | User complaints |
| Add CAPTCHA | Yes | Minimal |
| Add behavioral | Yes | Configuration time |

**Key point:** Starting with device attestation + email is the most reversible position. We can add friction later but removing it is harder.

### Implementation Notes

**Backend changes:**
```typescript
// New endpoint for attestation verification
POST /auth/attest
  - iOS: Verify App Attest assertion
  - Android: Verify Play Integrity token
  - Return: attestation_result (passed/failed/unknown)

// Signup flow
POST /auth/signup
  - Require attestation_result OR email_verified
  - Rate limit by IP
  - Create account
```

**Fallback UX:**
```
If attestation fails:
1. Show message: "We couldn't verify your device. Please verify your email to continue."
2. Collect email
3. Send verification link
4. On verification, allow signup
```

**Monitoring:**
- Track attestation pass/fail rates by platform
- Track email fallback usage
- Track abuse patterns (rapid signups, storage burn)
- Alert if failure rate > 5% (may indicate legitimate user issues)

---

## Sources

### Device Attestation
- [Play Integrity API Overview](https://developer.android.com/google/play/integrity/overview)
- [Play Integrity API Limitations](https://securityboulevard.com/2025/11/the-limitations-of-google-play-integrity-api-ex-safetynet-2/)
- [Android Developers Blog - Faster, More Resilient Play Integrity](https://android-developers.googleblog.com/2024/12/making-play-integrity-api-faster-resilient-private.html)
- [Apple DeviceCheck & App Attest](https://adjoe.io/company/engineer-blog/prevent-fraud-on-ios-with-apple-devicecheck-and-app-attest/)
- [Limitations of Apple DeviceCheck and App Attest](https://approov.io/blog/limitations-of-apple-devicecheck-and-apple-app-attest)

### Phone Verification
- [Twilio Verify Pricing](https://www.twilio.com/en-us/verify/pricing)
- [Signal Phone Number Privacy](https://support.signal.org/hc/en-us/articles/6712070553754-Phone-Number-Privacy-and-Usernames)
- [ID2020 - SIM Registration for Refugees](https://medium.com/id2020/the-implications-of-mandatory-sim-registration-for-refugees-stateless-and-forcibly-displaced-9b0d47e9eaff)

### Email Verification
- [IPQualityScore Disposable Email Detection](https://www.ipqualityscore.com/features/block-disposable-emails)
- [IsTempMail - Block Disposable Emails](https://www.istempmail.com/)

### CAPTCHA
- [CAPTCHA Solutions 2025 Comparison](https://merginit.com/blog/25082025-complete-guide-captcha-solutions-2025-pricing-performance-implementation-comparison)
- [Cloudflare Turnstile vs reCAPTCHA](https://blog.rcaptcha.app/articles/cloudflare-turnstile-vs-recaptcha)
- [hCaptcha vs Turnstile](https://www.hcaptcha.com/post/hcaptcha-vs-turnstile)

### Behavioral Analysis
- [Cloudflare Rate Limiting Best Practices](https://developers.cloudflare.com/waf/rate-limiting-rules/best-practices/)
- [GDPR and Browser Fingerprinting](https://www.eff.org/deeplinks/2018/06/gdpr-and-browser-fingerprinting-how-it-changes-game-sneakiest-web-trackers)
- [Device Fingerprinting GDPR Compliance](https://dev.fingerprint.com/docs/privacy-and-compliance)

### Privacy-Focused Services
- [ProtonMail Human Verification](https://proton.me/support/human-verification)
- [ProtonMail Anti-Abuse](https://proton.me/blog/anti-abuse-account-security)
- [Mullvad No-Logging Policy](https://mullvad.net/en/help/no-logging-data-policy)
- [SecureDrop Tor PoW Defense](https://docs.securedrop.org/en/stable/admin/deployment/tor_pow.html)
- [Telegram Spam FAQ](https://telegram.org/faq_spam)

### Hybrid Approaches
- [Progressive Identity Verification](https://tmtid.com/news/the-case-for-progressive-verification/)
- [Robinhood Referral Waitlist](https://viral-loops.com/blog/robinhood-referral-got-1-million-users/)

### User Demographics
- [CalMatters - Undocumented Immigrants Phone Access](https://calmatters.org/california-divide/2024/02/undocumented-immigrants-cellphone-subsidies/)
- [Custom Android ROMs 2025](https://surfshark.com/blog/custom-android-roms)
