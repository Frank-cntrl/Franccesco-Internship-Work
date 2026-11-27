# Snyk Vulnerability Scanning Setup

This document describes the Snyk security scanning configuration for the Witness project.

## Overview

[Snyk](https://snyk.io/) provides comprehensive vulnerability scanning for:
- **npm dependencies** (backend)
- **Gradle dependencies** (Android app)
- **Static Application Security Testing (SAST)** via Snyk Code

Scans run automatically on push/PR and daily, with results uploaded to the GitHub Security tab.

---

## Prerequisites

### 1. Snyk Account

1. Sign up at [snyk.io](https://snyk.io/) (free tier available)
2. Connect your GitHub organization/repository
3. Get your API token from Account Settings > API Token

### 2. GitHub Secret

Add the Snyk API token as a repository secret:

1. Go to **Settings > Secrets and variables > Actions**
2. Click **New repository secret**
3. Name: `SNYK_TOKEN`
4. Value: Your Snyk API token
5. Click **Add secret**

> **Security Note:** Never commit the Snyk token to the repository. Always use GitHub Secrets.

---

## What Gets Scanned

| Component | Scanner | Configuration |
|-----------|---------|---------------|
| Backend (npm) | `snyk/actions/node` | `witness-validation/backend/package.json` |
| Android (Gradle) | `snyk/actions/gradle` | `witness-validation/build.gradle.kts` |
| Source Code | Snyk Code (SAST) | `witness-validation/` directory |

---

## Workflow Behavior

### Trigger Conditions

| Event | Scope |
|-------|-------|
| Push to `main` | Changes to `package.json`, `package-lock.json`, `build.gradle.kts` |
| Pull Request | Changes to above files |
| Schedule | Daily at 3 AM UTC |
| Manual | Workflow dispatch (any time) |

### Jobs

1. **snyk-npm** - Scans npm dependencies
2. **snyk-gradle** - Scans Gradle dependencies
3. **snyk-code** - Static analysis of source code
4. **snyk-monitor** - Uploads project snapshot for continuous monitoring (main branch only)

### Failure Criteria

The workflow **fails** when vulnerabilities with **high** or **critical** severity are found.

---

## Running Locally

### Installation

```bash
# Install Snyk CLI globally
npm install -g snyk

# Authenticate (opens browser)
snyk auth

# Or use API token directly
snyk auth YOUR_TOKEN
```

### Test npm Dependencies

```bash
cd witness-validation/backend

# Run vulnerability test
snyk test

# Test with severity threshold
snyk test --severity-threshold=high

# Generate JSON report
snyk test --json > snyk-report.json
```

### Test Gradle Dependencies

```bash
cd witness-validation

# Run vulnerability test
snyk test --file=build.gradle.kts --all-sub-projects

# With severity threshold
snyk test --file=build.gradle.kts --severity-threshold=high --all-sub-projects
```

### Test Source Code (SAST)

```bash
cd witness-validation

# Run Snyk Code analysis
snyk code test

# Scan specific directory
snyk code test app/src/main/java
```

### Monitor Project

```bash
# Upload project snapshot for continuous monitoring
snyk monitor --file=witness-validation/backend/package.json
snyk monitor --file=witness-validation/build.gradle.kts --all-sub-projects
```

---

## Interpreting Results

### Severity Levels

| Level | Action | CI Behavior |
|-------|--------|-------------|
| Critical | Fix immediately | Fails build |
| High | Fix immediately | Fails build |
| Medium | Plan remediation | Passes build |
| Low | Monitor | Passes build |

### SARIF Reports

Results are uploaded to GitHub's Security tab in SARIF format:
1. Go to **Security > Code scanning alerts**
2. Filter by tool: `snyk-npm`, `snyk-gradle`, or `snyk-code`

---

## Remediation

### npm Vulnerabilities

```bash
cd witness-validation/backend

# Interactive remediation wizard
npx snyk wizard

# Auto-fix with npm
npm audit fix

# Update specific package
npm update <package-name>
```

### Gradle Vulnerabilities

1. Check the Snyk report for affected dependency and fixed version
2. Update version in `witness-validation/app/build.gradle.kts`:

```kotlin
// Before
implementation("com.example:library:1.0.0")

// After (with fixed version)
implementation("com.example:library:1.0.1")
```

3. Sync Gradle and test

### Ignoring Vulnerabilities

If a vulnerability cannot be fixed (e.g., no patch available), you can ignore it:

```bash
# Ignore with reason and expiration
snyk ignore --id=SNYK-JS-EXAMPLE-123456 \
  --reason="No patch available, not exploitable in our context" \
  --expiry=2024-06-01
```

This creates/updates a `.snyk` policy file. **Always document why a vulnerability is ignored.**

---

## Policy File (.snyk)

Create a `.snyk` file in the project root to configure policies:

```yaml
# .snyk policy file
version: v1.25.0
ignore:
  SNYK-JS-EXAMPLE-123456:
    - '*':
        reason: 'Not exploitable in our context - see SECURITY.md'
        expires: 2024-06-01
patch: {}
```

---

## Integration with Other Tools

### Relationship to Existing Scans

| Tool | Purpose | Overlap |
|------|---------|---------|
| `npm audit` (security.yml) | npm vulnerabilities | Snyk provides richer data and SARIF output |
| Semgrep (semgrep.yml) | SAST | Complementary - different rule sets |
| Gitleaks (gitleaks.yml) | Secret scanning | No overlap - different purpose |

Snyk adds:
- Gradle/Android dependency scanning (not covered by npm audit)
- Snyk Code SAST (different vulnerability detection than Semgrep)
- Continuous monitoring via Snyk dashboard
- SARIF integration with GitHub Security tab

---

## Troubleshooting

### "SNYK_TOKEN not set"

```
Error: `SNYK_TOKEN` is not set
```

**Fix:** Add the `SNYK_TOKEN` secret to GitHub repository settings.

### "No supported manifests found"

```
Error: Could not find any supported manifest files
```

**Fix:** Ensure the `--file` argument points to the correct manifest file.

### Gradle Scan Fails

```
Error: Failed to parse build file
```

**Fix:**
1. Ensure Java 17 is installed
2. Run `./gradlew dependencies` locally to verify Gradle works
3. Check for Gradle wrapper issues

### Rate Limiting

Snyk free tier has API limits. If you hit rate limits:
1. Reduce scheduled scan frequency
2. Upgrade to a paid Snyk plan
3. Use caching to reduce redundant scans

---

## Security Considerations

1. **Token Security:** Never log or expose the `SNYK_TOKEN`
2. **SARIF Data:** SARIF reports may contain file paths - they're safe to upload to GitHub
3. **Snyk Monitoring:** Projects monitored by Snyk are visible in your Snyk dashboard
4. **Data Sent:** Snyk analyzes dependency manifests and (for Code) source files

---

## Resources

- [Snyk Documentation](https://docs.snyk.io/)
- [Snyk GitHub Actions](https://github.com/snyk/actions)
- [Snyk CLI Reference](https://docs.snyk.io/snyk-cli/cli-reference)
- [SARIF Format](https://sarifweb.azurewebsites.net/)

---

## Changelog

| Date | Change |
|------|--------|
| 2026-02-02 | Initial Snyk setup with npm, Gradle, and Code scanning |
