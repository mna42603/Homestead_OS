param([string]$OutputDirectory = "artifacts/windows-proof")
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$artifactsRoot = [IO.Path]::GetFullPath((Join-Path $root "artifacts"))
$out = [IO.Path]::GetFullPath((Join-Path $root $OutputDirectory))
if (-not $out.StartsWith($artifactsRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
  throw "OutputDirectory must be under the repository artifacts directory."
}
if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Recurse -Force }
New-Item -ItemType Directory -Path (Join-Path $out "app\ui"), (Join-Path $out "app\migrations") | Out-Null
Push-Location $root
try {
  npm.cmd run build
  cargo build -p core-api --release
  Copy-Item -LiteralPath "target\release\core-api.exe" -Destination (Join-Path $out "app\core-api.exe")
  Get-ChildItem -LiteralPath "dist" -Force | Copy-Item -Destination (Join-Path $out "app\ui") -Recurse -Force
  Get-ChildItem -LiteralPath "migrations" -Force | Copy-Item -Destination (Join-Path $out "app\migrations") -Recurse -Force
} finally { Pop-Location }
@'
param([string]$DataDirectory = "")
$ErrorActionPreference = "Stop"
if ([string]::IsNullOrWhiteSpace($DataDirectory)) { $DataDirectory = Join-Path $env:LOCALAPPDATA "Homestead OS" }
[IO.Directory]::CreateDirectory($DataDirectory) | Out-Null
$env:HOMESTEAD_DATA_DIR = [IO.Path]::GetFullPath($DataDirectory)
& (Join-Path $PSScriptRoot "app\core-api.exe")
'@ | Set-Content -LiteralPath (Join-Path $out "run-local-service.ps1") -Encoding utf8
@'
Homestead OS Windows proof bundle

This is a non-signed topology proof, not a customer installer. Run
`./run-local-service.ps1`, then inspect `http://127.0.0.1:4173/api/health`.
The production WebView2 launcher, signed installer/update chain, licensing,
and release channel are supplied by later V1 stories.
'@ | Set-Content -LiteralPath (Join-Path $out "README.txt") -Encoding utf8
Write-Host "Windows proof bundle created at $out"
