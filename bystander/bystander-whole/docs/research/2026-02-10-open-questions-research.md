# Open Questions Research — 2026-02-10

**Status:** Complete. All 7 questions researched and reviewed by the team (2026-02-10). Q1 accepted (Crockford Base32). Q2 accepted (fragment-based capability URL). Q3 deferred to beta/MVP per D21 (DEVICE_INTEGRITY for all ops). Q4 modified (4-6 digit, no blocklist). Q5 modified (10 GB quota, 1-year retention, prototype defaults). Q6 modified (10 GB free default, PoW + download+decrypt). Q7 accepted (OPAQUE at beta). All incorporated into PRD.

---

## Q1: Recovery Code Format

**Question:** What format should a 256-bit recovery code use for account/key recovery?

**Key Findings:**
- Signal uses a 64-character alphanumeric string. WhatsApp uses 64 decimal digits. 1Password uses grouped alphanumeric with ambiguous characters removed. BIP39 uses 24 English words.
- Peer-reviewed UX study (Journal of Usability Studies): numeric codes ~95% accuracy, case-sensitive alphanumeric only 66.7% accuracy. Code length had minimal impact on experience.
- Medical transcription research: `l/1`, `O/0`, `Z/2`, `1/7` confusion pairs cause >50% of all handwriting errors.
- CHI 2025 study: 43% of users couldn't identify what a seed phrase is; 75% failed to mention securing recovery phrases. Word-based formats create dangerous "I can reset this" misconceptions.
- BIP39 has official Spanish word list, but multilingual adds complexity (language selection, language memory on recovery).
- Crockford Base32 was purpose-built for human transcription: excludes I/L/O/U, error-tolerant decoding (`o`→`0`, `l`→`1`), optional mod-37 check digit detects single-char errors and transpositions.

**Recommended Decision:** Crockford Base32, 52 characters + 1 check digit, displayed as 13 groups of 4. Language-independent, designed for handwritten transcription, built-in error detection.

**Rationale:** Language independence is non-negotiable for this user base (Spanish speakers, English speakers, others). BIP39 words create dangerous reset-expectation misconceptions (CHI 2025). Crockford Base32 excludes exactly the characters that cause >50% of handwriting errors and provides error-tolerant decoding as a safety net. 52 chars is shorter than 78 decimal digits with better error detection.

**Confidence:** Medium-High. Evidence clearly rules out BIP39 (language + misconceptions) and case-sensitive alphanumeric (66.7% accuracy). Crockford vs numeric-only is closer, but Crockford's purpose-built design wins. Validate with M2 usability test (5-10 testers write down and re-enter).

---

## Q2: Invite/Share Link Mechanism

**Question:** How should invite links let a contact's app locate and claim a shared encrypted inbox?

**Key Findings:**
- Signal puts crypto material in the URL **fragment** (`#`), which is never sent to the server per HTTP spec (RFC 3986). The base URL is a server-side group locator. This is the gold standard for capability URLs.
- WhatsApp uses opaque server-side tokens (simpler, but server sees the capability).
- Keybase uses cryptographic claim verification (HMAC-based proof of possession).
- W3C TAG capability URL best practices: HTTPS, ≥120 bits randomness, independently revocable, fragment-based to prevent Referer leakage.
- Link preview fetchers (Discord, Facebook Messenger, Slack, LinkedIn) auto-fetch URLs server-side — but fragments are never included in the HTTP request, so crypto material stays safe.
- Deep link reliability: Universal Links break in in-app browsers (Instagram, Twitter/X — 86% drop observed). Fallback landing page is essential.
- Deferred deep linking (app-not-installed case): not critical for beta (both parties have app).

**Recommended Decision:** Two-component link: `https://witness.app/invite/<inbox_locator>#<base64url(claim_bundle)>`. Locator in path (server routes the request), crypto material in fragment (never sent to server). Single-use, expires in 72 hours, rate-limited claim endpoint. Landing page with generic OG tags (no metadata leakage). Clipboard cleared after processing.

**Rationale:** Fragment-based approach means link preview fetchers, server logs, Referer headers, and network intermediaries never see the claim credential. This directly protects DV survivors and activists whose messaging apps auto-fetch links. Aligns with existing capability-based inbox architecture.

**Confidence:** High. Fragment-based approach is well-established (Signal, W3C TAG), security properties defined by HTTP standards. Residual risk (link interception before claim) is the same risk Signal/Wire/Keybase accept, mitigated by first-come-first-serve + key fingerprint verification.

