@echo off
chcp 65001 >nul
title FARN - Automatizar tunel no Ubuntu
cd /d "%~dp0"

set "DEST=brandserv16041984@192.168.1.6"
set "ARQ=%~dp0instalar-tunel-cron.sh"

echo.
echo  ============================================
echo   FARN - TUNEL AUTOMATICO NO UBUNTU
echo  ============================================
echo.
echo  Vai instalar um cron que sobe o tunel sozinho
echo  ao ligar o Ubuntu e reinicia se ele cair.
echo.
echo  Depois disso voce PODE desligar este PC:
echo  o site continua em https://www.bsbrasil.com
echo.
echo  Digite a senha SSH quando pedir (2 vezes).
echo.

if not exist "%ARQ%" (
  echo Arquivo nao encontrado: %ARQ%
  pause
  exit /b
)

echo [1/2] Copiando script para o Ubuntu...
scp -o StrictHostKeyChecking=no "%ARQ%" %DEST%:~/instalar-tunel-cron.sh
if errorlevel 1 goto :ERRO

echo [2/2] Instalando...
ssh -o StrictHostKeyChecking=no %DEST% "bash ~/instalar-tunel-cron.sh"
if errorlevel 1 goto :ERRO

echo.
echo ============================================
echo  PRONTO! O tunel agora e automatico.
echo  Voce pode fechar esta janela e desligar o PC.
echo ============================================
pause
exit /b

:ERRO
echo.
echo Falha. Confira a senha SSH e tente novamente.
pause
exit /b
