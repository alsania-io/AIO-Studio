#!/usr/bin/env bash
set -euo pipefail

# One-click local starter for AIO Studio (Linux & macOS).
# Binds strictly to 127.0.0.1 so PWA, Web Audio, IndexedDB, and Web Crypto work cleanly.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
PORT="${PORT:-3000}"
HOST="127.0.0.1"
URL="http://${HOST}:${PORT}"
PID_FILE="$PROJECT_ROOT/.aio-studio.pid"
LOG_FILE="$PROJECT_ROOT/.aio-studio.log"

is_healthy() {
  if command -v curl >/dev/null 2>&1; then
    curl -sf --max-time 1 "${URL}/api/health" >/dev/null 2>&1
    return $?
  fi
  if command -v node >/dev/null 2>&1; then
    node -e "fetch('${URL}/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1
    return $?
  fi
  return 1
}

open_app_window() {
  if command -v google-chrome >/dev/null 2>&1; then
    nohup google-chrome --app="$URL" --class=aio-studio >/dev/null 2>&1 &
  elif command -v chromium >/dev/null 2>&1; then
    nohup chromium --app="$URL" --class=aio-studio >/dev/null 2>&1 &
  elif command -v chromium-browser >/dev/null 2>&1; then
    nohup chromium-browser --app="$URL" --class=aio-studio >/dev/null 2>&1 &
  elif command -v open >/dev/null 2>&1; then
    open "$URL" >/dev/null 2>&1 &
  elif command -v xdg-open >/dev/null 2>&1; then
    nohup xdg-open "$URL" >/dev/null 2>&1 &
  fi
}

if is_healthy; then
  open_app_window
  exit 0
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 18+ is required to run AIO Studio locally." >&2
  exit 1
fi

cd "$PROJECT_ROOT"

if [ ! -f "$PROJECT_ROOT/dist/index.html" ] && [ -f "$PROJECT_ROOT/package.json" ] && [ -d "$PROJECT_ROOT/node_modules" ]; then
  npm run build >>"$LOG_FILE" 2>&1
fi

# Prefer full Express server.js when dependencies exist; otherwise use zero-dep static server.
if [ -f "$PROJECT_ROOT/server.js" ] && [ -d "$PROJECT_ROOT/node_modules" ]; then
  PIPEWIRE_LATENCY="${PIPEWIRE_LATENCY:-256/48000}" NODE_ENV=production HOST="$HOST" PORT="$PORT" \
    nohup node "$PROJECT_ROOT/server.js" >>"$LOG_FILE" 2>&1 &
  echo $! > "$PID_FILE"
elif [ -f "$PROJECT_ROOT/termux/local-server.mjs" ] && [ -f "$PROJECT_ROOT/dist/index.html" ]; then
  nohup node "$PROJECT_ROOT/termux/local-server.mjs" --host "$HOST" --port "$PORT" --dist "$PROJECT_ROOT/dist" >>"$LOG_FILE" 2>&1 &
  echo $! > "$PID_FILE"
else
  echo "Missing built bundle (dist/index.html). Run 'npm run build' once or use the Electron desktop app." >&2
  exit 1
fi

for _ in $(seq 1 40); do
  if is_healthy; then
    open_app_window
    exit 0
  fi
  sleep 0.25
done

echo "AIO Studio server did not respond in time. Check $LOG_FILE for details." >&2
exit 1
