@echo off
setlocal EnableExtensions EnableDelayedExpansion

rem === Pfad (von dir) ===
set "BASE=C:\Users\yanis\OneDrive ALLY\OneDrive\Desktop\DogyTag Komplett\DogyTag_OneNote_Package"

if not exist "%BASE%" (
  echo [FEHLER] Ordner nicht gefunden:
  echo "%BASE%"
  pause
  exit /b 1
)

rem Manche ZIPs haben innen nochmals einen gleichnamigen Unterordner
set "ROOT=%BASE%"
if exist "%BASE%\DogyTag_OneNote_Package\" set "ROOT=%BASE%\DogyTag_OneNote_Package"

set "DOCX=%BASE%\DogyTag_OneNote_Master.docx"
if not exist "%DOCX%" (
  rem falls die docx im ROOT liegt
  if exist "%ROOT%\DogyTag_OneNote_Master.docx" set "DOCX=%ROOT%\DogyTag_OneNote_Master.docx"
)

echo ==========================================
echo DogyTag OneNote Import-Assistant
echo ROOT: "%ROOT%"
echo DOCX: "%DOCX%"
echo ==========================================
echo.

echo [1] OneNote + DOCX + Ordner oeffnen (manuell copy/paste)
echo [2] Clipboard-Importer (md -> Zwischenablage, Seite fuer Seite)
echo.
set /p "CHOICE=Auswahl (1/2) und Enter: "

if "%CHOICE%"=="1" goto OPEN_ONLY
if "%CHOICE%"=="2" goto CLIP_IMPORT

echo [HINWEIS] Ungueltige Auswahl. Starte Modus 1.
goto OPEN_ONLY

:OPEN_ONLY
start "" explorer "%ROOT%"
if exist "%DOCX%" start "" "%DOCX%"
start "" onenote
echo.
echo [OK] Alles geoeffnet. Nutze die DOCX als Hauptquelle (Copy/Paste in OneNote).
pause
exit /b 0

:CLIP_IMPORT
start "" explorer "%ROOT%"
if exist "%DOCX%" start "" "%DOCX%"
start "" onenote

echo.
echo [INFO] Starte Clipboard-Importer...
echo      Ablauf: Datei wird kopiert -> du wechselst in OneNote -> STRG+V -> ENTER hier fuer naechste.
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$root='%ROOT%';" ^
  "if(!(Test-Path -LiteralPath $root)){ throw 'ROOT nicht gefunden: ' + $root }" ^
  "$files = Get-ChildItem -LiteralPath $root -Recurse -File | Where-Object { $_.Extension -ieq '.md' } | Sort-Object FullName;" ^
  "if(!$files -or $files.Count -eq 0){ Write-Host '[FEHLER] Keine .md Dateien gefunden in:' $root; exit 2 }" ^
  "Write-Host ('[OK] Gefunden: ' + $files.Count + ' md-Seiten.');" ^
  "Write-Host '---';" ^
  "foreach($f in $files){" ^
  "  $rel = $f.FullName.Substring($root.Length).TrimStart('\');" ^
  "  $content = Get-Content -LiteralPath $f.FullName -Raw;" ^
  "  Set-Clipboard -Value $content;" ^
  "  Write-Host ('[COPIED] ' + $rel);" ^
  "  Write-Host '    -> In OneNote: passende Section (Ordner) + Seite (Dateiname) anlegen, STRG+V einfuegen.';" ^
  "  Read-Host 'ENTER fuer naechste Seite';" ^
  "}" ^
  "Write-Host '---';" ^
  "Write-Host '[FERTIG] Alle Seiten wurden in die Zwischenablage durchgereicht.';"

set "RC=%ERRORLEVEL%"
echo.
if "%RC%"=="0" (
  echo [OK] Import-Flow abgeschlossen.
) else (
  echo [WARN] PowerShell meldet Fehlercode %RC%.
)
pause
exit /b %RC%
