param(
  [string]$DataDirectory = (Join-Path $env:LOCALAPPDATA "Homestead OS"),
  [string]$CoreApiPath = (Join-Path (Split-Path -Parent $PSScriptRoot) "target\release\core-api.exe"),
  [int]$Port = 4173
)
$ErrorActionPreference = "Stop"
$root = [IO.Path]::GetFullPath([Environment]::ExpandEnvironmentVariables($DataDirectory))
$binary = [IO.Path]::GetFullPath($CoreApiPath)
if (-not (Test-Path -LiteralPath $binary)) { throw "The packaged local service binary is unavailable." }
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
$env:HOMESTEAD_DATA_DIR = $root
$env:HOMESTEAD_PORT = "$Port"
$process = Start-Process -FilePath $binary -WorkingDirectory (Split-Path -Parent $binary) -WindowStyle Hidden -PassThru
try {
  for ($attempt = 0; $attempt -lt 20; $attempt += 1) {
    Start-Sleep -Milliseconds 500
    try { if ((Invoke-RestMethod "http://127.0.0.1:$Port/api/health" -TimeoutSec 2).status -eq "ok") { break } } catch { }
    if ($process.HasExited) { throw "The local service exited before it became healthy." }
    if ($attempt -eq 19) { throw "The local service did not become healthy in 10 seconds." }
  }
  @{ processId = $process.Id; binary = $binary; port = $Port; startedAt = (Get-Date).ToUniversalTime().ToString("o") } | ConvertTo-Json | Set-Content -LiteralPath $pidPath -Encoding utf8
  Write-Host "Homestead OS local service is healthy on loopback."
} catch { if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force }; throw }