@echo off
chcp 65001 >nul
title FARN - Iniciar tunel destacado no Ubuntu
cd /d "%~dp0"

set "CFDIR=C:\Users\comse\.cloudflared"
set "TUNNELID=0805ede0-5658-4881-ab38-31c78421a288"
set "DEST=brandserv16041984@192.168.1.6"
set "PASTA=farn-cloudflared-3"

echo.
echo  ============================================
echo   FARN - TUNEL DESTACADO NO UBUNTU
echo  ============================================
echo.
echo  O tunel vai rodar no Ubuntu em segundo plano.
echo  Depois disso voce pode fechar tudo e desligar o PC.
echo  Endereco: https://www.bsbrasil.com
echo.
echo  Digite a senha SSH quando pedir (3 vezes).
echo.

echo [1/3] Preparando pasta...
ssh -o StrictHostKeyChecking=no %DEST% "mkdir -p ~/%PASTA% && rm -f ~/%PASTA%/cert.pem ~/%PASTA%/%TUNNELID%.json"
if errorlevel 1 goto :ERRO

echo [2/3] Copiando credenciais...
scp -o StrictHostKeyChecking=no "%CFDIR%\cert.pem" "%CFDIR%\%TUNNELID%.json" %DEST%:~/%PASTA%/
if errorlevel 1 goto :ERRO

echo [3/3] Iniciando em segundo plano...
ssh -o StrictHostKeyChecking=no %DEST% "pkill -f '[c]loudflared tunnel --origincert' 2>/dev/null || true; sleep 1; nohup setsid /usr/local/bin/cloudflared tunnel --origincert ~/%PASTA%/cert.pem run --credentials-file ~/%PASTA%/%TUNNELID%.json --url http://localhost:8787 %TUNNELID% >> ~/%PASTA%/tunnel.log 2>&1 < /dev/null & sleep 4; pgrep -a -f '[c]loudflared tunnel --origincert' || echo SEM_PROCESSO"
if errorlevel 1 goto :ERRO

echo.
echo ============================================
echo  PRONTO! Tunel rodando no Ubuntu.
echo  Voce pode fechar esta janela e desligar o PC.
echo ============================================
pause
exit /b

:ERRO
echo.
echo Falha. Confira a senha SSH e tente novamente.
pause
exit /b
