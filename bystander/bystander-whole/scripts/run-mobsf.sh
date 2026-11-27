#!/bin/bash
# MobSF (Mobile Security Framework) Automation Script
# Usage: ./run-mobsf.sh [APK_PATH] [--start|--stop|--status|--analyze]
#
# This script manages MobSF Docker container and automates APK analysis.
# For Witness project: Used to scan Android APKs for security vulnerabilities.

set -e

# Configuration
MOBSF_IMAGE="opensecurity/mobile-security-framework-mobsf:latest"
MOBSF_CONTAINER_NAME="witness-mobsf"
MOBSF_PORT="8000"
MOBSF_URL="http://localhost:${MOBSF_PORT}"
DEFAULT_APK_PATH="witness-validation/app/build/outputs/apk/debug/app-debug.apk"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

print_status() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if Docker is running
check_docker() {
    if ! docker info > /dev/null 2>&1; then
        print_error "Docker is not running. Please start Docker Desktop first."
        exit 1
    fi
    print_status "Docker is running"
}

# Pull MobSF image if not present
pull_image() {
    if ! docker images | grep -q "opensecurity/mobile-security-framework-mobsf"; then
        print_status "Pulling MobSF Docker image (this may take a while)..."
        docker pull "$MOBSF_IMAGE"
    else
        print_status "MobSF image already present"
    fi
}

# Start MobSF container
start_mobsf() {
    check_docker
    pull_image

    # Check if container already running
    if docker ps | grep -q "$MOBSF_CONTAINER_NAME"; then
        print_status "MobSF is already running at $MOBSF_URL"
        return 0
    fi

    # Check if container exists but stopped
    if docker ps -a | grep -q "$MOBSF_CONTAINER_NAME"; then
        print_status "Starting existing MobSF container..."
        docker start "$MOBSF_CONTAINER_NAME"
    else
        print_status "Creating and starting new MobSF container..."
        docker run -d \
            --name "$MOBSF_CONTAINER_NAME" \
            -p "${MOBSF_PORT}:8000" \
            -e MOBSF_ENABLE_CONSOLE=1 \
            "$MOBSF_IMAGE"
    fi

    # Wait for MobSF to be ready
    print_status "Waiting for MobSF to start..."
    for i in {1..30}; do
        if curl -s "$MOBSF_URL" > /dev/null 2>&1; then
            print_status "MobSF is ready at $MOBSF_URL"
            return 0
        fi
        sleep 2
    done

    print_error "MobSF failed to start within 60 seconds"
    exit 1
}

# Stop MobSF container
stop_mobsf() {
    if docker ps | grep -q "$MOBSF_CONTAINER_NAME"; then
        print_status "Stopping MobSF container..."
        docker stop "$MOBSF_CONTAINER_NAME"
        print_status "MobSF stopped"
    else
        print_warning "MobSF is not running"
    fi
}

# Check MobSF status
status_mobsf() {
    if docker ps | grep -q "$MOBSF_CONTAINER_NAME"; then
        print_status "MobSF is running at $MOBSF_URL"
        docker ps --filter "name=$MOBSF_CONTAINER_NAME" --format "table {{.ID}}\t{{.Status}}\t{{.Ports}}"
    else
        print_warning "MobSF is not running"
    fi
}

# Get MobSF API key
get_api_key() {
    # MobSF stores its API key in the container
    local api_key
    api_key=$(docker exec "$MOBSF_CONTAINER_NAME" cat /home/mobsf/.MobSF/secret 2>/dev/null || echo "")

    if [ -z "$api_key" ]; then
        # Try alternative location
        api_key=$(docker exec "$MOBSF_CONTAINER_NAME" python3 -c "from mobsf.MobSF.settings import SECRET_KEY; print(SECRET_KEY)" 2>/dev/null || echo "")
    fi

    echo "$api_key"
}

