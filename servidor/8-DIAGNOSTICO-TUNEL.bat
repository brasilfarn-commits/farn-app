@echo off
chcp 65001 >nul
title FARN - Diagnostico do tunel no Ubuntu
cd /d "%~dp0"

set "DEST=brandserv16041984@192.168.1.6"

echo.
echo  ============================================
echo   FARN - DIAGNOSTICO DO TUNEL
echo  ============================================
echo.
echo  Digite a senha SSH quando pedir.
echo.

ssh -o StrictHostKeyChecking=no %DEST% "echo '--- CRON (linhas do FARN) ---'; crontab -l 2>/dev/null | grep farn-cloudflared || echo NENHUMA; echo; echo '--- PROCESSO cloudflared ---'; pgrep -a -x cloudflared || echo SEM_PROCESSO; echo; echo '--- SERVICO cron ---'; pgrep -a cron || echo SEM_CRON; echo; echo '--- ULTIMAS 40 LINHAS DO LOG ---'; tail -n 40 ~/farn-cloudflared-2/tunnel.log 2>/dev/null || echo SEM_LOG"

echo.
pause
