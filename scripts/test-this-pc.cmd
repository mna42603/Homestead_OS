@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\test-clean-windows-package.ps1" -ResultsDirectory "%~dp0Test Results"
if errorlevel 1 (
  echo Test failed. Keep the Test Results folder and report the message above.
) else (
  echo Automated check passed. Open Test Results and the Homestead OS Test shortcut.
)
pause
