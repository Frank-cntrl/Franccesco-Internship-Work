# OWASP ZAP API Security Scanning

This document describes the OWASP ZAP (Zed Attack Proxy) setup for security scanning the Witness backend API.

## Overview

OWASP ZAP is an open-source web application security scanner. We use it to:

1. **API Security Testing**: Scan REST API endpoints for common vulnerabilities
2. **OWASP Top 10 Detection**: Find SQL injection, XSS, authentication issues, etc.
3. **CI/CD Integration**: Automated security scanning on every PR and weekly full scans
4. **Compliance Evidence**: Generate security scan reports for audits

## Files

| File | Purpose |
|------|---------|
| `witness-validation/backend/openapi.yaml` | OpenAPI 3.1 spec defining all API endpoints |
| `witness-validation/backend/zap-config.yaml` | ZAP scan configuration and rule settings |
| `scripts/run-zap.sh` | Local automation script for running scans |
| `.github/workflows/zap-scan.yml` | GitHub Actions workflow for CI integration |

## API Endpoints Scanned

### Authentication (`/auth/*`)

| Endpoint | Method | Auth Required | Description |
|----------|--------|---------------|-------------|
| `/auth/signup` | POST | No | Create new account |
| `/auth/login` | POST | No | Authenticate user |
| `/auth/logout` | POST | Yes | Invalidate refresh token |
| `/auth/refresh` | POST | No | Refresh access token |
| `/auth/change-password` | POST | Yes | Change password |
| `/auth/recover` | POST | No | Verify recovery key |
| `/auth/reset-password` | POST | No | Reset password with token |
| `/auth/account` | DELETE | Yes | Delete account (GDPR) |

### Videos (`/videos/*`)

| Endpoint | Method | Auth Required | Description |
|----------|--------|---------------|-------------|
| `/videos` | GET | Yes | List user's videos |
| `/videos` | POST | Yes | Create new recording session |
| `/videos/{videoId}` | GET | Yes | Get video details |
| `/videos/{videoId}` | DELETE | Yes | Delete video |
| `/videos/{videoId}/chunks/{chunkIndex}` | GET | Yes | Download chunk |
| `/videos/{videoId}/chunks/{chunkIndex}` | POST | Yes | Upload chunk |
| `/videos/{videoId}/complete` | POST | Yes | Mark video complete |
| `/videos/{videoId}/share-inboxes` | POST | Yes | Share with trusted contacts |

### Inboxes (`/inboxes/*`)

| Endpoint | Method | Auth Required | Description |
|----------|--------|---------------|-------------|
| `/inboxes` | POST | No | Register inbox |
| `/inboxes/{inboxId}` | DELETE | Yes | Revoke inbox |
| `/inboxes/{inboxId}/public-key` | GET | No | Get inbox public key |
| `/inboxes/{inboxId}/videos` | GET | No* | List videos in inbox |
| `/inboxes/{inboxId}/push-token` | PUT | No* | Update push token |
| `/inboxes/{inboxId}/videos/{videoId}/chunks` | GET | No* | List chunks |
| `/inboxes/{inboxId}/videos/{videoId}/chunks/{chunkIndex}` | GET | No* | Download chunk |

*Note: Inbox endpoints use inbox_id as authentication (possession of the UUID proves authorization).

### Emergency (`/emergency/*`)

| Endpoint | Method | Auth Required | Description |
|----------|--------|---------------|-------------|
| `/emergency/alert` | POST | Yes | Trigger emergency alert |

### System

| Endpoint | Method | Auth Required | Description |
|----------|--------|---------------|-------------|
| `/health` | GET | No | Health check |
| `/metrics` | GET | No | Service metrics (internal) |

## Running Locally

### Prerequisites

- Docker installed and running
- Bash shell (Git Bash on Windows, or WSL)

### Quick Scan (Passive Only)

```bash
./scripts/run-zap.sh --quick
```

### Standard API Scan

```bash
./scripts/run-zap.sh
```

### Full Active Scan

```bash
./scripts/run-zap.sh --full
```

### Against Local Development Server

```bash
# Start your local backend first (npm run dev in witness-validation/backend)
./scripts/run-zap.sh --local
```

### Custom Target

```bash
./scripts/run-zap.sh --target https://staging.witness-backend.workers.dev
```

### CI Mode (Fail on Findings)

