# Offline installer for Git for Windows {{VERSION}} (x64). Made by Offline Tools.
# Runs the official Inno Setup installer silently with its default options.
$ErrorActionPreference = "Stop"

$setup = Join-Path $PSScriptRoot "Git-Setup.exe"
$log = Join-Path ([IO.Path]::GetTempPath()) "offline-tools-git-install.log"

$arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
if ($arch -ne "AMD64") { throw "git: this bundle has the x64 build only, not $arch" }
if (-not (Test-Path $setup)) { throw "git: missing file: $setup" }

$stream = [IO.File]::OpenRead($setup)
try { $got = -join ([Security.Cryptography.SHA256]::Create().ComputeHash($stream) | ForEach-Object { $_.ToString("x2") }) } finally { $stream.Close() }
if ($got -ne "{{SHA256:Git-Setup.exe}}") { throw "git: checksum mismatch, the file is damaged: $setup" }

function InstallPath($hive) {
    $key = "${hive}:\Software\GitForWindows"
    if (Test-Path $key) { (Get-ItemProperty $key).InstallPath }
}
function Show-Git($dir) {
    $git = Join-Path $dir "cmd\git.exe"
    if (-not (Test-Path $git)) { throw "git: git.exe not found after install: $git" }
    Write-Host "Installed: $(& $git --version) at $dir"
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$machine = InstallPath "HKLM"
$user = InstallPath "HKCU"
$argList = @("/VERYSILENT", "/NORESTART", "/NOCANCEL", "/SP-", "/SUPPRESSMSGBOXES", "/LOG=`"$log`"")

if ($machine) {
    # A Git installed for all users wins on PATH, so update it in place instead of adding a second one.
    Write-Host "Found Git for all users at $machine, updating it to {{VERSION}}."
} elseif ($isAdmin) {
    Write-Host "Installing Git {{VERSION}} for all users..."
} else {
    $dir = if ($user) { $user } else { Join-Path $env:LOCALAPPDATA "Programs\Git" }
    # Silent mode skips the page that swaps an unwritable Program Files for a user folder.
    $argList += "/DIR=`"$dir`""
    Write-Host "Installing Git {{VERSION}} for this user at $dir..."
}

$start = @{ FilePath = $setup; ArgumentList = $argList; Wait = $true; PassThru = $true }
if ($machine -and -not $isAdmin) {
    Write-Host "Updating it needs admin rights. Approve the Windows prompt (UAC)."
    $start.Verb = "RunAs"
}
try {
    $p = Start-Process @start
} catch {
    throw "git: the installer did not start: $($_.Exception.Message)"
}
if ($p.ExitCode -ne 0) {
    if (Test-Path $log) { Get-Content $log -Tail 15 | ForEach-Object { Write-Host "  $_" } }
    throw "git: the installer failed (exit code $($p.ExitCode)). If Git Bash or another git program is open, close it and try again. Log: $log"
}

if ($machine) { Show-Git $machine }
elseif ($isAdmin) { Show-Git (InstallPath "HKLM") }
else {
    Show-Git $dir
    Write-Host "Open a new terminal to use git."
}
