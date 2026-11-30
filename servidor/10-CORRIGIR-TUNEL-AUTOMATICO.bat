@echo off
chcp 65001 >nul
title FARN - Corrigir tunel automatico
cd /d "%~dp0"

set "CFDIR=C:\Users\comse\.cloudflared"
set "TUNNELID=0805ede0-5658-4881-ab38-31c78421a288"
set "DEST=brandserv16041984@192.168.1.6"
set "PASTA=farn-cloudflared-3"
set "HOMEUB=/home/brandserv16041984/%PASTA%"

echo.
echo  ============================================
echo   FARN - CORRIGIR TUNEL AUTOMATICO
echo  ============================================
echo.
echo  Vai instalar o script que sobe o tunel
echo  pelo cron e inicia ele agora mesmo.
echo  Depois pode desligar o Windows.
echo.
echo  Digite a senha SSH quando pedir (3 vezes).
echo.

echo [1/4] Preparando pasta...
ssh -o StrictHostKeyChecking=no %DEST% "mkdir -p ~/%PASTA% && rm -f ~/%PASTA%/cert.pem ~/%PASTA%/%TUNNELID%.json ~/%PASTA%/tunnel.pid"
if errorlevel 1 goto :ERRO

echo [2/4] Copiando credenciais e script...
scp -o StrictHostKeyChecking=no "%CFDIR%\cert.pem" "%CFDIR%\%TUNNELID%.json" %DEST%:~/%PASTA%/
if errorlevel 1 goto :ERRO
scp -o StrictHostKeyChecking=no "%~dp0start-tunnel.sh" %DEST%:~/%PASTA%/start-tunnel.sh
if errorlevel 1 goto :ERRO

echo [3/4] Instalando cron e iniciando...
ssh -o StrictHostKeyChecking=no %DEST% "chmod +x ~/%PASTA%/start-tunnel.sh; TMP=$(mktemp); crontab -l 2>/dev/null | grep -v farn-cloudflared > $TMP || true; printf '%%s\n' '@reboot /bin/bash %HOMEUB%/start-tunnel.sh' >> $TMP; printf '%%s\n' '* * * * * /bin/bash %HOMEUB%/start-tunnel.sh' >> $TMP; crontab $TMP; rm -f $TMP; /bin/bash %HOMEUB%/start-tunnel.sh; sleep 5; echo; echo '--- CRON ---'; crontab -l | grep farn-cloudflared; echo; echo '--- PROCESSO ---'; pgrep -a -x cloudflared || echo SEM_PROCESSO"
if errorlevel 1 goto :ERRO

echo.
echo ============================================
echo  PRONTO! Tunel automatico corrigido.
echo  Voce pode fechar tudo e desligar o PC.
echo ============================================
pause
exit /b

:ERRO
echo.
echo Falha. Confira a senha SSH e tente novamente.
pause
exit /b
