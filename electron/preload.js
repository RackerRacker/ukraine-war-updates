// Gives the bundled connection page (electron/connect.html) its three actions. Server pages get nothing.
const { contextBridge, ipcRenderer } = require('electron');

if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('uwu', {
    connect: url => ipcRenderer.invoke('uwu:connect', url),
    useLocal: () => ipcRenderer.invoke('uwu:use-local'),
    retry: () => ipcRenderer.invoke('uwu:retry'),
  });
}
