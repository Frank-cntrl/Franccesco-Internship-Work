# ktlint Configuration

ktlint enforces consistent Kotlin code style across the Witness codebase based on the official Kotlin coding conventions and Android Kotlin style guide.

## Overview

ktlint is a static code analysis tool that:
- Enforces consistent formatting and style
- Catches common style violations automatically
- Provides auto-fix capability for most issues
- Integrates with CI to prevent style drift

## Configuration

### Gradle Plugin

The ktlint Gradle plugin (version 12.1.0) is configured in `witness-validation/app/build.gradle.kts`:

```kotlin
plugins {
    id("org.jlleitschuh.gradle.ktlint") version "12.1.0"
}

ktlint {
    android.set(true)
    outputColorName.set("RED")
    ignoreFailures.set(false)
    enableExperimentalRules.set(false)
    reporters {
        reporter(org.jlleitschuh.gradle.ktlint.reporter.ReporterType.PLAIN)
        reporter(org.jlleitschuh.gradle.ktlint.reporter.ReporterType.HTML)
        reporter(org.jlleitschuh.gradle.ktlint.reporter.ReporterType.SARIF)
    }
}
```

### EditorConfig

Style rules are configured in `witness-validation/.editorconfig`:

| Setting | Value | Purpose |
|---------|-------|---------|
| `max_line_length` | 120 | Maximum line width |
| `indent_size` | 4 | Spaces per indentation level |
| `continuation_indent_size` | 4 | Indentation for continuation lines |
| `insert_final_newline` | true | Ensure files end with newline |
| `ktlint_code_style` | android_studio | Use Android Studio conventions |

## Usage

### Check Code Style

```bash
cd witness-validation
./gradlew ktlintCheck
```

### Auto-Fix Issues

```bash
cd witness-validation
./gradlew ktlintFormat
```

### Check Specific Source Sets

```bash
# Main source only
./gradlew ktlintMainSourceSetCheck

# Test source only
./gradlew ktlintTestSourceSetCheck
```

## CI Integration

ktlint runs automatically in the Android CI workflow (`.github/workflows/android-ci.yml`):

1. Runs on every push to `main`/`develop` and on pull requests
2. Generates HTML and SARIF reports
3. Reports are uploaded as artifacts
4. Summary is posted to GitHub Actions

### Viewing Results

- **GitHub Actions Summary**: View issue count directly in the workflow run
- **HTML Report**: Download from workflow artifacts for detailed issues
- **SARIF Report**: Integrates with GitHub Code Scanning (if enabled)

## Rules

ktlint uses the official Kotlin coding conventions with Android-specific adjustments:

### Enabled by Default
- Indentation (4 spaces)
- No trailing whitespace
- Final newline required
- Import ordering
- No wildcard imports (with exceptions)
- Proper spacing around operators
- Consistent brace placement

### Android-Specific
- Package naming follows Android conventions
- Annotation placement on separate lines
- Parameter list formatting

### Disabled/Customizable

To disable a specific rule, add to `.editorconfig`:

```ini
[*.{kt,kts}]
ktlint_standard_no-wildcard-imports = disabled
```

## Common Issues and Fixes

### 1. Line Length Exceeded

**Issue**: Line exceeds 120 characters
**Fix**: Break line at logical points or extract variables

```kotlin
// Before
val result = someVeryLongFunctionName(parameter1, parameter2, parameter3, parameter4)

// After
val result = someVeryLongFunctionName(
    parameter1,
    parameter2,
    parameter3,
    parameter4
)
```

### 2. Import Ordering

**Issue**: Imports not in correct order
**Fix**: Run `ktlintFormat` to auto-fix

### 3. Trailing Comma

**Issue**: Missing trailing comma in multi-line lists
**Fix**: Add trailing comma after last element

```kotlin
// Before
enum class Status {
    PENDING,
    COMPLETE
}

// After
enum class Status {
    PENDING,
    COMPLETE,  // trailing comma
}
```

### 4. Spacing Issues

**Issue**: Inconsistent spacing around operators/keywords
**Fix**: `ktlintFormat` handles automatically

## IDE Integration

### Android Studio

1. Install the "ktlint" plugin from JetBrains Marketplace
2. Enable "Format on Save" for automatic formatting
3. Or use the EditorConfig file for consistent settings

### VS Code

1. Install the "EditorConfig for VS Code" extension
2. EditorConfig settings apply automatically

## Reports Location

After running `ktlintCheck`, reports are generated at:

```
witness-validation/app/build/reports/ktlint/
├── ktlintMainSourceSetCheck/
│   ├── ktlintMainSourceSetCheck.html
│   ├── ktlintMainSourceSetCheck.sarif
│   └── ktlintMainSourceSetCheck.txt
└── ktlintTestSourceSetCheck/
    ├── ktlintTestSourceSetCheck.html
    ├── ktlintTestSourceSetCheck.sarif
    └── ktlintTestSourceSetCheck.txt
```

## Troubleshooting

### Build Fails Due to Style Issues

1. Run `./gradlew ktlintFormat` to auto-fix
2. Review remaining issues in the report
3. Manually fix issues that can't be auto-fixed
4. Commit the formatted code

### ktlint Version Conflicts

If you see version conflicts, ensure your project uses a consistent Kotlin version:

```kotlin
// build.gradle.kts (root)
plugins {
    id("org.jetbrains.kotlin.android") version "1.9.21" apply false
}
```

### Excluding Generated Files

Generated files are automatically excluded. To exclude additional paths:

```kotlin
ktlint {
    filter {
        exclude("**/generated/**")
        exclude("**/build/**")
    }
}
```

## Best Practices

1. **Run ktlintFormat before committing**: Prevents CI failures
2. **Use pre-commit hooks**: Automate style checks locally
3. **Review ktlint output**: Learn from violations to write better code
4. **Don't suppress without reason**: Document why rules are disabled

## Related Documentation

- [Kotlin Coding Conventions](https://kotlinlang.org/docs/coding-conventions.html)
- [Android Kotlin Style Guide](https://developer.android.com/kotlin/style-guide)
- [ktlint GitHub](https://github.com/pinterest/ktlint)
- [Gradle Plugin Documentation](https://github.com/JLLeitschuh/ktlint-gradle)
