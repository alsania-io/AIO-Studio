@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
for %%I in ("%SCRIPT_DIR%..") do set "PROJECT_ROOT=%%~fI"
if "%PORT%"=="" set "PORT=3000"
set "HOST=127.0.0.1"
set "URL=http://%HOST%:%PORT%"
set "PID_FILE=%PROJECT_ROOT%\.aio-studio.pid"
set "LOG_FILE=%PROJECT_ROOT%\.aio-studio.log"

powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 '%URL%/api/health'; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if %errorlevel%==0 (
  start "" "%URL%"
  exit /b 0
)

where node >nul 2>&1
if not %errorlevel%==0 (
  echo Node.js 18+ is required to run AIO Studio locally.
  pause
  exit /b 1
)

if exist "%PROJECT_ROOT%\server.js" if exist "%PROJECT_ROOT%\node_modules" (
  powershell -NoProfile -Command "$env:NODE_ENV='production'; $env:HOST='%HOST%'; $env:PORT='%PORT%'; $p = Start-Process -FilePath 'node' -ArgumentList '\"%PROJECT_ROOT%\server.js\"' -WorkingDirectory '%PROJECT_ROOT%' -WindowStyle Hidden -RedirectStandardOutput '%LOG_FILE%' -RedirectStandardError '%LOG_FILE%.err' -PassThru; Set-Content -Path '%PID_FILE%' -Value $p.Id"
) else if exist "%PROJECT_ROOT%\termux\local-server.mjs" if exist "%PROJECT_ROOT%\dist\index.html" (
  powershell -NoProfile -Command "$p = Start-Process -FilePath 'node' -ArgumentList '\"%PROJECT_ROOT%\termux\local-server.mjs\"','--host','%HOST%','--port','%PORT%','--dist','\"%PROJECT_ROOT%\dist\"' -WorkingDirectory '%PROJECT_ROOT%' -WindowStyle Hidden -RedirectStandardOutput '%LOG_FILE%' -RedirectStandardError '%LOG_FILE%.err' -PassThru; Set-Content -Path '%PID_FILE%' -Value $p.Id"
) else (
  echo Missing built app in dist\. Run "npm run build" once or use the Electron desktop app.
  pause
  exit /b 1
)

for /l %%i in (1,1,40) do (
  powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 '%URL%/api/health'; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
  if not errorlevel 1 (
    start "" "%URL%"
    exit /b 0
  )
  timeout /t 1 /nobreak >nul
)

echo AIO Studio server did not respond in time. Check .aio-studio.log.
pause
exit /b 1
