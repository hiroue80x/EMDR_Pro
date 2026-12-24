const { app, BrowserWindow, session, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

function createWindow() {
  const win = new BrowserWindow({
    width: 1300, height: 950,
    backgroundColor: '#000000',
    // 患者ウィンドウを全画面にしても治療者ウィンドウのアニメーションを止めない
    webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false }
  });

  session.defaultSession.setDevicePermissionHandler(() => true);
  session.defaultSession.on('select-hid-device', (event, details, callback) => {
    event.preventDefault();
    if (details.deviceList && details.deviceList.length > 0) {
      callback(details.deviceList[0].deviceId);
    } else { callback(); }
  });
  win.loadFile('index.html');
}

// --- 患者用（眼球運動）ウィンドウ ---
let clientWin = null;
function createClientWindow() {
  clientWin = new BrowserWindow({
    width: 1000, height: 650,
    backgroundColor: '#000000',
    title: 'EMDR - 患者用画面',
    webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false }
  });
  clientWin.loadFile('client.html');
  clientWin.on('closed', () => { clientWin = null; });
}

ipcMain.handle('client-window', (e, action) => {
  if (action === 'open') { if (!clientWin) createClientWindow(); else clientWin.show(); return true; }
  if (action === 'close') { if (clientWin) clientWin.close(); return false; }
  if (action === 'fullscreen') { if (clientWin) clientWin.setFullScreen(!clientWin.isFullScreen()); return; }
  return !!clientWin;
});

// 治療者ウィンドウ → 患者ウィンドウへ描画/表示を中継
ipcMain.on('to-client', (e, msg) => {
  if (clientWin && !clientWin.isDestroyed()) clientWin.webContents.send('client-msg', msg);
});

// クライエント名をファイルシステムに安全な名前へ（パス区切り・親参照を除去）
function safeName(s) {
  return String(s || '').replace(/[\/\\:*?"<>|]/g, '_').replace(/\.\./g, '_').trim() || '未設定';
}

// 保存先フォルダ（Documents/EMDR_Records/<クライエント名>）を用意して返す
function ensureFolder(sub) {
  const base = path.join(app.getPath('documents'), 'EMDR_Records');
  const folder = sub ? path.join(base, safeName(sub)) : base;
  if (!fs.existsSync(folder)) fs.mkdirSync(folder, { recursive: true });
  return folder;
}

ipcMain.handle('save-audio', async (e, buf, name, sub) => {
  const fullPath = path.join(ensureFolder(sub), safeName(name));
  fs.writeFileSync(fullPath, Buffer.from(buf));
  return fullPath;
});

ipcMain.handle('save-log', async (e, content, name, sub) => {
  const fullPath = path.join(ensureFolder(sub), safeName(name));
  fs.writeFileSync(fullPath, content, 'utf8');
  return fullPath;
});

app.whenReady().then(createWindow);

// Dockアイコンクリックや再度の起動時、ウィンドウが無ければ作り直す
app.on('activate', () => {
  const noMainWindow = BrowserWindow.getAllWindows().every(w => w === clientWin);
  if (noMainWindow) createWindow();
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });