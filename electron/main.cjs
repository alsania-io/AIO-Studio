const { app, BrowserWindow, Menu, Tray, nativeImage, shell, ipcMain } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const HOST = '127.0.0.1';
const PORT = Number.isInteger(Number(process.env.AIO_STUDIO_PORT)) && Number(process.env.AIO_STUDIO_PORT) > 0
  ? Number(process.env.AIO_STUDIO_PORT)
  : 3000;
const APP_URL = `http://${HOST}:${PORT}`;

let mainWindow = null;
let tray = null;
let serverProcess = null;
let serverStatus = 'stopped';
let isQuitting = false;

function getProjectRoot() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'app');
  }
  return path.resolve(__dirname, '..');
}

function getIconPath() {
  const candidates = [
    path.join(getProjectRoot(), 'public', 'pwa-192x192.png'),
    path.join(getProjectRoot(), 'dist', 'pwa-192x192.png'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function setStatus(nextStatus) {
  serverStatus = nextStatus;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('aio-desktop:status', getStatusPayload());
  }
  updateTrayMenu();
}

function getStatusPayload() {
  return {
    status: serverStatus,
    url: APP_URL,
    port: PORT,
    host: HOST,
    platform: process.platform,
    isPackaged: app.isPackaged,
  };
}

async function checkHealth(timeoutMs = 1000) {
  try {
    const res = await fetch(`${APP_URL}/api/health`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForHealth(maxAttempts = 40) {
  for (let i = 0; i < maxAttempts; i += 1) {
    if (await checkHealth(800)) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

function resolveServerEntry() {
  const root = getProjectRoot();
  const expressEntry = path.join(root, 'server.js');
  const staticEntry = path.join(root, 'termux', 'local-server.mjs');
  const distIndex = path.join(root, 'dist', 'index.html');

  if (fs.existsSync(expressEntry) && fs.existsSync(path.join(root, 'node_modules'))) {
    return { script: expressEntry, args: [], mode: 'express' };
  }
  if (fs.existsSync(staticEntry) && fs.existsSync(distIndex)) {
    return { script: staticEntry, args: ['--host', HOST, '--port', String(PORT), '--dist', path.join(root, 'dist')], mode: 'static' };
  }
  return null;
}

async function startLocalServer() {
  if (serverProcess && !serverProcess.killed) {
    if (await checkHealth(800)) {
      setStatus('running');
      return true;
    }
  }
  if (await checkHealth(800)) {
    setStatus('running');
    return true;
  }

  const entry = resolveServerEntry();
  if (!entry) {
    setStatus('error');
    return false;
  }

  setStatus('starting');
  const root = getProjectRoot();
  serverProcess = spawn(process.execPath, [entry.script, ...entry.args], {
    cwd: root,
    shell: false,
    stdio: 'pipe',
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_ENV: 'production',
      HOST,
      PORT: String(PORT),
      PIPEWIRE_LATENCY: process.env.PIPEWIRE_LATENCY || '256/48000',
    },
  });

  serverProcess.once('exit', () => {
    serverProcess = null;
    if (!isQuitting && serverStatus !== 'stopping') {
      setStatus('stopped');
    }
  });

  serverProcess.once('error', () => {
    serverProcess = null;
    setStatus('error');
  });

  const healthy = await waitForHealth(48);
  setStatus(healthy ? 'running' : 'error');
  return healthy;
}

async function stopLocalServer() {
  if (!serverProcess) {
    setStatus('stopped');
    return true;
  }
  setStatus('stopping');
  const proc = serverProcess;
  serverProcess = null;

  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch { /* already exited */ }
      resolve();
    }, 3000);
    proc.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      proc.kill('SIGTERM');
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });

  setStatus('stopped');
  return true;
}

async function restartLocalServer() {
  await stopLocalServer();
  const ok = await startLocalServer();
  if (ok && mainWindow && !mainWindow.isDestroyed()) {
    await mainWindow.loadURL(APP_URL);
  }
  return ok;
}

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isAppOrigin(rawUrl) {
  try {
    return new URL(rawUrl).origin === APP_URL;
  } catch {
    return false;
  }
}

async function showStudioWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
  }
  if (serverStatus !== 'running') {
    await startLocalServer();
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    const currentUrl = mainWindow.webContents.getURL();
    if (!currentUrl || !isAppOrigin(currentUrl)) {
      await mainWindow.loadURL(APP_URL);
    }
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
}

function createWindow() {
  const iconPath = getIconPath();
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#0B0D11',
    title: 'AIO Studio',
    icon: iconPath || undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  // Restrict microphone & MIDI permissions strictly to the local loopback studio origin.
  mainWindow.webContents.session.setPermissionRequestHandler((webContents, permission, callback) => {
    const originUrl = webContents.getURL();
    const allowed = new Set(['media', 'midi', 'midiSysex', 'clipboard-sanitized-write']);
    callback(isAppOrigin(originUrl) && allowed.has(permission));
  });

  // Keep navigation inside the local studio origin; open verified external HTTP(S) links in system browser.
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAppOrigin(targetUrl)) {
      event.preventDefault();
      if (isSafeExternalUrl(targetUrl)) {
        void shell.openExternal(targetUrl);
      }
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Closing the window keeps the app warm in the system tray until Quit is chosen.
  mainWindow.on('close', (event) => {
    if (!isQuitting && tray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(APP_URL);
}

function updateTrayMenu() {
  if (!tray) return;
  const label =
    serverStatus === 'running'
      ? `Server Running (${HOST}:${PORT})`
      : serverStatus === 'starting'
        ? 'Server Starting…'
        : serverStatus === 'stopping'
          ? 'Server Stopping…'
          : serverStatus === 'error'
            ? 'Server Error — Click Restart'
            : 'Server Stopped';

  const loginItem = app.getLoginItemSettings();
  const menu = Menu.buildFromTemplate([
    { label: `AIO Studio — ${label}`, enabled: false },
    { type: 'separator' },
    { label: 'Open Studio', click: () => void showStudioWindow() },
    { label: 'Start Local Server', enabled: serverStatus === 'stopped' || serverStatus === 'error', click: () => void startLocalServer() },
    { label: 'Stop Local Server', enabled: serverStatus === 'running', click: () => void stopLocalServer() },
    { label: 'Restart Server', click: () => void restartLocalServer() },
    { type: 'separator' },
    {
      label: 'Launch on Login',
      type: 'checkbox',
      checked: Boolean(loginItem.openAtLogin),
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
    },
    { type: 'separator' },
    {
      label: 'Quit AIO Studio',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.setToolTip(`AIO Studio (${label})`);
}

function createTray() {
  const iconPath = getIconPath();
  const rawIcon = iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
  const trayIcon = rawIcon.isEmpty() ? rawIcon : rawIcon.resize({ width: 20, height: 20 });
  tray = new Tray(trayIcon);
  tray.on('click', () => void showStudioWindow());
  updateTrayMenu();
}

function registerIpc() {
  ipcMain.handle('aio-desktop:get-status', () => getStatusPayload());
  ipcMain.handle('aio-desktop:start-server', async () => {
    await startLocalServer();
    return getStatusPayload();
  });
  ipcMain.handle('aio-desktop:stop-server', async () => {
    await stopLocalServer();
    return getStatusPayload();
  });
  ipcMain.handle('aio-desktop:restart-server', async () => {
    await restartLocalServer();
    return getStatusPayload();
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    void showStudioWindow();
  });

  app.whenReady().then(async () => {
    registerIpc();
    createTray();
    await startLocalServer();
    createWindow();

    app.on('activate', () => {
      void showStudioWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !tray) {
      app.quit();
    }
  });

  app.on('before-quit', async (event) => {
    if (serverProcess) {
      event.preventDefault();
      isQuitting = true;
      await stopLocalServer();
      app.exit(0);
    }
  });
}
