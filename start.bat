@echo off
title LEONIDA FM - GTA 6 24/7 Radio
echo Starting LEONIDA FM on http://localhost:4173 ...
start "" "http://localhost:4173"
where python >nul 2>nul
if %errorlevel%==0 (
  python -m http.server 4173
  goto :eof
)
where npx >nul 2>nul
if %errorlevel%==0 (
  npx --yes serve -l 4173 .
  goto :eof
)
echo Please install Python or Node.js, or host this folder on GitHub Pages.
pause
