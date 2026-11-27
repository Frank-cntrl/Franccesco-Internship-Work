# CI/CD Workflow Tiers

This document explains how our security and quality tools are organized into tiers based on when they run.

## Philosophy

**Fast feedback on what you control, deep scanning on what's changing, full audit before release.**

---

## Tier 0: Pre-Commit (Local)

**Target: < 10 seconds**

These run locally before code even leaves your machine.

| Tool | What it catches | Auto-fix? |
|------|-----------------|-----------|
| Gitleaks | Secrets in staged files | No (blocks commit) |
| ktlint | Kotlin formatting | Yes (auto-formats) |

### Setup

```bash
# Enable the pre-commit hook
git config core.hooksPath .githooks

# Install gitleaks (macOS)
brew install gitleaks

# Or download from https://github.com/gitleaks/gitleaks/releases
```

**Why pre-commit?**
- Secrets in git history are **forever** - even if you delete them, they're in the history
- Auto-formatting prevents style-only PR failures

---

Running all 12+ security tools on every PR would mean 30-60 minute CI times. Developers would stop waiting, merge without green builds, and security becomes theater rather than practice.

Instead, we tier tools by:
1. **Speed** - How fast does it run?
2. **False positive rate** - How often does it cry wolf?
3. **Criticality** - How bad is missing this issue?

---

## Tier 1: PR Blocking (Must Pass to Merge)

**Target: < 5 minutes total**

These tools are fast, have low false-positive rates, and catch issues developers should fix immediately.

| Tool | What it catches | Workflow |
|------|-----------------|----------|
| ESLint + security plugin | JS/TS errors, basic security patterns | backend-ci.yml |
| TypeScript type check | Type errors | backend-ci.yml |
| Android Lint | Android-specific issues | android-ci.yml |
| ktlint | Kotlin style violations | android-ci.yml |
| Detekt | Kotlin code smells, coroutine issues | android-ci.yml |
| Gitleaks | Secrets in code | gitleaks.yml |
| npm audit | Known vulnerable npm packages | backend-ci.yml |
| Unit tests | Logic errors, regressions | android-ci.yml, backend-ci.yml |

**If any of these fail, the PR cannot be merged.**

---

## Tier 2: Nightly (Review Weekly)

**Target: < 30 minutes total**

These tools do deep analysis that takes time. They run nightly and results appear in the GitHub Security tab.

| Tool | What it catches | Workflow |
|------|-----------------|----------|
| SpotBugs + FindSecBugs | Bytecode-level bugs, security patterns | nightly-security.yml |
| Semgrep | OWASP Top 10, security patterns | nightly-security.yml |
| CodeQL | Semantic vulnerabilities, data flow | nightly-security.yml |
| Snyk | Full dependency tree vulnerabilities | nightly-security.yml |

**Review the Security tab weekly. Create issues for findings.**

---

## Tier 3: Release (Manual Before Deploy)

**Target: Run before any Play Store / production deployment**

These tools need a built APK or running server. They're thorough but slow.

| Tool | What it catches | Workflow |
|------|-----------------|----------|
| MobSF | APK static analysis, permission issues, hardcoded secrets | mobsf.yml |
| OWASP ZAP | API vulnerabilities, injection attacks, misconfigurations | zap-scan.yml |

**Trigger manually before releases. Block release on high-severity findings.**

---

## Workflow Files

| Tier | Workflow | Trigger |
|------|----------|---------|
| 1 | android-ci.yml | PR, push to main |
| 1 | backend-ci.yml | PR, push to main |
| 1 | gitleaks.yml | PR, push, daily |
| 2 | nightly-security.yml | Daily at 2 AM UTC |
| 2 | semgrep.yml | Weekly (comprehensive) |
| 2 | codeql.yml | Weekly (comprehensive) |
| 2 | snyk.yml | Daily (new CVE alerts) |
| 3 | mobsf.yml | Manual |
| 3 | zap-scan.yml | Manual, weekly |

---

## When Tests Run

**Unit tests are always Tier 1** - they run on every PR.

| Test Type | When | Workflow |
|-----------|------|----------|
| Android unit tests | Every PR | android-ci.yml |
| Backend unit tests | Every PR | backend-ci.yml |
| Integration tests | Every PR | (when added) |
| E2E tests | Nightly or manual | (when added) |

---

## Adding New Tools

When adding a new security or quality tool:

1. **Estimate runtime** - If < 2 min, consider Tier 1
2. **Evaluate false positives** - High FP rate = Tier 2 or 3
3. **Consider blocking impact** - Is missing this a critical security risk?
4. **Document the addition** - Update this file

---

## Monitoring

- **GitHub Security tab**: All SARIF-producing tools report here
- **GitHub Actions**: Check nightly workflow runs for failures
- **Dependabot alerts**: Automatic PRs for vulnerable dependencies

---

## Rationale

For a security-focused app like Witness:

1. **We can't ship vulnerabilities** - Users trust us with evidence against authorities
2. **We can't have 60-min CI** - Development velocity matters
3. **We're a solo developer** - Tools ARE our code review

The tiered approach gives us comprehensive coverage without blocking every commit.
