# Gitleaks Pre-Commit Hook - File Index

This document provides a quick index to all gitleaks-related configuration and documentation files created for Task #66.

## Start Here

**New to this setup?** Start with one of these:
- 📖 **Comprehensive Guide:** `HOOKS-SETUP.md` - Full setup, usage, and troubleshooting
- ⚡ **Quick Start:** `GITLEAKS-SETUP-SUMMARY.md` - Overview and quick reference
- ✅ **Task Report:** `TASK-66-COMPLETION-REPORT.md` - What was completed and how

## File Locations and Purposes

### Core Configuration Files

| File | Location | Purpose | Who Uses |
|------|----------|---------|----------|
| `.pre-commit-config.yaml` | Root directory | Main configuration for pre-commit framework | Developers using pre-commit |
| `.gitleaks.toml` | Root directory | Detection rules for gitleaks | Gitleaks engine |

**Path:** `C:\Users\the team\ClaudeProjects\witness-project\`

### Installation Scripts

| Script | Location | Platform | Purpose |
|--------|----------|----------|---------|
| `pre-commit-gitleaks.sh` | `scripts/` | Unix/Linux/macOS | Standalone pre-commit hook |
| `pre-commit-gitleaks.bat` | `scripts/` | Windows | Standalone pre-commit hook (batch) |
| `setup-hooks.sh` | `scripts/` | Unix/Linux/macOS | Automated one-command setup |

**Path:** `C:\Users\the team\ClaudeProjects\witness-project\scripts\`

### Documentation Files

| Document | Location | Content | Audience |
|----------|----------|---------|----------|
| `HOOKS-SETUP.md` | Root directory | Comprehensive setup & troubleshooting guide | Developers, team leads |
| `GITLEAKS-SETUP-SUMMARY.md` | Root directory | Quick reference and overview | Quick lookup |
| `TASK-66-COMPLETION-REPORT.md` | Root directory | Project completion report | Project managers, leads |
| `gitignore-secrets.txt` | `scripts/` | Reference for `.gitignore` entries | Anyone setting up git |
| `GITLEAKS-INDEX.md` | Root directory | This file - navigation index | Everyone |

**Path:** `C:\Users\the team\ClaudeProjects\witness-project\`

## Quick Navigation

### I Want To...

#### Install the Hooks
→ **See:** `HOOKS-SETUP.md` → Installation section
→ **Quick:** Run `scripts/setup-hooks.sh`

#### Understand How It Works
→ **See:** `GITLEAKS-SETUP-SUMMARY.md` → Overview & Configuration Details sections

#### See What Was Created
→ **See:** `TASK-66-COMPLETION-REPORT.md`

#### Fix a Problem
→ **See:** `HOOKS-SETUP.md` → Troubleshooting section

#### Add Custom Detection Rules
→ **See:** `GITLEAKS-SETUP-SUMMARY.md` → Configuration Details section

#### Understand Security Implications
→ **See:** `HOOKS-SETUP.md` → Security Considerations section

#### Set Up Git Ignore Properly
→ **See:** `scripts/gitignore-secrets.txt` for examples

#### Test the Setup
→ **See:** `GITLEAKS-SETUP-SUMMARY.md` → Testing the Hook section

## Installation Methods at a Glance

### Method 1: Pre-Commit Framework
**Best for:** Teams and long-term maintenance
```bash
brew install pre-commit
cd witness-project
pre-commit install
```
**Documentation:** `HOOKS-SETUP.md` → Option 1

### Method 2: Standalone Script
**Best for:** Minimal setup, no framework dependencies
```bash
chmod +x scripts/pre-commit-gitleaks.sh
cp scripts/pre-commit-gitleaks.sh .git/hooks/pre-commit
```
**Documentation:** `HOOKS-SETUP.md` → Option 2

### Method 3: Automated Setup
**Best for:** One-command installation
```bash
chmod +x scripts/setup-hooks.sh
./scripts/setup-hooks.sh
```
**Documentation:** `HOOKS-SETUP.md` → Option 3

## Configuration Files Explained

### `.pre-commit-config.yaml`
- Defines which hooks run on each commit
- Specifies gitleaks version (v8.21.2)
- Includes additional code quality checks
- Configured to run on `commit` stage
- File exclusions for lock files

**Edit when:** Adding new hooks, updating versions, changing file exclusions

### `.gitleaks.toml`
- Custom detection rules for Witness project
- Detects: Witness keys, Cloudflare tokens, Firebase creds, Stripe keys
- Allowlist for false positives
- Entropy detection settings
- Verbose output options

**Edit when:** Adding new types of secrets to detect, managing false positives

## Detection Rules

The `.gitleaks.toml` detects:

✓ API keys and tokens (Witness, Cloudflare, Firebase, Stripe)
✓ Private keys and certificates
✓ Database credentials
✓ OAuth tokens
✓ High-entropy strings (likely secrets)
✓ Custom patterns (easy to add)

## Verification Steps

To verify the hook is properly installed and working:

```bash
# 1. Check framework is installed (if using it)
pre-commit --version

