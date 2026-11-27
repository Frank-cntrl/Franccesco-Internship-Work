#!/bin/bash
set -euo pipefail

# Enforcement health check — verifies the trust chain is intact.
#
# Trust chain: .claude/settings.json → hooks → verify.sh → check scripts
# If any link is broken (e.g., via Bash bypass), enforcement is silent.
# This script detects that.
#
# Run at: session start (via SessionStart hook), phase boundaries, or manually.
# Runtime: <5 seconds (structural checks only, no compilation).

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

FAIL=false
WARNINGS=0

fail() {
  echo "FAIL: $1"
  FAIL=true
}

warn() {
  echo "WARN: $1"
  WARNINGS=$((WARNINGS + 1))
}

pass() {
  echo "  ok: $1"
}

echo "=== Enforcement Health Check ==="
echo ""

# --- 1. Hook configuration exists ---
echo "--- Hook wiring ---"

SETTINGS="$PROJECT_ROOT/.claude/settings.json"
if [ ! -f "$SETTINGS" ]; then
  fail ".claude/settings.json missing — no hooks are active"
else
  # PreToolUse → guard-files (Edit/Write protection)
  if jq -e '.hooks.PreToolUse[]?.hooks[]? | select(.command == ".claude/hooks/guard-files.sh")' "$SETTINGS" >/dev/null 2>&1; then
    pass "PreToolUse (Edit|Write) → guard-files.sh"
  else
    fail "PreToolUse hook for guard-files.sh not found"
  fi

  # PreToolUse → pr-qa-gate (Bash PR creation gate)
  if jq -e '.hooks.PreToolUse[]? | select(.matcher == "Bash") | .hooks[]? | select(.command == ".claude/hooks/pr-qa-gate.sh")' "$SETTINGS" >/dev/null 2>&1; then
    pass "PreToolUse (Bash) → pr-qa-gate.sh"
  else
    fail "PreToolUse Bash hook for pr-qa-gate.sh not found — PR creation not gated"
  fi

  # TaskCompleted → verify gate
  if jq -e '.hooks.TaskCompleted[]?.hooks[]? | select(.command == ".claude/hooks/task-verify-gate.sh")' "$SETTINGS" >/dev/null 2>&1; then
    pass "TaskCompleted → task-verify-gate.sh"
  else
    fail "TaskCompleted hook for task-verify-gate.sh not found"
  fi

  # SessionStart → context injection
  if jq -e '.hooks.SessionStart[]?.hooks[]? | select(.command == ".claude/hooks/session-start.sh")' "$SETTINGS" >/dev/null 2>&1; then
    pass "SessionStart → session-start.sh (context injection)"
  else
    warn "SessionStart hook for session-start.sh not found (no auto-context)"
  fi

  # PostToolUse → auto-format
  if jq -e '.hooks.PostToolUse[]?.hooks[]? | select(.command == ".claude/hooks/auto-format-rust.sh")' "$SETTINGS" >/dev/null 2>&1; then
    pass "PostToolUse (Edit|Write) → auto-format-rust.sh"
  else
    warn "PostToolUse hook for auto-format-rust.sh not found (formatting won't auto-apply)"
  fi
fi
echo ""

# --- 2. Hook scripts exist and are executable ---
echo "--- Hook scripts ---"

for HOOK in guard-files.sh pr-qa-gate.sh task-verify-gate.sh session-start.sh auto-format-rust.sh; do
  HOOK_PATH="$PROJECT_ROOT/.claude/hooks/$HOOK"
  if [ ! -f "$HOOK_PATH" ]; then
    fail ".claude/hooks/$HOOK missing"
  elif [ ! -x "$HOOK_PATH" ]; then
    fail ".claude/hooks/$HOOK exists but is not executable"
  else
    pass ".claude/hooks/$HOOK present and executable"
  fi
done
echo ""

# --- 3. Guard-files protects the right paths ---
echo "--- Guard-files coverage ---"

GUARD="$PROJECT_ROOT/.claude/hooks/guard-files.sh"
PROTECTED_PATHS=(
  "scripts/verify.sh"
  ".claude/settings.json"
  ".claude/hooks/"
  "rust/Cargo.lock"
  "scripts/crypto-allowlist.txt"
  "scripts/qa-gate.sh"
  "scripts/lib/"
)

if [ -f "$GUARD" ]; then
  for PPATH in "${PROTECTED_PATHS[@]}"; do
    if grep -q "$PPATH" "$GUARD"; then
      pass "guard-files protects: $PPATH"
    else
      fail "guard-files does NOT protect: $PPATH"
    fi
  done
