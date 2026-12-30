import { fetchLatestRelease } from '../../lib/github.js';

// 공식 NSIS 설치 파일(JRE 포함). 이름에 버전이 들어가서, 설치 스크립트가 쓰기 쉽게 고정된 이름으로 받는다.
const WINDOWS_SETUP = /^dbeaver-ce-[\d.]+-windows-x86_64\.exe$/;
const SETUP = 'DBeaver-Setup.exe';

export default {
  name: 'DBeaver',
  description: 'DB 클라이언트 DBeaver Community (JRE 포함). 공식 설치 파일로 이미 설치된 자리를 업데이트합니다. 모든 사용자용(Program Files) 설치는 관리자 권한 창(UAC)을 띄우고, 사용자용 설치나 새 설치는 관리자 권한 없이 %LOCALAPPDATA%\\DBeaver 에 넣습니다. 연결 정보와 스크립트(%APPDATA%\\DBeaverData)는 그대로 남습니다.',
  platform: 'Windows x64',
  homepage: 'https://dbeaver.io',

  async latest() {
    const release = await fetchLatestRelease('dbeaver/dbeaver');
    const version = String(release.tag_name ?? '').replace(/^v/, '');
    const asset = release.assets?.find((a) => WINDOWS_SETUP.test(a.name));
    if (!version || !asset) throw new Error(`${release.tag_name} 에 Windows x64 설치 파일(dbeaver-ce-<버전>-windows-x86_64.exe)이 없습니다`);
    const sha256 = asset.digest?.startsWith('sha256:') ? asset.digest.slice('sha256:'.length) : undefined;
    return {
      version,
      tag: `windows-x64-${version}`,
      notice: release.notice,
      downloads: [{ file: SETUP, url: asset.browser_download_url, sha256, size: asset.size, signer: 'DBeaver Corp' }],
    };
  },
};
