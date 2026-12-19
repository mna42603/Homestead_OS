param([string]$DataDirectory = (Join-Path $env:LOCALAPPDATA "Homestead OS"))
$ErrorActionPreference = "Stop"
$root = [IO.Path]::GetFullPath([Environment]::ExpandEnvironmentVariables($DataDirectory))
$pidPath = Join-Path $root "local-service.pid"
if (-not (Test-Path -LiteralPath $pidPath)) { Write-Host "No managed local service is recorded."; return }
$entry = Get-Content -LiteralPath $pidPath -Raw | ConvertFrom-Json
$process = Get-Process -Id $entry.processId -ErrorAction SilentlyContinue
if ($process) {
  $candidate = Get-CimInstance Win32_Process -Filter "ProcessId = $($entry.processId)"
  $recordedBinary = [IO.Path]::GetFullPath([string]$entry.binary)
  if (-not $candidate.ExecutablePath -or [IO.Path]::GetFullPath($candidate.ExecutablePath) -ne $recordedBinary) {
    throw "The local-service marker refers to another running process and was not changed."
  }
  if ($entry.processStartTicks -and $process.StartTime.ToUniversalTime().Ticks -ne [long]$entry.processStartTicks) { throw "The process identity changed. No process was stopped." }
  Stop-Process -Id $process.Id -Force
  $process.WaitForExit(10000) | Out-Null
  if (-not $process.HasExited) { throw "The managed service has not stopped yet. Retry before changing installed files." }
}
Remove-Item -LiteralPath $pidPath -Force
Write-Host "Homestead OS managed local service stopped."
