@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\Start-Coffee.ps1"
if errorlevel 1 pause
