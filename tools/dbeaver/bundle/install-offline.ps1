# Offline installer for DBeaver Community {{VERSION}} on Windows x64. Made by Offline Tools.
# Runs the official installer silently over each DBeaver it already installed, in the same place:
# all users (Program Files, needs UAC) and/or this user. With none, installs it for this user, no admin rights.
# Connections and scripts live in %APPDATA%\DBeaverData and are kept.
$ErrorActionPreference = "Stop"

$setup = Join-Path $PSScriptRoot "DBeaver-Setup.exe"
# The official installer (NsisMultiUser) keeps InstallLocation here, in HKLM for all users and HKCU for one user.
$keyPath = "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\DBeaver"

$arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
if ($arch -ne "AMD64") { throw "dbeaver: this bundle has the x64 build only, not $arch" }
if (-not (Test-Path $setup)) { throw "dbeaver: missing file: $setup" }

$stream = [IO.File]::OpenRead($setup)
try { $got = -join ([Security.Cryptography.SHA256]::Create().ComputeHash($stream) | ForEach-Object { $_.ToString("x2") }) } finally { $stream.Close() }
if ($got -ne "{{SHA256:DBeaver-Setup.exe}}") { throw "dbeaver: checksum mismatch, the file is damaged: $setup" }

function Get-InstallDir($hive, $view) {
    $base = [Microsoft.Win32.RegistryKey]::OpenBaseKey($hive, $view)
    try {
        $key = $base.OpenSubKey($keyPath)
        if (-not $key) { return }
        try { $dir = [string]$key.GetValue("InstallLocation") } finally { $key.Close() }
        if ($dir -and (Test-Path (Join-Path $dir "dbeaver.exe"))) { return $dir.TrimEnd("\") }
    } finally { $base.Close() }
}

function Get-DBeaverVersion($dir) {
    $product = Join-Path $dir ".eclipseproduct"
    if (Test-Path $product) { ((Get-Content $product) -match "^version=" | Select-Object -First 1) -replace "^version=", "" }
}

$machine = @(
    Get-InstallDir LocalMachine Registry64
    Get-InstallDir LocalMachine Registry32
) | Select-Object -Unique | Select-Object -First 1
$user = Get-InstallDir CurrentUser Default

$targets = @()
if ($machine) { $targets += @{ Mode = "allusers"; Dir = $machine; Who = "all users" } }
if ($user) { $targets += @{ Mode = "currentuser"; Dir = $user; Who = "this user" } }
if (-not $targets) { $targets += @{ Mode = "currentuser"; Dir = $null; Who = "this user" } }

if (Get-Process -Name dbeaver -ErrorAction SilentlyContinue) { throw "dbeaver: DBeaver is running. Close it and try again." }
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

foreach ($t in $targets) {
    # NSIS wants /D last and unquoted, so the arguments go as one string.
    $arguments = "/S /$($t.Mode)"
    if ($t.Dir) {
        Write-Host "Found DBeaver $(Get-DBeaverVersion $t.Dir) for $($t.Who) at $($t.Dir), updating it to {{VERSION}}."
        $arguments += " /D=$($t.Dir)"
    } else {
        Write-Host "Installing DBeaver {{VERSION}} for this user..."
    }
    $start = @{ FilePath = $setup; ArgumentList = $arguments; Wait = $true; PassThru = $true }
    if ($t.Mode -eq "allusers" -and -not $isAdmin) {
        Write-Host "Updating it needs admin rights. Approve the Windows prompt (UAC)."
        $start.Verb = "RunAs"
    }
    try {
        $p = Start-Process @start
    } catch {
        throw "dbeaver: the installer did not start: $($_.Exception.Message)"
    }
    $why = switch ($p.ExitCode) {
        0 { $null }
        1 { "it was cancelled" }
        666663 { "it could not remove the old version first. Close DBeaver and try again" }
        666666 { "it could not get admin rights" }
        default { "exit code $($p.ExitCode)" }
    }
    if ($why) { throw "dbeaver: the installer for $($t.Who) failed: $why." }

    $dir = if ($t.Mode -eq "allusers") { $machine } else { Get-InstallDir CurrentUser Default }
    $version = if ($dir) { Get-DBeaverVersion $dir }
    if ($version -ne "{{VERSION}}") { throw "dbeaver: after the installer for $($t.Who), found version '$version' at '$dir', not {{VERSION}}." }
    Write-Host "DBeaver $version is installed for $($t.Who) at $dir."
}
Write-Host "Open DBeaver from the Start menu."
