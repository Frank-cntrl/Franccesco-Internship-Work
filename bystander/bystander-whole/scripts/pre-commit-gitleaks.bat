@echo off
REM Witness Project - Gitleaks Pre-Commit Hook (Windows)
REM This script detects secrets before they are committed to the repository.
REM
REM Installation:
REM   1. Copy this script to .git/hooks/pre-commit.bat
REM   2. Set git to use this hook:
REM      git config core.hooksPath .git/hooks
REM   3. Or use pre-commit framework: pre-commit install
REM
REM To bypass this hook (not recommended):
REM   git commit --no-verify

setlocal enabledelayedexpansion

REM Get the project root directory
for %%I in ("%~dp0..") do set PROJECT_ROOT=%%~fI

set GITLEAKS_CONFIG=%PROJECT_ROOT%\.gitleaks.toml

REM Check if gitleaks is installed
where gitleaks >nul 2>&1
if errorlevel 1 (
    echo [ERROR] gitleaks is not installed
    echo.
    echo Install gitleaks using one of these methods:
    echo   - Chocolatey: choco install gitleaks
    echo   - Go: go install github.com/gitleaks/gitleaks/v8@latest
    echo   - Download binary: https://github.com/gitleaks/gitleaks/releases
    echo   - Pre-commit framework: pip install pre-commit ^&^& pre-commit install
    echo.
    exit /b 1
)

echo Scanning staged changes for secrets...

REM Run gitleaks on staged changes
gitleaks protect --verbose --redact --config "%GITLEAKS_CONFIG%" 2>nul
if errorlevel 1 (
    set EXIT_CODE=%ERRORLEVEL%
    echo.
    echo [ERROR] Potential secrets or sensitive data detected!
    echo.
    echo If this is a false positive:
    echo   1. Review the detected content carefully
    echo   2. If safe, add to .gitleaks.toml allowlist
    echo   3. Commit with: git commit --no-verify (use sparingly^!^)
    echo.
    echo More information:
    echo   - Gitleaks docs: https://github.com/gitleaks/gitleaks#readme
    echo   - Configuration: %GITLEAKS_CONFIG%
    echo.
    exit /b !EXIT_CODE!
) else (
    echo [OK] No secrets detected
    exit /b 0
)
