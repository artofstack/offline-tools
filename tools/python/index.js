import { fetchJson } from '../../lib/http.js';

// 서버가 필터를 무시해서 목록 전체가 온다. is_latest 는 2.7.18 에도 붙어 있어서 쓰지 않고 가장 높은 버전을 고른다.
const RELEASES = 'https://www.python.org/api/v2/downloads/release/?is_published=true&pre_release=false';
const FILES = (id) => `https://www.python.org/api/v2/downloads/release_file/?release=${id}`;
const STABLE = /^Python (\d+)\.(\d+)\.(\d+)$/;
// 오프라인에서 혼자 설치되는 기존 설치 파일. 3.16 부터 Python install manager 로 바뀌면 이 파일이 없어진다.
const WINDOWS_FILE = 'Windows installer (64-bit)';
const SETUP = 'Python-Setup.exe';

export default {
  name: 'Python',
  description: 'Python 정식 최신 버전(pre-release 제외). 공식 설치 파일을 관리자 권한 없이 %LOCALAPPDATA%\\Programs\\Python 에 설치하고 사용자 PATH, py 런처, 시작 메뉴에 등록합니다. 같은 3.x 가 있으면 그 자리를 업데이트하고, 다른 3.x 는 그대로 둡니다.',
  platform: 'Windows x64',
  homepage: 'https://www.python.org/downloads/windows/',

  async latest() {
    const stable = (await fetchJson(RELEASES))
      .filter((r) => !r.pre_release && STABLE.test(r.name))
      .map((r) => ({ release: r, parts: r.name.match(STABLE).slice(1).map(Number) }));
    if (!stable.length) throw new Error('python.org 에서 정식 버전을 찾지 못했습니다');
    const newer = (a, b) => {
      const i = a.parts.findIndex((n, k) => n !== b.parts[k]);
      return i >= 0 && a.parts[i] > b.parts[i] ? a : b;
    };
    const newest = stable.reduce(newer);
    const { release } = newest;
    const [major, minor, patch] = newest.parts;
    const version = `${major}.${minor}.${patch}`;
    const id = release.resource_uri.match(/\/release\/(\d+)\/$/)?.[1];
    const file = id && (await fetchJson(FILES(id))).find((f) => f.name === WINDOWS_FILE);
    if (!file?.url || !file.sha256_sum) throw new Error(`Python ${version} 에 64비트 설치 파일(${WINDOWS_FILE})이 없습니다`);
    return {
      version,
      tag: `windows-x64-${version}`,
      downloads: [{ file: SETUP, url: file.url, sha256: file.sha256_sum, size: file.filesize, signer: 'Python Software Foundation' }],
      vars: { MINOR: `${major}.${minor}` },
    };
  },
};
