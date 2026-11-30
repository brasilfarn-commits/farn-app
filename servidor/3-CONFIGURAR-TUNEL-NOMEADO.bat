@echo off
chcp 65001 >nul
title FARN - Configurar Tunel Nomeado (endereco fixo)
cd /d "%~dp0"

set "CF=%~dp0cloudflared.exe"
if not exist "%CF%" (
  echo cloudflared.exe nao encontrado em %~dp0
  echo Rode 2-INICIAR-TUNEL.bat uma vez para baixar, ou baixe de:
  echo https://github.com/cloudflare/cloudflared/releases/latest
  pause
  exit /b
)

echo.
echo  ============================================
echo   FARN - TUNEL NOMEADO (ENDERECO FIXO)
echo  ============================================
echo.
echo  Vai fazer login na Cloudflare, criar o tunel farn-api
echo  e apontar o dominio da API para ele.
echo  Endereco fixo: https://www.bsbrasil.com
echo.

set "NOME=farn-api"
set "DOMINIO=www.bsbrasil.com"

echo.
echo [1/3] Login na Cloudflare (abre o navegador)...
"%CF%" tunnel login
if errorlevel 1 goto :ERRO

echo.
echo [2/3] Criando tunel %NOME% ...
"%CF%" tunnel create %NOME%
if errorlevel 1 (
  echo Tunel ja existe ou falhou. Continuando...
)

echo.
echo [3/3] Apontando %DOMINIO% para o tunel ...
"%CF%" tunnel route dns --overwrite-dns %NOME% %DOMINIO%
if errorlevel 1 goto :ERRO

echo.
echo ============================================
echo  PRONTO! Endereco fixo: https://%DOMINIO%
echo  Agora rode 4-INICIAR-TUNEL-NOMEADO.bat
echo ============================================
pause
exit /b

:ERRO
echo.
echo Falha. Confira se o dominio esta na Cloudflare
echo e se o login foi concluido no navegador.
pause
exit /b
