# One-time interactive discovery, SSAP pairing, and config builder for Brasov LG webOS TVs.
# Safe to run manually from PowerShell; does NOT install any scheduled task by itself.

param(
    [string]$ApiBase = 'https://tv-screen-emer.onrender.com/api',
    [string]$BridgeToken = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'LgSsap.ps1')
Initialize-LgTlsPolicy

function Write-Utf8NoBom {
    param([string]$Path, [string]$Text)
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($Path, $Text, $utf8)
}

$configPath = Join-Path $PSScriptRoot 'config.json'
$cfg = [ordered]@{
    api_base                        = $ApiBase.TrimEnd('/')
    bridge_token                    = $BridgeToken.Trim()
    poll_interval_sec               = 30
    nudge_interval_sec              = 180
    active_start                    = '09:45'
    active_end                      = '22:15'
    auto_turn_on_screen             = $true
    auto_launch_preferred_if_saver  = $true
    tvs                             = @()
}

$setupJsonPath = Join-Path $PSScriptRoot 'bridge-setup.json'
if (Test-Path $setupJsonPath) {
    try {
        $setupObj = (Get-Content -Raw -Path $setupJsonPath -Encoding UTF8) | ConvertFrom-Json
        if ($setupObj.api_base -and -not $PSBoundParameters.ContainsKey('ApiBase')) { $cfg.api_base = ([string]$setupObj.api_base).TrimEnd('/') }
        if ($setupObj.bridge_token -and -not $cfg.bridge_token) { $cfg.bridge_token = [string]$setupObj.bridge_token }
        Write-Host "Detectat bridge-setup.json (api_base + token preconfigurat)." -ForegroundColor Cyan
    }
    catch {}
}

if (Test-Path $configPath) {
    try {
        $existing = (Get-Content -Raw -Path $configPath -Encoding UTF8) | ConvertFrom-Json
        if ($existing.api_base -and -not $PSBoundParameters.ContainsKey('ApiBase')) { $cfg.api_base = [string]$existing.api_base }
        if ($existing.bridge_token -and -not $BridgeToken) { $cfg.bridge_token = [string]$existing.bridge_token }
        if ($existing.tvs) { $cfg.tvs = @($existing.tvs) }
        Write-Host "Incarcat config existent din $configPath ($($cfg.tvs.Count) TV-uri salvate)." -ForegroundColor Cyan
    }
    catch {
        Write-Warning "Nu am putut citi config.json existent: $($_.Exception.Message)"
    }
}

Write-Host ''
Write-Host '=== 1. Scanare retea locala pentru TV-uri LG webOS (SSDP + porturi 3001/3000) ===' -ForegroundColor Cyan
$lanIfs = Get-LocalLanIpv4Configs
foreach ($lif in $lanIfs) {
    Write-Host ("  Interfata LAN: {0} | IP PC: {1} | Subnet scanat: {2}.1-254" -f $lif.InterfaceName, $lif.Ip, $lif.Prefix24) -ForegroundColor Gray
}

$discovered = New-Object System.Collections.Generic.List[object]
@(Find-LgWebOsTvs -ScanTimeoutMs 650) | ForEach-Object {
    if ($null -ne $_) { [void]$discovered.Add($_) }
}
if ($discovered.Count -eq 0) {
    Write-Host 'Nu am detectat niciun TV cu port 3001/3000 deschis acum.' -ForegroundColor Yellow
    Write-Host 'Asigura-te ca TV-urile LG sunt PORNITE si LG Connect Apps este ON.' -ForegroundColor Yellow
}
else {
    Write-Host "Gasite $($discovered.Count) dispozitiv(e) pe porturile LG SSAP:" -ForegroundColor Green
    foreach ($d in $discovered) {
        Write-Host ("  -> IP: {0,-15} MAC: {1,-17} Porturi: {2} (SSDP={3})" -f $d.Ip, $(if ($d.Mac) { $d.Mac } else { 'necunoscut' }), $d.Ports, $d.Ssdp)
    }
}

$manualIp = Read-Host 'Daca lipseste un TV LG si ii stii IP-ul, scrie-l aici (sau apasa ENTER ca sa continui)'
if (-not [string]::IsNullOrWhiteSpace($manualIp)) {
    $ipClean = $manualIp.Trim()
    $portOk = $null
    foreach ($p in @(3001, 3000)) {
        if (Test-TcpPortFast -Ip $ipClean -Port $p -TimeoutMs 1200) {
            $portOk = $p; break
        }
    }
    $macMap = Get-MacMapFromArp
    $macManual = if ($macMap.ContainsKey($ipClean)) { $macMap[$ipClean] } else { '' }
    if ($null -ne $portOk) {
        $discovered.Add([PSCustomObject]@{
            Ip            = $ipClean
            Mac           = $macManual
            Ports         = "$portOk"
            PreferredPort = $portOk
            Ssdp          = $false
        })
        Write-Host "Adaugat manual $ipClean (port $portOk, MAC=$macManual)." -ForegroundColor Green
    }
    else {
        Write-Warning "Porturile 3001/3000 NU raspund pe $ipClean."
    }
}

