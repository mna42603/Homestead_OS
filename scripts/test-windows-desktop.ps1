param([Parameter(Mandatory=$true)][string]$PackageDirectory)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$runRoot = Join-Path $repo ('artifacts/desktop-acceptance-' + [guid]::NewGuid().ToString('N'))
$install = Join-Path $runRoot 'App'
$data = Join-Path $runRoot 'Data'
$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$listener.Start(); $port = $listener.LocalEndpoint.Port; $listener.Stop()
$saved = $env:HOMESTEAD_DESKTOP_SELF_TEST
try {
  & (Join-Path $PackageDirectory 'install.ps1') -InstallRoot $install -DataDirectory $data -Port $port -StopAfterValidation
  $env:HOMESTEAD_DESKTOP_SELF_TEST = '1'
  $launcher = Start-Process -FilePath (Join-Path $install 'app/HomesteadOS.exe') -WindowStyle Hidden -PassThru
  if (-not $launcher.WaitForExit(60000)) { $launcher.Kill(); throw 'Desktop self-test did not finish.' }
  $result = Get-Content -LiteralPath (Join-Path $data 'desktop-self-test.json') -Raw | ConvertFrom-Json
  if (-not $result.pageLoaded -or -not $result.serviceStarted) { throw 'Desktop did not render the bundled application.' }
  if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { throw 'Desktop left its owned service running.' }
  $env:HOMESTEAD_DESKTOP_SELF_TEST = $null
  $launcher = Start-Process -FilePath (Join-Path $install 'app/HomesteadOS.exe') -WindowStyle Hidden -PassThru
  $ready = $false
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    Start-Sleep -Milliseconds 500
    try { $ready = (Invoke-RestMethod "http://127.0.0.1:$port/api/health" -TimeoutSec 1).status -eq 'ok' } catch { }
    if ($ready) { break }
  }
  if (-not $ready) { throw 'Reopened desktop did not start its service.' }
  # Allow the script handoff and job assignment to complete, then simulate a crash.
  Start-Sleep -Seconds 3
  $launcher.Kill(); $launcher.WaitForExit(10000) | Out-Null
  Start-Sleep -Seconds 2
  if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { throw 'Launcher crash left an orphaned service.' }
  'desktop-start=ok bundled-ui=ok first-owner-page=ok child-shutdown=ok crash-cleans-child=ok' | Set-Content -LiteralPath (Join-Path $runRoot 'acceptance-result.txt')
  Get-Content -LiteralPath (Join-Path $runRoot 'acceptance-result.txt')
} finally {
  $env:HOMESTEAD_DESKTOP_SELF_TEST = $saved
  if (Test-Path -LiteralPath (Join-Path $install 'scripts/stop-windows-local-service.ps1')) { & (Join-Path $install 'scripts/stop-windows-local-service.ps1') -DataDirectory $data }
}
