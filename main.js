const { app, BrowserWindow, WebContentsView, ipcMain, dialog, clipboard, session } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');

const SIDE = 240, TOP = 150;
const UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
const URLS = { tt: 'https://www.tiktok.com/tiktokstudio/upload', sp: 'https://banhang.shopee.vn/', fb: 'https://www.facebook.com/reels/create' };
const NAMES = { tt: 'TikTok', sp: 'Shopee', fb: 'Fanpage' };

let win, state, sel = null, video = '';
const views = {};
const stateFile = () => path.join(app.getPath('userData'), 'state.json');
const today = () => new Date().toLocaleDateString('sv-SE');

function load() {
  let s = null;
  try { s = JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch (e) {}
  if (!s || !Array.isArray(s.ch)) {
    s = { date: today(), sel: 'tt1', ch: ['tt', 'sp', 'fb'].map(p => ({ id: p + '1', p, name: NAMES[p] + ' 1', url: URLS[p], cap: '', tags: '', done: false })) };
  }
  if (s.date !== today()) { s.date = today(); s.ch.forEach(c => c.done = false); }
  return s;
}
function save() { try { fs.writeFileSync(stateFile(), JSON.stringify(state)); } catch (e) {} }

// Chuyển dữ liệu và phiên đăng nhập từ bản thử cũ (nếu có)
function migrate() {
  try {
    const old = path.join(app.getPath('appData'), 'dang-video-12-kenh');
    if (!fs.existsSync(stateFile()) && fs.existsSync(path.join(old, 'state.json'))) fs.cpSync(old, app.getPath('userData'), { recursive: true });
  } catch (e) {}
}

function layout() {
  if (!win) return;
  const [w, h] = win.getContentSize();
  for (const id in views) views[id].setBounds({ x: SIDE, y: TOP, width: Math.max(w - SIDE, 100), height: Math.max(h - TOP, 100) });
}

function show(id) {
  const c = state.ch.find(x => x.id === id);
  for (const k in views) views[k].setVisible(c ? k === id : false);
  if (!c) { sel = null; return; }
  sel = id; state.sel = id; save();
  if (!views[id]) {
    const v = new WebContentsView({ webPreferences: { partition: 'persist:' + id } });
    v.webContents.session.setUserAgent(UA);
    v.webContents.setWindowOpenHandler(({ url }) => { v.webContents.loadURL(url); return { action: 'deny' }; });
    win.contentView.addChildView(v);
    views[id] = v;
    layout();
    v.webContents.loadURL(c.url);
  }
  views[id].setVisible(true);
}

ipcMain.handle('get', () => ({ state, video }));
ipcMain.handle('set', (e, s) => { state = s; save(); });
ipcMain.handle('select', (e, id) => show(id));
ipcMain.handle('copy', (e, t) => clipboard.writeText(t));
ipcMain.handle('reload', (e, id, url) => { const v = views[id]; if (v) v.webContents.loadURL(url); });
ipcMain.handle('ver', () => app.getVersion());
ipcMain.handle('remove', async (e, id) => {
  const v = views[id];
  if (v) { win.contentView.removeChildView(v); v.webContents.close(); delete views[id]; }
  if (sel === id) sel = null;
  try { await session.fromPartition('persist:' + id).clearStorageData(); } catch (e) {}
});
ipcMain.handle('pick', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'webm', 'mkv'] }] });
  if (!r.canceled && r.filePaths[0]) video = r.filePaths[0];
  return video;
});
ipcMain.handle('inject', async () => {
  const v = views[sel];
  if (!v) return 'no-tab';
  if (!video) return 'no-video';
  const d = v.webContents.debugger;
  try {
    if (!d.isAttached()) d.attach('1.3');
    const { root } = await d.sendCommand('DOM.getDocument', { depth: -1, pierce: true });
    const { nodeIds } = await d.sendCommand('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'input[type=file]' });
    if (!nodeIds.length) return 'no-input';
    await d.sendCommand('DOM.setFileInputFiles', { files: [video], nodeId: nodeIds[0] });
    return 'ok';
  } catch (e) { return 'error'; }
});

// Cập nhật online qua GitHub Releases
const send = d => { if (win && !win.isDestroyed()) win.webContents.send('upd', d); };
autoUpdater.autoDownload = false;
autoUpdater.on('checking-for-update', () => send({ t: 'checking' }));
autoUpdater.on('update-available', i => send({ t: 'available', v: i.version }));
autoUpdater.on('update-not-available', () => send({ t: 'none' }));
autoUpdater.on('download-progress', p => send({ t: 'progress', pct: Math.round(p.percent) }));
autoUpdater.on('update-downloaded', i => send({ t: 'ready', v: i.version }));
autoUpdater.on('error', e => send({ t: 'error', m: String((e && e.message) || e).slice(0, 120) }));
ipcMain.handle('upd:check', () => { if (!app.isPackaged) return send({ t: 'dev' }); autoUpdater.checkForUpdates().catch(() => {}); });
ipcMain.handle('upd:download', () => autoUpdater.downloadUpdate().catch(() => {}));
ipcMain.handle('upd:install', () => autoUpdater.quitAndInstall());

app.whenReady().then(() => {
  migrate();
  state = load();
  win = new BrowserWindow({ width: 1400, height: 900, title: 'Ken Upload', icon: path.join(__dirname, 'assets', 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  win.setMenuBarVisibility(false);
  win.loadFile('index.html');
  win.on('resize', layout);
  win.webContents.once('did-finish-load', () => {
    show(state.sel);
    if (app.isPackaged) setTimeout(() => autoUpdater.checkForUpdates().catch(() => {}), 5000);
  });
});
app.on('window-all-closed', () => app.quit());
