# Offline installer for Heynote {{VERSION}} on Windows x64. Made by Offline Tools.
# Runs the official NSIS installer silently for the current user, so no admin rights are needed.
$ErrorActionPreference = "Stop"

$setup = Join-Path $PSScriptRoot "Heynote-Setup.exe"
$exe = Join-Path $env:LOCALAPPDATA "Programs\Heynote\Heynote.exe"

$arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
if ($arch -ne "AMD64") { throw "heynote: no build for $arch Windows (x64 only)" }
if (-not (Test-Path $setup)) { throw "heynote: missing file: $setup" }

$stream = [IO.File]::OpenRead($setup)
try { $got = -join ([Security.Cryptography.SHA256]::Create().ComputeHash($stream) | ForEach-Object { $_.ToString("x2") }) } finally { $stream.Close() }
if ($got -ne "{{SHA256:Heynote-Setup.exe}}") { throw "heynote: checksum mismatch, the file is damaged: $setup" }

if (Test-Path $exe) { Write-Host "Found Heynote $((Get-Item $exe).VersionInfo.ProductVersion), replacing it." }
Write-Host "Installing Heynote {{VERSION}}..."
# The installer closes a running Heynote itself. Notes live in %APPDATA%\Heynote and are kept.
$p = Start-Process -FilePath $setup -ArgumentList "/S", "/currentuser" -Wait -PassThru
if ($p.ExitCode -ne 0) { throw "heynote: the installer failed (exit code $($p.ExitCode))" }
if (-not (Test-Path $exe)) { throw "heynote: Heynote.exe not found after install: $exe" }

Write-Host "Heynote $((Get-Item $exe).VersionInfo.ProductVersion) is installed. Open it from the Start menu."
