@echo off
rem 《in the future》 Act II —— 独立版启动脚本（Windows）
cd /d "%~dp0backend"
echo ============================================
echo   Act II - the lost  (standalone)
echo ============================================
echo.
echo   入口:  http://localhost:3000/gate.html
echo   论坛:  http://localhost:3000/act2.html
echo.
echo   按 Ctrl+C 停止
echo.
node server.js
pause
