# Task #70: Runtime API Health Verification

**Type:** Infra
**Priority:** P1
**Phase:** Foundational
**Source:** Staff Engineer Validation Synthesis (2026-02-04)

---

## Description

The validation process verified code-level API contract matching but NOT that APIs are actually deployed and reachable. Need infrastructure to verify runtime connectivity before declaring validation complete.

---

## Problem

Code validation confirmed:
- ✓ Android calls endpoint X with format Y
- ✓ Backend has handler for X expecting format Y

But did NOT verify:
- ✗ Backend is actually deployed
- ✗ Backend is at the URL Android expects
- ✗ D1 database has correct schema
- ✗ R2 bucket exists
- ✗ Secrets (JWT_SECRET, SHARING_SECRET) are set
- ✗ Web viewer is deployed

---

## Deliverables

### 1. Health Check Script

Create `scripts/witness-health-check.sh`:

```bash
#!/bin/bash
# Verify Witness APIs are live and working

API_URL="${API_URL:-https://api.witness.video}"
WEB_URL="${WEB_URL:-https://witness.video}"

echo "=== Witness Health Check ==="
echo "API: $API_URL"
echo "Web: $WEB_URL"
echo ""

FAILED=0

# 1. Backend health
echo -n "Backend /health... "
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$API_URL/health" 2>/dev/null)
if [ "$STATUS" = "200" ]; then
    echo "OK"
else
    echo "FAILED (HTTP $STATUS)"
    FAILED=1
fi

# 2. Web viewer accessible
echo -n "Web viewer... "
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$WEB_URL/" 2>/dev/null)
if [ "$STATUS" = "200" ]; then
    echo "OK"
else
    echo "FAILED (HTTP $STATUS)"
    FAILED=1
fi

# 3. Auth endpoint (should return 4xx for empty request, not 5xx)
echo -n "Auth endpoint... "
STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API_URL/auth/login" -H "Content-Type: application/json" -d '{}' 2>/dev/null)
if [ "$STATUS" -ge 400 ] && [ "$STATUS" -lt 500 ]; then
    echo "OK (expected 4xx: $STATUS)"
else
    echo "FAILED (HTTP $STATUS)"
    FAILED=1
fi

# 4. Videos endpoint (should require auth)
echo -n "Videos endpoint (auth required)... "
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$API_URL/videos" 2>/dev/null)
if [ "$STATUS" = "401" ]; then
    echo "OK (401 Unauthorized as expected)"
else
    echo "UNEXPECTED (HTTP $STATUS)"
    FAILED=1
fi

echo ""
if [ $FAILED -eq 0 ]; then
    echo "=== All checks passed ==="
    exit 0
else
    echo "=== Some checks failed ==="
    exit 1
fi
```

### 2. Add to Validation Template

Update `docs/process/validation-template.md` Phase 9 to require running health check before synthesis.

### 3. Add to Pre-Spawn Checklist

For integration-focused validations, require health check pass before spawning agents.

---

## Success Criteria

- [ ] Health check script exists and is executable
- [ ] Script checks all critical endpoints
- [ ] Script returns non-zero exit code on failure
- [ ] Script can be run in CI/CD
- [ ] Documentation explains how to use it

---

## Definition of Done

- [ ] Create `scripts/witness-health-check.sh`
- [ ] Make executable (`chmod +x`)
- [ ] Test against live endpoints
- [ ] Test failure case (wrong URL)
- [ ] Update validation template to reference script
- [ ] Add to `docs/process/agent-checklist.md` for integration work
- [ ] Runtime test: run script, verify all checks pass

---

## Dependencies

- **Blocked by:** None (but requires deployed backend to pass)
- **Blocks:** Future validation exercises

---

## Files to Create/Modify

- Create: `scripts/witness-health-check.sh`
- Modify: `docs/process/validation-template.md`
- Modify: `docs/process/agent-checklist.md`

---

## References

- Validation template: `docs/process/validation-template.md`
- Authoritative endpoints: `docs/infrastructure/ENDPOINTS.md`
- Current endpoints:
  - API: `https://api.witness.video`
  - Web: `https://witness.video`
