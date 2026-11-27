# MobSF Security Analysis Guide

Mobile Security Framework (MobSF) is used to perform static security analysis on the Witness Android APK. This document covers setup, usage, and initial findings.

## Table of Contents

- [Overview](#overview)
- [What MobSF Checks](#what-mobsf-checks)
- [Quick Start](#quick-start)
- [Local Setup (Docker)](#local-setup-docker)
- [Automation Scripts](#automation-scripts)
- [CI/CD Integration](#cicd-integration)
- [Running Analysis](#running-analysis)
- [Understanding Results](#understanding-results)
- [Initial Findings](#initial-findings)
- [Remediation Guidelines](#remediation-guidelines)
- [Troubleshooting](#troubleshooting)

---

## Overview

MobSF provides automated security analysis for Android APKs, covering:
- Static analysis of code and configuration
- Manifest security assessment
- Permission analysis
- Hardcoded secret detection
- Library vulnerability scanning
- Binary protection checks

**Why MobSF for Witness?**
As an app handling encrypted video evidence and user location data, security vulnerabilities could:
- Expose user footage to unauthorized parties
- Compromise trusted contact information
- Enable surveillance by malicious actors
- Undermine the core mission of protecting evidence

---

## What MobSF Checks

### Security Categories

| Category | Description | Priority for Witness |
|----------|-------------|---------------------|
| **Hardcoded Secrets** | API keys, passwords, tokens in code | CRITICAL |
| **Permissions** | Dangerous/excessive Android permissions | HIGH |
| **Manifest Security** | Exported components, backup settings | HIGH |
| **Network Security** | TLS config, certificate pinning | CRITICAL |
| **Code Issues** | SQL injection, path traversal, etc. | HIGH |
| **Binary Protections** | PIE, stack canary, RELRO | MEDIUM |
| **Library Vulnerabilities** | Known CVEs in dependencies | HIGH |
| **Crypto Issues** | Weak algorithms, hardcoded IVs | CRITICAL |

### Witness-Specific Concerns

Given the app's purpose, pay special attention to:

1. **Encryption Implementation**
   - No hardcoded encryption keys
   - No weak crypto algorithms (DES, MD5, etc.)
   - Proper IV generation

2. **Network Security**
   - Certificate pinning for API endpoints
   - No cleartext traffic allowed
   - TLS 1.2+ enforcement

3. **Data Storage**
   - No sensitive data in SharedPreferences
   - Encrypted local storage
   - Proper file permissions

4. **Permission Minimization**
   - Only request necessary permissions
   - Justify each dangerous permission

---

## Quick Start

### Windows (PowerShell)

```powershell
# Navigate to project root
cd C:\Users\the team\ClaudeProjects\witness-project

# Start MobSF
.\scripts\run-mobsf.ps1 -Command start

# Analyze the debug APK
.\scripts\run-mobsf.ps1 -Command analyze

# Stop MobSF when done
.\scripts\run-mobsf.ps1 -Command stop
```

### Linux/macOS (Bash)

```bash
# Navigate to project root
cd /path/to/witness-project

# Make script executable
chmod +x scripts/run-mobsf.sh

# Start MobSF
./scripts/run-mobsf.sh start

# Analyze the debug APK
./scripts/run-mobsf.sh analyze

# Stop MobSF when done
./scripts/run-mobsf.sh stop
```

---

## Local Setup (Docker)

### Prerequisites

- Docker Desktop installed and running
- At least 4GB RAM available for Docker
- Debug APK built (`./gradlew assembleDebug`)

### Manual Docker Commands

```bash
# Pull MobSF image
docker pull opensecurity/mobile-security-framework-mobsf:latest

# Start MobSF container
docker run -it --rm \
  --name witness-mobsf \
  -p 8000:8000 \
  opensecurity/mobile-security-framework-mobsf:latest

# MobSF will be available at http://localhost:8000
```

### Persistent Container (Recommended)

```bash
# Create persistent container (data survives restarts)
docker run -d \
  --name witness-mobsf \
  -p 8000:8000 \
  -v mobsf-data:/home/mobsf/.MobSF \
  opensecurity/mobile-security-framework-mobsf:latest

# Start/stop as needed
docker start witness-mobsf
docker stop witness-mobsf
```

---

## Automation Scripts

### PowerShell Script (Windows)

**Location:** `scripts/run-mobsf.ps1`

```powershell
# Available commands
.\run-mobsf.ps1 -Command start      # Start MobSF container
.\run-mobsf.ps1 -Command stop       # Stop MobSF container
.\run-mobsf.ps1 -Command status     # Check if running
.\run-mobsf.ps1 -Command analyze    # Analyze default debug APK
.\run-mobsf.ps1 -Command analyze -ApkPath "path\to\app.apk"  # Analyze specific APK
.\run-mobsf.ps1 -Command help       # Show help
```

### Bash Script (Linux/macOS)

**Location:** `scripts/run-mobsf.sh`

```bash
# Available commands
./run-mobsf.sh start              # Start MobSF container
./run-mobsf.sh stop               # Stop MobSF container
./run-mobsf.sh status             # Check if running
./run-mobsf.sh analyze            # Analyze default debug APK
./run-mobsf.sh analyze path/to/app.apk  # Analyze specific APK
./run-mobsf.sh help               # Show help
```

### Output

Reports are saved to `docs/security/mobsf-reports/`:
- `mobsf-report-YYYYMMDD-HHMMSS.json` - Full analysis data
- `mobsf-report-YYYYMMDD-HHMMSS.pdf` - Printable report

---

## CI/CD Integration

### GitHub Actions Workflow

**Location:** `.github/workflows/mobsf.yml`

The workflow:
1. Builds the debug APK
2. Spins up MobSF as a service container
3. Uploads APK and runs analysis
4. Generates JSON report
5. Uploads reports as artifacts
6. Warns on high-severity issues

### Triggers

- Push to `witness-validation/app/**`
- Pull requests touching app code
- Manual trigger via workflow_dispatch

### Secrets Required

| Secret | Description |
|--------|-------------|
| `MOBSF_API_KEY` | Optional. If not set, uses default behavior. |

### Viewing Results

1. Go to Actions tab in GitHub
2. Click on the MobSF workflow run
3. Check the summary for key metrics
4. Download `mobsf-reports` artifact for full analysis

---

## Running Analysis

### Via Web Interface (Recommended for First Time)

1. Start MobSF: `.\scripts\run-mobsf.ps1 -Command start`
2. Open http://localhost:8000 in browser
3. Drag and drop APK file onto the page
4. Wait for analysis (2-5 minutes for typical APK)
5. Review results in the web interface
6. Download PDF report if needed

### Via API (Automated)

The automation scripts use MobSF's REST API:

```bash
# Upload APK
curl -X POST -H "Authorization: API_KEY" \
  -F "file=@app-debug.apk" \
  http://localhost:8000/api/v1/upload

# Start scan
curl -X POST -H "Authorization: API_KEY" \
  -d "hash=HASH_FROM_UPLOAD" \
  http://localhost:8000/api/v1/scan

# Get JSON report
curl -X POST -H "Authorization: API_KEY" \
  -d "hash=HASH" \
  http://localhost:8000/api/v1/report_json

# Get PDF report
curl -X POST -H "Authorization: API_KEY" \
  -d "hash=HASH" \
  http://localhost:8000/api/v1/download_pdf -o report.pdf
```

---

## Understanding Results

### Security Score

MobSF assigns a security score out of 100:

| Score | Rating | Action |
|-------|--------|--------|
| 80-100 | Good | Monitor for regressions |
| 60-79 | Fair | Address high-severity issues |
| 40-59 | Poor | Prioritize security fixes |
| 0-39 | Critical | Stop and fix before release |

### Severity Levels

| Level | Color | Meaning |
|-------|-------|---------|
| High | Red | Must fix before release |
| Warning | Orange | Should fix, may be acceptable |
| Info | Blue | Best practice recommendations |
| Secure | Green | Correctly implemented |

### Key Sections to Review

1. **Security Score Dashboard** - Overall health
2. **Manifest Analysis** - Component exposure, permissions
3. **Code Analysis** - Static analysis findings
4. **File Analysis** - Embedded files, hardcoded data
5. **Binary Analysis** - Native library protections
6. **NIAP Analysis** - Government security compliance

---

## Initial Findings

> **Note:** Run MobSF analysis and update this section with actual findings.

### Analysis Date
_Pending initial analysis_

### APK Information
- **Package:** com.witness.app
- **Version:** TBD
- **Min SDK:** TBD
- **Target SDK:** TBD

### Summary

| Severity | Count | Status |
|----------|-------|--------|
| High | - | - |
| Medium | - | - |
| Low | - | - |
| Info | - | - |

### Critical Findings

_To be populated after analysis_

### Recommended Actions

_To be populated after analysis_

---

## Remediation Guidelines

### Hardcoded Secrets

**Problem:** API keys, passwords, or tokens in source code.

**Solution:**
```kotlin
// BAD - hardcoded
val apiKey = "sk-1234567890abcdef"

// GOOD - from BuildConfig (set via local.properties or CI secrets)
val apiKey = BuildConfig.API_KEY

// GOOD - from encrypted storage
val apiKey = encryptedPrefs.getString("api_key", null)
```

### Insecure Permissions

**Problem:** Requesting unnecessary dangerous permissions.

**Solution:**
- Review each permission in AndroidManifest.xml
- Remove unused permissions
- Use runtime permission requests
- Document justification for each dangerous permission

### Network Security

**Problem:** Allowing cleartext traffic or weak TLS.

**Solution:**
```xml
<!-- res/xml/network_security_config.xml -->
<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>

    <!-- Certificate pinning for API -->
    <domain-config>
        <domain includeSubdomains="true">api.witness.app</domain>
        <pin-set>
            <pin digest="SHA-256">AAAA...</pin>
            <pin digest="SHA-256">BBBB...</pin>
        </pin-set>
    </domain-config>
</network-security-config>
```

### Exported Components

**Problem:** Activities/Services exported without proper protection.

**Solution:**
```xml
<!-- BAD - exported without protection -->
<activity android:name=".SensitiveActivity"
    android:exported="true" />

<!-- GOOD - not exported if not needed -->
<activity android:name=".SensitiveActivity"
    android:exported="false" />

<!-- GOOD - protected by permission if must be exported -->
<activity android:name=".SensitiveActivity"
    android:exported="true"
    android:permission="com.witness.INTERNAL" />
```

### Weak Cryptography

**Problem:** Using deprecated algorithms (MD5, SHA1, DES).

**Solution:**
```kotlin
// BAD
val digest = MessageDigest.getInstance("MD5")

// GOOD
val digest = MessageDigest.getInstance("SHA-256")

// BAD
val cipher = Cipher.getInstance("DES/ECB/PKCS5Padding")

// GOOD
val cipher = Cipher.getInstance("AES/GCM/NoPadding")
```

---

## Troubleshooting

### Docker Issues

**Problem:** Container won't start
```bash
# Check if port is in use
netstat -an | findstr 8000

# Check Docker logs
docker logs witness-mobsf
```

**Problem:** Out of memory
```bash
# Increase Docker memory in Docker Desktop settings
# Recommended: 4GB minimum for MobSF
```

### API Issues

**Problem:** Can't get API key
```bash
# Get key from container
docker exec witness-mobsf cat /home/mobsf/.MobSF/secret
```

**Problem:** 401 Unauthorized
- Ensure API key is correct
- Check if MobSF has fully initialized (wait 30+ seconds after start)

### Analysis Issues

**Problem:** Scan takes too long
- Large APKs (50MB+) may take 10+ minutes
- Native libraries increase analysis time
- Check Docker resource allocation

**Problem:** Empty report
- Verify APK was uploaded successfully
- Check MobSF logs: `docker logs witness-mobsf`
- Try manual upload via web interface

---

## Related Documentation

- [Semgrep Findings](./SEMGREP-FINDINGS.md) - Static code analysis
- [Architecture Spec](../specs/architecture-overview.md) - Security architecture (canonical)
- [Decisions Log](../specs/decisions-log.md) - Architecture decisions (canonical)

---

## Changelog

| Date | Change |
|------|--------|
| 2026-02-02 | Initial setup documentation |
