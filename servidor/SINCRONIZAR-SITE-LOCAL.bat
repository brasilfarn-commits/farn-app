@echo off
chcp 65001 >nul
title FARN - Sincronizar site local (servidor\public)
cd /d "%~dp0.."

set "ORIGEM=%CD%"
set "DESTINO=%ORIGEM%\servidor\public"

echo.
echo  ============================================
echo   FARN - SINCRONIZAR SITE LOCAL
echo  ============================================
echo.
echo  Origem : %ORIGEM%
echo  Destino: %DESTINO%
echo.

if not exist "%DESTINO%" mkdir "%DESTINO%"

powershell -NoProfile -Command "$o='%ORIGEM%'; $d='%DESTINO%'; Get-ChildItem -LiteralPath $o -File | Where-Object { $_.Extension -in '.html','.js','.css','.json','.png','.ico','.svg' } | Copy-Item -Destination $d -Force; Write-Host ('Arquivos copiados: ' + (Get-ChildItem -LiteralPath $d -File).Count)"

echo.
echo  Pronto. O servidor le os arquivos do disco em cada acesso.
echo  No navegador, dê Ctrl+F5 se a pagina parecer velha.
pause
