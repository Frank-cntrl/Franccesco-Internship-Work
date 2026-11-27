# GitHub Actions Workflows

This directory contains automated CI/CD and security workflows for the Witness project.

## Workflows Overview

| Workflow | Purpose | Triggers |
|----------|---------|----------|
| `android-ci.yml` | Build, test, and lint Android app | Push/PR to Android code |
| `backend-ci.yml` | Build, test, and lint backend | Push/PR to backend code |
| `security.yml` | npm audit for vulnerabilities | Push/PR to deps, daily schedule |
| `snyk.yml` | Snyk vulnerability scanning (npm, Gradle, SAST) | Push/PR to deps, daily schedule |
| `semgrep.yml` | Static analysis security testing | Push/PR to source code, weekly |
| `gitleaks.yml` | Secret/credential scanning | Push/PR, daily schedule |
| `release.yml` | Build and publish releases | Tag push, manual trigger |

---

## Workflow Details

### android-ci.yml
**Android Continuous Integration**

Comprehensive CI pipeline for the Android app.

- **Jobs:**
  - `build` - Compile and run unit tests
  - `lint` - Run Android Lint security checks
  - `test-coverage` - Generate test coverage reports
- **Triggers:** Push/PR affecting Android code
- **Caches:** Gradle dependencies via gradle-build-action
- **Artifacts:** Debug APK, test results, lint reports

### backend-ci.yml
**Backend Continuous Integration**

CI pipeline for the Cloudflare Worker backend.

- **Jobs:**
  - `lint` - ESLint and TypeScript type checking
  - `test` - Unit tests with coverage reporting
  - `build` - Build validation (dry-run deploy)
- **Triggers:** Push/PR affecting backend code
- **Caches:** npm dependencies
- **Artifacts:** Coverage reports

### security.yml
**npm Audit Security Scanning**

Checks for vulnerable npm dependencies.

- **Triggers:** Push/PR on dependency changes, daily at 2 AM UTC
- **Fails on:** High or critical vulnerabilities
- **Artifacts:** Audit report JSON on failure

See: `witness-validation/backend/NPM_AUDIT_POLICY.md`

### semgrep.yml
**Static Analysis Security Testing**

Runs Semgrep SAST scans for security vulnerabilities.

- **Jobs:**
  - `semgrep` - Scan on push/PR (errors only)
  - `semgrep-full` - Weekly comprehensive audit
- **Triggers:** Push/PR to source code, weekly on Mondays
- **Uploads:** SARIF to GitHub Security tab
- **Artifacts:** JSON and SARIF reports

See: `.semgrep.yml` for custom rules

### snyk.yml
**Snyk Vulnerability Scanning**

Comprehensive vulnerability scanning via Snyk for dependencies and source code.

- **Jobs:**
  - `snyk-npm` - Scan npm dependencies (backend)
  - `snyk-gradle` - Scan Gradle dependencies (Android)
  - `snyk-code` - Static analysis (SAST) of source code
  - `snyk-monitor` - Upload project snapshot for continuous monitoring
- **Triggers:** Push/PR on dependency changes, daily at 3 AM UTC, manual dispatch
- **Uploads:** SARIF to GitHub Security tab
- **Fails on:** High or critical vulnerabilities
- **Requires:** `SNYK_TOKEN` secret

See: `docs/security/SNYK-SETUP.md` for full setup instructions

### gitleaks.yml
**Secret Scanning**

Scans for leaked secrets, API keys, and credentials.

- **Jobs:**
  - `scan` - Scan on push/PR
  - `scan-history` - Full git history scan (daily)
- **Triggers:** Push/PR, daily at 1 AM UTC
- **Configuration:** `.gitleaks.toml`

### release.yml
**Release Management**

Builds release artifacts and creates GitHub releases.

- **Jobs:**
  - `validate` - Version format validation
  - `build-android` - Build release and debug APKs
  - `build-backend` - Validate backend
  - `create-release` - Create GitHub release (on tag)
  - `create-tag` - Create tag (on manual trigger)
- **Triggers:** Tag push (`v*`), manual dispatch
- **Artifacts:** Signed APKs, changelog

---

## Quick Reference

### Running Locally

```bash
# Android
cd witness-validation
./gradlew test          # Run tests
./gradlew lint          # Run lint
./gradlew assembleDebug # Build debug APK

# Backend
cd witness-validation/backend
npm run test            # Run tests
npm run lint            # Run ESLint
npm run typecheck       # TypeScript check
npm run build           # Build validation

# Security
npm audit --audit-level=high  # Check for vulnerabilities

# Snyk (requires authentication)
snyk test --file=witness-validation/backend/package.json
snyk test --file=witness-validation/build.gradle.kts --all-sub-projects
snyk code test witness-validation/
```

### Creating a Release

**Option 1: Tag Push**
```bash
git tag -a v0.1.0 -m "Release v0.1.0"
git push origin v0.1.0
```

**Option 2: Manual Dispatch**
1. Go to Actions > Release
2. Click "Run workflow"
3. Enter version (e.g., `0.1.0`)
4. Click "Run workflow"

### When a Workflow Fails

1. **View logs** in GitHub Actions
2. **Check artifacts** for detailed reports
3. **Fix locally** and push
4. Common fixes:
   - `npm audit`: Update dependencies or document exception
   - `snyk`: Update dependencies or add ignore policy (see `docs/security/SNYK-SETUP.md`)
   - `lint`: Fix code style issues
   - `semgrep`: Address security findings
   - `gitleaks`: Remove or rotate leaked secrets

---

## Documentation

- `.github/SECURITY.md` - Security policy and vulnerability reporting
- `witness-validation/backend/NPM_AUDIT_POLICY.md` - npm audit process
- `docs/security/SNYK-SETUP.md` - Snyk vulnerability scanning setup
- `.gitleaks.toml` - Secret detection configuration
- `.semgrep.yml` - Custom SAST rules
