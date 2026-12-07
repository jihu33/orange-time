#!/usr/bin/env pwsh
param(
    [switch]$SkipInstall,
    [string]$Version = "1.0.0"
)
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
$DistDir = Join-Path $Root "dist"
$StageDir = Join-Path $DistDir "_nsis_stage"
$NsiScript = Join-Path $Root "build\windows\nsis\orange-time.nsi"
$AppIcon = Join-Path $Root "desktop\assets\appicon.ico"
$OutExe = Join-Path $DistDir "Orange-Time-AllInOne-Setup-windows-amd64.exe"

New-Item -ItemType Directory -Force -Path $DistDir, $StageDir | Out-Null

# Locate makensis
$Makensis = Get-Command makensis -ErrorAction SilentlyContinue
if (-not $Makensis) {
    $DefaultPath = "C:\Program Files (x86)\NSIS\makensis.exe"
    if (Test-Path $DefaultPath) {
        $MakensisPath = $DefaultPath
    } else {
        throw "NSIS (makensis) not found. Install it via: winget install NSIS.NSIS (or choco install nsis -y)"
    }
} else {
    $MakensisPath = $Makensis.Source
}

Write-Host "==> 1/4 Building embedded web dashboard..." -ForegroundColor Cyan
Push-Location (Join-Path $Root "server\web-dashboard")
try {
    if (-not $SkipInstall) { pnpm install --frozen-lockfile }
    pnpm run build
} finally {
    Pop-Location
}

Write-Host "==> 2/4 Building Windows silent orange-time-server.exe..." -ForegroundColor Cyan
$ServerBin = Join-Path $StageDir "orange-time-server.exe"
Push-Location (Join-Path $Root "server")
try {
    $env:CGO_ENABLED = "0"
    $env:GOOS = "windows"
    $env:GOARCH = "amd64"
    go build -trimpath -ldflags="-s -w -H windowsgui" -o $ServerBin ./cmd/orange-time-server
} finally {
    Pop-Location
}

Write-Host "==> 3/4 Building desktop frontend & orange-time.exe..." -ForegroundColor Cyan
Push-Location (Join-Path $Root "desktop\frontend")
try {
    if (-not $SkipInstall) { pnpm install --frozen-lockfile }
    pnpm run build
} finally {
    Pop-Location
}

$DesktopBin = Join-Path $StageDir "orange-time.exe"
Push-Location (Join-Path $Root "desktop")
try {
    $env:GOOS = "windows"
    $env:GOARCH = "amd64"
    $verLdflag = "orange-time/desktop/internal/updater.Version=$Version"
    go build -trimpath -ldflags="-s -w -H windowsgui -X $verLdflag" -o $DesktopBin .
} finally {
    Pop-Location
}

Write-Host "==> 4/4 Packaging NSIS installer ($OutExe)..." -ForegroundColor Cyan
& $MakensisPath `
    "/INPUTCHARSET" "UTF8" `
    "/DAPP_VERSION=$Version" `
    "/DDESKTOP_EXE=$DesktopBin" `
    "/DSERVER_EXE=$ServerBin" `
    "/DAPP_ICON=$AppIcon" `
    "/DOUT_FILE=$OutExe" `
    $NsiScript

if ($LASTEXITCODE -ne 0) {
    throw "makensis failed with exit code $LASTEXITCODE"
}

Remove-Item -Recurse -Force $StageDir -ErrorAction SilentlyContinue
Write-Host "Done! Windows NSIS installer generated at: $OutExe" -ForegroundColor Green
