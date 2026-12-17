@echo off
rem Raontree Cost Calculator - checks for a new version, then opens the calculator in your default browser.
chcp 65001 >nul
cd /d "%~dp0"
if not exist "RaontreeCost.html" (
  echo RaontreeCost.html was not found. Extract the whole zip first, then run Start.bat again.
  pause
  exit /b 1
)
if exist "update.ps1" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0update.ps1" -Dir "%~dp0."
)
start "" "%~dp0RaontreeCost.html"
