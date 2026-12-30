import { join } from 'node:path';
import { fetchJson, fetchSize } from '../../lib/http.js';

const REGISTRY = 'https://registry.npmjs.org/playwright-core/latest';
const BROWSERS_JSON = (version) => `https://raw.githubusercontent.com/microsoft/playwright/v${version}/packages/playwright-core/browsers.json`;
const CDN = 'https://cdn.playwright.dev';

// Chromium 은 CDN 이 Google 의 Chrome for Testing 저장소로 넘겨 준다. 주소에 browserVersion 이 들어간다.
const chromeForTesting = (file) => (entry) => `${CDN}/builds/cft/${entry.browserVersion}/win64/${file}`;
const dbazure = (name, file) => (entry) => `${CDN}/dbazure/download/playwright/builds/${name}/${entry.revision}/${file}`;

// `npx playwright install chromium` 이 Windows 에서 받는 브라우저 넷. 이 표 하나가 받을 파일, 설치 폴더, 확인할 exe 를 정한다.
// folder: Playwright 가 쓰는 폴더 이름(이름의 - 를 _ 로 바꾼 것). install-offline.ps1 은 <folder>-<revision> 폴더를 만든다.
// exe: zip 안에서 실행 파일의 위치. cft: 주소에 browserVersion 이 필요한 Chromium 계열. dirVar: 그 폴더 이름을 bundle/ 에 넘기는 {{값}} 이름.
const BROWSERS = [
  { name: 'chromium', folder: 'chromium', file: 'chrome-win64.zip', url: chromeForTesting('chrome-win64.zip'), exe: 'chrome-win64/chrome.exe', cft: true, dirVar: 'CHROMIUM_DIR' },
  { name: 'chromium-headless-shell', folder: 'chromium_headless_shell', file: 'chrome-headless-shell-win64.zip', url: chromeForTesting('chrome-headless-shell-win64.zip'), exe: 'chrome-headless-shell-win64/chrome-headless-shell.exe', cft: true, dirVar: 'SHELL_DIR' },
  { name: 'ffmpeg', folder: 'ffmpeg', file: 'ffmpeg-win64.zip', url: dbazure('ffmpeg', 'ffmpeg-win64.zip'), exe: 'ffmpeg-win64.exe', dirVar: 'FFMPEG_DIR' },
  { name: 'winldd', folder: 'winldd', file: 'winldd-win64.zip', url: dbazure('winldd', 'winldd-win64.zip'), exe: 'PrintDeps.exe', dirVar: 'WINLDD_DIR' },
];

export default {
  name: 'Playwright Chromium',
  description:
    '`npx playwright install chromium` 이 받는 브라우저(Chromium, headless shell, ffmpeg, winldd)를 넣습니다. 오프라인 PC 에서는 그 명령이 Playwright CDN 에 닿지 못합니다. 관리자 권한 없이 %LOCALAPPDATA%\\ms-playwright (PLAYWRIGHT_BROWSERS_PATH 가 있으면 그 폴더)에 Playwright 가 쓰는 폴더 이름으로 풀어서, 이후 `npx playwright install` 은 "이미 설치됨" 으로 넘어갑니다. 프로젝트의 playwright 는 이 도구가 알려 주는 버전과 같아야 하므로 오프라인망의 npm 저장소에서 그 버전을 설치하세요. 예전 버전의 브라우저 폴더는 그대로 둡니다.',
  platform: 'Windows x64',
  homepage: 'https://playwright.dev',

  async latest() {
    // 브라우저 버전은 npm 패키지가 아니라 릴리스 태그의 browsers.json 에 있다.
    const { version } = await fetchJson(REGISTRY);
    if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) throw new Error(`npm 의 playwright-core 최신 버전을 읽지 못했습니다: ${version}`);
    const { browsers } = await fetchJson(BROWSERS_JSON(version));

    const rows = BROWSERS.map((row) => {
      const entry = browsers?.find((b) => b.name === row.name);
      if (!entry) throw new Error(`Playwright ${version} 의 browsers.json 에 ${row.name} 이 없습니다`);
      // 두 값은 주소와 폴더 이름, tag 에 들어가니 모양을 확인한다.
      if (!/^\d+$/.test(entry.revision ?? '')) throw new Error(`Playwright ${version} 의 ${row.name} revision 을 읽지 못했습니다: ${entry.revision}`);
      if (row.cft && !/^\d+(\.\d+)+$/.test(entry.browserVersion ?? '')) {
        throw new Error(`Playwright ${version} 의 ${row.name} 에 browserVersion 이 없습니다: ${entry.browserVersion}`);
      }
      return { ...row, entry };
    });
    const chromium = rows[0].entry;

    const sizes = await Promise.all(rows.map((r) => fetchSize(r.url(r.entry))));
    return {
      version,
      // Playwright 패치 버전은 브라우저가 그대로인 경우가 많다. 그때마다 460MB 를 다시 배포하지 않도록 tag 는 브라우저 revision 으로만 정한다.
      tag: `windows-x64-${rows.map((r) => r.entry.revision).join('-')}`,
      components: [
        { name: 'Playwright', version },
        { name: 'Chromium', version: chromium.browserVersion },
      ],
      downloads: rows.map((r, i) => ({ file: r.file, url: r.url(r.entry), size: sizes[i] })),
      vars: {
        PLAYWRIGHT_VERSION: version,
        CHROMIUM_VERSION: chromium.browserVersion,
        ...Object.fromEntries(rows.map((r) => [r.dirVar, `${r.folder}-${r.entry.revision}`])),
      },
    };
  },

  // install-offline.ps1 은 zip 을 폴더 루트에 풀고 이 exe 가 있는지 확인한다.
  async check(dir, { listArchive }) {
    for (const row of BROWSERS) {
      const entries = await listArchive(join(dir, row.file));
      if (!entries.includes(row.exe)) {
        throw new Error(`${row.file} 에 ${row.exe} 가 없습니다. Playwright 의 다운로드 구성이 바뀌었을 수 있으니 tools/playwright-chromium 을 다시 확인하세요`);
      }
    }
  },
};
