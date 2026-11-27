# MobSF (Mobile Security Framework) Automation Script for Windows
# Usage: .\run-mobsf.ps1 -Command <start|stop|status|analyze> [-ApkPath <path>]
#
# This script manages MobSF Docker container and automates APK analysis.
# For Witness project: Used to scan Android APKs for security vulnerabilities.

param(
    [Parameter(Position=0)]
    [ValidateSet('start', 'stop', 'status', 'analyze', 'help')]
    [string]$Command = 'help',

    [Parameter(Position=1)]
    [string]$ApkPath = ''
)

# Configuration
$MOBSF_IMAGE = "opensecurity/mobile-security-framework-mobsf:latest"
$MOBSF_CONTAINER_NAME = "witness-mobsf"
$MOBSF_PORT = "8000"
$MOBSF_URL = "http://localhost:$MOBSF_PORT"
$DEFAULT_APK_PATH = "witness-validation\app\build\outputs\apk\debug\app-debug.apk"

function Write-Status {
    param([string]$Message)
    Write-Host "[INFO] $Message" -ForegroundColor Green
}

function Write-Warning {
    param([string]$Message)
    Write-Host "[WARN] $Message" -ForegroundColor Yellow
}

function Write-Error {
    param([string]$Message)
    Write-Host "[ERROR] $Message" -ForegroundColor Red
}

function Test-DockerRunning {
    try {
        $null = docker info 2>$null
        if ($LASTEXITCODE -ne 0) {
            throw "Docker not running"
        }
        Write-Status "Docker is running"
        return $true
    }
    catch {
        Write-Error "Docker is not running. Please start Docker Desktop first."
        return $false
    }
}

function Install-MobSFImage {
    $images = docker images --format "{{.Repository}}" 2>$null
    if ($images -notcontains "opensecurity/mobile-security-framework-mobsf") {
        Write-Status "Pulling MobSF Docker image (this may take a while)..."
        docker pull $MOBSF_IMAGE
    }
    else {
        Write-Status "MobSF image already present"
    }
}

function Start-MobSF {
    if (-not (Test-DockerRunning)) {
        exit 1
    }

    Install-MobSFImage

    # Check if container already running
    $running = docker ps --filter "name=$MOBSF_CONTAINER_NAME" --format "{{.Names}}" 2>$null
    if ($running -eq $MOBSF_CONTAINER_NAME) {
        Write-Status "MobSF is already running at $MOBSF_URL"
        return
    }

    # Check if container exists but stopped
    $exists = docker ps -a --filter "name=$MOBSF_CONTAINER_NAME" --format "{{.Names}}" 2>$null
    if ($exists -eq $MOBSF_CONTAINER_NAME) {
        Write-Status "Starting existing MobSF container..."
        docker start $MOBSF_CONTAINER_NAME
    }
    else {
        Write-Status "Creating and starting new MobSF container..."
        docker run -d `
            --name $MOBSF_CONTAINER_NAME `
            -p "${MOBSF_PORT}:8000" `
            -e MOBSF_ENABLE_CONSOLE=1 `
            $MOBSF_IMAGE
    }

    # Wait for MobSF to be ready
    Write-Status "Waiting for MobSF to start..."
    $maxAttempts = 30
    for ($i = 1; $i -le $maxAttempts; $i++) {
        try {
            $response = Invoke-WebRequest -Uri $MOBSF_URL -TimeoutSec 2 -ErrorAction SilentlyContinue
            if ($response.StatusCode -eq 200) {
                Write-Status "MobSF is ready at $MOBSF_URL"
                Write-Status "Opening browser..."
                Start-Process $MOBSF_URL
                return
            }
        }
        catch {
            Start-Sleep -Seconds 2
        }
    }

    Write-Error "MobSF failed to start within 60 seconds"
    exit 1
}

function Stop-MobSF {
    $running = docker ps --filter "name=$MOBSF_CONTAINER_NAME" --format "{{.Names}}" 2>$null
    if ($running -eq $MOBSF_CONTAINER_NAME) {
        Write-Status "Stopping MobSF container..."
        docker stop $MOBSF_CONTAINER_NAME
        Write-Status "MobSF stopped"
    }
    else {
        Write-Warning "MobSF is not running"
    }
}

function Get-MobSFStatus {
    $running = docker ps --filter "name=$MOBSF_CONTAINER_NAME" --format "{{.Names}}" 2>$null
    if ($running -eq $MOBSF_CONTAINER_NAME) {
        Write-Status "MobSF is running at $MOBSF_URL"
        docker ps --filter "name=$MOBSF_CONTAINER_NAME" --format "table {{.ID}}\t{{.Status}}\t{{.Ports}}"
    }
    else {
        Write-Warning "MobSF is not running"
    }
}

function Get-MobSFApiKey {
    try {
        $apiKey = docker exec $MOBSF_CONTAINER_NAME cat /home/mobsf/.MobSF/secret 2>$null
        if ($apiKey) {
            return $apiKey.Trim()
        }
    }
    catch {}
    return $null
}

function Invoke-APKAnalysis {
    param([string]$Path)

    if ([string]::IsNullOrEmpty($Path)) {
        $Path = $DEFAULT_APK_PATH
    }

    # Convert to absolute path if relative
    if (-not [System.IO.Path]::IsPathRooted($Path)) {
        $Path = Join-Path (Get-Location) $Path
    }

    if (-not (Test-Path $Path)) {
        Write-Error "APK file not found: $Path"
        exit 1
    }

    Write-Status "APK found: $Path"
    Write-Status "File size: $([math]::Round((Get-Item $Path).Length / 1MB, 2)) MB"

    # Ensure MobSF is running
    Start-MobSF

    # Get API key
    $apiKey = Get-MobSFApiKey

    if ([string]::IsNullOrEmpty($apiKey)) {
        Write-Warning "Could not retrieve API key automatically."
        Write-Status "Please use the web interface at $MOBSF_URL"
        Write-Status ""
        Write-Status "Manual steps:"
        Write-Status "1. Open $MOBSF_URL in your browser"
        Write-Status "2. Drag and drop the APK file: $Path"
        Write-Status "3. Wait for analysis to complete"
        Write-Status "4. Download PDF/JSON reports as needed"
        return
    }

    Write-Status "API Key obtained. Starting analysis..."

    # Create reports directory
    $reportDir = Join-Path (Get-Location) "docs\security\mobsf-reports"
    if (-not (Test-Path $reportDir)) {
        New-Item -ItemType Directory -Path $reportDir -Force | Out-Null
    }

    # Upload APK using curl (more reliable for multipart forms)
    Write-Status "Uploading APK to MobSF..."
    $timestamp = Get-Date -Format "yyyyMMdd-HHmmss"

    try {
        $uploadResponse = curl.exe -s -X POST `
            -H "Authorization: $apiKey" `
            -F "file=@$Path" `
            "$MOBSF_URL/api/v1/upload" 2>$null

        $uploadJson = $uploadResponse | ConvertFrom-Json
        $hash = $uploadJson.hash

        if ([string]::IsNullOrEmpty($hash)) {
            throw "No hash in response"
        }

        Write-Status "APK uploaded. Hash: $hash"

        # Start scan
        Write-Status "Starting security scan (this may take several minutes)..."
        $null = curl.exe -s -X POST `
            -H "Authorization: $apiKey" `
            -d "hash=$hash" `
            "$MOBSF_URL/api/v1/scan" 2>$null

        # Wait for scan
        Start-Sleep -Seconds 10

        # Get JSON report
        Write-Status "Generating JSON report..."
        $jsonReportPath = Join-Path $reportDir "mobsf-report-$timestamp.json"
        curl.exe -s -X POST `
            -H "Authorization: $apiKey" `
            -d "hash=$hash" `
            "$MOBSF_URL/api/v1/report_json" `
            -o $jsonReportPath 2>$null

        # Get PDF report
        Write-Status "Generating PDF report..."
        $pdfReportPath = Join-Path $reportDir "mobsf-report-$timestamp.pdf"
        curl.exe -s -X POST `
            -H "Authorization: $apiKey" `
            -d "hash=$hash" `
            "$MOBSF_URL/api/v1/download_pdf" `
            -o $pdfReportPath 2>$null

        Write-Status "Analysis complete!"
        Write-Status "Reports saved to: $reportDir"
        Write-Status "  - JSON: $jsonReportPath"
        Write-Status "  - PDF: $pdfReportPath"
        Write-Status ""
        Write-Status "View interactive results at: $MOBSF_URL"
    }
    catch {
        Write-Error "API analysis failed: $_"
        Write-Status ""
        Write-Status "Falling back to manual analysis..."
        Write-Status "Please use the web interface at $MOBSF_URL"
        Write-Status "Upload your APK: $Path"
    }
}

function Show-Help {
    Write-Host @"
MobSF Automation Script for Witness Project (Windows)

Usage: .\run-mobsf.ps1 -Command <command> [-ApkPath <path>]

Commands:
  start         Start MobSF Docker container
  stop          Stop MobSF Docker container
  status        Check if MobSF is running
  analyze       Upload and analyze APK (starts MobSF if needed)
  help          Show this help message

Examples:
  .\run-mobsf.ps1 -Command start                          # Start MobSF
  .\run-mobsf.ps1 -Command analyze                        # Analyze default debug APK
  .\run-mobsf.ps1 -Command analyze -ApkPath "path\to\app.apk"  # Analyze specific APK
  .\run-mobsf.ps1 -Command stop                           # Stop MobSF

Default APK path: $DEFAULT_APK_PATH
MobSF Web UI: $MOBSF_URL (when running)

MobSF Checks:
  - Hardcoded secrets and API keys
  - Insecure permissions
  - Vulnerable third-party libraries
  - Code quality issues (via static analysis)
  - AndroidManifest.xml security
  - Binary protections (PIE, stack canary, etc.)
  - Network security configuration
  - Certificate pinning
  - Root/emulator detection

"@
}

# Main execution
switch ($Command) {
    'start' { Start-MobSF }
    'stop' { Stop-MobSF }
    'status' { Get-MobSFStatus }
    'analyze' { Invoke-APKAnalysis -Path $ApkPath }
    'help' { Show-Help }
    default { Show-Help }
}
