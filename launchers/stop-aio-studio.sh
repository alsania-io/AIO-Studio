#!/usr/bin/env bash
set -euo pipefail

# One-click local stopper for AIO Studio (Linux & macOS).

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
PID_FILE="$PROJECT_ROOT/.aio-studio.pid"

if [ ! -f "$PID_FILE" ]; then
  echo "AIO Studio is not running (no PID file found)."
  exit 0
fi

PID="$(cat "$PID_FILE" 2>/dev/null || true)"
rm -f "$PID_FILE"

if [ -z "$PID" ] || ! [[ "$PID" =~ ^[0-9]+$ ]]; then
  exit 0
fi

if kill -0 "$PID" 2>/dev/null; then
  kill "$PID" 2>/dev/null || true
  for _ in $(seq 1 20); do
    if ! kill -0 "$PID" 2>/dev/null; then
      break
    fi
    sleep 0.1
  done
  if kill -0 "$PID" 2>/dev/null; then
    kill -9 "$PID" 2>/dev/null || true
  fi
fi

echo "AIO Studio stopped."