$tvList = New-Object System.Collections.Generic.List[object]
foreach ($existingTv in $cfg.tvs) {
    $tvList.Add([ordered]@{
        slug          = [string]$existingTv.slug
        ip            = [string]$existingTv.ip
        mac           = [string]$existingTv.mac
        ssap_port     = [int]$existingTv.ssap_port
        client_key    = [string]$existingTv.client_key
        preferred_app = if ($existingTv.preferred_app) { [string]$existingTv.preferred_app } else { 'de.benzac.msx' }
    })
}

Write-Host ''
Write-Host '=== 2. Imperechere SSAP (o singura data per TV) ===' -ForegroundColor Cyan

foreach ($d in $discovered) {
    $existingMatch = $tvList | Where-Object { $_.ip -eq $d.Ip -or ($d.Mac -and $_.mac -eq $d.Mac) } | Select-Object -First 1
    $savedKey = if ($existingMatch) { [string]$existingMatch.client_key } else { '' }

    $promptAns = Read-Host "Conectez / imperechez TV-ul $($d.Ip) (MAC: $(if ($d.Mac) { $d.Mac } else { '?' }))? [Y/n]"
    if ($promptAns -match '^[nN]') { continue }

    Write-Host "  Trimit cerere de conexiune spre $($d.Ip):$($d.PreferredPort)..." -ForegroundColor Yellow
    if (-not $savedKey) {
        Write-Host '  >>> UITA-TE PE TV! Cand apare popup-ul pe ecran, apasa ALLOW / DA cu telecomanda (retrimit automat timp de ~5 minute pana apasa cineva) <<<' -ForegroundColor Magenta
    }

    $session = $null
    try {
        $maxAttempts = if ($savedKey) { 1 } else { 5 }
        for ($attempt = 1; $attempt -le $maxAttempts; $attempt++) {
            try {
                if ($attempt -gt 1) {
                    Write-Host "  [TV] Popup-ul LG dureaza ~60s si a expirat — retrimit popup-ul pe $($d.Ip) (incercarea $attempt/$maxAttempts)..." -ForegroundColor Yellow
                }
                $session = Open-LgSsapSession -Ip $d.Ip -PreferredPort $d.PreferredPort -ClientKey $savedKey -ConnectTimeoutMs 3000 -PairingWaitSec 65
                break
            }
            catch {
                if ($attempt -ge $maxAttempts -or $savedKey) {
                    throw
                }
                Start-Sleep -Seconds 2
            }
        }
        Write-Host "  [OK] Imperecheat pe $($session.Scheme)://$($session.Ip):$($session.Port)!" -ForegroundColor Green

        $pwrState = 'unknown'
        $fgApp = 'unknown'
        try {
            $pResp = Invoke-LgSsapRequest -Session $session -Uri 'ssap://com.webos.service.tvpower/power/getPowerState' -TimeoutMs 3000
            if ($pResp -and $pResp.state) { $pwrState = [string]$pResp.state }
        }
        catch {
            Write-Warning "  getPowerState error: $($_.Exception.Message)"
        }
        try {
            $aResp = Invoke-LgSsapRequest -Session $session -Uri 'ssap://com.webos.applicationManager/getForegroundAppInfo' -TimeoutMs 3000
            if ($aResp -and $aResp.appId) { $fgApp = [string]$aResp.appId }
        }
        catch {}

        Write-Host "  Stare panou LG: $pwrState | Aplicatie activa: $fgApp" -ForegroundColor Cyan

        try {
            $null = Invoke-LgSsapRequest -Session $session -Uri 'ssap://system.notifications/createToast' -Payload @{
                message = "Smarter Display Bridge conectat! IP: $($d.Ip)"
            } -TimeoutMs 2500
            Write-Host '  Am afisat pe ecranul TV mesajul: "Smarter Display Bridge conectat!" ca sa il identifici usor.' -ForegroundColor Gray
        }
        catch {}

        try {
            Send-LgPointerNudge -Session $session -TimeoutMs 3000
            Write-Host '  [OK] Test impuls pointer anti-sleep (getPointerInputSocket) REUSIT!' -ForegroundColor Green
        }
        catch {
            Write-Warning "  Test pointer anti-sleep esuat: $($_.Exception.Message)"
        }

        $defaultChoice = if ($existingMatch) { $existingMatch.slug } else { '' }
        $mapRaw = Read-Host "Care ecran din Brasov este acesta? Scrie 1 (smbv1), 2 (smbv2), 3 (smbv3) sau ENTER pt [$defaultChoice], S = sari"
        if ([string]::IsNullOrWhiteSpace($mapRaw)) { $mapRaw = $defaultChoice }
        if ($mapRaw -match '^[sS]') { continue }

        $slug = switch -Regex ($mapRaw.Trim().ToLowerInvariant()) {
            '^1$|^smbv1$' { 'smbv1' }
            '^2$|^smbv2$' { 'smbv2' }
            '^3$|^smbv3$' { 'smbv3' }
            default       { $mapRaw.Trim().ToLowerInvariant() }
        }
        if (-not $slug) { continue }

        $prefApp = Read-Host 'Ce aplicatie trebuie sa ramana deschisa pe acest TV? [1 = Media Station X (recomandat), 2 = Browser webOS] (ENTER = 1)'
        $appId = if ($prefApp.Trim() -eq '2') { 'com.webos.app.browser' } else { 'de.benzac.msx' }

        # Remove previous entries with same slug or IP so config stays clean
        for ($idx = $tvList.Count - 1; $idx -ge 0; $idx--) {
            if ($tvList[$idx].slug -eq $slug -or $tvList[$idx].ip -eq $d.Ip) {
                $tvList.RemoveAt($idx)
            }
        }
        $tvList.Add([ordered]@{
            slug          = $slug
            ip            = $session.Ip
            mac           = $d.Mac
            ssap_port     = [int]$session.Port
            client_key    = [string]$session.ClientKey
            preferred_app = $appId
        })
        Write-Host "  Salvat mapare: $slug -> $($session.Ip):$($session.Port) ($appId)" -ForegroundColor Green
    }
    catch {
        Write-Warning "  Eroare imperechere $($d.Ip): $($_.Exception.Message)"
    }
    finally {
        if ($null -ne $session -and $null -ne $session.Socket) {
            Close-LgWebSocket -Socket $session.Socket
        }
    }
}

