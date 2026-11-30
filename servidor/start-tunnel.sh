#!/bin/bash
set -u

DIR="$HOME/farn-cloudflared-3"
ID="0805ede0-5658-4881-ab38-31c78421a288"
PIDFILE="$DIR/tunnel.pid"
LOG="$DIR/tunnel.log"
CFL="$(command -v cloudflared)"

if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE" 2>/dev/null)" 2>/dev/null; then
  echo "TUNEL JA RODANDO PID=$(cat "$PIDFILE")"
  exit 0
fi

pkill -x cloudflared 2>/dev/null || true
sleep 1
: > "$LOG"

nohup "$CFL" tunnel --origincert "$DIR/cert.pem" run --credentials-file "$DIR/$ID.json" --url http://localhost:8787 "$ID" >> "$LOG" 2>&1 < /dev/null &
echo $! > "$PIDFILE"

sleep 4
if kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then
  echo "TUNEL OK PID=$(cat "$PIDFILE")"
else
  echo "FALHA AO INICIAR O TUNEL"
  tail -n 30 "$LOG"
  exit 1
fi
