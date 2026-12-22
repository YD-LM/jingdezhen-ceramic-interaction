@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
if not exist "%SCRIPT_DIR%\start-website.ps1" (
  echo.
  echo [ERROR] Cannot find start-website.ps1
  echo         Looked in: %SCRIPT_DIR%
  echo.
  pause
  exit /b 1
)
powershell.exe -NoProfile -NoLogo -ExecutionPolicy Bypass -File "%SCRIPT_DIR%\start-website.ps1" %*
echo.
pause
