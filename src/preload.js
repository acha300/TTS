const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  voices: () => ipcRenderer.invoke('voices'),
  synthesize: request => ipcRenderer.invoke('synthesize', request),
  openVoiceSettings: () => ipcRenderer.invoke('voice-settings'),
  chooseExport: () => ipcRenderer.invoke('choose-export'),
  writeExport: bytes => ipcRenderer.invoke('write-export', bytes),
});
