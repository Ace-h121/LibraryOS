# Builds a standalone production LibraryOS binary for Windows (dist\libraryos.exe).
# Run natively on Windows with Go 1.26+, Node.js 22+, and pnpm installed.
#
# Usage:
#   .\building\build-windows.ps1
#   .\building\build-windows.ps1 -SkipFrontend
#   .\building\build-windows.ps1 -Arch arm64
param(
    [ValidateSet("amd64", "arm64")]
    [string]$Arch = "amd64",
    [switch]$SkipFrontend
)

$ErrorActionPreference = "Stop"

# Run from the repository root regardless of current working directory.
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Resolve-Path (Join-Path $ScriptDir "..")
Set-Location $RepoRoot

New-Item -ItemType Directory -Force -Path "dist" | Out-Null

# 1. Build the embedded React/Vite frontend bundle.
if (-not $SkipFrontend) {
    Write-Host "==> Building frontend bundle..." -ForegroundColor Cyan
    Push-Location "frontend"
    try {
        if (Test-Path "pnpm-lock.yaml") {
            pnpm install --frozen-lockfile
        } else {
            pnpm install
        }
        if ($LASTEXITCODE -ne 0) { throw "pnpm install failed" }

        pnpm run build
        if ($LASTEXITCODE -ne 0) { throw "pnpm run build failed" }
    } finally {
        Pop-Location
    }
}

# 2. Build GUI executable with `-H windowsgui` to hide the background console window.
Write-Host "==> Building Windows $Arch binary..." -ForegroundColor Cyan
$env:GOOS = "windows"
$env:GOARCH = $Arch
$Output = "dist\libraryos.exe"
if ($Arch -eq "arm64") {
    $Output = "dist\libraryos-arm64.exe"
}

go build -tags production -ldflags="-H windowsgui -s -w" -o $Output .
if ($LASTEXITCODE -ne 0) { throw "go build failed" }

Write-Host "==> Done: $(Join-Path $RepoRoot $Output)" -ForegroundColor Green
Get-Item $Output | Select-Object Name, Length, LastWriteTime