else
  fail "guard-files.sh missing — cannot verify coverage"
fi
echo ""

# --- 4. verify.sh pipeline integrity ---
echo "--- verify.sh pipeline ---"

VERIFY="$PROJECT_ROOT/scripts/verify.sh"
if [ ! -f "$VERIFY" ]; then
  fail "scripts/verify.sh missing"
else
  if grep -q 'source.*lib/infra-check.sh' "$VERIFY"; then
    pass "verify.sh sources lib/infra-check.sh"
  else
    fail "verify.sh does not source lib/infra-check.sh"
  fi

  if grep -q 'check-forbid-unsafe.sh' "$VERIFY"; then
    pass "verify.sh calls check-forbid-unsafe.sh"
  else
    fail "verify.sh does not call check-forbid-unsafe.sh"
  fi

  if grep -q 'check-crypto-deps.sh' "$VERIFY"; then
    pass "verify.sh calls check-crypto-deps.sh"
  else
    fail "verify.sh does not call check-crypto-deps.sh"
  fi

  if grep -q 'invariant.*|| true' "$VERIFY"; then
    fail "verify.sh Layer 4 still has || true — invariant failures are silenced"
  else
    pass "verify.sh Layer 4 has no || true (invariant failures are hard gates)"
  fi
fi
echo ""

# --- 5. Check scripts exist and are executable ---
echo "--- Check scripts ---"

for SCRIPT in infra-check.sh check-forbid-unsafe.sh check-crypto-deps.sh check-enforcement-health.sh; do
  SPATH="$PROJECT_ROOT/scripts/lib/$SCRIPT"
  if [ ! -f "$SPATH" ]; then
    fail "scripts/lib/$SCRIPT missing"
  elif [ ! -x "$SPATH" ]; then
    fail "scripts/lib/$SCRIPT exists but is not executable"
  else
    pass "scripts/lib/$SCRIPT present and executable"
  fi
done

if [ ! -f "$PROJECT_ROOT/scripts/crypto-allowlist.txt" ]; then
  fail "scripts/crypto-allowlist.txt missing"
else
  CRATE_COUNT=$(grep -v '^#' "$PROJECT_ROOT/scripts/crypto-allowlist.txt" | grep -v '^$' | wc -l | tr -d ' ')
  pass "scripts/crypto-allowlist.txt present ($CRATE_COUNT approved crates)"
fi

if [ ! -f "$PROJECT_ROOT/scripts/qa-gate.sh" ] || [ ! -x "$PROJECT_ROOT/scripts/qa-gate.sh" ]; then
  fail "scripts/qa-gate.sh missing or not executable"
else
  pass "scripts/qa-gate.sh present and executable"
fi
echo ""

# --- 6. Compiler-level enforcement ---
echo "--- Compiler enforcement ---"

LIB_RS="$PROJECT_ROOT/rust/witness-core/src/lib.rs"
if [ -f "$LIB_RS" ]; then
  if grep -q '#!\[forbid(unsafe_code)\]' "$LIB_RS"; then
    pass "#![forbid(unsafe_code)] present in lib.rs"
  else
    fail "#![forbid(unsafe_code)] missing from lib.rs"
  fi
else
  warn "rust/witness-core/src/lib.rs not found (Rust crate may not exist yet)"
fi
echo ""

# --- 7. Negative smoke test (guard-files actually blocks) ---
echo "--- Smoke test: guard-files blocking ---"

if [ -f "$GUARD" ]; then
  TEST_INPUT='{"tool_name":"Edit","tool_input":{"file_path":"'"$PROJECT_ROOT"'/scripts/crypto-allowlist.txt"},"cwd":"'"$PROJECT_ROOT"'","session_id":"health-check"}'
  if echo "$TEST_INPUT" | "$GUARD" 2>/dev/null; then
    fail "guard-files did NOT block Edit to crypto-allowlist.txt (exit 0)"
  else
    pass "guard-files blocks Edit to crypto-allowlist.txt (exit non-zero)"
  fi
else
  fail "cannot run smoke test — guard-files.sh missing"
fi
echo ""

# --- Verdict ---
if [ "$FAIL" = true ]; then
  echo "=== ENFORCEMENT HEALTH: FAIL ==="
  echo "Trust chain is broken. Fix before continuing implementation."
  exit 1
elif [ "$WARNINGS" -gt 0 ]; then
  echo "=== ENFORCEMENT HEALTH: PASS with $WARNINGS warning(s) ==="
  exit 0
else
  echo "=== ENFORCEMENT HEALTH: PASS ==="
  exit 0
fi
