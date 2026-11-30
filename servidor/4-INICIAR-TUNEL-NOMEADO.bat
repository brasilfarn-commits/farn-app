@echo off
chcp 65001 >nul
title FARN - Tunel Nomeado (endereco fixo)
cd /d "%~dp0"

set "CF=%~dp0cloudflared.exe"
if not exist "%CF%" (
  echo cloudflared.exe nao encontrado em %~dp0
  pause
  exit /b
)

echo.
echo  ============================================
echo   FARN - TUNEL NOMEADO (ENDERECO FIXO)
echo  ============================================
echo.
echo  Abrindo o tunel farn-api.
echo  Deixe esta janela ABERTA.
echo  O endereco NAO muda quando reiniciar.
echo.

"%CF%" tunnel run --url http://localhost:8787 farn-api
pause
