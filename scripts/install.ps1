param([string]$DataDirectory = "")
$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($DataDirectory)) {
    $DataDirectory = Join-Path $env:LOCALAPPDATA "Hearthland\Homestead OS"
}
& (Join-Path $PSScriptRoot "configure-storage.ps1") -DataDirectory $DataDirectory
Push-Location $projectRoot
try { npm.cmd install } finally { Pop-Location }
Write-Host "First-time installation is configured."
Write-Host "Run npm.cmd run dev for the frontend."
Write-Host "Run cargo run -p core-api for the local API."