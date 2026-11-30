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

ssh -o StrictHostKeyChecking=no %DEST% "echo '--- DATA ---'; date; echo; echo '--- CRON (linhas do FARN) ---'; crontab -l 2>/dev/null | grep farn-cloudflared || echo NENHUMA; echo; echo '--- PROCESSOS cloudflared ---'; ps -eo pid,args= | grep '[c]loudflared' || echo SEM_PROCESSO; echo; echo '--- BINARIO ---'; command -v cloudflared || echo SEM_CLOUDFLARED; ls -l /usr/local/bin/cloudflared /usr/bin/cloudflared 2>/dev/null || true; echo; echo '--- SERVICO cron ---'; pgrep -a cron || echo SEM_CRON; echo; echo '--- LOG folder-3 (ultimas 60 linhas) ---'; tail -n 60 ~/farn-cloudflared-3/tunnel.log 2>/dev/null || echo SEM_LOG; echo; echo '--- ARQUIVOS folder-3 ---'; ls -la ~/farn-cloudflared-3 2>/dev/null || echo SEM_PASTA"

echo.
pause
