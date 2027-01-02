#!/usr/bin/env bash
set -euo pipefail

# Install double-clickable Start/Stop launchers on Linux and macOS.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

chmod +x "$SCRIPT_DIR/start-aio-studio.sh" \
         "$SCRIPT_DIR/stop-aio-studio.sh" \
         "$SCRIPT_DIR/Start-AIO-Studio.command" \
         "$SCRIPT_DIR/Stop-AIO-Studio.command" 2>/dev/null || true

UNAME="$(uname -s 2>/dev/null || echo Linux)"

if [ "$UNAME" = "Linux" ]; then
  APP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
  ICON_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/scalable/apps"
  mkdir -p "$APP_DIR" "$ICON_DIR"

  cp "$PROJECT_ROOT/public/icon.svg" "$ICON_DIR/aio-studio.svg"

  cat > "$APP_DIR/aio-studio-start.desktop" <<EOF
[Desktop Entry]
Name=Start AIO Studio
Comment=Launch local AIO Studio workstation (no terminal needed)
Exec="$SCRIPT_DIR/start-aio-studio.sh"
Terminal=false
Type=Application
Categories=AudioVideo;Audio;Music;Sequencer;
Icon=aio-studio
StartupWMClass=aio-studio
EOF

  cat > "$APP_DIR/aio-studio-stop.desktop" <<EOF
[Desktop Entry]
Name=Stop AIO Studio
Comment=Stop the running local AIO Studio background server
Exec="$SCRIPT_DIR/stop-aio-studio.sh"
Terminal=false
Type=Application
Categories=AudioVideo;Audio;Music;Utility;
Icon=process-stop
EOF

  chmod +x "$APP_DIR/aio-studio-start.desktop" "$APP_DIR/aio-studio-stop.desktop"

  if [ -d "$HOME/Desktop" ]; then
    cp "$APP_DIR/aio-studio-start.desktop" "$HOME/Desktop/Start-AIO-Studio.desktop"
    cp "$APP_DIR/aio-studio-stop.desktop" "$HOME/Desktop/Stop-AIO-Studio.desktop"
    chmod +x "$HOME/Desktop/Start-AIO-Studio.desktop" "$HOME/Desktop/Stop-AIO-Studio.desktop"
  fi

  if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database "$APP_DIR" || true
  fi

  echo "Installed Start AIO Studio and Stop AIO Studio launchers."
else
  echo "Launchers are executable under: $SCRIPT_DIR"
  echo "Double-click Start-AIO-Studio.command / Stop-AIO-Studio.command in Finder."
fi