```bash
./scripts/run-zap.sh --ci
```

## CI/CD Integration

### Automatic Triggers

1. **Pull Requests**: API scan runs when backend code changes
2. **Weekly Schedule**: Full scan runs every Sunday at 4 AM UTC
3. **Manual Dispatch**: Can be triggered from GitHub Actions UI

### Workflow Features

- Uses official `zaproxy/action-api-scan` GitHub Action
- Generates HTML, JSON, and Markdown reports
- Uploads reports as artifacts (retained 30 days)
- Posts summary to GitHub Step Summary
- Fails on high-severity findings

### Viewing Results

1. Go to **Actions** tab in GitHub
2. Select the **OWASP ZAP API Security Scan** workflow
3. Click on a run to see the summary
4. Download artifacts for full reports

## Configuration

### ZAP Config (`zap-config.yaml`)

The configuration file controls:

- **Scan scope**: Which URLs to include/exclude
- **Rule severity**: How to classify findings
- **Active scan policy**: Which attack types to test
- **Report generation**: Output formats and locations

### Key Settings

```yaml
# Alert filters (reduce false positives)
alertFilters:
  - ruleId: 10015  # Cache-control header
    newRisk: "Info"  # Downgrade from Low
  - ruleId: 10021  # X-Content-Type-Options
    newRisk: "Info"
```

### Scan Policy Rules

The scan policy enables checks for:

| Category | Rule IDs | Severity |
|----------|----------|----------|
| SQL Injection | 40018 | High |
| Cross-Site Scripting | 40012, 40014 | High |
| Path Traversal | 6 | High |
| Remote File Inclusion | 7 | High |
| OS Command Injection | 90020 | High |
| SSRF | 40046 | High |
| XXE | 90023 | High |
| CRLF Injection | 40003 | High |
| LDAP Injection | 40015 | Medium |

## Interpreting Results

### Risk Levels

| Level | Action Required |
|-------|-----------------|
| High | **Fix immediately** - Security vulnerability exploitable in production |
| Medium | **Fix before release** - Potential security issue |
| Low | **Track and fix** - Minor security improvement |
| Informational | **Review** - Best practice recommendation |

### Common False Positives

1. **CSP Header Missing**: Expected for API-only services (no HTML responses)
2. **X-Content-Type-Options Missing**: Informational for JSON APIs
3. **Cache-Control Header**: May not apply to all API responses

### True Positives to Watch For

1. **SQL Injection**: Any finding is critical
2. **Authentication Bypass**: Check auth middleware coverage
3. **Path Traversal**: Validate file path handling
4. **Information Disclosure**: Check error messages

## Remediation Workflow

1. **Triage**: Review ZAP report, identify true positives
2. **Prioritize**: High/Medium first, Low can go to backlog
3. **Fix**: Implement security fix with tests
4. **Verify**: Re-run ZAP scan to confirm fix
5. **Document**: Update security documentation if needed

## Security Considerations

### API Key Protection

- ZAP scans don't require authentication for public endpoints
- Authenticated endpoints are tested with limited coverage
- Full auth testing requires manual test user setup

### Rate Limiting

- ZAP respects 100ms delay between requests (configurable)
- Production API has rate limiting that may affect scan coverage
- Consider scanning staging environment for full coverage

### Data Safety

- Scans create test data (users, videos, etc.)
- Use dedicated test environment for full scans
- Clean up test data after scanning

## Related Documentation

- [OWASP ZAP Documentation](https://www.zaproxy.org/docs/)
- [ZAP API Scan Docker](https://www.zaproxy.org/docs/docker/api-scan/)
- [OpenAPI Specification](https://spec.openapis.org/oas/v3.1.0)
- [Witness Security Overview](./SECURITY.md)
- [Semgrep SAST Findings](./SEMGREP-FINDINGS.md)

## Maintenance

### Updating ZAP

The Docker image auto-updates on each run:

```bash
docker pull ghcr.io/zaproxy/zaproxy:stable
```

### Updating OpenAPI Spec

When API endpoints change:

1. Update `witness-validation/backend/openapi.yaml`
2. Run ZAP scan to verify coverage
3. Commit changes together

### Adding New Endpoints

1. Add endpoint to OpenAPI spec
2. Define request/response schemas
3. Set appropriate security schemes
4. Test with ZAP scan
