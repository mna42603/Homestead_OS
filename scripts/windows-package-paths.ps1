function Resolve-PackagePath([string]$Path) {
  if ([string]::IsNullOrWhiteSpace($Path)) { throw 'An explicit application path is required.' }
  $resolved = [IO.Path]::GetFullPath([Environment]::ExpandEnvironmentVariables($Path)).TrimEnd([char[]]'\/')
  if ($resolved.Length -le [IO.Path]::GetPathRoot($resolved).TrimEnd([char[]]'\/').Length) { throw 'A filesystem root is not an application directory.' }
  # Do not traverse a junction/symlink during package replacement or removal.
  $parent = $resolved
  while ($parent) {
    if (Test-Path -LiteralPath $parent) {
      if ((Get-Item -LiteralPath $parent -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Package operations require a path without junctions or symbolic links.' }
    }
    $parent = Split-Path -Parent $parent
  }
  return $resolved
}

function Assert-SeparatePackageRoots([string]$InstallRoot, [string]$DataRoot) {
  if ($InstallRoot.Equals($DataRoot, [StringComparison]::OrdinalIgnoreCase) -or
      $InstallRoot.StartsWith($DataRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -or
      $DataRoot.StartsWith($InstallRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Application and data directories must be separate and cannot contain one another.'
  }
}

function Assert-ExistingPackage([string]$InstallRoot, [string]$DataRoot) {
  if (-not (Test-Path -LiteralPath $InstallRoot)) { return }
  $stateFile = Join-Path $InstallRoot 'install-state.json'
  if (-not (Test-Path -LiteralPath $stateFile) -or -not (Test-Path -LiteralPath (Join-Path $InstallRoot 'app\core-api.exe'))) {
    throw 'The selected directory is not a recognized Homestead OS installation. It was not changed.'
  }
  $state = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
  if (-not $state.dataDirectory -or -not (Resolve-PackagePath $state.dataDirectory).Equals($DataRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'The selected data directory does not match this installation. It was not changed.'
  }
}
