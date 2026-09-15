param(
  [Parameter(Mandatory = $true)][string]$PackageDirectory,
  [switch]$NoWriteMetadata
)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath($PackageDirectory)
if (-not (Test-Path -LiteralPath $root)) { throw 'Package directory is missing.' }
$allowed = @('app/core-api.exe','install.ps1','uninstall.ps1','package-manifest.json','SHA256SUMS.txt','release-inventory.json','release-sbom.json')
$allowed += @('Test-This-PC.cmd','READ-ME-FIRST.txt')
$allowed += @('Install.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll','app/HomesteadOS.exe','app/Microsoft.Web.WebView2.Core.dll','app/Microsoft.Web.WebView2.WinForms.dll','app/WebView2Loader.dll','app/WebView2-LICENSE.txt')
$allowedPrefixes = @('app/ui/','scripts/','runtime/')
$forbiddenExtensions = @('.rs','.ts','.tsx','.map','.pem','.pfx','.key','.env','.sqlite','.db','.bak','.psd1')
$secretPatterns = @('-----BEGIN [A-Z ]*PRIVATE KEY-----','AKIA[0-9A-Z]{16}','AIza[0-9A-Za-z_-]{35}','gh[pousr]_[A-Za-z0-9]{36,}','sk-[A-Za-z0-9]{20,}')
$files = Get-ChildItem -LiteralPath $root -Recurse -File | ForEach-Object {
  $relative = $_.FullName.Substring($root.Length + 1).Replace('\','/')
  if (($allowed -notcontains $relative) -and -not ($allowedPrefixes | Where-Object { $relative.StartsWith($_, [StringComparison]::Ordinal) })) { throw "Unexpected release artifact: $relative" }
  if ($forbiddenExtensions -contains $_.Extension.ToLowerInvariant()) { throw "Forbidden release artifact extension: $relative" }
  if ($_.Length -gt 300MB) { throw "Release artifact is unexpectedly large: $relative" }
  if ($_.Extension -in '.ps1','.json','.html','.txt') {
    $content = [IO.File]::ReadAllText($_.FullName)
    foreach ($pattern in $secretPatterns) { if ($content -match $pattern) { throw "Potential secret material in release artifact: $relative" } }
  }
  [PSCustomObject]@{ path = $relative; bytes = $_.Length; sha256 = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash }
}
if (-not $NoWriteMetadata) {
  @{ format='homestead-release-inventory.v1'; fileCount=@($files).Count; files=$files } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath ([IO.Path]::Combine($root, 'release-inventory.json')) -Encoding utf8
  $cargo = [IO.Path]::Combine((Split-Path -Parent $PSScriptRoot), 'Cargo.lock')
  $packages = @(); if (Test-Path -LiteralPath $cargo) { $blocks = ([IO.File]::ReadAllText($cargo) -split '\[\[package\]\]'); foreach($block in $blocks){ $name=[regex]::Match($block,'(?m)^name = "([^"]+)"').Groups[1].Value; $version=[regex]::Match($block,'(?m)^version = "([^"]+)"').Groups[1].Value; if($name -and $version){$packages += [PSCustomObject]@{ecosystem='cargo';name=$name;version=$version;license='see upstream license inventory'}} } }
  @{ format='homestead-sbom.v1'; generatedFor='release artifact only'; components=$packages } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath ([IO.Path]::Combine($root, 'release-sbom.json')) -Encoding utf8
  Write-Host "Release scan passed: $(@($files).Count) payload files; inventory and SBOM written."
} else { Write-Host "Release scan passed: $(@($files).Count) payload files." }