# Upload and analyze APK via API
analyze_apk() {
    local apk_path="${1:-$DEFAULT_APK_PATH}"

    # Convert to absolute path if relative
    if [[ ! "$apk_path" = /* ]]; then
        apk_path="$(pwd)/$apk_path"
    fi

    if [ ! -f "$apk_path" ]; then
        print_error "APK file not found: $apk_path"
        exit 1
    fi

    print_status "APK found: $apk_path"

    # Ensure MobSF is running
    start_mobsf

    # Get API key
    local api_key
    api_key=$(get_api_key)

    if [ -z "$api_key" ]; then
        print_warning "Could not retrieve API key automatically."
        print_status "Please use the web interface at $MOBSF_URL"
        print_status "Upload your APK manually: $apk_path"
        return 0
    fi

    print_status "API Key obtained. Starting analysis..."

    # Upload APK
    print_status "Uploading APK to MobSF..."
    local upload_response
    upload_response=$(curl -s -X POST \
        -H "Authorization: $api_key" \
        -F "file=@$apk_path" \
        "$MOBSF_URL/api/v1/upload")

    local hash
    hash=$(echo "$upload_response" | grep -oP '"hash"\s*:\s*"\K[^"]+' || echo "")

    if [ -z "$hash" ]; then
        print_error "Failed to upload APK. Response: $upload_response"
        print_status "Try uploading manually at $MOBSF_URL"
        exit 1
    fi

    print_status "APK uploaded. Hash: $hash"

    # Start scan
    print_status "Starting security scan (this may take several minutes)..."
    curl -s -X POST \
        -H "Authorization: $api_key" \
        -d "hash=$hash" \
        "$MOBSF_URL/api/v1/scan" > /dev/null

    # Wait for scan to complete
    sleep 5

    # Get PDF report
    local report_dir="docs/security/mobsf-reports"
    mkdir -p "$report_dir"

    print_status "Generating PDF report..."
    curl -s -X POST \
        -H "Authorization: $api_key" \
        -d "hash=$hash" \
        "$MOBSF_URL/api/v1/download_pdf" \
        -o "$report_dir/mobsf-report-$(date +%Y%m%d-%H%M%S).pdf"

    # Get JSON report for processing
    print_status "Generating JSON report..."
    curl -s -X POST \
        -H "Authorization: $api_key" \
        -d "hash=$hash" \
        "$MOBSF_URL/api/v1/report_json" \
        -o "$report_dir/mobsf-report-$(date +%Y%m%d-%H%M%S).json"

    print_status "Analysis complete!"
    print_status "Reports saved to: $report_dir"
    print_status "View interactive results at: $MOBSF_URL"
}

# Print usage
usage() {
    echo "MobSF Automation Script for Witness Project"
    echo ""
    echo "Usage: $0 [command] [options]"
    echo ""
    echo "Commands:"
    echo "  start         Start MobSF Docker container"
    echo "  stop          Stop MobSF Docker container"
    echo "  status        Check if MobSF is running"
    echo "  analyze [APK] Upload and analyze APK (starts MobSF if needed)"
    echo "  help          Show this help message"
    echo ""
    echo "Examples:"
    echo "  $0 start                                    # Start MobSF"
    echo "  $0 analyze                                  # Analyze default debug APK"
    echo "  $0 analyze path/to/app-release.apk         # Analyze specific APK"
    echo "  $0 stop                                     # Stop MobSF"
    echo ""
    echo "Default APK path: $DEFAULT_APK_PATH"
    echo "MobSF Web UI: $MOBSF_URL (when running)"
}

# Main
case "${1:-help}" in
    start)
        start_mobsf
        ;;
    stop)
        stop_mobsf
        ;;
    status)
        status_mobsf
        ;;
    analyze)
        analyze_apk "$2"
        ;;
    help|--help|-h)
        usage
        ;;
    *)
        print_error "Unknown command: $1"
        usage
        exit 1
        ;;
esac
