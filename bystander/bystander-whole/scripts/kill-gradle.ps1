# kill-gradle.ps1
# Kills all Gradle-related Java processes to prevent file locking issues
#
# Usage: powershell.exe -ExecutionPolicy Bypass -File scripts/kill-gradle.ps1
#
# Run this before Android builds if you encounter file locking errors.

Write-Host "Stopping Gradle daemons..." -ForegroundColor Yellow

# Stop Gradle daemon gracefully first
$gradlewPath = ".\witness-validation\gradlew.bat"
if (Test-Path $gradlewPath) {
    & $gradlewPath --stop 2>$null
}

# Find and kill Java processes related to Gradle
$javaProcesses = Get-Process -Name java -ErrorAction SilentlyContinue | Where-Object {
    $_.CommandLine -like '*gradle*' -or $_.CommandLine -like '*GradleDaemon*' -or $_.CommandLine -like '*GradleWorkerMain*'
}

if ($javaProcesses) {
    Write-Host "Found $($javaProcesses.Count) Gradle-related Java process(es)" -ForegroundColor Cyan
    foreach ($proc in $javaProcesses) {
        Write-Host "  Killing PID $($proc.Id): $($proc.ProcessName)" -ForegroundColor Red
        Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
    }
    Write-Host "Done." -ForegroundColor Green
} else {
    Write-Host "No Gradle processes found." -ForegroundColor Green
}

# Verify no Java processes remain
$remaining = Get-Process -Name java -ErrorAction SilentlyContinue
if ($remaining) {
    Write-Host "Warning: $($remaining.Count) Java process(es) still running (may be non-Gradle)" -ForegroundColor Yellow
} else {
    Write-Host "All Java processes cleared." -ForegroundColor Green
}
