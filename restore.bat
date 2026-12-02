@echo off
rem MD$EB - restaurer une sauvegarde (double-cliquer, serveur ARRETE).
setlocal
cd /d "%~dp0"
title MD$EB - restauration
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\restore.ps1"
echo.
pause
endlocal
