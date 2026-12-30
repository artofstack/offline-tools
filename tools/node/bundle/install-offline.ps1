# Offline installer for Node.js {{VERSION}} LTS (x64). Made by Offline Tools.
# An all-users install from the official MSI is updated in place with that MSI (needs UAC).
# Otherwise the official zip goes to %LOCALAPPDATA%\Programs\nodejs for this user, no admin rights.
$ErrorActionPreference = "Stop"

$zip = Join-Path $PSScriptRoot "node-win-x64.zip"
$msi = Join-Path $PSScriptRoot "node-x64.msi"
$log = Join-Path ([IO.Path]::GetTempPath()) "offline-tools-node-install.log"
$tar = Join-Path $env:SystemRoot "System32\tar.exe"
$userDir = Join-Path $env:LOCALAPPDATA "Programs\nodejs"
$npmDir = Join-Path $env:APPDATA "npm"

$arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
if ($arch -ne "AMD64") { throw "node: this bundle has the x64 build only, not $arch" }
foreach ($f in $zip, $msi) {
    if (-not (Test-Path $f)) { throw "node: missing file: $f" }
}

function Assert-Sha256($path, $expected) {
    $stream = [IO.File]::OpenRead($path)
    try { $got = -join ([Security.Cryptography.SHA256]::Create().ComputeHash($stream) | ForEach-Object { $_.ToString("x2") }) } finally { $stream.Close() }
    if ($got -ne $expected) { throw "node: checksum mismatch, the file is damaged: $path" }
}
Assert-Sha256 $zip "{{SHA256:node-win-x64.zip}}"
Assert-Sha256 $msi "{{SHA256:node-x64.msi}}"

function Get-Var($name) {
    foreach ($scope in "Process", "User", "Machine") {
        $value = [Environment]::GetEnvironmentVariable($name, $scope)
        if ($value) { return $value }
    }
}

# A version manager owns node on PATH. A second Node would only fight it.
$nvm = Get-Var "NVM_HOME"
if ($nvm) { throw "node: nvm-windows manages Node.js on this PC ($nvm). Installing another copy would fight it on PATH. Keep using nvm, or uninstall nvm-windows and run this again." }
$volta = Get-Var "VOLTA_HOME"
if ($volta) { throw "node: Volta manages Node.js on this PC ($volta). Installing another copy would fight it on PATH. Keep using Volta, or uninstall it and run this again." }

function Show-Node($dir) {
    $node = Join-Path $dir "node.exe"
    if (-not (Test-Path $node)) { throw "node: node.exe not found after install: $node" }
    Write-Host "Installed: Node.js $(& $node --version), npm $(& (Join-Path $dir 'npm.cmd') --version) at $dir"
}

