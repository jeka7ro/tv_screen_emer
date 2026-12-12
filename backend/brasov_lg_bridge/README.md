# LG TV Kiosk LAN Bridge (`C:\LgTvKeepAlive\`) — Brașov (`smbv1`, `smbv2`, `smbv3`)

Serviciu complet izolat pentru PC-ul Kiosk Windows 11 (`DESKTOP-FT5PA0E`), care menține cele 3 TV-uri LG webOS `50UP75003LF` treze și vizibile pe rețeaua locală, fără nicio atingere asupra Kioskului sau POS Bridge.

## Garanții de siguranță pentru Kiosk & POS
- **Zero `node.exe`:** rulează exclusiv în `powershell.exe` nativ (.NET 4.8) — nu interferează niciodată cu `watchdog.vbs` sau `taskkill /IM node.exe` din POS Bridge.
- **Zero ferestre peste Chrome Kiosk:** pornit prin `wscript.exe` (`run-hidden.vbs`, fereastră `0`), fără console flash.
- **Zero porturi deschise:** face doar conexiuni outbound (`wss://3001` / `ws://3000` + `UDP 9` în LAN, `HTTPS 443` spre backend).
- **Prioritate `BelowNormal` + folder neutru:** `C:\LgTvKeepAlive\`, pornire întârziată `60s` prin Windows Task Scheduler (`LgTvKeepAlive`), fără modificarea folderului `Startup`.

## Instalare pas cu pas (o singură dată)

1. Din Back Office -> **Telecomandă Live** pe oricare ecran din Brașov (`smbv1`, `smbv2`, `smbv3`), apasă **Descarcă Kit Kiosk (.zip)** și extrage tot conținutul în `C:\LgTvKeepAlive\` pe PC-ul Kiosk (`DESKTOP-FT5PA0E`). *(Conține deja `bridge-setup.json` cu URL-ul și token-ul preconfigurate.)*
2. Asigură-te că **cele 3 TV-uri LG sunt PORNITE** și **LG Connect Apps = ON** în Setări TV.
3. Deschide PowerShell în `C:\LgTvKeepAlive\` și rulează testul de descoperire + împerechere (o singură dată per TV):
   ```powershell
   powershell -ExecutionPolicy Bypass -File C:\LgTvKeepAlive\discover-and-pair.ps1
   ```
   - Scriptul scanează rețeaua, afișează TV-urile găsite și cere confirmare pe fiecare TV (**apăsați ALLOW / DA cu telecomanda** când apare pe ecran).
   - Afișează un mesaj scurt chiar pe TV ca să identifici imediat care e `smbv1`, `smbv2`, `smbv3`.
   - Când cere **Bridge Token**, introdu token-ul din Back Office (`GET /api/brasov-bridge/setup`).
4. Verifică `C:\LgTvKeepAlive\config.json` că are cele 3 TV-uri (`smbv1`, `smbv2`, `smbv3`), apoi instalează task-ul de fundal:
   ```powershell
   powershell -ExecutionPolicy Bypass -File C:\LgTvKeepAlive\install-task.ps1
   ```

## Dezinstalare instantă (100% reversibil)
```powershell
powershell -ExecutionPolicy Bypass -File C:\LgTvKeepAlive\uninstall-task.ps1
```
Și opțional ștergi folderul `C:\LgTvKeepAlive\`. Kioskul rămâne 100% neatins.
