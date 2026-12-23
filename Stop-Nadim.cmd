@echo off
powershell.exe -NoProfile -File "%~dp0Nadim.ps1" -Stop
if errorlevel 1 pause
