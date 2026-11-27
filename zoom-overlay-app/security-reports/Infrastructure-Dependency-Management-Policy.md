# Infrastructure & Dependency Management Policy

## Jotto QR Overlay — Zoom Marketplace App

| Field | Value |
|-------|-------|
| **Document Version** | 1.0 |
| **Date** | 2026-03-13 |
| **Owner** | Jotto Development Team |
| **Review Frequency** | Annually or upon significant infrastructure change |

---

## 1. Purpose

This document defines the policies and procedures for managing the infrastructure, deployment environment, and third-party dependencies of the Jotto QR Overlay application. It ensures that the application is deployed on secure, reliable infrastructure and that all dependencies are actively managed to minimize security risk.

---

## 2. Infrastructure Overview

### 2.1 Architecture

```
┌─────────────────────────────────────────────────┐
│                  Vercel Platform                 │
│              (SOC 2 Type II Compliant)           │
│                                                  │
│  ┌───────────────┐    ┌───────────────────────┐  │
│  │  Edge Network  │    │  Serverless Functions  │  │
│  │  (Global CDN)  │    │  /api/oauth/callback   │  │
│  │                │    │  (Isolated runtime)    │  │
│  │  Static Assets │    └───────────────────────┘  │
│  │  - HTML/JS/CSS │                               │
│  │  - SVG assets  │                               │
│  └───────────────┘                               │
└─────────────────────────────────────────────────┘
         │                        │
         │ HTTPS (TLSv1.3)       │ HTTPS (TLSv1.3)
         ▼                        ▼
    End Users                Zoom OAuth API
   (Zoom Client)          (zoom.us/oauth/token)
```

### 2.2 Infrastructure Components

| Component | Provider | Purpose | Security Certification |
|-----------|----------|---------|----------------------|
| **Hosting & CDN** | Vercel | Static asset serving, edge caching | SOC 2 Type II |
| **Serverless Compute** | Vercel Functions | OAuth token exchange | SOC 2 Type II |
| **DNS** | Vercel | Domain resolution | DNSSEC supported |
| **TLS Certificates** | Google Trust Services (via Vercel) | HTTPS encryption | Automated renewal |
| **Source Control** | GitHub | Version control, code review | SOC 2 Type II |

---

## 3. Infrastructure Security Policies

### 3.1 Access Control

| Policy | Implementation |
|--------|---------------|
| **Environment variables** | Managed through Vercel dashboard; access restricted to authorized team members |
| **Source code** | Hosted in private GitHub repository; branch protection enabled on main |
| **Deployment** | Automated via Vercel Git integration; manual deployments require authorized account |
| **Vercel dashboard** | Access limited to team members; SSO/2FA enforced |

### 3.2 Network Security

| Control | Configuration |
|---------|--------------|
| **TLS** | TLSv1.3 enforced; TLS 1.0 and 1.1 disabled |
| **HSTS** | max-age=63072000; includeSubDomains; preload |
| **HTTP redirect** | All HTTP requests 308 redirected to HTTPS |
| **CORS** | Restricted to GET and OPTIONS methods |
| **CSP** | Content Security Policy configured on all responses |

### 3.3 Deployment Security

| Policy | Details |
|--------|---------|
| **Build pipeline** | Vite build runs in Vercel's isolated build environment |
| **No SSH/shell access** | Serverless architecture — no persistent servers to access |
| **Immutable deployments** | Each deployment is a unique, immutable snapshot |
| **Rollback capability** | Previous deployments can be instantly promoted via Vercel dashboard |
| **Preview deployments** | Pull requests generate isolated preview URLs for testing before production |

### 3.4 Secret Management

| Secret | Storage | Rotation Policy |
|--------|---------|----------------|
| `ZOOM_CLIENT_ID` | Vercel environment variable | Rotated if compromised |
| `ZOOM_CLIENT_SECRET` | Vercel environment variable | Rotated if compromised; never logged or exposed |

**Policies:**
- Secrets are never committed to source code or version control
- `.env` files are included in `.gitignore`
- `.env.example` contains placeholder values only (no real credentials)
- Vercel environment variables are encrypted at rest and in transit

---

## 4. Dependency Management

