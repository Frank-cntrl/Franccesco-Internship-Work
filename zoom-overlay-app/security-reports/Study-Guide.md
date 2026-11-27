# Zoom Marketplace Security Submission — Study Guide

## What This Is

This document summarizes the 6 security documents we created and submitted for the Jotto QR Overlay Zoom Marketplace application. Use it to understand what each document says, why Zoom asked for it, and what you should know if questioned about any of them.

---

## Overview: What Zoom Required

Zoom's Marketplace review requires two categories of security documentation:

**Mandatory (all 3 required):**
1. SSDLC Document
2. SAST Scan Results
3. DAST Scan Results

**Pick 3 of 5 (we chose the first three):**
1. Penetration Test Executive Summary (submitted)
2. Vulnerability Management Procedures (submitted)
3. Infrastructure/Dependency Management Policy (submitted)
4. ~~Security Policy~~ (not submitted)
5. ~~Incident Management & Response Policy~~ (not submitted)

---

## Document 1: SSDLC Document

### What it is
SSDLC stands for **Secure Software Development Lifecycle**. This is a policy document — it describes *how* you build software securely, not the results of any specific test.

### Why Zoom wants it
Zoom wants to know that security is baked into your development process, not just an afterthought. They want to see that you think about security at every stage: design, coding, testing, deployment, and maintenance.

### What our document says
- **Design phase:** We do threat modeling (thinking about what could go wrong — XSS, token leakage, data exfiltration, man-in-the-middle attacks). We follow the principle of least privilege (only requesting the minimum Zoom SDK permissions we need).
- **Coding phase:** We follow OWASP Top 10 guidelines. We validate all user inputs (URL, label, size, opacity, position). We never hardcode secrets — they live in environment variables. We set security headers (HSTS, CSP, X-Content-Type-Options, Referrer-Policy).
- **Code review:** All changes are reviewed before merging, with specific attention to OAuth changes, input handling, security headers, and new dependencies.
- **Testing:** We run SAST (Semgrep), dependency scanning (npm audit), and DAST before releases.
- **Deployment:** Hosted on Vercel with HTTPS enforced, environment isolation for secrets, serverless functions for OAuth, and no database (no user data stored).
- **Incident response:** Critical vulnerabilities patched immediately, high within next release, medium/low tracked and scheduled.
- **Data handling:** The app does NOT collect, store, or transmit any personal user data. OAuth tokens are exchanged but never stored. QR configurations exist only in client memory.

### Key terms to know
- **OWASP Top 10** — The 10 most critical web application security risks (injection, broken auth, XSS, etc.)
- **Threat modeling** — The process of identifying potential security threats during the design phase
- **Principle of least privilege** — Only requesting/granting the minimum permissions needed
- **HSTS** — HTTP Strict Transport Security; forces browsers to use HTTPS
- **CSP** — Content Security Policy; controls what resources the browser is allowed to load

---

## Document 2: SAST Report

### What it is
SAST stands for **Static Application Security Testing**. This means scanning your *source code* for security vulnerabilities *without running the app*. Think of it like a spell-checker but for security bugs.

### Why Zoom wants it
Zoom wants proof that you've scanned your code for common vulnerabilities (injection flaws, XSS, insecure configurations, etc.) and that you've addressed any findings.

### What we did
- **Tool used:** Semgrep v1.155.0 (open-source, widely respected SAST tool)
- **Rulesets applied:** 5 different rulesets — `auto` (general), `p/javascript`, `p/nodejs`, `p/owasp-top-ten`, `p/xss`
- **Files scanned:** 18 files (all source code; excluded `node_modules/` and `dist/`)
- **Also ran:** `npm audit` to check all dependencies for known vulnerabilities

### Results
- **Semgrep findings: 0** — No vulnerabilities found in any source code file across all 5 rulesets
- **npm audit findings: 0** — No known vulnerabilities in any of our 3 production dependencies

### What the report also highlights
- Security controls we already have in place (security headers, OAuth best practices, input validation)
- Three hardening recommendations (not vulnerabilities, just "nice to have"):
  1. CSP uses `unsafe-inline`/`unsafe-eval` — required by Zoom SDK, accepted trade-off
  2. Could add URL format validation on the QR URL input
  3. CORS is `*` but only GET/OPTIONS are allowed, so risk is minimal

### Key terms to know
- **Semgrep** — An open-source static analysis tool that searches code for patterns matching known vulnerability types
- **npm audit** — Built-in Node.js command that checks your dependencies against a database of known vulnerabilities
- **Ruleset** — A collection of security rules that Semgrep checks your code against
- **Transitive dependency** — A dependency of your dependency (e.g., if Express uses package X, then X is a transitive dependency)

---

## Document 3: DAST Report

### What it is
DAST stands for **Dynamic Application Security Testing**. Unlike SAST (which reads code), DAST tests your *running application* by sending real requests to it and analyzing the responses. It tests what an attacker would actually see.

