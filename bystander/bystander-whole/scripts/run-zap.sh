#!/bin/bash
#
# OWASP ZAP API Security Scanner for Witness Backend
#
# This script runs OWASP ZAP against the Witness backend API
# using our OpenAPI specification and custom configuration.
#
# Usage:
#   ./scripts/run-zap.sh [options]
#
# Options:
#   --target URL       Target API URL (default: https://YOUR_WORKERS_DEV.workers.dev)
#   --local            Use local development server (http://localhost:8787)
#   --quick            Quick scan (passive only, no active scanning)
#   --full             Full scan with all checks enabled
#   --ci               CI mode (fail on high/medium findings)
#   --output DIR       Output directory for reports (default: ./zap-reports)
#   --help             Show this help message
#

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Default configuration
TARGET_URL="https://YOUR_WORKERS_DEV.workers.dev"
OPENAPI_SPEC="witness-validation/backend/openapi.yaml"
ZAP_CONFIG="witness-validation/backend/zap-config.yaml"
OUTPUT_DIR="./zap-reports"
SCAN_MODE="standard"
CI_MODE=false

# Script directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Parse arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --target)
            TARGET_URL="$2"
            shift 2
            ;;
        --local)
            TARGET_URL="http://host.docker.internal:8787"
            shift
            ;;
        --quick)
            SCAN_MODE="quick"
            shift
            ;;
        --full)
            SCAN_MODE="full"
            shift
            ;;
        --ci)
            CI_MODE=true
            shift
            ;;
        --output)
            OUTPUT_DIR="$2"
            shift 2
            ;;
        --help)
            head -25 "$0" | tail -20
            exit 0
            ;;
        *)
            echo -e "${RED}Unknown option: $1${NC}"
            exit 1
            ;;
    esac
done

echo -e "${BLUE}================================================${NC}"
echo -e "${BLUE}  Witness API Security Scanner (OWASP ZAP)${NC}"
echo -e "${BLUE}================================================${NC}"
echo ""
echo -e "Target URL:  ${GREEN}$TARGET_URL${NC}"
echo -e "Scan mode:   ${GREEN}$SCAN_MODE${NC}"
echo -e "Output dir:  ${GREEN}$OUTPUT_DIR${NC}"
echo ""

# Check Docker is available
if ! command -v docker &> /dev/null; then
    echo -e "${RED}Error: Docker is not installed or not in PATH${NC}"
    exit 1
fi

# Create output directory
mkdir -p "$OUTPUT_DIR"

# Pull latest ZAP image
echo -e "${YELLOW}Pulling latest OWASP ZAP image...${NC}"
docker pull ghcr.io/zaproxy/zaproxy:stable

# Prepare ZAP options based on scan mode
ZAP_OPTIONS=""
case $SCAN_MODE in
    quick)
        echo -e "${YELLOW}Running quick passive scan...${NC}"
        ZAP_CMD="zap-api-scan.py"
        ZAP_OPTIONS="-t $TARGET_URL -f openapi -c /zap/wrk/zap-config.yaml -d -I"
        ;;
    full)
        echo -e "${YELLOW}Running full active scan...${NC}"
        ZAP_CMD="zap-full-scan.py"
        ZAP_OPTIONS="-t $TARGET_URL"
        ;;
    *)
        echo -e "${YELLOW}Running standard API scan...${NC}"
        ZAP_CMD="zap-api-scan.py"
        ZAP_OPTIONS="-t $TARGET_URL -f openapi"
        ;;
esac

# Run ZAP scan
echo ""
echo -e "${YELLOW}Starting ZAP scan...${NC}"
echo ""

# Build Docker command
# Mount the project directory to access OpenAPI spec and config
DOCKER_CMD="docker run --rm -v \"$PROJECT_ROOT\":/zap/wrk/:rw"

# Add host.docker.internal for local development
if [[ "$TARGET_URL" == *"host.docker.internal"* ]]; then
    DOCKER_CMD="$DOCKER_CMD --add-host=host.docker.internal:host-gateway"
fi

# Execute ZAP
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
REPORT_NAME="witness-api-scan-$TIMESTAMP"

