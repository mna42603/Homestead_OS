param(
  [Parameter(Mandatory = $true)][string]$PackageDirectory,
  [string]$DataDirectory = (Join-Path $env:LOCALAPPDATA "Homestead OS"),
  [int]$Port = 4173,
  [switch]$AllowUnsignedTestPackage
)
$ErrorActionPreference = "Stop"
function Resolve-AbsolutePath([string]$Path) { [IO.Path]::GetFullPath([Environment]::ExpandEnvironmentVariables($Path)) }
function Read-PackageManifest([string]$Root) {
  $manifestPath = Join-Path $Root 'package-manifest.json'
  if (-not (Test-Path -LiteralPath $manifestPath)) { throw "Update package manifest is missing." }
  $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
  if ($manifest.format -ne 'homestead-windows-package.v1' -or -not $manifest.version) { throw "Update package manifest is unsupported." }
  foreach ($entry in $manifest.files) {
    $file = Join-Path $Root $entry.path
    if (-not (Test-Path -LiteralPath $file)) { throw "Update package file is missing: $($entry.path)" }
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $entry.sha256) { throw "Update package checksum failed: $($entry.path)" }
  }
  return $manifest
}
$packageRoot = Resolve-AbsolutePath $PackageDirectory
$dataRoot = Resolve-AbsolutePath $DataDirectory
if (-not (Test-Path -LiteralPath $packageRoot)) { throw "Update package directory does not exist." }
$manifest = Read-PackageManifest $packageRoot
if (-not $AllowUnsignedTestPackage) { throw "Unsigned test packages require -AllowUnsignedTestPackage; production activation requires #84/#85 signature verification." }
try { $runtime = Invoke-RestMethod "http://127.0.0.1:$Port/api/runtime" -TimeoutSec 3 } catch { throw "The managed local service must be healthy before an update can be staged." }
$packageSchema = [int]$manifest.schemaVersion
if ($packageSchema -lt [int]$runtime.schemaVersion) { throw "Downgrade is blocked because the package schema predates the running data schema." }
$requiredBytes = (Get-ChildItem -LiteralPath $packageRoot -Recurse -File | Measure-Object -Property Length -Sum).Sum * 2
$availableBytes = [int64]$runtime.availableDataBytes
if ($availableBytes -lt $requiredBytes) { throw "Insufficient free space for a disposable update stage." }
$stageRoot = Join-Path $dataRoot "tmp\updates\$($manifest.version)"
if (Test-Path -LiteralPath $stageRoot) { Remove-Item -LiteralPath $stageRoot -Recurse -Force }
[IO.Directory]::CreateDirectory($stageRoot) | Out-Null
try {
  Copy-Item -LiteralPath $packageRoot -Destination (Join-Path $stageRoot 'package') -Recurse -Force
  @{ format = 'homestead-update-handoff.v1'; version = $manifest.version; packageSchemaVersion = $packageSchema; runningSchemaVersion = [int]$runtime.schemaVersion; stagedAt = (Get-Date).ToUniversalTime().ToString('o'); activation = 'pending-signed-installer'; privacy = 'no credentials, paths, records, or logs' } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $stageRoot 'update-handoff.json') -Encoding utf8
  Write-Host "Update package staged for a future signed installer activation. The current installation remains running."
} catch { if (Test-Path -LiteralPath $stageRoot) { Remove-Item -LiteralPath $stageRoot -Recurse -Force }; throw }