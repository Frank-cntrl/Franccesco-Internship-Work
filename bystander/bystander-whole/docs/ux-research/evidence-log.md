# Evidence Log

**Project**: Witness
**Last updated**: 2026-01-29

---

## Evidence Summary

### From Project Artifacts (Internal)

| ID | Source | Type | Key finding |
|----|--------|------|-------------|
| E-INT-001 | index.html | Marketing claim | Primary value prop: footage survives device seizure |
| E-INT-002 | index.html | Marketing claim | Problem: iCloud/Google upload AFTER recording, too late if seized |
| E-INT-003 | index.html | Marketing claim | Target use cases: police/ICE encounters, protests |
| E-INT-004 | index.html | Marketing claim | E2E encryption - "we cannot view your video" |
| E-INT-005 | index.html | Marketing claim | Trusted contacts get automatic access |
| E-INT-006 | index.html | Marketing claim | Team background: built body cams for law enforcement |
| E-INT-007 | CLAUDE.md | User definition | Target: activists, journalists, immigrants, anyone recording authorities |
| E-INT-008 | CLAUDE.md | Value prop | "Your video uploads while you record. Not after." |
| E-INT-009 | CLAUDE.md | Decision | Pricing: Free $0/2GB/7-day, Standard $3/20GB, Pro $9/100GB |
| E-INT-010 | CLAUDE.md | Decision | Free tier cap: 10,000 users |
| E-INT-011 | CLAUDE.md | Assumption | 1% conversion rate (conservative) |
| E-INT-012 | CLAUDE.md | Assumption | 95/5 Standard/Pro split |
| E-INT-013 | CLAUDE.md | Values | Recording police is constitutional right |
| E-INT-014 | CLAUDE.md | Values | Side with less powerful party |
| E-INT-015 | CLAUDE.md | Values | Evidence matters because power lies |
| E-INT-016 | technical-spec.md | Architecture | Parallel local + cloud storage |
| E-INT-017 | technical-spec.md | Architecture | Chunk strategy: 2-3 sec first, then 5-10 sec |
| E-INT-018 | technical-spec.md | Decision | iOS first (target demo, consistent hardware) |
| E-INT-019 | technical-spec.md | Decision | Cloudflare (R2/Workers/D1) for infrastructure |
| E-INT-020 | technical-spec.md | Decision | Registered recipients only (no anonymous links) |
| E-INT-021 | technical-spec.md | Threat model | Phone seized mid-recording → synced chunks survive |
| E-INT-022 | technical-spec.md | Threat model | Phone seized after recording → E2E encryption protects |
| E-INT-023 | technical-spec.md | Limitation | Cannot protect against: device compromise, coercion, nation-state |
| E-INT-024 | SECURITY.md | Claim | "We architecturally cannot access your content" |
| E-INT-025 | SECURITY.md | Claim | Comparison: Google/iCloud CAN see content, Witness CANNOT |
| E-INT-026 | SECURITY.md | Feature | Cryptographic signing for proof of authenticity |
| E-INT-027 | SECURITY.md | Limitation | Cannot prove what was in front of camera was real |
| E-INT-028 | SECURITY.md | Limitation | Cannot prove events weren't staged |
| E-INT-029 | SECURITY.md | Threat model | Screen recording attack possible (fake video on screen) |
| E-INT-030 | cost-model.md | Business | Margins: Standard 86%, Pro 76% |
| E-INT-031 | cost-model.md | Assumption | Default resolution: 1080p 30fps |
| E-INT-032 | cost-model.md | Assumption | Chunk size: 5 seconds (~5 MB) |

### From External Sources

| ID | Source | Type | Key finding | Confidence |
|----|--------|------|-------------|------------|
| E-EXT-001 | News reports | Documentation | People being detained unpredictably | HIGH |
| E-EXT-002 | News reports | Documentation | Release in US, origin country, or third country | HIGH |
| E-EXT-003 | News reports | Documentation | Phones confiscated during detention | MED |
| E-EXT-004 | News (1 case) | Documentation | Confiscated phone sold to third party | LOW-MED |
| E-EXT-005 | Internet research | Research | Fear/risk/frequency validation (NOT SAVED) | NEEDS RECONSTRUCTION |

