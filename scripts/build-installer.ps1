#!/usr/bin/env pwsh
param(
    [switch]$SkipInstall
)
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
$DistDir = Join-Path $Root "dist"
$PayloadDir = Join-Path $Root "installer\payload\files"
$TmpDir = Join-Path $DistDir "_installer_stage"

New-Item -ItemType Directory -Force -Path $DistDir, $PayloadDir, $TmpDir | Out-Null

function Compress-GzipFile([string]$SourcePath, [string]$DestPath) {
    $inStream = [System.IO.File]::OpenRead($SourcePath)
    try {
        $outStream = [System.IO.File]::Create($DestPath)
        try {
            $gzip = New-Object System.IO.Compression.GZipStream($outStream, [System.IO.Compression.CompressionLevel]::Optimal)
            try {
                $inStream.CopyTo($gzip)
            } finally {
                $gzip.Dispose()
            }
        } finally {
            $outStream.Dispose()
        }
    } finally {
        $inStream.Dispose()
    }
}

Write-Host "==> 1/5 Building embedded web dashboard..." -ForegroundColor Cyan
Push-Location (Join-Path $Root "server\web-dashboard")
try {
    if (-not $SkipInstall) { pnpm install --frozen-lockfile }
    pnpm run build
} finally {
    Pop-Location
}

Write-Host "==> 2/5 Building Windows silent orange-time-server.exe..." -ForegroundColor Cyan
$ServerBin = Join-Path $TmpDir "orange-time-server.exe"
Push-Location (Join-Path $Root "server")
try {
    $env:CGO_ENABLED = "0"
    $env:GOOS = "windows"
    $env:GOARCH = "amd64"
    go build -trimpath -ldflags="-s -w -H windowsgui" -o $ServerBin ./cmd/orange-time-server
} finally {
    Pop-Location
}

Write-Host "==> 3/5 Building desktop frontend & orange-time.exe..." -ForegroundColor Cyan
Push-Location (Join-Path $Root "desktop\frontend")
try {
    if (-not $SkipInstall) { pnpm install --frozen-lockfile }
    pnpm run build
} finally {
    Pop-Location
}

$DesktopBin = Join-Path $TmpDir "orange-time.exe"
Push-Location (Join-Path $Root "desktop")
try {
    $env:GOOS = "windows"
    $env:GOARCH = "amd64"
    go build -trimpath -ldflags="-s -w -H windowsgui" -o $DesktopBin .
} finally {
    Pop-Location
}

Write-Host "==> 4/5 Compressing payloads into installer..." -ForegroundColor Cyan
Compress-GzipFile $DesktopBin (Join-Path $PayloadDir "desktop.gz")
Compress-GzipFile $ServerBin (Join-Path $PayloadDir "server.gz")

Write-Host "==> 5/5 Building installer UI & Orange-Time-Setup-windows-amd64.exe..." -ForegroundColor Cyan
Push-Location (Join-Path $Root "installer\frontend")
try {
    if (-not $SkipInstall) { pnpm install --frozen-lockfile }
    pnpm run build
} finally {
    Pop-Location
}

$OutExe = Join-Path $DistDir "Orange-Time-Setup-windows-amd64.exe"
Push-Location (Join-Path $Root "installer")
try {
    $env:GOOS = "windows"
    $env:GOARCH = "amd64"
    go build -trimpath -ldflags="-s -w -H windowsgui" -o $OutExe .
} finally {
    Pop-Location
}

Remove-Item -Recurse -Force $TmpDir -ErrorAction SilentlyContinue
Write-Host "Done! Installer generated at: $OutExe" -ForegroundColor Green
