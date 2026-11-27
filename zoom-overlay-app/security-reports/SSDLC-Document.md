# Secure Software Development Lifecycle (SSDLC) Document

## Jotto QR Overlay — Zoom Marketplace App

| Field | Value |
|-------|-------|
| **Document Version** | 1.0 |
| **Date** | 2026-03-13 |
| **Application** | Jotto QR Overlay (jotto-zoom-overlay v2.0.0) |
| **Owner** | Jotto Development Team |

---

## 1. Overview

This document describes the Secure Software Development Lifecycle (SSDLC) practices followed in the development, deployment, and maintenance of the Jotto QR Overlay application for the Zoom Marketplace.

The Jotto QR Overlay is a Zoom Meeting App that allows users to overlay configurable QR codes on their video feed during meetings using the Zoom Layers API. The application is built with JavaScript (Vite + Express) and deployed on Vercel.

---

## 2. SSDLC Phases

### 2.1 Requirements & Design

- **Security requirements** are identified at the start of each feature or change. These include data handling requirements, authentication/authorization needs, and compliance with Zoom Marketplace security policies.
- **Threat modeling** is performed for features that handle user input, external API communication, or authentication flows. Key threats considered include:
  - Cross-Site Scripting (XSS) via user-provided QR URLs or labels
  - OAuth token leakage or misuse
  - Cross-origin data exfiltration
  - Man-in-the-middle attacks on API communication
- **Principle of least privilege** is applied — the application requests only the minimum Zoom SDK permissions required for overlay functionality.

### 2.2 Secure Coding Practices

The development team adheres to the following secure coding standards:

- **OWASP Top 10** awareness and mitigation
- **Input validation** — All user inputs (URL, label, size, opacity, position) are constrained with type checks, length limits, and range clamping
- **No hardcoded secrets** — All credentials (Zoom Client ID, Client Secret) are stored in environment variables and never committed to source control
- **Security headers** — Comprehensive HTTP security headers are configured at the application level (server.js), build tool level (vite.config.js), and deployment level (vercel.json):
  - Strict-Transport-Security (HSTS)
  - Content-Security-Policy (CSP)
  - X-Content-Type-Options
  - Referrer-Policy
- **Dependency management** — Only well-maintained, widely-used packages from npm are used. The dependency footprint is intentionally minimal (3 production dependencies).
- **Content Security Policy** — CSP is configured to restrict script and style sources. Where relaxations are necessary (e.g., `unsafe-inline` for Zoom SDK compatibility), they are documented and accepted as required trade-offs.

### 2.3 Code Review

- All code changes are reviewed before being merged to the main branch
- Reviews include assessment of security implications, particularly for:
  - Changes to authentication/OAuth flows
  - Modifications to input handling or rendering logic
  - Updates to security headers or CSP directives
  - Addition of new dependencies

### 2.4 Security Testing

#### Static Application Security Testing (SAST)
- **Tool:** Semgrep (v1.155.0)
- **Rulesets:** `auto`, `p/javascript`, `p/nodejs`, `p/owasp-top-ten`, `p/xss`
- **Frequency:** Run before each release and on significant code changes
- **Coverage:** All application source code (excluding build artifacts and third-party dependencies)
- **Current Status:** 0 findings (see SAST-Report.md)

#### Dependency Vulnerability Scanning
- **Tool:** npm audit
- **Frequency:** Run before each release and periodically during development
- **Coverage:** All direct and transitive dependencies
- **Current Status:** 0 known vulnerabilities

#### Dynamic Application Security Testing (DAST)
- **Tool:** OWASP ZAP
- **Frequency:** Run before marketplace submissions and major releases
- **Coverage:** All publicly accessible endpoints and application flows
- **Current Status:** See DAST-Report.md

### 2.5 Deployment Security

- **Platform:** Vercel (managed hosting with built-in DDoS protection, automatic HTTPS, and edge network)
- **HTTPS enforced** — HSTS with preload ensures all connections use TLS
- **Environment isolation** — Secrets are managed through Vercel environment variables, separate from source code
- **Serverless functions** — OAuth callback runs as an isolated serverless function with no persistent state
- **No database** — The application does not store user data; QR configurations exist only in the client session

### 2.6 Incident Response

- Security vulnerabilities reported through the development team's communication channels are triaged within 24 hours
- Critical vulnerabilities are patched and deployed as hotfixes
- Dependency vulnerabilities flagged by `npm audit` are assessed and remediated based on severity:
  - **Critical/High:** Patched immediately
  - **Medium:** Patched within the next release cycle
  - **Low:** Assessed and tracked for future remediation

### 2.7 Maintenance & Monitoring

- Dependencies are regularly updated to incorporate security patches
- Zoom SDK updates are evaluated and adopted to ensure compatibility and security
- Application logs on Vercel are monitored for anomalous activity
- Security headers and CSP configuration are reviewed when adding new features or integrations

---

## 3. Data Handling

| Data Type | Handling |
|-----------|----------|
| **Zoom OAuth tokens** | Exchanged server-side during installation; not stored or persisted |
| **QR URL / Label** | User-provided, client-side only; not transmitted to any server |
| **Meeting context** | Read-only via Zoom SDK; used for rendering context detection |
| **User video** | Accessed only through Zoom SDK Layers API; never captured or stored |
| **Credentials** | Stored in environment variables; never in source code |

**The application does not collect, store, or transmit any personal user data.**

---

## 4. Third-Party Dependencies

| Package | Version | Purpose | Maintained |
|---------|---------|---------|------------|
| `@zoom/appssdk` | 0.16.25 | Zoom meeting integration | Yes (Zoom) |
| `express` | 5.1.0 | HTTP server | Yes (OpenJS Foundation) |
| `qrcode` | 1.5.4 | QR code generation | Yes |
| `vite` | 6.0.0 | Build tool (dev only) | Yes (Evan You / Vite team) |

All dependencies are sourced from the npm public registry and are subject to vulnerability scanning via `npm audit`.

---

## 5. Compliance

This SSDLC aligns with:
- **OWASP Secure Software Development Lifecycle** guidelines
- **Zoom Marketplace Security Requirements** for app submission
- **OWASP Top 10** — Application is tested against the current OWASP Top 10 vulnerability categories

---

## 6. Document History

| Version | Date | Change |
|---------|------|--------|
| 1.0 | 2026-03-13 | Initial SSDLC document for Zoom Marketplace submission |

---

*This document is reviewed and updated with each major release or significant change to the development process.*
