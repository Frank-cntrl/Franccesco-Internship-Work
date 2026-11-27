# CodeQL Security Analysis Setup

CodeQL is GitHub's semantic code analysis engine that finds security vulnerabilities through deep code understanding. Unlike pattern-based scanners, CodeQL builds a database of your code and runs queries against it, catching complex vulnerabilities that simple regex matching would miss.

## Overview

**What CodeQL Analyzes:**
- Kotlin/Java code in `witness-validation/app/src/`
- TypeScript code in `witness-validation/backend/src/`

**Query Suites:**
- `security-extended` - Comprehensive security queries including lower-severity issues
- CWE-specific query packs for both Java/Kotlin and JavaScript/TypeScript

**Schedule:**
- On every push to `main` (for relevant file changes)
- On every PR targeting `main` (for relevant file changes)
- Weekly comprehensive scan (Sundays at 3 AM UTC)
- On-demand via manual workflow dispatch

## Workflow Configuration

**File:** `.github/workflows/codeql.yml`

### Kotlin/Android Analysis

The Kotlin analysis job:
1. Sets up Java 17 (required for Kotlin compilation)
2. Initializes CodeQL with `java-kotlin` language
3. Builds the Android app to enable accurate semantic analysis
4. Runs security-extended queries plus CWE-specific checks
5. Uploads SARIF results to GitHub Security tab

### TypeScript/Backend Analysis

The TypeScript analysis job:
1. Sets up Node.js 18
2. Installs dependencies via `npm ci`
3. Initializes CodeQL with `javascript-typescript` language
4. Uses autobuild for TypeScript analysis
5. Runs security-extended queries plus CWE-specific checks
6. Uploads SARIF results to GitHub Security tab

## Viewing Results

### GitHub Security Tab

CodeQL results appear in the repository's Security tab:
1. Navigate to **Security** > **Code scanning**
2. View alerts by severity, language, or CWE
3. Click any alert for detailed explanation and remediation guidance

### SARIF Artifacts

Each workflow run also uploads SARIF files as artifacts:
- `codeql-kotlin-sarif` - Kotlin/Android analysis results
- `codeql-typescript-sarif` - TypeScript/Backend analysis results

These can be downloaded for offline analysis or integration with other tools.

## What CodeQL Finds

### For Kotlin/Android

| Category | Examples |
|----------|----------|
| SQL Injection | Unsanitized input in database queries |
| Path Traversal | User-controlled file paths |
| Cryptography Issues | Weak algorithms, hardcoded keys |
| Sensitive Data Exposure | Logging PII, insecure storage |
| Intent Vulnerabilities | Exported components, implicit intents |
| WebView Security | JavaScript enabled, insecure SSL |

### For TypeScript/Backend

| Category | Examples |
|----------|----------|
| Injection | SQL, NoSQL, command, header injection |
| XSS | Reflected and stored cross-site scripting |
| Path Traversal | User-controlled file operations |
| Authentication | Missing auth, weak tokens |
| Cryptography | Weak algorithms, insufficient randomness |
| Prototype Pollution | Unsafe object manipulation |
| ReDoS | Vulnerable regular expressions |

## Customization

### Adjusting Paths

To scan additional directories, modify the `paths` config in the workflow:

```yaml
config: |
  paths:
    - witness-validation/app/src
    - some/other/directory
```

### Adding Custom Queries

To include custom CodeQL queries:

1. Create queries in a `codeql-queries/` directory
2. Add to the workflow:

```yaml
queries: security-extended,./codeql-queries/
```

### Changing Severity Threshold

By default, all severities are reported. To filter:

```yaml
- name: Filter Results
  run: |
    # Process SARIF to filter by severity
```

## Troubleshooting

### Build Failures

If the Kotlin build fails:
1. Check that `gradlew` has execute permissions
2. Verify Java 17 compatibility
3. Check for missing SDK components in build logs

If the TypeScript analysis fails:
1. Verify `package-lock.json` exists and is up to date
2. Check for Node.js version compatibility

### Missing Alerts

If expected vulnerabilities aren't detected:
1. Ensure the code is reachable (not dead code)
2. Check that the file is in the scanned paths
3. Verify the build succeeded (CodeQL needs compiled code for some analyses)

### Performance Issues

For faster analysis:
- The workflow uses path filters to avoid unnecessary runs
- Concurrent runs on the same ref are cancelled
- Build cache is disabled to ensure consistent analysis

## Integration with Other Security Tools

CodeQL complements other security tools in the Witness pipeline:

| Tool | Purpose | Integration |
|------|---------|-------------|
| **Semgrep** | Pattern-based SAST | Finds different issue classes |
| **Snyk** | Dependency vulnerabilities | Scans dependencies CodeQL doesn't |
| **Gitleaks** | Secret detection | Catches leaked credentials |
| **MobSF** | Mobile-specific security | Android manifest, certificate checks |
| **OWASP ZAP** | Runtime security | API endpoint testing |

## References

- [CodeQL Documentation](https://codeql.github.com/docs/)
- [CodeQL for Java/Kotlin](https://codeql.github.com/docs/codeql-language-guides/codeql-for-java/)
- [CodeQL for JavaScript/TypeScript](https://codeql.github.com/docs/codeql-language-guides/codeql-for-javascript/)
- [Security Extended Query Suite](https://github.com/github/codeql/tree/main/java/ql/src/Security)
- [SARIF Format](https://docs.github.com/en/code-security/code-scanning/integrating-with-code-scanning/sarif-support-for-code-scanning)
