# Task #83: Live Verification Smoke Tests

**Type:** Infra
**Priority:** P1
**Phase:** 1W (Watcher Loop)

## Problem

No automated tests verify the production deployment is working. We rely on manual testing to catch deployment issues.

**Found by:** Test coverage analysis (2026-02-04)

## Scope

Create lightweight smoke tests that run against production to verify:
1. Backend is healthy
2. Web viewer is serving
3. Auth endpoints respond
4. Share endpoints respond
5. Critical paths work

## Success Criteria

- [ ] Smoke test script exists
- [ ] Can run manually: `npm run smoke:prod`
- [ ] Tests complete in <30 seconds
- [ ] Clear pass/fail output
- [ ] Can be scheduled (cron/GitHub Actions)

## Implementation

### Smoke Test Script

`scripts/smoke-test-prod.sh`:
```bash
#!/bin/bash
set -e

API="https://api.witness.video"
WEB="https://witness.video"

echo "=== Witness Production Smoke Tests ==="

# 1. Backend health
echo -n "Backend health... "
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$API/health")
[ "$STATUS" = "200" ] && echo "PASS" || { echo "FAIL ($STATUS)"; exit 1; }

# 2. Web viewer serving
echo -n "Web viewer... "
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$WEB/")
[ "$STATUS" = "200" ] && echo "PASS" || { echo "FAIL ($STATUS)"; exit 1; }

# 3. Auth register endpoint (should return 400 for empty body, not 500)
echo -n "Auth endpoint... "
STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/auth/register" -H "Content-Type: application/json" -d '{}')
[ "$STATUS" = "400" ] && echo "PASS" || { echo "FAIL ($STATUS)"; exit 1; }

# 4. Shares endpoint (should return 401 for no auth)
echo -n "Shares endpoint... "
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$API/shares/mine")
[ "$STATUS" = "401" ] && echo "PASS" || { echo "FAIL ($STATUS)"; exit 1; }

# 5. Share info endpoint (should return 404 for invalid token)
echo -n "Share info endpoint... "
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$API/shares/00000000-0000-4000-8000-000000000000/info")
[ "$STATUS" = "404" ] && echo "PASS" || { echo "FAIL ($STATUS)"; exit 1; }

echo ""
echo "=== All smoke tests passed ==="
```

### Authenticated Smoke Tests

For deeper verification, use test account from `secrets/test-account.json`:

```bash
# Load credentials
TOKEN=$(curl -s -X POST "$API/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"test-automation@witness.video","password":"TestAccount2026!"}' \
  | jq -r '.access_token')

# Test authenticated endpoint
echo -n "Authenticated shares list... "
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$API/shares/mine" -H "Authorization: Bearer $TOKEN")
[ "$STATUS" = "200" ] && echo "PASS" || { echo "FAIL ($STATUS)"; exit 1; }
```

### CI Integration

`.github/workflows/smoke-test.yml`:
```yaml
name: Production Smoke Test
on:
  schedule:
    - cron: '0 */6 * * *'  # Every 6 hours
  workflow_dispatch:  # Manual trigger

jobs:
  smoke:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Run smoke tests
        run: ./scripts/smoke-test-prod.sh
```

## Dependencies

- Blocked by: none
- Blocks: none (independent monitoring)

## Notes

- Keep tests fast (<30s total)
- Don't create real data in production
- Use expected error codes to verify endpoints exist
- Consider Slack/PagerDuty notification on failure
