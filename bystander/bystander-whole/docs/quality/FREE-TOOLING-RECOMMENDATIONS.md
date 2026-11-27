# Free Development Tools for Witness Project

**Purpose:** Recommended free toolchain for code quality, security, and coverage.

**Last updated:** 2026-02-02

---

## Executive Summary

| Category | Recommended Tool | Why |
|----------|------------------|-----|
| **Secret Detection** | Gitleaks | Fast, low false positives, CI-friendly |
| **Dependency Scan** | Trivy | All-in-one, supports npm + Gradle |
| **Kotlin Lint** | detekt + ktlint | Kotlin-native, deep analysis |
| **TypeScript Lint** | ESLint + typescript-eslint | Industry standard |
| **Mobile Security** | mobsfscan | Android-specific patterns |
| **SAST** | Semgrep | OWASP coverage, YAML rules |
| **Kotlin Coverage** | Kover | JetBrains native, better than JaCoCo |
| **TS Coverage** | Istanbul (via Vitest) | Standard, source-map support |
| **Code Quality** | SonarLint (IDE) | Real-time feedback |

---

## Priority Implementation Order

| Priority | Tool | Reason |
|----------|------|--------|
| **1** | Gitleaks | Secrets in encryption app = catastrophic |
| **2** | Trivy | Dependency vulns are #1 attack vector |
| **3** | ESLint + detekt | Catches bugs early, enforces consistency |
| **4** | mobsfscan | Android-specific security patterns |
| **5** | Semgrep | Deeper OWASP security analysis |
| **6** | Kover + Istanbul | Coverage enforcement for security-critical code |
| **7** | ktlint + Biome | Code formatting (lower priority) |
| **8** | SonarLint | Complexity analysis (add after basics solid) |

---

## Tool Details

### 1. Gitleaks (Secret Detection)

```bash
# Install
brew install gitleaks

# Scan repo
gitleaks detect --source . -v

# Pre-commit hook
gitleaks protect --staged
```

**GitHub Action:**
```yaml
- name: Gitleaks
  uses: gitleaks/gitleaks-action@v2
  env:
    GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

### 2. Trivy (Dependency Scanning)

```bash
# Install
brew install trivy

# Scan Gradle project
trivy fs --scanners vuln --pkg-types gradle ./android

# Scan npm project
trivy fs --scanners vuln --pkg-types npm ./backend
```

### 3. Detekt (Kotlin Static Analysis)

```kotlin
// build.gradle.kts
plugins {
    id("io.gitlab.arturbosch.detekt") version "1.23.7"
}

detekt {
    buildUponDefaultConfig = true
    config.setFrom("$projectDir/config/detekt.yml")
}
```

### 4. ESLint + typescript-eslint

```bash
npm install --save-dev eslint @typescript-eslint/parser @typescript-eslint/eslint-plugin
```

```javascript
// eslint.config.mjs
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.strictTypeChecked
);
```

### 5. mobsfscan (Mobile Security)

```bash
pip install mobsfscan
mobsfscan /path/to/android/project
```

### 6. Semgrep (SAST)

```bash
pip install semgrep
semgrep --config=p/owasp-top-ten .
semgrep --config=p/typescript .
semgrep --config=p/kotlin .
```

### 7. Kover (Kotlin Coverage)

```kotlin
// build.gradle.kts
plugins {
    id("org.jetbrains.kotlinx.kover") version "0.9.0"
}

kover {
    reports {
        verify {
            rule {
                minBound(80) // 80% minimum
            }
        }
    }
}
```

---

## Coverage Thresholds

| Metric | Minimum | Target |
|--------|---------|--------|
| Line Coverage | 70% | 85% |
| Branch Coverage | 65% | 80% |
| Function Coverage | 75% | 90% |

---

## Complete GitHub Actions Workflow

```yaml
name: CI

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

jobs:
  secrets:
    name: Secret Detection
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: gitleaks/gitleaks-action@v2
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}

  android:
    name: Android Checks
    runs-on: ubuntu-latest
    needs: secrets
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          java-version: '17'
          distribution: 'temurin'
          cache: 'gradle'
      - run: ./gradlew ktlintCheck detekt lint
        working-directory: android
      - uses: MobSF/mobsfscan@main
        with:
          args: 'android --sarif -o mobsf-results.sarif'
      - run: ./gradlew koverVerify koverXmlReport
        working-directory: android

  backend:
    name: Backend Checks
    runs-on: ubuntu-latest
    needs: secrets
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
      - run: npm ci && npm run lint
        working-directory: backend
      - uses: semgrep/semgrep-action@v1
        with:
          config: p/typescript p/owasp-top-ten
      - run: npm run test:coverage
        working-directory: backend

  dependencies:
    name: Dependency Scan
    runs-on: ubuntu-latest
    needs: secrets
    steps:
      - uses: actions/checkout@v4
      - uses: aquasecurity/trivy-action@master
        with:
          scan-type: 'fs'
          severity: 'CRITICAL,HIGH'
```

---

## Estimated CI Runtime

| Job | Time |
|-----|------|
| Secret Detection | ~30 sec |
| Android Checks | ~5-8 min |
| Backend Checks | ~2-3 min |
| Dependency Scan | ~1-2 min |
| **Total (parallel)** | **~8-10 min** |

---

## Tools NOT Recommended

| Tool | Reason |
|------|--------|
| TruffleHog | Higher false positives than Gitleaks |
| OWASP Dependency-Check | Slower than Trivy |
| SonarQube Server | Requires self-hosting, overkill |
| JaCoCo | Kover better for Kotlin |
| Snyk | Free tier limited (200 tests/month) |
| TSLint | Deprecated since 2019 |

---

## Implementation Timeline

| Week | Tools |
|------|-------|
| 1 | Gitleaks + Trivy (security foundation) |
| 2 | detekt + ESLint + ktlint (code quality) |
| 3 | mobsfscan + Semgrep (security depth) |
| 4 | Kover + Istanbul (coverage enforcement) |
