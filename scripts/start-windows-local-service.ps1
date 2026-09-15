param(
  [string]$DataDirectory = (Join-Path $env:LOCALAPPDATA "Homestead OS"),
  [string]$CoreApiPath = (Join-Path (Split-Path -Parent $PSScriptRoot) "target\release\core-api.exe"),
  [ValidateRange(1024,65535)][int]$Port = 4173
)
$ErrorActionPreference = "Stop"
$root = [IO.Path]::GetFullPath([Environment]::ExpandEnvironmentVariables($DataDirectory))
$binary = [IO.Path]::GetFullPath($CoreApiPath)
if (-not (Test-Path -LiteralPath $binary)) { throw "The packaged local service binary is unavailable." }
# A healthy response from a different installation must never satisfy startup.
if (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue) { throw "The selected local port is already in use. Stop that installation or choose another port." }
[IO.Directory]::CreateDirectory($root) | Out-Null
$pidPath = Join-Path $root "local-service.pid"
if (Test-Path -LiteralPath $pidPath) {
  $prior = Get-Content -LiteralPath $pidPath -Raw | ConvertFrom-Json
  $process = Get-Process -Id $prior.processId -ErrorAction SilentlyContinue
  if ($process) {
    $candidate = Get-CimInstance Win32_Process -Filter "ProcessId = $($prior.processId)"
    $recordedBinary = [IO.Path]::GetFullPath([string]$prior.binary)
    if ($candidate.ExecutablePath -and [IO.Path]::GetFullPath($candidate.ExecutablePath) -eq $recordedBinary -and $recordedBinary -eq $binary) {
      throw "The local service is already running for this Windows user."
    }
    throw "The local-service marker refers to another running process and was not changed."
  }
  Remove-Item -LiteralPath $pidPath -Force
}
$savedData = $env:HOMESTEAD_DATA_DIR
$savedPort = $env:HOMESTEAD_PORT
$savedDatabase = $env:DATABASE_URL
try {
  $env:HOMESTEAD_DATA_DIR = $root
  $env:HOMESTEAD_PORT = "$Port"
  # Packaged installations own the selected data root. Development overrides
  # must not send this child to a different installation's database.
  Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
  $process = Start-Process -FilePath $binary -WorkingDirectory (Split-Path -Parent $binary) -WindowStyle Hidden -PassThru
} finally {
  $env:HOMESTEAD_DATA_DIR = $savedData
  $env:HOMESTEAD_PORT = $savedPort
  $env:DATABASE_URL = $savedDatabase
}
try {
  for ($attempt = 0; $attempt -lt 20; $attempt += 1) {
    Start-Sleep -Milliseconds 500
    $process.Refresh()
    if ($process.HasExited) { throw "The local service exited before it became healthy." }
    $ownedListener = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Where-Object { $_.LocalAddress -eq '127.0.0.1' -and $_.OwningProcess -eq $process.Id }
    if ($ownedListener) {
      try { if ((Invoke-RestMethod "http://127.0.0.1:$Port/api/health" -TimeoutSec 2).status -eq "ok") { break } } catch { }
    }
    if ($attempt -eq 19) { throw "The local service did not become healthy in 10 seconds." }
  }
  @{ processId = $process.Id; binary = $binary; port = $Port; processStartTicks = $process.StartTime.ToUniversalTime().Ticks; startedAt = (Get-Date).ToUniversalTime().ToString("o") } | ConvertTo-Json | Set-Content -LiteralPath $pidPath -Encoding utf8
  Write-Host "Homestead OS local service is healthy on loopback."
} catch { if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force }; throw }
