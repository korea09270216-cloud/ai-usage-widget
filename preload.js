const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('usage', {
  read: () => ipcRenderer.invoke('usage:read'),
  onResult: (callback) => ipcRenderer.on('usage:result', (event, result) => callback(result)),
  openPage: (key) => ipcRenderer.invoke('usage:open', key),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  preview: (level) => ipcRenderer.invoke('alert:preview', level),
  fit: (height) => ipcRenderer.send('window:fit', height),
  openMain: () => ipcRenderer.send('window:open'),
});
