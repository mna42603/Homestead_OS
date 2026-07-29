param([switch]$Check)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
$healthUrl = "http://127.0.0.1:4173/api/health"

try {
    $health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2
    if ($health.status -eq "ok") {
        Write-Host "Homestead local API is already running at $healthUrl."
        exit 0
    }
} catch {
    # Nothing is listening yet; continue to the local startup path.
}

$programFilesX86 = [Environment]::GetFolderPath([Environment+SpecialFolder]::ProgramFilesX86)
$vsDevCmd = @(
    (Join-Path $programFilesX86 "Microsoft Visual Studio\2022\BuildTools\Common7\Tools\VsDevCmd.bat"),
    (Join-Path $programFilesX86 "Microsoft Visual Studio\2022\Community\Common7\Tools\VsDevCmd.bat"),
    (Join-Path $programFilesX86 "Microsoft Visual Studio\2022\Professional\Common7\Tools\VsDevCmd.bat"),
    (Join-Path $programFilesX86 "Microsoft Visual Studio\2022\Enterprise\Common7\Tools\VsDevCmd.bat")
) | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1

if (-not $vsDevCmd) {
    throw "Microsoft C++ Build Tools were not found. Install the Desktop development with C++ workload, then run this command again."
}

if ($Check) {
    Write-Host "Local API prerequisites are ready."
    Write-Host "Project: $projectRoot"
    Write-Host "Build environment: $vsDevCmd"
    exit 0
}

Write-Host "Starting Homestead local API at $healthUrl"
$command = "call `"$vsDevCmd`" -arch=x64 -host_arch=x64 >nul && cd /d `"$projectRoot`" && cargo run -p core-api"
& cmd.exe /d /c $command