### Why Zoom wants it
Zoom wants proof that your live, deployed application is secure — not just the source code, but the actual running system (TLS, headers, error handling, access controls).

### What we did
We tested the live site at `https://zoom-overlay-app.vercel.app` by:
- Checking TLS/SSL configuration (protocol version, cipher, certificate)
- Verifying all security headers are present and correct
- Testing every HTTP method (GET, POST, PUT, DELETE, OPTIONS)
- Trying to access sensitive files (`.env`, `.git/config`, `server.js`, `package.json`)
- Attempting directory traversal attacks (`../../etc/passwd`)
- Injecting XSS payloads into the OAuth callback parameter
- Testing HTTP-to-HTTPS redirect behavior
- Checking if deprecated TLS versions (1.0, 1.1) are accepted

### Results
- **Critical/High/Medium findings: 0**
- **Low findings: 2** (both are minor hardening suggestions, not vulnerabilities):
  1. Missing `X-Frame-Options` header — but our app is *designed* to run in a Zoom iframe, so adding this would break it
  2. Missing `Permissions-Policy` header — our app doesn't use camera/mic/geo directly (Zoom SDK handles that)

### Key things that passed
- **TLS:** Only TLSv1.3 accepted (the latest and most secure). TLS 1.0 and 1.1 are rejected.
- **Certificate:** Valid, issued by Google Trust Services, RSA 2048-bit
- **HTTP methods:** Only GET and OPTIONS work. POST/PUT/DELETE all return 405 (blocked).
- **Sensitive files:** All attempts to access `.env`, `.git`, source code, etc. return the SPA fallback (index.html). Nothing is exposed.
- **XSS:** Injecting `<script>` tags into the OAuth parameter doesn't reflect them back — just returns a generic error.
- **Directory traversal:** Both regular and URL-encoded traversal attempts are blocked.
- **OWASP Top 10:** Passed all 10 categories (A01 through A10).

### Key terms to know
- **TLSv1.3** — The latest version of Transport Layer Security; encrypts data between browser and server
- **HSTS preload** — Tells browsers to *always* use HTTPS, even on the first visit
- **405 Method Not Allowed** — HTTP response saying "this method isn't supported here" (good — means we block unsafe methods)
- **SPA fallback** — When a URL doesn't match a real file, the server returns index.html instead (standard for single-page apps). This is why sensitive file requests don't leak data.
- **Directory traversal** — An attack where someone tries to access files outside the web root using `../` in the URL

---

## Document 4: Penetration Test Executive Summary

### What it is
A penetration test (pen test) simulates a real attacker trying to break into your application. The executive summary is a high-level overview of what was tested and what was found, written for non-technical stakeholders.

### Why Zoom wants it
Zoom wants evidence that someone has actively *tried* to hack your app and documented the results. This goes beyond automated scanning — it includes manual attack scenarios.

### What our document says
- **Test type:** Black-box (testing from the outside, like a real attacker)
- **Methodology:** OWASP Testing Guide v4.2
- **Overall risk rating: LOW**
- **10 attack scenarios were tested**, all blocked:

| # | What we tried | What happened |
|---|---------------|---------------|
| 1 | Steal credentials via `.env`/`.git` URLs | Blocked — files not served |
| 2 | XSS via OAuth parameter | Blocked — input not reflected |
| 3 | Access source code via URL | Blocked — SPA fallback |
| 4 | Directory traversal | Blocked — Vercel rejects it |
| 5 | Use unsafe HTTP methods | Blocked — 405 returned |
| 6 | Bypass controls via header injection | No effect |
| 7 | Downgrade TLS to 1.0/1.1 | Blocked — only 1.3 accepted |
| 8 | Intercept via plain HTTP | Blocked — 308 redirect + HSTS |
| 9 | Exploit dependency vulnerabilities | None found |
| 10 | Exploit code vulnerabilities | None found |

### Architecture advantages highlighted
- No database = no SQL injection risk
- No user data stored = nothing to breach
- No persistent auth tokens = nothing to steal
- Serverless = process isolation
- Only 3 dependencies = minimal supply chain risk
- Client-side QR generation = no server-side user input processing

### Key terms to know
- **Black-box testing** — Testing without access to source code (simulates external attacker)
- **CVSS** — Common Vulnerability Scoring System; standardized way to rate vulnerability severity (0-10)
- **308 Permanent Redirect** — HTTP response that permanently sends HTTP traffic to HTTPS

---

## Document 5: Vulnerability Management Procedures

### What it is
A process document describing how you find, assess, prioritize, and fix security vulnerabilities on an ongoing basis. Not about one specific scan — it's about your *ongoing process*.

### Why Zoom wants it
Zoom wants to know that you don't just scan once and forget about it. They want to see that you have a repeatable process for catching and fixing vulnerabilities over time.

### What our document says

**How we find vulnerabilities:**
- SAST (Semgrep) — every release
- Dependency scanning (npm audit) — every release + weekly
- DAST — before marketplace submissions + quarterly
- Code reviews — every change
- External sources — npm advisories, CVE databases, Zoom developer announcements

