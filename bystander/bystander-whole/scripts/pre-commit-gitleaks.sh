#!/bin/bash

# Witness Project - Gitleaks Pre-Commit Hook
# This script detects secrets before they are committed to the repository.
#
# Installation:
#   1. Make this script executable: chmod +x scripts/pre-commit-gitleaks.sh
#   2. Copy to .git/hooks/pre-commit: cp scripts/pre-commit-gitleaks.sh .git/hooks/pre-commit
#   3. Or use pre-commit framework: pre-commit install
#
# To bypass this hook (not recommended):
#   git commit --no-verify
#
# References:
#   - https://github.com/gitleaks/gitleaks
#   - https://gitleaks.io/

set -e

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Script configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
GITLEAKS_CONFIG="${PROJECT_ROOT}/.gitleaks.toml"

# Check if gitleaks is installed
if ! command -v gitleaks &> /dev/null; then
    echo -e "${RED}✗ gitleaks is not installed${NC}"
    echo ""
    echo "Install gitleaks using one of these methods:"
    echo "  - Homebrew (macOS/Linux): brew install gitleaks"
    echo "  - Go: go install github.com/gitleaks/gitleaks/v8@latest"
    echo "  - Docker: docker run -v \"\$(pwd):/path\" zricethezav/gitleaks:latest protect -v -r /path"
    echo "  - Pre-commit framework: pip install pre-commit && pre-commit install"
    echo ""
    exit 1
fi

echo -e "${YELLOW}Scanning staged changes for secrets...${NC}"

# Run gitleaks on staged changes
if gitleaks protect --verbose --redact --config "$GITLEAKS_CONFIG" 2>/dev/null; then
    echo -e "${GREEN}✓ No secrets detected${NC}"
    exit 0
else
    EXIT_CODE=$?
    echo ""
    echo -e "${RED}✗ Potential secrets or sensitive data detected!${NC}"
    echo ""
    echo "If this is a false positive:"
    echo "  1. Review the detected content carefully"
    echo "  2. If safe, add to .gitleaks.toml allowlist"
    echo "  3. Commit with: git commit --no-verify (use sparingly!)"
    echo ""
    echo "More information:"
    echo "  - Gitleaks docs: https://github.com/gitleaks/gitleaks#readme"
    echo "  - Configuration: $GITLEAKS_CONFIG"
    echo ""
    exit "$EXIT_CODE"
fi
