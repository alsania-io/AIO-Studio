const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aioDesktop', Object.freeze({
  getStatus: () => ipcRenderer.invoke('aio-desktop:get-status'),
  startServer: () => ipcRenderer.invoke('aio-desktop:start-server'),
  stopServer: () => ipcRenderer.invoke('aio-desktop:stop-server'),
  restartServer: () => ipcRenderer.invoke('aio-desktop:restart-server'),
  onStatusChange: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('aio-desktop:status', handler);
    return () => ipcRenderer.removeListener('aio-desktop:status', handler);
  },
}));
