# SAST (Static Application Security Testing) Report

## Jotto QR Overlay — Zoom Marketplace App

| Field | Value |
|-------|-------|
| **Date** | 2026-03-13 |
| **Application** | Jotto QR Overlay (jotto-zoom-overlay v2.0.0) |
| **Tool** | Semgrep v1.155.0 (OSS Engine) |
| **Rulesets Applied** | `auto`, `p/javascript`, `p/nodejs`, `p/owasp-top-ten`, `p/xss` |
| **Scan Type** | Full source code — static analysis |
| **Performed By** | Development Team |

---

## Scope

All application source code was scanned, excluding build output (`dist/`) and third-party dependencies (`node_modules/`).

### Files Scanned (18 total)

| File | Type |
|------|------|
| `server.js` | Express server |
| `src/main.js` | Main application logic |
| `src/camera.js` | Camera view handler |
| `api/oauth/callback.js` | OAuth token exchange |
| `vite.config.js` | Build configuration |
| `index.html` | Main HTML entry |
| `camera.html` | Camera overlay HTML |
| `vercel.json` | Deployment configuration |
| `package.json` | Package manifest |
| `src/styles.css` | Styles |
| `.env.example` | Environment template |
| `.gitignore` | Git ignore rules |
| `public/jotto-logo-r.svg` | Static asset |
| `architecture.html` | Architecture diagram |
| `README.md` | Documentation |
| `CAMERA-MODE-ISSUE.md` | Issue documentation |
| `.vercel/project.json` | Vercel metadata |
| `.vercel/README.txt` | Vercel metadata |

---

## Results Summary

| Severity | Count |
|----------|-------|
| **Critical** | 0 |
| **High** | 0 |
| **Medium** | 0 |
| **Low** | 0 |
| **Info** | 0 |
| **Total Findings** | **0** |

**No vulnerabilities were identified by Semgrep across any of the applied rulesets.**

---

## Dependency Audit (npm audit)

| Severity | Count |
|----------|-------|
| **Critical** | 0 |
| **High** | 0 |
| **Moderate** | 0 |
| **Low** | 0 |
| **Total Vulnerabilities** | **0** |

All 3 direct dependencies and their transitive dependencies are free of known vulnerabilities:
- `@zoom/appssdk` v0.16.25
- `express` v5.1.0
- `qrcode` v1.5.4

---

## Security Controls Identified

The following security measures were observed during static analysis:

### 1. HTTP Security Headers (server.js, vite.config.js, vercel.json)
- **Strict-Transport-Security** — HSTS with 2-year max-age, includeSubDomains, preload
- **X-Content-Type-Options** — nosniff
- **Content-Security-Policy** — Restricts script/style sources (with necessary Zoom SDK exceptions)
- **Referrer-Policy** — same-origin
- **CORS** — Limited to GET and OPTIONS methods

### 2. OAuth Implementation (api/oauth/callback.js)
- Authorization code exchange follows OAuth 2.0 standard flow
- Client credentials stored in environment variables (not hardcoded)
- Access tokens are not persisted after exchange
- Error handling returns appropriate HTTP status codes

### 3. Input Handling (src/main.js)
- QR label input is length-limited (40 characters)
- Position values are clamped to valid percentage ranges
- Size and opacity constrained to defined min/max ranges

---

## Recommendations

While no vulnerabilities were found, the following hardening measures are noted:

1. **CSP Policy** — `unsafe-inline` and `unsafe-eval` are present in CSP but are required by the Zoom Apps SDK. This is an accepted risk documented by Zoom's SDK requirements.
2. **URL Input** — Consider adding URL format validation to the QR URL input field.
3. **CORS** — `Access-Control-Allow-Origin: *` is permissive but necessary for Zoom meeting cross-origin context.

---

## Conclusion

The Jotto QR Overlay application passed all SAST checks with zero findings across multiple security-focused rulesets. The codebase demonstrates adherence to secure coding practices including proper use of security headers, environment-based secret management, and input constraints.

---

*Report generated using Semgrep v1.155.0 with rulesets: auto, p/javascript, p/nodejs, p/owasp-top-ten, p/xss*
*Raw scan data available in: `sast-semgrep-report.json` and `npm-audit-report.json`*
