param(
  [string]$InstallRoot = (Join-Path $env:LOCALAPPDATA "Programs\Homestead OS"),
  [string]$DataDirectory = (Join-Path $env:LOCALAPPDATA "Homestead OS"),
  [switch]$RemoveData,
  [string]$ConfirmDataRemoval = ""
)
$ErrorActionPreference = "Stop"
$installRoot = [IO.Path]::GetFullPath([Environment]::ExpandEnvironmentVariables($InstallRoot))
$dataRoot = [IO.Path]::GetFullPath([Environment]::ExpandEnvironmentVariables($DataDirectory))
if (Test-Path -LiteralPath $installRoot) {
  $stop = Join-Path $installRoot 'scripts\stop-windows-local-service.ps1'
  if (Test-Path -LiteralPath $stop) { & $stop -DataDirectory $dataRoot }
  Remove-Item -LiteralPath $installRoot -Recurse -Force
}
if ($RemoveData) {
  if ($ConfirmDataRemoval -ne 'DELETE HOMESTEAD DATA') { throw "Data removal requires -ConfirmDataRemoval 'DELETE HOMESTEAD DATA'." }
  if ($dataRoot -eq [IO.Path]::GetPathRoot($dataRoot) -or $dataRoot.Length -lt 12) { throw "Refusing an unsafe data-removal path." }
  if (Test-Path -LiteralPath $dataRoot) { Remove-Item -LiteralPath $dataRoot -Recurse -Force }
  Write-Host "Homestead OS binaries and confirmed data removal completed."
} else { Write-Host "Homestead OS binaries removed. User data was preserved at $dataRoot." }