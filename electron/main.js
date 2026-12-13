// Desktop app entry point (Windows and macOS). Either runs the dashboard server in-process and shows it
// in a window, or, once connected to a server (File → Connect to a server…), shows that server instead.
const { app, BrowserWindow, shell, Menu, ipcMain, net } = require('electron');
const fs = require('fs');
const path = require('path');

const isMac = process.platform === 'darwin';

// Caches, settings and saved briefings go to the per-user app-data folder, not the read-only install folder:
//   Windows: %APPDATA%\ukraine-war-updates\data
//   macOS:   ~/Library/Application Support/ukraine-war-updates/data
process.env.UWU_DATA_DIR = path.join(app.getPath('userData'), 'data');
// Windows only shows desktop notifications for an app with an ID; match the installer's appId.
if (process.platform === 'win32') app.setAppUserModelId('local.ukrainewarupdates.app');

// The server to open instead of running locally: { url }, or no file.
const SERVER_FILE = path.join(app.getPath('userData'), 'server.json');
function savedServer() {
  try { return new URL(JSON.parse(fs.readFileSync(SERVER_FILE, 'utf8')).url).origin; } catch { return null; }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let win = null;
  let origin = null;            // what the window shows: the local server or the remote one
  const remote = savedServer(); // null: run the server on this computer

  function createWindow() {
    win = new BrowserWindow({
      width: 1440, height: 920, minWidth: 380, minHeight: 500,
      title: 'Ukraine War Updates',
      backgroundColor: '#0e1116',
      icon: path.join(__dirname, 'icon.png'), // macOS uses the bundle icon instead
      autoHideMenuBar: true,
      show: false,
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload: path.join(__dirname, 'preload.js') },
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
    // A server that can't be reached: show the connection page with the error, rather than a blank window.
    win.webContents.on('did-fail-load', (e, code, description, url, isMainFrame) => {
      if (isMainFrame && code !== -3 && url.startsWith(origin)) showConnect(`Couldn't reach ${origin} (${description}).`);
    });

    win.loadURL(origin + '/');
    win.on('closed', () => { win = null; });
  }

  function showConnect(error = '') {
    if (!win) createWindow();
    win.loadFile(path.join(__dirname, 'connect.html'), { query: { url: remote || '', error } });
  }

  // Only the bundled connection page (a file: page) may change which server the app opens.
  const fromConnectPage = e => e.senderFrame?.url.startsWith('file:');
  ipcMain.handle('uwu:connect', async (e, input) => {
    if (!fromConnectPage(e)) return { error: 'Not allowed.' };
    let url;
    try { url = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input); } catch { return { error: 'That isn’t a valid address.' }; }
    try {
      const r = await net.fetch(url.origin + '/healthz', { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`it answered HTTP ${r.status}`);
      if (!(await r.json()).ok) throw new Error('it isn’t a Ukraine War Updates server');
    } catch (err) {
      return { error: `Couldn't reach a Ukraine War Updates server at ${url.origin}: ${err.message}. Check the address, and that Tailscale is on.` };
    }
    fs.writeFileSync(SERVER_FILE, JSON.stringify({ url: url.origin }));
    app.relaunch(); app.exit(0);
  });
  ipcMain.handle('uwu:use-local', e => {
    if (!fromConnectPage(e)) return;
    fs.rmSync(SERVER_FILE, { force: true });
    app.relaunch(); app.exit(0);
  });
  ipcMain.handle('uwu:retry', e => { if (fromConnectPage(e) && win) win.loadURL(origin + '/'); });

  function buildMenu() {
    const connect = [
      { label: 'Connect to a server…', click: () => showConnect() },
      ...(remote ? [{ label: 'Run on this computer instead', click: () => { fs.rmSync(SERVER_FILE, { force: true }); app.relaunch(); app.exit(0); } }] : []),
    ];
    const extras = [
      ...(remote ? [] : [
        { label: 'Use on your phone…', click: () => win ? win.loadURL(origin + '/#phone') : createWindow() },
        { label: 'Open data folder', click: () => shell.openPath(process.env.UWU_DATA_DIR) },
      ]),
      { label: 'DeepStateMap', click: () => shell.openExternal('https://deepstatemap.live') },
    ];
    const view = { label: 'View', submenu: [{ role: 'reload' }, { role: 'forceReload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] };
    Menu.setApplicationMenu(Menu.buildFromTemplate(isMac ? [
      { role: 'appMenu' },        // About, Hide, Quit (⌘Q)…
      { label: 'File', submenu: connect },
      { role: 'editMenu' },       // ⌘C / ⌘V / ⌘A in text fields such as the API-key box
      view,
      { role: 'windowMenu' },
      { role: 'help', submenu: extras },
    ] : [
      { label: 'File', submenu: [...connect, { type: 'separator' }, { role: 'quit' }] },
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
    if (remote) {
      origin = remote; // the server keeps the data and writes the briefings; nothing runs here
    } else {
      const { start } = require('../server'); // after ready: settings uses safeStorage (Keychain on macOS)
      const port = await start(0); // any free port, bound to 127.0.0.1
      origin = `http://127.0.0.1:${port}`;
    }
    buildMenu();
    createWindow();
  });

  // macOS convention: closing the window keeps the app in the Dock; clicking the Dock icon reopens it.
  app.on('activate', () => { if (origin && !win) createWindow(); });
  app.on('window-all-closed', () => { if (!isMac) app.quit(); });
}
