# Linter and Scanner Results

Run date: 2026-02-03

## Summary

| Tool | Errors | Warnings | Status |
|------|--------|----------|--------|
| ESLint | 71 | 25 | FAIL |
| npm audit | 7 moderate | - | FAIL |
| TypeScript | 0 | 0 | PASS |
| Android Lint | 582 | 0 | FAIL |
| Detekt | 657 | - | FAIL (debt: 15d 20h) |
| ktlint | 11 | - | FAIL |

**Total Issues: 1,353**

---

## Backend

### ESLint

**Status: FAIL** (71 errors, 25 warnings)

#### Security Issues (HIGH PRIORITY)
| File | Line | Issue | Rule |
|------|------|-------|------|
| observability/index.ts | 146, 152, 161, 165 | Generic Object Injection Sink | security/detect-object-injection |
| services/auth.ts | 432 | Generic Object Injection Sink (x2) | security/detect-object-injection |
| services/signature.ts | 90 | Generic Object Injection Sink | security/detect-object-injection |
| services/__tests__/observability.test.ts | 85, 86 | Variable Assigned to Object Injection Sink | security/detect-object-injection |

#### Code Quality Errors
| File | Line | Issue | Rule |
|------|------|-------|------|
| src/index.ts | 457, 488 | Array type using 'Array<T>' forbidden | @typescript-eslint/array-type |
| middleware/auth.ts | 7, 16, 59 | Missing return type / type imports | @typescript-eslint/consistent-type-imports |
| middleware/rateLimit.ts | 61, 70 | Expected { after 'if' condition | curly |
| services/argon2-init.ts | 25, 28 | Missing curly braces, possible race condition | curly, require-atomic-updates |
| types/env.ts | 24, 25 | `import()` type annotations forbidden | @typescript-eslint/consistent-type-imports |

#### Test File Issues
| File | Issue Count | Main Issues |
|------|-------------|-------------|
| auth.test.ts | 10 | Unused vars, missing return types, generic constructors |
| rateLimit.test.ts | 2 | Sort imports |
| contacts.test.ts | 4 | Unused vars, inferrable types |
| emergency.test.ts | 2 | Sort imports, unused eslint-disable |
| observability.test.ts | 4 | Unused vars, object injection |

#### Fixable Issues (32 errors, 20 warnings)
Many issues can be auto-fixed with `npm run lint -- --fix`

---

### npm audit

**Status: FAIL** (7 moderate severity vulnerabilities)

| Package | Severity | Issue | Fix |
|---------|----------|-------|-----|
| esbuild | moderate | Any website can send requests to dev server | Upgrade wrangler to 4.61.1 (breaking) |
| vite | moderate | Depends on vulnerable esbuild | Via wrangler upgrade |
| vite-node | moderate | Depends on vulnerable vite | Via wrangler upgrade |
| vitest | moderate | Depends on vulnerable vite/vite-node | Via wrangler upgrade |
| wrangler | moderate | Depends on vulnerable esbuild/miniflare | Upgrade to 4.61.1 |
| undici | moderate | Unbounded decompression chain DoS | Via wrangler upgrade |
| miniflare | moderate | Depends on vulnerable undici | Via wrangler upgrade |

**Resolution:** All 7 vulnerabilities can be fixed by upgrading wrangler to v4.61.1, but this is a breaking change.

---

### TypeScript

**Status: PASS** (0 errors, 0 warnings)

TypeScript strict checking passed with no issues.

---

## Android

### Android Lint

**Status: FAIL** (582 errors, 0 warnings)

Full report: `app/build/reports/lint/lint-results.html`

#### Build Configuration Issues (560+ errors)
The majority of errors are from **unknown lint check IDs** in build.gradle.kts:

| Issue ID | Status |
|----------|--------|
| ExportedActivity | Unknown (may be deprecated) |
| InsecureRandomness | Unknown |
| UseOfInsecureRandomness | Unknown |
| UsesCleartextTraffic | Unknown |
| WebViewClient | Unknown (suggest WebViewClientOnReceivedSslError) |
| LogNotTimber | Unknown |
| HardcodedCredentials | Unknown |
| PermissionImpliesUnsafeProtectedBroadcast | Unknown |
| FloatMath | Unknown |
| TouchTargetSizeCheck | Unknown |
| DuplicateSpeakableTextCheck | Unknown |
| TextContrastCheck | Unknown |

**Action Required:** Remove or correct unknown lint check IDs in `app/build.gradle.kts` lines 70-142.

#### Real Code Issues
| File | Line | Issue | Severity |
|------|------|-------|----------|
| AudioEncoder.kt | 73 | Missing RECORD_AUDIO permission check | Error |
| NetworkMonitor.kt | 223 | Missing READ_PHONE_STATE permission | Error |
| ProvenanceProvider.kt | 92 | FUSED_PROVIDER requires API 31 (min is 28) | Error |
| HealthCheckService.kt | 194 | isSoftwareOnly requires API 29 (min is 28) | Error |
| WitnessApplication.kt | 294 | Hardcoded /data/ path | Error |
| AndroidManifest.xml | 168, 179 | Digital Asset Links not found on host | Error |
| build.gradle.kts | 18 | OldTargetApi (targetSdk=34, latest is 35) | Error |
| bcprov-jdk18on | - | Invalid package refs (javax.naming) | Error |

---

### Detekt

**Status: FAIL** (657 findings, technical debt: 15d 20h 30min)

Full report: `app/build/reports/detekt/detekt.html`

#### Issue Breakdown by Category
| Category | Count | Description |
|----------|-------|-------------|
| UndocumentedPublicProperty | ~450 | Missing KDoc on public properties |
| EndOfSentenceFormat | ~120 | KDoc sentences not ending with punctuation |
| UndocumentedPublicFunction | ~40 | Missing KDoc on public functions |
| UndocumentedPublicClass | ~30 | Missing KDoc on public classes |
| OutdatedDocumentation | ~10 | KDoc doesn't match signature |
| DeprecatedBlockTag | 4 | Using @deprecated instead of @Deprecated |

#### Most Affected Files
| File | Issues |
|------|--------|
| LocalBackupManager.kt | 25+ |
| RecordingSession.kt | 30+ |
| ProvenanceData.kt | 20+ |
| ChunkEncryptor.kt | 25+ |
| SegmentMuxer.kt | 20+ |
| WrappedKeyStore.kt | 15+ |

---

### ktlint

**Status: FAIL** (11 violations)

Full report: `app/build/reports/ktlint/ktlintKotlinScriptCheck/ktlintKotlinScriptCheck.html`

All violations are in `app/build.gradle.kts`:

| Line | Issue | Rule |
|------|-------|------|
| 17 | Unnecessary long whitespace | standard:no-multi-spaces |
| 63 | Unnecessary long whitespace | standard:no-multi-spaces |
| 64 | Unnecessary long whitespace | standard:no-multi-spaces |
| 65 | Unnecessary long whitespace | standard:no-multi-spaces |
| 87 | Unnecessary long whitespace | standard:no-multi-spaces |
| 87 | Comment in value_argument_list not on separate line | standard:discouraged-comment-location |
| 103 | Unnecessary long whitespace | standard:no-multi-spaces |
| 103 | Comment in value_argument_list not on separate line | standard:discouraged-comment-location |
| 186 | Unnecessary long whitespace | standard:no-multi-spaces |
| 312 | Redundant curly braces | standard:string-template |
| 316 | Redundant curly braces | standard:string-template |

---

## Security Scans

### Gitleaks

**Status: Not installed locally**

Gitleaks is configured as a pre-commit hook but not available as a CLI command. Security scanning should run in CI.

### Semgrep

**Status: Not installed locally**

Semgrep is configured in GitHub Actions CI workflow. Security SAST scanning runs on push/PR.

---

## CI Security Scanners (GitHub Actions)

**Note:** The following security scanners are configured in GitHub Actions but require manual triggering or scheduled execution. The GitHub CLI (`gh`) is not installed locally, so these must be triggered via the GitHub web UI or by installing the CLI.

### Workflows Available

| Workflow | Trigger | Status |
|----------|---------|--------|
| gitleaks.yml | Push to main + Daily 1 AM UTC | AUTO - runs on push |
| nightly-security.yml | Daily 2 AM UTC + manual | SCHEDULED |
| semgrep.yml | Weekly Mon 3 AM UTC + manual | SCHEDULED |
| codeql.yml | Weekly Sun 3 AM UTC + manual | SCHEDULED |
| snyk.yml | Daily 3 AM UTC + manual | SCHEDULED (requires SNYK_TOKEN) |
| mobsf.yml | Manual only | MANUAL |
| zap-scan.yml | Weekly Sun 4 AM UTC + manual | SCHEDULED |

### To Trigger CI Scans

1. **Push to main** - Triggers gitleaks automatically
2. **Manual trigger via GitHub UI:**
   - Go to https://github.com/your-org/witness-project/actions
   - Select workflow
   - Click "Run workflow" > "Run workflow"

3. **Manual trigger via CLI (requires gh installation):**
   ```bash
   gh workflow run nightly-security.yml
   gh workflow run semgrep.yml
   gh workflow run codeql.yml
   gh workflow run snyk.yml
   gh workflow run mobsf.yml
   gh workflow run zap-scan.yml
   ```

### Results Location

- **GitHub Security Tab:** https://github.com/your-org/witness-project/security/code-scanning
- **Workflow Artifacts:** Download from Actions tab after run completes
- **SARIF Reports:** Automatically uploaded to GitHub Security tab

### Pending Results

The following scans have not yet been run and need manual triggering:

| Scanner | Expected Findings | Priority |
|---------|-------------------|----------|
| Semgrep | SAST issues in Kotlin/TypeScript | HIGH |
| CodeQL | Semantic security issues | HIGH |
| SpotBugs/FindSecBugs | Java/Kotlin bytecode issues | HIGH |
| Snyk | Dependency vulnerabilities (may overlap npm audit) | MEDIUM |
| MobSF | APK security analysis | MEDIUM |
| OWASP ZAP | API security fuzzing | MEDIUM |

**Action Required:** Trigger CI workflows manually and update this document with results.

---

## Gradle Configuration Warnings

```
ksp-1.9.20-1.0.14 is too old for kotlin-1.9.21.
Please upgrade ksp or downgrade kotlin-gradle-plugin to 1.9.20.
```

This warning appears 10 times during builds.

---

## Recommended Fix Order

### 1. Critical Security (Do First)
1. **npm audit vulnerabilities** - Evaluate breaking changes from wrangler 4.61.1
2. **Object injection sinks** - Review security/detect-object-injection findings in:
   - `observability/index.ts`
   - `services/auth.ts`
   - `services/signature.ts`
3. **Missing permission checks** - AudioEncoder.kt and NetworkMonitor.kt

### 2. Build Blockers (Lint Errors)
1. **Remove unknown lint IDs** from build.gradle.kts (lines 70-142)
2. **API level guards** - Add SDK version checks for:
   - FUSED_PROVIDER (API 31)
   - isSoftwareOnly (API 29)
3. **Asset Links** - Set up assetlinks.json on witness.app domain

### 3. Code Quality (Errors)
1. **ESLint errors** - Run `npm run lint -- --fix` (fixes 32 errors)
2. **Curly braces** - Add to rateLimit.ts and argon2-init.ts
3. **Race condition** - Fix in argon2-init.ts line 28
4. **ktlint violations** - Run `./gradlew ktlintFormat`

### 4. Documentation (Warnings/Technical Debt)
1. **Detekt documentation** - Add KDoc to public APIs (~657 findings)
2. **KDoc formatting** - Fix sentence endings

### 5. Configuration
1. **Upgrade KSP** to match Kotlin 1.9.21
2. **Update targetSdk** from 34 to 35

---

## Files Changed

| Report | Location |
|--------|----------|
| ESLint | (console output) |
| npm audit | (console output) |
| TypeScript | (no errors) |
| Android Lint | app/build/reports/lint/lint-results.html |
| Detekt | app/build/reports/detekt/detekt.html |
| ktlint | app/build/reports/ktlint/ktlintKotlinScriptCheck/ |
