param([Parameter(Mandatory=$true)][string]$PackageDirectory,[Parameter(Mandatory=$true)][string]$ExpectedThumbprint,[string]$Channel='stable',[int]$CurrentSchema=0,[switch]$TestSignature)
$ErrorActionPreference='Stop'
$package=[IO.Path]::GetFullPath($PackageDirectory)
$signed=Join-Path $package 'release-manifest.ps1'
$signature=Get-AuthenticodeSignature -FilePath $signed
if($signature.Status -notin 'Valid','UnknownError' -or $signature.SignerCertificate.Thumbprint -ne $ExpectedThumbprint){throw 'Update manifest signature is invalid.'}
$text=Get-Content -LiteralPath $signed -Raw
if($text -notmatch '(?s)\$releaseManifestJson = @''\r?\n(.*?)\r?\n''@') {throw 'Release manifest payload is invalid.'}
$manifest=$Matches[1]|ConvertFrom-Json
if($manifest.format -ne 'homestead-release-manifest.v1' -or $manifest.channel -ne $Channel -or $manifest.product -ne 'homestead-os' -or $manifest.platform -ne 'windows' -or $manifest.architecture -ne 'x64' -or $manifest.withdrawn){throw 'Release manifest is incompatible or withdrawn.'}
if([int]$manifest.schemaVersion -lt $CurrentSchema){throw 'Update downgrade is blocked.'}
$hash=(Get-FileHash -LiteralPath (Join-Path $package 'package-manifest.json') -Algorithm SHA256).Hash
if($hash -ne $manifest.packageManifestSha256){throw 'Update package manifest checksum is invalid.'}
Write-Host "Verified offline update manifest $($manifest.version) for $Channel."
return $manifest