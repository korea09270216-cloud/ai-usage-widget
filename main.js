const path = require('path');
const { app, BrowserWindow, ipcMain, screen, shell } = require('electron');
const { readAll } = require('./usage');
const { findAlert } = require('./alerts');
const settingsStore = require('./settings');

// 사용량 확인 · 초기화권 사용은 각 서비스의 웹 화면에서 한다.
const USAGE_URLS = {
  claude: 'https://claude.ai/new#settings/usage',
  codex: 'https://chatgpt.com/codex/settings/usage',
};
const POPUP_WIDTH = 400;
const PREVIEW_PERCENT = { 1: 90, 2: 95, 3: 100 };

let win;
let popup;
let popupTimer;
let pollTimer;
let pending; // 조회가 겹치지 않게 진행 중인 요청을 재사용
let settings;
const seen = new Map(); // 한도별로 이미 알린 단계

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

function closePopup() {
  clearTimeout(popupTimer);
  if (popup && !popup.isDestroyed()) popup.destroy();
  popup = null;
}

// 화면 가운데에 작게 띄운다. 입력 중인 창의 포커스는 가져오지 않는다.
function showAlert(alert) {
  closePopup();
  const created = new BrowserWindow({
    width: POPUP_WIDTH,
    height: 120,
    useContentSize: true,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    title: '사용량 알림',
  });
  popup = created;
  const seconds = settings.displaySeconds;
  created.loadFile(path.join(__dirname, 'popup.html'), { query: { alert: JSON.stringify({ ...alert, seconds }) } })
    .then(async () => {
      const height = await created.webContents.executeJavaScript('document.getElementById("card").offsetHeight');
      if (created.isDestroyed()) return;
      const area = screen.getPrimaryDisplay().workArea;
      created.setBounds({
        x: Math.round(area.x + (area.width - POPUP_WIDTH) / 2),
        y: Math.round(area.y + (area.height - height) / 2),
        width: POPUP_WIDTH,
        height,
      });
      created.showInactive();
      popupTimer = setTimeout(closePopup, seconds * 1000);
    })
    .catch((e) => { if (!created.isDestroyed()) console.error(e); }); // 뜨는 중에 새 알림으로 교체된 경우는 무시
}

function poll() {
  clearTimeout(pollTimer);
  pending ??= readAll()
    .then((result) => {
      if (settings.alerts) {
        const alert = findAlert(result, seen, settings.repeatMinutes * 60000);
        if (alert) showAlert(alert);
      }
      return result;
    })
    .finally(() => {
      pending = null;
      schedulePoll();
    });
  return pending;
}

function schedulePoll() {
  clearTimeout(pollTimer);
  pollTimer = setTimeout(async () => {
    const result = await poll();
    if (win && !win.isDestroyed()) win.webContents.send('usage:result', result);
  }, settings.pollMinutes * 60000);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(() => {
    settings = settingsStore.load(settingsFile());

    ipcMain.handle('usage:read', () => poll());
    ipcMain.handle('usage:open', (event, key) => {
      if (Object.hasOwn(USAGE_URLS, key)) return shell.openExternal(USAGE_URLS[key]);
    });
    ipcMain.handle('settings:get', () => settings);
    ipcMain.handle('settings:save', (event, raw) => {
      settings = settingsStore.save(settingsFile(), raw);
      if (!settings.alerts) {
        seen.clear();
        closePopup();
      }
      if (!pending) schedulePoll();
      return settings;
    });
    ipcMain.handle('alert:preview', (event, level) => {
      if (!PREVIEW_PERCENT[level]) return;
      const item = { name: '미리보기', label: '주간', percent: PREVIEW_PERCENT[level], resetsAt: Date.now() + 86400000 };
      showAlert({ level, items: [item] });
    });

    win = new BrowserWindow({
      width: 380,
      height: 680,
      useContentSize: true,
      autoHideMenuBar: true,
      backgroundColor: '#16171a',
      title: 'AI 사용량',
      webPreferences: { preload: path.join(__dirname, 'preload.js') },
    });
    win.on('closed', () => app.quit());
    win.removeMenu();
    win.loadFile(path.join(__dirname, 'index.html'));
  });

  app.on('window-all-closed', () => app.quit());
}
