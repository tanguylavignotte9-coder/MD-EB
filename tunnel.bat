@echo off
rem MD$EB - ouvre le jeu a vos amis via un tunnel Cloudflare gratuit (double-cliquer).
rem Lancez d'abord start.bat. Tout le travail est fait par scripts\tunnel.ps1.
setlocal
cd /d "%~dp0"
title MD$EB - tunnel
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\tunnel.ps1"
echo.
pause
endlocal
