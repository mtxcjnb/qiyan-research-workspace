@echo off
setlocal
pushd "%~dp0" || exit /b 1
if not defined PORT set "PORT=4173"
if not defined RUNNER_PORT set /a RUNNER_PORT=PORT+1 >nul
if not defined OPEN_BROWSER set "OPEN_BROWSER=1"
echo Qiyan is starting... Your browser will open automatically.
echo If it does not open, visit: http://127.0.0.1:%PORT%/welcome.html
echo Keep this window open. Press Ctrl+C to stop.
"runtime/node.exe" server.mjs
if errorlevel 1 pause
popd
