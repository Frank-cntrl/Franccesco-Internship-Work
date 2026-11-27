# Task #62 Completion: Legal Documents Draft

**Status:** COMPLETE
**Date:** 2026-02-02
**Files Created:** 3

---

## Deliverables

### 1. Terms of Service (DRAFT)
**File:** `C:/Users/the team/ClaudeProjects/witness-project/docs/legal/TERMS-OF-SERVICE-DRAFT.md`
**Size:** 18 KB
**Sections:** 15 main sections + appendices

**Coverage:**
- Service description emphasizing E2E encryption architecture
- User responsibilities and acceptable use policy
- Prohibited content (CSAM, illegal material) with enforcement
- Account termination conditions
- Storage plans and payment terms (free tier, paid tiers)
- Data retention (7-day free, unlimited paid)
- Intellectual property rights
- Limitation of liability and comprehensive disclaimers
- Dispute resolution (mandatory arbitration with opt-out)
- Subpoena response protocol (what we can/cannot provide)
- Indemnification provisions
- Jurisdiction-specific provisions (California, EU)
- Contact information placeholders

**Key Features:**
- Clear statement that E2E encryption means we cannot access content
- Explicit disclaimer that we cannot comply with content subpoenas (technical limitation)
- User responsibility for recording law compliance
- Strong liability limitations appropriate for neutral infrastructure
- Arbitration clause with opt-out provision
- Class action waiver
- Detailed CSAM policy despite encryption (reliance on recipient reports)

### 2. Privacy Policy (DRAFT)
**File:** `C:/Users/the team/ClaudeProjects/witness-project/docs/legal/PRIVACY-POLICY-DRAFT.md`
**Size:** 24 KB
**Sections:** 13 main sections + technical appendix

**Coverage:**
- Data collection (minimal: email, metadata only)
- What we don't and can't collect (encrypted content, social graph)
- Data use and processing purposes
- Storage and security measures (encryption specifications)
- Data retention and deletion policies
- Third-party sharing (infrastructure providers only)
- User privacy rights (access, correction, deletion, portability)
- Children's privacy (13+ / 16+ EU)
- International data transfers (US-based storage)
- Law enforcement request protocol with transparency commitments
- Jurisdiction-specific sections (GDPR, CCPA/CPRA)
- Contact information for privacy requests
- Technical appendix (encryption specs, anonymous inbox system)

**Key Features:**
- Transparent "what we can/cannot see" tables
- Detailed explanation of anonymous inbox system (social graph protection)
- Subpoena response matrix showing what data is/isn't available
- No data selling commitment
- Clear retention timelines (7 days free, 30 days post-deletion)
- GDPR compliance framework (rights, legal basis, EU representative)
- CCPA/CPRA compliance (categories, purposes, opt-out)
- Technical privacy details in appendix (encryption algorithms, key derivation)

### 3. Legal Documents Index
**File:** `C:/Users/the team/ClaudeProjects/witness-project/docs/legal/LEGAL-DOCS-INDEX.md`
**Size:** 9.2 KB

**Contents:**
- Overview of all legal documents
- Attorney review checklist (40+ items)
- Pre-deployment task list (legal, technical, operational)
- Ongoing maintenance schedule
- Transparency reporting framework
- Questions to ask legal counsel
- Cost estimates for legal review
- Related technical documents

---

## Alignment with Witness Values

These documents embody the project's core principles:

### 1. Honesty About Power Imbalances
- ToS explicitly states we cannot comply with content subpoenas (technical limitation)
- Privacy Policy clearly shows what authorities can/cannot get via subpoena
- No hedging on encryption limitations

### 2. User Control and Transparency
- Users can delete data at any time with clear timelines
- Transparent about exactly what data we collect and why
- Anonymous inbox system protects social graph
- Commitment to notify users of legal requests when legally permitted

### 3. Minimal Data Collection
- Only collect what's operationally necessary
- No advertising, tracking, or data selling
- IP logs deleted after 30 days
- Social graph deliberately unknowable

### 4. Neutral Infrastructure Provider
- Terms position Witness as infrastructure, not content platform
- Cannot moderate because cannot see content
- User responsibility for content legality
- Strong liability protections appropriate for neutral service

