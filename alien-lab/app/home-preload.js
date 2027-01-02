const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('H', {
  recent: () => ipcRenderer.invoke('home:recent'),
  open: (p) => ipcRenderer.invoke('home:open', p),
  newProject: () => ipcRenderer.invoke('home:new'),
  openDialog: () => ipcRenderer.invoke('home:dialog'),
  version: () => ipcRenderer.invoke('home:version'),
  forget: (p) => ipcRenderer.invoke('home:forget', p),
});
