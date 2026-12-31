@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 狼人杀
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   这台电脑还没有装 Node.js。
  echo   马上会打开下载页，装好以后再双击这个文件。
  echo.
  start https://nodejs.org/en/download
  pause
  exit /b
)
start "" /min cmd /c "timeout /t 2 >nul & start http://localhost:8080"
node server.mjs
echo.
pause