Write-Host ''
if (-not $cfg.bridge_token) {
    $tokIn = Read-Host 'Introdu Bridge Token din Back Office (/api/brasov-bridge/setup) sau apasa ENTER ca sa il pui mai tarziu in config.json'
    if (-not [string]::IsNullOrWhiteSpace($tokIn)) {
        $cfg.bridge_token = $tokIn.Trim()
    }
}

$cfg.tvs = @($tvList | Sort-Object { $_.slug })
$jsonOut = $cfg | ConvertTo-Json -Depth 10
Write-Utf8NoBom -Path $configPath -Text $jsonOut
Write-Host ''
Write-Host "Configuratia a fost salvata in: $configPath" -ForegroundColor Green

if ($cfg.bridge_token -and $cfg.tvs.Count -gt 0) {
    Write-Host 'Testez sincronizarea cu Back Office...' -ForegroundColor Cyan
    try {
        $payload = @{
            host           = $env:COMPUTERNAME
            bridge_version = '1.0.0'
            ts             = ([DateTime]::UtcNow.ToString('o'))
            screens        = @($cfg.tvs | ForEach-Object {
                @{
                    slug           = $_.slug
                    ip             = $_.ip
                    mac            = $_.mac
                    ssap_port      = $_.ssap_port
                    paired         = ([bool]$_.client_key)
                    reachable      = $true
                    power_state    = 'Paired'
                    foreground_app = $_.preferred_app
                }
            })
            acks           = @{}
        } | ConvertTo-Json -Depth 8 -Compress
        $headers = @{ 'X-Bridge-Token' = $cfg.bridge_token }
        $syncRes = Invoke-RestMethod -Method Post -Uri "$($cfg.api_base)/brasov-bridge/sync" -Headers $headers -ContentType 'application/json' -Body $payload -TimeoutSec 8
        Write-Host "[OK] Sincronizare cu server reusita! ($($syncRes | ConvertTo-Json -Compress))" -ForegroundColor Green
    }
    catch {
        Write-Warning "Sincronizarea test cu serverul a esuat: $($_.Exception.Message)"
    }
}

Write-Host ''
Write-Host 'Pasul urmator: cand esti gata sa ruleze automat in fundal, ruleaza install-task.ps1' -ForegroundColor Cyan
