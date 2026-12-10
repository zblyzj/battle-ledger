param([switch]$NoBrowser)
$ErrorActionPreference = "SilentlyContinue"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$port = if ($env:PORT) { $env:PORT } else { 8790 }
$base = "http://127.0.0.1:$port"
$logDir = Join-Path $root "logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

function Healthy {
  try { Invoke-RestMethod "$base/api/health" -TimeoutSec 2 | Out-Null; return $true } catch { return $false }
}
function LegacyAlive {
  try { Invoke-RestMethod "$base/api/meta" -TimeoutSec 2 | Out-Null; return $true } catch { return $false }
}

if (-not (Healthy) -and (LegacyAlive)) {
  Write-Output "[ledger] 检测到旧版服务，正在重启到新版..."
  $conn = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($conn) { Stop-Process -Id $conn.OwningProcess -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 700
}

if (Healthy) {
  Write-Output "[ledger] 服务已在运行：$base/"
} else {
  Write-Output "[ledger] 启动服务（端口 $port）..."
  $out = Join-Path $logDir "server.out.log"
  $err = Join-Path $logDir "server.err.log"
  Start-Process -FilePath "node" -ArgumentList "server/index.js" -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err
  for ($i = 0; $i -lt 40; $i++) {
    if (Healthy) { break }
    Start-Sleep -Milliseconds 350
  }
  if (-not (Healthy)) {
    Write-Output "[ledger] 服务未启动。错误日志：$err"
    if (Test-Path $err) { Get-Content $err -Tail 20 }
    exit 1
  }
  Write-Output "[ledger] 服务已就绪"
}
if (-not $NoBrowser) { Start-Process "$base/" }
exit 0
