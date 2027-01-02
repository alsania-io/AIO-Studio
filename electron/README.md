# AIO Studio Desktop (Electron + System Tray)

Package **AIO Studio** as a double-clickable desktop application for Linux (`.AppImage` / `.deb`), macOS (`.dmg`), and Windows (`.exe` installer). End users never need to open a terminal—launching the app automatically starts the local loopback server (`127.0.0.1:3000`), opens the studio window, and places Start/Stop/Restart/Quit controls in the system tray.

## Run Locally (One-Time Setup)

From the repository root:

```bash
npm run build
cd electron && npm install && npm start
```

Or use `make electron-dev`.

## Build Installers

```bash
npm run build
npm run electron:build
```

Platform-specific targets inside `electron/`:
- `npm run dist:linux` — builds `.AppImage` and `.deb`
- `npm run dist:mac` — builds `.dmg`
- `npm run dist:win` — builds Windows NSIS installer

Built packages are written to `electron/release/`.

## Security Defaults

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`
- Spawns the local server with `shell: false` and `ELECTRON_RUN_AS_NODE=1` bound strictly to `127.0.0.1`
- Microphone and MIDI permissions are granted solely to the local loopback studio origin
- External links open in the system browser only for `http:` / `https:` URLs
