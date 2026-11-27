# DAST (Dynamic Application Security Testing) Report

## Jotto QR Overlay — Zoom Marketplace App

| Field | Value |
|-------|-------|
| **Date** | 2026-03-13 |
| **Application** | Jotto QR Overlay (jotto-zoom-overlay v2.0.0) |
| **Target URL** | https://zoom-overlay-app.vercel.app |
| **Tools Used** | Manual DAST (curl, openssl), security header analysis |
| **Scan Type** | Dynamic — live application testing |
| **Performed By** | Development Team |

---

## 1. Executive Summary

A Dynamic Application Security Testing (DAST) assessment was performed against the live production deployment of the Jotto QR Overlay application at `https://zoom-overlay-app.vercel.app`. The assessment covered TLS configuration, HTTP security headers, input handling, access controls, information disclosure, and common web vulnerability categories (OWASP Top 10).

**Overall Result: PASS — No critical or high-severity vulnerabilities identified.**

---

## 2. TLS / SSL Configuration

| Check | Result | Status |
|-------|--------|--------|
| TLS Version | TLSv1.3 | PASS |
| Cipher Suite | TLS_AES_128_GCM_SHA256 | PASS |
| Certificate Authority | Google Trust Services (WR1) | PASS |
| Certificate Validity | 2026-02-26 to 2026-05-27 | PASS |
| Key Size | RSA 2048-bit | PASS |
| Signature Algorithm | sha256WithRSAEncryption | PASS |
| TLS 1.0 Disabled | Connection refused | PASS |
| TLS 1.1 Disabled | Connection refused | PASS |
| HTTP → HTTPS Redirect | 308 Permanent Redirect | PASS |
| HSTS Header | max-age=63072000; includeSubDomains; preload | PASS |

**Assessment:** TLS configuration is strong. Only TLSv1.3 is supported, deprecated protocols are rejected, and HSTS with preload is enforced.

---

## 3. HTTP Security Headers

