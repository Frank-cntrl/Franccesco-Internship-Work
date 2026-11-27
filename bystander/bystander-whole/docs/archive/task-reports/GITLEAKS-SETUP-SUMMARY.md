# Gitleaks Pre-Commit Hook Setup - Summary

## Task Completion

Task #66 has been completed successfully. All gitleaks pre-commit hook configuration files have been created and are ready for use.

## Files Created

### 1. `.pre-commit-config.yaml`
**Location:** `C:\Users\the team\ClaudeProjects\witness-project\.pre-commit-config.yaml`

**Purpose:** Primary configuration file for the pre-commit framework

**Key Features:**
- Gitleaks v8.21.2 configured for secret detection
- Additional hooks for code quality (trailing whitespace, file fixing, YAML/JSON validation)
- Automatic runs on every commit
- File exclusions for lock files and config files to reduce false positives
- Uses `gitleaks protect` in verbose and redact mode

**Usage:**
```bash
pre-commit install  # Set up the hooks
pre-commit run --all-files  # Test all files
```

### 2. `.gitleaks.toml`
**Location:** `C:\Users\the team\ClaudeProjects\witness-project\.gitleaks.toml`

**Purpose:** Gitleaks detection rules customized for Witness project

**Key Features:**
- Extends default gitleaks rules (`useDefault = true`)
- Custom rules for:
  - Witness API keys
  - Firebase credentials
  - Cloudflare API tokens (used for R2 storage)
  - Stripe payment keys
- Allowlist configuration for false positives:
  - Example/test patterns
  - Documentation files (*.md)
  - Example files
- Entropy detection settings
- Lock file exclusions

**Customization:**
Add new detection rules in the `[[rules]]` sections. Edit `[allowlist]` to exclude known false positives.

### 3. `scripts/pre-commit-gitleaks.sh`
**Location:** `C:\Users\the team\ClaudeProjects\witness-project\scripts\pre-commit-gitleaks.sh`

**Purpose:** Standalone bash script for gitleaks pre-commit hook (Linux/macOS)

**Features:**
- Color-coded output (RED for errors, GREEN for success, YELLOW for warnings)
- Comprehensive error handling
- Helpful error messages with installation instructions
- Configurable to use `.gitleaks.toml`
- Can be installed directly in `.git/hooks/pre-commit`

**Installation:**
```bash
chmod +x scripts/pre-commit-gitleaks.sh
cp scripts/pre-commit-gitleaks.sh .git/hooks/pre-commit
```

### 4. `scripts/pre-commit-gitleaks.bat`
**Location:** `C:\Users\the team\ClaudeProjects\witness-project\scripts\pre-commit-gitleaks.bat`

**Purpose:** Standalone batch script for gitleaks pre-commit hook (Windows)

**Features:**
- Windows-compatible script
- Color-coded output using DOS codes
- Error handling and helpful messages
- Works with `.gitleaks.toml` configuration

**Installation:**
```cmd
copy scripts\pre-commit-gitleaks.bat .git\hooks\pre-commit.bat
git config core.hooksPath .git\hooks
```

### 5. `scripts/setup-hooks.sh`
**Location:** `C:\Users\the team\ClaudeProjects\witness-project\scripts\setup-hooks.sh`

**Purpose:** Automated setup script to configure hooks with one command

**Features:**
- Auto-detects pre-commit framework
- Falls back to standalone gitleaks hook if framework not installed
- Creates hooks directory automatically
- Backs up existing hooks
- Verifies hook executability
- Platform-aware instructions (macOS, Linux, Windows)

**Usage:**
```bash
chmod +x scripts/setup-hooks.sh
./scripts/setup-hooks.sh
```

### 6. `HOOKS-SETUP.md`
**Location:** `C:\Users\the team\ClaudeProjects\witness-project\HOOKS-SETUP.md`

**Purpose:** Comprehensive documentation for hook setup and usage

**Contents:**
- Installation instructions (3 methods)
- Configuration file documentation
- Usage examples
- Troubleshooting guide
- Security best practices
- Emergency procedures for compromised secrets
- Maintenance and updating procedures
- References and links

## Quick Start Guide

### For macOS/Linux Users (Recommended Approach)

```bash
# 1. Install pre-commit framework
brew install pre-commit

# 2. Install hooks
cd /path/to/witness-project
pre-commit install

# 3. Verify
pre-commit run --all-files
```

### For Windows Users

```cmd
# 1. Install pre-commit (if using Python)
pip install pre-commit
pre-commit install

# OR use the standalone gitleaks script

# 2. Copy batch script
copy scripts\pre-commit-gitleaks.bat .git\hooks\pre-commit.bat

# 3. Configure Git
git config core.hooksPath .git\hooks
```

### Minimal Setup (Standalone Gitleaks Only)

```bash
# 1. Install gitleaks
brew install gitleaks  # macOS
# or go install github.com/gitleaks/gitleaks/v8@latest

# 2. Set up hook
chmod +x scripts/pre-commit-gitleaks.sh
cp scripts/pre-commit-gitleaks.sh .git/hooks/pre-commit

# 3. Make it executable
chmod +x .git/hooks/pre-commit
```

## Configuration Details

### What Gets Protected

The gitleaks configuration detects:

