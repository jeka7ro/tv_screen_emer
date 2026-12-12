# Installs isolated Windows Scheduled Task 'LgTvKeepAlive' (BelowNormal priority, zero visible window, 60s boot delay).
# Does NOT touch Windows Startup folder, node.exe, Chrome Kiosk, or POS Bridge.

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$taskName = 'LgTvKeepAlive'
$scriptRoot = $PSScriptRoot
$vbsPath = Join-Path $scriptRoot 'run-hidden.vbs'
$configPath = Join-Path $scriptRoot 'config.json'

if (-not (Test-Path $vbsPath)) {
    throw "Lipseste $vbsPath"
}
if (-not (Test-Path $configPath)) {
    Write-Warning "ATENTIE: $configPath nu exista inca. Ruleaza intai discover-and-pair.ps1 ca sa imperechezi TV-urile!"
}

$wscriptPath = Join-Path $env:SystemRoot 'System32\wscript.exe'
$currentUser = if ($env:USERDOMAIN) { "$($env:USERDOMAIN)\$($env:USERNAME)" } else { $env:USERNAME }

$action = New-ScheduledTaskAction -Execute $wscriptPath -Argument "`"$vbsPath`"" -WorkingDirectory $scriptRoot
$triggerLogon = New-ScheduledTaskTrigger -AtLogOn -User $currentUser
$triggerLogon.Delay = 'PT60S'
$principal = New-ScheduledTaskPrincipal -UserId $currentUser -LogonType Interactive -RunLevel Limited

$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -MultipleInstances IgnoreNew `
    -Priority 8

# Stop previous task cleanly if updating
Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $triggerLogon -Settings $settings -Principal $principal -Description 'Isolated LG webOS TV LAN keep-alive bridge (pure PowerShell, BelowNormal priority)' | Out-Null

Write-Host "[OK] Task Scheduled '$taskName' instalat (Priority=BelowNormal, Delay=60s, zero fereastra)." -ForegroundColor Green

$startNow = Read-Host 'Pornesc serviciul in fundal chiar acum? [Y/n]'
if ($startNow -notmatch '^[nN]') {
    Start-ScheduledTask -TaskName $taskName
    Start-Sleep -Seconds 2
    $info = Get-ScheduledTask -TaskName $taskName
    Write-Host "[OK] Status task: $($info.State). Verifica log-ul in $(Join-Path $scriptRoot 'logs\keepalive.log')" -ForegroundColor Green
}
