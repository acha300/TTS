const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { SpeechEngine } = require('./speech');

// PowerShell no puede leer dentro del paquete .asar
const engine = new SpeechEngine(
  path.join(__dirname, 'speech-worker.ps1').replace('app.asar', 'app.asar.unpacked'),
);
let window = null;
let exportPath = null;

function createWindow() {
  window = new BrowserWindow({
    width: 1120, height: 780, minWidth: 720, minHeight: 520,
    title: 'Texto a voz',
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  window.once('ready-to-show', () => window.show());
  window.on('closed', () => { window = null; });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', e => e.preventDefault());
  window.webContents.on('context-menu', (_e, p) => {
    if (!p.isEditable && !p.selectionText) return;
    Menu.buildFromTemplate([
      { label: 'Cortar', role: 'cut', enabled: p.editFlags.canCut },
      { label: 'Copiar', role: 'copy', enabled: p.editFlags.canCopy },
      { label: 'Pegar', role: 'paste', enabled: p.editFlags.canPaste },
      { type: 'separator' },
      { label: 'Seleccionar todo', role: 'selectAll' },
    ]).popup({ window });
  });
  window.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

ipcMain.handle('voices', () => engine.voices());
ipcMain.handle('synthesize', (_e, request) => engine.synthesize(request));
ipcMain.handle('voice-settings', () => shell.openExternal('ms-settings:speech'));

ipcMain.handle('choose-export', async () => {
  const { canceled, filePath } = await dialog.showSaveDialog(window, {
    title: 'Guardar audio',
    defaultPath: path.join(app.getPath('music'), 'texto-a-voz.mp3'),
    filters: [{ name: 'Audio MP3', extensions: ['mp3'] }, { name: 'Audio WAV', extensions: ['wav'] }],
  });
  exportPath = canceled ? null : filePath;
  if (!exportPath) return null;
  return { name: path.basename(exportPath), format: /\.wav$/i.test(exportPath) ? 'wav' : 'mp3' };
});

// La ventana solo puede escribir en el archivo que el usuario acaba de elegir
ipcMain.handle('write-export', async (_e, bytes) => {
  if (!exportPath) throw new Error('No hay ningún archivo elegido.');
  const target = exportPath;
  exportPath = null;
  await fs.writeFile(target, Buffer.from(bytes));
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.whenReady().then(() => { Menu.setApplicationMenu(null); createWindow(); });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => engine.stop());
}