# The raw user PATH, so %VARIABLES% in it stay unexpanded and keep their type.
function Add-UserPath([string[]]$dirs) {
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey("Environment", $true)
    try {
        $raw = [string]$key.GetValue("Path", "", [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
        $entries = @($raw -split ";" | Where-Object { $_ })
        $known = $entries | ForEach-Object { [Environment]::ExpandEnvironmentVariables($_).Trim().TrimEnd("\") }
        $missing = @($dirs | Where-Object { $known -notcontains $_.TrimEnd("\") })
        if (-not $missing) { return }
        $kind = if ($key.GetValueNames() -contains "Path") { $key.GetValueKind("Path") } else { [Microsoft.Win32.RegistryValueKind]::ExpandString }
        $key.SetValue("Path", (($entries + $missing) -join ";"), $kind)
    } finally { $key.Close() }
    # Setting any user variable tells running programs the environment changed.
    [Environment]::SetEnvironmentVariable("OFFLINE_TOOLS_NODE", "1", "User")
    [Environment]::SetEnvironmentVariable("OFFLINE_TOOLS_NODE", $null, "User")
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$machine = (Get-ItemProperty "HKLM:\SOFTWARE\Node.js" -ErrorAction SilentlyContinue).InstallPath

if ($machine) {
    # The all-users Node is on the system PATH, which comes before the user PATH, so update it in place.
    Write-Host "Found Node.js for all users at $machine, updating it to {{VERSION}}."
    $start = @{ FilePath = "msiexec.exe"; ArgumentList = @("/i", "`"$msi`"", "/qn", "/norestart", "/l*v", "`"$log`""); Wait = $true; PassThru = $true }
    if (-not $isAdmin) {
        Write-Host "Updating it needs admin rights. Approve the Windows prompt (UAC)."
        $start.Verb = "RunAs"
    }
    try {
        $p = Start-Process @start
    } catch {
        throw "node: the installer did not start: $($_.Exception.Message)"
    }
    if ($p.ExitCode -ne 0 -and $p.ExitCode -ne 3010) {
        if (Test-Path $log) { Get-Content $log -Tail 15 | ForEach-Object { Write-Host "  $_" } }
        throw "node: the installer failed (exit code $($p.ExitCode)). If a node program is running, close it and try again. Log: $log"
    }
    $dir = (Get-ItemProperty "HKLM:\SOFTWARE\Node.js").InstallPath
    Show-Node $dir
    if ($p.ExitCode -eq 3010) { Write-Host "Restart Windows to finish the install." }
} else {
    if (-not (Test-Path $tar)) { throw "node: needs tar.exe (Windows 10 1803 or newer)" }
    if (Test-Path (Join-Path $userDir "node.exe")) { Write-Host "Found Node.js $(& (Join-Path $userDir 'node.exe') --version) at $userDir, updating it to {{VERSION}}." }
    else { Write-Host "Installing Node.js {{VERSION}} for this user at $userDir..." }

    $tmp = Join-Path ([IO.Path]::GetTempPath()) "node-offline-$PID"
    New-Item -ItemType Directory -Force $tmp | Out-Null
    try {
        & $tar -xf $zip -C $tmp
        $root = @(Get-ChildItem $tmp -Directory)
        if ($LASTEXITCODE -or $root.Count -ne 1 -or -not (Test-Path (Join-Path $root[0].FullName "node.exe"))) { throw "node: the zip holds no complete Node.js" }
        $new = $root[0].FullName

        # Like the MSI: npm -g packages go to %APPDATA%\npm, so replacing this folder keeps them.
        [IO.File]::WriteAllText((Join-Path $new "node_modules\npm\npmrc"), "prefix=`${APPDATA}\npm`r`n")

        # A folder whose node.exe is running can be renamed, not deleted.
        New-Item -ItemType Directory -Force (Split-Path $userDir) | Out-Null
        Remove-Item -Recurse -Force "$userDir.old" -ErrorAction SilentlyContinue
        if (Test-Path $userDir) {
            try { Rename-Item $userDir "$userDir.old" }
            catch { throw "node: could not replace $userDir. Close programs that use node (terminals, editors) and try again." }
        }
        Move-Item $new $userDir
        Remove-Item -Recurse -Force "$userDir.old" -ErrorAction SilentlyContinue
    } finally {
        Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
    }

    New-Item -ItemType Directory -Force $npmDir | Out-Null
    Add-UserPath @($userDir, $npmDir)
    Show-Node $userDir
    Write-Host "Open a new terminal to use node and npm."
}

# Which node a new terminal finds first: the system PATH, then the user PATH.
$installed = if ($machine) { $machine } else { $userDir }
$path = [Environment]::ExpandEnvironmentVariables([Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User"))
$first = $path -split ";" | Where-Object { $_ -and (Test-Path (Join-Path $_ "node.exe")) } | Select-Object -First 1
if ($first -and $first.TrimEnd("\") -ne $installed.TrimEnd("\")) {
    Write-Host "Note: a new terminal finds another node first, at $first. Remove it from PATH to use this one."
}
