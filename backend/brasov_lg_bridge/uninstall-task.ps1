# Cleanly stops and removes the isolated 'LgTvKeepAlive' Scheduled Task and running keepalive.ps1 process.
# Does NOT touch POS Bridge, node.exe, Chrome, or Startup folder.

Set-StrictMode -Version Latest
$taskName = 'LgTvKeepAlive'

try {
    Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
    Write-Host "[OK] Task '$taskName' a fost oprit si sters din Task Scheduler." -ForegroundColor Green
}
catch {
    Write-Warning "Nu am putut sterge task-ul '$taskName': $($_.Exception.Message)"
}

# Stop only powershell.exe processes running keepalive.ps1
try {
    $procs = Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -and $_.CommandLine -like '*keepalive.ps1*' }
    foreach ($p in $procs) {
        Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
        Write-Host "[OK] Oprit proces keepalive.ps1 (PID=$($p.ProcessId))." -ForegroundColor Green
    }
}
catch {}
