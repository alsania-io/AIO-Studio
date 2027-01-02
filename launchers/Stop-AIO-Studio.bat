@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
for %%I in ("%SCRIPT_DIR%..") do set "PROJECT_ROOT=%%~fI"
set "PID_FILE=%PROJECT_ROOT%\.aio-studio.pid"

if not exist "%PID_FILE%" (
  echo AIO Studio is not running.
  exit /b 0
)

set /p AIO_PID=<"%PID_FILE%"
del /f /q "%PID_FILE%" >nul 2>&1

if not "%AIO_PID%"=="" (
  taskkill /PID %AIO_PID% /T /F >nul 2>&1
)

echo AIO Studio stopped.
exit /b 0
