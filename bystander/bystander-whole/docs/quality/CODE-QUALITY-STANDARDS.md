# Code Quality Standards

## Overview

This document defines the unified quality gates for the Witness project. All code must pass these gates before merge.

## Quality Gate Summary

| Check | Android | Backend | Threshold |
|-------|---------|---------|-----------|
| Lint | `./gradlew lint` | `npm run lint` | 0 errors |
| Type Check | N/A (Kotlin) | `npm run typecheck` | 0 errors |
| Build | `./gradlew assembleDebug` | `npm run build` | Success |
| Tests | `./gradlew test` | `npm run test` | 100% pass |
| Security Lint | Included in lint | Included in lint | 0 errors |

## Running All Quality Checks

### Android

```bash
cd witness-validation
./gradlew assembleDebug  # Includes lint
./gradlew lint           # Lint only
./gradlew test           # Unit tests
```

### Backend

```bash
cd witness-validation/backend
npm run build            # typecheck + lint + dry-run deploy
npm run lint             # ESLint only
npm run typecheck        # TypeScript only
npm run test             # Vitest
```

## Security Standards

### Non-Negotiable Security Rules

These rules MUST pass. No exceptions, no suppressions:

#### Android
- No world-readable/writable files
- No exported components without permission checks
- No cleartext traffic
- No `android:debuggable=true` in release
- No `android:allowBackup=true` without encryption
- No hardcoded credentials

#### Backend
- No `eval()` or `new Function()`
- No dynamic `require()` or `import()`
- No command injection vectors
- All user input validated before use
- All async errors handled
- Constant-time comparison for secrets

### Security Lint Enforcement

Both platforms treat security warnings as build failures:

- **Android**: `warningsAsErrors = true` with security checks in `fatal`
- **Backend**: All `security/*` rules set to `error`

## Type Safety Standards

### TypeScript (Backend)

Strict mode enabled with additional constraints:

```typescript
// tsconfig.json
{
  "compilerOptions": {
    "strict": true,           // All strict flags
    "noImplicitAny": true,    // No implicit any
    "strictNullChecks": true, // Null safety
  }
}
```

ESLint enforces:
- `@typescript-eslint/no-explicit-any`: error
- `@typescript-eslint/explicit-function-return-type`: error
- `@typescript-eslint/strict-boolean-expressions`: error

### Kotlin (Android)

Compiler warnings treated as errors in release builds. Null safety enforced by language design.

## Code Style

### Naming Conventions

| Type | Android (Kotlin) | Backend (TypeScript) |
|------|------------------|----------------------|
| Classes | PascalCase | PascalCase |
| Functions | camelCase | camelCase |
| Constants | SCREAMING_SNAKE | SCREAMING_SNAKE |
| Files | PascalCase.kt | kebab-case.ts |
| Interfaces | PascalCase | PascalCase (no I prefix) |

### Import Organization

Both platforms: Group imports logically, sort alphabetically within groups.

## Documentation Standards

### Required Documentation

1. **Public APIs**: All public functions need JSDoc/KDoc
2. **Security decisions**: Comment explaining why security-sensitive code exists
3. **Suppressions**: Every lint suppression needs justification

### Format

```typescript
/**
 * Verifies an Ed25519 signature against the expected public key.
 *
 * @param message - The signed message (Base64)
 * @param signature - The signature to verify (Base64)
 * @param publicKey - The signer's public key (Base64)
 * @returns True if signature is valid
 *
 * @security Uses constant-time comparison internally
 */
```

## Error Handling Standards

### Backend

```typescript
// All async functions must handle errors
try {
  await riskyOperation();
} catch (error) {
  logger.error('operation_failed', error as Error);
  // Return appropriate HTTP error
  return c.json({ error: 'Operation failed' }, 500);
}
```

### Android

```kotlin
// Use Result type for operations that can fail
suspend fun uploadChunk(chunk: ByteArray): Result<ChunkResponse> =
  runCatching {
    api.upload(chunk)
  }.onFailure { error ->
    Sentry.captureException(error)
  }
```

## Performance Standards

### Android

- No allocations in `onDraw()` or recording hot path
- No blocking on main thread
- WorkManager for background uploads
- Lifecycle-aware coroutines

### Backend

- All DB queries must be parameterized
- No N+1 query patterns
- Response times logged via observability middleware
- Large responses streamed

## Suppression Guidelines

### When Suppression Is Acceptable

1. **False positive**: Documented with reasoning
2. **Third-party limitation**: Link to upstream issue
3. **Intentional design**: Security review completed
4. **Pending fix**: Link to tracking issue

### Suppression Format

```typescript
// eslint-disable-next-line rule-name -- justification here
```

```kotlin
@Suppress("RuleName") // justification here
```

### Review Process

- All suppressions require code review
- Security-related suppressions require security review
- Quarterly audit to remove stale suppressions

## CI/CD Integration

### Pre-Commit

Future: husky + lint-staged for backend, ktlint for Android

### Pull Request Checks

1. Build succeeds (includes lint)
2. All tests pass
3. No new suppressions without approval
4. Type check passes

### Main Branch Protection

- All checks required to pass
- No direct pushes to main
- Squash merge only

## Related Documentation

- [ANDROID-LINT-CONFIG.md](./ANDROID-LINT-CONFIG.md) - Android lint details
- [ESLINT-CONFIG.md](./ESLINT-CONFIG.md) - Backend ESLint details
- [TEST-STRATEGY.md](./TEST-STRATEGY.md) - Testing approach
- [PRIVACY-REDLINES.md](./PRIVACY-REDLINES.md) - Privacy requirements

## Changelog

| Date | Change |
|------|--------|
| 2025-02 | Initial strict configuration |
