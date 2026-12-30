@echo off
title ANKARA GTA - Gercek Harita 3D Open World
cd /d "%~dp0realistic-open-world\ankara-game"
echo Ankara GTA yerel sunucusu baslatiliyor...
start "" powershell -NoProfile -ExecutionPolicy Bypass -File "serve.ps1" -Port 8088
timeout /t 2 /nobreak >nul
start "" "http://localhost:8088/ankara-oyun.html"