**How we classify severity (CVSS v3.1):**
- Critical (9.0-10.0): Remote exploit, no user interaction, full compromise
- High (7.0-8.9): Minimal effort to exploit, significant impact
- Medium (4.0-6.9): Specific conditions needed
- Low (0.1-3.9): Hard to exploit, minimal impact
- Informational (0.0): Best practice suggestion

**How fast we fix things:**
- Critical: Acknowledge in 4 hours, patch in 24 hours
- High: Acknowledge in 24 hours, patch in 72 hours
- Medium: Next release cycle
- Low: As capacity allows

**Fix workflow:** Identify > Triage > Assign > Fix > Verify > Deploy > Document

**Current status:** 0 open critical/high/medium. 2 open low (the missing headers from the DAST report).

### Key terms to know
- **CVSS v3.1** — The current standard for scoring vulnerability severity
- **Triage** — The process of assessing and prioritizing a vulnerability when it's first discovered
- **SLA (Service Level Agreement)** — The committed response/fix timeframes for each severity level
- **Accepted risk** — When you knowingly choose not to fix something because the risk is minimal and/or a fix would break functionality

---

## Document 6: Infrastructure & Dependency Management Policy

### What it is
A document describing how you manage your hosting infrastructure, deployment pipeline, secrets, and third-party packages.

### Why Zoom wants it
Zoom wants to know that your app is deployed securely and that you're managing your supply chain (dependencies) responsibly.

### What our document says

**Infrastructure:**
- Hosted on **Vercel** (SOC 2 Type II compliant)
- Static assets served via global CDN
- OAuth callback runs as an isolated serverless function
- TLS certificates from Google Trust Services, auto-renewed
- Source code on GitHub with branch protection

**Access control:**
- Environment variables managed via Vercel dashboard (restricted access)
- Private GitHub repo with branch protection
- Vercel dashboard: SSO/2FA enforced

**Deployment security:**
- Builds run in Vercel's isolated environment
- No SSH/shell access (serverless)
- Immutable deployments (each deploy is a snapshot)
- Instant rollback capability
- Preview deployments for PRs

**Secret management:**
- `ZOOM_CLIENT_ID` and `ZOOM_CLIENT_SECRET` stored as Vercel env vars
- Never committed to code
- `.env` in `.gitignore`
- `.env.example` has placeholder values only
- Encrypted at rest and in transit

**Dependencies (only 4 total):**
- `@zoom/appssdk` (0.16.25) — Zoom SDK
- `express` (5.1.0) — HTTP server
- `qrcode` (1.5.4) — QR generation
- `vite` (6.0.0) — Build tool (dev only)

**Dependency rules:**
- Must be necessary, actively maintained, widely used, permissive license, good security record, minimal transitive deps
- Patch updates: applied promptly
- Minor updates: within 2 weeks
- Major updates: within 1 month after review
- Zoom SDK updates: within 1 week

**Business continuity:**
- Vercel outage: globally distributed, 99.99%+ uptime
- Deployment failure: instant rollback
- Dependency compromise: lock file ensures known-good versions
- Credential compromise: rotate immediately via Vercel dashboard

### Key terms to know
- **SOC 2 Type II** — A security certification that audits a company's controls over time (Vercel has this)
- **Immutable deployment** — Once deployed, the files can't be changed; you deploy a new version instead
- **Lock file (package-lock.json)** — Pins exact dependency versions so builds are reproducible and can't be tampered with
- **Supply chain attack** — When an attacker compromises a dependency you use, so malicious code gets into your app
- **DNSSEC** — Security extension for DNS that prevents DNS spoofing attacks

---

## Quick Reference: If Zoom Asks Questions

**"How do you handle secrets?"**
Environment variables on Vercel, never in code, `.env` in `.gitignore`, encrypted at rest and in transit.

**"What happens if a critical vulnerability is found?"**
Acknowledged within 4 hours, patched and deployed within 24 hours.

**"Why is your CSP permissive?"**
The Zoom Apps SDK requires `unsafe-inline` and `unsafe-eval` to function. This is a documented, accepted trade-off for all Zoom Marketplace apps.

**"Do you store user data?"**
No. Zero data persistence. OAuth tokens are exchanged but not stored. QR configurations live only in client memory during the meeting session.

**"What scanning tools do you use?"**
Semgrep (SAST), npm audit (dependencies), manual DAST testing against the live application.

**"How often do you scan?"**
Every release for SAST and dependencies. Quarterly and before marketplace submissions for DAST.

**"What are your dependencies?"**
Only 3 production dependencies: Zoom's own SDK, Express, and a QR code library. All actively maintained, all with permissive licenses, all with 0 known vulnerabilities.

**"What's your deployment platform?"**
Vercel — SOC 2 Type II compliant, serverless, automatic HTTPS, global CDN, immutable deployments.
