# Offline installer for the Playwright browsers of Playwright {{PLAYWRIGHT_VERSION}} (Chromium {{CHROMIUM_VERSION}}, x64). Made by Offline Tools.
# It does what "npx playwright install chromium" does, without the Playwright CDN: each browser zip is extracted
# to <browsers folder>\<name>-<revision> and marked with INSTALLATION_COMPLETE. No admin rights.
# The browsers folder is PLAYWRIGHT_BROWSERS_PATH if set, else %LOCALAPPDATA%\ms-playwright.
$ErrorActionPreference = "Stop"

$tar = Join-Path $env:SystemRoot "System32\tar.exe"

$arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
if ($arch -ne "AMD64") { throw "playwright: this bundle has the x64 build only, not $arch" }
if (-not (Test-Path $tar)) { throw "playwright: needs tar.exe (Windows 10 1803 or newer)" }

# Dir is the folder name Playwright looks for. Exe is where the zip puts the program Playwright launches.
$browsers = @(
    @{ Zip = "chrome-win64.zip";                 Dir = "{{CHROMIUM_DIR}}"; Exe = "chrome-win64\chrome.exe";                                     Sha = "{{SHA256:chrome-win64.zip}}" },
    @{ Zip = "chrome-headless-shell-win64.zip";  Dir = "{{SHELL_DIR}}";    Exe = "chrome-headless-shell-win64\chrome-headless-shell.exe";       Sha = "{{SHA256:chrome-headless-shell-win64.zip}}" },
    @{ Zip = "ffmpeg-win64.zip";                 Dir = "{{FFMPEG_DIR}}";   Exe = "ffmpeg-win64.exe";                                            Sha = "{{SHA256:ffmpeg-win64.zip}}" },
    @{ Zip = "winldd-win64.zip";                 Dir = "{{WINLDD_DIR}}";   Exe = "PrintDeps.exe";                                               Sha = "{{SHA256:winldd-win64.zip}}" }
)

function Assert-Sha256($path, $expected) {
    $stream = [IO.File]::OpenRead($path)
    try { $got = -join ([Security.Cryptography.SHA256]::Create().ComputeHash($stream) | ForEach-Object { $_.ToString("x2") }) } finally { $stream.Close() }
    if ($got -ne $expected) { throw "playwright: checksum mismatch, the file is damaged: $path" }
}

# Check every file before anything is installed.
foreach ($b in $browsers) {
    $b.Path = Join-Path $PSScriptRoot $b.Zip
    if (-not (Test-Path $b.Path)) { throw "playwright: missing file: $($b.Path)" }
}
foreach ($b in $browsers) { Assert-Sha256 $b.Path $b.Sha }

function Get-Var($name) {
    foreach ($scope in "Process", "User", "Machine") {
        $value = [Environment]::GetEnvironmentVariable($name, $scope)
        if ($value) { return $value }
    }
}

$registry = Get-Var "PLAYWRIGHT_BROWSERS_PATH"
if (-not $registry) {
    $registry = Join-Path $env:LOCALAPPDATA "ms-playwright"
} elseif ($registry -eq "0") {
    throw "playwright: PLAYWRIGHT_BROWSERS_PATH is 0, so every project keeps its browsers inside its own node_modules and there is no shared folder to install into. Remove the variable or set it to a full folder path, open a new terminal, and run this again."
} elseif (-not [IO.Path]::IsPathRooted($registry)) {
    throw "playwright: PLAYWRIGHT_BROWSERS_PATH is '$registry', a relative path that points to a different folder in every terminal. Set it to a full folder path such as C:\ms-playwright, open a new terminal, and run this again."
}
New-Item -ItemType Directory -Force $registry | Out-Null
Write-Host "Installing the Playwright {{PLAYWRIGHT_VERSION}} browsers into $registry"

foreach ($b in $browsers) {
    $target = Join-Path $registry $b.Dir
    $exe = Join-Path $target $b.Exe
    $mark = Join-Path $target "INSTALLATION_COMPLETE"
    if ((Test-Path $mark) -and (Test-Path $exe)) {
        Write-Host "$($b.Dir): already installed"
        continue
    }
    Write-Host "$($b.Dir): installing..."

    # Extract next to the target (same volume) so the last step is a rename, not a copy.
    # The leading dot keeps Playwright and the cleanup list below from taking it for a browser.
    $tmp = Join-Path $registry ".offline-$($b.Dir)-$PID"
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
    New-Item -ItemType Directory -Force $tmp | Out-Null
    try {
        & $tar -xf $b.Path -C $tmp
        if ($LASTEXITCODE) { throw "playwright: tar failed (exit code $LASTEXITCODE) on $($b.Zip)" }
        if (-not (Test-Path (Join-Path $tmp $b.Exe))) { throw "playwright: $($b.Zip) holds no $($b.Exe)" }
        # Playwright skips a browser folder that has this empty file. DEPENDENCIES_VALIDATED is written by Playwright itself.
        New-Item -ItemType File (Join-Path $tmp "INSTALLATION_COMPLETE") | Out-Null

        # An earlier run that stopped halfway leaves a folder without the mark. Replace it.
        if (Test-Path $target) {
            try { Remove-Item -Recurse -Force $target }
            catch { throw "playwright: could not replace $target. Close programs that use this browser (tests, editors, terminals) and try again." }
        }
        Move-Item $tmp $target
    } finally {
        Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
    }
    if (-not (Test-Path $exe)) { throw "playwright: $($b.Exe) not found after install: $exe" }
}

# Browsers of other Playwright versions stay. A project on an older Playwright still needs them.
$wanted = @($browsers | ForEach-Object { $_.Dir })
$others = @(Get-ChildItem $registry -Directory | Where-Object { $_.Name -match '^(chromium|chromium_headless_shell|ffmpeg|winldd)-\d+$' -and $wanted -notcontains $_.Name })
if ($others.Count) {
    Write-Host "Other browser folders in $registry (kept for projects on an older Playwright, delete them when no project uses them):"
    foreach ($d in $others) {
        $bytes = [long](Get-ChildItem $d.FullName -Recurse -File -Force | Measure-Object Length -Sum).Sum
        Write-Host ("  {0}  {1} MB" -f $d.Name, [math]::Round($bytes / 1MB))
    }
}

Write-Host "Installed: these browsers serve Playwright {{PLAYWRIGHT_VERSION}} (Chromium {{CHROMIUM_VERSION}}). Install playwright {{PLAYWRIGHT_VERSION}} from your npm registry in the project to use them."
