import { fetchLatestRelease } from '../../lib/github.js';

// Windows 빌드는 NSIS 설치 파일 하나다. 이름에 버전이 들어가서, 설치 스크립트가 쓰기 쉽게 고정된 이름으로 받는다.
const WINDOWS_ASSET = /^Heynote_[\d.]+\.exe$/;
const SETUP = 'Heynote-Setup.exe';

export default {
  name: 'Heynote',
  description: '개발자용 메모장(스크래치패드). 공식 설치 파일을 사용자 권한으로 조용히 설치해서 %LOCALAPPDATA%\\Programs\\Heynote 에 넣고 시작 메뉴에 등록합니다. 실행 중이면 설치 프로그램이 닫고, 메모는 그대로 남습니다.',
  platform: 'Windows x64',
  homepage: 'https://heynote.com',

  async latest() {
    const release = await fetchLatestRelease('heyman/heynote');
    const version = String(release.tag_name ?? '').replace(/^v/, '');
    const asset = release.assets?.find((a) => WINDOWS_ASSET.test(a.name));
    if (!version || !asset) throw new Error(`${release.tag_name} 에 Windows 설치 파일(Heynote_<버전>.exe)이 없습니다`);
    const sha256 = asset.digest?.startsWith('sha256:') ? asset.digest.slice('sha256:'.length) : undefined;
    return {
      version,
      tag: `windows-x64-${version}`,
      notice: release.notice,
      downloads: [{ file: SETUP, url: asset.browser_download_url, sha256, size: asset.size }],
    };
  },
};
