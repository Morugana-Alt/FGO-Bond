@echo off
cd /d "%~dp0"
if not exist data mkdir data
set "TMP=%CD%\data"
set "TEMP=%TMP%"
if exist "runtime\pythonw.exe" (
    start "" "runtime\pythonw.exe" -B server.py
) else if exist ".venv\Scripts\pythonw.exe" (
    start "" ".venv\Scripts\pythonw.exe" -B server.py
) else (
    echo Set up the virtual environment first. See README.md.
    pause
)
