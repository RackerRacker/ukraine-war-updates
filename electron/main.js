// Desktop app entry point (Windows and macOS): runs the dashboard server in-process and shows it in a window.
const { app, BrowserWindow, shell, Menu } = require('electron');
const path = require('path');

const isMac = process.platform === 'darwin';

// Caches, settings and saved briefings go to the per-user app-data folder, not the read-only install folder:
//   Windows: %APPDATA%\ukraine-war-updates\data
//   macOS:   ~/Library/Application Support/ukraine-war-updates/data
process.env.UWU_DATA_DIR = path.join(app.getPath('userData'), 'data');
// Windows only shows desktop notifications for an app with an ID; match the installer's appId.
if (process.platform === 'win32') app.setAppUserModelId('local.ukrainewarupdates.app');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let win = null;
  let origin = null;

  function createWindow() {
    win = new BrowserWindow({
      width: 1440, height: 920, minWidth: 380, minHeight: 500,
      title: 'Ukraine War Updates',
      backgroundColor: '#0e1116',
      icon: path.join(__dirname, 'icon.png'), // macOS uses the bundle icon instead
      autoHideMenuBar: true,
      show: false,
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    win.once('ready-to-show', () => win.show());

    // Every external link opens in the user's normal browser, never inside the app window.
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (e, url) => {
      if (!url.startsWith(origin)) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); }
    });

    win.loadURL(origin + '/');
    win.on('closed', () => { win = null; });
  }

  function buildMenu() {
    const extras = [
      { label: 'Open data folder', click: () => shell.openPath(process.env.UWU_DATA_DIR) },
      { label: 'DeepStateMap', click: () => shell.openExternal('https://deepstatemap.live') },
    ];
    const view = { label: 'View', submenu: [{ role: 'reload' }, { role: 'forceReload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] };
    Menu.setApplicationMenu(Menu.buildFromTemplate(isMac ? [
      { role: 'appMenu' },        // About, Hide, Quit (⌘Q)…
      { role: 'editMenu' },       // ⌘C / ⌘V / ⌘A in text fields such as the API-key box
      view,
      { role: 'windowMenu' },
      { role: 'help', submenu: extras },
    ] : [
      { label: 'File', submenu: [{ role: 'quit' }] },
      { role: 'editMenu' },
      view,
      { label: 'Help', submenu: extras },
    ]));
  }

  app.on('second-instance', () => {
    if (!win) return createWindow();
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(async () => {
    const { start } = require('../server'); // after ready: settings uses safeStorage (Keychain on macOS)
    const port = await start(0); // any free port, bound to 127.0.0.1
    origin = `http://127.0.0.1:${port}`;
    buildMenu();
    createWindow();
  });

  // macOS convention: closing the window keeps the app in the Dock; clicking the Dock icon reopens it.
  app.on('activate', () => { if (origin && !win) createWindow(); });
  app.on('window-all-closed', () => { if (!isMac) app.quit(); });
}