---

## Q3: Play Integrity Verdict Level

**Question:** Which Google Play Integrity verdict level should Witness require at beta/MVP?

**Key Findings:**
- **MEETS_BASIC_INTEGRITY:** Bootloader can be locked or unlocked. Rooted devices can pass. Minimal security value.
- **MEETS_DEVICE_INTEGRITY:** Genuine, Google-certified device. Locked bootloader, certified OS. Does NOT require recent security patches. Standard baseline.
- **MEETS_STRONG_INTEGRITY:** Everything in DEVICE + security updates within last 12 months (Android 13+). Excludes budget phones with quarterly/bi-monthly patch cadence (Motorola Moto G, older Samsung Galaxy A) that fall behind.
- Google explicitly recommends tiered enforcement, not binary allow/deny.
- Banking apps use STRONG for money transfers. Google positions STRONG for "banking and finance apps, governments, enterprise."
- Budget phones (Galaxy A14/A15, Moto G) — quarterly update schedules, may fall outside 12-month window. These are exactly the phones used by immigrants and activists.
- GrapheneOS and degoogled ROMs fail DEVICE_INTEGRITY (not Google-certified).
- Play Integrity bypass tools exist (Magisk/PlayIntegrityFix) — it's defense-in-depth, not absolute.

**Recommended Decision:** Tiered enforcement. DEVICE_INTEGRITY baseline for all API calls. STRONG_INTEGRITY required only for destructive operations. BASIC_INTEGRITY-only: recording/upload allowed, destructive ops blocked with warning. No verdict: rejected at beta (degraded path deferred to post-MVP per D21).

**Rationale:** STRONG universally would exclude budget phones with stale patches — exactly the phones carried by the target population. DEVICE_INTEGRITY proves genuine device with locked bootloader, which is the actual threat D21 targets (modified APKs). Patch freshness protects against OS-level exploits, not the repackaged-APK threat model.

**Confidence:** Medium-High. Technical requirements well-documented. Gap: no public data on device-level pass rates. Validate with beta telemetry (Play Console integrity dashboard).

---

## Q4: PIN Length and Format

**Question:** What PIN format and lockout parameters should protect destructive actions?

**Key Findings:**
- Signal: minimum 4 digits, recommends 6+. Server enforces "very small guess count" (~5) via SGX enclave. After exhaustion, data permanently deleted.
- NIST SP 800-63B: randomly assigned memorized secrets minimum 6 characters, MAY be numeric. Throttle after no more than 100 failed attempts (ceiling, not target).
- USENIX Security 2022 (Munyendo et al.): **6-digit PINs provide "little to no increase in security" over 4-digit against throttled attacks without a blocklist.** Attackers guessed >25% of 6-digit PINs in 10 attempts.
- **Blocklists are the critical mitigation.** Blocking top 2,000 most common 6-digit PINs dramatically reduces guessing success with minimal usability impact.
- iOS lockout model: 5 wrong → 1 min, then escalating to 1 hour. Optional erase after 10.
- Numeric-only is a deliberate accessibility choice: 10-key pad with large touch targets is dramatically easier under stress (shaking hands, adrenaline) than full keyboard. Error rate under stress: 2-4% per entry.
- Fifth Amendment protection confirmed: Utah Supreme Court (State v. Valdez), EFF petition to SCOTUS. PIN = testimonial, protected. Biometric = generally compellable.

