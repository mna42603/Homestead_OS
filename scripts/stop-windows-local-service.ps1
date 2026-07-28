param([string]$DataDirectory = (Join-Path $env:LOCALAPPDATA "Homestead OS"))
$ErrorActionPreference = "Stop"
$root = [IO.Path]::GetFullPath([Environment]::ExpandEnvironmentVariables($DataDirectory))
$pidPath = Join-Path $root "local-service.pid"
if (-not (Test-Path -LiteralPath $pidPath)) { Write-Host "No managed local service is recorded."; exit 0 }
$entry = Get-Content -LiteralPath $pidPath -Raw | ConvertFrom-Json
$process = Get-Process -Id $entry.processId -ErrorAction SilentlyContinue
if ($process) {
  $candidate = Get-CimInstance Win32_Process -Filter "ProcessId = $($entry.processId)"
  $recordedBinary = [IO.Path]::GetFullPath([string]$entry.binary)
  if (-not $candidate.ExecutablePath -or [IO.Path]::GetFullPath($candidate.ExecutablePath) -ne $recordedBinary) {
    throw "The local-service marker refers to another running process and was not changed."
  }
  Stop-Process -Id $process.Id -Force
}
Remove-Item -LiteralPath $pidPath -Force
Write-Host "Homestead OS managed local service stopped."