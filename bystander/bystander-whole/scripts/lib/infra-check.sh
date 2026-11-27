#!/bin/bash
# Shared infrastructure check functions for verify.sh and qa-gate.sh
#
# Usage: source this file, then call require_tool / check_file_exists.

require_tool() {
  local TOOL="$1"
  local INSTALL_CMD="$2"
  if ! command -v "$TOOL" &>/dev/null; then
    echo ""
    echo "INFRA_MISSING: $TOOL"
    echo "Install command: $INSTALL_CMD"
    echo ""
    return 1
  fi
}

check_file_exists() {
  local FILE="$1"
  local DESC="$2"
  if [ ! -f "$FILE" ]; then
    echo ""
    echo "INFRA_MISSING: $FILE ($DESC)"
    echo ""
    return 1
  fi
}
