#!/usr/bin/env bash
set -euo pipefail

# Stop a background AIO Studio Termux/proot server and release wake-lock.
CACHE_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/aio-studio"
PID_FILE="$CACHE_DIR/server.pid"

if [[ -f "$PID_FILE" ]]; then
  SERVER_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
  if [[ -n "$SERVER_PID" ]] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
    for _ in 1 2 3 4 5; do
      if ! kill -0 "$SERVER_PID" 2>/dev/null; then
        break
      fi
      sleep 0.3
    done
    if kill -0 "$SERVER_PID" 2>/dev/null; then
      kill -9 "$SERVER_PID" 2>/dev/null || true
    fi
    echo "[AIO Studio] Stopped background server (PID $SERVER_PID)."
  else
    echo "[AIO Studio] No active process found for saved PID."
  fi
  rm -f "$PID_FILE"
else
  echo "[AIO Studio] No background server PID file found."
fi

if command -v termux-wake-unlock >/dev/null 2>&1; then
  termux-wake-unlock || true
fi
