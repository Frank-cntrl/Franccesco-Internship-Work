# Security Policy

## npm Audit in CI

This repository uses automated npm audit scanning to catch and prevent vulnerable dependencies from entering the codebase.

### Overview

- **Location:** `.github/workflows/security.yml`
- **Trigger:** On dependency updates, daily scheduled run, and all PRs
- **Threshold:** Builds fail on high/critical vulnerabilities
- **Backend:** `witness-validation/backend/`

### How It Works

1. **Push/PR detection:** Workflow triggers when `package.json` or `package-lock.json` changes
2. **Dependency install:** Uses `npm ci` for deterministic installs
3. **Audit run:** `npm audit --audit-level=high` checks for vulnerabilities
4. **Report generation:** Failed builds generate detailed audit reports (artifact upload)

### Build Failures

If the npm audit fails, GitHub Actions will:
1. Fail the build step with exit code 1
2. Block the PR from merging (with branch protection)
3. Generate an audit report artifact with vulnerability details
4. Show the full audit output in the GitHub Actions UI

### Handling Known Issues

For documented, accepted risks:

1. **Document the issue** in `witness-validation/backend/.npmauditignore`
2. **Get approval** from team in the PR
3. **Implement mitigation** (see options in `NPM_AUDIT_POLICY.md`)

### Reporting Vulnerabilities

If you discover a vulnerability:
1. **Do not open a public issue**
2. Email security details to [the team@witness.local] or use GitHub's private vulnerability reporting
3. Include vulnerability ID, severity, and affected version

## Additional Workflows

### backend-ci.yml

Comprehensive CI workflow for the backend that includes:
- Dependency installation
- Type checking (`npm run typecheck`)
- Linting (`npm run lint`)
- Testing (`npm run test`)
- Build validation (`npm run build`)

## Maintenance

- Review audit policies quarterly
- Update Node.js version in workflows when LTS versions are released
- Monitor new CVEs via:
  - GitHub Dependabot alerts
  - npm audit daily runs
  - Direct vendor notifications
