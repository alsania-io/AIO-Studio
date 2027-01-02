# AIO Studio — Local Mobile App (Termux & proot-distro)

Run **AIO Studio** locally on Android using **Termux** or **proot-distro** (Debian, Ubuntu, Arch, or Alpine) with zero bloat and full mobile browser / PWA support.

## Why It Runs Great on `127.0.0.1`

Android Chrome and Chromium treat `http://127.0.0.1:3000` as a **Secure Context**, so everything works locally without SSL certificates:
- **Installable PWA** ("Add to Home Screen" standalone app experience)
- **IndexedDB storage**, Trash/restore, and local audio blob persistence
- **Secret Store (AES-256-GCM Web Crypto)** and full settings backup/restore
- **Web Audio synthesis engine**, piano roll, pitch editor, MIDI & WAV export
- **MediaRecorder** microphone capture (where supported by your Android browser)

## Option 1 — Portable Lite Bundle (Recommended, Zero `npm install`)

Build the self-contained bundle once on a desktop or CI machine:

```bash
npm run build:termux
```

This creates `dist-termux/` containing only `dist/`, `termux/`, `server.js`, and this guide — **no `node_modules/`** and **no secrets**.

Copy `dist-termux/` onto your Android phone (for example `~/aio-studio`), then in **Termux** run:

```bash
pkg update && pkg install -y nodejs-lts termux-api
cd ~/aio-studio
bash termux/start-termux.sh
```

Your browser opens automatically to **`http://127.0.0.1:3000`**, and `termux-wake-lock` keeps Android from pausing the server while you switch apps.

> **One-time tip:** Run `termux-setup-storage` in Termux so Android's `Download/` folder is accessible at `~/storage/shared/Download` for project/audio imports and backups.

## Option 2 — Running Inside `proot-distro` (Ubuntu / Debian / Arch)

Inside your `proot-distro` shell (for example `proot-distro login ubuntu`):

```bash
cd ~/aio-studio
bash termux/setup-termux.sh
bash termux/start-termux.sh
```

`proot-distro` shares Android's loopback interface (`127.0.0.1`), so open **`http://127.0.0.1:3000`** in Android Chrome/Firefox to use the app normally.

If you want to compile from source inside Termux or `proot-distro`:

```bash
npm install
npm run build:termux
```

*(Note: compiling Vite 8 / Tailwind v4 directly on a phone needs ~1.5 GB free RAM. Using a prebuilt `dist-termux/` bundle skips compilation and runs the lite server in ~20 MB RAM.)*

## One-Tap Android Home Screen Launch (Termux:Widget)

Install **Termux:Widget** (from F-Droid), then run:

```bash
bash termux/install-widget.sh
```

Add the Termux widget to your home screen to tap **AIO-Studio.sh** (starts in background and opens the app) or **Stop-AIO-Studio.sh** (stops the server and releases wake-lock).

## Launcher Options

```bash
bash termux/start-termux.sh                 # Lite mode (default, zero deps, 127.0.0.1:3000)
bash termux/start-termux.sh --bg            # Run in background (stop with stop-termux.sh)
bash termux/start-termux.sh --port 3030     # Custom port
bash termux/start-termux.sh --no-open       # Don't auto-launch browser
bash termux/start-termux.sh --no-wakelock   # Skip termux-wake-lock
bash termux/start-termux.sh --full          # Full Express server.js (/api/* routes)
bash termux/start-termux.sh --lan           # Bind 0.0.0.0 for LAN (disables Secure Context on LAN IP)
```

To stop a background server:

```bash
bash termux/stop-termux.sh
```

Or use the included Makefile targets: `make termux-setup`, `make termux-build`, `make termux-start`, `make termux-stop`, `make termux-widget`.

## Full Mode (`/api/*`) vs Lite Mode

- **Lite mode (default, `--lite`)**: Uses `termux/local-server.mjs` (Node built-ins only, ~20 MB RAM). Ideal for phones and tablets — all client-side features, IndexedDB, Secret Store, Web Audio, offline lyric toolkit, Role Skills, and direct browser-accessible local AI endpoints (e.g. Ollama/llama.cpp on `127.0.0.1:11434`) work immediately.
- **Full mode (`--full`)**: Runs Express `server.js` (requires `node_modules/` installed) and enables `/api/*` server proxies for Gemini (`GEMINI_API_KEY` in `.env`), the 25-provider official BYOK vault, `@alsania-io/ai-router` capability routing, and local ACE-Step (`http://127.0.0.1:8001`).

## Security Defaults

- Both `local-server.mjs` and `start-termux.sh` bind strictly to **`127.0.0.1`** so the server is never exposed to public Wi-Fi unless you explicitly pass `--lan`.
- Static file serving confines every request strictly inside `dist/` and blocks directory traversal and malformed paths.
- API keys never leave your device in lite mode and remain protected inside the browser Secret Store (AES-256-GCM).