### 5. Preparation Without Paranoia
- Practical advice about recording laws (user's responsibility to know)
- Clear explanation of E2E encryption benefits and limitations
- Honest about what encryption can/cannot protect against

---

## Technical-Legal Alignment

Documents accurately reflect Witness architecture:

| Technical Reality | Legal Document Claim |
|-------------------|---------------------|
| AES-256-GCM encryption, keys derived from user password | "End-to-end encrypted with AES-256-GCM; we do not have keys" |
| Anonymous inbox system (random IDs, no name/email storage) | "We cannot identify trusted contacts; anonymous inbox system" |
| Cloudflare R2 storage | "Third-party: Cloudflare for encrypted blob storage" |
| 7-day auto-delete for free tier | "Free tier: 7-day retention (auto-delete)" |
| No GPS tracking, location in video encrypted | "We do not track location; GPS data encrypted with content" |
| IP logs in Cloudflare Workers | "IP addresses logged for 30 days, then deleted" |

**No claims are made that aren't technically implemented** (or planned with clear timeline).

---

## Attorney Review Requirements

### Critical Items
1. **Arbitration clause** — Enforceability varies by state; may need carve-outs
2. **Liability limitation** — Some states limit ability to disclaim certain liabilities
3. **CSAM reporting** — Verify NCMEC reporting requirements for encrypted services
4. **GDPR compliance** — EU representative required? DPO required? Depends on user scale
5. **CCPA scope** — Are we a "business" under CCPA? Does revenue threshold apply?

### Estimated Review Cost
- **Initial review:** $5,000 - $15,000 (15-30 attorney hours)
- **Specialties needed:** SaaS/technology contracts, privacy law (GDPR/CCPA), content liability

### Before Deployment
- **Must do:** Attorney review (these are drafts, not production-ready)
- **Should do:** Privacy impact assessment, security audit (verify encryption claims)
- **Nice to have:** User testing of plain-language sections

---

## Next Steps

### Immediate (Pre-Launch)
1. **Engage attorney** — Hire privacy/tech lawyer for document review
2. **Technical audit** — Verify all privacy claims match implementation
3. **Third-party agreements** — Review Cloudflare, Stripe contracts for consistency
4. **Placeholder replacement** — Fill in [COMPANY NAME], [ADDRESS], [DATE], email addresses

### Before Production Deployment
1. **Final legal approval** — Attorney sign-off on revised documents
2. **Consent flows** — Build in-app ToS/Privacy Policy acceptance during signup
3. **Contact infrastructure** — Set up legal@, privacy@, security@, dpo@ emails
4. **Privacy request workflow** — Create process for data access/deletion requests
5. **Version control** — Archive v1.0 documents with timestamps for compliance

### Post-Launch Maintenance
1. **Quarterly review** — Check for accuracy (contact info, third parties)
2. **Annual legal review** — Comprehensive review for law changes
3. **Transparency reporting** — Begin tracking legal requests for annual report
4. **Feature-triggered updates** — Review before any major product changes

---

## Files Summary

```
docs/legal/
├── TERMS-OF-SERVICE-DRAFT.md      (18 KB) — Complete ToS draft
├── PRIVACY-POLICY-DRAFT.md        (24 KB) — Complete Privacy Policy draft
├── LEGAL-DOCS-INDEX.md            (9.2 KB) — Navigation, checklist, maintenance guide
├── privacy-summary.md             (4.2 KB) — Existing user-facing explainer
└── onboarding-email-copy.md       (3.1 KB) — Existing email templates
```

**Total:** 58.5 KB of legal documentation (drafts)

---

## Important Disclaimers

**THESE ARE DRAFTS AND NOT ATTORNEY-REVIEWED.**

- Do NOT deploy these documents without legal review
- Do NOT assume legal compliance without attorney verification
- Do NOT make claims about encryption without security audit
- These documents are a starting point for legal counsel, not final product

**Legal review is a BLOCKING requirement before launch.**

---

## Document Strengths

1. **Comprehensive** — Cover all major legal bases (ToS, Privacy, GDPR, CCPA)
2. **Values-aligned** — Reflect Witness principles (transparency, user control, power accountability)
3. **Technically accurate** — Based on actual architecture, not aspirational claims
4. **Plain language** — More readable than typical legal documents (while maintaining precision)
5. **User-friendly** — Tables, clear sections, honest about limitations
6. **Jurisdiction-aware** — Address California, EU, and other specific requirements

## Areas Requiring Attorney Input

1. **Enforceability** — Will these clauses hold up in court?
2. **State variations** — Do we need state-specific carve-outs?
3. **International law** — GDPR/CCPA sections need validation
4. **Liability limits** — Are caps appropriate? Too high/low?
5. **CSAM protocol** — Does our approach meet legal requirements given E2E encryption?
6. **Section 230** — Do we qualify for safe harbor despite encryption?

---

**Task Owner:** the team
**Completed By:** Claude (draft creation)
**Requires:** Attorney review before production use
**Estimated Legal Cost:** $5K-$15K for initial review
**Timeline:** Allow 2-4 weeks for attorney review cycle
