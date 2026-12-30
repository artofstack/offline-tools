# Offline installer for Microsoft Build of OpenJDK {{VERSION}} (x64). Made by Offline Tools.
# The official zip goes to %LOCALAPPDATA%\Programs\Microsoft\jdk-{{MAJOR}} for this user, no admin rights.
# Sets the user JAVA_HOME to it and adds its bin folder to the user PATH.
$ErrorActionPreference = "Stop"

$zip = Join-Path $PSScriptRoot "microsoft-jdk-windows-x64.zip"
$tar = Join-Path $env:SystemRoot "System32\tar.exe"
$jdkDir = Join-Path $env:LOCALAPPDATA "Programs\Microsoft\jdk-{{MAJOR}}"
$binDir = Join-Path $jdkDir "bin"

$arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
if ($arch -ne "AMD64") { throw "jdk: this bundle has the x64 build only, not $arch" }
if (-not (Test-Path $zip)) { throw "jdk: missing file: $zip" }
if (-not (Test-Path $tar)) { throw "jdk: needs tar.exe (Windows 10 1803 or newer)" }

function Assert-Sha256($path, $expected) {
    $stream = [IO.File]::OpenRead($path)
    try { $got = -join ([Security.Cryptography.SHA256]::Create().ComputeHash($stream) | ForEach-Object { $_.ToString("x2") }) } finally { $stream.Close() }
    if ($got -ne $expected) { throw "jdk: checksum mismatch, the file is damaged: $path" }
}
Assert-Sha256 $zip "{{SHA256:microsoft-jdk-windows-x64.zip}}"

$java = Join-Path $binDir "java.exe"
if (Test-Path $java) { Write-Host "Found a JDK at $jdkDir, replacing it with {{VERSION}}." }
else { Write-Host "Installing Microsoft OpenJDK {{VERSION}} for this user at $jdkDir..." }

$tmp = Join-Path ([IO.Path]::GetTempPath()) "jdk-offline-$PID"
New-Item -ItemType Directory -Force $tmp | Out-Null
try {
    & $tar -xf $zip -C $tmp
    $root = @(Get-ChildItem $tmp -Directory)
    if ($LASTEXITCODE -or $root.Count -ne 1 -or -not (Test-Path (Join-Path $root[0].FullName "bin\java.exe"))) { throw "jdk: the zip holds no complete JDK" }

    # A folder whose java.exe is running can be renamed, not deleted.
    New-Item -ItemType Directory -Force (Split-Path $jdkDir) | Out-Null
    Remove-Item -Recurse -Force "$jdkDir.old" -ErrorAction SilentlyContinue
    if (Test-Path $jdkDir) {
        try { Rename-Item $jdkDir "$jdkDir.old" }
        catch { throw "jdk: could not replace $jdkDir. Close programs that use this Java (IDEs, Gradle daemons, terminals) and try again." }
    }
    Move-Item $root[0].FullName $jdkDir
    Remove-Item -Recurse -Force "$jdkDir.old" -ErrorAction SilentlyContinue
} finally {
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}

$oldHome = [Environment]::GetEnvironmentVariable("JAVA_HOME", "User")
if ($oldHome -and $oldHome.TrimEnd("\") -ne $jdkDir.TrimEnd("\")) { Write-Host "JAVA_HOME was $oldHome, now $jdkDir." }

# The raw user PATH, so %VARIABLES% in it stay unexpanded and keep their type.
$key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey("Environment", $true)
try {
    $key.SetValue("JAVA_HOME", $jdkDir, [Microsoft.Win32.RegistryValueKind]::String)
    $raw = [string]$key.GetValue("Path", "", [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
    $entries = @($raw -split ";" | Where-Object { $_ })
    $known = $entries | ForEach-Object { [Environment]::ExpandEnvironmentVariables($_).Trim().TrimEnd("\") }
    if ($known -notcontains $binDir) {
        $kind = if ($key.GetValueNames() -contains "Path") { $key.GetValueKind("Path") } else { [Microsoft.Win32.RegistryValueKind]::ExpandString }
        $key.SetValue("Path", (($entries + $binDir) -join ";"), $kind)
    }
} finally { $key.Close() }
# Setting any user variable tells running programs the environment changed.
[Environment]::SetEnvironmentVariable("OFFLINE_TOOLS_JDK", "1", "User")
[Environment]::SetEnvironmentVariable("OFFLINE_TOOLS_JDK", $null, "User")

if (-not (Test-Path $java)) { throw "jdk: java.exe not found after install: $java" }
$version = @(& $java --version)
if ($LASTEXITCODE) { throw "jdk: java --version failed (exit code $LASTEXITCODE): $java" }
Write-Host "Installed: $($version[0]) at $jdkDir"
Write-Host "Open a new terminal to use java and javac."

# Which java a new terminal finds first: the system PATH, then the user PATH.
$path = [Environment]::ExpandEnvironmentVariables([Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User"))
$first = $path -split ";" | Where-Object { $_ -and (Test-Path (Join-Path $_ "java.exe")) } | Select-Object -First 1
if ($first -and $first.TrimEnd("\") -ne $binDir) {
    Write-Host "Note: a new terminal finds another java first, at $first. Remove it from PATH to use this one."
}
