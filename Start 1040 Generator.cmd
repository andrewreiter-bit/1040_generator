@echo off
rem Double-click in File Explorer to open the 1040 Generator in your browser. Close this window to stop it.
title 1040 Generator
cd /d "%~dp0"
where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install it from https://nodejs.org ^(the LTS version^), then double-click this file again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo First run: installing packages ^(a minute or two^)...
  call npm install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)
call npm run ui
pause
