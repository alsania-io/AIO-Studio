#!/bin/sh
set -eu
ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
if [ -n "${AIO_STUDIO_ROOT:-}" ]; then
  STUDIO="$AIO_STUDIO_ROOT"
elif [ -f "$ROOT/../src/utils/music.ts" ]; then
  STUDIO="$(CDPATH= cd -- "$ROOT/.." && pwd)"
else
  STUDIO="$ROOT/../AIO-Studio"
fi
if [ -n "${ESBUILD:-}" ]; then
  ESB="$ESBUILD"
elif [ -x "$STUDIO/node_modules/.bin/esbuild" ]; then
  ESB="$STUDIO/node_modules/.bin/esbuild"
elif command -v esbuild >/dev/null 2>&1; then
  ESB="$(command -v esbuild)"
else
  echo "Error: esbuild not found. Install dependencies in $STUDIO or set ESBUILD." >&2
  exit 1
fi
mkdir -p "$ROOT/vendor"
for pair in \
  "src/utils/midi.ts:midi.js" \
  "src/utils/lyricToolkit.ts:lyric.js" \
  "src/data/demoProject.ts:demo.js" \
  "src/data/voices.ts:voices.js" \
  "src/utils/music.ts:music.js"
do
  src="${pair%%:*}"
  out="${pair##*:}"
  "$ESB" "$STUDIO/$src" --bundle --format=esm --platform=node --outfile="$ROOT/vendor/$out"
done
