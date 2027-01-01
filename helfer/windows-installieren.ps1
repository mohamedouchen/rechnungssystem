# Richtet azm-rechnung:// fuer den angemeldeten Benutzer ein (ohne Admin-Rechte).
# Legt PDF-Dateien aus den angegebenen Rechnungsordnern in die Zwischenablage.
# Entfernen: HKCU:\Software\Classes\azm-rechnung und %LOCALAPPDATA%\RechnungKopieren loeschen.
# Standard: alle Ordner "2026 Rechnungen", "2027 Rechnungen" usw. auf dem Desktop.
param([string[]]$Ordner = @(Join-Path ([Environment]::GetFolderPath('Desktop')) '20?? Rechnungen'))
$ErrorActionPreference = 'Stop'
foreach ($o in $Ordner) { if (-not (Test-Path -Path $o -PathType Container)) { throw "Ordner fehlt: $o" } }
$ziel = Join-Path $env:LOCALAPPDATA 'RechnungKopieren'
New-Item -ItemType Directory -Force $ziel | Out-Null
[IO.File]::WriteAllLines((Join-Path $ziel 'ordner.txt'), [string[]]$Ordner, (New-Object Text.UTF8Encoding $false))
$skript = @'
param([string]$Adresse)
Add-Type -AssemblyName System.Windows.Forms
try {
  $ordner = [IO.File]::ReadAllLines((Join-Path $PSScriptRoot 'ordner.txt'))
  $liste = New-Object System.Collections.Specialized.StringCollection
  foreach ($p in ([Uri]$Adresse).Query.TrimStart('?').Split('&')) {
    if (-not $p.StartsWith('f=')) { continue }
    $n = [Uri]::UnescapeDataString($p.Substring(2))
    if ($n -match '[\\/:*?"<>|]' -or $n -notmatch '\.pdf$') { throw "Kein gueltiger Dateiname: $n" }
    $f = Get-Item -Path $ordner -ErrorAction SilentlyContinue | Get-ChildItem -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq $n } | Select-Object -First 1
    if (-not $f) { throw "Diese PDF liegt nicht im Rechnungsordner auf diesem PC:`n$n`n`nBitte die Rechnung zuerst speichern." }
    [void]$liste.Add($f.FullName)
  }
  if ($liste.Count -eq 0) { throw 'Keine Rechnung angegeben.' }
  [Windows.Forms.Clipboard]::SetFileDropList($liste)
} catch { [void][Windows.Forms.MessageBox]::Show($_.Exception.Message, 'Rechnung kopieren') }
'@
$datei = Join-Path $ziel 'kopieren.ps1'
[IO.File]::WriteAllText($datei, $skript, (New-Object Text.UTF8Encoding $true))
$k = 'HKCU:\Software\Classes\azm-rechnung'
New-Item -Force "$k\shell\open\command" | Out-Null
Set-ItemProperty $k '(default)' 'URL:Rechnung kopieren'
Set-ItemProperty $k 'URL Protocol' ''
Set-ItemProperty "$k\shell\open\command" '(default)' "powershell.exe -NoProfile -STA -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$datei`" `"%1`""
Write-Output "Installiert: $datei"
# Funktion in der Rechnungs-App auf diesem PC einschalten
Start-Process 'chrome.exe' '--app=https://mohamedouchen.github.io/rechnungssystem/?pdfhelfer=1'
