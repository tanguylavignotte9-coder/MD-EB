@echo off
rem MD$EB - lanceur du serveur (double-cliquer).
rem Tout le travail est fait par scripts\start.ps1 (PowerShell, present sur tout Windows 10/11).
setlocal
cd /d "%~dp0"
title MD$EB - serveur
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start.ps1"
if errorlevel 1 (
  echo.
  echo  Le serveur s'est arrete sur une erreur. Lisez le message ci-dessus.
  echo.
  pause
  exit /b 1
)
echo.
pause
endlocal