### 4.1 Dependency Inventory

#### Production Dependencies

| Package | Version | Purpose | Maintainer | License |
|---------|---------|---------|------------|---------|
| `@zoom/appssdk` | 0.16.25 | Zoom meeting integration SDK | Zoom Video Communications | MIT |
| `express` | 5.1.0 | HTTP server framework | OpenJS Foundation | MIT |
| `qrcode` | 1.5.4 | QR code generation | Open source community | ISC |

#### Development Dependencies

| Package | Version | Purpose | Maintainer | License |
|---------|---------|---------|------------|---------|
| `vite` | 6.0.0 | Build tool and dev server | Evan You / Vite team | MIT |

### 4.2 Dependency Selection Criteria

New dependencies must meet the following criteria before adoption:

- **Necessity** — The functionality cannot be reasonably implemented in-house
- **Maintenance** — The package is actively maintained with recent updates
- **Popularity** — Preference for widely-used packages with large community support
- **License** — Must use a permissive open-source license (MIT, ISC, Apache 2.0, BSD)
- **Security track record** — No unresolved critical vulnerabilities; responsible disclosure history
- **Minimal footprint** — Prefer packages with few transitive dependencies

### 4.3 Dependency Update Policy

| Action | Frequency | Method |
|--------|-----------|--------|
| **Vulnerability scan** | Every release; weekly during active development | `npm audit` |
| **Patch updates** (x.x.PATCH) | Applied promptly when available | `npm update` |
| **Minor updates** (x.MINOR.x) | Evaluated and applied within 2 weeks | Manual review + testing |
| **Major updates** (MAJOR.x.x) | Evaluated for breaking changes; applied within 1 month if no issues | Manual review + testing |
| **Zoom SDK updates** | Evaluated within 1 week of release | Manual review for security and compatibility |

### 4.4 Dependency Lock File

- `package-lock.json` is committed to version control to ensure reproducible builds
- Lock file is regenerated with each dependency change
- Lock file integrity is verified during CI/CD builds

### 4.5 Vulnerability Response for Dependencies

When a vulnerability is identified in a dependency:

1. **Assess impact** — Determine if the vulnerable code path is reachable in our application
2. **Check for update** — Verify if a patched version is available
3. **Apply fix:**
   - If patch available: update dependency and verify with `npm audit`
   - If no patch: evaluate workarounds, consider alternative packages, or accept risk with documentation
4. **Verify** — Run application tests and security scans post-update
5. **Deploy** — Push update to production

**Response timeframes follow the Vulnerability Management Procedures document.**

---

## 5. Infrastructure Monitoring

| What | How | Frequency |
|------|-----|-----------|
| **Application availability** | Vercel status monitoring | Continuous |
| **Deployment status** | Vercel deployment logs | Per deployment |
| **Request logs** | Vercel serverless function logs | Continuous |
| **Dependency vulnerabilities** | npm audit, GitHub Dependabot | Weekly / per release |
| **TLS certificate expiry** | Automated renewal by Vercel | Automatic |

---

## 6. Business Continuity

| Scenario | Mitigation |
|----------|-----------|
| **Vercel outage** | Vercel operates a globally distributed edge network with built-in redundancy. Historical uptime exceeds 99.99%. |
| **Deployment failure** | Instant rollback to previous immutable deployment via Vercel dashboard. |
| **Dependency compromise** | Lock file ensures known-good versions are used. Compromised packages can be replaced or pinned. |
| **Credential compromise** | Environment variables can be rotated immediately via Vercel dashboard without redeployment. Zoom OAuth credentials can be regenerated in the Zoom Marketplace dashboard. |

---

## 7. Compliance

This policy aligns with:

- **Zoom Marketplace Security Requirements** for third-party app submissions
- **OWASP Dependency Management** best practices
- **NIST SP 800-53** — Configuration Management (CM) and System and Information Integrity (SI) control families

---

## 8. Document History

| Version | Date | Change |
|---------|------|--------|
| 1.0 | 2026-03-13 | Initial infrastructure and dependency management policy |

---

*This document is reviewed annually or when significant changes occur to the application infrastructure, deployment platform, or dependency management approach.*
