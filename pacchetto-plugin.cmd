@echo off
rem pacchetto-plugin.cmd - lancia pacchetto-plugin.ps1 senza fermarsi sull'execution policy. Uso: pacchetto-plugin -v 2.1.16
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0pacchetto-plugin.ps1" %*
exit /b %ERRORLEVEL%