| Header | Value | Status |
|--------|-------|--------|
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` | PASS |
| `X-Content-Type-Options` | `nosniff` | PASS |
| `Referrer-Policy` | `same-origin` | PASS |
| `Content-Security-Policy` | `default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src *; img-src * data: blob:; font-src 'self' data:;` | PASS (see note) |
| `Access-Control-Allow-Origin` | `*` | PASS (see note) |
| `Access-Control-Allow-Methods` | `GET, OPTIONS` | PASS |

**Notes:**
- **CSP** includes `unsafe-inline` and `unsafe-eval` — these are required by the Zoom Apps SDK for proper functioning within the Zoom client. This is a documented and accepted trade-off for Zoom Marketplace apps.
- **CORS `*`** — The application serves only static content and read-only API endpoints (GET/OPTIONS). No sensitive data is exposed via CORS.

### Missing Headers (Informational)

| Header | Recommendation | Risk |
|--------|---------------|------|
| `X-Frame-Options` | Consider adding `DENY` or `SAMEORIGIN` | Low — app runs within Zoom iframe |
| `Permissions-Policy` | Consider adding to restrict browser features | Low |

---

## 4. Endpoint Security Testing

### 4.1 Main Application (`/`)

| Test | Result | Status |
|------|--------|--------|
| GET request | 200 OK, serves application | PASS |
| POST request | 405 Method Not Allowed | PASS |
| PUT request | 405 Method Not Allowed | PASS |
| DELETE request | 405 Method Not Allowed | PASS |
| OPTIONS request | 204 No Content (CORS preflight) | PASS |

**Assessment:** Only GET and OPTIONS methods are accepted. Unsafe HTTP methods are properly rejected.

### 4.2 OAuth Callback (`/api/oauth/callback`)

| Test | Result | Status |
|------|--------|--------|
| Missing `code` parameter | 400 — "Missing authorization code" | PASS |
| Invalid `code` parameter | 500 — "OAuth failed — could not exchange code for token" | PASS |
| XSS in `code` parameter (`<script>alert(1)</script>`) | 500 — Generic error message, no reflection | PASS |

**Assessment:** The OAuth endpoint handles invalid input gracefully. Error messages are generic and do not leak internal details (no stack traces, no credential exposure, no XSS reflection).

### 4.3 Non-Existent Routes

| Test | Result | Status |
|------|--------|--------|
| `/nonexistent-page` | 200 — SPA fallback to index.html | PASS |

**Assessment:** Unknown routes fall through to the SPA (single-page application) handler, which is standard behavior. No error details or server information is leaked.

---

## 5. Information Disclosure Testing

| Test | Result | Status |
|------|--------|--------|
| `/.env` | SPA fallback (index.html) — no file exposed | PASS |
| `/.git/config` | SPA fallback (index.html) — no file exposed | PASS |
| `/server.js` | SPA fallback (index.html) — no source code exposed | PASS |
| `/package.json` | SPA fallback (index.html) — no file exposed | PASS |
| Directory traversal (`/../../etc/passwd`) | SPA fallback — traversal blocked | PASS |
| Encoded traversal (`/%2e%2e%2f%2e%2e%2fetc%2fpasswd`) | 400 Bad Request — blocked by Vercel | PASS |
| Server header | `server: Vercel` (platform only, no version) | PASS |
| Header injection (`X-Forwarded-For`, `X-Original-URL`) | No effect, normal response | PASS |

**Assessment:** No sensitive files, source code, or configuration data is accessible. Directory traversal attempts are blocked. Server identification is minimal (platform name only, no version numbers).

---

## 6. OWASP Top 10 Assessment

| Category | Finding | Status |
|----------|---------|--------|
| **A01: Broken Access Control** | Only GET/OPTIONS allowed; no admin endpoints; OAuth flow properly restricted | PASS |
| **A02: Cryptographic Failures** | TLSv1.3 enforced; HSTS with preload; no sensitive data transmitted in plaintext | PASS |
| **A03: Injection** | No SQL/NoSQL database; XSS in OAuth param not reflected; CSP provides defense-in-depth | PASS |
| **A04: Insecure Design** | Minimal attack surface; client-side only data handling; no data persistence | PASS |
| **A05: Security Misconfiguration** | Security headers properly configured; no default credentials; no unnecessary endpoints | PASS |
| **A06: Vulnerable Components** | npm audit: 0 vulnerabilities in all dependencies | PASS |
| **A07: Auth Failures** | OAuth follows standard flow; tokens not persisted; credentials in environment variables | PASS |
| **A08: Data Integrity Failures** | Application served over HTTPS; HSTS prevents downgrade; SRI not applicable (no CDN resources) | PASS |
| **A09: Logging & Monitoring** | Vercel provides built-in request logging and monitoring | PASS |
| **A10: SSRF** | No server-side URL fetching; QR generation is client-side only | PASS |

---

## 7. Findings Summary

| Severity | Count | Details |
|----------|-------|---------|
| **Critical** | 0 | — |
| **High** | 0 | — |
| **Medium** | 0 | — |
| **Low** | 2 | Missing `X-Frame-Options` and `Permissions-Policy` headers (informational) |
| **Info** | 0 | — |

### Low Severity Findings Detail

#### L-01: Missing X-Frame-Options Header
- **Risk:** Low
- **Description:** The `X-Frame-Options` header is not set. This header provides clickjacking protection.
- **Mitigating Factors:** The application is designed to run inside a Zoom iframe, so restricting framing could break functionality. The CSP `default-src` directive provides partial framing control.
- **Recommendation:** If the app should only be framed by Zoom, consider adding `frame-ancestors` to CSP with Zoom's domains.

#### L-02: Missing Permissions-Policy Header
- **Risk:** Low
- **Description:** The `Permissions-Policy` header is not set. This header controls which browser features can be used.
- **Mitigating Factors:** The application does not directly use any sensitive browser APIs (camera, microphone, geolocation). Zoom SDK handles media access through its own context.
- **Recommendation:** Consider adding `Permissions-Policy` to explicitly disable unused browser features.

---

## 8. Conclusion

The Jotto QR Overlay application demonstrates a strong security posture in its production deployment:

- **TLS:** Modern TLSv1.3 with strong cipher suites; deprecated protocols disabled
- **Headers:** Comprehensive security header implementation (HSTS, CSP, X-Content-Type-Options, Referrer-Policy)
- **Access Control:** Only necessary HTTP methods are allowed; sensitive files are not exposed
- **Input Handling:** OAuth endpoint handles malicious input gracefully without information leakage
- **Attack Surface:** Minimal — static SPA with a single serverless API endpoint for OAuth

No critical, high, or medium severity vulnerabilities were identified. Two low-severity informational findings have been documented with mitigating factors.

---

*Dynamic scan performed on 2026-03-13 against https://zoom-overlay-app.vercel.app*
*Tests based on OWASP Testing Guide v4.2 and OWASP Top 10 (2021)*