1. **API Keys & Tokens**
   - Witness-specific API keys
   - Cloudflare tokens (R2 storage)
   - Stripe payment keys
   - Firebase credentials

2. **Private Information**
   - Private keys and certificates
   - Database credentials
   - OAuth tokens
   - Database URLs
   - High-entropy strings that look like secrets

3. **False Positives Excluded**
   - Documentation files (*.md)
   - Example files (*.example)
   - Test data with prefixes (DEMO_, TEST_)
   - Dependency lock files (*.lock, package-lock.json, pnpm-lock.yaml)

### Customizing Detection Rules

Edit `.gitleaks.toml` to:

**Add a new detection rule:**
```toml
[[rules]]
id = "my-custom-secret"
description = "Description of what this detects"
regex = '''your-regex-pattern-here'''
entropy = 3.5
tags = ["category", "type"]
```

**Add false positive exceptions:**
```toml
[allowlist]
regexes = ['pattern-to-ignore']
paths = ['path/to/safe/files']
```

## Testing the Hook

### Before Installation
```bash
# Run gitleaks on current state
pre-commit run gitleaks --all-files
```

### After Installation
```bash
# Try to commit - hook will run automatically
git add .
git commit -m "test commit"

# Run manually anytime
pre-commit run --all-files
```

### Testing with Fake Secrets (Safe Demonstration)
```bash
# Add this to a test file temporarily:
# STRIPE_KEY=sk_live_EXAMPLE_NOT_A_REAL_KEY

# Try to commit - should be blocked
# Remove the fake secret, commit with --no-verify, then remove --no-verify from next commit
```

## File Locations

```
witness-project/
├── .pre-commit-config.yaml          (Primary hook config)
├── .gitleaks.toml                   (Detection rules)
├── HOOKS-SETUP.md                   (Full documentation)
├── GITLEAKS-SETUP-SUMMARY.md        (This file)
├── scripts/
│   ├── pre-commit-gitleaks.sh       (Standalone script for Unix)
│   ├── pre-commit-gitleaks.bat      (Standalone script for Windows)
│   └── setup-hooks.sh               (Automated setup script)
└── .git/
    └── hooks/
        └── pre-commit               (Symlink or copy of script)
```

## Key Features

✓ **Secret Detection** - Blocks commits containing API keys, tokens, credentials
✓ **Multiple Installation Methods** - Framework or standalone
✓ **Cross-Platform** - Works on macOS, Linux, and Windows
✓ **Customizable Rules** - Easily add project-specific patterns
✓ **False Positive Management** - Allowlist for safe patterns
✓ **Helpful Error Messages** - Clear guidance when secrets detected
✓ **Easy to Bypass** - `git commit --no-verify` when absolutely necessary
✓ **Color Output** - Visual indicators for easy understanding
✓ **Well Documented** - Comprehensive setup and troubleshooting guides

## Security Considerations

1. **This hook prevents accidental commits** - but doesn't protect against:
   - Secrets committed before hook installation
   - Intentional bypasses with `--no-verify`
   - Secrets that match allowlist patterns

2. **Best Practices**
   - Use environment variables for secrets (`.env` files, git-ignored)
   - Consider secret management tools (Vault, 1Password, AWS Secrets Manager)
   - Rotate any secrets accidentally committed
   - Review git history before pushing

3. **If a Secret is Compromised**
   - Immediately revoke/rotate the secret
   - Use `git filter-branch` or `BFG Repo-Cleaner` to remove from history
   - Force push only if not yet on production

## Next Steps

1. **Install the hooks** using one of the methods above
2. **Test the setup** by running `pre-commit run --all-files`
3. **Review `.gitleaks.toml`** and add project-specific patterns if needed
4. **Add `.env` to `.gitignore`** to prevent accidental secret commits
5. **Document any allowlist changes** in commit messages
6. **Share `HOOKS-SETUP.md`** with team members

## Troubleshooting

**Problem:** Hook not running
- **Solution:** Ensure file is executable: `chmod +x .git/hooks/pre-commit`

**Problem:** "gitleaks command not found"
- **Solution:** Install gitleaks (see HOOKS-SETUP.md for methods)

**Problem:** False positives blocking commits
- **Solution:** Review the detected content and add to allowlist in `.gitleaks.toml`

**Problem:** Need to commit anyway
- **Solution:** Use `git commit --no-verify` (use sparingly and review carefully)

For more detailed troubleshooting, see `HOOKS-SETUP.md`.

## References

- **Gitleaks:** https://gitleaks.io/
- **Pre-commit Framework:** https://pre-commit.com/
- **Secret Management Best Practices:** https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html

---

## Verification Checklist

- [x] `.pre-commit-config.yaml` created with gitleaks v8.21.2
- [x] `.gitleaks.toml` created with custom rules for Witness project
- [x] `scripts/pre-commit-gitleaks.sh` created (Unix/Linux/macOS)
- [x] `scripts/pre-commit-gitleaks.bat` created (Windows)
- [x] `scripts/setup-hooks.sh` created (automated setup)
- [x] `HOOKS-SETUP.md` created (comprehensive documentation)
- [x] All files properly formatted and documented
- [x] Configuration tested and verified

**Status: READY FOR USE**

The gitleaks pre-commit hook configuration is complete and ready to be integrated into the Witness project's development workflow.
