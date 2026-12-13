@echo off
setlocal
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-mediamtx.ps1"
set "exitCode=%ERRORLEVEL%"
if not "%exitCode%"=="0" (
  echo.
  echo MediaMTX exited with an error. Keep this window open to read the message.
  pause
)
exit /b %exitCode%
