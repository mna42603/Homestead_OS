param([Parameter(Mandatory = $true)][string]$PackageDirectory, [switch]$InterruptedRestore)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$package = (Resolve-Path -LiteralPath $PackageDirectory).Path
$output = Join-Path $root ('artifacts/recovery-transfer-' + [guid]::NewGuid().ToString('N'))
if (Test-Path -LiteralPath $output) { throw 'Recovery acceptance output must be new.' }
$names = @('HOMESTEAD_ACCEPTANCE_URL', 'HOMESTEAD_ACCEPTANCE_RECOVERY_URL', 'HOMESTEAD_ACCEPTANCE_PASSWORD', 'HOMESTEAD_ACCEPTANCE_PHASE', 'HOMESTEAD_ACCEPTANCE_BACKUPS', 'HOMESTEAD_ACCEPTANCE_INTERRUPT_AFTER_RESTORE')
$saved = @{}
foreach ($name in $names) { $saved[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
$installs = @()
Push-Location $root
try {
  $labels = if ($InterruptedRestore) { @('Source') } else { @('Source', 'Destination') }
  foreach ($label in $labels) {
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $listener.Start()
    $port = $listener.LocalEndpoint.Port
    $listener.Stop()
    $fixture = @{ Install = (Join-Path $output "$label App"); Data = (Join-Path $output "$label Data"); Url = "http://127.0.0.1:$port" }
    $installs += $fixture
    & (Join-Path $package 'install.ps1') -InstallRoot $fixture.Install -DataDirectory $fixture.Data -Port $port
  }
  $env:HOMESTEAD_ACCEPTANCE_URL = $installs[0].Url
  $env:HOMESTEAD_ACCEPTANCE_RECOVERY_URL = if ($InterruptedRestore) { $null } else { $installs[1].Url }
  $env:HOMESTEAD_ACCEPTANCE_INTERRUPT_AFTER_RESTORE = if ($InterruptedRestore) { '1' } else { $null }
  $env:HOMESTEAD_ACCEPTANCE_PASSWORD = 'Synthetic-' + [guid]::NewGuid().ToString('N') + '!'
  $env:HOMESTEAD_ACCEPTANCE_PHASE = 'create'
  $env:HOMESTEAD_ACCEPTANCE_BACKUPS = Join-Path $output 'Encrypted Backups'
  [IO.Directory]::CreateDirectory($env:HOMESTEAD_ACCEPTANCE_BACKUPS) | Out-Null
  & npm.cmd exec -- vitest run src/installedOwnerJourney.test.ts
  if ($LASTEXITCODE -ne 0) { throw 'Source daily-work creation failed.' }
  & node (Join-Path $PSScriptRoot 'test-installed-storage-failures.mjs')
  if ($LASTEXITCODE -ne 0) { throw 'Storage failure acceptance failed.' }
  & npm.cmd exec -- vitest run src/installedRecovery.test.ts
  if ($LASTEXITCODE -ne 0) { throw 'Attachment recovery or new-installation transfer failed.' }
  if ($InterruptedRestore) {
    $fixture = $installs[0]
    & (Join-Path $fixture.Install 'scripts/stop-windows-local-service.ps1') -DataDirectory $fixture.Data
    & node (Join-Path $PSScriptRoot 'interrupt-restore-fixture.mjs') (Join-Path $fixture.Data 'homestead.db')
    if ($LASTEXITCODE -ne 0) { throw 'Interrupted-state fixture failed.' }
    & (Join-Path $fixture.Install 'scripts/start-windows-local-service.ps1') -DataDirectory $fixture.Data -CoreApiPath (Join-Path $fixture.Install 'app/core-api.exe') -Port ([uri]$fixture.Url).Port
    & npm.cmd exec -- vitest run src/installedInterruptedRecovery.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Interrupted restore recovery failed.' }
  } else {
    $env:HOMESTEAD_ACCEPTANCE_URL = $installs[1].Url
  }
  $env:HOMESTEAD_ACCEPTANCE_PHASE = 'verify'
  & npm.cmd exec -- vitest run src/installedOwnerJourney.test.ts
  if ($LASTEXITCODE -ne 0) { throw 'Recovered work failed fresh-client verification.' }
  $result = if ($InterruptedRestore) { 'interrupted-state-restart=ok failure-report=ok elevated-rollback=ok fresh-client-daily-work=ok' } else { 'attachment-bytes=ok attachment-version-rollback=ok new-installation=ok fresh-client-daily-work=ok' }
  $result | Set-Content -LiteralPath (Join-Path $output 'acceptance-result.txt')
  Get-Content -LiteralPath (Join-Path $output 'acceptance-result.txt')
} finally {
  foreach ($fixture in $installs) {
    $stop = Join-Path $fixture.Install 'scripts/stop-windows-local-service.ps1'
    if (Test-Path -LiteralPath $stop) { & $stop -DataDirectory $fixture.Data }
  }
  foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $saved[$name], 'Process') }
  Pop-Location
}
