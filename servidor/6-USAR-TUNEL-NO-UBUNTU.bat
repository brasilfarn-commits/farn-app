@echo off
chcp 65001 >nul
title FARN - Tunel nomeado no Ubuntu (www.bsbrasil.com)
cd /d "%~dp0"

set "CFDIR=C:\Users\comse\.cloudflared"
set "TUNNELID=0805ede0-5658-4881-ab38-31c78421a288"
set "DEST=brandserv16041984@192.168.1.6"

echo.
echo  ============================================
echo   FARN - TUNEL NO UBUNTU (ENDERECO FIXO)
echo  ============================================
echo.
echo  Vai copiar as credenciais do tunel para o Ubuntu
echo  e iniciar o tunel apontando para a porta 8787 dele.
echo  Endereco: https://www.bsbrasil.com
echo.
echo  Digite a senha SSH quando pedir (pode pedir 3 vezes).
echo.

if not exist "%CFDIR%\cert.pem" (
  echo cert.pem nao encontrado em %CFDIR%
  pause
  exit /b
)
if not exist "%CFDIR%\%TUNNELID%.json" (
  echo Credencial do tunel nao encontrada.
  pause
  exit /b
)

echo [1/4] Preparando pasta no Ubuntu...
ssh -o StrictHostKeyChecking=no %DEST% "mkdir -p ~/farn-cloudflared-3 && rm -f ~/farn-cloudflared-3/*.pem ~/farn-cloudflared-3/*.json"
if errorlevel 1 goto :ERRO

echo [2/4] Copiando credenciais...
scp -o StrictHostKeyChecking=no "%CFDIR%\cert.pem" "%CFDIR%\%TUNNELID%.json" %DEST%:~/farn-cloudflared-3/
if errorlevel 1 goto :ERRO

echo [3/4] Parando tunel antigo no Ubuntu (se houver)...
ssh -o StrictHostKeyChecking=no %DEST% "pkill -f 'cloudflared tunnel' 2>/dev/null || true"

echo [4/4] Iniciando o tunel nomeado no Ubuntu...
echo.
echo  Deixe esta janela ABERTA. Para parar: CTRL + C.
echo.
ssh -o StrictHostKeyChecking=no %DEST% "cloudflared tunnel --origincert ~/farn-cloudflared-3/cert.pem run --credentials-file ~/farn-cloudflared-3/%TUNNELID%.json --url http://localhost:8787 %TUNNELID%"
pause
exit /b

:ERRO
echo.
echo Falha. Confira a senha SSH e se o Ubuntu esta ligado na rede.
pause
exit /b
