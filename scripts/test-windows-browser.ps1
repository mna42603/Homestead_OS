param([Parameter(Mandatory=$true)][string]$PackageDirectory)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$package=(Resolve-Path -LiteralPath $PackageDirectory).Path
$run=Join-Path $root ('artifacts/first-day-' + [guid]::NewGuid().ToString('N'))
$app=Join-Path $run 'App'
$data=Join-Path $run 'Data'
$names=@('HOMESTEAD_ACCEPTANCE_URL','HOMESTEAD_ACCEPTANCE_PASSWORD','HOMESTEAD_ACCEPTANCE_PHASE','HOMESTEAD_ACCEPTANCE_VOLUME_ROOT')
$saved=@{}
foreach($name in $names){$saved[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
$listener=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0)
$listener.Start(); $port=$listener.LocalEndpoint.Port; $listener.Stop()
Push-Location $root
try {
  & (Join-Path $package 'install.ps1') -InstallRoot $app -DataDirectory $data -Port $port
  $env:HOMESTEAD_ACCEPTANCE_URL="http://127.0.0.1:$port"
  $env:HOMESTEAD_ACCEPTANCE_PASSWORD='Synthetic-' + [guid]::NewGuid().ToString('N') + '!'
  $env:HOMESTEAD_ACCEPTANCE_PHASE='create'
  & npm.cmd exec -- playwright test -c installed-browser/playwright.config.ts
  if($LASTEXITCODE -ne 0){throw 'Installed first-day browser creation failed.'}
  & (Join-Path $app 'scripts/stop-windows-local-service.ps1') -DataDirectory $data
  & (Join-Path $app 'scripts/start-windows-local-service.ps1') -DataDirectory $data -CoreApiPath (Join-Path $app 'app/core-api.exe') -Port $port
  $env:HOMESTEAD_ACCEPTANCE_PHASE='verify'
  & npm.cmd exec -- playwright test -c installed-browser/playwright.config.ts
  if($LASTEXITCODE -ne 0){throw 'Installed first-day restart verification failed.'}
  $env:HOMESTEAD_ACCEPTANCE_VOLUME_ROOT=$run
  & node (Join-Path $PSScriptRoot 'test-installed-volume.mjs')
  if($LASTEXITCODE -ne 0){throw 'Installed volume acceptance failed.'}
  'first-owner=ok recovery-key=ok profile=ok logo-upload-remove=ok task-history=ok service-restart=ok fresh-browser=ok viewport-matrix=ok' | Set-Content -LiteralPath (Join-Path $run 'acceptance-result.txt')
  Get-Content -LiteralPath (Join-Path $run 'acceptance-result.txt')
} finally {
  if(Test-Path -LiteralPath (Join-Path $app 'scripts/stop-windows-local-service.ps1')){& (Join-Path $app 'scripts/stop-windows-local-service.ps1') -DataDirectory $data}
  foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$saved[$name],'Process')}
  Pop-Location
}
