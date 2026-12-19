function New-UpgradeSnapshot([string]$DataRoot) {
  $snapshot = Join-Path $DataRoot ('backups/pre-update-' + [guid]::NewGuid().ToString('N'))
  [IO.Directory]::CreateDirectory($snapshot) | Out-Null
  $sources = @(Get-ChildItem -LiteralPath $DataRoot -File | Where-Object { $_.Name -ne 'local-service.pid' })
  $documents = Join-Path $DataRoot 'documents'
  if (Test-Path -LiteralPath $documents) { $sources += @(Get-ChildItem -LiteralPath $documents -Recurse -File) }
  $manifest = @()
  foreach ($source in $sources) {
    $resolved = Resolve-PackagePath $source.FullName
    if (-not $resolved.StartsWith($DataRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Snapshot source escaped the data directory.' }
    $relative = $resolved.Substring($DataRoot.Length + 1)
    $target = Join-Path $snapshot $relative
    [IO.Directory]::CreateDirectory((Split-Path -Parent $target)) | Out-Null
    Copy-Item -LiteralPath $resolved -Destination $target
    $hash = (Get-FileHash -LiteralPath $resolved -Algorithm SHA256).Hash
    if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -ne $hash) { throw 'Pre-update snapshot verification failed.' }
    $manifest += @{ path = $relative; sha256 = $hash }
  }
  @{ files = $manifest } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $snapshot 'snapshot-manifest.json') -Encoding utf8
  return $snapshot
}
function Restore-UpgradeSnapshot([string]$Snapshot, [string]$DataRoot) {
  $manifest = Get-Content -LiteralPath (Join-Path $Snapshot 'snapshot-manifest.json') -Raw | ConvertFrom-Json
  foreach ($entry in $manifest.files) {
    $source = Resolve-PackagePath (Join-Path $Snapshot $entry.path)
    $target = Resolve-PackagePath (Join-Path $DataRoot $entry.path)
    if (-not $source.StartsWith($Snapshot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -or -not $target.StartsWith($DataRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Snapshot path is outside the selected data directory.' }
    if ((Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash -ne $entry.sha256) { throw 'Rollback snapshot verification failed; manual recovery is required.' }
  }
  # The service is stopped. Remove only its SQLite sidecars before restoring.
  foreach ($name in 'homestead.db-wal','homestead.db-shm') {
    $target = Resolve-PackagePath (Join-Path $DataRoot $name)
    if ((Split-Path -Parent $target) -ne $DataRoot) { throw 'Unsafe SQLite sidecar path.' }
    if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Force }
  }
  foreach ($entry in $manifest.files) { Copy-Item -LiteralPath (Join-Path $Snapshot $entry.path) -Destination (Join-Path $DataRoot $entry.path) -Force }
}
