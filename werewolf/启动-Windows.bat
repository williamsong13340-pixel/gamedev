@echo off
rem The working part is plain ASCII on purpose: old Windows consoles misread Chinese in batch files.
cd /d "%~dp0"
chcp 65001 >nul
title Werewolf
if not exist server.mjs goto unzip
where node >nul 2>nul
if errorlevel 1 goto nonode
start "" /min cmd /c "timeout /t 2 >nul & start http://localhost:8080"
node server.mjs
echo.
pause
exit /b

:unzip
echo.
echo   Unzip the whole folder first, then open this file again.
echo   请先把压缩包整个解压出来，再双击里面的这个文件。
echo.
pause
exit /b

:nonode
start https://nodejs.org/en/download
echo.
echo   Node.js is needed. Install it from the page that just opened, then open this file again.
echo   这台电脑还没有装 Node.js。请在刚打开的网页下载安装，装好以后再双击这个文件。
echo.
pause
exit /b
