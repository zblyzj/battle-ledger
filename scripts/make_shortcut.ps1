$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$lnkPath = Join-Path $root "作战台账.lnk"
$ps = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
$sh = New-Object -ComObject WScript.Shell
$lnk = $sh.CreateShortcut($lnkPath)
$lnk.TargetPath = $ps
$lnk.Arguments = '-NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $root "scripts\launch.ps1") + '"'
$lnk.WorkingDirectory = $root
$lnk.Description = "启动作战台账并在浏览器中打开"
$chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe"
$lnk.IconLocation = if (Test-Path $chrome) { "$chrome,0" } else { "$env:SystemRoot\System32\shell32.dll,21" }
$lnk.WindowStyle = 7
$lnk.Save()
Write-Output $lnkPath