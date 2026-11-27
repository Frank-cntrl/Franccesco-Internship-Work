# Android Lint Configuration

## Overview

This document describes the strict lint configuration for the Witness Android application. Given Witness's security-critical nature (protecting civilian evidence from seizure), we maintain strict lint enforcement.

## Configuration Location

`witness-validation/app/build.gradle.kts` - `lint { }` block

## Philosophy

**Security-first**: Every lint warning related to security is treated as a build failure. For an app that handles sensitive video evidence, there is no acceptable level of security risk.

## Strictness Settings

```kotlin
warningsAsErrors = true  // All warnings become errors
abortOnError = true      // Build fails on any lint error
checkAllWarnings = true  // No checks skipped
```

## Security Checks (Fatal)

These checks will **fail the build immediately** if violated:

| Check | Risk | Why It Matters |
|-------|------|----------------|
| `SetWorldReadable` / `SetWorldWritable` | Data exposure | Video evidence could be accessed by other apps |
| `HardcodedDebugMode` | Debug bypass | Could expose app internals in production |
| `AllowBackup` | Data extraction | Evidence could be extracted via ADB backup |
| `ExportedContentProvider/Receiver/Service` | Attack surface | Unauthorized access to app components |
| `TrustAllX509TrustManager` | MITM attack | Encryption bypassed, uploads intercepted |
| `InsecureRandomness` | Crypto weakness | Predictable keys/nonces compromise E2E encryption |
| `UsesCleartextTraffic` | Interception | Unencrypted traffic can be captured |
| `SetJavaScriptEnabled` | Code injection | XSS in WebViews |
| `HardcodedCredentials` | Credential leak | API keys/secrets exposed |

## Performance Checks

Critical for real-time video recording:

| Check | Impact |
|-------|--------|
| `DrawAllocation` | Memory churn during recording UI |
| `HandlerLeak` | Memory leaks preventing cleanup |
| `WakelockTimeout` | Battery drain, unexpected behavior |
| `StaticFieldLeak` | Context leaks, memory pressure |
| `Recycle` | Cursor/TypedArray leaks |

## Accessibility Checks

Users may be in stressful situations; UI must be operable under stress:

| Check | Purpose |
|-------|---------|
| `ContentDescription` | Screen reader support |
| `TouchTargetSizeCheck` | Usable under stress/movement |
| `ClickableViewAccessibility` | Proper focus handling |
| `TextContrastCheck` | Visibility in varied lighting |

## Suppression Policy

### Acceptable Suppressions

1. **False positives** with documented reasoning
2. **Third-party library issues** we cannot fix
3. **Intentional design decisions** (documented in code)

### Suppression Format

```kotlin
@SuppressLint("ExportedService")  // Required for foreground service notification
class RecordingService : Service() { ... }
```

### Suppression Requires

1. Comment explaining **why** suppression is needed
2. Link to tracking issue if it's a planned fix
3. Periodic review (quarterly) to check if still needed

## Running Lint

```bash
# Full lint check
./gradlew lint

# Lint with HTML report
./gradlew lint --info

# Check specific variant
./gradlew lintDebug
./gradlew lintRelease
```

## Report Outputs

| Format | Location | Use Case |
|--------|----------|----------|
| HTML | `build/reports/lint/lint-results.html` | Human review |
| XML | `build/reports/lint/lint-results.xml` | CI parsing |
| Text | `build/reports/lint/lint-results.txt` | Console output |
| SARIF | `build/reports/lint/lint-results.sarif` | GitHub Security tab |

## CI Integration

The lint check runs as part of the standard build:

```bash
./gradlew assembleDebug  # Lint runs automatically
```

Build will fail if any fatal check is violated.

## Adding New Checks

When adding new lint checks:

1. Start as `enable` (warning)
2. Fix all existing violations
3. Promote to `fatal` if security-related
4. Document in this file

## Baseline (Future)

When codebase stabilizes, consider:

```kotlin
lint {
    baseline = file("lint-baseline.xml")
}
```

This freezes existing issues while preventing new ones. Use sparingly.

## Related Documentation

- [CODE-QUALITY-STANDARDS.md](./CODE-QUALITY-STANDARDS.md) - Unified quality gates
- [ESLINT-CONFIG.md](./ESLINT-CONFIG.md) - Backend TypeScript linting
- [PRIVACY-REDLINES.md](./PRIVACY-REDLINES.md) - Privacy requirements that inform security lint rules
