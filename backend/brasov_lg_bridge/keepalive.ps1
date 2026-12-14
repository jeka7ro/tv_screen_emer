# Isolated LG webOS LAN Keep-Alive & Remote Bridge Daemon for DESKTOP-FT5PA0E (Windows 11)
# Safety rules enforced by design:
# 1. Pure powershell.exe (.NET Framework 4.8) — NEVER uses node.exe (avoids POS Bridge watchdog/taskkill conflicts).
# 2. Runs at BelowNormal priority via Scheduled Task + run-hidden.vbs (zero visible console/focus steal over Chrome Kiosk).
# 3. Zero listening ports; strict short socket timeouts (2.5-3s) and rotating <=256KB log file.

param(
    [switch]$Once
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# Lower CPU/scheduling priority immediately so Kiosk & POS always take precedence
try {
    [System.Diagnostics.Process]::GetCurrentProcess().PriorityClass = [System.Diagnostics.ProcessPriorityClass]::BelowNormal
}
catch {}

# Prevent duplicate background instances cleanly
$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, 'Global\LgTvKeepAlive_Singleton', [ref]$createdNew)
if (-not $createdNew) {
    exit 0
}

$scriptRoot = $PSScriptRoot
$configPath = Join-Path $scriptRoot 'config.json'
$logDir = Join-Path $scriptRoot 'logs'
$logPath = Join-Path $logDir 'keepalive.log'
if (-not (Test-Path $logDir)) {
    New-Item -ItemType Directory -Path $logDir -Force | Out-Null
}

function Write-BridgeLog {
    param([string]$Message, [string]$Level = 'INFO')
    try {
        if ((Test-Path $logPath) -and ((Get-Item $logPath).Length -gt 262144)) {
            $tail = Get-Content -Path $logPath -Tail 250 -ErrorAction SilentlyContinue
            [System.IO.File]::WriteAllLines($logPath, @($tail), (New-Object System.Text.UTF8Encoding($false)))
        }
        $line = "[{0}] [{1}] {2}" -f ([DateTime]::Now.ToString('yyyy-MM-dd HH:mm:ss')), $Level, $Message
        [System.IO.File]::AppendAllText($logPath, $line + "`r`n", (New-Object System.Text.UTF8Encoding($false)))
    }
    catch {}
}

function Get-ObjProp {
    param($Obj, [string]$Name, $Default = $null)
    if ($null -eq $Obj) { return $Default }
    if ($Obj -is [System.Collections.IDictionary]) {
        if ($Obj.Contains($Name)) { return $Obj[$Name] }
        return $Default
    }
    $prop = $Obj.PSObject.Properties[$Name]
    if ($null -ne $prop) { return $prop.Value }
    return $Default
}

function Set-ObjProp {
    param($Obj, [string]$Name, $Value)
    if ($null -eq $Obj) { return }
    if ($Obj -is [System.Collections.IDictionary]) {
        $Obj[$Name] = $Value
        return
    }
    if ($null -ne $Obj.PSObject.Properties[$Name]) {
        $Obj.$Name = $Value
    }
    else {
        Add-Member -InputObject $Obj -MemberType NoteProperty -Name $Name -Value $Value -Force
    }
}

function Invoke-BridgePostJson {
    param(
        [Parameter(Mandatory = $true)][string]$Url,
        [Parameter(Mandatory = $true)][string]$BridgeToken,
        [Parameter(Mandatory = $true)][string]$JsonBody,
        [int]$TimeoutMs = 6000
    )
    $req = [System.Net.HttpWebRequest]([System.Net.WebRequest]::Create($Url))
    $req.Method = 'POST'
    $req.ContentType = 'application/json; charset=utf-8'
    $req.Timeout = $TimeoutMs
    $req.ReadWriteTimeout = $TimeoutMs
    $req.Headers.Add('X-Bridge-Token', $BridgeToken)
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($JsonBody)
    $req.ContentLength = $bytes.Length
    $reqStream = $req.GetRequestStream()
    try {
        $reqStream.Write($bytes, 0, $bytes.Length)
    }
    finally {
        $reqStream.Dispose()
    }
    $resp = $req.GetResponse()
    try {
        $sr = New-Object System.IO.StreamReader($resp.GetResponseStream(), [System.Text.Encoding]::UTF8)
        try {
            $raw = $sr.ReadToEnd()
        }
        finally {
            $sr.Dispose()
        }
        if ([string]::IsNullOrWhiteSpace($raw)) { return $null }
        return ($raw | ConvertFrom-Json)
    }
    finally {
        $resp.Dispose()
    }
}

