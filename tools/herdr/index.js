import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fetchJson } from '../../lib/http.js';

const RELEASES = 'https://releases.herdr.dev';
const TARGET = 'windows-x86_64';
const APP_TAR = `herdr-app-${TARGET}.tar.gz`;
const CORE_ZIP = `herdr-core-${TARGET}.zip`;

function windowsBuild(manifest, what) {
  const build = manifest.targets?.[TARGET];
  if (!build?.url || !build?.sha256) throw new Error(`${what} ${manifest.version} 에 ${TARGET} 빌드가 없습니다`);
  return build;
}

function isOlder(version, than) {
  const a = version.split('.').map(Number);
  const b = than.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  }
  return false;
}

export default {
  name: 'Herdr',
  description: '터미널과 코딩 에이전트를 계속 실행해 두는 앱. 앱(herdr-app)과 코어(herdr-core, hc)를 %LOCALAPPDATA%\\Programs 에 설치하고 사용자 PATH 와 시작 메뉴에 등록합니다.',
  platform: 'Windows x64',
  homepage: 'https://herdr.dev',

  async latest() {
    const [app, core] = await Promise.all([fetchJson(`${RELEASES}/app/latest.json`), fetchJson(`${RELEASES}/core/latest.json`)]);
    const appBuild = windowsBuild(app, '앱');
    const coreBuild = windowsBuild(core, '코어');
    if (app.core_min && isOlder(core.version, app.core_min)) {
      throw new Error(`코어 ${core.version} 이 앱 ${app.version} 이 요구하는 ${app.core_min} 보다 낮습니다`);
    }
    return {
      version: app.version,
      tag: `windows-x64-app${app.version}-core${core.version}`,
      components: [
        { name: '앱', version: app.version },
        { name: '코어', version: core.version },
      ],
      downloads: [
        { file: APP_TAR, url: appBuild.url, sha256: appBuild.sha256 },
        { file: CORE_ZIP, url: coreBuild.url, sha256: coreBuild.sha256 },
        { file: 'core-install.ps1', url: `${RELEASES}/core/install.ps1` },
      ],
      vars: { APP_VERSION: app.version, CORE_VERSION: core.version },
    };
  },

  async check(dir, { listArchive }) {
    if (!(await listArchive(join(dir, APP_TAR))).includes('herdr-app/herdr-app.exe')) {
      throw new Error('앱 압축에 herdr-app/herdr-app.exe 가 없습니다');
    }
    const core = await listArchive(join(dir, CORE_ZIP));
    for (const file of ['herdr-core.exe', 'conpty/conpty.dll']) {
      if (!core.includes(file)) throw new Error(`코어 zip 에 ${file} 이 없습니다`);
    }
    // install-offline.ps1 은 공식 코어 설치 스크립트의 로컬 zip 설치(-File install.ps1 <zip>)를 쓴다.
    const script = await readFile(join(dir, 'core-install.ps1'), 'utf8');
    if (!script.includes('$zip, $session = $args')) {
      throw new Error('공식 코어 설치 스크립트가 로컬 zip 설치를 더 이상 지원하지 않는 것 같습니다. tools/herdr/bundle/install-offline.ps1 을 다시 확인해야 합니다');
    }
  },
};