**Recommended Decision:** ~~6-digit + blocklist~~ → **UPDATED by the team: 4-6 digit numeric (user's choice), no blocklist.** Matches Android device lock standard. 5 free attempts, then escalating lockout (1 min, 5 min, 15 min, 30 min, 1 hr). Hard lockout at attempt 10 — unlock requires recovery code + new PIN creation. Counter resets only on correct entry, not with time.

**Rationale:** PIN is layer 3 of 3 (password + device key + PIN). Even a weak PIN is additive security. Matching Android's existing standard means users understand the format intuitively and won't be surprised. Over-engineering the PIN (blocklists, minimum 6 digits) adds friction without proportional security gain given the three-factor model. The server-side rate limiting + hard lockout at 10 is the real protection, not the PIN complexity.

**Confidence:** High. Lockout parameters well-supported by industry practice. PIN format simplified per product decision — additive security over three independent factors makes PIN complexity less critical.

---

## Q5: Cloud Storage Model

**Question:** Should cloud storage use a rolling window with configurable retention?

**Key Findings:**
- Cloudflare R2: $0.015/GB/mo (Standard), $0.01/GB/mo (Infrequent Access), zero egress. R2 supports lifecycle rules for auto-transition Standard→IA after N days.
- Cost modeling at 10K users, 2GB/month new data:
  - 30-day retention: ~$300/mo plateau
  - 90-day retention: ~$900/mo plateau
  - 1-year retention: ~$1,800/mo plateau (with IA tiering: ~$1,300/mo)
  - Unlimited at month 24: ~$7,200/mo and growing forever
- Ring (home security): 180-day max. Arlo: 30 days. Axon (police bodycam): years, taxpayer-funded. ACLU Mobile Justice: indefinite, shut down Feb 2025 (financially unsustainable).
- **Critical concern:** A rolling window IS evidence destruction by design. DV survivors build cases over 6-18 months. Detained activists can't manage retention settings. ICE removal proceedings take years.
- **Cloudflare Project Galileo:** Free enterprise services for at-risk public interest groups. Witness very likely qualifies. Worth pursuing.

**Recommended Decision:** 2-year default cloud retention + user-initiated "Preserve" flag for indefinite hold. Contact access resets the 2-year clock. R2 Standard→IA tiering after 30 days (~28% savings). Push notification 30 days before auto-deletion. Pursue Cloudflare Project Galileo.

**Rationale:** Fixed short windows (30/90 days) are incompatible with Witness's mission — auto-deleting evidence while someone is in ICE detention is catastrophic. But unlimited retention bankrupts the project (ACLU Mobile Justice precedent). 2-year default gives real margin for slow-moving legal proceedings (DV cases 6-18 months, ICE removal years). The "Preserve" flag + contact-resets-clock architecture keeps critical evidence alive indefinitely.

**Confidence:** Medium-High. Pricing data is factual. The 2-year default is conservative and protective. The "Preserve" flag + contact-resets-clock architecture is high-confidence regardless of window length.

---

## Q6: Abuse Prevention and Storage Quotas

**Question:** How to prevent storage farming without excluding undocumented immigrants and activists?

**Key Findings:**
- Signal requires phone numbers ($6M/year cost). ProtonMail uses multi-layer verification (CAPTCHA + email + SMS escalation) with custom proof-of-work CAPTCHA.
- ACLU Mobile Justice had no abuse prevention, shut down Feb 2025.
- Apple DeviceCheck: persistent 2 bits per device surviving reinstall/reset. Can enforce "one account per device." Google Play Integrity device recall: same on Android.
- Proof-of-work at signup: ALTCHA (open-source, 30KB, self-hosted), mCaptcha (published in CACM). ~2 second solve on mid-range phone. No third-party dependency.
- **Fundamental tension is irresolvable:** Every prevention mechanism is also a barrier for vulnerable users. Phone verification excludes undocumented immigrants. Device attestation excludes degoogled phones. PoW burns battery on old phones.
- **Key insight:** At $0.015/GB/month, farming 1000 × 5GB accounts costs the attacker thousands of email addresses + PoW challenges for $75/month of storage. The economics don't work.

**Recommended Decision:** Layered defense, accessibility-first:
- **M1:** IP rate limiting (Cloudflare edge) + PoW at signup (~2 sec) + email HMAC dedup. Default quota: **5 GB** (covers ~12 recordings at 720p HEVC).
- **Beta/MVP:** Device attestation as trust signal (not gate) → verified devices get **25 GB**. Progressive trust: accounts >30 days with recordings + contacts → 25 GB automatically.
- **Post-MVP:** Organization vouching (legal aid, ACLU chapters raise users to 50 GB).

**Rationale:** 5 GB default makes farming unattractive at scale (cost of thousands of email addresses + PoW challenges exceeds storage value). Legitimate users in crisis get immediate access. Progressive trust rewards continued use without requiring identity. Device attestation is a signal, not a gate — degoogled phones get 5 GB, not nothing.

**Confidence:** Medium-High. Individual components well-tested. No privacy-focused service has solved this exact problem at scale. The 5 GB number should be validated during M2 outreach.

---

## Q7: SRP/OPAQUE Migration Readiness

**Question:** Is the OPAQUE ecosystem ready for migration from password-over-TLS?

**Key Findings:**
- **OPAQUE is RFC 9807** (published July 2025). Informational RFC from IRTF/CFRG. This is the standard path for crypto primitives.
- **facebook/opaque-ke** (Rust): v4.0.1 (Nov 2025), Meta-maintained, RFC 9807 compliant. NCC Group audit in 2021 (sponsored by WhatsApp), but audit was on v0.5.0 — protocol changed significantly since. No public audit of v4.0.
- **WhatsApp ships OPAQUE in production** for E2E encrypted backup recovery. Billions of users since 2021.
- **SRP is superseded.** Matthew Green: "you should not use SRP." PARASITE attack (CCS 2021) demonstrated practical timing attacks. IETF CFRG chose OPAQUE over SRP.
- **WASM compatible:** opaque-ke compiles to wasm32-unknown-unknown. Multiple WASM wrappers exist. Server-side OPAQUE is lightweight (elliptic curve math, not Argon2id — Argon2id runs client-side).
- **Migration path:** Transparent upgrade on next login. Server computes OPAQUE registration record from transiently-available password during old-method login, stores it, flips auth_version flag. No password reset required.
- **No simpler PAKE alternative** provides equivalent security properties. OPAQUE is the right tool.

**Recommended Decision:** Drop SRP from all docs — go directly to OPAQUE (RFC 9807). Schedule migration for **beta** milestone (depends on Rust crypto core being in place). Not blocking for M1/M2.

**Rationale:** The ecosystem is ready. RFC finalized, canonical Rust implementation maintained by Meta, WhatsApp production deployment since 2021, WASM-compatible for Workers. But it's not urgent — password-over-TLS with Argon2id is adequate for prototype. OPAQUE should be implemented when the Rust crypto core exists, which aligns with beta. Risk: no public audit of opaque-ke v4.0 (only v0.5.0). Mitigate: implement behind feature flag, dual auth during beta.

**Confidence:** High. RFC finalized, production deployment at WhatsApp scale, canonical Rust implementation, clear migration path.

---

## Summary

| # | Question | Recommendation | the team's Decision | Status |
|---|----------|---------------|----------------|--------|
| Q1 | Recovery code format | Crockford Base32, 52+1 chars | **Accepted** | Done |
| Q2 | Invite link mechanism | Fragment-based capability URL | **Accepted** | Done |
| Q3 | Play Integrity verdict | DEVICE baseline, STRONG for destructive ops | **DEVICE for all ops** (beta/MVP per D21) | Done |
| Q4 | PIN format | 6-digit numeric + 2K blocklist + hard lockout at 10 | **Modified:** 4-6 digit, no blocklist | Done |
| Q5 | Cloud storage model | 2-year default + Preserve flag + IA tiering | **Modified:** 10 GB quota, 1-year retention (prototype defaults) | Done |
| Q6 | Abuse prevention | 5GB free + PoW + progressive trust | **Modified:** 10 GB free, PoW + download+decrypt | Done |
| Q7 | OPAQUE readiness | Drop SRP, go OPAQUE at beta | **Accepted** | Done |

### What We Learned
- All 7 questions have actionable recommendations with supporting evidence
- No red flags or showstoppers in any finding
- Q4 (PIN blocklist) was the most impactful finding — without it, the PIN decision is substantially weaker
- Q7 (OPAQUE) resolves a long-standing "SRP/OPAQUE" ambiguity — SRP is dead, OPAQUE is ready
- Q5 (storage) surfaced Cloudflare Project Galileo as a potentially game-changing cost reduction

### What We Didn't Learn
- Exact Play Integrity pass rates for target device population (only Google has this; validate with beta telemetry)
- Whether 5 GB storage quota is the right number (validate with M2 testers)
- Crockford Base32 usability at 52-char length with Witness's specific user population (validate with M2 usability test)
- opaque-ke v4.0 security audit status (v0.5.0 was audited; protocol changed significantly)

### Completed Next Steps
1. ~~**the team reviews 7 recommendations**~~ → **DONE.** All accepted or modified. See table above.
2. ~~**Accepted findings update the PRD**~~ → **DONE.** All resolved in PRD open questions section.
3. ~~**Q7 action:** SRP→OPAQUE throughout~~ → **DONE.** Architecture spec and decisions log updated.
4. **Q5 action:** Investigate Cloudflare Project Galileo eligibility — **pending** (not blocking tech plan)
5. ~~**Q4 action:** PIN blocklist~~ → **N/A.** the team removed blocklist requirement (4-6 digit, user's choice).
6. **Tech planning** consumes Q1, Q2, Q4, Q5 recommendations as inputs — **next**
