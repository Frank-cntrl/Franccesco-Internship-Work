# Branch Protection Configuration

This document specifies which CI checks should be configured as required status checks in GitHub branch protection settings.

## Zero Tolerance Security Policy

Witness follows a **zero tolerance policy** for security findings. All security scans are configured to fail on ANY finding, regardless of severity. Rationale: AI tooling can fix issues quickly, so there's no reason to let anything through.

## Required Status Checks for `main` Branch

Configure these checks as **required** in GitHub Settings > Branches > Branch protection rules:

### Tier 1: Must Pass (PR Blocking)

These checks run on every PR and must pass before merge:

| Check Name | Workflow | What It Catches |
|------------|----------|-----------------|
| `Analyze Kotlin (Android)` | `codeql.yml` | Code vulnerabilities in Kotlin/Android code |
| `Analyze TypeScript (Backend)` | `codeql.yml` | Code vulnerabilities in TypeScript/backend code |
| `Security Summary` | `codeql.yml` | Aggregates CodeQL results |
| `Static Analysis Security Testing` | `semgrep.yml` | SAST findings (OWASP, secrets, etc.) |
| `Snyk npm (backend)` | `snyk.yml` | npm dependency vulnerabilities |
| `Snyk Gradle (Android)` | `snyk.yml` | Gradle dependency vulnerabilities |
| `Snyk Code (SAST)` | `snyk.yml` | Snyk's SAST analysis |
| `npm audit (backend)` | `security.yml` | npm audit vulnerabilities |
| `Scan for Secrets` | `gitleaks.yml` | Leaked secrets/credentials |
| `lint` | `backend-ci.yml` | ESLint security rules |
| `build` | `android-ci.yml` | Android build (includes lint) |

### Configuration Steps

1. Go to repository Settings > Branches
2. Click "Add branch protection rule" (or edit existing)
3. Set branch name pattern: `main`
4. Check "Require status checks to pass before merging"
5. Check "Require branches to be up to date before merging"
6. Search and add each check from the list above
7. Check "Do not allow bypassing the above settings"
8. Save changes

Repeat for `develop` branch if applicable.

## Severity Thresholds

All security tools are configured for zero tolerance:

| Tool | Threshold | Rationale |
|------|-----------|-----------|
| CodeQL | `fail-on: note` | Catches all findings including notes |
| Semgrep | `--error` (no severity filter) | Fails on any finding |
| Snyk | `--severity-threshold=low` | Fails on low, medium, high, critical |
| npm audit | `--audit-level=low` | Fails on any vulnerability |
| Gitleaks | Default (all findings) | Secrets must never be committed |

## Nightly Scans (Tier 2)

These run nightly and are NOT PR-blocking, but findings create issues:

- `nightly-security.yml` - Deep scans with SpotBugs, full Semgrep, etc.

## Handling Failures

When a security check fails:

1. **Read the error message** - It tells you what was found
2. **Check the Security tab** - Detailed findings with file/line info
3. **Fix the issue** - Don't bypass, don't ignore
4. **Re-push** - CI will re-run

If you believe a finding is a false positive:
1. Document WHY it's a false positive
2. Add a suppression comment with justification
3. Get PR approval from security-aware reviewer

## Adding New Security Checks

When adding new security tools:

1. Configure to fail on ANY finding (zero tolerance)
2. Add to PR triggers (`push` + `pull_request`)
3. Upload SARIF to GitHub Security tab when possible
4. Document the check in this file
5. Add to branch protection required checks
