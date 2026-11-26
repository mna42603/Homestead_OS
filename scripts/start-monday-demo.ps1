$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$pointer = Get-Content -LiteralPath (Join-Path $repo 'artifacts/current-monday-demo.json') -Raw | ConvertFrom-Json
$demoRoot = [IO.Path]::GetFullPath($pointer.run)
$artifactRoot = [IO.Path]::GetFullPath((Join-Path $repo 'artifacts'))
if ([IO.Path]::GetDirectoryName($demoRoot) -ne $artifactRoot -or [IO.Path]::GetFileName($demoRoot) -notmatch '^scale-[a-f0-9]{32}$' -or $pointer.port -eq 57353) { throw 'Unexpected demo target' }
$fixture = Get-Content -LiteralPath (Join-Path $demoRoot 'fixture.json') -Raw | ConvertFrom-Json
if (!$fixture.syntheticOnly -or $fixture.profile -ne 'smoke' -or $fixture.url -ne "http://127.0.0.1:$($pointer.port)") { throw 'Unexpected demo fixture' }
& (Join-Path $PSScriptRoot 'start-windows-local-service.ps1') -DataDirectory (Join-Path $demoRoot 'Data') -CoreApiPath (Join-Path $demoRoot 'App/core-api.exe') -Port $pointer.port
Write-Output "Separate synthetic demo: $($fixture.url)/"
