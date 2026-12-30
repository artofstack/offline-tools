$root = Split-Path -Parent $PSScriptRoot
$electron = Join-Path $root 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path $electron)) {
    throw "electron.exe not found. Run 'npm install', then 'node node_modules/electron/install.js'."
}

$link = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Offline Tools.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($link)
$shortcut.TargetPath = $electron
$shortcut.Arguments = "`"$root`""
$shortcut.WorkingDirectory = $root
$shortcut.IconLocation = "$(Join-Path $root 'assets\icon.ico'),0"
$shortcut.Description = 'Offline Tools'
$shortcut.Save()
"Created: $link"
