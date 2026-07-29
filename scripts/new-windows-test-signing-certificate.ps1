param([string]$Subject = "CN=Homestead OS V1 Test Signing")
$ErrorActionPreference='Stop'
$certificate = New-SelfSignedCertificate -Type CodeSigningCert -Subject $Subject -CertStoreLocation 'Cert:\CurrentUser\My' -KeyExportPolicy NonExportable -KeyAlgorithm RSA -KeyLength 3072 -HashAlgorithm SHA256 -NotAfter (Get-Date).AddDays(30)
Write-Output $certificate.Thumbprint