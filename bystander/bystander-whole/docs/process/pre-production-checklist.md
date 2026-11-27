# Pre-Production Checklist

Items that must be addressed before Alpha/Beta/Production releases.

---

## Security Configuration

### Backend: Production Mode Flag

All backend security features are controlled by a single flag:

- **File:** `witness-validation/backend/src/config/environment.ts`
- **Line:** `export const IS_PRODUCTION = false;`
- **Action:** Set to `true` for Alpha/Beta/Production
- **Controls:**
  - Password validation (NIST 800-63B compliant)
  - Rate limiting on authentication endpoints

When `IS_PRODUCTION = true`:
- Password validation enforced (minimum 15 characters, common password check)
- Rate limiting active (5 login attempts/15min, 3 signups/hour)

When `IS_PRODUCTION = false` (test mode):
- Any non-empty password accepted
- No rate limiting

### Android: Automatic via BuildConfig

Android security features are controlled automatically by build type:

- **Mechanism:** Uses `BuildConfig.DEBUG`
- **No manual changes required**
- **Debug builds:** Validation bypassed for easier testing
- **Release builds:** Full validation enforced automatically

Files using this pattern:
- `PasswordValidator.kt` - Uses `!BuildConfig.DEBUG` for validation

---

## Testing Requirements

Before each release tier:

### Alpha

**Enable Production Security:**
- [ ] Backend: `IS_PRODUCTION = true` in `config/environment.ts`
- [ ] Android: Build release variant (validation automatic)

**E2E Test Security Features (not yet tested):**
- [ ] Password validation: weak password rejected in UI
- [ ] Password validation: common password rejected (e.g., "password123456")
- [ ] Password validation: HaveIBeenPwned check works (try known breached password)
- [ ] Rate limiting: login blocked after 5 attempts in 15 min
- [ ] Rate limiting: signup blocked after 3 attempts in 1 hour
- [ ] Rate limit error message is user-friendly

**Run CI Manually:**
- [ ] Trigger workflows manually via workflow_dispatch (keep auto-triggers disabled)
- [ ] All CI checks pass (lint, security scans, coverage)
- [ ] Fix any findings before proceeding

**Regression Testing:**
- [ ] Full test suite passes
- [ ] Manual e2e core loop tested (recorder + watcher)
- [ ] No P0/P1 bugs open

### Beta
- [ ] All Alpha requirements
- [ ] Security audit completed
- [ ] Performance testing completed

### Production
- [ ] All Beta requirements
- [ ] Penetration testing completed
- [ ] Privacy review completed

---

## CI Workflows

CI workflows are disabled during active development to conserve GitHub Actions quota.

### Currently Active
- `gitleaks.yml` - Credential leak detection (fast, critical)

### Disabled (re-enable for Alpha)
```
.github/workflows/
├── android-ci.yml.disabled      # Build, test, lint, coverage
├── backend-ci.yml.disabled      # Build, test, lint
├── codeql.yml.disabled          # Security analysis
├── security.yml.disabled        # npm audit
├── snyk.yml.disabled            # Dependency vulnerabilities
├── nightly-security.yml.disabled # Deep security scans
├── semgrep.yml.disabled         # SAST
├── mobsf.yml.disabled           # Mobile security
├── zap-scan.yml.disabled        # OWASP ZAP
├── load-test.yml.disabled       # k6 performance
└── release.yml.disabled         # Release automation
```

### Manual Trigger Process

Keep workflows disabled to conserve quota. Trigger manually when needed:

```bash
# Trigger a specific workflow manually
gh workflow run android-ci.yml.disabled  # Won't work - need to rename first

# Option 1: Temporarily rename, run, then re-disable
git mv .github/workflows/android-ci.yml.disabled .github/workflows/android-ci.yml
git push
# Go to GitHub Actions tab → select workflow → "Run workflow" button
# After run completes, rename back to .disabled

# Option 2: Run checks locally (preferred)
./gradlew assembleDebug lint testDebugUnitTest  # Android
npm run build && npm run lint && npm test        # Backend
semgrep scan --config auto witness-validation/   # Security
npm audit                                         # Dependencies
```

### Before Alpha Tag
- [ ] Fix any lint errors (ktlint, detekt, ESLint)
- [ ] Fix any security findings (Semgrep, npm audit)
- [ ] Ensure tests pass
- [ ] All checks green (local or manual CI run)

---

## How to Add Items

When adding a new security feature that needs test-mode bypass:

**Backend:**
1. Import `IS_PRODUCTION` from `../config/environment`
2. Check `if (!IS_PRODUCTION)` to bypass in test mode
3. Add the feature to the "Controls" list above

**Android:**
1. Use `BuildConfig.DEBUG` directly
2. Document the file in the "Files using this pattern" list above
