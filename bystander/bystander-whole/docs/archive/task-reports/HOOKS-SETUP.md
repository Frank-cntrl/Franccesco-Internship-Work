# Git Hooks Setup Guide - Witness Project

This document describes the pre-commit hooks configured for the Witness project, specifically for secret detection using gitleaks.

## Overview

The Witness project uses **gitleaks** to detect secrets, API keys, and sensitive credentials before they are accidentally committed to the repository. This is critical for a security-focused application.

### What Gets Detected

Gitleaks scans for:
- API keys and tokens (Stripe, Cloudflare, Firebase, etc.)
- Private keys and certificates
- Database credentials
- OAuth tokens
- Passwords and encryption keys
- Custom patterns (configured in `.gitleaks.toml`)

## Installation

### Option 1: Using Pre-Commit Framework (Recommended)

The pre-commit framework manages multiple hooks and is easier to maintain.

#### Prerequisites
- Git installed
- Python 3.6+

#### Steps

1. **Install pre-commit**
   ```bash
   # macOS
   brew install pre-commit

   # or using pip
   pip install pre-commit

   # Windows (Chocolatey)
   choco install pre-commit
   ```

2. **Install the hooks**
   ```bash
   cd /path/to/witness-project
   pre-commit install
   ```

3. **Verify installation**
   ```bash
   pre-commit run --all-files
   ```

### Option 2: Using Standalone Gitleaks Hook

For a lighter-weight setup without the pre-commit framework.

#### Prerequisites
- Git installed
- Gitleaks installed

#### Steps

1. **Install gitleaks**
   ```bash
   # macOS
   brew install gitleaks

   # Using Go
   go install github.com/gitleaks/gitleaks/v8@latest

   # Windows (Chocolatey)
   choco install gitleaks

   # Or download from: https://github.com/gitleaks/gitleaks/releases
   ```

2. **Initialize git repository** (if not already done)
   ```bash
   git init
   ```

3. **Set up the hook**
   ```bash
   # Linux/macOS
   chmod +x scripts/pre-commit-gitleaks.sh
   cp scripts/pre-commit-gitleaks.sh .git/hooks/pre-commit

   # Windows
   copy scripts\pre-commit-gitleaks.bat .git\hooks\pre-commit.bat
   git config core.hooksPath .git/hooks
   ```

4. **Verify installation**
   ```bash
   # Try to commit something - the hook should run
   git add .
   git commit -m "test" --dry-run
   ```

### Option 3: Using Docker

If you don't want to install gitleaks locally:

```bash
docker run -v "$(pwd):/path" zricethezav/gitleaks:latest protect -v -r /path
```

## Configuration Files

### `.pre-commit-config.yaml`

Defines all pre-commit hooks including gitleaks. Updated automatically with:
```bash
pre-commit autoupdate
```

**Key settings:**
- `rev: v8.21.2` - Gitleaks version to use
- `stages: [commit]` - Run on commit (not on push)
- File exclusions to reduce false positives

### `.gitleaks.toml`

Customizes gitleaks detection rules for the Witness project.

**Sections:**
- `[[rules]]` - Custom regex patterns for Witness-specific secrets
- `[allowlist]` - False positives to ignore (example files, test data)
- Entropy detection settings
- Verbose output options

**Customize for your secrets:**
```toml
[[rules]]
id = "custom-api-key"
description = "Your custom API key pattern"
regex = '''your-regex-pattern'''
entropy = 3.5
```

## Usage

### Automatic (On Every Commit)

Once installed, the hook runs automatically:

```bash
git add your-files
git commit -m "Your message"
# Hook runs automatically - commit blocked if secrets found
```

### Manual Testing

Run all hooks on all files:
```bash
pre-commit run --all-files
```

Run only gitleaks:
```bash
pre-commit run gitleaks --all-files
```

### Bypassing the Hook (Not Recommended)

If you absolutely must commit without running hooks:
```bash
git commit --no-verify
```

**Use this sparingly!** The hook exists to protect you.

## Troubleshooting

### "gitleaks command not found"

The gitleaks binary is not in your PATH.

**Solution:**
- Install gitleaks (see Installation section)
- Or add the installation directory to PATH
- Or use pre-commit framework instead

### "Pre-commit hook not executing"

The hook file may not be executable or Git might not be finding it.

**Solution:**
```bash
# Make it executable
chmod +x .git/hooks/pre-commit

# Verify Git is using the right hooks directory
git config core.hooksPath

# If not set, set it explicitly
git config core.hooksPath .git/hooks
```

### False Positives

The hook detects something that's not actually a secret (e.g., example code, test data).

**Solution:**
1. Review the detected content to ensure it's truly safe
2. Add an exception to `.gitleaks.toml`:
   ```toml
   [allowlist]
   regexes = ['your-pattern-here']
   paths = ['path/to/file.md']
   ```
3. Commit the updated `.gitleaks.toml`
4. Retry the commit

### Windows: Hook not running

Windows has different path handling for Git hooks.

**Solution:**
```bash
# Ensure Git is configured to use batch files
git config core.hooksPath .git/hooks

# Verify the pre-commit.bat file exists and is in the right place
dir .git\hooks\pre-commit.bat
```

## Security Considerations

### What This Hook DOESN'T Protect Against

- Secrets that are checked in before the hook is installed
- Secrets added to `.gitleaks.toml` allowlist (intentionally)
- Vulnerabilities in dependencies
- Hardcoded secrets in configuration defaults

### Best Practices

1. **Never add real secrets to allowlist** - Even if something looks safe, reconsider
2. **Use environment variables** - Store secrets in `.env` files (git-ignored)
3. **Use secret management tools** - Vault, 1Password, AWS Secrets Manager, etc.
4. **Rotate compromised secrets** - If a secret is accidentally committed, rotate it immediately
5. **Use .gitignore** - Exclude `.env`, `secrets.json`, and similar files
6. **Review commits before pushing** - Double-check your git history before pushing

### If a Secret Is Compromised

1. **IMMEDIATELY** revoke/rotate the secret
2. Remove the commit from history:
   ```bash
   git log --all --full-history -- path/to/file
   git filter-branch --force --index-filter "git rm --cached --force path/to/file" --prune-empty --tag-name-filter cat -- --all
   git push origin --force --all
   ```
3. Update `.gitleaks.toml` to detect similar patterns in the future
4. Notify team members

## Maintenance

### Updating Gitleaks

Using pre-commit framework:
```bash
pre-commit autoupdate
```

Manual update:
```bash
# macOS
brew upgrade gitleaks

# Go
go install github.com/gitleaks/gitleaks/v8@latest
```

### Updating Rules

Edit `.gitleaks.toml` and test:
```bash
pre-commit run gitleaks --all-files
```

### Monitoring

Check recent commits for detected patterns:
```bash
gitleaks detect --verbose --report-path gitleaks-report.json
```

## References

- **Gitleaks Documentation:** https://gitleaks.io/
- **Pre-Commit Framework:** https://pre-commit.com/
- **OWASP Secret Management:** https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html
- **GitHub Secret Scanning:** https://docs.github.com/en/code-security/secret-scanning/about-secret-scanning

## Support

For issues or questions:
1. Check the Troubleshooting section above
2. Review Gitleaks issues: https://github.com/gitleaks/gitleaks/issues
3. Check pre-commit issues: https://github.com/pre-commit/pre-commit/issues
4. Consult your team's security guidelines
