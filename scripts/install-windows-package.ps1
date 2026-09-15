param(
  [string]$InstallRoot = (Join-Path $env:LOCALAPPDATA "Programs\Homestead OS"),
  [string]$DataDirectory = (Join-Path $env:LOCALAPPDATA "Homestead OS"),
  [switch]$Repair,
  [switch]$CreateShortcut,
  [switch]$StopAfterValidation,
  [ValidateRange(1024,65535)][int]$Port = 4173
)
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot 'scripts\windows-package-paths.ps1')
. (Join-Path $PSScriptRoot 'scripts/windows-upgrade-snapshot.ps1')
function Resolve-AbsolutePath([string]$Path) { [IO.Path]::GetFullPath([Environment]::ExpandEnvironmentVariables($Path)) }
function Assert-SupportedHost {
  if (-not [Environment]::Is64BitOperatingSystem) { throw "Homestead OS requires 64-bit Windows." }
  $os = Get-CimInstance Win32_OperatingSystem
  if ([version]$os.Version -lt [version]'10.0' -or [int]$os.BuildNumber -lt 19045) { throw "Homestead OS requires Windows 10 22H2 or Windows 11 x64." }
}
function Assert-PackageIntegrity([string]$PackageRoot) {
  $manifest = Get-Content -LiteralPath (Join-Path $PackageRoot 'package-manifest.json') -Raw | ConvertFrom-Json
  foreach ($entry in $manifest.files) {
    $path = Join-Path $PackageRoot $entry.path
    if (-not (Test-Path -LiteralPath $path)) { throw "Package file is missing: $($entry.path)" }
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $entry.sha256) { throw "Package file failed checksum verification: $($entry.path)" }
  }
  return $manifest
}
Assert-SupportedHost
$packageRoot = Resolve-AbsolutePath $PSScriptRoot
$manifest = Assert-PackageIntegrity $packageRoot
$installRoot = Resolve-PackagePath $InstallRoot
$dataRoot = Resolve-PackagePath $DataDirectory
if ($dataRoot.StartsWith('\\')) { throw "UNC/NAS paths are supported for backups only, not the live data directory." }
Assert-SeparatePackageRoots $installRoot $dataRoot
Assert-SeparatePackageRoots $packageRoot $installRoot
Assert-SeparatePackageRoots $packageRoot $dataRoot
Assert-ExistingPackage $installRoot $dataRoot
[IO.Directory]::CreateDirectory($dataRoot) | Out-Null
foreach ($directory in 'documents','cache','logs','tmp','exports','backups') { [IO.Directory]::CreateDirectory((Join-Path $dataRoot $directory)) | Out-Null }
$staging = "$installRoot.new-$([guid]::NewGuid().ToString('N'))"
$previous = "$installRoot.previous-$([guid]::NewGuid().ToString('N'))"
$replacedExistingInstall = $false
$snapshot = $null
$oldPort = $Port
$hadExistingInstall = Test-Path -LiteralPath $installRoot
if (Test-Path -LiteralPath $installRoot) {
  $oldState = Get-Content -LiteralPath (Join-Path $installRoot 'install-state.json') -Raw | ConvertFrom-Json
  if ($oldState.port) { $oldPort = [int]$oldState.port }
  if ($oldState.schemaVersion -and [int]$manifest.schemaVersion -lt [int]$oldState.schemaVersion) { throw 'This package predates the installed data schema. Downgrade was not applied.' }
}
try {
  [IO.Directory]::CreateDirectory($staging) | Out-Null
  Copy-Item -LiteralPath (Join-Path $packageRoot 'app') -Destination (Join-Path $staging 'app') -Recurse -Force
  Copy-Item -LiteralPath (Join-Path $packageRoot 'scripts') -Destination (Join-Path $staging 'scripts') -Recurse -Force
  if (Test-Path -LiteralPath $installRoot) {
    & (Join-Path $installRoot 'scripts\stop-windows-local-service.ps1') -DataDirectory $dataRoot
    $snapshot = New-UpgradeSnapshot $dataRoot
    Move-Item -LiteralPath $installRoot -Destination $previous
    $replacedExistingInstall = $true
  }
  Move-Item -LiteralPath $staging -Destination $installRoot
  @{ version = $manifest.version; schemaVersion = $manifest.schemaVersion; dataDirectory = $dataRoot; port = $Port; installedAt = (Get-Date).ToUniversalTime().ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $installRoot 'install-state.json') -Encoding utf8
  & (Join-Path $installRoot 'scripts\start-windows-local-service.ps1') -DataDirectory $dataRoot -CoreApiPath (Join-Path $installRoot 'app\core-api.exe') -Port $Port
  if ($StopAfterValidation) { & (Join-Path $installRoot 'scripts/stop-windows-local-service.ps1') -DataDirectory $dataRoot }
  if ($CreateShortcut) {
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Programs')) 'Homestead OS.lnk'))
    $shortcut.TargetPath = Join-Path $installRoot 'app/HomesteadOS.exe'
    $shortcut.WorkingDirectory = Join-Path $installRoot 'app'
    $shortcut.Save()
  }
  if (Test-Path -LiteralPath $previous) { Remove-Item -LiteralPath $previous -Recurse -Force }
  Write-Host "Homestead OS $($manifest.version) installed for the current Windows user. Data was retained at the selected data directory."
} catch {
  if (Test-Path -LiteralPath $installRoot) {
    & (Join-Path $installRoot 'scripts\stop-windows-local-service.ps1') -DataDirectory $dataRoot
    if ($replacedExistingInstall) { Remove-Item -LiteralPath $installRoot -Recurse -Force }
  }
  if ($replacedExistingInstall -and (Test-Path -LiteralPath $previous)) {
    Move-Item -LiteralPath $previous -Destination $installRoot
    if ($snapshot) { Restore-UpgradeSnapshot $snapshot $dataRoot }
    & (Join-Path $installRoot 'scripts\start-windows-local-service.ps1') -DataDirectory $dataRoot -CoreApiPath (Join-Path $installRoot 'app\core-api.exe') -Port $oldPort
  } elseif ($hadExistingInstall -and (Test-Path -LiteralPath $installRoot)) {
    & (Join-Path $installRoot 'scripts/start-windows-local-service.ps1') -DataDirectory $dataRoot -CoreApiPath (Join-Path $installRoot 'app/core-api.exe') -Port $oldPort
  }
  throw
} finally {
  if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force }
}
