@echo off
rem MD$EB - banc d'equilibrage (double-cliquer).
rem Tout le travail est fait par scripts\banc.ps1 (PowerShell, present sur tout Windows 10/11).
rem Le banc tourne sur ce PC seulement (127.0.0.1), jamais via le tunnel, et ne touche pas a la partie.
setlocal
cd /d "%~dp0"
title MD$EB - banc d'equilibrage
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\banc.ps1"
if errorlevel 1 (
  echo.
  echo  Le banc s'est arrete sur une erreur. Lisez le message ci-dessus.
  echo.
  pause
  exit /b 1
)
echo.
pause
endlocal