# 2. Check gitleaks is installed
gitleaks --version

# 3. Test hook on all files
pre-commit run --all-files

# 4. Test with a fake secret (then remove it!)
echo "STRIPE_KEY=sk_live_abc123def456" > test.txt
git add test.txt
git commit -m "test"  # Should be blocked
git reset --hard HEAD~1
```

## Common Commands

```bash
# Run all hooks on all files
pre-commit run --all-files

# Run only gitleaks
pre-commit run gitleaks --all-files

# Update gitleaks to latest version
pre-commit autoupdate

# Test gitleaks directly
gitleaks detect --verbose --report-path report.json

# Bypass hook (use sparingly!)
git commit --no-verify
```

## File Tree

```
witness-project/
├── .pre-commit-config.yaml          ← Framework config (main)
├── .gitleaks.toml                   ← Detection rules (customize this)
├── HOOKS-SETUP.md                   ← Full guide (start here)
├── GITLEAKS-SETUP-SUMMARY.md        ← Quick reference
├── GITLEAKS-INDEX.md                ← This file
├── TASK-66-COMPLETION-REPORT.md     ← What was done
│
├── scripts/
│   ├── pre-commit-gitleaks.sh       ← Unix hook script
│   ├── pre-commit-gitleaks.bat      ← Windows hook script
│   ├── setup-hooks.sh               ← Automated setup
│   └── gitignore-secrets.txt        ← .gitignore reference
│
└── .git/hooks/
    └── pre-commit                   ← Created after installation
```

## Key Features

✅ **Secret Detection** - Stops commits with API keys, credentials
✅ **Customizable** - Easy to add project-specific patterns
✅ **Cross-Platform** - Windows, macOS, Linux
✅ **Multiple Methods** - Framework, standalone, or automated setup
✅ **Well-Documented** - Comprehensive guides and references
✅ **False Positive Management** - Built-in allowlist
✅ **Easy Maintenance** - Pre-commit handles updates
✅ **Security Focused** - Designed for the Witness project

## Getting Help

### For Setup Issues
→ `HOOKS-SETUP.md` → Installation section

### For Troubleshooting
→ `HOOKS-SETUP.md` → Troubleshooting section

### For Security Questions
→ `HOOKS-SETUP.md` → Security Considerations section

### For Customization
→ `GITLEAKS-SETUP-SUMMARY.md` → Configuration Details section

### For External Help
- Gitleaks: https://gitleaks.io/
- Pre-commit: https://pre-commit.com/
- GitHub secret scanning: https://docs.github.com/en/code-security/secret-scanning

## Next Steps

1. **Choose installation method** (see Installation Methods section)
2. **Run setup** (use `scripts/setup-hooks.sh` for simplicity)
3. **Test it works** (run `pre-commit run --all-files`)
4. **Customize `.gitleaks.toml`** if needed for your project
5. **Share with team** (reference `HOOKS-SETUP.md`)

## Files Summary

| File | Type | Lines | Purpose |
|------|------|-------|---------|
| `.pre-commit-config.yaml` | Config | 61 | Framework setup |
| `.gitleaks.toml` | Config | 65 | Detection rules |
| `pre-commit-gitleaks.sh` | Script | 60+ | Unix hook |
| `pre-commit-gitleaks.bat` | Script | 35+ | Windows hook |
| `setup-hooks.sh` | Script | 120+ | Setup automation |
| `HOOKS-SETUP.md` | Docs | 400+ | Full guide |
| `GITLEAKS-SETUP-SUMMARY.md` | Docs | 300+ | Quick reference |
| `TASK-66-COMPLETION-REPORT.md` | Report | 350+ | Completion details |
| `gitignore-secrets.txt` | Reference | 70+ | .gitignore guide |

## Status

✅ All files created and verified
✅ Cross-platform support enabled
✅ Comprehensive documentation complete
✅ Ready for immediate use

---

**Task #66:** Add gitleaks pre-commit hook for secret detection
**Status:** ✅ COMPLETED
**Created:** February 2, 2026

For detailed information, see the relevant document listed in the "Start Here" section above.
