param([string]$Version = '0.1.0-acceptance.81')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$output = Join-Path $root 'artifacts\windows-acceptance'
$package = Join-Path $output "HomesteadOS-$Version-windows-x64"
$install = Join-Path $root 'artifacts\Windows Acceptance Install'
$data = Join-Path $root 'artifacts\Windows Åcceptance Data'
if (Test-Path -LiteralPath $output) { Remove-Item -LiteralPath $output -Recurse -Force }
if (Test-Path -LiteralPath $install) { Remove-Item -LiteralPath $install -Recurse -Force }
if (Test-Path -LiteralPath $data) { Remove-Item -LiteralPath $data -Recurse -Force }
try {
  & (Join-Path $PSScriptRoot 'build-windows-installer.ps1') -Version $Version -OutputDirectory 'artifacts/windows-acceptance'
  & (Join-Path $package 'install.ps1') -InstallRoot $install -DataDirectory $data
  $health = Invoke-RestMethod 'http://127.0.0.1:4173/api/health' -TimeoutSec 8
  if ($health.status -ne 'ok') { throw 'Fresh install did not become healthy.' }
  Set-Content -LiteralPath (Join-Path $data 'retained-data-check.txt') -Value 'retained'
  & (Join-Path $package 'install.ps1') -InstallRoot $install -DataDirectory $data -Repair
  & (Join-Path $package 'uninstall.ps1') -InstallRoot $install -DataDirectory $data
  if ((Test-Path -LiteralPath $install) -or -not (Test-Path -LiteralPath (Join-Path $data 'retained-data-check.txt'))) { throw 'Uninstall retention failed.' }
  & (Join-Path $package 'install.ps1') -InstallRoot $install -DataDirectory $data
  $health = Invoke-RestMethod 'http://127.0.0.1:4173/api/health' -TimeoutSec 8
  if ($health.status -ne 'ok') { throw 'Reinstall did not become healthy.' }
  & (Join-Path $package 'uninstall.ps1') -InstallRoot $install -DataDirectory $data
  Write-Output "fresh-install=ok repair=ok uninstall-retains-data=ok reinstall=ok unicode-path=ok health=$($health.status)"
} finally {
  if (Test-Path -LiteralPath $install) { & (Join-Path $install 'scripts\stop-windows-local-service.ps1') -DataDirectory $data }
  if (Test-Path -LiteralPath $data) { Remove-Item -LiteralPath $data -Recurse -Force }
  if (Test-Path -LiteralPath $output) { Remove-Item -LiteralPath $output -Recurse -Force }
}
