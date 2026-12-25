@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and run this file again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo First run: installing packages. This needs an internet connection and takes about a minute...
  call npm.cmd install
  if errorlevel 1 (
    echo Package installation failed. Check the internet connection and run this file again.
    pause
    exit /b 1
  )
)
echo Starting the simulator. Keep this window open. Do not click inside it while the simulator is running.
start "" cmd /c "timeout /t 6 >nul & start http://localhost:5173/"
call npm.cmd run dev
pause
