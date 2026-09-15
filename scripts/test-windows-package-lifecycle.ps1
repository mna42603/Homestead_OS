param([string]$Version = ('0.1.0-acceptance.' + (Get-Date -Format 'yyyyMMddHHmmss')))
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$relativeOutput = 'artifacts/owner-acceptance-' + [guid]::NewGuid().ToString('N')
$output = [IO.Path]::GetFullPath((Join-Path $root $relativeOutput))
$package = Join-Path $output "HomesteadOS-$Version-windows-x64"
$install = Join-Path $output 'Windows Acceptance Install'
$data = Join-Path $output ('Windows ' + [char]0x00C5 + 'cceptance Data')
# Never reuse or delete a prior run or the user's application/data directories.
if (Test-Path -LiteralPath $output) { throw 'Acceptance output must be new.' }
$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$listener.Start()
$port = $listener.LocalEndpoint.Port
$listener.Stop()
$savedUrl = $env:HOMESTEAD_ACCEPTANCE_URL
$savedPassword = $env:HOMESTEAD_ACCEPTANCE_PASSWORD
$savedPhase = $env:HOMESTEAD_ACCEPTANCE_PHASE
$savedDatabase = $env:DATABASE_URL
$savedBackups = $env:HOMESTEAD_ACCEPTANCE_BACKUPS
function Run-OwnerJourney([string]$Phase) {
  $env:HOMESTEAD_ACCEPTANCE_PHASE = $Phase
  & npm.cmd exec -- vitest run src/installedOwnerJourney.test.ts
  if ($LASTEXITCODE -ne 0) { throw "Installed owner journey failed during $Phase." }
}
Push-Location $root
try {
  & (Join-Path $PSScriptRoot 'build-windows-installer.ps1') -Version $Version -OutputDirectory $relativeOutput
  & (Join-Path $PSScriptRoot 'test-windows-desktop.ps1') -PackageDirectory $package
  $env:HOMESTEAD_ACCEPTANCE_URL = "http://127.0.0.1:$port"
  $env:HOMESTEAD_ACCEPTANCE_PASSWORD = 'Synthetic-' + [guid]::NewGuid().ToString('N') + '!'
  $env:DATABASE_URL = 'unsupported-acceptance-override://must-not-be-used'
  & (Join-Path $package 'install.ps1') -InstallRoot $install -DataDirectory $data -Port $port
  if ($env:DATABASE_URL -ne 'unsupported-acceptance-override://must-not-be-used') { throw 'Startup changed the caller environment.' }
  if (-not (Test-Path -LiteralPath (Join-Path $data 'homestead.db'))) { throw 'Database was not created in selected data directory.' }
  Run-OwnerJourney 'create'
  $env:HOMESTEAD_ACCEPTANCE_BACKUPS = Join-Path $output 'Recovery Backups'
  [IO.Directory]::CreateDirectory($env:HOMESTEAD_ACCEPTANCE_BACKUPS) | Out-Null
  & npm.cmd exec -- vitest run src/installedRecovery.test.ts
  if ($LASTEXITCODE -ne 0) { throw 'Installed backup/restore acceptance failed.' }
  $rejected = $false
  try { & (Join-Path $install 'scripts/start-windows-local-service.ps1') -DataDirectory (Join-Path $output 'Port Conflict Data') -CoreApiPath (Join-Path $install 'app/core-api.exe') -Port $port } catch { $rejected = $_.Exception.Message -like '*port is already in use*' }
  if (-not $rejected) { throw 'Occupied-port startup was not rejected.' }
  & (Join-Path $package 'install.ps1') -InstallRoot $install -DataDirectory $data -Port $port -Repair
  Run-OwnerJourney 'verify'
  # A deliberately broken, unsigned fixture must roll back binaries and data.
  $broken = Join-Path $output 'Broken Update Fixture'
  Copy-Item -LiteralPath $package -Destination $broken -Recurse
  [IO.File]::WriteAllText((Join-Path $broken 'app/core-api.exe'), 'synthetic invalid executable')
  $brokenManifest = Get-Content -LiteralPath (Join-Path $broken 'package-manifest.json') -Raw | ConvertFrom-Json
  $brokenManifest.version = '0.1.1-acceptance.failure'
  ($brokenManifest.files | Where-Object { $_.path -eq 'app/core-api.exe' }).sha256 = (Get-FileHash -LiteralPath (Join-Path $broken 'app/core-api.exe') -Algorithm SHA256).Hash
  $brokenManifest | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $broken 'package-manifest.json') -Encoding utf8
  $failedUpdate = $false
  try { & (Join-Path $broken 'install.ps1') -InstallRoot $install -DataDirectory $data -Port $port } catch { $failedUpdate = $true }
  if (-not $failedUpdate) { throw 'Broken update unexpectedly succeeded.' }
  Run-OwnerJourney 'verify'
  Copy-Item -LiteralPath (Join-Path $package 'app/core-api.exe') -Destination (Join-Path $broken 'app/core-api.exe') -Force
  $brokenManifest.version = '0.1.1-acceptance.upgrade'
  ($brokenManifest.files | Where-Object { $_.path -eq 'app/core-api.exe' }).sha256 = (Get-FileHash -LiteralPath (Join-Path $broken 'app/core-api.exe') -Algorithm SHA256).Hash
  $brokenManifest | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $broken 'package-manifest.json') -Encoding utf8
  & (Join-Path $broken 'install.ps1') -InstallRoot $install -DataDirectory $data -Port $port
  Run-OwnerJourney 'verify'
  & (Join-Path $package 'uninstall.ps1') -InstallRoot $install -DataDirectory $data
  if ((Test-Path -LiteralPath $install) -or -not (Test-Path -LiteralPath (Join-Path $data 'homestead.db'))) { throw 'Uninstall retention failed.' }
  & (Join-Path $package 'install.ps1') -InstallRoot $install -DataDirectory $data -Port $port
  Run-OwnerJourney 'verify'
  & (Join-Path $package 'uninstall.ps1') -InstallRoot $install -DataDirectory $data
  'fresh-install=ok owner=ok task-completion=ok repair-restart-history=ok uninstall-retains-data=ok reinstall-history=ok unicode-path=ok occupied-port-rejected=ok database-override-isolated=ok' | Set-Content -LiteralPath (Join-Path $output 'acceptance-result.txt')
  Get-Content -LiteralPath (Join-Path $output 'acceptance-result.txt')
} finally {
  if (Test-Path -LiteralPath (Join-Path $install 'scripts/stop-windows-local-service.ps1')) { & (Join-Path $install 'scripts/stop-windows-local-service.ps1') -DataDirectory $data }
  $env:HOMESTEAD_ACCEPTANCE_URL = $savedUrl
  $env:HOMESTEAD_ACCEPTANCE_PASSWORD = $savedPassword
  $env:HOMESTEAD_ACCEPTANCE_PHASE = $savedPhase
  $env:DATABASE_URL = $savedDatabase
  $env:HOMESTEAD_ACCEPTANCE_BACKUPS = $savedBackups
  Pop-Location
}
