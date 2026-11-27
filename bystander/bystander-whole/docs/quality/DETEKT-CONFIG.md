# Detekt Configuration for Witness

Detekt is a static analysis tool specifically designed for Kotlin. It catches Kotlin-specific issues that generic linters like Android Lint miss.

## Why Detekt?

### Kotlin-Specific Issues

1. **Coroutine Problems**
   - GlobalScope usage (causes memory leaks)
   - Missing cancellation handling
   - Sleep instead of delay in coroutines
   - Improper dispatcher injection

2. **Kotlin Idiom Violations**
   - Using `!!` (unsafe null assertion)
   - Not using `?.let` or `?.run` appropriately
   - Missing `when` branches
   - Unnecessary explicit types

3. **Complexity Metrics Tuned for Kotlin**
   - Accounts for lambda nesting
   - Understands extension functions
   - Recognizes DSL builders

4. **Security Patterns**
   - Warns about `java.util.Random` (should use SecureRandom)
   - Catches empty catch blocks that swallow exceptions
   - Identifies lateinit that could cause NPE

## Configuration Location

```
witness-validation/app/detekt.yml
```

## Running Detekt

### Local Development

```bash
# Run full analysis
cd witness-validation
./gradlew detekt

# Generate baseline for existing issues
./gradlew detektBaseline
```

### CI Integration

Detekt runs automatically in the GitHub Actions workflow on:
- Push to main/develop
- Pull requests affecting app code

Reports are uploaded as artifacts and SARIF results appear in GitHub Security tab.

## Rule Categories

### Complexity Rules (Enabled, Strict)

| Rule | Threshold | Rationale |
|------|-----------|-----------|
| LongMethod | 60 lines | Long methods are hard to audit for security |
| LongParameterList | 6 params | Too many params indicate poor design |
| ComplexCondition | 4 conditions | Complex conditions hide bugs |
| CyclomaticComplexMethod | 15 | Limits code paths through functions |
| CognitiveComplexMethod | 15 | Limits mental effort to understand |
| NestedBlockDepth | 4 | Deep nesting is hard to follow |
| LargeClass | 600 lines | Forces decomposition |

### Coroutines Rules (Critical for Witness)

| Rule | Why It Matters |
|------|----------------|
| GlobalCoroutineUsage | Prevents leaks during recording |
| SleepInsteadOfDelay | Sleep blocks threads, delay suspends |
| SuspendFunSwallowedCancellation | Ensures uploads can be cancelled |
| InjectDispatcher | Makes code testable |

### Empty Blocks Rules (All Enabled)

Empty blocks often indicate forgotten implementation or swallowed errors:

- EmptyCatchBlock (CRITICAL for evidence app)
- EmptyFunctionBlock
- EmptyIfBlock
- EmptyWhenBlock

### Exceptions Rules (Security-Critical)

| Rule | Why It Matters |
|------|----------------|
| SwallowedException | Swallowed exceptions can silently lose video |
| TooGenericExceptionCaught | Catching `Exception` hides real errors |
| PrintStackTrace | Use proper logging, not console output |
| ThrowingExceptionsWithoutMessageOrCause | Exceptions need context |

### Naming Rules

Consistent naming improves code review:

- ClassNaming: PascalCase
- FunctionNaming: camelCase
- VariableNaming: camelCase
- PackageNaming: lowercase

### Potential Bugs Rules

| Rule | Bug Type |
|------|----------|
| UnsafeCallOnNullableType | NPE risk |
| UncheckedCast | ClassCastException risk |
| MissingWhenCase | Logic errors |
| DoubleMutabilityForCollection | Race conditions |
| LateinitUsage | NPE if not initialized |

### Style Rules

| Rule | Purpose |
|------|---------|
| MagicNumber | Use named constants |
| WildcardImport | Explicit imports are clearer |
| MaxLineLength | 120 chars for readability |
| ReturnCount | Max 3 returns per function |
| ForbiddenMethodCall | Blocks java.util.Random |

### Performance Rules

| Rule | Impact |
|------|--------|
| ArrayPrimitive | Avoid boxing overhead |
| SpreadOperator | Avoid array copying |
| ForEachOnRange | Avoid iterator allocation |

## Customizations for Witness

### Security-Focused Settings

```yaml
# Strict mode - fail on any issue
build:
  maxIssues: 0

# Forbidden insecure methods
ForbiddenMethodCall:
  methods:
    - 'java.util.Random.<init>'  # Use SecureRandom instead
```

### Coroutine Rules Enabled

All coroutine rules are enabled because improper async handling in Witness could cause:
- Lost video chunks during upload
- Memory leaks during long recordings
- Deadlocks during emergency mode

### Exception Handling Strict

```yaml
SwallowedException:
  active: true
  # Only ignore expected exceptions
  ignoredExceptionTypes:
    - 'InterruptedException'
    - 'ParseException'
```

## Reports

### HTML Report
`witness-validation/app/build/reports/detekt/detekt.html`

Interactive HTML report with:
- Issues grouped by category
- Code snippets showing violations
- Links to rule documentation

### XML Report
`witness-validation/app/build/reports/detekt/detekt.xml`

Machine-readable format for CI integration.

### SARIF Report
`witness-validation/app/build/reports/detekt/detekt.sarif`

Uploaded to GitHub Security tab for inline PR annotations.

## Baseline Management

If you need to accept existing issues temporarily:

```bash
# Generate baseline
./gradlew detektBaseline
```

Then uncomment in `build.gradle.kts`:
```kotlin
detekt {
    baseline = file("$projectDir/detekt-baseline.xml")
}
```

**Warning**: Use baselines sparingly. They hide technical debt.

## Suppressing Rules

### File-Level Suppression
```kotlin
@file:Suppress("TooManyFunctions")
```

### Function-Level Suppression
```kotlin
@Suppress("LongMethod")
fun complexButNecessary() {
    // ...
}
```

### Inline Suppression
```kotlin
@Suppress("MagicNumber")
val timeout = 30_000
```

**Always add a comment explaining why the suppression is needed.**

## Integration with Other Tools

Detekt complements but does not replace:

| Tool | Focus |
|------|-------|
| Android Lint | Android-specific issues |
| SpotBugs | Bytecode analysis, security |
| ktlint | Code formatting only |
| Detekt | Kotlin idioms, complexity |

## Troubleshooting

### "Config file not found"
Ensure `detekt.yml` exists at `witness-validation/app/detekt.yml`

### Too Many Issues
1. Generate a baseline: `./gradlew detektBaseline`
2. Fix issues incrementally
3. Remove baseline when clean

### False Positives
Add targeted suppressions with comments:
```kotlin
// Suppressed: Third-party API requires this pattern
@Suppress("TooGenericExceptionCaught")
```

## References

- [Detekt Documentation](https://detekt.dev/)
- [Rule Reference](https://detekt.dev/docs/rules/)
- [Detekt GitHub](https://github.com/detekt/detekt)
