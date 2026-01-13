@echo off
setlocal

cd /d "%~dp0"
set PORT=8080

echo Starting local server on http://localhost:%PORT%

where python >nul 2>nul
if %errorlevel%==0 (
  python -m http.server %PORT%
  goto :eof
)

where py >nul 2>nul
if %errorlevel%==0 (
  py -3 -m http.server %PORT%
  goto :eof
)

echo Python was not found on PATH.
echo Install Python from https://www.python.org/ and try again.
pause