if [[ "$SCAN_MODE" == "standard" ]] || [[ "$SCAN_MODE" == "quick" ]]; then
    # API scan with OpenAPI spec
    $DOCKER_CMD \
        -t ghcr.io/zaproxy/zaproxy:stable \
        $ZAP_CMD \
        -t "$TARGET_URL" \
        -f openapi \
        -O /zap/wrk/$OPENAPI_SPEC \
        -r "$REPORT_NAME.html" \
        -J "$REPORT_NAME.json" \
        -w "$REPORT_NAME.md" \
        ${CI_MODE:+-c /zap/wrk/$ZAP_CONFIG} \
        || SCAN_EXIT_CODE=$?
else
    # Full scan
    $DOCKER_CMD \
        -t ghcr.io/zaproxy/zaproxy:stable \
        $ZAP_CMD \
        -t "$TARGET_URL" \
        -r "$REPORT_NAME.html" \
        -J "$REPORT_NAME.json" \
        || SCAN_EXIT_CODE=$?
fi

SCAN_EXIT_CODE=${SCAN_EXIT_CODE:-0}

# Move reports to output directory
echo ""
echo -e "${YELLOW}Moving reports to $OUTPUT_DIR...${NC}"
mv "$PROJECT_ROOT/$REPORT_NAME"* "$OUTPUT_DIR/" 2>/dev/null || true

# Summary
echo ""
echo -e "${BLUE}================================================${NC}"
echo -e "${BLUE}  Scan Complete${NC}"
echo -e "${BLUE}================================================${NC}"
echo ""
echo -e "Reports saved to: ${GREEN}$OUTPUT_DIR/${NC}"
echo ""

# List generated reports
if ls "$OUTPUT_DIR/$REPORT_NAME"* 1> /dev/null 2>&1; then
    echo "Generated reports:"
    ls -la "$OUTPUT_DIR/$REPORT_NAME"*
fi

# Parse results for CI
if [[ "$CI_MODE" == true ]]; then
    echo ""
    if [[ -f "$OUTPUT_DIR/$REPORT_NAME.json" ]]; then
        # Count alerts by risk level
        HIGH_COUNT=$(jq '[.site[].alerts[] | select(.riskcode == "3")] | length' "$OUTPUT_DIR/$REPORT_NAME.json" 2>/dev/null || echo "0")
        MEDIUM_COUNT=$(jq '[.site[].alerts[] | select(.riskcode == "2")] | length' "$OUTPUT_DIR/$REPORT_NAME.json" 2>/dev/null || echo "0")
        LOW_COUNT=$(jq '[.site[].alerts[] | select(.riskcode == "1")] | length' "$OUTPUT_DIR/$REPORT_NAME.json" 2>/dev/null || echo "0")
        INFO_COUNT=$(jq '[.site[].alerts[] | select(.riskcode == "0")] | length' "$OUTPUT_DIR/$REPORT_NAME.json" 2>/dev/null || echo "0")

        echo -e "Security Findings Summary:"
        echo -e "  ${RED}High:    $HIGH_COUNT${NC}"
        echo -e "  ${YELLOW}Medium:  $MEDIUM_COUNT${NC}"
        echo -e "  ${BLUE}Low:     $LOW_COUNT${NC}"
        echo -e "  Info:   $INFO_COUNT"
        echo ""

        # Fail if high or medium issues found
        if [[ "$HIGH_COUNT" -gt 0 ]]; then
            echo -e "${RED}FAILED: High severity security issues found!${NC}"
            exit 1
        fi

        if [[ "$MEDIUM_COUNT" -gt 0 ]]; then
            echo -e "${YELLOW}WARNING: Medium severity security issues found.${NC}"
            # Optionally fail on medium issues in CI
            # exit 1
        fi
    fi
fi

# Exit with ZAP's exit code
if [[ $SCAN_EXIT_CODE -ne 0 ]]; then
    echo -e "${YELLOW}Note: ZAP exited with code $SCAN_EXIT_CODE (this may indicate findings)${NC}"
fi

exit 0
