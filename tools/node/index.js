import { join } from 'node:path';
import { fetchJson, fetchSize, fetchText } from '../../lib/http.js';

const DIST = 'https://nodejs.org/dist';
const ZIP = 'node-win-x64.zip';
const MSI = 'node-x64.msi';

export default {
  name: 'Node.js',
  description: 'Node.js 최신 LTS (npm 포함). Program Files 에 설치된 Node.js 가 있으면 관리자 권한 창(UAC)을 띄워 공식 MSI 로 그 자리를 업데이트하고, 없으면 관리자 권한 없이 %LOCALAPPDATA%\\Programs\\nodejs 에 풀어 사용자 PATH 에 등록합니다. npm -g 패키지는 %APPDATA%\\npm 에 남습니다.',
  platform: 'Windows x64',
  homepage: 'https://nodejs.org/en/download',

  async latest() {
    // index.json 은 높은 버전부터 온다. alpha 같은 미리보기판에는 lts 가 없다.
    // 그래서 처음 맞는 것이 가장 최신 LTS 다. 새 LTS 가 나오면 메이저 버전도 따라 올라간다.
    const release = (await fetchJson(`${DIST}/index.json`)).find(
      (r) => r.lts && r.files?.includes('win-x64-zip') && r.files.includes('win-x64-msi'),
    );
    if (!release) throw new Error('nodejs.org 에서 Windows x64 용 LTS 를 찾지 못했습니다');
    const v = release.version;
    const sums = await fetchText(`${DIST}/${v}/SHASUMS256.txt`);
    const file = (name) => {
      const sha256 = sums.match(new RegExp(`^([0-9a-f]{64})\\s+${name.replaceAll('.', '\\.')}$`, 'm'))?.[1];
      if (!sha256) throw new Error(`${v} 의 SHASUMS256.txt 에 ${name} 이 없습니다`);
      return { url: `${DIST}/${v}/${name}`, sha256 };
    };
    const zip = file(`node-${v}-win-x64.zip`);
    const msi = file(`node-${v}-x64.msi`);
    const [zipSize, msiSize] = await Promise.all([fetchSize(zip.url), fetchSize(msi.url)]);
    const version = v.replace(/^v/, '');
    return {
      version,
      tag: `windows-x64-${version}`,
      components: [{ name: `LTS ${release.lts}`, version }],
      downloads: [
        { file: ZIP, ...zip, size: zipSize },
        { file: MSI, ...msi, size: msiSize, signer: 'OpenJS Foundation' },
      ],
    };
  },

  // install-offline.ps1 은 zip 안의 폴더 하나(node-v<버전>-win-x64)를 통째로 옮긴다.
  async check(dir, { listArchive }) {
    const entries = await listArchive(join(dir, ZIP));
    const roots = new Set(entries.map((e) => e.split('/')[0]));
    if (roots.size !== 1) throw new Error(`Node.js zip 의 맨 위 폴더가 하나가 아닙니다: ${[...roots].join(', ')}`);
    const [root] = roots;
    for (const f of ['node.exe', 'npm.cmd', 'npx.cmd', 'node_modules/npm/package.json']) {
      if (!entries.includes(`${root}/${f}`)) throw new Error(`Node.js zip 에 ${root}/${f} 가 없습니다`);
    }
  },
};
