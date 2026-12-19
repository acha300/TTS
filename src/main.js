const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, shell } = require('electron');
const { readFileSync, writeFileSync } = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');
const { migrateData } = require('./migrate');
const { SpeechEngine } = require('./speech');
const synthetic = require('./synth');
const { STRINGS, translate } = require('./renderer/i18n');

const THEMES = ['system', 'light', 'dark'];
const preferences = { language: 'es', theme: 'system' };
const t = (key, vars) => translate(preferences.language, key, vars);

// PowerShell no puede leer dentro del paquete .asar
const engine = new SpeechEngine(
  path.join(__dirname, 'speech-worker.ps1').replace('app.asar', 'app.asar.unpacked'),
  t,
);
// Los botones de la ventana van sobre la zona de trabajo y usan su mismo color (--surface)
const TITLE_BAR = {
  light: { color: '#f9fafd', symbolColor: '#1a1c3a', height: 36 },
  dark: { color: '#171717', symbolColor: '#f1f1f1', height: 36 },
};
const titleBar = () => TITLE_BAR[nativeTheme.shouldUseDarkColors ? 'dark' : 'light'];
let window = null;
let exportPath = null;

const preferencesFile = () => path.join(app.getPath('userData'), 'preferences.json');

function applyPreferences({ language, theme }) {
  if (Object.hasOwn(STRINGS, language)) preferences.language = language;
  if (THEMES.includes(theme)) preferences.theme = theme;
  // También cambia la barra de título y los diálogos
  nativeTheme.themeSource = preferences.theme;
}

function loadPreferences() {
  let saved = {};
  try { saved = JSON.parse(readFileSync(preferencesFile(), 'utf8')) || {}; } catch {}
  applyPreferences({ language: app.getLocale().startsWith('es') ? 'es' : 'en', ...saved });
}

function createWindow() {
  window = new BrowserWindow({
    width: 1180, height: 800, minWidth: 760, minHeight: 600,
    title: t('title'),
    backgroundColor: titleBar().color,
    titleBarStyle: 'hidden',
    titleBarOverlay: titleBar(),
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
      { label: t('cut'), role: 'cut', enabled: p.editFlags.canCut },
      { label: t('copy'), role: 'copy', enabled: p.editFlags.canCopy },
      { label: t('paste'), role: 'paste', enabled: p.editFlags.canPaste },
      { type: 'separator' },
      { label: t('selectAll'), role: 'selectAll' },
    ]).popup({ window });
  });
  window.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

ipcMain.on('preferences', e => { e.returnValue = { ...preferences }; });
ipcMain.handle('set-preferences', (_e, changes) => {
  applyPreferences(changes);
  writeFileSync(preferencesFile(), JSON.stringify(preferences));
});
ipcMain.handle('voices', async () => {
  // La voz sintética funciona aunque fallen las de Windows
  const windows = await engine.voices().catch(e => { console.error(e); return []; });
  return [...windows, ...synthetic.VOICES];
});
ipcMain.handle('synthesize', async (_e, request) => {
  if (!request.voice?.startsWith('synth:')) return engine.synthesize(request);
  const { audio, words } = await synthetic.synthesize(request);
  return { audio, words };
});
ipcMain.handle('voice-settings', () => shell.openExternal('ms-settings:speech'));

ipcMain.handle('choose-export', async () => {
  const { canceled, filePath } = await dialog.showSaveDialog(window, {
    title: t('saveAudio'),
    defaultPath: path.join(app.getPath('music'), t('fileName') + '.mp3'),
    filters: [{ name: t('mp3'), extensions: ['mp3'] }, { name: t('wav'), extensions: ['wav'] }],
  });
  exportPath = canceled ? null : filePath;
  if (!exportPath) return null;
  return { name: path.basename(exportPath), format: /\.wav$/i.test(exportPath) ? 'wav' : 'mp3' };
});

// La ventana solo puede escribir en el archivo que el usuario acaba de elegir
ipcMain.handle('write-export', async (_e, bytes) => {
  if (!exportPath) throw new Error(t('noFileChosen'));
  const target = exportPath;
  exportPath = null;
  await fs.writeFile(target, Buffer.from(bytes));
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  if (!app.commandLine.hasSwitch('user-data-dir')) {
    try { migrateData(path.join(app.getPath('appData'), 'Texto a voz'), app.getPath('userData')); } catch (e) { console.error(e); }
  }
  app.on('second-instance', () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.whenReady().then(() => { Menu.setApplicationMenu(null); loadPreferences(); createWindow(); });
  nativeTheme.on('updated', () => {
    window?.setTitleBarOverlay(titleBar());
    window?.setBackgroundColor(titleBar().color);
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => engine.stop());
}
