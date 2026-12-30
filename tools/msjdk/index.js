import { join } from 'node:path';
import { fetchSize, fetchText } from '../../lib/http.js';

const MAJOR = 25;
// aka.ms 의 메이저 버전 링크는 그 메이저의 최신 빌드로 넘겨 준다.
const LATEST = `https://aka.ms/download-jdk/microsoft-jdk-${MAJOR}-windows-x64.zip`;
const ZIP = 'microsoft-jdk-windows-x64.zip';

export default {
  name: `Microsoft OpenJDK ${MAJOR}`,
  description: `Microsoft Build of OpenJDK ${MAJOR} 최신 빌드. 공식 zip 을 관리자 권한 없이 %LOCALAPPDATA%\\Programs\\Microsoft\\jdk-${MAJOR} 에 풀고 사용자 JAVA_HOME 과 PATH 에 등록합니다. 같은 자리의 이전 빌드는 새 빌드로 바꿉니다.`,
  platform: 'Windows x64',
  homepage: 'https://learn.microsoft.com/java/openjdk/download',

  async latest() {
    // 체크섬 파일의 한 줄에 해시와 실제 파일 이름(microsoft-jdk-<버전>-windows-x64.zip)이 있다.
    const sums = await fetchText(`${LATEST}.sha256sum.txt`);
    const [, sha256, version] = sums.match(/^([0-9a-f]{64})\s+\*?microsoft-jdk-([\d.]+)-windows-x64\.zip\s*$/m) ?? [];
    if (!sha256) throw new Error(`Microsoft OpenJDK ${MAJOR} 체크섬 파일을 읽지 못했습니다: ${sums.slice(0, 200)}`);
    if (!version.startsWith(`${MAJOR}.`) && version !== String(MAJOR)) throw new Error(`JDK ${MAJOR} 링크가 다른 버전(${version})을 가리킵니다`);
    // 버전이 고정된 링크는 다른 빌드로 갈 수 있어서 메이저 링크로 받는다. 그사이 새 빌드가 나오면 체크섬이 달라 멈춘다.
    return {
      version,
      tag: `windows-x64-${version}`,
      downloads: [{ file: ZIP, url: LATEST, sha256, size: await fetchSize(LATEST) }],
      vars: { MAJOR: String(MAJOR) },
    };
  },

  // install-offline.ps1 은 zip 안의 폴더 하나(jdk-<버전>+<빌드>)를 통째로 옮긴다.
  async check(dir, { listArchive }) {
    const entries = await listArchive(join(dir, ZIP));
    const roots = new Set(entries.map((e) => e.split('/')[0]));
    if (roots.size !== 1) throw new Error(`JDK zip 의 맨 위 폴더가 하나가 아닙니다: ${[...roots].join(', ')}`);
    const [root] = roots;
    for (const f of ['bin/java.exe', 'bin/javac.exe', 'release']) {
      if (!entries.includes(`${root}/${f}`)) throw new Error(`JDK zip 에 ${root}/${f} 가 없습니다`);
    }
  },
};
