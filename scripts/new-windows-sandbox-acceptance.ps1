param([Parameter(Mandatory=$true)][string]$PackageDirectory)
$ErrorActionPreference = 'Stop'
$package = [IO.Path]::GetFullPath($PackageDirectory)
if (-not (Test-Path -LiteralPath (Join-Path $package 'Install.exe'))) { throw 'A built desktop package is required.' }
$output = Join-Path (Split-Path -Parent $PSScriptRoot) ('artifacts/clean-windows-' + [guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($output) | Out-Null
$packageXml = [Security.SecurityElement]::Escape($package)
$outputXml = [Security.SecurityElement]::Escape($output)
@"
<Configuration>
  <Networking>Disable</Networking><ClipboardRedirection>Disable</ClipboardRedirection>
  <MappedFolders>
    <MappedFolder><HostFolder>$packageXml</HostFolder><SandboxFolder>C:\HomesteadPackage</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder>
    <MappedFolder><HostFolder>$outputXml</HostFolder><SandboxFolder>C:\HomesteadResults</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder>
  </MappedFolders>
  <LogonCommand><Command>powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\HomesteadPackage\scripts\test-clean-windows-package.ps1 -ResultsDirectory C:\HomesteadResults</Command></LogonCommand>
</Configuration>
"@ | Set-Content -LiteralPath (Join-Path $output 'HomesteadOS.wsb') -Encoding utf8
Write-Output "Prepared clean-machine acceptance at $output"
