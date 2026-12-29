#!/usr/bin/env bash
set -euo pipefail

# Install one-tap Termux:Widget shortcuts into ~/.shortcuts/
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SHORTCUT_DIR="$HOME/.shortcuts"

mkdir -p "$SHORTCUT_DIR"

ESCAPED_DIR="$(printf '%q' "$SCRIPT_DIR")"

cat >"$SHORTCUT_DIR/AIO-Studio.sh" <<EOF
#!/usr/bin/env bash
bash ${ESCAPED_DIR}/start-termux.sh --bg
EOF

cat >"$SHORTCUT_DIR/Stop-AIO-Studio.sh" <<EOF
#!/usr/bin/env bash
bash ${ESCAPED_DIR}/stop-termux.sh
EOF

chmod +x "$SHORTCUT_DIR/AIO-Studio.sh" "$SHORTCUT_DIR/Stop-AIO-Studio.sh"

echo "[AIO Studio] Installed Termux:Widget shortcuts:"
echo "  Start: $SHORTCUT_DIR/AIO-Studio.sh"
echo "  Stop:  $SHORTCUT_DIR/Stop-AIO-Studio.sh"
echo ""
echo "Tip: install the Termux:Widget app (from F-Droid) and add the widget to your Android home screen."
