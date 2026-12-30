const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('offlineTools', {
  snapshot: () => ipcRenderer.invoke('snapshot'),
  build: (ids) => ipcRenderer.invoke('build', ids),
  onBuildProgress: (callback) => ipcRenderer.on('build-progress', (_event, text) => callback(text)),
  openOutDir: () => ipcRenderer.invoke('open-out-dir'),
  chooseOutDir: () => ipcRenderer.invoke('choose-out-dir'),
  reveal: (path) => ipcRenderer.invoke('reveal', path),
});
