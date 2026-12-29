#!/usr/bin/env bash
set -euo pipefail

# One-time environment setup for AIO Studio on Android Termux or proot-distro.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
INSTALL_WIDGET=0

for arg in "$@"; do
  case "$arg" in
    --widget) INSTALL_WIDGET=1 ;;
    -h|--help)
      echo "Usage: bash termux/setup-termux.sh [--widget]"
      echo "  --widget  Install Termux:Widget home-screen shortcuts"
      exit 0
      ;;
  esac
done

detect_env() {
  if [[ -n "${TERMUX_VERSION:-}" ]] || [[ "${PREFIX:-}" == *"com.termux"* ]]; then
    echo "termux"
  elif [[ -n "${PROOT_TMP_DIR:-}" ]] || grep -qi "proot" /proc/1/cmdline 2>/dev/null; then
    echo "proot"
  else
    echo "linux"
  fi
}

ENV_KIND="$(detect_env)"
echo "[AIO Studio] Detected environment: $ENV_KIND"

if [[ "$ENV_KIND" == "termux" ]]; then
  if ! command -v node >/dev/null 2>&1; then
    echo "[AIO Studio] Installing nodejs-lts via Termux pkg..."
    pkg update -y
    pkg install -y nodejs-lts
  fi
  if ! command -v termux-open-url >/dev/null 2>&1; then
    echo "[AIO Studio] Tip: install termux-api for browser auto-open and wake-lock:"
    echo "  pkg install -y termux-api"
  fi
  if [[ ! -d "$HOME/storage" ]]; then
    echo "[AIO Studio] Tip: run 'termux-setup-storage' once to access Android Downloads for project/audio imports."
  fi
else
  if ! command -v node >/dev/null 2>&1; then
    if command -v apt-get >/dev/null 2>&1; then
      echo "[AIO Studio] Installing nodejs via apt-get (Debian/Ubuntu proot)..."
      apt-get update -y
      apt-get install -y nodejs npm
    elif command -v pacman >/dev/null 2>&1; then
      echo "[AIO Studio] Installing nodejs via pacman (Arch proot)..."
      pacman -Sy --noconfirm nodejs npm
    elif command -v apk >/dev/null 2>&1; then
      echo "[AIO Studio] Installing nodejs via apk (Alpine proot)..."
      apk add --no-cache nodejs npm
    else
      echo "[AIO Studio] Please install Node.js 18+ using your distro package manager."
      exit 1
    fi
  fi
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)"
if [[ "$NODE_MAJOR" -lt 18 ]]; then
  echo "[AIO Studio] Node.js 18+ is required (found v$(node -v 2>/dev/null || echo 'none'))."
  exit 1
fi
echo "[AIO Studio] Node.js $(node -v) ready."

if [[ ! -f "$PROJECT_ROOT/dist/index.html" ]]; then
  echo "[AIO Studio] No prebuilt dist/ found."
  if [[ -f "$PROJECT_ROOT/package.json" ]] && command -v npm >/dev/null 2>&1; then
    echo "[AIO Studio] To build from source (needs ~1.5 GB RAM): npm install && npm run build:termux"
  else
    echo "[AIO Studio] Copy the prebuilt dist-termux/ bundle from desktop for instant zero-compile startup."
  fi
else
  echo "[AIO Studio] Prebuilt dist/index.html verified — ready for zero-install startup."
fi

if [[ "$INSTALL_WIDGET" -eq 1 ]]; then
  bash "$SCRIPT_DIR/install-widget.sh"
fi

echo ""
echo "[AIO Studio] Setup complete! Start the app with:"
echo "  bash termux/start-termux.sh"
