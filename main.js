const path = require('path');
const { app, BrowserWindow, ipcMain, Menu, screen, shell } = require('electron');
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
const WIDGET = { width: 156, height: 44, margin: 4 };
const HIDDEN_FLAG = '--hidden'; // 자동 실행 때는 위젯만 띄운다

let win;
let widget;
let quitting = false;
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

// 스크롤바가 생기지 않게 창 높이를 내용에 맞춘다. 화면보다 크면 화면 높이까지만.
function fitWindow(contentHeight) {
  if (!win || win.isDestroyed() || win.isMaximized() || win.isMinimized()) return;
  const bounds = win.getBounds();
  const frame = bounds.height - win.getContentBounds().height;
  const area = screen.getDisplayMatching(bounds).workArea;
  const height = Math.min(Math.ceil(contentHeight) + frame, area.height);
  if (height === bounds.height) return;
  const y = Math.max(area.y, Math.min(bounds.y, area.y + area.height - height));
  win.setBounds({ ...bounds, y, height });
}

function showMain() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

// 주 모니터 작업 영역의 오른쪽 아래(시계 바로 위)에 붙인다.
function placeWidget() {
  if (!widget || widget.isDestroyed()) return;
  const area = screen.getPrimaryDisplay().workArea;
  const { width, height, margin } = WIDGET;
  widget.setBounds({ x: area.x + area.width - width - margin, y: area.y + area.height - height - margin, width, height });
}

function syncWidget() {
  if (!settings.widget) {
    widget?.destroy();
    widget = null;
    return;
  }
  if (widget) return;
  const created = new BrowserWindow({
    width: WIDGET.width,
    height: WIDGET.height,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    title: 'AI 사용량 위젯',
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  widget = created;
  created.setAlwaysOnTop(true, 'screen-saver'); // 다른 창에 가려지지 않게 가장 위 단계
  created.on('closed', () => { if (widget === created) widget = null; });
  created.webContents.on('context-menu', () => {
    Menu.buildFromTemplate([
      { label: '열기', click: showMain },
      { label: '새로고침', click: () => poll() },
      { type: 'separator' },
      { label: '종료', click: () => app.quit() },
    ]).popup({ window: created });
  });
  created.loadFile(path.join(__dirname, 'widget.html'))
    .then(() => {
      if (created.isDestroyed()) return;
      placeWidget();
      created.showInactive();
    })
    .catch((e) => { if (!created.isDestroyed()) console.error(e); });
}

function applyAutoStart() {
  app.setLoginItemSettings({
    openAtLogin: settings.autoStart,
    path: process.execPath,
    args: app.isPackaged ? [HIDDEN_FLAG] : [`"${__dirname}"`, HIDDEN_FLAG],
  });
}

function poll() {
  clearTimeout(pollTimer);
  pending ??= readAll()
    .then((result) => {
      if (settings.alerts) {
        const alert = findAlert(result, seen, settings.repeatMinutes * 60000);
        if (alert) showAlert(alert);
      }
      for (const target of [win, widget]) {
        if (target && !target.isDestroyed()) target.webContents.send('usage:result', result);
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
  pollTimer = setTimeout(poll, settings.pollMinutes * 60000);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showMain);
  app.on('before-quit', () => { quitting = true; });

  app.whenReady().then(() => {
    settings = settingsStore.load(settingsFile());
    applyAutoStart(); // 폴더를 옮겨도 시작프로그램 경로가 따라가게 함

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
      syncWidget();
      applyAutoStart();
      return settings;
    });
    ipcMain.on('window:open', showMain);
    ipcMain.handle('alert:preview', (event, level) => {
      if (!PREVIEW_PERCENT[level]) return;
      const item = { name: '미리보기', label: '주간', percent: PREVIEW_PERCENT[level], resetsAt: Date.now() + 86400000 };
      showAlert({ level, items: [item] });
    });

    ipcMain.on('window:fit', (event, height) => fitWindow(height));

    win = new BrowserWindow({
      width: 420,
      height: Math.min(860, screen.getPrimaryDisplay().workArea.height - 40),
      useContentSize: true,
      autoHideMenuBar: true,
      backgroundColor: '#16171a',
      title: 'AI 사용량',
      show: !process.argv.includes(HIDDEN_FLAG) || !settings.widget,
      webPreferences: { preload: path.join(__dirname, 'preload.js') },
    });
    // 위젯을 쓰는 동안에는 창을 닫아도 숨기기만 한다. 완전 종료는 위젯 우클릭 메뉴.
    win.on('close', (event) => {
      if (quitting || !settings.widget) return;
      event.preventDefault();
      win.hide();
    });
    win.on('closed', () => app.quit());
    win.removeMenu();
    win.loadFile(path.join(__dirname, 'index.html'));

    syncWidget();
    for (const event of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(event, placeWidget);
  });

  app.on('window-all-closed', () => app.quit());
}