function Invoke-LgAppLaunch {
    param(
        [Parameter(Mandatory = $true)]$Session,
        [Parameter(Mandatory = $true)][string]$AppId,
        [hashtable]$Params = $null
    )
    $payload = @{ id = $AppId }
    if ($null -ne $Params) { $payload['params'] = $Params }
    try {
        $null = Invoke-LgSsapRequest -Session $Session -Uri 'ssap://system.launcher/launch' -Payload $payload -TimeoutMs 3000
    }
    catch {
        $null = Invoke-LgSsapRequest -Session $Session -Uri 'ssap://com.webos.applicationManager/launch' -Payload $payload -TimeoutMs 3000
    }
}

function Try-LgTurnOnScreen {
    param([Parameter(Mandatory = $true)]$Session)
    try {
        $null = Invoke-LgSsapRequest -Session $Session -Uri 'ssap://com.webos.service.tvpower/power/turnOnScreen' -TimeoutMs 2500
        return $true
    }
    catch {}
    try {
        $null = Invoke-LgSsapRequest -Session $Session -Uri 'ssap://com.webos.service.tv.power/turnOnScreen' -Payload @{ standbyMode = 'active' } -TimeoutMs 2500
        return $true
    }
    catch {}
    return $false
}

function Test-InScheduleWindow {
    param([string]$StartHHmm, [string]$EndHHmm)
    try {
        $now = [DateTime]::Now.TimeOfDay
        $s = [TimeSpan]::Parse($StartHHmm)
        $e = [TimeSpan]::Parse($EndHHmm)
        if ($s -le $e) {
            return ($now -ge $s -and $now -le $e)
        }
        return ($now -ge $s -or $now -le $e)
    }
    catch {
        return $true
    }
}

. (Join-Path $scriptRoot 'LgSsap.ps1')
Initialize-LgTlsPolicy

$lastNudgeAt = @{}
$lastArpScanAt = @{}
$pendingServerCmds = @{}
$acksToSend = @{}
$cycleCount = 0

