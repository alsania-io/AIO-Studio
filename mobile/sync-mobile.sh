#!/usr/bin/env bash
set -euo pipefail

# Build subpath-safe AIO Studio dist/ bundle and sync it into Capacitor mobile projects.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

cd "$PROJECT_ROOT"
VITE_BASE_PATH=./ npx vite build

cp "$PROJECT_ROOT/capacitor.config.json" "$SCRIPT_DIR/capacitor.config.json"
rm -rf "$SCRIPT_DIR/dist"
cp -r "$PROJECT_ROOT/dist" "$SCRIPT_DIR/dist"

if [ ! -d "$SCRIPT_DIR/node_modules" ]; then
  echo "Installing Capacitor dependencies inside mobile/..."
  (cd "$SCRIPT_DIR" && npm install)
fi

(cd "$SCRIPT_DIR" && npx cap sync)
echo "Capacitor mobile bundle synced cleanly."
echo "Open native project with: (cd mobile && npm run open:android) or npm run open:ios"
