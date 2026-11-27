# Cleanup legacy witness-validation bucket
# This bucket was used during early development; witness-videos is now active
#
# Usage: ./scripts/cleanup-legacy-bucket.ps1
# Requires: wrangler CLI authenticated

Set-Location $PSScriptRoot/..

$bucket = "witness-validation"

Write-Host "Listing objects in $bucket bucket..." -ForegroundColor Yellow

# Get list of objects
$objects = npx wrangler r2 object list $bucket 2>&1

if ($LASTEXITCODE -ne 0) {
    Write-Host "Error listing bucket. Trying alternative method..." -ForegroundColor Red

    # Alternative: use the API directly
    Write-Host "Fetching via Cloudflare API..." -ForegroundColor Yellow

    # Just delete known prefixes (video IDs are UUIDs or YYYYMMDD format)
    Write-Host ""
    Write-Host "Manual cleanup required:" -ForegroundColor Cyan
    Write-Host "1. Go to Cloudflare Dashboard > R2 > witness-validation"
    Write-Host "2. Select all objects and delete"
    Write-Host "3. Or delete the bucket entirely if empty after"
    Write-Host ""
    Write-Host "To delete bucket after emptying:"
    Write-Host "  npx wrangler r2 bucket delete witness-validation"
    exit 1
}

Write-Host "Objects found. Deleting..." -ForegroundColor Yellow

# Parse and delete each object
# wrangler r2 object list returns JSON array
$objectList = $objects | ConvertFrom-Json

$count = 0
foreach ($obj in $objectList) {
    $key = $obj.key
    Write-Host "  Deleting: $key"
    npx wrangler r2 object delete "$bucket/$key" 2>&1 | Out-Null
    $count++
}

Write-Host ""
Write-Host "Deleted $count objects from $bucket" -ForegroundColor Green
Write-Host ""
Write-Host "To delete the now-empty bucket:"
Write-Host "  npx wrangler r2 bucket delete $bucket" -ForegroundColor Cyan
