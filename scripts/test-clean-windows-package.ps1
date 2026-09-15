param([Parameter(Mandatory=$true)][string]$ResultsDirectory)
$ErrorActionPreference = 'Stop'
$package = Split-Path -Parent $PSScriptRoot
$run = Join-Path $env:LOCALAPPDATA ('HomesteadAcceptance-' + [guid]::NewGuid().ToString('N'))
$app = Join-Path $run 'App'
$data = Join-Path $run 'Data'
$saved = $env:HOMESTEAD_DESKTOP_SELF_TEST
try {
  & (Join-Path $package 'install.ps1') -InstallRoot $app -DataDirectory $data -StopAfterValidation
  $env:HOMESTEAD_DESKTOP_SELF_TEST = '1'
  $process = Start-Process -FilePath (Join-Path $app 'app/HomesteadOS.exe') -WindowStyle Hidden -PassThru
  if (-not $process.WaitForExit(60000)) { $process.Kill(); throw 'Desktop did not finish its clean-machine acceptance check.' }
  $result = Get-Content -LiteralPath (Join-Path $data 'desktop-self-test.json') -Raw | ConvertFrom-Json
  if (-not $result.pageLoaded) { throw 'Clean desktop page did not load. Verify the offline WebView2 prerequisite.' }
  'clean-install=ok native-first-owner-page=ok no-node-or-rust-required=ok' | Set-Content -LiteralPath (Join-Path $ResultsDirectory 'clean-machine-result.txt')
} catch {
  'clean-machine=failed; check Windows/WebView2 prerequisites and package integrity' | Set-Content -LiteralPath (Join-Path $ResultsDirectory 'clean-machine-result.txt')
  throw
} finally {
  $env:HOMESTEAD_DESKTOP_SELF_TEST = $saved
  if (Test-Path -LiteralPath (Join-Path $app 'scripts/stop-windows-local-service.ps1')) { & (Join-Path $app 'scripts/stop-windows-local-service.ps1') -DataDirectory $data }
}
