param(
 [ValidateSet('smoke','100k','1m','large','stress')][string]$Profile='smoke',
 [string]$CoreApiPath = (Join-Path $PSScriptRoot '../artifacts/nightly-cargo/release/core-api.exe')
)
$ErrorActionPreference='Stop'
$repo=Split-Path -Parent $PSScriptRoot
$run=Join-Path $repo ('artifacts/scale-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $run | Out-Null
$data=Join-Path $run Data
$app=Join-Path $run App
New-Item -ItemType Directory -Path $app | Out-Null
Copy-Item -LiteralPath $CoreApiPath -Destination (Join-Path $app core-api.exe)
Copy-Item -LiteralPath (Join-Path $repo dist) -Destination (Join-Path $app ui) -Recurse
$listener=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0)
$listener.Start();$port=$listener.LocalEndpoint.Port;$listener.Stop()
@{syntheticOnly=$true;profile=$Profile;url="http://127.0.0.1:$port"} | ConvertTo-Json | Set-Content -Encoding utf8 -LiteralPath (Join-Path $run fixture.json)
$saved=$env:HOMESTEAD_SCALE_ROOT
Push-Location $repo
try {
 & (Join-Path $PSScriptRoot start-windows-local-service.ps1) -DataDirectory $data -CoreApiPath (Join-Path $app core-api.exe) -Port $port
 $env:HOMESTEAD_SCALE_ROOT=$run
 & node (Join-Path $PSScriptRoot seed-scale-farm.mjs)
 if($LASTEXITCODE -ne 0){throw 'Synthetic scale fixture did not pass. Inspect the isolated run; existing farms were not changed.'}
 @{run=$run;profile=$Profile;port=$port} | ConvertTo-Json | Set-Content -Encoding utf8 -LiteralPath (Join-Path $repo ('artifacts/current-scale-'+$Profile+'.json'))
} finally {
 & (Join-Path $PSScriptRoot stop-windows-local-service.ps1) -DataDirectory $data
 $env:HOMESTEAD_SCALE_ROOT=$saved
 Pop-Location
}
