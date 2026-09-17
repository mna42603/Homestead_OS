param(
  [string]$Version = "",
  [string]$OutputDirectory = "artifacts/windows-installer",
  [string]$WebView2OfflineInstaller = ""
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($Version)) { $Version = (Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version }
if ($Version -notmatch '^\d+\.\d+\.\d+([-.][A-Za-z0-9.]+)?$') { throw "Version must be a deterministic semantic version." }
$output = [IO.Path]::GetFullPath((Join-Path $root $OutputDirectory))
$artifactsRoot = [IO.Path]::GetFullPath((Join-Path $root 'artifacts'))
if (-not $output.StartsWith($artifactsRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw "Package output must remain under artifacts/." }
$package = Join-Path $output "HomesteadOS-$Version-windows-x64"
$zip = Join-Path $output "HomesteadOS-$Version-windows-x64.zip"
if ((Test-Path -LiteralPath $package) -or (Test-Path -LiteralPath $zip)) { throw "Refusing to rebuild an existing release version artifact." }
Push-Location $root
try {
  $sourceCommit = (& git rev-parse HEAD).Trim()
  if ($LASTEXITCODE -ne 0) { throw 'Source commit could not be identified.' }
  $sourceTree = (& git rev-parse 'HEAD^{tree}').Trim()
  if ($LASTEXITCODE -ne 0) { throw 'Source tree could not be identified.' }
  $sourceDirty = [bool](& git status --porcelain --untracked-files=no)
  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) { throw "Frontend build failed; no package was created." }
  $cargoMetadata = & cargo metadata --no-deps --format-version 1 | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0) { throw "Cargo output directory could not be identified." }
  $coreApiArtifact = Join-Path $cargoMetadata.target_directory 'release/core-api.exe'
  & cargo build --release -p core-api
  if ($LASTEXITCODE -ne 0) { throw "Service build failed; no package was created." }
} finally { Pop-Location }
New-Item -ItemType Directory -Path (Join-Path $package 'app\ui'),(Join-Path $package 'scripts') -Force | Out-Null
Copy-Item -LiteralPath $coreApiArtifact -Destination (Join-Path $package 'app\core-api.exe')
& (Join-Path $PSScriptRoot 'build-windows-launcher.ps1') -OutputDirectory (Join-Path $package 'app')
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'windows-upgrade-snapshot.ps1') -Destination (Join-Path $package 'scripts')
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'test-clean-windows-package.ps1') -Destination (Join-Path $package 'scripts')
Copy-Item -LiteralPath (Join-Path $package 'app/HomesteadOS.exe') -Destination (Join-Path $package 'Install.exe')
foreach ($dependency in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll') { Copy-Item -LiteralPath (Join-Path $package "app/$dependency") -Destination $package }
Get-ChildItem -LiteralPath (Join-Path $root 'dist') -Force | Copy-Item -Destination (Join-Path $package 'app\\ui') -Recurse -Force
Copy-Item -LiteralPath (Join-Path $root 'scripts\start-windows-local-service.ps1'),(Join-Path $root 'scripts\stop-windows-local-service.ps1'),(Join-Path $root 'scripts\windows-package-paths.ps1') -Destination (Join-Path $package 'scripts')
Copy-Item -LiteralPath (Join-Path $root 'scripts\install-windows-package.ps1') -Destination (Join-Path $package 'install.ps1')
Copy-Item -LiteralPath (Join-Path $root 'scripts\uninstall-windows-package.ps1') -Destination (Join-Path $package 'uninstall.ps1')
Copy-Item -LiteralPath (Join-Path $root 'scripts/test-this-pc.cmd') -Destination (Join-Path $package 'Test-This-PC.cmd')
Copy-Item -LiteralPath (Join-Path $root 'docs/SECOND_PC_ACCEPTANCE.md') -Destination (Join-Path $package 'READ-ME-FIRST.txt')
if ($WebView2OfflineInstaller) {
  $runtime = [IO.Path]::GetFullPath($WebView2OfflineInstaller)
  if (-not (Test-Path -LiteralPath $runtime)) { throw "Specified offline WebView2 installer was not found." }
  New-Item -ItemType Directory -Path (Join-Path $package 'runtime') -Force | Out-Null
  Copy-Item -LiteralPath $runtime -Destination (Join-Path $package 'runtime\MicrosoftEdgeWebView2RuntimeInstallerX64.exe')
}
& (Join-Path $PSScriptRoot 'scan-windows-release.ps1') -PackageDirectory $package
$files = Get-ChildItem -LiteralPath $package -Recurse -File | Where-Object { $_.Name -notin 'package-manifest.json' } | ForEach-Object {
  [PSCustomObject]@{ path = $_.FullName.Substring($package.Length + 1).Replace('\','/'); sha256 = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash }
}
@{ format = 'homestead-windows-package.v1'; version = $Version; architecture = 'x64'; sourceCommit = $sourceCommit; sourceTree = $sourceTree; sourceDirty = $sourceDirty; schemaVersion = (Get-ChildItem -LiteralPath (Join-Path $root 'migrations') -Filter '*.sql' -File | Measure-Object).Count; builtAt = (Get-Date).ToUniversalTime().ToString('o'); files = $files } | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath (Join-Path $package 'package-manifest.json') -Encoding utf8
Get-FileHash -LiteralPath (Join-Path $package 'package-manifest.json') -Algorithm SHA256 | ForEach-Object { "$($_.Hash)  package-manifest.json" } | Set-Content -LiteralPath (Join-Path $package 'SHA256SUMS.txt') -Encoding ascii
Compress-Archive -LiteralPath $package -DestinationPath $zip -CompressionLevel Optimal
Get-FileHash -LiteralPath $zip -Algorithm SHA256 | ForEach-Object { "$($_.Hash)  $([IO.Path]::GetFileName($zip))" } | Set-Content -LiteralPath (Join-Path $output 'SHA256SUMS.txt') -Encoding ascii
Write-Host "Created $zip"
