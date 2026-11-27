# Security Scanner Verification Report

Generated: 2026-02-03

## Snyk Setup - VERIFIED ✅

Snyk is properly configured with comprehensive coverage:

### Scanning Jobs
| Job | Target | Severity Threshold | Trigger |
|-----|--------|-------------------|---------|
| snyk-npm | Backend npm deps | High | Manual, Daily 3AM UTC |
| snyk-gradle | Android Gradle deps | High | Manual, Daily 3AM UTC |
| snyk-code | SAST (all code) | N/A | Manual, Daily 3AM UTC |
| snyk-monitor | Continuous monitoring | N/A | Push to main |

### Integration Points
- **SARIF Upload**: Results uploaded to GitHub Security tab
- **Artifact Upload**: Reports available as workflow artifacts
- **Step Summary**: Human-readable summary in Actions
- **Secret Required**: `SNYK_TOKEN` must be configured

### Workflow File
- Location: `.github/workflows/snyk.yml`
- Lines: 223

### Status
- [x] npm scanning configured
- [x] Gradle scanning configured
- [x] SAST scanning configured
- [x] Continuous monitoring on main
- [x] SARIF integration with GitHub Security
- [ ] Verify SNYK_TOKEN secret is configured in repo settings

---

## MobSF Options Evaluation

MobSF (Mobile Security Framework) is an automated mobile application security testing tool. Three deployment options are available:

### Option 1: GitHub Actions Service Container (RECOMMENDED)
**Currently Configured: `.github/workflows/mobsf.yml`**

| Aspect | Details |
|--------|---------|
| **How It Works** | Docker container runs as a service in GitHub Actions |
| **Trigger** | Manual (`workflow_dispatch`) |
| **Cost** | Free (GitHub Actions minutes only) |
| **APK Source** | Built fresh from source in the workflow |

**Pros:**
- No infrastructure to maintain
- Consistent environment
- Integrated with PR/release workflow
- Reports saved as artifacts

**Cons:**
- Slower (builds APK + runs scan each time)
- No persistent database (scans don't accumulate)

**When to Use:** Pre-release security checks, CI/CD integration

---

### Option 2: Local Docker Container
**Scripts: `scripts/run-mobsf.sh`, `scripts/run-mobsf.ps1`**

| Aspect | Details |
|--------|---------|
| **How It Works** | Docker container runs on developer machine |
| **Trigger** | Manual script execution |
| **Cost** | Free (local compute) |
| **Storage** | ~4GB Docker image |

**Pros:**
- Interactive web UI (http://localhost:8000)
- Fast iteration during development
- Can analyze multiple APKs
- Detailed visual reports

**Cons:**
- Requires Docker Desktop
- Local environment dependency
- Results not automatically shared

**When to Use:** During development, exploring vulnerabilities, debugging issues

---

### Option 3: MobSF Cloud/Self-Hosted Server
**Not Currently Configured**

| Aspect | Details |
|--------|---------|
| **How It Works** | Persistent MobSF instance on a server |
| **Cost** | Hosting cost (~$10-50/month) |
| **Options** | Self-hosted VM, MobSF Cloud (if available) |

**Pros:**
- Persistent scan history
- Shared team access
- Always available
- API integration possible

**Cons:**
- Infrastructure cost
- Maintenance overhead
- Security of APK uploads to external server

**When to Use:** Enterprise/team environments, regulatory compliance

---

## Recommendation

For Witness project's current stage:

1. **Primary: GitHub Actions** (already configured)
   - Use for automated pre-release scanning
   - Results in GitHub Security tab
   - No additional cost

2. **Secondary: Local Docker** (already configured)
   - Use for ad-hoc development testing
   - Interactive exploration of issues

3. **Future: Self-hosted** (defer)
   - Consider post-launch if team grows
   - Not needed for solo/small team

### Action Items
- [x] GitHub Actions MobSF configured
- [x] Local scripts configured
- [ ] Verify MOBSF_API_KEY secret (optional, works without)
- [ ] Run first MobSF scan via GitHub Actions to verify

---

## Other Security Scanners Status

| Scanner | Status | Location |
|---------|--------|----------|
| Semgrep | ✅ Configured | `.github/workflows/semgrep.yml` |
| CodeQL | ✅ Configured | `.github/workflows/codeql.yml` |
| OWASP ZAP | ✅ Configured | `.github/workflows/owasp-zap.yml` |
| Gitleaks | ✅ Configured | Pre-commit hook |
| SpotBugs | ✅ Configured | `.github/workflows/spotbugs.yml` |
| Detekt | ✅ Configured | Gradle task |
| ESLint Security | ✅ Configured | Backend npm scripts |
| Android Lint | ✅ Configured | Gradle task |
