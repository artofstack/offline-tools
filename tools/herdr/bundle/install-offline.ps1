# Offline installer for Herdr on Windows x64: app {{APP_VERSION}}, core {{CORE_VERSION}}.
# Made by Offline Tools. Follows the official app/install.ps1 without network access.
$ErrorActionPreference = "Stop"

$appTar  = Join-Path $PSScriptRoot "herdr-app-windows-x86_64.tar.gz"
$coreZip = Join-Path $PSScriptRoot "herdr-core-windows-x86_64.zip"
$coreSh  = Join-Path $PSScriptRoot "core-install.ps1"
$tar = Join-Path $env:SystemRoot "System32\tar.exe"

$arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
if ($arch -ne "AMD64") { throw "herdr: no build for $arch Windows (x64 only)" }
if (-not (Test-Path $tar)) { throw "herdr: needs tar.exe (Windows 10 1803 or newer)" }
foreach ($f in $appTar, $coreZip, $coreSh) {
    if (-not (Test-Path $f)) { throw "herdr: missing file: $f" }
}

function Assert-Sha256($path, $expected) {
    $stream = [IO.File]::OpenRead($path)
    try { $got = -join ([Security.Cryptography.SHA256]::Create().ComputeHash($stream) | ForEach-Object { $_.ToString("x2") }) } finally { $stream.Close() }
    if ($got -ne $expected) { throw "herdr: checksum mismatch, the file is damaged: $path" }
}
Assert-Sha256 $appTar "{{SHA256:herdr-app-windows-x86_64.tar.gz}}"
Assert-Sha256 $coreZip "{{SHA256:herdr-core-windows-x86_64.zip}}"
Assert-Sha256 $coreSh "{{SHA256:core-install.ps1}}"

$tmp = Join-Path ([IO.Path]::GetTempPath()) "herdr-offline-$PID"
New-Item -ItemType Directory -Force $tmp | Out-Null
try {
    Write-Host "Installing Herdr app {{APP_VERSION}}..."
    $dir = Join-Path $env:LOCALAPPDATA "Programs\herdr-app"
    & $tar -xzf $appTar -C $tmp
    if ($LASTEXITCODE -or -not (Test-Path "$tmp\herdr-app\herdr-app.exe")) { throw "herdr: the archive holds no complete app" }

    # A running app's folder can be renamed, not deleted.
    New-Item -ItemType Directory -Force (Split-Path $dir) | Out-Null
    Remove-Item -Recurse -Force "$dir.old" -ErrorAction SilentlyContinue
    if (Test-Path $dir) { Rename-Item $dir "$dir.old" }
    Move-Item "$tmp\herdr-app" $dir
    Remove-Item -Recurse -Force "$dir.old" -ErrorAction SilentlyContinue

    $menu = Join-Path ([Environment]::GetFolderPath("Programs")) "Herdr.lnk"
    $link = (New-Object -ComObject WScript.Shell).CreateShortcut($menu)
    $link.TargetPath = Join-Path $dir "herdr-app.exe"
    $link.WorkingDirectory = $env:USERPROFILE
    $link.Description = "Terminals and coding agents that keep running"
    $link.Save()

    # The raw user PATH, so %VARIABLES% in it stay unexpanded and keep their type.
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey("Environment", $true)
    $raw = [string]$key.GetValue("Path", "", [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
    $listed = $raw -split ";" | Where-Object { $_.Trim().TrimEnd("\") -ieq $dir.TrimEnd("\") }
    if (-not $listed) {
        $kind = if ($key.GetValueNames() -contains "Path") { $key.GetValueKind("Path") } else { [Microsoft.Win32.RegistryValueKind]::ExpandString }
        $key.SetValue("Path", $(if ($raw) { "$($raw.TrimEnd(';'));$dir" } else { $dir }), $kind)
        # Setting any user variable tells running programs the environment changed.
        [Environment]::SetEnvironmentVariable("HERDR_INSTALLING", "1", "User")
        [Environment]::SetEnvironmentVariable("HERDR_INSTALLING", $null, "User")
    }
    $key.Close()

    # The official core installer deletes its zip and itself when done, so it gets copies.
    Write-Host "Installing herdr-core {{CORE_VERSION}}..."
    Copy-Item $coreZip "$tmp\core.zip"
    Copy-Item $coreSh "$tmp\core-install.ps1"
    & powershell -NoProfile -ExecutionPolicy Bypass -File "$tmp\core-install.ps1" "$tmp\core.zip"
    if ($LASTEXITCODE) { throw "herdr: herdr-core install failed (see above)" }

    Write-Host "Herdr is installed. Open it from the Start menu, or run herdr-app in a new terminal."
} finally {
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
