# Penetration Test — Executive Summary

## Jotto QR Overlay — Zoom Marketplace App

| Field | Value |
|-------|-------|
| **Date** | 2026-03-13 |
| **Application** | Jotto QR Overlay (jotto-zoom-overlay v2.0.0) |
| **Target** | https://zoom-overlay-app.vercel.app |
| **Test Type** | Application-level penetration test (black-box) |
| **Performed By** | Jotto Development & Security Team |

---

## 1. Objective

The objective of this penetration test was to identify exploitable security vulnerabilities in the Jotto QR Overlay application prior to Zoom Marketplace production submission. The assessment covered the application's public-facing attack surface, including its web interface, API endpoints, TLS configuration, and client-side security controls.

---

## 2. Scope

| In Scope | Details |
|----------|---------|
| Web Application | https://zoom-overlay-app.vercel.app |
| API Endpoints | `/api/oauth/callback` |
| Static Assets | JavaScript bundles, CSS, SVG assets |
| TLS/SSL | Certificate, protocol versions, cipher suites |
| HTTP Security | Headers, CORS, method enforcement |

| Out of Scope | Reason |
|--------------|--------|
| Zoom SDK / Zoom infrastructure | Third-party; governed by Zoom's own security program |
| Vercel platform infrastructure | Third-party; governed by Vercel's SOC 2 Type II compliance |
| Social engineering | Not applicable to this application type |
| Physical security | Cloud-hosted, no physical component |

---

## 3. Methodology

Testing was conducted following the **OWASP Testing Guide v4.2** methodology and aligned with the **OWASP Top 10 (2021)** vulnerability categories. The assessment included:

- **Reconnaissance** — Endpoint enumeration, technology fingerprinting, header analysis
- **Authentication & Authorization Testing** — OAuth flow analysis, access control verification
- **Input Validation Testing** — Injection attacks (XSS, path traversal, parameter tampering)
- **Configuration & Deployment Testing** — TLS analysis, security headers, sensitive file exposure, HTTP method testing
- **Information Disclosure Testing** — Error handling, source code exposure, server information leakage
- **Static Analysis** — Source code review using Semgrep with OWASP and language-specific rulesets
- **Dependency Analysis** — Third-party library vulnerability scanning via npm audit

---

## 4. Findings Summary

| Severity | Count |
|----------|-------|
| **Critical** | 0 |
| **High** | 0 |
| **Medium** | 0 |
| **Low** | 2 |
| **Informational** | 0 |

### Overall Risk Rating: **LOW**

The application demonstrates a strong security posture. No exploitable vulnerabilities were identified. Two low-severity findings are documented as hardening recommendations.

---

## 5. Key Findings

### 5.1 Positive Findings (Controls Working as Expected)

| Area | Result |
|------|--------|
| **TLS Configuration** | TLSv1.3 only; TLS 1.0 and 1.1 rejected; strong cipher suite (AES-128-GCM) |
| **HSTS** | Enabled with 2-year max-age, includeSubDomains, and preload |
| **HTTP Methods** | Only GET and OPTIONS accepted; POST, PUT, DELETE return 405 |
| **Sensitive File Exposure** | `.env`, `.git/config`, `server.js`, `package.json` — all inaccessible |
| **Directory Traversal** | Both standard and encoded traversal attempts blocked |
| **XSS via Parameters** | Malicious input in OAuth `code` parameter not reflected in response |
| **OAuth Error Handling** | Generic error messages; no stack traces or credential leakage |
| **HTTP to HTTPS** | Automatic 308 redirect enforced |
| **Source Code** | Server-side source files not accessible via web |
| **Dependency Vulnerabilities** | 0 known vulnerabilities across all dependencies |
| **Static Analysis** | 0 findings across 5 security rulesets (Semgrep) |

### 5.2 Low-Severity Findings

#### L-01: X-Frame-Options Header Not Set
- **Severity:** Low
- **CVSS:** 2.1
- **Description:** The application does not set the `X-Frame-Options` header, which provides clickjacking protection in legacy browsers.
- **Impact:** Minimal — the application is designed to operate within a Zoom iframe. Modern clickjacking protection is provided by CSP directives.
- **Recommendation:** Add `frame-ancestors` directive to CSP specifying Zoom's domains, providing equivalent protection without breaking Zoom integration.

#### L-02: Permissions-Policy Header Not Set
- **Severity:** Low
- **CVSS:** 1.8
- **Description:** The `Permissions-Policy` header is not configured, meaning browser feature restrictions are not explicitly declared.
- **Impact:** Minimal — the application does not use sensitive browser APIs (camera, microphone, geolocation) directly. Media access is handled by the Zoom SDK in its own security context.
- **Recommendation:** Add `Permissions-Policy` header to explicitly disable unused browser features as a defense-in-depth measure.

---

## 6. Attack Scenarios Tested

| # | Attack Scenario | Technique | Result |
|---|----------------|-----------|--------|
| 1 | Steal server-side credentials | Access `.env`, `.git/config` via URL | **Blocked** — SPA fallback, files not served |
| 2 | Execute XSS via OAuth parameter | Inject `<script>` tag in `code` param | **Blocked** — Input not reflected; generic error returned |
| 3 | Access server source code | Request `server.js`, `package.json` directly | **Blocked** — SPA fallback, source not exposed |
| 4 | Path traversal to system files | `../../etc/passwd` and encoded variants | **Blocked** — Vercel rejects traversal |
| 5 | Exploit unsafe HTTP methods | Send POST, PUT, DELETE requests | **Blocked** — 405 Method Not Allowed |
| 6 | Bypass access controls via headers | `X-Forwarded-For`, `X-Original-URL` injection | **No effect** — Standard response returned |
| 7 | Downgrade TLS connection | Attempt TLS 1.0 / TLS 1.1 handshake | **Blocked** — Only TLSv1.3 accepted |
| 8 | Intercept HTTP traffic | Access site via plain HTTP | **Blocked** — 308 redirect to HTTPS; HSTS enforced |
| 9 | Exploit dependency vulnerabilities | npm audit scan | **None found** — 0 vulnerabilities |
| 10 | Exploit source code vulnerabilities | Semgrep SAST scan (5 rulesets) | **None found** — 0 findings |

---

## 7. Architecture Security Assessment

The application's architecture inherently minimizes its attack surface:

- **No database** — No SQL/NoSQL injection risk; no stored data to breach
- **No user data storage** — QR configurations exist only in client memory during the meeting session
- **No persistent authentication** — OAuth tokens are exchanged for installation only, not stored
- **Serverless deployment** — Vercel's serverless functions provide process isolation and automatic scaling
- **Minimal dependencies** — Only 3 production packages, all actively maintained
- **Client-side rendering** — QR generation occurs entirely in the browser; no server-side processing of user input

---

## 8. Conclusion

The Jotto QR Overlay application has a **low risk profile** with no exploitable vulnerabilities identified during testing. The application benefits from a minimal attack surface, strong TLS configuration, comprehensive security headers, and a secure deployment platform.

The two low-severity findings are hardening recommendations that do not represent immediate risk. Both are documented for future implementation.

**The application is suitable for production deployment on the Zoom Marketplace from a security perspective.**

---

*Test conducted on 2026-03-13 following OWASP Testing Guide v4.2*
*Full technical details available in SAST-Report.pdf and DAST-Report.pdf*
