@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
if not exist "%SCRIPT_DIR%\start-agent.ps1" (
  echo.
  echo [ERROR] Cannot find start-agent.ps1
  echo         Looked in: %SCRIPT_DIR%
  echo.
  pause
  exit /b 1
)
powershell.exe -NoProfile -NoLogo -ExecutionPolicy Bypass -File "%SCRIPT_DIR%\start-agent.ps1" %*
echo.
pause
