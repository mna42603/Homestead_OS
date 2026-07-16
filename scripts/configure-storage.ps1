param(
    [Parameter(Mandatory = $true)][string]$DataDirectory,
    [switch]$CopyExistingData
)
$ErrorActionPreference = "Stop"
$resolved = [System.IO.Path]::GetFullPath([Environment]::ExpandEnvironmentVariables($DataDirectory))
[System.IO.Directory]::CreateDirectory($resolved) | Out-Null
$current = [Environment]::GetEnvironmentVariable("HOMESTEAD_DATA_DIR", [EnvironmentVariableTarget]::User)
if ($CopyExistingData -and $current -and (Test-Path -LiteralPath $current) -and $current -ne $resolved) {
    Get-ChildItem -LiteralPath $current -Force | Copy-Item -Destination $resolved -Recurse -Force
}
[Environment]::SetEnvironmentVariable("HOMESTEAD_DATA_DIR", $resolved, [EnvironmentVariableTarget]::User)
$env:HOMESTEAD_DATA_DIR = $resolved
Write-Host "Hearthland data location configured:"
Write-Host $resolved
Write-Host "Restart the Homestead OS API after changing this location."