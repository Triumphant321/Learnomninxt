@echo off
setlocal
cd /d "%~dp0"
set "PYTHONUTF8=1"
if not exist .venv\Scripts\python.exe (
  where uv >nul 2>nul
  if errorlevel 1 (python -m venv .venv) else (uv venv --python 3.12 .venv)
)
if not exist .venv\Scripts\python.exe goto fail
.venv\Scripts\python.exe -c "import psutil,pyulog,pymavlink" >nul 2>nul
if errorlevel 1 (
  where uv >nul 2>nul
  if errorlevel 1 ( .venv\Scripts\python.exe -m pip install -r sitl\requirements.txt ) else ( uv pip install --python .venv\Scripts\python.exe -r sitl\requirements.txt )
  if errorlevel 1 goto fail
)
if not exist .runtime\base.gz goto setup
if not exist .runtime\qgc.ok goto setup
if not exist .runtime\qemu.ok goto setup
goto run
:setup
.venv\Scripts\python.exe sitl\prepare.py
if errorlevel 1 goto fail
:run
if /i "%~1"=="--check" goto check
.venv\Scripts\python.exe sitl\server.py
if not errorlevel 1 exit /b 0
goto fail
:check
.venv\Scripts\python.exe sitl\doctor.py --check
exit /b %errorlevel%
:fail
echo See docs\V6.md for installation and port checks.
pause
exit /b 1
