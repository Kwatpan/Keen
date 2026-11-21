const { app, BrowserWindow, dialog, ipcMain, Menu } = require('electron');
const path = require('path');
const { openDb, createRepo } = require('./storage/db');
const { importLegacyJson } = require('./storage/migrate-json');
const { registerIpc } = require('./storage/ipc');

if (app.commandLine.hasSwitch('seed-dashboard') && !app.isPackaged) {
  app.setPath('userData', path.join(app.getPath('temp'), 'keen-dashboard-seed-profile'));
}

const legacyFile = () => path.join(app.getPath('userData'), 'tasks.json');
let win = null;
let db = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1100, height: 760, minWidth: 560, minHeight: 520,
    title: app.commandLine.hasSwitch('seed-dashboard') ? 'Keen — Dashboard seed (temporary)' : 'Keen',
    icon: path.join(__dirname, 'keen-icon', 'windows', 'icon.ico'),
    backgroundColor: '#F4F6F9',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  Menu.setApplicationMenu(null);
  const loadOptions = app.commandLine.hasSwitch('seed-dashboard')
    ? { query: { 'seed-dashboard': '1' } }
    : undefined;
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'), loadOptions);
}

function startStorage() {
  const seedMode = app.commandLine.hasSwitch('seed-dashboard');
  db = seedMode
    ? require('./storage/seed-dashboard').createSeededDatabase()
    : openDb(app.getPath('userData'));
  const repo = createRepo(db);
  if (!seedMode) {
    try {
      const result = importLegacyJson(db, repo, legacyFile());
      if (result.found) console.log('Imported legacy tasks.json:', result);
    } catch (e) {
      // The old file is left untouched if the import fails, so nothing is lost.
      console.error('Legacy import failed:', e);
    }
  }
  registerIpc(ipcMain, repo, {
    dialog,
    documentsPath: app.getPath('documents'),
    getWindow: () => win && !win.isDestroyed() ? win : null,
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    if (app.commandLine.hasSwitch('seed-dashboard') && app.isPackaged) {
      dialog.showErrorBox('Dashboard preview unavailable', 'Sample data mode is available only in the development checkout.');
      app.quit();
      return;
    }
    startStorage();
    createWindow();
  });
  app.on('before-quit', () => { if (db) db.close(); });
  app.on('window-all-closed', () => app.quit());
}
