# ESLint Configuration (Backend TypeScript)

## Overview

This document describes the strict ESLint configuration for the Witness backend (Cloudflare Workers). The backend handles encrypted video uploads and authentication - security is paramount.

## Configuration Location

`witness-validation/backend/eslint.config.js`

## Philosophy

**Zero tolerance for security issues**: Every security-related lint rule is set to `error`. The backend processes user video evidence; a security flaw could expose protected content.

## Configuration Highlights

### TypeScript Strict Mode

We use `tseslint.configs.strict` as a baseline, then add additional strictness:

```javascript
...tseslint.configs.strict,
...tseslint.configs.stylistic,
```

### Security Plugin

All security rules from `eslint-plugin-security` are elevated to errors:

```javascript
'security/detect-object-injection': 'error',
'security/detect-non-literal-regexp': 'error',
'security/detect-unsafe-regex': 'error',
// ... and more
```

## Rule Categories

### Security Rules (ERRORS - Non-Negotiable)

| Rule | Risk | Mitigation |
|------|------|------------|
| `detect-object-injection` | Prototype pollution | Use Map/Set or validate keys |
| `detect-non-literal-regexp` | ReDoS attack | Compile regex at build time |
| `detect-unsafe-regex` | ReDoS attack | Use safe-regex validator |
| `detect-eval-with-expression` | Code injection | Never use eval |
| `detect-child-process` | Command injection | Use safe alternatives |
| `detect-possible-timing-attacks` | Info leakage | Use constant-time comparison |
| `detect-bidi-characters` | Source manipulation | Block unicode direction overrides |

### TypeScript Strict Rules (ERRORS)

| Rule | Purpose |
|------|---------|
| `no-explicit-any` | Force proper typing |
| `explicit-function-return-type` | Clear API contracts |
| `no-floating-promises` | Catch unhandled async errors |
| `no-misused-promises` | Prevent async in wrong contexts |
| `await-thenable` | Only await actual promises |
| `require-await` | Detect unnecessary async |
| `strict-boolean-expressions` | Prevent truthiness bugs |
| `prefer-nullish-coalescing` | Explicit null handling |
| `prefer-optional-chain` | Safer property access |

### Code Quality Rules (ERRORS)

| Rule | Purpose |
|------|---------|
| `no-console` | Use structured logging (warn allowed) |
| `no-eval` | Prevent code injection |
| `no-implied-eval` | Catch setTimeout('code') patterns |
| `no-new-func` | Prevent Function() code injection |
| `eqeqeq` | Always use === |
| `curly` | Prevent dangling statement bugs |

### Async/Promise Safety (ERRORS)

| Rule | Purpose |
|------|---------|
| `no-async-promise-executor` | Prevent unhandled errors |
| `no-promise-executor-return` | Catch common mistake |
| `require-atomic-updates` | Race condition prevention |

## Test File Relaxations

Test files (`**/__tests__/**/*.ts`, `**/*.test.ts`) have relaxed rules:

```javascript
{
  files: ['**/__tests__/**/*.ts', '**/*.test.ts'],
  rules: {
    '@typescript-eslint/no-explicit-any': 'warn',      // Mocking flexibility
    '@typescript-eslint/no-non-null-assertion': 'off', // Test assertions
    '@typescript-eslint/no-floating-promises': 'off',  // Test runners handle
  },
}
```

## Running ESLint

```bash
# Check all files
npm run lint

# Check with auto-fix
npx eslint . --fix

# Check specific file
npx eslint src/middleware/auth.ts
```

## Fixing Common Issues

### `no-explicit-any`

```typescript
// Bad
function process(data: any) { ... }

// Good
interface ChunkData {
  id: string;
  content: ArrayBuffer;
}
function process(data: ChunkData) { ... }
```

### `explicit-function-return-type`

```typescript
// Bad
const handler = async (c) => { ... }

// Good
const handler = async (c: Context): Promise<Response> => { ... }
```

### `detect-object-injection`

```typescript
// Bad
const value = obj[userInput];

// Good
const map = new Map(Object.entries(obj));
const value = map.get(userInput);

// Or validate the key
const allowedKeys = ['id', 'name'] as const;
if (allowedKeys.includes(userInput as typeof allowedKeys[number])) {
  const value = obj[userInput as keyof typeof obj];
}
```

### `no-floating-promises`

```typescript
// Bad
doSomethingAsync();

// Good
await doSomethingAsync();

// Or explicitly ignore
void doSomethingAsync();  // Fire-and-forget (with void keyword)
```

## Suppression Policy

### Acceptable Suppressions

Use `// eslint-disable-next-line` only when:

1. **False positive** with documented reasoning
2. **Intentional design** with security review
3. **Third-party constraint** we cannot change

### Format

```typescript
// eslint-disable-next-line security/detect-object-injection -- key validated above
const value = obj[validatedKey];
```

### Never Suppress

- `detect-eval-with-expression`
- `detect-child-process`
- `no-eval`
- `no-implied-eval`

These are absolute security boundaries.

## CI Integration

ESLint runs as part of the build:

```bash
npm run build  # Includes typecheck + lint
```

Build fails on any error.

## Related Documentation

- [CODE-QUALITY-STANDARDS.md](./CODE-QUALITY-STANDARDS.md) - Unified quality gates
- [ANDROID-LINT-CONFIG.md](./ANDROID-LINT-CONFIG.md) - Android app linting
- [PRIVACY-REDLINES.md](./PRIVACY-REDLINES.md) - Privacy requirements informing security rules
