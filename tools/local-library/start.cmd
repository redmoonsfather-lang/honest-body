@echo off
setlocal
cd /d "%~dp0"
where py.exe >nul 2>nul
if not errorlevel 1 (
  py -3 -c "import sys; sys.exit(sys.version_info < (3, 11))" >nul 2>nul
  if not errorlevel 1 goto :launcher
)
where uv.exe >nul 2>nul
if not errorlevel 1 goto :uv
python -B server.py %*
goto :done
:launcher
py -3 -B server.py %*
goto :done
:uv
uv run --offline --no-python-downloads --no-project --python ">=3.11" python -B server.py %*
:done
if errorlevel 1 (
  echo Install Python 3.11+ or open app\index.html for the offline demo.
  pause
  exit /b 1
)
