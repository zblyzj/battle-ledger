$ErrorActionPreference = "SilentlyContinue"
$port = if ($env:PORT) { $env:PORT } else { 8790 }
$conn = Get-NetTCPConnection -LocalPort $port -State Listen | Select-Object -First 1
if (-not $conn) {
  Write-Output "[ledger] 服务未在运行（端口 $port）"
  exit 0
}
$proc = Get-Process -Id $conn.OwningProcess
if ($proc.ProcessName -ne "node") {
  Write-Output "[ledger] 端口 $port 被 $($proc.ProcessName) 占用，为避免误杀，未执行停止。"
  exit 1
}
Stop-Process -Id $conn.OwningProcess -Force
Write-Output "[ledger] 已停止台账服务（端口 $port）"
exit 0
