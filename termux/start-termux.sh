#!/usr/bin/env bash
set -euo pipefail

# AIO Studio local launcher for Android Termux and proot-distro.
# Defaults to --lite (zero-dependency Node static server, ~20MB RAM, 127.0.0.1).

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
CACHE_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/aio-studio"
PID_FILE="$CACHE_DIR/server.pid"
LOG_FILE="$CACHE_DIR/server.log"

MODE="lite"
PORT="${PORT:-3000}"
HOST="${HOST:-127.0.0.1}"
LAN_FLAG=0
BACKGROUND=0
OPEN_BROWSER=1
USE_WAKELOCK=1

usage() {
  cat <<'EOF'
Usage: bash termux/start-termux.sh [options]

Options:
  --lite         Run zero-dependency static server (default, ~20MB RAM)
  --full         Run Express server.js with /api/* routes (requires build + deps)
  --port <N>     Port to listen on (default: 3000)
  --lan          Bind to 0.0.0.0 for LAN access (warning: disables Secure Context on LAN IP)
  --bg           Run in background and save PID for stop-termux.sh
  --no-open      Do not automatically open the Android/Linux browser
  --no-wakelock  Skip termux-wake-lock acquisition
  -h, --help     Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --lite) MODE="lite"; shift ;;
    --full) MODE="full"; shift ;;
    --port)
      if [[ $# -lt 2 ]] || ! [[ "$2" =~ ^[0-9]+$ ]] || [[ "$2" -lt 1 ]] || [[ "$2" -gt 65535 ]]; then
        echo "[AIO Studio] Invalid port: ${2:-<missing>}" >&2
        exit 1
      fi
      PORT="$2"
      shift 2
      ;;
    --lan)
      HOST="0.0.0.0"
      LAN_FLAG=1
      shift
      ;;
    --bg) BACKGROUND=1; shift ;;
    --no-open) OPEN_BROWSER=0; shift ;;
    --no-wakelock) USE_WAKELOCK=0; shift ;;
    -h|--help) usage; exit 0 ;;
    *)
      echo "[AIO Studio] Unknown option: $1" >&2
      usage
      exit 1
      ;;
  esac
done

if ! command -v node >/dev/null 2>&1; then
  echo "[AIO Studio] Node.js is not installed. Run: bash termux/setup-termux.sh" >&2
  exit 1
fi

if [[ ! -f "$PROJECT_ROOT/dist/index.html" ]]; then
  echo "[AIO Studio] Missing $PROJECT_ROOT/dist/index.html." >&2
  echo "[AIO Studio] Copy a prebuilt dist-termux/ bundle, or run: npm run build:termux" >&2
  exit 1
fi

mkdir -p "$CACHE_DIR"

# Stop stale PID entry if needed.
if [[ -f "$PID_FILE" ]]; then
  OLD_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
  if [[ -n "$OLD_PID" ]] && kill -0 "$OLD_PID" 2>/dev/null; then
    echo "[AIO Studio] Already running (PID $OLD_PID). Stop it with: bash termux/stop-termux.sh"
    exit 0
  fi
  rm -f "$PID_FILE"
fi

# Gentle memory cap for low-RAM Android devices (override with NODE_OPTIONS).
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=512}"
export PORT
export HOST

if [[ "$MODE" == "full" ]]; then
  if [[ ! -f "$PROJECT_ROOT/server.js" ]]; then
    echo "[AIO Studio] Missing server.js for --full mode. Run 'npm run build' first or use --lite." >&2
    exit 1
  fi
  SERVER_CMD=(node "$PROJECT_ROOT/server.js")
  export NODE_ENV=production
else
  SERVER_CMD=(node "$SCRIPT_DIR/local-server.mjs" --port "$PORT" --host "$HOST" --dist "$PROJECT_ROOT/dist")
fi

DISPLAY_HOST="$HOST"
if [[ "$DISPLAY_HOST" == "0.0.0.0" ]]; then
  DISPLAY_HOST="127.0.0.1"
fi
APP_URL="http://${DISPLAY_HOST}:${PORT}"

WAKELOCK_HELD=0
SERVER_PID=""
cleanup() {
  if [[ -n "$SERVER_PID" ]] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  if [[ "$WAKELOCK_HELD" -eq 1 ]] && command -v termux-wake-unlock >/dev/null 2>&1; then
    termux-wake-unlock || true
  fi
}

if [[ "$USE_WAKELOCK" -eq 1 ]] && command -v termux-wake-lock >/dev/null 2>&1; then
  termux-wake-lock || true
  WAKELOCK_HELD=1
fi

open_browser() {
  [[ "$OPEN_BROWSER" -eq 1 ]] || return 0
  if command -v termux-open-url >/dev/null 2>&1; then
    termux-open-url "$APP_URL" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$APP_URL" >/dev/null 2>&1 || true
  fi
}

if [[ "$LAN_FLAG" -eq 1 ]]; then
  echo "[AIO Studio] Warning: --lan exposes the server on your local network (0.0.0.0)."
  echo "[AIO Studio] Note: Android Chrome disables PWA install & Secret Store over plain http://<lan-ip>."
fi

if [[ "$BACKGROUND" -eq 1 ]]; then
  nohup "${SERVER_CMD[@]}" >"$LOG_FILE" 2>&1 &
  BG_PID=$!
  echo "$BG_PID" >"$PID_FILE"
  sleep 0.6
  if ! kill -0 "$BG_PID" 2>/dev/null; then
    echo "[AIO Studio] Failed to start server. Recent log:" >&2
    cat "$LOG_FILE" >&2 || true
    rm -f "$PID_FILE"
    cleanup
    exit 1
  fi
  echo "[AIO Studio] Running in background ($MODE mode, PID $BG_PID): $APP_URL"
  echo "[AIO Studio] Logs: $LOG_FILE"
  echo "[AIO Studio] Stop: bash termux/stop-termux.sh"
  open_browser
  exit 0
fi

trap cleanup EXIT INT TERM
echo "[AIO Studio] Starting in $MODE mode at $APP_URL (Ctrl+C to stop)"
(sleep 0.7 && open_browser) &
cd "$PROJECT_ROOT"
"${SERVER_CMD[@]}" &
SERVER_PID=$!
wait "$SERVER_PID"
