param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$version = '1.0.3800.47'
$sdkRoot = Join-Path $root "artifacts/webview2-sdk-$version"
$archive = Join-Path $sdkRoot 'sdk.zip'
$checksum = '56C9F26BDD07916A2D1949FB58A5C7E434DFA1173577DCA879206050C4E718DB'
[IO.Directory]::CreateDirectory($sdkRoot) | Out-Null
if (-not (Test-Path -LiteralPath $archive)) { Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $archive }
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $checksum) { throw 'WebView2 SDK checksum mismatch.' }
$sdk = Join-Path $sdkRoot 'package'
Expand-Archive -LiteralPath $archive -DestinationPath $sdk -Force
[IO.Directory]::CreateDirectory($OutputDirectory) | Out-Null
$core = Join-Path $sdk 'lib/net462/Microsoft.Web.WebView2.Core.dll'
$forms = Join-Path $sdk 'lib/net462/Microsoft.Web.WebView2.WinForms.dll'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
& $compiler /nologo /target:winexe /platform:x64 /optimize+ "/win32manifest:$root/desktop/app.manifest" "/out:$OutputDirectory/HomesteadOS.exe" /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Net.Http.dll /r:System.Web.Extensions.dll "/r:$core" "/r:$forms" (Join-Path $root 'desktop/Program.cs') (Join-Path $root 'desktop/ServiceJob.cs')
if ($LASTEXITCODE -ne 0) { throw 'Native launcher compilation failed.' }
Copy-Item -LiteralPath $core,$forms,(Join-Path $sdk 'runtimes/win-x64/native/WebView2Loader.dll') -Destination $OutputDirectory
Copy-Item -LiteralPath (Join-Path $sdk 'LICENSE.txt') -Destination (Join-Path $OutputDirectory 'WebView2-LICENSE.txt')
