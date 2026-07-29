param(
  [Parameter(Mandatory = $true)][string]$PackageDirectory,
  [Parameter(Mandatory = $true)][string]$CertificateThumbprint
)
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$fixture = Join-Path $root 'artifacts\windows-release-rejections'
$package = Join-Path $fixture 'package'
$install = Join-Path $fixture 'install'
$data = Join-Path $fixture 'data'

function Restore-PackageFixture {
  if (Test-Path -LiteralPath $package) { Remove-Item -LiteralPath $package -Recurse -Force }
  Copy-Item -LiteralPath $PackageDirectory -Destination $package -Recurse -Force
}

function Assert-Rejected([string]$Name, [scriptblock]$Action) {
  try {
    & $Action
    throw "Expected $Name to be rejected."
  } catch {
    if ($_.Exception.Message -eq "Expected $Name to be rejected.") { throw }
    Write-Host "$Name=rejected"
  }
}

if (Test-Path -LiteralPath $fixture) { Remove-Item -LiteralPath $fixture -Recurse -Force }
New-Item -ItemType Directory -Path $fixture | Out-Null

try {
  Restore-PackageFixture
  & (Join-Path $PSScriptRoot 'verify-windows-release-signature.ps1') -PackageDirectory $package -ExpectedThumbprint $CertificateThumbprint
  Assert-Rejected 'wrong-certificate-helper' {
    & (Join-Path $PSScriptRoot 'verify-windows-release-signature.ps1') -PackageDirectory $package -ExpectedThumbprint ('0' * 40)
  }

  Add-Content -LiteralPath (Join-Path $package 'install.ps1') -Value '# deliberate helper tamper'
  Assert-Rejected 'tampered-helper' {
    & (Join-Path $PSScriptRoot 'verify-windows-release-signature.ps1') -PackageDirectory $package -ExpectedThumbprint $CertificateThumbprint
  }

  Restore-PackageFixture
  Add-Content -LiteralPath (Join-Path $package 'app\ui\index.html') -Value '<!-- deliberate payload tamper -->'
  Assert-Rejected 'tampered-package-payload' {
    & (Join-Path $package 'install.ps1') -InstallRoot $install -DataDirectory $data
  }
  if ((Test-Path -LiteralPath $install) -or (Test-Path -LiteralPath $data)) { throw 'Tampered package changed an installation or data path.' }

  Restore-PackageFixture
  Remove-Item -LiteralPath (Join-Path $package 'app\core-api.exe') -Force
  Assert-Rejected 'missing-package-payload' {
    & (Join-Path $package 'install.ps1') -InstallRoot $install -DataDirectory $data
  }
  if ((Test-Path -LiteralPath $install) -or (Test-Path -LiteralPath $data)) { throw 'Missing package payload changed an installation or data path.' }

  Restore-PackageFixture
  & (Join-Path $PSScriptRoot 'publish-windows-update-fixture.ps1') -PackageDirectory $package -CertificateThumbprint $CertificateThumbprint
  & (Join-Path $PSScriptRoot 'verify-windows-offline-update.ps1') -PackageDirectory $package -ExpectedThumbprint $CertificateThumbprint

  Add-Content -LiteralPath (Join-Path $package 'package-manifest.json') -Value ' '
  Assert-Rejected 'tampered-package-manifest' {
    & (Join-Path $PSScriptRoot 'verify-windows-offline-update.ps1') -PackageDirectory $package -ExpectedThumbprint $CertificateThumbprint
  }

  Restore-PackageFixture
  & (Join-Path $PSScriptRoot 'publish-windows-update-fixture.ps1') -PackageDirectory $package -CertificateThumbprint $CertificateThumbprint
  Add-Content -LiteralPath (Join-Path $package 'release-manifest.ps1') -Value '# deliberate manifest tamper'
  Assert-Rejected 'tampered-update-manifest' {
    & (Join-Path $PSScriptRoot 'verify-windows-offline-update.ps1') -PackageDirectory $package -ExpectedThumbprint $CertificateThumbprint
  }

  Restore-PackageFixture
  & (Join-Path $PSScriptRoot 'publish-windows-update-fixture.ps1') -PackageDirectory $package -CertificateThumbprint $CertificateThumbprint
  Assert-Rejected 'wrong-update-channel' {
    & (Join-Path $PSScriptRoot 'verify-windows-offline-update.ps1') -PackageDirectory $package -ExpectedThumbprint $CertificateThumbprint -Channel 'beta'
  }
  Assert-Rejected 'schema-downgrade' {
    & (Join-Path $PSScriptRoot 'verify-windows-offline-update.ps1') -PackageDirectory $package -ExpectedThumbprint $CertificateThumbprint -CurrentSchema 999
  }
  Write-Host 'valid-test-signature=ok package-integrity=ok offline-update=ok'
} finally {
  if (Test-Path -LiteralPath $install) { Remove-Item -LiteralPath $install -Recurse -Force }
  if (Test-Path -LiteralPath $data) { Remove-Item -LiteralPath $data -Recurse -Force }
  if (Test-Path -LiteralPath $fixture) { Remove-Item -LiteralPath $fixture -Recurse -Force }
}
