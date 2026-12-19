param(
  [string]$InstallRoot = (Join-Path $env:LOCALAPPDATA "Programs\Homestead OS"),
  [string]$DataDirectory = (Join-Path $env:LOCALAPPDATA "Homestead OS"),
  [switch]$RemoveData,
  [string]$ConfirmDataRemoval = ""
)
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot 'scripts\windows-package-paths.ps1')
$installRoot = Resolve-PackagePath $InstallRoot
$dataRoot = Resolve-PackagePath $DataDirectory
Assert-SeparatePackageRoots $installRoot $dataRoot
Assert-ExistingPackage $installRoot $dataRoot
if ($RemoveData -and -not (Test-Path -LiteralPath $installRoot)) { throw 'Data removal requires an existing recognized installation.' }
if ($RemoveData -and $ConfirmDataRemoval -ne 'DELETE HOMESTEAD DATA') { throw "Data removal requires -ConfirmDataRemoval 'DELETE HOMESTEAD DATA'." }
if (Test-Path -LiteralPath $installRoot) {
  $shortcutPath = Join-Path ([Environment]::GetFolderPath('Programs')) 'Homestead OS.lnk'
  if (Test-Path -LiteralPath $shortcutPath) {
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($shortcutPath)
    if ($shortcut.TargetPath -eq (Join-Path $installRoot 'app/HomesteadOS.exe')) { Remove-Item -LiteralPath $shortcutPath -Force }
  }
  $stop = Join-Path $installRoot 'scripts\stop-windows-local-service.ps1'
  if (Test-Path -LiteralPath $stop) { & $stop -DataDirectory $dataRoot }
  Remove-Item -LiteralPath $installRoot -Recurse -Force
}
if ($RemoveData) {
  if ($dataRoot -eq [IO.Path]::GetPathRoot($dataRoot) -or $dataRoot.Length -lt 12) { throw "Refusing an unsafe data-removal path." }
  if (Test-Path -LiteralPath $dataRoot) { Remove-Item -LiteralPath $dataRoot -Recurse -Force }
  Write-Host "Homestead OS binaries and confirmed data removal completed."
} else { Write-Host "Homestead OS binaries removed. User data was preserved at $dataRoot." }
