#!/bin/bash
set -euo pipefail

DIR="$HOME/farn-cloudflared-2"
ID="0805ede0-5658-4881-ab38-31c78421a288"
LOG="$DIR/tunnel.log"

CFL="$(command -v cloudflared || true)"
if [ -z "$CFL" ]; then
  echo "ERRO: cloudflared nao encontrado no Ubuntu."
  exit 1
fi

CMD="$CFL tunnel --origincert $DIR/cert.pem run --credentials-file $DIR/$ID.json --url http://localhost:8787 $ID"

mkdir -p "$DIR"
touch "$LOG"

TMP="$(mktemp)"
crontab -l 2>/dev/null | grep -v 'farn-cloudflared-2' > "$TMP" || true
printf '@reboot nohup %s >> %s 2>&1 &\n' "$CMD" "$LOG" >> "$TMP"
printf '* * * * * pgrep -x cloudflared >/dev/null || nohup %s >> %s 2>&1 &\n' "$CMD" "$LOG" >> "$TMP"
crontab "$TMP"
rm -f "$TMP"

echo "============================================"
echo " TUNEL AUTOMATICO INSTALADO"
echo "============================================"
echo "Endereco: https://www.bsbrasil.com"
echo "Log: $LOG"
echo ""
echo "Linhas ativas no cron:"
crontab -l | grep 'farn-cloudflared-2' || true
echo ""

if ! pgrep -x cloudflared >/dev/null; then
  nohup $CMD >> "$LOG" 2>&1 &
  echo "Tunel iniciado agora (PID $!)."
else
  echo "Tunel ja esta rodando; o cron assume se ele cair."
fi
