#!/bin/bash

# Witness Project - Git Hooks Setup Script
# This script sets up pre-commit hooks for secret detection and code quality checks
#
# Usage: ./scripts/setup-hooks.sh
#
# This script will:
#   1. Check if pre-commit framework is installed (recommended)
#   2. If not installed, set up standalone gitleaks hook
#   3. Configure the hooks for the project

set -e

# Color codes
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${BLUE}================================================${NC}"
echo -e "${BLUE}Witness Project - Git Hooks Setup${NC}"
echo -e "${BLUE}================================================${NC}"
echo ""

# Get project root
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
HOOKS_DIR="${PROJECT_ROOT}/.git/hooks"
GIT_DIR="${PROJECT_ROOT}/.git"

# Check if this is a git repository
if [ ! -d "$GIT_DIR" ]; then
    echo -e "${RED}✗ This directory is not a git repository${NC}"
    echo "Initialize git first: git init"
    exit 1
fi

# Create hooks directory if it doesn't exist
mkdir -p "$HOOKS_DIR"

# Function to check if a command exists
command_exists() {
    command -v "$1" &> /dev/null
}

# Function to make a file executable
make_executable() {
    chmod +x "$1"
    echo -e "${GREEN}✓ Made executable: $1${NC}"
}

echo -e "${YELLOW}Step 1: Checking for pre-commit framework...${NC}"

if command_exists pre-commit; then
    echo -e "${GREEN}✓ pre-commit framework is installed${NC}"
    echo ""
    echo -e "${YELLOW}Step 2: Installing hooks via pre-commit...${NC}"

    cd "$PROJECT_ROOT"
    pre-commit install
    pre-commit install-hooks

    echo ""
    echo -e "${GREEN}✓ Hooks installed successfully!${NC}"
    echo ""
    echo "To verify hooks are working:"
    echo "  pre-commit run --all-files"
    echo ""
    echo "To update hooks to latest versions:"
    echo "  pre-commit autoupdate"
else
    echo -e "${YELLOW}ℹ pre-commit framework not found${NC}"
    echo ""
    echo "Recommended: Install pre-commit for better hook management"
    echo "  macOS/Linux: brew install pre-commit"
    echo "  or: pip install pre-commit"
    echo ""
    echo -e "${YELLOW}Step 2: Setting up standalone gitleaks hook...${NC}"

    # Copy standalone gitleaks hook
    PRE_COMMIT_HOOK="${HOOKS_DIR}/pre-commit"
    GITLEAKS_SCRIPT="${PROJECT_ROOT}/scripts/pre-commit-gitleaks.sh"

    if [ -f "$GITLEAKS_SCRIPT" ]; then
        # Backup existing hook if it exists
        if [ -f "$PRE_COMMIT_HOOK" ]; then
            cp "$PRE_COMMIT_HOOK" "${PRE_COMMIT_HOOK}.backup"
            echo -e "${YELLOW}⚠ Backed up existing hook to: ${PRE_COMMIT_HOOK}.backup${NC}"
        fi

        cp "$GITLEAKS_SCRIPT" "$PRE_COMMIT_HOOK"
        make_executable "$PRE_COMMIT_HOOK"

        echo -e "${GREEN}✓ Gitleaks pre-commit hook installed${NC}"
    else
        echo -e "${RED}✗ Gitleaks script not found: $GITLEAKS_SCRIPT${NC}"
        exit 1
    fi
fi

echo ""
echo -e "${YELLOW}Step 3: Verifying hook installation...${NC}"

if [ -f "$HOOKS_DIR/pre-commit" ]; then
    if [ -x "$HOOKS_DIR/pre-commit" ]; then
        echo -e "${GREEN}✓ Pre-commit hook is executable${NC}"
    else
        echo -e "${YELLOW}⚠ Pre-commit hook exists but is not executable${NC}"
        make_executable "$HOOKS_DIR/pre-commit"
    fi
else
    echo -e "${YELLOW}ℹ Pre-commit hook not found in .git/hooks${NC}"
fi

echo ""
echo -e "${BLUE}================================================${NC}"
echo -e "${GREEN}Setup complete!${NC}"
echo -e "${BLUE}================================================${NC}"
echo ""
echo "Hook configuration files:"
echo "  - .pre-commit-config.yaml (framework config)"
echo "  - .gitleaks.toml (gitleaks rules)"
echo "  - scripts/pre-commit-gitleaks.sh (standalone script)"
echo ""
echo "Next steps:"
echo "  1. Test the hook: git add . && git commit -m 'test' (will fail if secrets found)"
echo "  2. Or run manually: pre-commit run --all-files"
echo ""
echo "Documentation:"
echo "  - https://gitleaks.io/"
echo "  - https://pre-commit.com/"
echo ""
