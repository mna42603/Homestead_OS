$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'windows-package-paths.ps1')
$testRoot = Join-Path (Split-Path -Parent $PSScriptRoot) ('artifacts/path-acceptance-' + [guid]::NewGuid().ToString('N'))
$install = Join-Path $testRoot 'App'
$data = Join-Path $testRoot 'Data'
function Expect-Rejection([scriptblock]$Action) {
  $rejected = $false
  try { & $Action } catch { $rejected = $true }
  if (-not $rejected) { throw 'Unsafe path was accepted.' }
}
Expect-Rejection { Resolve-PackagePath '' }
Expect-Rejection { Resolve-PackagePath ([IO.Path]::GetPathRoot($testRoot)) }
Expect-Rejection { Assert-SeparatePackageRoots $install $install }
Expect-Rejection { Assert-SeparatePackageRoots $install (Join-Path $install 'data') }
Expect-Rejection { Assert-SeparatePackageRoots (Join-Path $data 'app') $data }
Assert-SeparatePackageRoots $install $data
[IO.Directory]::CreateDirectory($install) | Out-Null
Expect-Rejection { Assert-ExistingPackage $install $data }
[IO.Directory]::CreateDirectory((Join-Path $install 'app')) | Out-Null
[IO.File]::WriteAllText((Join-Path $install 'app/core-api.exe'), 'synthetic fixture; not executable')
@{ dataDirectory = $data } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $install 'install-state.json')
Assert-ExistingPackage $install $data
Expect-Rejection { Assert-ExistingPackage $install (Join-Path $testRoot 'wrong-data') }
Write-Output 'path-validation=ok (9 rejection/separation/identity checks; synthetic fixtures retained)'
