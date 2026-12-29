#!/usr/bin/env bash
set -euo pipefail

# Install ACE Studio Linux desktop launcher & SVG icon into user XDG dirs.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
APP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICON_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/scalable/apps"

mkdir -p "$APP_DIR" "$ICON_DIR"

cp "$PROJECT_ROOT/public/icon.svg" "$ICON_DIR/acestudio-linux.svg"
cp "$SCRIPT_DIR/acestudio-linux.desktop" "$APP_DIR/acestudio-linux.desktop"

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APP_DIR" || true
fi

echo "Installed ACE Studio Linux desktop entry:"
echo "  Launcher: $APP_DIR/acestudio-linux.desktop"
echo "  Icon:     $ICON_DIR/acestudio-linux.svg"
echo ""
echo "Tip for PipeWire low-latency monitoring:"
echo "  PIPEWIRE_LATENCY=256/48000 npm start"