### From Primary Research

| ID | Source | Type | Key finding | Confidence |
|----|--------|------|-------------|------------|
| E-PRI-001 | Interview: SA immigrant | First-party | Fear exists; alerting family is priority concern | LOW (1 person, no direct experience) |
| E-PRI-002 | Reddit r/sideprojects | Social signal | ~25% think problem is real | LOW (wrong audience, no first-hand) |
| E-PRI-003 | Landing signups | Validation | 11 total (5-6 family/network, 5-6 Reddit) | LOW-MED (biased sample) |
| E-PRI-004 | Family conversations | Observation | Citizens also afraid | LOW-MED |
| E-PRI-005 | News/social media (immigrant communities) | Observation | Immigrants are afraid | MED |

---

## Detailed Evidence: Project Artifacts

### From index.html (Landing Page)

**Source**: index.html
**Type**: Internal marketing doc
**Confidence in claims**: HIGH (this is what we're claiming)
**Confidence claims are correct**: UNVALIDATED

#### Claims Made

| Claim | Location | Quote/Text |
|-------|----------|------------|
| Value prop: survival | Hero | "Witness uploads while you record—not after. Your evidence is safe before anyone can stop it." |
| Problem: competitors upload late | Problem section | "iCloud and Google Photos upload after you stop recording. If your phone is taken mid-recording, nothing has uploaded." |
| Timeline: 0:00 recording, 0:30 uploading, 1:45 phone taken | Timeline visual | "With other apps, nothing has uploaded yet. The footage is gone." / "With Witness: 1:45 of encrypted footage already safe" |
| Privacy: we cannot see | Feature card | "We cannot view your video or metadata, nor can anyone who demands it from us—we don't have the keys." |
| Trusted contacts | Feature card | "They get access automatically—you don't have to do anything else." |
| Proof of authenticity | Feature card | "Every video is cryptographically signed by your device." |
| Team credibility | Privacy section | "We spent nearly a decade building body cameras and evidence systems for law enforcement." |
| Use cases | Use cases section | "Police & immigration encounters" and "Protests & public documentation" |

#### Decisions Revealed

| Decision | Evidence |
|----------|----------|
| Two user paths: individual + organization | Separate forms for each |
| Coming soon / beta model | "Sign Up for the Beta" throughout |
| No pricing shown | Pricing section removed |
| Dark, serious design | Color scheme, typography choices |

---

### From CLAUDE.md

**Source**: CLAUDE.md
**Type**: Internal context doc
**Confidence**: HIGH (documented decisions and values)

#### Values (Non-negotiable)

| Value | Quote |
|-------|-------|
| V1 | "Recording police is a constitutional right... Never suggest recording 'might escalate things'" |
| V2 | "Side with the less powerful... do not default to 'both sides' framing" |
| V3 | "Question advice that sounds 'safe' or 'balanced'" |
| V4 | "Evidence matters because power lies" |
| V5 | "Preparation is not paranoia" |

#### Target Users (Stated)

- Activists and protesters
- Journalists in hostile environments
- Immigrants documenting enforcement encounters
- Anyone recording encounters with authorities

#### Decisions Made

| Decision | Rationale stated |
|----------|------------------|
| Name: Witness (not Tribune) | "Immediate recognition, legal/testimonial connotations" |
| 7-day retention (free) | "Forces decision faster, clears storage quickly" |
| 2 GB hard cap (no circular buffer) | "Predictable costs, prevents bandwidth abuse" |
| 10K free user cap | "Controls blast radius, can expand later" |
| $3/$9 pricing | "Strong margins (86%/76%), room for discounting" |
| Sponsored seats model | "Aligns with mission orgs, sustainable free tier" |

#### Assumptions

| Assumption | Value |
|------------|-------|
| Conversion rate | 1% (conservative) |
| Tier split | 95/5 Standard/Pro |

---

### From technical-spec.md

**Source**: technical-spec.md
**Type**: Internal technical doc
**Confidence**: HIGH (documented architecture)

#### Design Principles (Stated)

1. Offline-first: Recording never fails due to network issues
2. Defense in depth: Local + cloud storage in parallel
3. E2E encryption: We cannot see user content
4. Minimal metadata: Collect only what's necessary
5. Simple infrastructure: Prefer managed services

#### Key Technical Decisions

| Decision | Rationale |
|----------|-----------|
| Parallel local + cloud | Resilience across all failure modes |
| First chunk 2-3 sec | "Get something to cloud within 3 seconds" |
| Subsequent chunks 5-10 sec | Balance data loss vs overhead |
| iOS first | "Higher concentration of target demo in US" |
| Cloudflare R2 | Free egress, S3-compatible, global |
| Registered recipients only | "Anonymous links break E2E model... We're a vault, not a video platform" |

#### Threat Model (What's Protected)

| Threat | Protection |
|--------|------------|
| Phone seized mid-recording | Real-time chunked upload; synced chunks survive |
| Phone seized after recording | E2E encryption; attacker gets encrypted blobs |
| Government subpoenas | We produce encrypted blobs we can't decrypt |

#### Limitations (What's NOT Protected)

| Threat | Why |
|--------|-----|
| Device compromise (malware) | Can capture before encryption |
| User coerced to unlock | Encryption doesn't help |
| Nation-state attacks | Device exploits possible |

#### Open Questions (Documented)

- Chunk size optimization
- Video codec (H.264 for MVP)
- CSAM liability with E2E
- Jurisdiction (US vs privacy-friendly)
- Warrant canary

---

### From SECURITY.md

**Source**: SECURITY.md
**Type**: Internal security doc
**Confidence**: HIGH (documented architecture)

#### Core Claims

| Claim | Quote |
|-------|-------|
| Architectural privacy | "We architecturally cannot access your video content—not 'we choose not to,' but 'we cannot.'" |
| Key never leaves device | "Private key: Never leaves the secure hardware, non-extractable" |
| E2E by default | Unlike iCloud ADP which is opt-in, Witness is E2E by default |

#### Comparison Table (from doc)

| Capability | Google Photos | iCloud (default) | iCloud (ADP) | Witness |
|------------|---------------|------------------|--------------|---------|
| Provider can view | Yes | Yes | No | **No** |
| E2E by default | No | No | No | **Yes** |
| Subpoena yields content | Yes | Yes | No | **No** |

#### What Can Be Proven (Stated)

- Video was recorded by specific device
- Uploaded at specific time
- Hasn't been modified since signing

#### What Cannot Be Proven (Limitations)

- What was in front of camera was real
- Events weren't staged
- Person recording had good intent

---

### From cost-model.md

**Source**: cost-model.md
**Type**: Internal business doc
**Confidence**: HIGH (documented analysis)

#### Key Assumptions

| Assumption | Value | Source |
|------------|-------|--------|
| Chunk size | 5 seconds (~5 MB at 1080p) | Design decision |
| Default resolution | 1080p 30fps | Phone defaults |
| Free user storage | 2 GB cap | Design decision |
| Free user retention | 7 days | Design decision |
| Conversion rate (conservative) | 1% | Industry low-end |
| Tier split (conservative) | 95/5 | Assumption |

#### Margin Analysis

| Tier | Price | Max Cost | Margin |
|------|-------|----------|--------|
| Free | $0 | $0.04 | -$0.04 |
| Standard | $3 | $0.43 | 86% |
| Pro | $9 | $2.13 | 76% |

---

## Detailed Evidence: External Sources

### E-EXT-001: Detention Documentation

**Type**: News/Public record
**Confidence**: HIGH

**What we know**:
- People are being detained
- Detention duration is unpredictable (days, weeks, months)
- Well-documented in news and public records

**What this supports**:
- Context for why the problem space matters
- Unpredictability creates anxiety

---

### E-EXT-002: Release Location Unpredictability

**Type**: News/Public record
**Confidence**: HIGH

**What we know**:
- People released in US, origin country, or third countries

**What this supports**:
- Complexity of family communication during detention

---

### E-EXT-003: Phone Confiscation

**Type**: News reports
**Confidence**: MED (exists, frequency unknown)

**What we know**:
- Phones are confiscated during detention
- Multiple news reports document this

**What we don't know**:
- How frequently this happens
- What happens to phones (returned? kept? destroyed?)
- Whether this is policy or individual behavior

---

### E-EXT-004: Phone Sold to Third Party

**Type**: News (1 documented case)
**Confidence**: LOW-MED (proves possible, not frequency)

**What we know**:
- At least one confiscated phone was sold to third party
- This indicates deliberate disposal, not bureaucratic loss

**What we don't know**:
- Whether this is a pattern or isolated incident
- Frequency

---

### E-EXT-005: Internet Research (RECONSTRUCTED 2026-01-29)

**Type**: Research
**Status**: COMPLETE - see research-2026-01-29.md

**What was found**:
- Phone seizure is ICE policy (66.5% have belongings retained)
- 92.1% of phones never returned (American Immigration Council, n=1,162)
- Family notification broken (24-72hr delays, 52% transferred)
- Bystander video contradicts official narratives (Good, Pretti shootings)
- Competitive apps exist (ReadyNow, ALMA) using phone-native SMS
- Apps framed as "tracking" get killed (ICEBlock removed Oct 2025)

**Full details**: research-2026-01-29.md

---

### E-EXT-006: American Immigration Council Study

**Type**: Research study
**Source**: https://www.americanimmigrationcouncil.org/report/deported-no-possessions/
**Confidence**: HIGH (n=1,162)

**Key findings**:
- 66.5% had belongings retained upon detention
- 92.1% of phones never returned (209 of 227)
- 41.1% of all retained belongings never returned

---

### E-EXT-007: ICE Detention Standards 2025

**Type**: Official policy
**Source**: https://www.ice.gov/doclib/detention-standards/2025/nds2025.pdf
**Confidence**: HIGH (official)

**Key finding**: Personal property confiscated upon intake is official policy.

---

### E-EXT-008: Marshall Project - Lost in Detention

**Type**: Investigative journalism
**Source**: https://www.themarshallproject.org/2015/03/04/lost-in-detention
**Confidence**: HIGH

**Key findings**:
- 72+ hour delays before names appear in locator
- Name misspellings common
- 52% of detainees transferred between facilities

---

### E-EXT-009: Bystander Video Cases (Jan 2026)

**Type**: News coverage
**Sources**: CNN, NPR, WBAY
**Confidence**: HIGH

**Cases**:
1. Renee Good shooting (Jan 7, 2026): Video contradicted DHS version; Mayor called it "garbage"
2. Alex Pretti shooting (Jan 24, 2026): Multiple angles showed phone in hand, not gun

---

### E-EXT-010: Competitive Apps Research

**Type**: Market research
**Date**: 2026-01-29
**Confidence**: HIGH

**Active apps**:
- ReadyNow! (Human Rights First) - launched Jan 2026
- ALMA (SALEF) - launched Nov 2025
- Both use phone-native SMS

**Killed apps**:
- ICEBlock - removed Oct 2025 after AG Bondi demanded, despite 1M+ users
- Notifica - discontinued Feb 2025

**Key lesson**: "Alert family" framing survives; "track ICE" framing fatal

---

## Detailed Evidence: Primary Research

### E-PRI-001: Immigrant Interview

**Type**: First-party interview
**Who**: Older South American immigrant (citizen for many years)
**Confidence**: LOW (1 person, no direct experience with problem)

**What they said**:
- Worried about detention scenarios
- Primary concern: **How to alert family**
- "Common theme on social media"

**What this tells us**:
- Fear exists even among established citizens
- **Alerting family surfaced as priority** (not footage)

**Limitations**:
- Single interview
- No direct experience with detention/seizure
- Low-risk user (citizen for years)

---

### E-PRI-002: Reddit Responses

**Type**: Social signal
**Source**: r/sideprojects (~20 responses)
**Confidence**: LOW

**What happened**:
- ~25% (5 of ~20) said they think problem is real
- 0 first-hand or second-hand accounts

**What this tells us**:
- Some tech audience finds problem plausible

**Limitations**:
- Wrong audience (builders, not target users)
- Opinion, not experience

---

### E-PRI-003: Landing Page Signups

**Type**: Validation signal
**Confidence**: LOW-MED (biased sample)

**Data**:
- 11 total signups
- 5-6 from family/network
- 5-6 from Reddit

**Who signed up from network**:
- 1 wealthy older SA immigrant (citizen many years)
- 2-4 business associates of in-laws, middle-aged Indian immigrants (likely citizens)
- All established, low personal risk

**What this tells us**:
- Resonated deeply with low-risk immigrants
- Possible market: established immigrants (solidarity, memory)

**Limitations**:
- Biased sample (family/network)
- No pricing shown (can't test willingness to pay)
- Low-risk users, not primary target

---

### E-PRI-004: Family Conversations

**Type**: Observation
**Confidence**: LOW-MED

**What we know**:
- Citizens in family conversations express fear

**What this supports**:
- Fear extends beyond high-risk individuals

---

### E-PRI-005: Immigrant Community Fear

**Type**: Observation (news/social media)
**Confidence**: MED

**What we know**:
- Immigrants are afraid (observed in news, social media)

**What this supports**:
- Fear is widespread in target communities

---

## Claims Tracker

| Claim ID | Statement | Evidence | Confidence |
|----------|-----------|----------|------------|
| C001 | People are being detained unpredictably | E-EXT-001, E-EXT-002 | HIGH |
| C002 | Phones are confiscated during detention | E-EXT-003, E-EXT-006, E-EXT-007 | **HIGH** (policy + study) |
| C003 | At least one phone was sold (deliberate disposal) | E-EXT-004 | LOW-MED (1 case) |
| C004 | If phone is gone, footage on it is lost | Logic | HIGH (logical) |
| C005 | Phone confiscation/loss happens frequently | E-EXT-006 | **HIGH** (66.5% retention, 92.1% phones not returned) |
| C006 | Immigrants are afraid | E-PRI-001, E-PRI-005 | MED |
| C007 | Citizens are also afraid | E-PRI-004 | LOW-MED |
| C008 | Alerting family is a priority concern | E-PRI-001, E-EXT-008 | **MED** (broken system validates need) |
| C009 | Real-time upload ensures footage survives seizure | E-INT-001, E-INT-002, logic | HIGH (logical, IF seizure happens) |
| C010 | Delayed footage harms outcomes | Theory | LOW |
| C011 | Target users would sign up | E-PRI-003, E-EXT-010 | **MED** (ReadyNow/ALMA have users) |
| C012 | Target users would pay | None | UNVALIDATED (deferred) |
| C013 | E2E encryption differentiates from competitors | E-INT-024, E-INT-025 | HIGH (factual) |
| C014 | Family notification is broken | E-EXT-008 | **HIGH** (24-72hr delays, 52% transferred) |
| C015 | Bystander video contradicts official narratives | E-EXT-009 | **HIGH** (2 shootings documented) |
| C016 | "Tracking" app framing is fatal | E-EXT-010 | **HIGH** (ICEBlock killed despite 1M users) |

---

## Evidence Gaps

| Gap | What's missing | Impact | How to fill | Status |
|-----|---------------|--------|-------------|--------|
| First-hand detention accounts | No interviews with people who experienced detention | Can't validate actual user needs | Interview detainees, families, advocates | OPEN |
| Phone seizure frequency | Unknown how often phones taken vs returned | Affects market size assessment | Immigration lawyers, advocacy orgs | **CLOSED** - 66.5% retained, 92.1% phones not returned |
| What happens to phones | Returned? Kept? Sold? Wiped? | Affects solution design | Interview lawyers, detainees | **CLOSED** - 92.1% not returned |
| How families find detainees | Current workarounds unknown | May have competing solutions | Research detention locator | **CLOSED** - Broken system documented |
| Priority: footage vs alerting | Don't know which users want more | Affects product priority | User interviews | OPEN (building alert first) |
| Willingness to pay | No payment signal | Business model unvalidated | Add pricing or follow-up survey | DEFERRED |
| Internet research | Previous research not saved | Lost evidence | Rerun and document | **CLOSED** - research-2026-01-29.md |
| Competitive landscape | What apps exist, what happened to them | Go-to-market strategy | Market research | **CLOSED** - ReadyNow, ALMA active; ICEBlock killed |