try {
    Write-BridgeLog "LgTvKeepAlive started (PID=$PID, Priority=BelowNormal)"
    while ($true) {
        if (-not (Test-Path $configPath)) {
            Write-BridgeLog "Missing $configPath; waiting 60s." 'WARN'
            if ($Once) { break }
            Start-Sleep -Seconds 60
            continue
        }

        $cfg = $null
        try {
            $cfg = (Get-Content -Raw -Path $configPath -Encoding UTF8) | ConvertFrom-Json
        }
        catch {
            Write-BridgeLog "Failed parsing config.json: $($_.Exception.Message)" 'ERROR'
            if ($Once) { break }
            Start-Sleep -Seconds 60
            continue
        }

        $pollSec = [Math]::Max(15, [int](Get-ObjProp $cfg 'poll_interval_sec' 30))
        $nudgeSec = [Math]::Max(45, [int](Get-ObjProp $cfg 'nudge_interval_sec' 180))
        $enablePointerNudge = [bool](Get-ObjProp $cfg 'enable_pointer_nudge' $false)
        $activeStart = [string](Get-ObjProp $cfg 'active_start' '09:45')
        $activeEnd = [string](Get-ObjProp $cfg 'active_end' '22:15')
        $autoTurnOn = [bool](Get-ObjProp $cfg 'auto_turn_on_screen' $true)
        $autoLaunchIfSaver = [bool](Get-ObjProp $cfg 'auto_launch_preferred_if_saver' $true)
        $apiBase = ([string](Get-ObjProp $cfg 'api_base' '')).TrimEnd('/')
        $bridgeToken = [string](Get-ObjProp $cfg 'bridge_token' '')
        $tvs = @(Get-ObjProp $cfg 'tvs' @())

        if ($tvs.Count -eq 0) {
            Write-BridgeLog 'No TVs configured in config.json; waiting 60s.' 'WARN'
            if ($Once) { break }
            Start-Sleep -Seconds 60
            continue
        }

        $inWindow = Test-InScheduleWindow -StartHHmm $activeStart -EndHHmm $activeEnd
        $nowUtc = [DateTime]::UtcNow
        $screenReports = New-Object System.Collections.Generic.List[object]
        $configDirty = $false

        foreach ($tv in $tvs) {
            $slug = [string](Get-ObjProp $tv 'slug' '')
            if (-not $slug) { continue }
            $ip = [string](Get-ObjProp $tv 'ip' '')
            $mac = [string](Get-ObjProp $tv 'mac' '')
            $port = [int](Get-ObjProp $tv 'ssap_port' 3001)
            $clientKey = [string](Get-ObjProp $tv 'client_key' '')
            $prefApp = [string](Get-ObjProp $tv 'preferred_app' 'de.benzac.msx')

            $cmdForSlug = $null
            if ($pendingServerCmds.ContainsKey($slug)) {
                $cmdForSlug = $pendingServerCmds[$slug]
                $pendingServerCmds.Remove($slug)
            }

            $reachable = $false
            $powerState = 'unreachable'
            $fgApp = ''
            $nudgeSent = $false
            $turnOnSent = $false
            $wolSent = $false
            $errText = ''
            $session = $null
            $cmdAction = ([string](Get-ObjProp $cmdForSlug 'action' '')).ToLowerInvariant()
            $cmdId = [string](Get-ObjProp $cmdForSlug 'cmd_id' '')

            try {
                if (-not $ip -and $mac) {
                    $ip = Resolve-TvIpByMac -MacAddress $mac -FallbackIp ''
                    if ($ip) { Set-ObjProp $tv 'ip' $ip; $configDirty = $true }
                }

                # Execute Wake-on-LAN first if requested or if turn_on_screen on sleeping TV
                if ($cmdAction -eq 'wake_on_lan' -and $mac) {
                    Send-WakeOnLan -MacAddress $mac
                    $wolSent = $true
                    Start-Sleep -Milliseconds 1500
                    if ($cmdId) { $acksToSend[$slug] = $cmdId }
                    Write-BridgeLog "${slug}: executed Wake-on-LAN ($mac)"
                }

                if ($ip) {
                    $tcpOk = (Test-TcpPortFast -Ip $ip -Port $port -TimeoutMs 1200) -or (Test-TcpPortFast -Ip $ip -Port $(if ($port -eq 3001) { 3000 } else { 3001 }) -TimeoutMs 1000)
                    if (-not $tcpOk -and $mac) {
                        $lastScan = if ($lastArpScanAt.ContainsKey($slug)) { $lastArpScanAt[$slug] } else { [DateTime]::MinValue }
                        if (($nowUtc - $lastScan).TotalSeconds -ge 300) {
                            $lastArpScanAt[$slug] = $nowUtc
                            $resolvedIp = Resolve-TvIpByMac -MacAddress $mac -FallbackIp $ip
                            if ($resolvedIp -and $resolvedIp -ne $ip) {
                                Write-BridgeLog "${slug}: IP updated via MAC ${mac}: ${ip} -> ${resolvedIp}"
                                $ip = $resolvedIp
                                Set-ObjProp $tv 'ip' $resolvedIp
                                $configDirty = $true
                            }
                        }
                    }
                }

                $shouldTouchSsap = $inWindow -or [bool]$cmdForSlug
                if ($ip -and $shouldTouchSsap) {
                    $session = Open-LgSsapSession -Ip $ip -PreferredPort $port -ClientKey $clientKey -ConnectTimeoutMs 2500 -PairingWaitSec 4
                    $reachable = $true
                    if ($session.Port -ne $port) {
                        Set-ObjProp $tv 'ssap_port' $session.Port
                        $configDirty = $true
                    }
                    if ($session.ClientKey -and $session.ClientKey -ne $clientKey) {
                        Set-ObjProp $tv 'client_key' $session.ClientKey
                        $configDirty = $true
                    }

                    $pResp = Invoke-LgSsapRequest -Session $session -Uri 'ssap://com.webos.service.tvpower/power/getPowerState' -TimeoutMs 2500
                    $powerState = [string](Get-ObjProp $pResp 'state' 'unknown')

                    try {
                        $aResp = Invoke-LgSsapRequest -Session $session -Uri 'ssap://com.webos.applicationManager/getForegroundAppInfo' -TimeoutMs 2500
                        $fgApp = [string](Get-ObjProp $aResp 'appId' '')
                    }
                    catch {}

                    # Handle explicit Back Office remote commands
                    if ($cmdAction) {
                        switch ($cmdAction) {
                            'turn_on_screen' {
                                $okOn = Try-LgTurnOnScreen -Session $session
                                if (-not $okOn) {
                                    # Fallback wake via app launch if turnOnScreen returns 401 on consumer firmware
                                    Invoke-LgAppLaunch -Session $session -AppId $prefApp
                                }
                                $turnOnSent = $true
                            }
                            'launch_msx' {
                                [void](Try-LgTurnOnScreen -Session $session)
                                Invoke-LgAppLaunch -Session $session -AppId 'de.benzac.msx'
                                $fgApp = 'de.benzac.msx'
                            }
                            'launch_browser' {
                                [void](Try-LgTurnOnScreen -Session $session)
                                Invoke-LgAppLaunch -Session $session -AppId 'com.webos.app.browser' -Params @{ target = "https://smr.onl/display/$slug" }
                                $fgApp = 'com.webos.app.browser'
                            }
                            'nudge_awake' {
                                Send-LgPointerNudge -Session $session -TimeoutMs 2500
                                $nudgeSent = $true
                            }
                            'poll_now' {
                                # powerState & fgApp already read above
                            }
                        }
                        if ($cmdId) { $acksToSend[$slug] = $cmdId }
                        Write-BridgeLog "${slug}: executed remote command '$cmdAction' (id=$cmdId)"
                    }

                    # Autonomous active-hours anti-sleep enforcement (never wakes screens during night hours)
                    if ($inWindow) {
                        $pwrLower = $powerState.ToLowerInvariant()
                        $isStandbyOrOff = ($pwrLower -ne 'active' -and $pwrLower -ne 'unknown' -and $pwrLower -ne '')
                        if ($autoTurnOn -and $isStandbyOrOff) {
                            if (Try-LgTurnOnScreen -Session $session) {
                                $turnOnSent = $true
                                Write-BridgeLog "${slug}: panel was '$powerState' -> sent turnOnScreen"
                                Start-Sleep -Milliseconds 350
                                try {
                                    $pAfter = Invoke-LgSsapRequest -Session $session -Uri 'ssap://com.webos.service.tvpower/power/getPowerState' -TimeoutMs 2000
                                    $powerState = [string](Get-ObjProp $pAfter 'state' $powerState)
                                }
                                catch {}
                            }
                        }

                        if ($autoLaunchIfSaver -and $fgApp -and ($fgApp -match 'screensaver|standby|adgallery')) {
                            try {
                                $p = if ($prefApp -eq 'com.webos.app.browser') { @{ target = "https://smr.onl/display/$slug" } } else { $null }
                                Invoke-LgAppLaunch -Session $session -AppId $prefApp -Params $p
                                Write-BridgeLog "${slug}: exited screensaver ($fgApp) -> launched $prefApp"
                                $fgApp = $prefApp
                            }
                            catch {
                                Write-BridgeLog "${slug}: auto launch $prefApp failed: $($_.Exception.Message)" 'WARN'
                            }
                        }

                        $lastNudge = if ($lastNudgeAt.ContainsKey($slug)) { $lastNudgeAt[$slug] } else { [DateTime]::MinValue }
                        if (($nowUtc - $lastNudge).TotalSeconds -ge $nudgeSec) {
                            $lastNudgeAt[$slug] = $nowUtc
                            if ($autoTurnOn -and -not $turnOnSent) {
                                if (Try-LgTurnOnScreen -Session $session) { $turnOnSent = $true }
                            }
                            if ($enablePointerNudge) {
                                try {
                                    Send-LgPointerNudge -Session $session -TimeoutMs 2500
                                    $nudgeSent = $true
                                }
                                catch {
                                    Write-BridgeLog "${slug}: pointer nudge failed: $($_.Exception.Message)" 'WARN'
                                }
                            }
                        }
                    }
                }
                elseif ($cmdAction -eq 'turn_on_screen' -and $mac) {
                    Send-WakeOnLan -MacAddress $mac
                    $wolSent = $true
                    if ($cmdId) { $acksToSend[$slug] = $cmdId }
                    Write-BridgeLog "${slug}: TV unreachable on LAN -> sent Wake-on-LAN ($mac)"
                }
                elseif (-not $inWindow) {
                    $powerState = 'outside_schedule'
                }
            }
            catch {
                $errText = $_.Exception.Message
                if ($errText.Length -gt 180) { $errText = $errText.Substring(0, 180) }
                if ($cmdAction -and $cmdId -and (-not $acksToSend.ContainsKey($slug))) {
                    # Do not keep broken commands stuck forever on unreachable TV; report error & ack
                    $acksToSend[$slug] = $cmdId
                }
            }
            finally {
                if ($null -ne $session -and $null -ne $session.Socket) {
                    Close-LgWebSocket -Socket $session.Socket
                }
            }

            $screenReports.Add(@{
                slug           = $slug
                ip             = $ip
                mac            = $mac
                ssap_port      = $port
                paired         = [bool]$clientKey
                reachable      = $reachable
                power_state    = $powerState
                foreground_app = $fgApp
                nudge_sent     = $nudgeSent
                turn_on_sent   = $turnOnSent
                wol_sent       = $wolSent
                in_schedule    = $inWindow
                last_error     = $errText
            })
        }

        if ($configDirty) {
            try {
                $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
                [System.IO.File]::WriteAllText($configPath, ($cfg | ConvertTo-Json -Depth 10), $utf8NoBom)
            }
            catch {}
        }

        $cycleCount += 1
        $fastNext = $false
        $syncStatus = 'no_token'
        if ($apiBase -and $bridgeToken) {
            try {
                $syncPayload = @{
                    host           = [string]$env:COMPUTERNAME
                    bridge_version = '1.0.0'
                    ts             = $nowUtc.ToString('o')
                    screens        = $screenReports.ToArray()
                    acks           = $acksToSend
                }
                $syncBody = $syncPayload | ConvertTo-Json -Depth 8 -Compress
                $syncResp = Invoke-BridgePostJson -Url "$apiBase/brasov-bridge/sync" -BridgeToken $bridgeToken -JsonBody $syncBody -TimeoutMs 6000
                $acksToSend = @{}
                $syncStatus = 'ok'
                $cmdsObj = Get-ObjProp $syncResp 'pending_commands' $null
                if ($null -ne $cmdsObj) {
                    foreach ($p in $cmdsObj.PSObject.Properties) {
                        if ($null -ne $p.Value) {
                            $pendingServerCmds[$p.Name] = $p.Value
                            $fastNext = $true
                        }
                    }
                }
            }
            catch {
                $syncStatus = 'err'
                $lineNo = if ($_.InvocationInfo) { $_.InvocationInfo.ScriptLineNumber } else { '?' }
                Write-BridgeLog "Back Office sync failed (line $lineNo): $($_.Exception.Message)" 'WARN'
            }
        }

        if ($Once -or ($cycleCount % 20 -eq 1)) {
            $parts = @($screenReports | ForEach-Object {
                "$($_.slug)=$($_.power_state)(app=$($_.foreground_app),nudge=$($_.nudge_sent),err=$($_.last_error))"
            })
            Write-BridgeLog "Cycle #$cycleCount [sync=$syncStatus]: $($parts -join ' | ')"
        }

        if ($Once) { break }
        Start-Sleep -Seconds $(if ($fastNext) { 2 } else { $pollSec })
    }
}
finally {
    try { $mutex.ReleaseMutex() } catch {}
    $mutex.Dispose()
}
