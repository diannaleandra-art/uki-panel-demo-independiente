@echo off
setlocal
set "CHROME="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined CHROME if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined CHROME if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "CHROME=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if not defined CHROME (
  echo Google Chrome no esta instalado. Instala Chrome desde google.com/chrome y vuelve a abrir este archivo.
  pause
  exit /b 1
)
start "" "%CHROME%" --user-data-dir="%LOCALAPPDATA%\UkiCocinaChrome" --no-first-run --kiosk-printing --app=https://diannaleandra-art.github.io/uki-panel-demo-independiente/firebase/uki-sushi-local.html?impresora=cocina
