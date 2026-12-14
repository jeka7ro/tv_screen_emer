# Shared LG webOS SSAP (ports 3001 wss / 3000 ws), Wake-on-LAN, and LAN discovery module
# Target runtime: Windows PowerShell 5.1 (.NET Framework 4.8) — ZERO external dependencies, ZERO node.exe.

Set-StrictMode -Version Latest

$script:CertCallbackRegistered = $false

function Initialize-LgTlsPolicy {
    if ($script:CertCallbackRegistered) { return }
    try {
        [System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12 -bor 12288
    }
    catch {
        [System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12
    }
    if (-not ('LgLanTlsPolicy' -as [type])) {
        Add-Type -TypeDefinition @'
using System;
using System.Net;
using System.Net.Security;
using System.Security.Cryptography.X509Certificates;

public static class LgLanTlsPolicy {
    public static bool AllowPrivateSelfSigned = false;
    public static bool Validate(object sender, X509Certificate certificate, X509Chain chain, SslPolicyErrors sslPolicyErrors) {
        if (sslPolicyErrors == SslPolicyErrors.None) return true;
        if (!AllowPrivateSelfSigned) return false;
        string host = null;
        try {
            var req = sender as HttpWebRequest;
            if (req != null && req.Address != null) host = req.Address.Host;
        } catch {}
        if (!string.IsNullOrEmpty(host) &&
            (host.StartsWith("192.168.") || host.StartsWith("10.") || host.StartsWith("172."))) {
            return true;
        }
        return AllowPrivateSelfSigned;
    }
    public static RemoteCertificateValidationCallback GetDelegate() {
        return new RemoteCertificateValidationCallback(Validate);
    }
}
'@
    }
    [System.Net.ServicePointManager]::ServerCertificateValidationCallback = [LgLanTlsPolicy]::GetDelegate()
    $script:CertCallbackRegistered = $true
}

function Test-PrivateIpv4 {
    param([string]$Ip)
    if ([string]::IsNullOrWhiteSpace($Ip)) { return $false }
    return ($Ip -match '^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)')
}

function Get-LocalLanIpv4Configs {
    $configs = New-Object System.Collections.Generic.List[object]
    try {
        $nics = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()
        foreach ($nic in $nics) {
            if ($nic.OperationalStatus -ne [System.Net.NetworkInformation.OperationalStatus]::Up) { continue }
            if ($nic.NetworkInterfaceType -eq [System.Net.NetworkInformation.NetworkInterfaceType]::Loopback) { continue }
            $desc = ($nic.Description + ' ' + $nic.Name).ToLowerInvariant()
            if ($desc -match 'hyper-v|vmware|virtualbox|vbox|vethernet|wsl|loopback|tailscale|wireguard|openvpn|tun|tap|bluetooth') { continue }
            $ipProps = $nic.GetIPProperties()
            foreach ($uni in $ipProps.UnicastAddresses) {
                if ($uni.Address.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork) { continue }
                $ipStr = $uni.Address.IPAddressToString
                if (-not (Test-PrivateIpv4 $ipStr)) { continue }
                if ($null -eq $uni.IPv4Mask -or $uni.IPv4Mask.IPAddressToString -eq '0.0.0.0') { continue }
                $bytes = $uni.Address.GetAddressBytes()
                $maskBytes = $uni.IPv4Mask.GetAddressBytes()
                $bcastBytes = New-Object byte[] 4
                for ($i = 0; $i -lt 4; $i++) {
                    $bcastBytes[$i] = ($bytes[$i] -band $maskBytes[$i]) -bor (255 -bxor $maskBytes[$i])
                }
                $bcastIp = ([System.Net.IPAddress]::new($bcastBytes)).IPAddressToString
                $prefix = "$($bytes[0]).$($bytes[1]).$($bytes[2])"
                $configs.Add([PSCustomObject]@{
                    InterfaceName = $nic.Name
                    Ip            = $ipStr
                    Prefix24      = $prefix
                    Broadcast     = $bcastIp
                })
            }
        }
    }
    catch {}
    return $configs
}

function Test-TcpPortFast {
    param(
        [string]$Ip,
        [int]$Port,
        [int]$TimeoutMs = 450
    )
    $tcp = $null
    try {
        $tcp = New-Object System.Net.Sockets.TcpClient
        $iar = $tcp.BeginConnect($Ip, $Port, $null, $null)
        if ($iar.AsyncWaitHandle.WaitOne($TimeoutMs, $false)) {
            $tcp.EndConnect($iar)
            return $true
        }
        return $false
    }
    catch {
        return $false
    }
    finally {
        if ($null -ne $tcp) {
            try { $tcp.Close() } catch {}
        }
    }
}

function Get-MacMapFromArp {
    $map = @{}
    try {
        if (Get-Command Get-NetNeighbor -ErrorAction SilentlyContinue) {
            $rows = Get-NetNeighbor -AddressFamily IPv4 -ErrorAction SilentlyContinue
            foreach ($row in $rows) {
                $ip = [string]$row.IPAddress
                $mac = ([string]$row.LinkLayerAddress).Replace('-', ':').ToUpperInvariant()
                if ($ip -and $mac -match '^([0-9A-F]{2}:){5}[0-9A-F]{2}$' -and $mac -ne '00:00:00:00:00:00' -and $mac -ne 'FF:FF:FF:FF:FF:FF') {
                    $map[$ip] = $mac
                }
            }
        }
    }
    catch {}

    try {
        $arpLines = & arp -a 2>$null
        foreach ($line in $arpLines) {
            if ($line -match '^\s*(\d+\.\d+\.\d+\.\d+)\s+([0-9a-fA-F]{2}(?:-[0-9a-fA-F]{2}){5})\s+') {
                $ip = $Matches[1]
                $mac = $Matches[2].Replace('-', ':').ToUpperInvariant()
                if (-not $map.ContainsKey($ip) -and $mac -ne 'FF:FF:FF:FF:FF:FF') {
                    $map[$ip] = $mac
                }
            }
        }
    }
    catch {}
    return $map
}

function Resolve-TvIpByMac {
    param(
        [string]$MacAddress,
        [string]$FallbackIp = ''
    )
    $normTarget = ([string]$MacAddress).Trim().Replace('-', ':').ToUpperInvariant()
    if (-not $normTarget) { return $FallbackIp }

    $macMap = Get-MacMapFromArp
    foreach ($kv in $macMap.GetEnumerator()) {
        if ($kv.Value -eq $normTarget) {
            return $kv.Key
        }
    }

    # Refresh ARP table briefly by triggering quick non-blocking probes on active /24s
    $configs = Get-LocalLanIpv4Configs
    foreach ($cfg in $configs) {
        $sockets = New-Object System.Collections.Generic.List[object]
        for ($i = 1; $i -le 254; $i++) {
            $candidate = "$($cfg.Prefix24).$i"
            if ($candidate -eq $cfg.Ip) { continue }
            $c = New-Object System.Net.Sockets.TcpClient
            try {
                $iar = $c.BeginConnect($candidate, 3001, $null, $null)
                $sockets.Add([PSCustomObject]@{ Client = $c; Iar = $iar; Ip = $candidate })
            }
            catch {
                try { $c.Close() } catch {}
            }
        }
        $deadline = [DateTime]::UtcNow.AddMilliseconds(550)
        while ([DateTime]::UtcNow -lt $deadline) {
            Start-Sleep -Milliseconds 30
        }
        foreach ($s in $sockets) {
            try { $s.Client.Close() } catch {}
        }
    }

    $macMapAfter = Get-MacMapFromArp
    foreach ($kv in $macMapAfter.GetEnumerator()) {
        if ($kv.Value -eq $normTarget) {
            return $kv.Key
        }
    }
    return $FallbackIp
}

function Find-LgWebOsTvs {
    param(
        [int]$ScanTimeoutMs = 600
    )
    $found = @{} # ip -> hashtable

    # 1. SSDP multicast discovery for LG webOS
    $udp = $null
    try {
        $udp = New-Object System.Net.Sockets.UdpClient
        $udp.Client.ReceiveTimeout = 1200
        $mcastEp = New-Object System.Net.IPEndPoint ([System.Net.IPAddress]::Parse('239.255.255.250'), 1900)
        $targets = @('urn:lge-com:service:webos-second-screen:1', 'ssdp:all')
        foreach ($st in $targets) {
            $msg = "M-SEARCH * HTTP/1.1`r`nHOST: 239.255.255.250:1900`r`nMAN: `"ssdp:discover`"`r`nMX: 2`r`nST: $st`r`n`r`n"
            $bytes = [System.Text.Encoding]::ASCII.GetBytes($msg)
            [void]$udp.Send($bytes, $bytes.Length, $mcastEp)
        }
        $stopAt = [DateTime]::UtcNow.AddMilliseconds(2200)
        while ([DateTime]::UtcNow -lt $stopAt) {
            try {
                $remoteEp = New-Object System.Net.IPEndPoint ([System.Net.IPAddress]::Any, 0)
                $respBytes = $udp.Receive([ref]$remoteEp)
                $respText = [System.Text.Encoding]::UTF8.GetString($respBytes)
                if ($respText -match 'lge-com|webOS|LG Electronics') {
                    $ip = $remoteEp.Address.IPAddressToString
                    if ((Test-PrivateIpv4 $ip) -and (-not $found.ContainsKey($ip))) {
                        $found[$ip] = @{ ip = $ip; ssdp = $true; ports = @() }
                    }
                }
            }
            catch {
                break
            }
        }
    }
    catch {}
    finally {
        if ($null -ne $udp) { try { $udp.Close() } catch {} }
    }

    # 2. Parallel async TCP probe on active LAN /24 subnets for SSAP ports 3001 & 3000
    $configs = Get-LocalLanIpv4Configs
    foreach ($cfg in $configs) {
        foreach ($port in @(3001, 3000)) {
            $batch = New-Object System.Collections.Generic.List[object]
            for ($hostId = 1; $hostId -le 254; $hostId++) {
                $ip = "$($cfg.Prefix24).$hostId"
                if ($ip -eq $cfg.Ip) { continue }
                $tcp = New-Object System.Net.Sockets.TcpClient
                try {
                    $iar = $tcp.BeginConnect($ip, $port, $null, $null)
                    $batch.Add([PSCustomObject]@{ Tcp = $tcp; Iar = $iar; Ip = $ip; Port = $port })
                }
                catch {
                    try { $tcp.Close() } catch {}
                }
            }
            Start-Sleep -Milliseconds $ScanTimeoutMs
            foreach ($item in $batch) {
                $ok = $false
                try {
                    if ($item.Iar.IsCompleted) {
                        $item.Tcp.EndConnect($item.Iar)
                        $ok = $item.Tcp.Connected
                    }
                }
                catch {
                    $ok = $false
                }
                finally {
                    try { $item.Tcp.Close() } catch {}
                }
                if ($ok) {
                    if (-not $found.ContainsKey($item.Ip)) {
                        $found[$item.Ip] = @{ ip = $item.Ip; ssdp = $false; ports = @() }
                    }
                    if ($found[$item.Ip].ports -notcontains $item.Port) {
                        $found[$item.Ip].ports += $item.Port
                    }
                }
            }
        }
    }

    # Verify ports on SSDP-only hits too
    foreach ($ip in @($found.Keys)) {
        if ($found[$ip].ports.Count -eq 0) {
            foreach ($p in @(3001, 3000)) {
                if (Test-TcpPortFast -Ip $ip -Port $p -TimeoutMs 500) {
                    $found[$ip].ports += $p
                }
            }
        }
    }

    $macMap = Get-MacMapFromArp
    $results = New-Object System.Collections.Generic.List[object]
    foreach ($ip in ($found.Keys | Sort-Object)) {
        $entry = $found[$ip]
        if ($entry.ports.Count -eq 0) { continue }
        $preferredPort = if ($entry.ports -contains 3000) { 3000 } else { $entry.ports[0] }
        $mac = if ($macMap.ContainsKey($ip)) { $macMap[$ip] } else { '' }
        $results.Add([PSCustomObject]@{
            Ip            = $ip
            Mac           = $mac
            Ports         = ($entry.ports -join ',')
            PreferredPort = [int]$preferredPort
            Ssdp          = [bool]$entry.ssdp
        })
    }
    return $results
}

function Send-WakeOnLan {
    param(
        [Parameter(Mandatory = $true)][string]$MacAddress,
        [string]$SubnetBroadcast = ''
    )
    $hex = ([string]$MacAddress) -replace '[^0-9A-Fa-f]', ''
    if ($hex.Length -ne 12) {
        throw "Invalid MAC address: $MacAddress"
    }
    $macBytes = New-Object byte[] 6
    for ($i = 0; $i -lt 6; $i++) {
        $macBytes[$i] = [Convert]::ToByte($hex.Substring($i * 2, 2), 16)
    }

    $packet = New-Object byte[] 102
    for ($i = 0; $i -lt 6; $i++) { $packet[$i] = 0xFF }
    for ($rep = 1; $rep -le 16; $rep++) {
        [Array]::Copy($macBytes, 0, $packet, $rep * 6, 6)
    }

    $targets = New-Object System.Collections.Generic.HashSet[string]
    [void]$targets.Add('255.255.255.255')
    if ($SubnetBroadcast) { [void]$targets.Add($SubnetBroadcast) }
    foreach ($cfg in (Get-LocalLanIpv4Configs)) {
        if ($cfg.Broadcast) { [void]$targets.Add($cfg.Broadcast) }
    }

    $udp = New-Object System.Net.Sockets.UdpClient
    try {
        $udp.EnableBroadcast = $true
        foreach ($bcast in $targets) {
            try {
                $ep = New-Object System.Net.IPEndPoint ([System.Net.IPAddress]::Parse($bcast), 9)
                [void]$udp.Send($packet, $packet.Length, $ep)
            }
            catch {}
        }
    }
    finally {
        $udp.Close()
    }
}

function Connect-LgWebSocket {
    param(
        [Parameter(Mandatory = $true)][string]$Uri,
        [int]$TimeoutMs = 3000
    )
    Initialize-LgTlsPolicy
    $parsedUri = [Uri]$Uri
    [LgLanTlsPolicy]::AllowPrivateSelfSigned = (Test-PrivateIpv4 $parsedUri.Host)
    $ws = New-Object System.Net.WebSockets.ClientWebSocket
    $cts = New-Object System.Threading.CancellationTokenSource($TimeoutMs)
    try {
        $null = $ws.ConnectAsync($parsedUri, $cts.Token).GetAwaiter().GetResult()
        if ($ws.State -ne [System.Net.WebSockets.WebSocketState]::Open) {
            throw "WebSocket state after connect: $($ws.State)"
        }
        return ,$ws
    }
    catch {
        try { $ws.Dispose() } catch {}
        throw
    }
    finally {
        [LgLanTlsPolicy]::AllowPrivateSelfSigned = $false
        $cts.Dispose()
    }
}

function Send-LgWsText {
    param(
        [Parameter(Mandatory = $true)][System.Net.WebSockets.ClientWebSocket]$Socket,
        [Parameter(Mandatory = $true)][string]$Text,
        [int]$TimeoutMs = 3000
    )
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($Text)
    $seg = New-Object 'System.ArraySegment[byte]' (,$bytes)
    $cts = New-Object System.Threading.CancellationTokenSource($TimeoutMs)
    try {
        $null = $Socket.SendAsync($seg, [System.Net.WebSockets.WebSocketMessageType]::Text, $true, $cts.Token).GetAwaiter().GetResult()
    }
    finally {
        $cts.Dispose()
    }
}

function Receive-LgWsText {
    param(
        [Parameter(Mandatory = $true)][System.Net.WebSockets.ClientWebSocket]$Socket,
        [int]$TimeoutMs = 3500
    )
    $buf = New-Object byte[] 8192
    $seg = New-Object 'System.ArraySegment[byte]' (,$buf)
    $ms = New-Object System.IO.MemoryStream
    $cts = New-Object System.Threading.CancellationTokenSource($TimeoutMs)
    try {
        do {
            $res = $Socket.ReceiveAsync($seg, $cts.Token).GetAwaiter().GetResult()
            if ($res.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close) {
                return $null
            }
            if ($res.Count -gt 0) {
                $ms.Write($buf, 0, $res.Count)
            }
        } while (-not $res.EndOfMessage)
        return [System.Text.Encoding]::UTF8.GetString($ms.ToArray())
    }
    finally {
        $ms.Dispose()
        $cts.Dispose()
    }
}

function Close-LgWebSocket {
    param([System.Net.WebSockets.ClientWebSocket]$Socket)
    if ($null -eq $Socket) { return }
    try {
        if ($Socket.State -eq [System.Net.WebSockets.WebSocketState]::Open) {
            $cts = New-Object System.Threading.CancellationTokenSource(800)
            try {
                $null = $Socket.CloseAsync([System.Net.WebSockets.WebSocketCloseStatus]::NormalClosure, '', $cts.Token).GetAwaiter().GetResult()
            }
            catch {}
            finally {
                $cts.Dispose()
            }
        }
    }
    catch {}
    try { $Socket.Dispose() } catch {}
}

function Get-LgSsapManifest {
    return @{
        manifestVersion = 1
        appVersion      = '1.0'
        signed          = @{
            created               = '20261212'
            appId                 = 'com.smr.lgtvkeepalive'
            vendorId              = 'com.smr'
            localizedAppNames     = @{
                ''      = 'LG TV Display Bridge'
                'ro-RO' = 'LG TV Display Bridge'
                'en-US' = 'LG TV Display Bridge'
            }
            localizedVendorNames  = @{
                '' = 'SMR Display Tools'
            }
            permissions           = @(
                'LAUNCH',
                'LAUNCH_WEBAPP',
                'APP_TO_APP',
                'TEST_SECURE',
                'WRITE_SETTINGS',
                'WRITE_NOTIFICATION_ALERT',
                'CONTROL_AUDIO',
                'CONTROL_DISPLAY',
                'CONTROL_INPUT_TEXT',
                'CONTROL_INPUT_MEDIA_PLAYBACK',
                'CONTROL_POWER',
                'CONTROL_MOUSE_AND_KEYBOARD',
                'READ_RUNNING_APPS',
                'READ_POWER_STATE',
                'WRITE_NOTIFICATION_TOAST'
            )
            serial                = '2026121201'
        }
        permissions     = @(
            'LAUNCH',
            'LAUNCH_WEBAPP',
            'APP_TO_APP',
            'TEST_SECURE',
            'WRITE_SETTINGS',
            'WRITE_NOTIFICATION_ALERT',
            'CONTROL_AUDIO',
            'CONTROL_DISPLAY',
            'CONTROL_INPUT_TEXT',
            'CONTROL_INPUT_MEDIA_PLAYBACK',
            'CONTROL_POWER',
            'CONTROL_MOUSE_AND_KEYBOARD',
            'READ_RUNNING_APPS',
            'READ_POWER_STATE',
            'WRITE_NOTIFICATION_TOAST'
        )
    }
}

function Open-LgSsapSession {
    param(
        [Parameter(Mandatory = $true)][string]$Ip,
        [int]$PreferredPort = 3001,
        [string]$ClientKey = '',
        [int]$ConnectTimeoutMs = 2500,
        [int]$PairingWaitSec = 5
    )

    $portsToTry = if ($PreferredPort -eq 3000) { @(3000, 3001) } else { @(3001, 3000) }
    $lastErr = $null

    foreach ($port in $portsToTry) {
        $scheme = if ($port -eq 3001) { 'wss' } else { 'ws' }
        $uri = "${scheme}://${Ip}:${port}/"
        $ws = $null
        $promptShown = $false
        try {
            $ws = Connect-LgWebSocket -Uri $uri -TimeoutMs $ConnectTimeoutMs

            $regPayload = @{
                pairingType = 'PROMPT'
                forcePairing = $false
                manifest    = (Get-LgSsapManifest)
            }
            if (-not [string]::IsNullOrWhiteSpace($ClientKey)) {
                $regPayload['client-key'] = $ClientKey
            }

            $regMsg = @{
                id      = 'reg_1'
                type    = 'register'
                payload = $regPayload
            } | ConvertTo-Json -Depth 10 -Compress

            Send-LgWsText -Socket $ws -Text $regMsg -TimeoutMs 2500

            $deadline = [DateTime]::UtcNow.AddSeconds($PairingWaitSec)
            $promptShown = $false
            while ([DateTime]::UtcNow -lt $deadline) {
                $remMs = [Math]::Max(500, [int]($deadline - [DateTime]::UtcNow).TotalMilliseconds)
                $raw = Receive-LgWsText -Socket $ws -TimeoutMs $remMs
                if (-not $raw) {
                    throw "TV closed WebSocket during pairing"
                }
                $resp = $raw | ConvertFrom-Json
                if ($resp.type -eq 'registered') {
                    $newKey = ''
                    if ($null -ne $resp.payload -and $resp.payload.PSObject.Properties['client-key']) {
                        $newKey = [string]$resp.payload.'client-key'
                    }
                    return [PSCustomObject]@{
                        Socket      = $ws
                        Ip          = $Ip
                        Port        = $port
                        Scheme      = $scheme
                        ClientKey   = if ($newKey) { $newKey } else { $ClientKey }
                        PromptShown = $promptShown
                        Seq         = 10
                    }
                }
                elseif ($resp.type -eq 'response' -and $null -ne $resp.payload -and $resp.payload.PSObject.Properties['pairingType'] -and $resp.payload.pairingType -eq 'PROMPT') {
                    $promptShown = $true
                    Write-Host "  [TV] Popup-ul ALLOW/DA a aparut pe ecranul $Ip! Astept telecomanda..." -ForegroundColor Yellow
                    continue
                }
                elseif ($resp.type -eq 'error') {
                    $errTxt = if ($resp.PSObject.Properties['error']) { [string]$resp.error } else { $raw }
                    throw "LG SSAP register error: $errTxt"
                }
            }
            throw "Timed out waiting for LG pairing approval on ${Ip}:${port}"
        }
        catch {
            $lastErr = $_
            Close-LgWebSocket -Socket $ws
            if ($promptShown) {
                throw "Popup-ul a aparut pe TV ($($Ip):$($port)), dar nu a fost confirmat pe telecomanda in timp util."
            }
        }
    }

    throw "Cannot connect LG SSAP to ${Ip}: $($lastErr.Exception.Message)"
}

function Invoke-LgSsapRequest {
    param(
        [Parameter(Mandatory = $true)]$Session,
        [Parameter(Mandatory = $true)][string]$Uri,
        [hashtable]$Payload = $null,
        [int]$TimeoutMs = 3000
    )
    $Session.Seq += 1
    $reqId = "req_$($Session.Seq)"
    $msgObj = @{
        id   = $reqId
        type = 'request'
        uri  = $Uri
    }
    if ($null -ne $Payload) {
        $msgObj['payload'] = $Payload
    }
    $json = $msgObj | ConvertTo-Json -Depth 10 -Compress
    Send-LgWsText -Socket $Session.Socket -Text $json -TimeoutMs $TimeoutMs

    $deadline = [DateTime]::UtcNow.AddMilliseconds($TimeoutMs)
    while ([DateTime]::UtcNow -lt $deadline) {
        $remMs = [Math]::Max(300, [int]($deadline - [DateTime]::UtcNow).TotalMilliseconds)
        $raw = Receive-LgWsText -Socket $Session.Socket -TimeoutMs $remMs
        if (-not $raw) {
            throw "WebSocket closed while waiting for $Uri"
        }
        $resp = $raw | ConvertFrom-Json
        if ($resp.PSObject.Properties['id'] -and $resp.id -ne $reqId) {
            continue
        }
        if ($resp.type -eq 'error') {
            $errMsg = if ($resp.PSObject.Properties['error']) { [string]$resp.error } else { $raw }
            throw "SSAP $Uri error: $errMsg"
        }
        return $resp.payload
    }
    throw "Timed out waiting for SSAP response $Uri"
}

function Send-LgPointerNudge {
    param(
        [Parameter(Mandatory = $true)]$Session,
        [int]$TimeoutMs = 3000
    )
    $res = Invoke-LgSsapRequest -Session $Session -Uri 'ssap://com.webos.service.networkinput/getPointerInputSocket' -TimeoutMs $TimeoutMs
    if (-not $res -or -not $res.socketPath) {
        throw 'getPointerInputSocket did not return socketPath'
    }
    $ptrWs = $null
    try {
        $ptrWs = Connect-LgWebSocket -Uri ([string]$res.socketPath) -TimeoutMs $TimeoutMs
        Send-LgWsText -Socket $ptrWs -Text "type:move`ndx:1`ndy:0`ndown:0`n`n" -TimeoutMs 1500
        Start-Sleep -Milliseconds 180
        Send-LgWsText -Socket $ptrWs -Text "type:move`ndx:-1`ndy:0`ndown:0`n`n" -TimeoutMs 1500
    }
    finally {
        Close-LgWebSocket -Socket $ptrWs
    }
}
