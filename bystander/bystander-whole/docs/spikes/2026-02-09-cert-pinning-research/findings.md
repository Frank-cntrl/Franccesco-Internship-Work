# Cert Pinning Research — Findings

**Date:** 2026-02-09
**Status:** Complete
**PRD:** docs/prd/2026-02-09-prototype-prd.md (R13)
**Decisions log reference:** D16: Transport Security

---

## Summary

Certificate pinning to Cloudflare intermediate CAs (the original plan) is not viable. Cloudflare explicitly states intermediates "can change without your knowledge" and rotates across 10+ Let's Encrypt intermediates. Root-level pinning with an expiration safety valve is the correct approach.

---

## Key Findings

### 1. Cloudflare CA Rotation Is Frequent and Unpredictable

- Cloudflare uses **Let's Encrypt** and **Google Trust Services** as CA partners for free/pro plans
- Let's Encrypt expanded from 2 to **10+ active intermediates** in 2024 (R10-R14, E5-E9), with a new Generation Y hierarchy adding 6 more
- Cloudflare's official position: **"Cloudflare can change the keys of your cert at any time, and the intermediate and roots can also change without your knowledge."**
- Q3 2024 had as many pinning-related customer outages as the previous three quarters of 2023 combined
- No published rotation schedule or changelog for intermediate changes

### 2. Pin to Root CAs, Not Intermediates

| Target | Security | Rotation Resilience | Viable? |
|--------|----------|-------------------|---------|
| Leaf certificate | Highest | Worst — breaks every 90 days | No |
| Intermediate CA | Good | Poor — 10+ intermediates rotating | No |
| **Root CA** | **Sufficient** | **Best — roots valid 10+ years** | **Yes** |

Recommended pin set:
- **ISRG Root X1** (Let's Encrypt, valid to 2035) — primary
- **GTS Root R1** (Google Trust Services) — alternate Cloudflare CA
- **ISRG Root X2** (Let's Encrypt ECDSA) — backup
- One additional backup root

Set **pin expiration: 12-18 months** from release. After expiration, Android auto-disables pinning and falls back to system trust store — prevents permanent bricking.

### 3. Carrier Proxy Risk Is Not Real

- No documented evidence of HTTPS-intercepting proxies on any major U.S. MVNO (Mint, Cricket, Straight Talk, Metro, Boost)
- Android 7.0+ prevents apps from trusting user-installed CAs by default
- FCC regulations make carrier HTTPS interception legally problematic
- Signal and banking apps hard-fail on pin mismatches without carrier proxy accommodation

**No graceful degradation UX needed.** Clear error message on pin failure is sufficient.

### 4. MITM Reporting Is Post-Beta

- Beta users are small, known, and in direct contact — manual reporting sufficient
- Report endpoint adds operational complexity (separate domain, data collection)
- TrustKit-Android is available for pre-launch implementation (4-8 hours)

### 5. Effort Assessment

| Item | Effort | When |
|------|--------|------|
| Basic pinning via `network_security_config.xml` | **2-4 hours** | Before M2 |
| CT monitoring (Cloudflare built-in + API polling) | 4-8 hours | Post-beta |
| MITM reporting (TrustKit-Android) | 4-8 hours | Pre-launch |
| Dynamic pinning (if needed) | Significant | Evaluate post-launch |

---

## Decisions

- **Pin to root CAs with expiration** — replaces the original plan to pin to intermediates
- **Carrier proxy is a non-risk** — no graceful degradation needed
- **Monitoring is post-beta** — root CAs are stable for years
- **MITM reporting is post-beta** — small beta cohort doesn't need automated reporting
- **R13 (cert pinning) effort is ~2-4 hours** — not a significant implementation risk. No separate spike needed; implement during tech plan execution

## Impact on Upstream Docs

The D16 entry in the decisions log currently says "Certificate pinning to Cloudflare intermediate CAs." This should be updated to "Certificate pinning to Cloudflare root CAs" during tech planning. The spike brief embedded in D16 is now answered — can be replaced with a pointer to this findings document.

PRD R13 requires no changes — it says "Certificate pinning to Cloudflare intermediate CAs active before M2" which should be updated to "Certificate pinning active before M2" (remove "intermediate CAs" — the specific pinning level is an implementation detail).

---

## Sources

Full source list with URLs in the research agent output. Key sources:
- Cloudflare blog: "Avoiding downtime: modern alternatives to outdated certificate pinning practices"
- Cloudflare SSL reference: Certificate Pinning documentation
- Android Developer: Network Security Configuration
- OWASP Pinning Cheat Sheet
- Let's Encrypt: Chains of Trust, Generation Y hierarchy
- Signal blog: "Certifiably Fine"
- TrustKit-Android documentation
