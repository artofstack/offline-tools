# Offline installer for Python {{VERSION}} (x64). Made by Offline Tools.
# Runs the official installer silently. Each 3.x installs side by side, so this updates
# Python {{MINOR}} in place and leaves other versions alone.
$ErrorActionPreference = "Stop"

$setup = Join-Path $PSScriptRoot "Python-Setup.exe"
$log = Join-Path ([IO.Path]::GetTempPath()) "offline-tools-python-install.log"

$arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
if ($arch -ne "AMD64") { throw "python: this bundle has the x64 build only, not $arch" }
if (-not (Test-Path $setup)) { throw "python: missing file: $setup" }

$stream = [IO.File]::OpenRead($setup)
try { $got = -join ([Security.Cryptography.SHA256]::Create().ComputeHash($stream) | ForEach-Object { $_.ToString("x2") }) } finally { $stream.Close() }
if ($got -ne "{{SHA256:Python-Setup.exe}}") { throw "python: checksum mismatch, the file is damaged: $setup" }

# PEP 514 registration of an existing Python {{MINOR}}, if any.
function Find-Python($hive) {
    $key = "${hive}:\Software\Python\PythonCore\{{MINOR}}"
    if (-not (Test-Path "$key\InstallPath")) { return $null }
    [pscustomobject]@{
        Dir = (Get-Item "$key\InstallPath").GetValue("")
        Version = (Get-ItemProperty $key).Version
        PyManager = (Get-ItemProperty $key).ManagedByPyManager -eq 1
    }
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$machine = Find-Python "HKLM"
$user = Find-Python "HKCU"
$argList = @("/quiet", "PrependPath=1", "/log", "`"$log`"")

if ($user -and $user.PyManager) {
    throw "python: Python {{MINOR}} at $($user.Dir) is managed by the Python install manager. Installing would add a second copy. Keep using that one, or remove it with 'py uninstall {{MINOR}}' and run this again."
}
if ($machine) {
    # The all-users install wins on PATH, so update it in place instead of adding a second one.
    Write-Host "Found Python $($machine.Version) for all users at $($machine.Dir), updating it to {{VERSION}}."
    $argList += "InstallAllUsers=1"
} else {
    if ($user) { Write-Host "Found Python $($user.Version) at $($user.Dir), updating it to {{VERSION}}." }
    else { Write-Host "Installing Python {{VERSION}} for this user..." }
    # The py launcher defaults to all users, which needs admin rights.
    $argList += "InstallAllUsers=0", "InstallLauncherAllUsers=0"
}

$start = @{ FilePath = $setup; ArgumentList = $argList; Wait = $true; PassThru = $true }
if ($machine -and -not $isAdmin) {
    Write-Host "Updating it needs admin rights. Approve the Windows prompt (UAC)."
    $start.Verb = "RunAs"
}
try {
    $p = Start-Process @start
} catch {
    throw "python: the installer did not start: $($_.Exception.Message)"
}
if ($p.ExitCode -ne 0 -and $p.ExitCode -ne 3010) {
    if (Test-Path $log) { Get-Content $log -Tail 15 | ForEach-Object { Write-Host "  $_" } }
    throw "python: the installer failed (exit code $($p.ExitCode)). If a Python program is running, close it and try again. Log: $log"
}

$now = if ($machine) { Find-Python "HKLM" } else { Find-Python "HKCU" }
$python = if ($now) { Join-Path $now.Dir "python.exe" }
if (-not $python -or -not (Test-Path $python)) { throw "python: python.exe not found after install" }
Write-Host "Installed: $(& $python --version) at $($now.Dir)"
if ($p.ExitCode -eq 3010) { Write-Host "Restart Windows to finish the install." }
if (-not $machine) { Write-Host "Open a new terminal to use python and py." }
