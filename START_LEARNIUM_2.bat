@echo off
setlocal
cd /d "%~dp0"

where.exe npm >nul 2>&1
if errorlevel 1 (
  echo Node.js and npm are required to run Learnium 2.
  echo Install Node.js, then double-click this file again.
  pause
  exit /b 1
)

if not exist "node_modules\vite\bin\vite.js" goto install_dependencies
if not exist "node_modules\codemirror\package.json" goto install_dependencies
goto dependencies_ready

:install_dependencies
echo Installing Learnium 2 dependencies. This may take a few minutes on first run...
call npm install
if errorlevel 1 (
  echo Dependency installation failed. Check your internet connection and try again.
  pause
  exit /b 1
)

:dependencies_ready

set "APP_URL=http://localhost:5174/Learnium-2/"
call :is_app_available
if not errorlevel 1 goto open_app

start "Learnium 2 Server" /D "%~dp0" cmd /k "npm run dev"

for /L %%i in (1,1,40) do (
  call :is_app_available
  if not errorlevel 1 goto open_app
  timeout /t 1 /nobreak >nul
)

echo Learnium 2 did not become available. Check the server window for an error.
pause
exit /b 1

:open_app
start "" "%APP_URL%"
echo Learnium 2 opened in your browser.
echo Keep the Learnium 2 Server window open while using the app.
exit /b 0

:is_app_available
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$page = try { (Invoke-WebRequest -Uri '%APP_URL%' -UseBasicParsing -TimeoutSec 1).Content } catch { '' }; if ($page -match 'Learnium 2') { exit 0 } else { exit 1 }" >nul 2>&1
exit /b %errorlevel%
