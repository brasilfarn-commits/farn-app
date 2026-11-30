@echo off
chcp 65001 >nul
title FARN - Tunel Cloudflare
cd /d "%~dp0"
echo.
echo  ============================================
echo   FARN - TUNEL RAPIDO (LEGADO)
echo  ============================================
echo.
echo  AVISO: este tunel gera uma URL nova a cada reinicio.
echo  Use 4-INICIAR-TUNEL-NOMEADO.bat (api.bsbrasil.com).
echo.

set "CF=%~dp0cloudflared.exe"
if exist "%CF%" goto :ACHEI
where cloudflared >nul 2>&1
if errorlevel 1 goto :NAOACHEI
set "CF=cloudflared"

:ACHEI
echo  Abrindo o tunel... copie a URL https://xxxx.trycloudflare.com
echo  que aparecer e cole na pagina de configuracao do app.
echo.
echo Deixe esta janela ABERTA.
"%CF%" tunnel --url http://localhost:8787
pause
exit /b

:NAOACHEI
echo  cloudflared nao encontrado.
echo.
echo  Baixe em: https://github.com/cloudflare/cloudflared/releases/latest
echo  Baixe o arquivo: cloudflared-windows-amd64.exe
echo  Renomeie para: cloudflared.exe
echo  E coloque dentro desta pasta: %~dp0
echo.
echo  Depois rode este arquivo novamente.
pause
exit /b
