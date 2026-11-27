# CI Security Scan Trigger

Timestamp: 2026-02-03T01:30:00Z

This file triggers GitHub Actions workflows for security scanning.

## Triggered Workflows

### On Push (Automatic)
- **gitleaks.yml** - Secret scanning (runs on push to main)

### Manual Trigger Required (workflow_dispatch)
These workflows need to be triggered manually from the GitHub Actions UI or via `gh workflow run`:

1. **nightly-security.yml** - Full security suite
   - SpotBugs with FindSecBugs (Kotlin/Java bytecode analysis)
   - Semgrep SAST (comprehensive)
   - CodeQL Kotlin analysis
   - CodeQL TypeScript analysis
   - Snyk vulnerability scanning

2. **semgrep.yml** - Deep Semgrep SAST scan

3. **codeql.yml** - Deep CodeQL semantic analysis

4. **snyk.yml** - Dependency vulnerability scanning

5. **mobsf.yml** - Mobile Security Framework APK analysis

6. **zap-scan.yml** - OWASP ZAP API security fuzzing

## How to Trigger Manually

### Option 1: GitHub Web UI
1. Go to https://github.com/your-org/witness-project/actions
2. Select the workflow (e.g., "Nightly Security Scan")
3. Click "Run workflow"
4. Select branch: main
5. Click "Run workflow" button

### Option 2: GitHub CLI (requires `gh` installed)
```bash
# Install GitHub CLI first (if not installed)
# Windows: winget install GitHub.cli
# Mac: brew install gh

# Authenticate
gh auth login

# Trigger workflows
gh workflow run nightly-security.yml
gh workflow run semgrep.yml
gh workflow run codeql.yml
gh workflow run snyk.yml
gh workflow run mobsf.yml
gh workflow run zap-scan.yml
```

## Schedule Reference

| Workflow | Schedule | Description |
|----------|----------|-------------|
| gitleaks.yml | Push + Daily 1 AM UTC | Secret detection |
| nightly-security.yml | Daily 2 AM UTC | Full security suite |
| snyk.yml | Daily 3 AM UTC | Dependency scanning |
| semgrep.yml | Weekly Mon 3 AM UTC | Deep SAST |
| codeql.yml | Weekly Sun 3 AM UTC | Deep semantic analysis |
| zap-scan.yml | Weekly Sun 4 AM UTC | API fuzzing |

## Results Collection

After workflows complete, results can be viewed at:

1. **GitHub Security Tab**: https://github.com/your-org/witness-project/security/code-scanning
2. **Workflow Run Artifacts**: Download from Actions tab
3. **SARIF Reports**: Automatically uploaded to GitHub Security

### Using GitHub CLI to Collect Results
```bash
# List recent workflow runs
gh run list --limit 20

# View specific run details
gh run view <run-id>

# Download artifacts
gh run download <run-id>

# View code scanning alerts
gh api repos/your-org/witness-project/code-scanning/alerts --paginate
```
