import { app, BrowserWindow, dialog, ipcMain, nativeTheme, net, protocol, shell } from 'electron';
import { mkdir } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cacheDir, getOutDir, historyFile, setOutDir } from '../lib/config.js';
import { buildSetup, describeTools, isSetupPath } from '../lib/setup.js';
import { getTool } from '../lib/tools.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public', import.meta.url));
const ICON = fileURLToPath(new URL('../assets/icon.ico', import.meta.url));
const ORIGIN = 'app://offline-tools';

// 화면 파일은 app:// 로만 내보낸다. ES 모듈 import 가 file:// 보다 안정적이다.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const APP_ID = 'offline-tools';
const APP_NAME = 'Offline Tools';

if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId(APP_ID);

// 작업 표시줄 이름과 고정 후 실행 명령. 없으면 Windows 가 electron.exe 의 "Electron" 을 보여 주고,
// 고정한 아이콘은 앱 폴더 없이 electron.exe 만 띄운다.
function setTaskbarDetails(window) {
  if (process.platform !== 'win32') return;
  const relaunchCommand = app.isPackaged
    ? `"${process.execPath}"`
    : `"${process.execPath}" "${app.getAppPath()}"`;
  window.setAppDetails({
    appId: APP_ID,
    appIconPath: ICON,
    appIconIndex: 0,
    relaunchCommand,
    relaunchDisplayName: APP_NAME,
  });
}

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 720,
    minHeight: 480,
    title: `${APP_NAME} ${app.getVersion()}`,
    icon: ICON,
    backgroundColor: '#0a0908',
    autoHideMenuBar: true,
    webPreferences: {
      preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)),
      contextIsolation: true,
      sandbox: true,
    },
  });
  setTaskbarDetails(win);
  // 창 제목에 앱 버전을 남긴다. index.html 의 <title> 로 바뀌지 않게 한다.
  win.on('page-title-updated', (event) => event.preventDefault());
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.loadURL(`${ORIGIN}/index.html`);
}

app.on('second-instance', () => {
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.whenReady().then(() => {
  nativeTheme.themeSource = 'dark';
  protocol.handle('app', (request) => {
    const { pathname } = new URL(request.url);
    const target = resolve(PUBLIC_DIR, `.${decodeURIComponent(pathname)}`);
    if (!target.startsWith(PUBLIC_DIR + sep)) return new Response('Forbidden', { status: 403 });
    return net.fetch(pathToFileURL(target).href);
  });

  ipcMain.handle('snapshot', async () => describeTools(await getOutDir(), cacheDir(), historyFile()));
  ipcMain.handle('build', async (event, requested) => {
    if (!Array.isArray(requested)) throw new Error('exe 에 넣을 도구 목록이 잘못됐습니다');
    const ids = [...new Set(requested.map((id) => getTool(String(id)).id))];
    return buildSetup(await getOutDir(), cacheDir(), ids, (text) => {
      if (!event.sender.isDestroyed()) event.sender.send('build-progress', text);
    });
  });
  ipcMain.handle('open-out-dir', async () => {
    const outDir = await getOutDir();
    await mkdir(outDir, { recursive: true });
    await shell.openPath(outDir);
  });
  ipcMain.handle('choose-out-dir', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: '설치 exe 를 저장할 폴더',
      defaultPath: await getOutDir(),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (canceled) return null;
    await setOutDir(filePaths[0]);
    return filePaths[0];
  });
  ipcMain.handle('reveal', async (_event, path) => {
    if (isSetupPath(String(path), await getOutDir())) shell.showItemInFolder(String(path));
  });

  createWindow();
});

app.on('window-all-closed', () => app.quit());
